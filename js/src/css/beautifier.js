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

var Options = require('./options').Options;
var Output = require('../core/output').Output;
var Tokenizer = require('./tokenizer').Tokenizer;
var TOKEN = require('./tokenizer').TOKEN;

var lineBreak = /\r\n|[\r\n]/;
var allLineBreaks = /\r\n|[\r\n]/g;

// Comments marked QUIRK point out behavior that looks like a bug. It is kept for now
// because changing it changes the output.

function Beautifier(source_text, options) {
  this._source_text = source_text || '';
  // Allow the setting of language/file-type specific options
  // with inheritance of overall settings
  this._options = new Options(options);
  this._output = null;
  this._tokens = null;

  // https://developer.mozilla.org/en-US/docs/Web/CSS/At-rule
  this.NESTED_AT_RULE = {
    "page": true,
    "font-face": true,
    "keyframes": true,
    // also in CONDITIONAL_GROUP_RULE below
    "media": true,
    "supports": true,
    "document": true
  };
  this.CONDITIONAL_GROUP_RULE = {
    "media": true,
    "supports": true,
    "document": true
  };
  this.NON_SEMICOLON_NEWLINE_PROPERTY = [
    "grid-template-areas",
    "grid-template",
    "grid"
  ];

}

// Marks the whitespace before the next token as handled, so that it isn't
// preserved as a space.
// When preserve_newlines is true, outputs new lines for the newlines in it; if
// the user has preserve_newlines off, only the first one will be output.
Beautifier.prototype.skip_whitespace = function(preserve_newlines) {
  this._whitespace_handled = true;
  if (preserve_newlines) {
    var newlines = this._tokens.peek().newlines;
    for (var i = 0; i < newlines && (i === 0 || i < this._options.max_preserve_newlines); i++) {
      this._output.add_new_line(true);
    }
  }
};

Beautifier.prototype.print_string = function(output_string) {
  this._output.set_indent(this._indentLevel);
  this._output.non_breaking_space = true;
  this._output.add_token(output_string);
};

Beautifier.prototype.print_token = function(token) {
  this.print_string(token.text);
};

Beautifier.prototype.preserve_single_space = function() {
  if (this._is_after_space) {
    this._output.space_before_token = true;
  }
};

Beautifier.prototype.indent = function() {
  this._indentLevel++;
};

Beautifier.prototype.outdent = function() {
  if (this._indentLevel > 0) {
    this._indentLevel--;
  }
};

/*_____________________--------------------_____________________*/

Beautifier.prototype.beautify = function() {
  if (this._options.disabled) {
    return this._source_text;
  }

  var source_text = this._source_text;
  var eol = this._options.eol;
  if (eol === 'auto') {
    eol = '\n';
    if (source_text && lineBreak.test(source_text || '')) {
      eol = source_text.match(lineBreak)[0];
    }
  }


  // HACK: newline parsing inconsistent. This brute force normalizes the this._input.
  source_text = source_text.replace(allLineBreaks, '\n');

  // reset
  var baseIndentString = source_text.match(/^[\t ]*/)[0];

  this._output = new Output(this._options, baseIndentString);
  this._tokens = new Tokenizer(source_text, this._options).tokenize();
  this.look_ahead();
  this._indentLevel = 0;
  this._nestedLevel = 0;
  this._parenLevel = 0;
  this._bracketLevel = 0; // Tracks nested square brackets; reset at '{', '}' and ';'

  this._insideRule = false;
  // This is the value side of a property value pair (blue in the following ex)
  // label { content: blue }
  this._insidePropertyValue = false;
  this._enteringConditionalGroup = false;
  this._insideNonNestedAtRule = false;
  this._insideScssMap = false;
  this._insideNonSemiColonValues = false;
  this._insideAtRulePrelude = false; // from an "@name" to the next "{", "}" or ";"

  this._whitespace_handled = false;
  this._is_after_space = false;
  // The token that was handled before this one. A handler can take more tokens than the one
  // it is called for, so this isn't always the token directly before this one.
  this._previous = this._tokens.peek().previous;

  var token = this._tokens.next();
  while (token) {
    this._is_after_space = !this._whitespace_handled && token.full_whitespace_before !== '';
    this._whitespace_handled = false;
    this.handle_token(token);
    this._previous = token;
    token = this._tokens.next();
  }

  return this._output.get_code(eol);
};

