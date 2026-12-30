/* AUTO-GENERATED. DO NOT MODIFY. */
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


 CSS Beautifier
---------------

    Written by Harutyun Amirjanyan, (amirjanyan@gmail.com)

    Based on code initially developed by: Einar Lielmanis, <einar@beautifier.io>
        https://beautifier.io/

    Usage:
        css_beautify(source_text);
        css_beautify(source_text, options);

    The options are (default in brackets):
        indent_size (4)                         — indentation size,
        indent_char (space)                     — character to indent with,
        selector_separator ("default")          - what goes between selectors:
                                                  "newline" ("a,\nbr"), "space" ("a, br"),
                                                  "none" ("a,br"), or "default"
        end_with_newline (false)                - end with a newline
        newline_between_rules (true)            - add a new line after every css rule
        space_around_selector_separator (false) - ensure space around selector separators:
                                                  '>', '+', '~' (e.g. "a>b" -> "a > b")
    e.g

    css_beautify(css_source_text, {
      'indent_size': 1,
      'indent_char': '\t',
      'selector_separator': 'space',
      'end_with_newline': false,
      'newline_between_rules': true,
      'space_around_selector_separator': true
    });
*/

// http://www.w3.org/TR/CSS21/syndata.html#tokenization
// http://www.w3.org/TR/css3-syntax/

