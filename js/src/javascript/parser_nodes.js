/*jshint esversion: 11, node: true */

// Makes the tokens and blocks of the tree that parser.js builds, and the
// comments that belong to the tokens.

'use strict';

const { Token } = require('../core/token');
const { TokenStream } = require('../core/tokenstream');
const { TOKEN } = require('./tokenizer');

const no_comments = { comments: undefined, swallowed: 0 };

// Blocks and tokens always get the same properties in the same order, which
// keeps them fast to read.
function make_block(kind, children, break_before) {
  return { kind, children, breakInside: undefined, breakBefore: break_before, breakAfter: undefined };
}

function make_token(text, newlines, space_before = true) {
  return { text, role: undefined, kind: undefined, spaceBefore: space_before, newlinesBefore: newlines, commentsBefore: undefined, breakBefore: undefined, breakAfter: undefined, sourceIndent: undefined };
}

function is_word(token) {
  return token.type === TOKEN.WORD || token.type === TOKEN.RESERVED;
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

// The text of a comment without the indentation that its lines share, or
// undefined if they do not line up.
function aligned_text(text, indent) {
  const [first, ...rest] = text.split('\n');
  if (rest.every(line => line.trim().startsWith('*'))) {
    return [first, ...rest.map(line => ' ' + line.trim())].join('\n').trimEnd();
  }
  if (rest.every(line => !line || line.startsWith(indent))) {
    return [first, ...rest.map(line => line.slice(indent.length))].join('\n').trimEnd();
  }
  return undefined;
}

function convert_comment(comment, swallowed, keep_indent) {
  const text = comment.text.trimEnd();
  const is_ignored = comment.directives && comment.directives.ignore === 'start';
  const aligned = text.includes('\n') && !is_ignored ? aligned_text(text, comment.whitespace_before) : undefined;
  return {
    text: aligned === undefined ? text : aligned,
    newlinesBefore: comment.newlines + swallowed,
    toEndOfLine: comment.type === TOKEN.COMMENT || comment.text.endsWith('\n'),
    alignLines: aligned !== undefined,
    spaceBefore: true,
    sourceIndent: source_indent(comment, keep_indent)
  };
}

// The comments before a token, and how many newlines after them are part of
// their text. Unknown text counts as a comment here. For `#!` and `#include`
// lines, it includes the newline after them.
function convert_comments(token, keep_indent) {
  if (!token.comments_before) {
    return no_comments;
  }
  let swallowed = 0;
  const comments = comments_of(token).map(comment => {
    const converted = convert_comment(comment, swallowed, keep_indent);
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
  return '\n'.repeat(token.newlines) + token.whitespace_before + token.text;
}

// The token and its comments, as they were in the source.
function make_source_token(token) {
  return make_token(comments_of(token).map(source_text).join('') + source_text(token), 0, false);
}

// No settings name these kinds, so nothing changes how the blocks print.
function print_as_is(node) {
  node.breakBefore = node.breakAfter = undefined;
  if (node.children) {
    node.kind = 'template.' + node.kind;
    node.children.forEach(print_as_is);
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
        raw = new Token(TOKEN.UNKNOWN, comment.text, comment.newlines, comment.whitespace_before);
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
  convert_comments,
  follows_newline,
  is_on_new_line,
  is_word,
  make_block,
  make_source_token,
  make_token,
  merge_preserved,
  print_as_is,
  source_indent
};