// Goes through the tokens once, from the last to the first, to find things that
// depend on the tokens after them. Doing it backwards keeps it linear.
//
// name_delimited: for a variable or at-rule, whether a space or a colon comes before
// any other punctuation.
// block_ahead: for a colon or comma, whether a block opens before the current declaration,
// block, or parenthesis ends, which means the colon or comma is part of a selector.
Beautifier.prototype.look_ahead = function() {
  var token = null;
  while (this._tokens.hasNext()) {
    token = this._tokens.next();
  }
  this._tokens.restart();

  var name_delimited = false;
  var block_opens = false; // the next one of "{", "}" and ";" is "{"
  var unmatched_parens = 0; // number of ")" before it that have no "("

  while (token.type !== TOKEN.START) {
    var structure = '';
    switch (token.type) {
      case TOKEN.VARIABLE:
      case TOKEN.AT_KEYWORD:
        token.name_delimited = name_delimited;
        break;
      case TOKEN.COLON:
        // "a:{" has nested properties
        token.block_ahead = block_opens && unmatched_parens === 0 &&
          !(token.next.type === TOKEN.BLOCK_OPEN && !token.next.full_whitespace_before);
        name_delimited = true;
        break;
      case TOKEN.COMMA:
        token.block_ahead = block_opens && unmatched_parens === 0;
        name_delimited = false;
        break;
      case TOKEN.BLOCK_OPEN:
      case TOKEN.BLOCK_CLOSE:
      case TOKEN.SEMICOLON:
      case TOKEN.PAREN_OPEN:
      case TOKEN.PAREN_CLOSE:
        structure = token.text;
        name_delimited = false;
        break;
      case TOKEN.BLOCK_COMMENT:
        if (token.directives && token.directives.ignore === 'start') {
          // An ignored region is not a comment, blocks can open and close in it
          structure = token.text;
        }
        name_delimited = false;
        break;
      case TOKEN.OPERATOR:
        if (token.text === '/') {
          name_delimited = false;
        }
        break;
      case TOKEN.WORD:
      case TOKEN.EXCLAMATION:
      case TOKEN.PARENT_SELECTOR:
      case TOKEN.UNKNOWN:
        break;
      default:
        name_delimited = false;
        break;
    }

    for (var i = structure.length - 1; i >= 0; i--) {
      var c = structure.charAt(i);
      if (c === '{' || c === '}' || c === ';') {
        block_opens = c === '{';
        unmatched_parens = 0;
      } else if (c === ')') {
        unmatched_parens++;
      } else if (c === '(' && unmatched_parens > 0) {
        unmatched_parens--;
      }
    }

    if (token.full_whitespace_before.indexOf(' ') !== -1) {
      name_delimited = true;
    }
    token = token.previous;
  }
};

Beautifier.prototype.handle_token = function(token) {
  switch (token.type) {
    case TOKEN.BLOCK_COMMENT:
      this.handle_block_comment(token);
      break;
    case TOKEN.COMMENT:
      this.handle_comment(token);
      break;
    case TOKEN.VARIABLE:
      this.handle_variable(token);
      break;
    case TOKEN.AT_KEYWORD:
    case TOKEN.UNKNOWN:
      this.handle_at_keyword(token);
      break;
    case TOKEN.INTERPOLATION_OPEN:
      this.handle_interpolation(token);
      break;
    case TOKEN.BLOCK_OPEN:
      this.handle_block_open(token);
      break;
    case TOKEN.BLOCK_CLOSE:
      this.handle_block_close(token);
      break;
    case TOKEN.COLON:
      this.handle_colon(token);
      break;
    case TOKEN.STRING:
      this.handle_string(token);
      break;
    case TOKEN.SEMICOLON:
      this.handle_semicolon(token);
      break;
    case TOKEN.PAREN_OPEN:
      this.handle_paren_open(token);
      break;
    case TOKEN.PAREN_CLOSE:
      this.handle_paren_close(token);
      break;
    case TOKEN.BRACKET_OPEN:
      // QUIRK: a newline after "[" becomes a space, and one before "]" is removed
      this.preserve_single_space();
      this.print_token(token);
      this._bracketLevel++;
      break;
    case TOKEN.BRACKET_CLOSE:
      this._bracketLevel = Math.max(0, this._bracketLevel - 1);
      this.print_token(token);
      this.preserve_grid_row_after_group();
      break;
    case TOKEN.COMMA:
      this.handle_comma(token);
      break;
    case TOKEN.OPERATOR:
      this.handle_operator(token);
      break;
    case TOKEN.EQUALS:
      this.handle_equals(token);
      break;
    case TOKEN.EXCLAMATION:
      this.handle_exclamation(token);
      break;
    case TOKEN.EOF:
      break;
    default:
      this.handle_word(token);
      break;
  }
};