(function() {

/* GENERATED_BUILD_OUTPUT */
var legacy_beautify_css;
/******/ (() => { // webpackBootstrap
/******/ 	"use strict";
/******/ 	var __webpack_modules__ = ([
/* 0 */,
/* 1 */,
/* 2 */
/***/ ((module) => {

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



function OutputLine(parent) {
  this.__parent = parent;
  this.__character_count = 0;
  // use indent_count as a marker for this.__lines that have preserved indentation
  this.__indent_count = -1;
  this.__alignment_count = 0;
  this.__wrap_point_index = 0;
  this.__wrap_point_character_count = 0;
  this.__wrap_point_indent_count = -1;
  this.__wrap_point_alignment_count = 0;

  this.__items = [];
}

OutputLine.prototype.clone_empty = function() {
  var line = new OutputLine(this.__parent);
  line.set_indent(this.__indent_count, this.__alignment_count);
  return line;
};

OutputLine.prototype.item = function(index) {
  if (index < 0) {
    return this.__items[this.__items.length + index];
  } else {
    return this.__items[index];
  }
};

OutputLine.prototype.has_match = function(pattern) {
  // match across items: in "{{# if" the block symbol and the name are separate items
  return pattern.test(this.__items.join(''));
};

OutputLine.prototype.set_indent = function(indent, alignment) {
  if (this.is_empty()) {
    this.__indent_count = indent || 0;
    this.__alignment_count = alignment || 0;
    this.__character_count = this.__parent.get_indent_size(this.__indent_count, this.__alignment_count);
  }
};

OutputLine.prototype._set_wrap_point = function() {
  if (this.__parent.wrap_line_length) {
    this.__wrap_point_index = this.__items.length;
    this.__wrap_point_character_count = this.__character_count;
    this.__wrap_point_indent_count = this.__parent.next_line.__indent_count;
    this.__wrap_point_alignment_count = this.__parent.next_line.__alignment_count;
  }
};

OutputLine.prototype._should_wrap = function() {
  return this.__wrap_point_index &&
    this.__character_count > this.__parent.wrap_line_length &&
    this.__wrap_point_character_count > this.__parent.next_line.__character_count;
};

OutputLine.prototype._allow_wrap = function() {
  if (this._should_wrap()) {
    this.__parent.add_new_line();
    var next = this.__parent.current_line;
    next.set_indent(this.__wrap_point_indent_count, this.__wrap_point_alignment_count);
    next.__items = this.__items.slice(this.__wrap_point_index);
    this.__items = this.__items.slice(0, this.__wrap_point_index);

    next.__character_count += this.__character_count - this.__wrap_point_character_count;
    this.__character_count = this.__wrap_point_character_count;

    if (next.__items[0] === " ") {
      next.__items.splice(0, 1);
      next.__character_count -= 1;
    }
    return true;
  }
  return false;
};

OutputLine.prototype.is_empty = function() {
  return this.__items.length === 0;
};

// true if the line holds nothing but indentation preserved from the input
OutputLine.prototype.is_preserved_indent = function() {
  return this.__indent_count === -1 && this.__items.length === 1;
};

OutputLine.prototype.last = function() {
  if (!this.is_empty()) {
    return this.__items[this.__items.length - 1];
  } else {
    return null;
  }
};

OutputLine.prototype.push = function(item) {
  this.__items.push(item);
  var last_newline_index = item.lastIndexOf('\n');
  if (last_newline_index !== -1) {
    this.__character_count = item.length - last_newline_index;
  } else {
    this.__character_count += item.length;
  }
};

OutputLine.prototype.pop = function() {
  var item = null;
  if (!this.is_empty()) {
    item = this.__items.pop();
    this.__character_count -= item.length;
  }
  return item;
};


OutputLine.prototype._remove_indent = function() {
  if (this.__indent_count > 0) {
    this.__indent_count -= 1;
    this.__character_count -= this.__parent.indent_size;
  }
};

OutputLine.prototype._remove_wrap_indent = function() {
  if (this.__wrap_point_indent_count > 0) {
    this.__wrap_point_indent_count -= 1;
  }
};
OutputLine.prototype.trim = function() {
  while (this.last() === ' ') {
    this.__items.pop();
    this.__character_count -= 1;
  }
};

OutputLine.prototype.toString = function() {
  var result = '';
  if (this.is_empty()) {
    if (this.__parent.indent_empty_lines) {
      result = this.__parent.get_indent_string(this.__indent_count);
    }
  } else {
    result = this.__parent.get_indent_string(this.__indent_count, this.__alignment_count);
    result += this.__items.join('');
  }
  return result;
};

function IndentStringCache(options, baseIndentString) {
  this.__cache = [''];
  this.__indent_size = options.indent_size;
  this.__indent_string = options.indent_char;
  if (!options.indent_with_tabs) {
    this.__indent_string = new Array(options.indent_size + 1).join(options.indent_char);
  }

  // Set to null to continue support for auto detection of base indent
  baseIndentString = baseIndentString || '';
  if (options.indent_level > 0) {
    baseIndentString = new Array(options.indent_level + 1).join(this.__indent_string);
  }

  this.__base_string = baseIndentString;
  this.__base_string_length = baseIndentString.length;
}

IndentStringCache.prototype.get_indent_size = function(indent, column) {
  var result = this.__base_string_length;
  column = column || 0;
  if (indent < 0) {
    result = 0;
  }
  result += indent * this.__indent_size;
  result += column;
  return result;
};

IndentStringCache.prototype.get_indent_string = function(indent_level, column) {
  var result = this.__base_string;
  column = column || 0;
  if (indent_level < 0) {
    indent_level = 0;
    result = '';
  }
  column += indent_level * this.__indent_size;
  this.__ensure_cache(column);
  result += this.__cache[column];
  return result;
};

IndentStringCache.prototype.__ensure_cache = function(column) {
  while (column >= this.__cache.length) {
    this.__add_column();
  }
};

IndentStringCache.prototype.__add_column = function() {
  var column = this.__cache.length;
  var indent = 0;
  var result = '';
  if (this.__indent_size && column >= this.__indent_size) {
    indent = Math.floor(column / this.__indent_size);
    column -= indent * this.__indent_size;
    result = new Array(indent + 1).join(this.__indent_string);
  }
  if (column) {
    result += new Array(column + 1).join(' ');
  }

  this.__cache.push(result);
};

function Output(options, baseIndentString) {
  this.__indent_cache = new IndentStringCache(options, baseIndentString);
  this.raw = false;
  this._end_with_newline = options.end_with_newline;
  this.indent_size = options.indent_size;
  this.wrap_line_length = options.wrap_line_length;
  this.indent_empty_lines = options.indent_empty_lines;
  this.__lines = [];
  this.previous_line = null;
  this.current_line = null;
  this.next_line = new OutputLine(this);
  this.space_before_token = false;
  this.non_breaking_space = false;
  this.previous_token_wrapped = false;
  // initialize
  this.__add_outputline();
}

Output.prototype.__add_outputline = function() {
  this.previous_line = this.current_line;
  this.current_line = this.next_line.clone_empty();
  this.__lines.push(this.current_line);
};

Output.prototype.get_line_number = function() {
  return this.__lines.length;
};

Output.prototype.get_indent_string = function(indent, column) {
  return this.__indent_cache.get_indent_string(indent, column);
};

Output.prototype.get_indent_size = function(indent, column) {
  return this.__indent_cache.get_indent_size(indent, column);
};

Output.prototype.is_empty = function() {
  return !this.previous_line && this.current_line.is_empty();
};

Output.prototype.add_new_line = function(force_newline) {
  // never newline at the start of file
  // otherwise, newline only if we didn't just add one or we're forced
  if (this.is_empty() ||
    (!force_newline && this.just_added_newline())) {
    return false;
  }

  // if raw output is enabled, don't print additional newlines,
  // but still return True as though you had
  if (!this.raw) {
    this.__add_outputline();
  }
  return true;
};

Output.prototype.get_code = function(eol) {
  this.trim(true);

  // handle some edge cases where the last tokens
  // has text that ends with newline(s)
  var last_item = this.current_line.pop();
  if (last_item) {
    if (last_item[last_item.length - 1] === '\n') {
      last_item = last_item.replace(/\n+$/g, '');
    }
    this.current_line.push(last_item);
  }

  if (this._end_with_newline) {
    this.__add_outputline();
  }

  var sweet_code = this.__lines.join('\n');

  if (eol !== '\n') {
    sweet_code = sweet_code.replace(/[\n]/g, eol);
  }
  return sweet_code;
};

Output.prototype.set_wrap_point = function() {
  this.current_line._set_wrap_point();
};

Output.prototype.set_indent = function(indent, alignment) {
  indent = indent || 0;
  alignment = alignment || 0;

  // Next line stores alignment values
  this.next_line.set_indent(indent, alignment);

  // Never indent your first output indent at the start of the file
  if (this.__lines.length > 1) {
    this.current_line.set_indent(indent, alignment);
    return true;
  }

  this.current_line.set_indent();
  return false;
};

Output.prototype.add_raw_token = function(token) {
  for (var x = 0; x < token.newlines; x++) {
    this.__add_outputline();
  }
  this.current_line.set_indent(-1);
  this.current_line.push(token.whitespace_before);
  this.current_line.push(token.text);
  this.space_before_token = false;
  this.non_breaking_space = false;
  this.previous_token_wrapped = false;
};

Output.prototype.add_token = function(printable_token) {
  this.__add_space_before_token();
  this.current_line.push(printable_token);
  this.space_before_token = false;
  this.non_breaking_space = false;
  this.previous_token_wrapped = this.current_line._allow_wrap();
};

Output.prototype.__add_space_before_token = function() {
  if (this.space_before_token && !this.just_added_newline()) {
    if (!this.non_breaking_space) {
      this.set_wrap_point();
    }
    this.current_line.push(' ');
  }
};

Output.prototype.remove_indent = function(index) {
  var output_length = this.__lines.length;
  while (index < output_length) {
    this.__lines[index]._remove_indent();
    index++;
  }
  this.current_line._remove_wrap_indent();
};

Output.prototype.trim = function(eat_newlines) {
  eat_newlines = (eat_newlines === undefined) ? false : eat_newlines;

  this.current_line.trim();

  while (eat_newlines && this.__lines.length > 1 &&
    this.current_line.is_empty()) {
    this.__lines.pop();
    this.current_line = this.__lines[this.__lines.length - 1];
    this.current_line.trim();
  }

  this.previous_line = this.__lines.length > 1 ?
    this.__lines[this.__lines.length - 2] : null;
};

Output.prototype.just_added_newline = function() {
  return this.current_line.is_empty();
};

Output.prototype.just_added_blankline = function() {
  return this.is_empty() ||
    (this.current_line.is_empty() && this.previous_line.is_empty());
};

Output.prototype.ensure_empty_line_above = function(starts_with, ends_with) {
  var index = this.__lines.length - 2;
  while (index >= 0) {
    var potentialEmptyLine = this.__lines[index];
    if (potentialEmptyLine.is_empty() || potentialEmptyLine.item(-1) === '{') {
      // already separated, or first item in a block: no empty line needed
      break;
    } else if (!starts_with.test(potentialEmptyLine.item(0)) &&
      potentialEmptyLine.item(-1) !== ends_with) {
      this.__lines.splice(index + 1, 0, new OutputLine(this));
      this.previous_line = this.__lines[this.__lines.length - 2];
      break;
    }
    index--;
  }
};

module.exports.Output = Output;


/***/ }),
/* 3 */
/***/ ((module) => {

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



function Token(type, text, newlines, whitespace_before) {
  this.type = type;
  this.text = text;

  // comments_before are
  // comments that have a new line before them
  // and may or may not have a newline after
  // this is a set of comments before
  this.comments_before = null; /* inline comment*/


  // this.comments_after =  new TokenStream(); // no new line before and newline after
  this.newlines = newlines || 0;
  this.whitespace_before = whitespace_before || '';
  this.parent = null;
  this.next = null;
  this.previous = null;
  this.opened = null;
  this.closed = null;
  this.directives = null;
}


module.exports.Token = Token;


/***/ }),
/* 4 */,
/* 5 */,
/* 6 */
/***/ ((module) => {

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



function Options(options, merge_child_field) {
  this.raw_options = _mergeOpts(options, merge_child_field);

  // Support passing the source text back with no change
  this.disabled = this._get_boolean('disabled');

  this.eol = this._get_characters('eol', 'auto');
  this.end_with_newline = this._get_boolean('end_with_newline');
  this.indent_size = this._get_number('indent_size', 4);
  this.indent_char = this._get_characters('indent_char', ' ');
  this.indent_level = this._get_number('indent_level');

  this.preserve_newlines = this._get_boolean('preserve_newlines', true);
  this.max_preserve_newlines = this._get_number('max_preserve_newlines', 32786);
  if (!this.preserve_newlines) {
    this.max_preserve_newlines = 0;
  }

  this.indent_with_tabs = this._get_boolean('indent_with_tabs', this.indent_char === '\t');
  if (this.indent_with_tabs) {
    this.indent_char = '\t';

    // indent_size behavior changed after 1.8.6
    // It used to be that indent_size would be
    // set to 1 for indent_with_tabs. That is no longer needed and
    // actually doesn't make sense - why not use spaces? Further,
    // that might produce unexpected behavior - tabs being used
    // for single-column alignment. So, when indent_with_tabs is true
    // and indent_size is 1, reset indent_size to 4.
    if (this.indent_size === 1) {
      this.indent_size = 4;
    }
  }

  // Backwards compat with 1.3.x
  this.wrap_line_length = this._get_number('wrap_line_length', this._get_number('max_char'));

  this.indent_empty_lines = this._get_boolean('indent_empty_lines');

  // valid templating languages ['django', 'erb', 'handlebars', 'php', 'smarty', 'angular']
  // For now, 'auto' = all off for javascript, all except angular on for html (and inline javascript/css).
  // other values ignored
  this.templating = this._get_selection_list('templating', ['auto', 'none', 'angular', 'django', 'erb', 'handlebars', 'php', 'smarty'], ['auto']);
}

Options.prototype._get_array = function(name, default_value) {
  var option_value = this.raw_options[name];
  var result = default_value || [];
  if (typeof option_value === 'object') {
    if (option_value !== null && typeof option_value.concat === 'function') {
      result = option_value.concat();
    }
  } else if (typeof option_value === 'string') {
    result = option_value.split(/[^a-zA-Z0-9_\/\-]+/);
  }
  return result;
};

Options.prototype._get_boolean = function(name, default_value) {
  var option_value = this.raw_options[name];
  var result = option_value === undefined ? !!default_value : !!option_value;
  return result;
};

Options.prototype._get_characters = function(name, default_value) {
  var option_value = this.raw_options[name];
  var result = default_value || '';
  if (typeof option_value === 'string') {
    result = option_value.replace(/\\r/, '\r').replace(/\\n/, '\n').replace(/\\t/, '\t');
  }
  return result;
};

Options.prototype._get_number = function(name, default_value) {
  var option_value = this.raw_options[name];
  default_value = parseInt(default_value, 10);
  if (isNaN(default_value)) {
    default_value = 0;
  }
  var result = parseInt(option_value, 10);
  if (isNaN(result)) {
    result = default_value;
  }
  return result;
};

Options.prototype._get_selection = function(name, selection_list, default_value) {
  var result = this._get_selection_list(name, selection_list, default_value);
  if (result.length !== 1) {
    throw new Error(
      "Invalid Option Value: The option '" + name + "' can only be one of the following values:\n" +
      selection_list + "\nYou passed in: '" + this.raw_options[name] + "'");
  }

  return result[0];
};


Options.prototype._get_selection_list = function(name, selection_list, default_value) {
  if (!selection_list || selection_list.length === 0) {
    throw new Error("Selection list cannot be empty.");
  }

  default_value = default_value || [selection_list[0]];
  if (!this._is_valid_selection(default_value, selection_list)) {
    throw new Error("Invalid Default Value!");
  }

  var result = this._get_array(name, default_value);
  if (!this._is_valid_selection(result, selection_list)) {
    throw new Error(
      "Invalid Option Value: The option '" + name + "' can contain only the following values:\n" +
      selection_list + "\nYou passed in: '" + this.raw_options[name] + "'");
  }

  return result;
};

Options.prototype._is_valid_selection = function(result, selection_list) {
  return result.length && selection_list.length &&
    !result.some(function(item) { return selection_list.indexOf(item) === -1; });
};


// merges child options up with the parent options object
// Example: obj = {a: 1, b: {a: 2}}
//          mergeOpts(obj, 'b')
//
//          Returns: {a: 2}
function _mergeOpts(allOptions, childFieldName) {
  var finalOpts = {};
  allOptions = _normalizeOpts(allOptions);
  var name;

  for (name in allOptions) {
    if (name !== childFieldName) {
      finalOpts[name] = allOptions[name];
    }
  }

  //merge in the per type settings for the childFieldName
  if (childFieldName && allOptions[childFieldName]) {
    for (name in allOptions[childFieldName]) {
      finalOpts[name] = allOptions[childFieldName][name];
    }
  }
  return finalOpts;
}

function _normalizeOpts(options) {
  var convertedOpts = {};
  var key;

  for (key in options) {
    var newKey = key.replace(/-/g, "_");
    convertedOpts[newKey] = options[key];
  }
  return convertedOpts;
}

module.exports.Options = Options;
module.exports.normalizeOpts = _normalizeOpts;
module.exports.mergeOpts = _mergeOpts;


/***/ }),
/* 7 */,
/* 8 */
/***/ ((module) => {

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



var regexp_has_sticky = RegExp.prototype.hasOwnProperty('sticky');

function InputScanner(input_string) {
  this.__input = input_string || '';
  this.__input_length = this.__input.length;
  this.__position = 0;
}

InputScanner.prototype.restart = function() {
  this.__position = 0;
};

InputScanner.prototype.back = function() {
  if (this.__position > 0) {
    this.__position -= 1;
  }
};

InputScanner.prototype.hasNext = function() {
  return this.__position < this.__input_length;
};

InputScanner.prototype.next = function() {
  var val = null;
  if (this.hasNext()) {
    val = this.__input.charAt(this.__position);
    this.__position += 1;
  }
  return val;
};

InputScanner.prototype.peek = function(index) {
  var val = null;
  index = index || 0;
  index += this.__position;
  if (index >= 0 && index < this.__input_length) {
    val = this.__input.charAt(index);
  }
  return val;
};

// This is a JavaScript only helper function (not in python)
// Javascript doesn't have a match method
// and not all implementation support "sticky" flag.
// If they do not support sticky then both this.match() and this.test() method
// must get the match and check the index of the match.
// If sticky is supported and set, this method will use it.
// Otherwise it will check that global is set, and fall back to the slower method.
InputScanner.prototype.__match = function(pattern, index) {
  pattern.lastIndex = index;
  var pattern_match = pattern.exec(this.__input);

  if (pattern_match && !(regexp_has_sticky && pattern.sticky)) {
    if (pattern_match.index !== index) {
      pattern_match = null;
    }
  }

  return pattern_match;
};

InputScanner.prototype.test = function(pattern, index) {
  index = index || 0;
  index += this.__position;

  if (index >= 0 && index < this.__input_length) {
    return !!this.__match(pattern, index);
  } else {
    return false;
  }
};

InputScanner.prototype.testChar = function(pattern, index) {
  // test one character regex match
  var val = this.peek(index);
  pattern.lastIndex = 0;
  return val !== null && pattern.test(val);
};

InputScanner.prototype.match = function(pattern) {
  var pattern_match = this.__match(pattern, this.__position);
  if (pattern_match) {
    this.__position += pattern_match[0].length;
  } else {
    pattern_match = null;
  }
  return pattern_match;
};

InputScanner.prototype.read = function(starting_pattern, until_pattern, until_after) {
  var val = '';
  var match;
  if (starting_pattern) {
    match = this.match(starting_pattern);
    if (match) {
      val += match[0];
    }
  }
  if (until_pattern && (match || !starting_pattern)) {
    val += this.readUntil(until_pattern, until_after);
  }
  return val;
};

InputScanner.prototype.readUntil = function(pattern, until_after) {
  var val = '';
  var match_index = this.__position;
  pattern.lastIndex = this.__position;
  var pattern_match = pattern.exec(this.__input);
  if (pattern_match) {
    match_index = pattern_match.index;
    if (until_after) {
      match_index += pattern_match[0].length;
    }
  } else {
    match_index = this.__input_length;
  }

  val = this.__input.substring(this.__position, match_index);
  this.__position = match_index;
  return val;
};

InputScanner.prototype.readUntilAfter = function(pattern) {
  return this.readUntil(pattern, true);
};

InputScanner.prototype.get_regexp = function(pattern, match_from) {
  var result = null;
  var flags = 'g';
  if (match_from && regexp_has_sticky) {
    flags = 'y';
  }
  // strings are converted to regexp
  if (typeof pattern === "string" && pattern !== '') {
    // result = new RegExp(pattern.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&'), flags);
    result = new RegExp(pattern, flags);
  } else if (pattern) {
    result = new RegExp(pattern.source, flags);
  }
  return result;
};

InputScanner.prototype.get_literal_regexp = function(literal_string) {
  return RegExp(literal_string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&'));
};

/* css beautifier legacy helpers */
InputScanner.prototype.peekUntilAfter = function(pattern) {
  var start = this.__position;
  var val = this.readUntilAfter(pattern);
  this.__position = start;
  return val;
};

InputScanner.prototype.lookBack = function(testVal) {
  var start = this.__position - 1;
  return start >= testVal.length && this.__input.substring(start - testVal.length, start)
    .toLowerCase() === testVal;
};

module.exports.InputScanner = InputScanner;


/***/ }),
/* 9 */
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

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



var InputScanner = (__webpack_require__(8).InputScanner);
var Token = (__webpack_require__(3).Token);
var TokenStream = (__webpack_require__(10).TokenStream);
var WhitespacePattern = (__webpack_require__(11).WhitespacePattern);

var TOKEN = {
  START: 'TK_START',
  RAW: 'TK_RAW',
  EOF: 'TK_EOF'
};

var Tokenizer = function(input_string, options) {
  this._input = new InputScanner(input_string);
  this._options = options || {};
  this.__tokens = null;

  this._patterns = {};
  this._patterns.whitespace = new WhitespacePattern(this._input);
};

Tokenizer.prototype.tokenize = function() {
  this.start();
  while (this.read_token()) {} // jshint ignore:line
  return this.__tokens;
};

// To read one token at a time, call start() and then read_token(). A parser can
// then use what it knows about a token before the next one is read.
Tokenizer.prototype.start = function() {
  this._input.restart();
  this.__tokens = new TokenStream();
  this.__previous = new Token(TOKEN.START, '');
  this.__open_token = null;
  this.__open_stack = [];
  this._reset();
};

// Returns null after the end of the input.
Tokenizer.prototype.read_token = function() {
  var previous = this.__previous;
  if (previous.type === TOKEN.EOF) {
    return null;
  }

  var open_token = this.__open_token;
  var comments = null;
  var current = this._get_next_token(previous, open_token);
  while (this._is_comment(current)) {
    comments = comments || new TokenStream();
    comments.add(current);
    current = this._get_next_token(previous, open_token);
  }

  if (comments) {
    current.comments_before = comments;
  }

  current.parent = open_token;

  if (this._is_opening(current)) {
    this.__open_stack.push(open_token);
    this.__open_token = current;
  } else if (open_token && this._is_closing(current, open_token)) {
    current.opened = open_token;
    open_token.closed = current;
    this.__open_token = this.__open_stack.pop();
    current.parent = this.__open_token;
  }

  current.previous = previous;
  previous.next = current;

  this.__tokens.add(current);
  this.__previous = current;
  return current;
};


Tokenizer.prototype._is_first_token = function() {
  return this.__tokens.isEmpty();
};

Tokenizer.prototype._reset = function() {};

Tokenizer.prototype._get_next_token = function(previous_token, open_token) { // jshint unused:false
  this._readWhitespace();
  var resulting_string = this._input.read(/.+/g);
  if (resulting_string) {
    return this._create_token(TOKEN.RAW, resulting_string);
  } else {
    return this._create_token(TOKEN.EOF, '');
  }
};

Tokenizer.prototype._is_comment = function(current_token) { // jshint unused:false
  return false;
};

Tokenizer.prototype._is_opening = function(current_token) { // jshint unused:false
  return false;
};

Tokenizer.prototype._is_closing = function(current_token, open_token) { // jshint unused:false
  return false;
};

Tokenizer.prototype._create_token = function(type, text) {
  var token = new Token(type, text,
    this._patterns.whitespace.newline_count,
    this._patterns.whitespace.whitespace_before_token);
  return token;
};

Tokenizer.prototype._readWhitespace = function() {
  return this._patterns.whitespace.read();
};



module.exports.Tokenizer = Tokenizer;
module.exports.TOKEN = TOKEN;


/***/ }),
/* 10 */
/***/ ((module) => {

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



function TokenStream(parent_token) {
  // private
  this.__tokens = [];
  this.__tokens_length = this.__tokens.length;
  this.__position = 0;
  this.__parent_token = parent_token;
}

TokenStream.prototype.restart = function() {
  this.__position = 0;
};

TokenStream.prototype.isEmpty = function() {
  return this.__tokens_length === 0;
};

TokenStream.prototype.hasNext = function() {
  return this.__position < this.__tokens_length;
};

TokenStream.prototype.next = function() {
  var val = null;
  if (this.hasNext()) {
    val = this.__tokens[this.__position];
    this.__position += 1;
  }
  return val;
};

TokenStream.prototype.peek = function(index) {
  var val = null;
  index = index || 0;
  index += this.__position;
  if (index >= 0 && index < this.__tokens_length) {
    val = this.__tokens[index];
  }
  return val;
};

TokenStream.prototype.add = function(token) {
  if (this.__parent_token) {
    token.parent = this.__parent_token;
  }
  this.__tokens.push(token);
  this.__tokens_length += 1;
};

module.exports.TokenStream = TokenStream;


/***/ }),
/* 11 */
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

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



var Pattern = (__webpack_require__(12).Pattern);

function WhitespacePattern(input_scanner, parent) {
  Pattern.call(this, input_scanner, parent);
  if (parent) {
    this._line_regexp = this._input.get_regexp(parent._line_regexp);
  } else {
    this.__set_whitespace_patterns('', '');
  }

  this.newline_count = 0;
  this.whitespace_before_token = '';
}
WhitespacePattern.prototype = new Pattern();

WhitespacePattern.prototype.__set_whitespace_patterns = function(whitespace_chars, newline_chars) {
  whitespace_chars += '\\t ';
  newline_chars += '\\n\\r';

  this._match_pattern = this._input.get_regexp(
    '[' + whitespace_chars + newline_chars + ']+', true);
  this._newline_regexp = this._input.get_regexp(
    '\\r\\n|[' + newline_chars + ']');
};

WhitespacePattern.prototype.read = function() {
  this.newline_count = 0;
  this.whitespace_before_token = '';

  var resulting_string = this._input.read(this._match_pattern);
  if (resulting_string === ' ') {
    this.whitespace_before_token = ' ';
  } else if (resulting_string) {
    var matches = this.__split(this._newline_regexp, resulting_string);
    this.newline_count = matches.length - 1;
    this.whitespace_before_token = matches[this.newline_count];
  }

  return resulting_string;
};

WhitespacePattern.prototype.matching = function(whitespace_chars, newline_chars) {
  var result = this._create();
  result.__set_whitespace_patterns(whitespace_chars, newline_chars);
  result._update();
  return result;
};

WhitespacePattern.prototype._create = function() {
  return new WhitespacePattern(this._input, this);
};

WhitespacePattern.prototype.__split = function(regexp, input_string) {
  regexp.lastIndex = 0;
  var start_index = 0;
  var result = [];
  var next_match = regexp.exec(input_string);
  while (next_match) {
    result.push(input_string.substring(start_index, next_match.index));
    start_index = next_match.index + next_match[0].length;
    next_match = regexp.exec(input_string);
  }

  if (start_index < input_string.length) {
    result.push(input_string.substring(start_index, input_string.length));
  } else {
    result.push('');
  }

  return result;
};



module.exports.WhitespacePattern = WhitespacePattern;


/***/ }),
/* 12 */
/***/ ((module) => {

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



function Pattern(input_scanner, parent) {
  this._input = input_scanner;
  this._starting_pattern = null;
  this._match_pattern = null;
  this._until_pattern = null;
  this._until_after = false;

  if (parent) {
    this._starting_pattern = this._input.get_regexp(parent._starting_pattern, true);
    this._match_pattern = this._input.get_regexp(parent._match_pattern, true);
    this._until_pattern = this._input.get_regexp(parent._until_pattern);
    this._until_after = parent._until_after;
  }
}

Pattern.prototype.read = function() {
  var result = this._input.read(this._starting_pattern);
  if (!this._starting_pattern || result) {
    result += this._input.read(this._match_pattern, this._until_pattern, this._until_after);
  }
  return result;
};

Pattern.prototype.read_match = function() {
  return this._input.match(this._match_pattern);
};

Pattern.prototype.until_after = function(pattern) {
  var result = this._create();
  result._until_after = true;
  result._until_pattern = this._input.get_regexp(pattern);
  result._update();
  return result;
};

Pattern.prototype.until = function(pattern) {
  var result = this._create();
  result._until_after = false;
  result._until_pattern = this._input.get_regexp(pattern);
  result._update();
  return result;
};

Pattern.prototype.starting_with = function(pattern) {
  var result = this._create();
  result._starting_pattern = this._input.get_regexp(pattern, true);
  result._update();
  return result;
};

Pattern.prototype.matching = function(pattern) {
  var result = this._create();
  result._match_pattern = this._input.get_regexp(pattern, true);
  result._update();
  return result;
};

Pattern.prototype._create = function() {
  return new Pattern(this._input, this);
};

Pattern.prototype._update = function() {};

module.exports.Pattern = Pattern;


/***/ }),
/* 13 */
/***/ ((module) => {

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



function Directives(start_block_pattern, end_block_pattern) {
  start_block_pattern = typeof start_block_pattern === 'string' ? start_block_pattern : start_block_pattern.source;
  end_block_pattern = typeof end_block_pattern === 'string' ? end_block_pattern : end_block_pattern.source;
  this.__directives_block_pattern = new RegExp(start_block_pattern + / beautify( \w+[:]\w+)+ /.source + end_block_pattern, 'g');
  this.__directive_pattern = / (\w+)[:](\w+)/g;

  this.__directives_end_ignore_pattern = new RegExp(start_block_pattern + /\sbeautify\signore:end\s/.source + end_block_pattern, 'g');
}

Directives.prototype.get_directives = function(text) {
  if (!text.match(this.__directives_block_pattern)) {
    return null;
  }

  var directives = {};
  this.__directive_pattern.lastIndex = 0;
  var directive_match = this.__directive_pattern.exec(text);

  while (directive_match) {
    directives[directive_match[1]] = directive_match[2];
    directive_match = this.__directive_pattern.exec(text);
  }

  return directives;
};

Directives.prototype.readIgnored = function(input) {
  return input.readUntilAfter(this.__directives_end_ignore_pattern);
};


module.exports.Directives = Directives;


/***/ }),
/* 14 */,
/* 15 */
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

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



var Beautifier = (__webpack_require__(16).Beautifier),
  Options = (__webpack_require__(17).Options);

function css_beautify(source_text, options) {
  var beautifier = new Beautifier(source_text, options);
  return beautifier.beautify();
}

module.exports = css_beautify;
module.exports.defaultOptions = function() {
  return new Options();
};


/***/ }),
/* 16 */
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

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



var Options = (__webpack_require__(17).Options);
var Output = (__webpack_require__(2).Output);
var Tokenizer = (__webpack_require__(18).Tokenizer);
var TOKEN = (__webpack_require__(18).TOKEN);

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

Beautifier.prototype.handle_block_comment = function(token) {
  // Always start block comments on a new line.
  // This handles scenarios where a block comment immediately
  // follows a property definition on the same line or where
  // minified code is being beautified.
  this._output.add_new_line();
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
    if (this._tokens.peek().type !== TOKEN.COMMENT) {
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


/***/ }),
/* 17 */
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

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



var BaseOptions = (__webpack_require__(6).Options);

function Options(options) {
  BaseOptions.call(this, options, 'css');

  // Deprecated - replaced with selector_separator, only used when that is "default"
  this.selector_separator_newline = this._get_boolean('selector_separator_newline', true);
  // What goes between the selectors of a selector list. null, "" and whitespace mean "default":
  // values such as " " and "\n" were documented for years, but never had any effect.
  this.selector_separator = 'default';
  var raw_separator = this.raw_options.selector_separator;
  if (typeof raw_separator !== 'string' || raw_separator.trim() !== '') {
    this.selector_separator = this._get_selection('selector_separator', ['default', 'newline', 'space', 'none']);
  }
  this.newline_between_rules = this._get_boolean('newline_between_rules', true);
  var space_around_selector_separator = this._get_boolean('space_around_selector_separator');
  this.space_around_combinator = this._get_boolean('space_around_combinator') || space_around_selector_separator;

  var brace_style_split = this._get_selection_list('brace_style', ['collapse', 'expand', 'end-expand', 'none', 'preserve-inline']);
  this.brace_style = 'collapse';
  for (var bs = 0; bs < brace_style_split.length; bs++) {
    if (brace_style_split[bs] !== 'expand') {
      // default to collapse, as only collapse|expand is implemented for now
      this.brace_style = 'collapse';
    } else {
      this.brace_style = brace_style_split[bs];
    }
  }
}
Options.prototype = new BaseOptions();



module.exports.Options = Options;


/***/ }),
/* 18 */
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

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



