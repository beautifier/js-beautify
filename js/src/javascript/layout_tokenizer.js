/*jshint esversion: 11, node: true */

// The JavaScript tokenizer, except that Handlebars and Django tags are tokens. Values,
// such as `{{ a }}`, are still names or part of one. Only the layout engine uses it.

'use strict';

const acorn = require('./acorn');
const { Tokenizer, TOKEN } = require('./tokenizer');
const { Pattern } = require('../core/pattern');
const { TemplateReader } = require('../core/template_reader');

const value_or_name = /{{(?!!|~?\s*(?:[#\/^]|else\b))/y;
const only_values = /{{/y;
const comment = /^{(?:#|{~?!)/;

class LayoutTokenizer extends Tokenizer {
  constructor(source_text, options) {
    super(source_text, options);
    this._templates = new TemplateReader(this._input, options.templating);
    this._value = this._templates.has_handlebars ? value_or_name : only_values;
    this.has_tags = true; // for parser.js
    this._names = this.__patterns.identifier.exclude('django').exclude('handlebars');
    this._more_of_name = new Pattern(this._input).matching(acorn.identifierMatch);
    // The names of the sections that end somewhere. Other tags are values.
    this._sections = new Set([...source_text.matchAll(/{%[-+]?\s*end(\w+)/g)].map(match => match[1]));
    this.__patterns.identifier = { read: () => this._read_name() };
  }

  // Values can be anywhere in a name. It ends where another tag starts.
  _read_name() {
    let name = this._names.read();
    while (this._input.test(this._value)) {
      name += this._templates.read().text.replace(acorn.allLineBreaks, '\n') + this._more_of_name.read();
    }
    return name;
  }

  // What a tag is beside does not change what can come after it.
  _get_next_token(previous_token, open_token) {
    return super._get_next_token(before_tags(previous_token), open_token);
  }

  _read_string(c, open_token, whitespace) {
    // Code in `${ }` prints as it was, so its tags do not matter.
    const is_kept = !!open_token && (open_token.type === TOKEN.START_TEMPLATE_STRING || open_token.text === '${');
    const is_tag = c === '{' && !is_kept && !this._input.test(this._value);
    return is_tag && this._read_tag() || super._read_string(c, open_token, whitespace);
  }

  _read_tag() {
    const found = this._templates.read();
    if (!found) {
      return null;
    }
    const token = this._create_token(TOKEN.TAG, found.text.replace(acorn.allLineBreaks, '\n'));
    token.tag = found.tag;
    token.is_operand = this._is_value(found);
    return token;
  }

  // Whether a tag stands for some code, such as `{% url "a" %}`.
  _is_value({ text, tag }) {
    if (!tag) {
      return !comment.test(text);
    }
    return tag.kind === 'open' && text[1] === '%' && !this._sections.has(tag.name);
  }

  pair_tags() {
    this._templates.pair();
  }
}

// How many sections there are to skip before a tag of that kind, given how many there
// are after it.
function sections_before(kind, count) {
  if (kind === 'middle') {
    return count || 1;
  }
  return count && count + (kind === 'close' ? 1 : kind === 'open' ? -1 : 0);
}

// The token before any tags. A branch follows what is before its section.
function before_tags(token) {
  let count = 0;
  while (token.previous && (is_transparent(token) || count > 0)) {
    count = sections_before(is_transparent(token) && token.tag && token.tag.kind, count);
    token = token.previous;
  }
  return token;
}

function is_transparent(token) {
  return token.type === TOKEN.TAG && !token.is_operand;
}

module.exports.Tokenizer = LayoutTokenizer;