// A comment after a semicolon belongs to what is before it if nothing else follows on its line.
Beautifier.prototype.is_end_of_line_comment = function(token) {
  return token.type === TOKEN.BLOCK_COMMENT && !token.directives &&
    token.previous.type === TOKEN.SEMICOLON && this._parenLevel === 0 &&
    !token.newlines && !/[\n\r]/.test(token.text) &&
    (token.next.newlines > 0 || token.next.type === TOKEN.BLOCK_CLOSE || token.next.type === TOKEN.EOF);
};

Beautifier.prototype.handle_block_comment = function(token) {
  if (this.is_end_of_line_comment(token)) {
    this._output.space_before_token = true;
  } else {
    // Start other block comments on a new line.
    // This handles scenarios where minified code is being beautified.
    this._output.add_new_line();
  }
  this.print_token(token);

  // Ensures any new lines following the comment are preserved
  this.skip_whitespace(true);

  // Block comments are followed by a new line so they don't
  // share a line with other properties
  this._output.add_new_line();
};

Beautifier.prototype.handle_comment = function(token) {
  // Preserves the space before a comment
  // on the same line as a rule
  this._output.space_before_token = true;
  this.print_token(token);

  // Ensures any new lines following the comment are preserved
  this.skip_whitespace(true);
};

// Prints everything from the token to the last token exactly as in the source
Beautifier.prototype.print_source = function(token, last) {
  var text = token.text;
  while (token !== last) {
    token = this._tokens.next();
    text += token.full_whitespace_before + token.text;
  }
  this.print_string(text);
};

Beautifier.prototype.handle_interpolation = function(token) {
  this.preserve_single_space();
  this.print_source(token, token.closed || token);
};

// Prints a variable or at-rule name, and returns the last token that was printed.
Beautifier.prototype.print_name = function(token) {
  var last = token;
  this.preserve_single_space();
  if (token.name_delimited) {
    // QUIRK: everything before the space, newline or colon is printed like a part of the
    // name, so "$a>$b " and "$a+1 " are not formatted
    while (last.type !== TOKEN.COLON && last.next.type !== TOKEN.EOF && !/[ \n]/.test(last.next.full_whitespace_before)) {
      last = last.next;
    }
    this.print_source(token, last);
    this._output.space_before_token = true;
    this.preserve_grid_row();
  } else {
    this.print_token(token);
    this.preserve_grid_row();
  }
  return last;
};

Beautifier.prototype.handle_variable = function(token) {
  var last = this.print_name(token);

  // might be sass variable
  if (!this._insideScssMap && this._parenLevel === 0 && last.type === TOKEN.COLON) {
    this._insidePropertyValue = true;
    this.indent();
  }
};

Beautifier.prototype.handle_at_keyword = function(token) {
  this._insideAtRulePrelude = true;
  var last = this.print_name(token);
  // QUIRK: the name is ignored if anything other than a space or colon follows it, so
  // "@media(" and "@font-face{" are treated as non-nested at-rules
  var name = token.name_delimited && last === token ? token.text.substring(1) : '';

  if (this._parenLevel === 0 && last.type === TOKEN.COLON) {
    // might be less variable
    this._insidePropertyValue = true;
    this.indent();
  } else if (this.NESTED_AT_RULE.hasOwnProperty(name)) {
    // might be a nesting at-rule
    this._nestedLevel += 1;
    if (this.CONDITIONAL_GROUP_RULE.hasOwnProperty(name)) {
      this._enteringConditionalGroup = true;
    }
  } else if (this._parenLevel === 0 && !this._insidePropertyValue) {
    // might be a non-nested at-rule
    this._insideNonNestedAtRule = true;
  }
};

