/*jshint esversion: 11, node: true */

// Turns the comments and source text of the tokenizer's tokens into parts of the
// tree that parser.js builds.

'use strict';

const { Token } = require('../core/token');
const { TokenStream } = require('../core/tokenstream');
const { make_token } = require('../layout/nodes');
const { TOKEN } = require('./tokenizer');

const object_prefixes = new Set(['get', 'set', '...']);
const key_types = new Set([TOKEN.STRING, TOKEN.START_TEMPLATE_STRING, TOKEN.WORD, TOKEN.RESERVED]);
const prefix_operators = new Set(['!', '~', '+', '-', '++', '--', '...']);
const labelled = new Set(['do', 'for', 'if', 'switch', 'try', 'while', 'with']);
const no_comments = { comments: undefined, swallowed: 0 };

function is_word(token) {
  return token.type === TOKEN.WORD || token.type === TOKEN.RESERVED;
}

// Whether the token can only go on with what is before it.
function never_starts({ type, text }) {
  return type === TOKEN.DOT || type === TOKEN.COMMA || type === TOKEN.EQUALS || type === TOKEN.SEMICOLON ||
    (type === TOKEN.OPERATOR && !prefix_operators.has(text));
}

function is_closer(token) {
  return token.type === TOKEN.END_EXPR || token.type === TOKEN.END_BLOCK || token.type === TOKEN.EOF;
}

function starts_labelled(token) {
  return token.type === TOKEN.RESERVED && labelled.has(token.text);
}

// If the token that many places ahead starts a template string, the place of
// the token that ends it. Otherwise the same place.
function end_of_template(peek, offset) {
  let depth = 0;
  for (let token = peek(offset); token; token = peek(++offset)) {
    if (token.type === TOKEN.START_TEMPLATE_STRING) {
      depth++;
    } else if (token.type === TOKEN.END_TEMPLATE_STRING) {
      depth--;
    }
    if (depth <= 0) {
      break;
    }
  }
  return offset;
}

// For a `{`: whether what follows can only be in an object. `peek` returns the token
// that many places after it.
function looks_like_object(peek) {
  const next = peek(1);
  if (is_closer(next)) {
    return false;
  }
  const last = end_of_template(peek, 1); // of the first item
  const second = peek(last + 1);
  if (!second) {
    return false;
  }
  if (second.text === ':' && starts_labelled(peek(last + 2))) {
    return false; // `{ a: for (...) ... }`
  }
  if ((second.text === ':' || second.text === ',') && key_types.has(next.type)) {
    return true;
  }
  return object_prefixes.has(next.text) && is_word(second);
}

// The indentation a token keeps if it starts a line, as it did in the source.
function source_indent(token, keep) {
  return keep && token.newlines ? token.whitespace_before : undefined;
}

function comments_of(token) {
  const comments = [];
  const stream = token.comments_before;
  for (let comment = stream && stream.peek(); comment; comment = stream.peek(comments.length)) {
    comments.push(comment);
  }
  return comments;
}

// How many of the comments are text that JavaScript does not know, such as a form feed, and
// touch the token before them. Unlike a comment, such text has no space added before it.
function count_touching(comments) {
  const next = comments.findIndex(({ type, text, newlines, whitespace_before }) =>
    type !== TOKEN.UNKNOWN || newlines || whitespace_before || text.endsWith('\n'));
  return next < 0 ? comments.length : next;
}

function to_stream(comments) {
  if (!comments.length) {
    return null;
  }
  const stream = new TokenStream();
  comments.forEach(comment => stream.add(comment));
  return stream;
}

// Whether the token starts a line, or follows a comment that does, as in
// `a\n/* c */ b`.
function is_on_new_line(token) {
  return token.newlines > 0 || comments_of(token).some(comment => comment.newlines > 0);
}

// Whether there is a newline before the token, even within a comment.
function follows_newline(token) {
  return is_on_new_line(token) || comments_of(token).some(comment => comment.text.includes('\n'));
}

// Not `trimEnd`, which also removes characters such as form feeds.
function trim_end(text) {
  return text.replace(/(?<![ \t\r\n])[ \t\r\n]+$/, '');
}

// The text of a comment without the indentation that its lines share, or
// undefined if they do not line up. That indentation is not known, and left out, for a
// comment that comes after code.
function aligned_text(text, indent) {
  if (!text.includes('\n')) {
    return undefined;
  }
  const [first, ...rest] = text.split('\n');
  if (rest.every(line => line.trim().startsWith('*'))) {
    return [first, ...rest.map(line => ' ' + trim_end(line.trimStart()))].join('\n');
  }
  if (indent !== undefined && rest.every(line => !line || line.startsWith(indent))) {
    return [first, ...rest.map(line => line.slice(indent.length))].join('\n');
  }
  return undefined;
}

