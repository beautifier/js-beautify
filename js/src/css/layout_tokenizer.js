/*jshint esversion: 11, node: true */

// The CSS tokenizer, except that Handlebars, Django, ERB and PHP tags are tokens. In a string or an
// unquoted url, they are part of its text. Also turns the tokens into those that
// layout_parser.js takes.

'use strict';

const { Tokenizer, TOKEN } = require('./tokenizer');
const { Pattern } = require('../core/pattern');
const { any_tag, code_tags, is_in_string, is_brace, quoted, read_text, tags_in_text, value_of } = require('../core/tag_patterns');
const { TemplateReader } = require('../core/template_reader');
const { make_token } = require('../layout/nodes');

// CSS can have two braces that are no tag. `{{a:b}}` has a declaration in it, and `{#a{` or
// `{%a{` is a block with a rule in it, unless a `#}` on the same line ends a comment. An open
// tag ends before another one starts.
const value = value_of(`(?!\\s*[-\\w]+\\s*:(?!:))(?:${quoted}|(?!{{)[^"'])*?`);
const block = /{%(?:(?=-?\w)[^{]*?|(?!-?\w)[^]*?)%}/;
const comment = /{#(?:(?=-?[\w\\\u0080-\uffff])(?:[^{]*?|(?:(?!{#)[^\n])*?)|(?!-?[\w\\\u0080-\uffff])(?:(?!{#)[^])*?)#}/;
const tags_in_code = { django: [value, block, comment], handlebars: [value], ...code_tags };
const no_string_after = /^\s*,/;

// Whether a tag without a section is one, and not a comment or a statement.
function is_value({ text, prints }) {
  return prints || (text.startsWith('{{') && !text.startsWith('{{!'));
}

const brace_types = { '{': TOKEN.BLOCK_OPEN, '}': TOKEN.BLOCK_CLOSE };

class LayoutTokenizer extends Tokenizer {
  // `languages` has some of 'django', 'erb', 'handlebars' and 'php'. create_reader(input)
  // returns the TemplateReader, for a caller that has one of its own.
  constructor(source_text, languages, create_reader = input => new TemplateReader(input, languages)) {
    super(source_text);
    this._templates = create_reader(this._input);
    this._tag_in_code = any_tag(tags_in_code, languages);
    const tag_in_text = any_tag(tags_in_text, languages);
    const { text_tag_start } = this._templates;
    // They have to end on the same line.
    const read_up_to = (end, is_part) => {
      const pattern = new Pattern(this._input).until(new RegExp(`[${end}\\n\\\\]|${text_tag_start.source}`));
      return { read: () => this._read_text(pattern, tag_in_text, tag => !tag.includes('\n') && is_part(tag)) };
    };
    this.__patterns.single_quote = read_up_to("'", tag => is_in_string(tag, "'", no_string_after));
    this.__patterns.double_quote = read_up_to('"', tag => is_in_string(tag, '"', no_string_after));
    this.__patterns.url = read_up_to(')', () => true);
  }

  tokenize() {
    const tokens = super.tokenize();
    this._templates.pair();
    return tokens;
  }

  _read_text(...args) {
    const text = read_text(this._templates, ...args);
    this._text_end = this._input.__position;
    return text;
  }

  // A string that has no last quote ends where its text does.
  _read_string(c) {
    const token = super._read_string(c);
    if (token) {
      token.is_unfinished = this._input.__position === this._text_end;
    }
    return token;
  }

  // The first method that gets to see what is after the whitespace.
  _read_url(c, previous_token) {
    return super._read_url(c, previous_token) || this._read_tag();
  }

  _read_tag() {
    if (!this._at_tag(0)) {
      return null;
    }
    const found = this._templates.read();
    if (is_brace(found, this.__previous)) {
      const brace = this._create_token(brace_types[found.brace], found.brace);
      brace.source = found.text;
      return brace;
    }
    const token = this._create_token(TOKEN.WORD, found.text);
    token.is_tag = !!found.tag || !is_value(found);
    token.tag = found.tag;
    return token;
  }

  _at_tag(offset) {
    return !!this._templates.peek_known(offset) || this._input.test(this._tag_in_code, offset);
  }

  // `#{{ id }}` is not `#{` and then something else.
  _read_interpolation(c, open_token) {
    if (/[#@]/.test(c) && this._at_tag(1)) {
      return this._create_token(TOKEN.WORD, this._input.next());
    }
    return super._read_interpolation(c, open_token);
  }
}

const comment_types = new Set([TOKEN.COMMENT, TOKEN.BLOCK_COMMENT]);
const long_operator = /^([~|^$*<>=!]=|=<)$/;
const whole_string = /^(["'])(?:\\[^]|(?!\1)[^\\])*\1$/;

// An operator such as `>=`.
function is_long_operator({ text, next }) {
  return !!next && !!next.text && next.is_tag === undefined && !next.full_whitespace_before && long_operator.test(text + next.text);
}

// The last token of what has to stay in one piece: that, or an interpolation such as `#{$a}`,
// which prints as it is.
function last_of_piece(token) {
  if (token.type === TOKEN.INTERPOLATION_OPEN) {
    return token.closed || token;
  }
  return is_long_operator(token) ? token.next : token;
}

function is_url({ type, previous }) {
  return type === TOKEN.WORD && previous.type === TOKEN.PAREN_OPEN && !previous.full_whitespace_before && previous.previous.text.toLowerCase() === 'url';
}

// A string without its last quote ends with its line, and so does an unclosed url.
function is_unfinished(token) {
  const { type, text, next } = token;
  if (!next || next.type === TOKEN.EOF) {
    return false;
  }
  if (type === TOKEN.STRING) {
    return token.is_unfinished === undefined ? !whole_string.test(text) : token.is_unfinished;
  }
  return next.type !== TOKEN.PAREN_CLOSE && is_url(token);
}

const source_of = ({ source, text }) => source || text;

function text_up_to(token, last) {
  let text = source_of(token);
  while (token !== last) {
    token = token.next;
    text += token.full_whitespace_before + source_of(token);
  }
  return text;
}

function make_comment({ type, newlines }, text) {
  return { text: text.trimEnd(), newlinesBefore: newlines, toEndOfLine: type === TOKEN.COMMENT };
}

// Besides what the layout engine takes, a token has these:
//   tag         if it can be part of a section
//   is_tag      whether it is a templating tag, or a comment, but not a value such as `{{ a }}`
//   is_value    whether it is such a value
//   place       set by layout_tags.js
//   is_kept     whether it has several tokens of the source in it, and ends with a block
//   source      what it prints, if that is not its text, as for a tag that stands for a brace
//   text_start  its position in the source
//   end
function make_css_token({ newlines, full_whitespace_before, tag, is_tag, source, text: own_text }, last, text, comments, text_start) {
  const token = make_token(source ? own_text : text, newlines, full_whitespace_before !== '');
  token.commentsBefore = comments;
  token.wrapAfter = is_unfinished(last) ? 'require' : undefined;
  return Object.assign(token, {
    tag,
    is_tag: !!is_tag,
    is_value: is_tag === false,
    place: undefined,
    is_kept: false,
    source,
    text_start,
    end: text_start + text.length
  });
}

// The end of the input is an empty token, which holds any comments before it.
function tokenize(source_text, languages, create_reader) {
  const has_tags = create_reader || languages.length;
  const tokenizer = has_tags ? new LayoutTokenizer(source_text, languages, create_reader) : new Tokenizer(source_text);
  const tokens = [];
  let comments = [];
  let position = 0;
  let last;
  for (let token = tokenizer.tokenize().next(); token; token = last.next) {
    last = last_of_piece(token);
    const text = text_up_to(token, last);
    position += token.full_whitespace_before.length;
    if (comment_types.has(token.type)) {
      comments.push(make_comment(token, text));
    } else {
      tokens.push(make_css_token(token, last, text, comments, position));
      comments = [];
    }
    position += text.length;
  }
  tokens[tokens.length - 1].newlinesBefore = 0;
  return tokens;
}

module.exports.Tokenizer = LayoutTokenizer;
module.exports.tokenize = tokenize;