Beautifier.prototype.handle_block_open = function(token) {
  this._bracketLevel = 0;
  token.inside_rule = this._insideRule;
  this._insideAtRulePrelude = false;
  if (this._insidePropertyValue) {
    this._insidePropertyValue = false;
    this.outdent();
  }

  // non nested at rule becomes nested
  this._insideNonNestedAtRule = false;

  // when entering conditional groups, only rulesets are allowed
  if (this._enteringConditionalGroup) {
    this._enteringConditionalGroup = false;
    this._insideRule = (this._indentLevel >= this._nestedLevel);
  } else {
    // otherwise, declarations are also allowed
    this._insideRule = (this._indentLevel >= this._nestedLevel - 1);
  }
  if (this._options.newline_between_rules && this._insideRule) {
    // no empty line if the "{" continues from a block, as in "}, {"
    var line = this._output.just_added_newline() ? this._output.previous_line : this._output.current_line;
    var line_start = line && line.item(0);
    if (line_start !== '{' && line_start !== '}') {
      // comments and the other selectors of the rule stay attached to it
      this._output.ensure_empty_line_above(/^\/[*\/]/, ',');
    }
  }

  this._output.space_before_token = true;

  // The difference in print_token and indent order is necessary to indent the '{' correctly
  if (this._options.brace_style === 'expand') {
    this._output.add_new_line();
    this.print_token(token);
    this.indent();
    this._output.set_indent(this._indentLevel);
  } else {
    // inside mixin and first param is object
    if (token.previous.type === TOKEN.PAREN_OPEN) {
      this._output.space_before_token = false;
    }
    if (!this.skips_block_indent(token)) {
      this.indent();
    }
    this.print_token(token);
  }

  this.skip_whitespace(true);
  this._output.add_new_line();
};

// A block that starts an argument isn't indented, the parenthesis around it already is.
Beautifier.prototype.skips_block_indent = function(block_open) {
  return this._options.brace_style !== 'expand' &&
    (block_open.previous.type === TOKEN.PAREN_OPEN || block_open.previous.type === TOKEN.COMMA);
};

Beautifier.prototype.handle_block_close = function(token) {
  this._bracketLevel = 0;
  this._insideAtRulePrelude = false;
  this.outdent();
  this._output.add_new_line();
  if (token.previous.type === TOKEN.BLOCK_OPEN) {
    this._output.trim(true);
  }

  if (this._insidePropertyValue) {
    this.outdent();
    this._insidePropertyValue = false;
  }
  this.print_token(token);
  if (token.parent && token.opened && this.skips_block_indent(token.opened)) {
    // only the "}" is outdented, what follows is still inside whatever is around the block
    this.indent();
  }
  // back to what is around the block, more declarations can follow in a rule
  this._insideRule = token.opened !== null && token.opened.inside_rule;
  // the last declaration in a block may not have a ";"
  this._insideNonSemiColonValues = false;
  if (this._nestedLevel) {
    this._nestedLevel--;
  }

  this.skip_whitespace(true);
  this._output.add_new_line();

  var next_type = this._tokens.peek().type;
  // a "," after a block that is an argument stays on the line of the "}"
  var next_argument = next_type === TOKEN.COMMA && token.opened && token.parent !== null && token.parent.type === TOKEN.PAREN_OPEN;
  if (this._options.newline_between_rules && !this._output.just_added_blankline()) {
    if (next_type !== TOKEN.BLOCK_CLOSE) {
      this._output.add_new_line(true);
    }
  }
  if (next_type === TOKEN.PAREN_CLOSE || next_argument) {
    this._output.trim(true);
    if (this._options.brace_style === "expand" && !next_argument) {
      this._output.add_new_line(true);
    }
  }
};

// True for the colon in "@media (max-width : 1px)", but not in "@supports selector(a :hover)"
Beautifier.prototype.is_feature_colon = function(token) {
  var paren = token.parent;
  return this._enteringConditionalGroup && paren && paren.type === TOKEN.PAREN_OPEN &&
    (paren.previous.type !== TOKEN.WORD || paren.full_whitespace_before);
};