// A tag that stands for a brace has the text of that, and its own as `source`.
function printed_text({ source, text }) {
  return source || text;
}

// With no `beautify ignore:end`, ignored text goes on to the end of the input. The
// newlines there are not kept: `end_with_newline` decides about them.
function own_text(token) {
  return token.directives ? token.text.replace(/\n+$/, '') : printed_text(token);
}

function convert_comment(comment, swallowed, keep_indent, is_first) {
  const is_ignored = comment.directives && comment.directives.ignore === 'start';
  const text = is_ignored ? own_text(comment) : trim_end(comment.text);
  const newlines = comment.newlines + swallowed;
  const indent = newlines || is_first ? comment.whitespace_before : undefined;
  const aligned = is_ignored || keep_indent ? undefined : aligned_text(text, indent);
  return {
    text: aligned === undefined ? text : aligned,
    newlinesBefore: newlines,
    toEndOfLine: comment.type === TOKEN.COMMENT || comment.text.endsWith('\n'),
    alignLines: aligned !== undefined,
    spaceBefore: 'require',
    sourceIndent: source_indent(comment, keep_indent)
  };
}

// The comments before a token, and how many newlines after them are part of
// their text. Unknown text counts as a comment here. For `#!` and `#include`
// lines, it includes the newline after them.
function convert_comments(token, keep_indent, starts_input) {
  if (!token.comments_before) {
    return no_comments;
  }
  let swallowed = 0;
  const comments = comments_of(token).map((comment, index) => {
    const converted = convert_comment(comment, swallowed, keep_indent, starts_input && index === 0);
    swallowed = comment.text.endsWith('\n') ? 1 : 0;
    return converted;
  });
  return { comments, swallowed };
}

// Comments usually belong to the token after them. This makes them items of
// their own instead, from the given one on: one token for each line that can be
// indented. Any comments before that still trail what came before them.
function comments_as_tokens(comments, start) {
  const result = [];
  for (const { text, newlinesBefore, alignLines } of comments.slice(start)) {
    let newlines = newlinesBefore;
    for (const line of alignLines ? text.split('\n') : [text]) {
      result.push(make_token(line, newlines));
      newlines = 1;
    }
  }
  if (start > 0) {
    result[0].commentsBefore = comments.slice(0, start);
  }
  return result;
}

function source_text(token) {
  return '\n'.repeat(token.newlines) + token.whitespace_before + own_text(token);
}

// The token and its comments, as they were in the source.
function source_text_of(token) {
  return comments_of(token).map(source_text).join('') + source_text(token);
}

function make_source_token(token) {
  return make_token(source_text_of(token), 0, false);
}

// No settings name these kinds, so nothing changes how the blocks print.
function print_as_is(outermost) {
  const nodes = [outermost];
  while (nodes.length) {
    const node = nodes.pop();
    node.wrapBefore = node.wrapAfter = undefined;
    if (node.children) {
      node.kind = 'template.' + node.kind;
      node.children.forEach(child => nodes.push(child));
    }
  }
}

// Turns everything from `beautify preserve:start` to `preserve:end` into one
// token, comments included, so that nothing changes it.
function merge_preserved(tokens) {
  const result = [];
  let raw = null;
  for (const token of tokens) {
    const comments = [];
    for (const comment of comments_of(token)) {
      const directive = comment.directives && comment.directives.preserve;
      if (raw) {
        raw.text += source_text(comment);
        raw = directive === 'end' ? null : raw;
      } else if (directive === 'start') {
        raw = new Token(TOKEN.UNKNOWN, own_text(comment), comment.newlines, comment.whitespace_before);
        raw.directives = comment.directives;
        raw.comments_before = to_stream(comments.splice(0));
        result.push(raw);
      } else {
        comments.push(comment);
      }
    }
    token.comments_before = to_stream(comments);
    if (raw && token.type !== TOKEN.EOF) {
      raw.text += source_text(token);
    } else {
      result.push(token);
    }
  }
  return result;
}

module.exports = {
  comments_as_tokens,
  comments_of,
  convert_comments,
  count_touching,
  end_of_template,
  follows_newline,
  is_closer,
  is_on_new_line,
  is_word,
  looks_like_object,
  make_source_token,
  merge_preserved,
  never_starts,
  prefix_operators,
  print_as_is,
  printed_text,
  source_indent,
  source_text_of,
  starts_labelled,
  to_stream
};
