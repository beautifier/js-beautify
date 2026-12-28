/*jshint node:true */
/*

  The MIT License (MIT)

  Copyright (c) 2007-2018 Einar Lielmanis, Liam Newman, and contributors.

  Permission is hereby granted, free of charge, to any person
  obtaining a copy of this software and associated documentation files
  (the "Software"), to deal in the Software without restriction,
  including without limitation the rights to use, copy, modify, merge,
  publish, distribute, sublicense, and/or sell copies of the Software,
  and to permit persons to whom the Software is furnished to do so,
  subject to the following conditions:

  The above copyright notice and this permission notice shall be
  included in all copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
  EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
  MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
  NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS
  BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN
  ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
  CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  SOFTWARE.
*/

'use strict';

var BaseTokenizer = require('../core/tokenizer').Tokenizer;
var BASETOKEN = require('../core/tokenizer').TOKEN;
var Directives = require('../core/directives').Directives;
var Pattern = require('../core/pattern').Pattern;

var TOKEN = {
  BLOCK_OPEN: 'TK_BLOCK_OPEN', // {
  BLOCK_CLOSE: 'TK_BLOCK_CLOSE', // }
  PAREN_OPEN: 'TK_PAREN_OPEN', // (
  PAREN_CLOSE: 'TK_PAREN_CLOSE', // )
  BRACKET_OPEN: 'TK_BRACKET_OPEN', // [
  BRACKET_CLOSE: 'TK_BRACKET_CLOSE', // ]
  INTERPOLATION_OPEN: 'TK_INTERPOLATION_OPEN', // #{ in scss, @{ in less
  INTERPOLATION_CLOSE: 'TK_INTERPOLATION_CLOSE', // }
  COLON: 'TK_COLON',
  SEMICOLON: 'TK_SEMICOLON',
  COMMA: 'TK_COMMA',
  EQUALS: 'TK_EQUALS',
  EXCLAMATION: 'TK_EXCLAMATION',
  PARENT_SELECTOR: 'TK_PARENT_SELECTOR', // &
  OPERATOR: 'TK_OPERATOR', // > < + ~ * / ^ | and a "$" that has no name, as in "$="
  VARIABLE: 'TK_VARIABLE', // $name
  AT_KEYWORD: 'TK_AT_KEYWORD', // @name: an at-rule or a less variable
  STRING: 'TK_STRING',
  BLOCK_COMMENT: 'TK_BLOCK_COMMENT',
  COMMENT: 'TK_COMMENT',
  WORD: 'TK_WORD', // any other run of characters, and the content of an unquoted url
  UNKNOWN: 'TK_UNKNOWN', // a "@" that has no name
  START: BASETOKEN.START,
  RAW: BASETOKEN.RAW,
  EOF: BASETOKEN.EOF
};