var BaseTokenizer = (__webpack_require__(9).Tokenizer);
var BASETOKEN = (__webpack_require__(9).TOKEN);
var Directives = (__webpack_require__(13).Directives);
var Pattern = (__webpack_require__(12).Pattern);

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

  var pattern_reader = new Pattern(this._input);

  // Except for comments, each pattern also stops at a backslash. See _read_escaped()
  this.__patterns = {
    comment: pattern_reader.starting_with(/\/\//).until(/[\n\r\u2028\u2029]/),
    block_comment: pattern_reader.starting_with(/\/\*/).until_after(/\*\//),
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


/***/ })
/******/ 	]);
/************************************************************************/
/******/ 	// The module cache
/******/ 	var __webpack_module_cache__ = {};
/******/ 	
/******/ 	// The require function
/******/ 	function __webpack_require__(moduleId) {
/******/ 		// Check if module is in cache
/******/ 		var cachedModule = __webpack_module_cache__[moduleId];
/******/ 		if (cachedModule !== undefined) {
/******/ 			return cachedModule.exports;
/******/ 		}
/******/ 		// Create a new module (and put it into the cache)
/******/ 		var module = __webpack_module_cache__[moduleId] = {
/******/ 			// no module.id needed
/******/ 			// no module.loaded needed
/******/ 			exports: {}
/******/ 		};
/******/ 	
/******/ 		// Execute the module function
/******/ 		__webpack_modules__[moduleId](module, module.exports, __webpack_require__);
/******/ 	
/******/ 		// Return the exports of the module
/******/ 		return module.exports;
/******/ 	}
/******/ 	
/************************************************************************/
/******/ 	
/******/ 	// startup
/******/ 	// Load entry module and return exports
/******/ 	// This entry module is referenced by other modules so it can't be inlined
/******/ 	let __webpack_exports__ = __webpack_require__(15);
/******/ 	legacy_beautify_css = __webpack_exports__;
/******/ 	
/******/ })()
;
var css_beautify = legacy_beautify_css;
/* Footer */
if (typeof define === "function" && define.amd) {
    // Add support for AMD ( https://github.com/amdjs/amdjs-api/wiki/AMD#defineamd-property- )
    define([], function() {
        return {
            css_beautify: css_beautify
        };
    });
} else if (typeof exports !== "undefined") {
    // Add support for CommonJS. Just put this file somewhere on your require.paths
    // and you will be able to `var html_beautify = require("beautify").html_beautify`.
    exports.css_beautify = css_beautify;
} else if (typeof window !== "undefined") {
    // If we're running a web page and don't have either of the above, add our one global
    window.css_beautify = css_beautify;
} else if (typeof global !== "undefined") {
    // If we don't even have window, try global.
    global.css_beautify = css_beautify;
}

}());