Beautifier.prototype.handle_colon = function(token) {
  if (!token.full_whitespace_before && !token.block_ahead) {
    // QUIRK: this only looks at the end, so "my-grid-template" counts too
    var property = token.previous.text.toLowerCase();
    for (var i = 0; i < this.NON_SEMICOLON_NEWLINE_PROPERTY.length; i++) {
      if (property.slice(-this.NON_SEMICOLON_NEWLINE_PROPERTY[i].length) === this.NON_SEMICOLON_NEWLINE_PROPERTY[i]) {
        this._insideNonSemiColonValues = true;
        break;
      }
    }
  }

  if ((this._insideRule || this._enteringConditionalGroup) &&
    !this._insideNonNestedAtRule && this._parenLevel === 0 && !token.block_ahead &&
    !(token.previous.type === TOKEN.PARENT_SELECTOR && !token.full_whitespace_before)) {
    // 'property: value' delimiter
    // which could be in a conditional group query

    this.print_token(token);
    if (!this._insidePropertyValue) {
      this._insidePropertyValue = true;
      this._output.space_before_token = true;
      this.skip_whitespace(true);
      this.indent();
    }
  } else {
    // sass/less parent reference don't use a space
    // sass nested pseudo-class don't use a space

    // preserve space before pseudoclasses/pseudoelements, as it means "in any child"
    // QUIRK: a space counts here even if it was already skipped
    // A space after a comma is up to handle_comma
    if (this.is_feature_colon(token)) {
      this._output.space_before_token = false;
    } else if (token.previous.type !== TOKEN.COMMA &&
      (this._is_after_space || / $/.test(token.full_whitespace_before))) {
      this._output.space_before_token = true;
    }

    // pseudo-class, or pseudo-element if there is a second colon
    this.print_token(token);
    var next = this._tokens.peek();
    if (next.type === TOKEN.COLON && !next.full_whitespace_before) {
      this.print_token(this._tokens.next());
    }
  }
};

Beautifier.prototype.handle_string = function(token) {
  this.add_space_after_string();
  this.preserve_single_space();
  this.print_token(token);
  this.skip_whitespace(true);
};

// QUIRK: this adds a space even if there was none, so '"a"+b' becomes '"a" +b'
Beautifier.prototype.add_space_after_string = function() {
  if (this._previous.type === TOKEN.STRING) {
    this._output.space_before_token = true;
  }
};

Beautifier.prototype.handle_semicolon = function(token) {
  this._bracketLevel = 0;
  this._insideAtRulePrelude = false;
  this._insideNonSemiColonValues = false;
  if (this._parenLevel === 0) {
    if (this._insidePropertyValue) {
      this.outdent();
      this._insidePropertyValue = false;
    }
    this._insideNonNestedAtRule = false;
    this.print_token(token);
    this.skip_whitespace(true);

    // This maintains single line comments on the same line
    var next = this._tokens.peek();
    if (next.type !== TOKEN.COMMENT && !this.is_end_of_line_comment(next)) {
      this._output.add_new_line();
    }
  } else {
    this.print_token(token);
    this.skip_whitespace(true);
    this._output.space_before_token = true;
  }
};

Beautifier.prototype.handle_paren_open = function(token) {
  this.preserve_single_space();
  if (token.previous.type === TOKEN.WORD && token.previous.text.toLowerCase() === 'with') {
    this._output.space_before_token = true;
  }
  this.print_token(token);

  // handle scss/sass map
  if (!this._insideScssMap && this._insidePropertyValue && this._options.selector_separator_newline &&
    this._previous.type === TOKEN.VARIABLE && this._previous.name_delimited) {
    this._output.add_new_line();
    this._insideScssMap = true;
  } else {
    this.skip_whitespace(false);
    this._parenLevel++;
    this.indent();
  }
};

Beautifier.prototype.handle_paren_close = function(token) {
  if (this._parenLevel) {
    this._parenLevel--;
    this.outdent();
    this.print_token(token);
    this.preserve_grid_row_after_group();
  } else if (this._insideScssMap) {
    this._insideScssMap = false;
    // Align ')' with the variable, then let the semicolon or brace end the declaration.
    this.outdent();
    this._output.add_new_line();
    this.print_token(token);
    this.indent();
  } else {
    this.print_token(token);
  }
};

// Whether the comma is between two selectors of a selector list
Beautifier.prototype.is_selector_comma = function(token, next) {
  return token.block_ahead && !this._insidePropertyValue &&
    !this._insideNonNestedAtRule && !this._insideAtRulePrelude &&
    this._parenLevel === 0 && this._bracketLevel === 0 &&
    // the commas of a LESS guard, "when (a), (b)" or "when (a), not (b)", separate conditions
    next.type !== TOKEN.PAREN_OPEN && next.text !== 'not';
};