var directives_core = new Directives(/\/\*/, /\*\//);

var punctuation = {
  '{': TOKEN.BLOCK_OPEN,
  '}': TOKEN.BLOCK_CLOSE,
  '(': TOKEN.PAREN_OPEN,
  ')': TOKEN.PAREN_CLOSE,
  '[': TOKEN.BRACKET_OPEN,
  ']': TOKEN.BRACKET_CLOSE,
  ':': TOKEN.COLON,
  ';': TOKEN.SEMICOLON,
  ',': TOKEN.COMMA,
  '=': TOKEN.EQUALS,
  '!': TOKEN.EXCLAMATION,
  '&': TOKEN.PARENT_SELECTOR,
  '>': TOKEN.OPERATOR,
  '<': TOKEN.OPERATOR,
  '+': TOKEN.OPERATOR,
  '~': TOKEN.OPERATOR,
  '*': TOKEN.OPERATOR,
  '/': TOKEN.OPERATOR,
  '^': TOKEN.OPERATOR,
  '|': TOKEN.OPERATOR
};

// Everything matched by \s, except for the characters that the base pattern always includes
var whitespace_chars = /\v\f\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff/.source;
var whitespace_char = new RegExp('[\\t\\n\\r ' + whitespace_chars + ']');

// The other characters that end a word
var word_end_chars = '\\t\\n\\r {}()[\\]:;,=!&><+~*/^|$@"\'#\\\\';

// The ascii characters that end a name, which is all except for letters, digits, "-" and "_"
var name_end_chars = '\\x00-\\x2c\\x2e\\x2f\\x3a-\\x40\\x5b-\\x5e\\x60\\x7b-\\x7f';

// Splits css, scss and less source into tokens.
//
// Every character of the input is in exactly one token, as part of either its
// full_whitespace_before or its text. Comments are ordinary tokens in the stream.
// Line breaks in the input must already be normalized to "\n".
//
// Tokens are small, and how the input is split never depends on whether it is inside
// a selector, a value, or parentheses. Only the beautifier knows about those, so it
// combines tokens where it needs to, as for "::" or ">=".
var Tokenizer = function(input_string, options) {
  BaseTokenizer.call(this, input_string, options);

  this._patterns.whitespace = this._patterns.whitespace.matching(whitespace_chars, '');

  var templating = this._options.templating || ['auto'];
  this._handlebars = templating.includes('auto') || templating.includes('handlebars');
  var pattern_reader = new Pattern(this._input);

  // Except for comments, each pattern also stops at a backslash. See _read_escaped()
  this.__patterns = {
    comment: pattern_reader.starting_with(/\/\//).until(/[\n\r\u2028\u2029]/),
    block_comment: pattern_reader.starting_with(/\/\*/).until_after(/\*\//),
    handlebars: pattern_reader.matching(/\{\{[^{}\r\n]+\}\}/),
    // These must stop at the same whitespace as above, or whitespace could be read as an empty word
    word: pattern_reader.until('[' + whitespace_chars + word_end_chars + ']'),
    name: pattern_reader.until('[' + whitespace_chars + name_end_chars + ']'),
    // These also stop at newlines, so a missing delimiter only affects one line
    single_quote: pattern_reader.until(/['\n\\]/),
    double_quote: pattern_reader.until(/["\n\\]/),
    url: pattern_reader.until(/[)\n\\]/)
  };
};
Tokenizer.prototype = new BaseTokenizer();

Tokenizer.prototype._is_opening = function(current_token) {
  return current_token.type === TOKEN.BLOCK_OPEN || current_token.type === TOKEN.PAREN_OPEN ||
    current_token.type === TOKEN.BRACKET_OPEN || current_token.type === TOKEN.INTERPOLATION_OPEN;
};

// Only the innermost open token can be closed. After an unclosed one, the tokens
// around it are never closed.
Tokenizer.prototype._is_closing = function(current_token, open_token) {
  return (current_token.type === TOKEN.BLOCK_CLOSE && open_token.type === TOKEN.BLOCK_OPEN) ||
    (current_token.type === TOKEN.PAREN_CLOSE && open_token.type === TOKEN.PAREN_OPEN) ||
    (current_token.type === TOKEN.BRACKET_CLOSE && open_token.type === TOKEN.BRACKET_OPEN) ||
    (current_token.type === TOKEN.INTERPOLATION_CLOSE && open_token.type === TOKEN.INTERPOLATION_OPEN);
};

Tokenizer.prototype._reset = function() {
  this.__whitespace = '';
};

Tokenizer.prototype._readWhitespace = function() {
  this.__whitespace = BaseTokenizer.prototype._readWhitespace.call(this);
  return this.__whitespace;
};

Tokenizer.prototype._create_token = function(type, text) {
  var token = BaseTokenizer.prototype._create_token.call(this, type, text);
  // All of the whitespace, while whitespace_before is only the part after the last newline
  token.full_whitespace_before = this.__whitespace;
  return token;
};

Tokenizer.prototype._get_next_token = function(previous_token, open_token) {
  var token = null;
  this._readWhitespace();
  var c = this._input.peek();

  if (c === null) {
    return this._create_token(TOKEN.EOF, '');
  }

  token = token || this._read_url(c, previous_token);
  token = token || this._read_string(c);
  token = token || this._read_comment(c);
  token = token || this._read_interpolation(c, open_token);
  token = token || this._read_name(c);
  token = token || this._read_punctuation(c);
  token = token || this._read_word();

  return token;
};

// The content of an unquoted url is a single word, because characters such as
// ";", "," and "//" have no special meaning in it
Tokenizer.prototype._read_url = function(c, previous_token) {
  if (previous_token.type !== TOKEN.PAREN_OPEN || previous_token.full_whitespace_before ||
    previous_token.previous.type !== TOKEN.WORD || previous_token.previous.text.toLowerCase() !== 'url' ||
    c === ')' || c === '"' || c === '\'') {
    return null;
  }

  var resulting_string = this._read_escaped(this.__patterns.url);

  // Whitespace at the end is not part of the url, unless it is escaped
  var end = resulting_string.length;
  while (whitespace_char.test(resulting_string.charAt(end - 1)) && resulting_string.charAt(end - 2) !== '\\') {
    this._input.back();
    end--;
  }
  return this._create_token(TOKEN.WORD, resulting_string.substring(0, end));
};

Tokenizer.prototype._read_string = function(c) {
  if (c !== '"' && c !== '\'') {
    return null;
  }

  var resulting_string = this._input.next();
  resulting_string += this._read_escaped(c === '"' ? this.__patterns.double_quote : this.__patterns.single_quote);
  // If the closing quote is missing, the string ends at the end of the line
  if (this._input.peek() === c) {
    resulting_string += this._input.next();
  }

  return this._create_token(TOKEN.STRING, resulting_string);
};

Tokenizer.prototype._read_comment = function(c) {
  var token = null;
  var next = c === '/' ? this._input.peek(1) : null;
  if (next === '*') {
    var comment = this.__patterns.block_comment.read();
    var directives = directives_core.get_directives(comment);
    if (directives && directives.ignore === 'start') {
      comment += directives_core.readIgnored(this._input);
    }
    token = this._create_token(TOKEN.BLOCK_COMMENT, comment);
    token.directives = directives;
  } else if (next === '/') {
    token = this._create_token(TOKEN.COMMENT, this.__patterns.comment.read());
  }
  return token;
};

Tokenizer.prototype._read_interpolation = function(c, open_token) {
  if (this._handlebars && c === '{' && this._input.peek(1) === '{') {
    var expression = this.__patterns.handlebars.read();
    if (expression) {
      return this._create_token(TOKEN.WORD, expression);
    }
  }
  if ((c === '#' || c === '@') && this._input.peek(1) === '{') {
    return this._create_token(TOKEN.INTERPOLATION_OPEN, this._input.next() + this._input.next());
  } else if (c === '}' && open_token && open_token.type === TOKEN.INTERPOLATION_OPEN) {
    return this._create_token(TOKEN.INTERPOLATION_CLOSE, this._input.next());
  }
  return null;
};

Tokenizer.prototype._read_name = function(c) {
  if (c !== '$' && c !== '@') {
    return null;
  }

  this._input.next();
  var name = this._read_escaped(this.__patterns.name);
  if (c === '$') {
    return this._create_token(name ? TOKEN.VARIABLE : TOKEN.OPERATOR, c + name);
  }
  return this._create_token(name ? TOKEN.AT_KEYWORD : TOKEN.UNKNOWN, c + name);
};

Tokenizer.prototype._read_punctuation = function(c) {
  var type = punctuation[c];
  return type ? this._create_token(type, this._input.next()) : null;
};

Tokenizer.prototype._read_word = function() {
  var resulting_string = this._read_escaped(this.__patterns.word);
  while (this._input.peek() === '#' && this._input.peek(1) !== '{') {
    resulting_string += this._input.next() + this._read_escaped(this.__patterns.word);
  }
  return this._create_token(TOKEN.WORD, resulting_string);
};

// Reads until the pattern stops at something other than an escaped character
Tokenizer.prototype._read_escaped = function(pattern) {
  var resulting_string = pattern.read();
  while (this._input.peek() === '\\') {
    resulting_string += this._input.next();
    if (this._input.hasNext()) {
      resulting_string += this._input.next() + pattern.read();
    }
  }
  return resulting_string;
};

module.exports.Tokenizer = Tokenizer;
module.exports.TOKEN = TOKEN;