Beautifier.prototype.handle_comma = function(token) {
  var next = this._tokens.peek();
  this.print_token(token);
  // selector_separator only applies to selector lists, everything else is "default"
  var separator = this.is_selector_comma(token, next) ? this._options.selector_separator : 'default';
  if (this._bracketLevel > 0 && !next.newlines) {
    // Inside [...] (Tailwind arbitrary values, SCSS lists) with no newline after
    // the comma: keep one space if the source had whitespace, otherwise none.
    this.skip_whitespace(false);
    if (next.full_whitespace_before) {
      this._output.space_before_token = true;
    }
  } else {
    // "space" and "none" also remove the newlines in the source, except before a comment
    this.skip_whitespace(separator === 'default' || separator === 'newline' ||
      next.type === TOKEN.COMMENT || next.type === TOKEN.BLOCK_COMMENT);
    if (separator === 'newline' || (separator === 'default' && this._options.selector_separator_newline &&
        (!this._insidePropertyValue || this._insideScssMap) &&
        this._parenLevel === 0 && !this._insideNonNestedAtRule)) {
      this._output.add_new_line();
    } else {
      this._output.space_before_token = separator !== 'none';
    }
  }
};

Beautifier.prototype.handle_operator = function(token) {
  var next = this._tokens.peek();
  if (this._parenLevel > 0 && (token.text === '>' || token.text === '<') &&
    next.type === TOKEN.EQUALS && !next.full_whitespace_before) {
    // Media query range operator: >= or <=
    // Ensure a single space before and after the operator
    this._output.space_before_token = true;
    this.print_token(token);
    this.print_token(this._tokens.next());
    this.skip_whitespace(false);
    this._output.space_before_token = true;
  } else if ((token.text === '>' || token.text === '+' || token.text === '~') &&
    !this._insidePropertyValue && this._parenLevel === 0 &&
    // "~=" and ">=" are not combinators
    !(next.type === TOKEN.EQUALS && !next.full_whitespace_before)) {
    // handle combinator spacing
    // QUIRK: ">" may also be a comparison, so "$a > 2" becomes "$a >2" without
    // space_around_combinator
    if (this._options.space_around_combinator) {
      this._output.space_before_token = true;
      this.print_token(token);
      this._output.space_before_token = true;
    } else {
      this.print_token(token);
      // squash extra whitespace
      this.skip_whitespace(false);
    }
  } else if (this._bracketLevel > 0 && '~|^$*'.indexOf(token.text) !== -1 &&
    next.type === TOKEN.EQUALS && !next.full_whitespace_before) {
    // attribute selector operator: no space before it, handle_equals removes the one after
    this._output.space_before_token = false;
    this.print_token(token);
  } else {
    this.handle_word(token);
  }
};

Beautifier.prototype.handle_equals = function(token) {
  // no whitespace before or after
  this.print_token(token);

  // scss comparison operators (==, !=, <=, >=) keep the space after them
  var previous = token.previous;
  if (previous.type !== TOKEN.EQUALS && previous.type !== TOKEN.EXCLAMATION &&
    previous.text !== '<' && previous.text !== '>') {
    this.skip_whitespace(false);
  }
};

Beautifier.prototype.handle_exclamation = function(token) {
  // !important
  // QUIRK: a space after it is kept, as in "! important"
  this._output.space_before_token = true;
  this.print_token(token);
};

Beautifier.prototype.handle_word = function(token) {
  this.add_space_after_string();
  this.preserve_single_space();
  this.print_token(token);
  this.preserve_grid_row();
};

// Grid templates have one row on each line
Beautifier.prototype.preserve_grid_row = function() {
  if (this._insideNonSemiColonValues && /\n/.test(this._tokens.peek().full_whitespace_before)) {
    this._output.add_new_line();
  }
};

// A row can also end in "]" or ")". A line break inside brackets, parentheses or a SCSS map
// doesn't end a row.
Beautifier.prototype.preserve_grid_row_after_group = function() {
  if (this._insidePropertyValue && !this._insideScssMap && this._parenLevel === 0 && this._bracketLevel === 0) {
    this.preserve_grid_row();
  }
};

module.exports.Beautifier = Beautifier;
