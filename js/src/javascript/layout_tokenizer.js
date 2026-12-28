/*jshint esversion: 11, node: true */

// The JavaScript tokenizer, except that Handlebars, Django, ERB and PHP tags are tokens. Values,
// such as `{{ a }}` and `<?= $a ?>`, are still names or part of one. Only the layout engine
// uses it.

'use strict';

const acorn = require('./acorn');
const { Tokenizer, TOKEN } = require('./tokenizer');
const { Pattern } = require('../core/pattern');
const { TemplateReader } = require('../core/template_reader');

const value_or_name = /{{(?!!|~?\s*(?:[#\/^]|else\b))/y;
const only_values = /{{/y;
const no_values = /(?!)/y;
const comment = /^{(?:#|{~?!)/;
// In a string, a PHP tag that starts without `php`, `=` or a space has to end on the same line.
const short_tag = /<\?(?!xml\b).*?\?>/iy;

class LayoutTokenizer extends Tokenizer {
  constructor(source_text, options) {
    super(source_text, options);
    this._templates = new TemplateReader(this._input, options.templating);
    this._value = this._templates.has_handlebars ? value_or_name : this._templates.has_django ? only_values : no_values;
    this.has_tags = true; // for parser.js
    this._is_kept = false; // whether tags in the code are part of its text
    this._names = ['django', 'handlebars', 'erb', 'php'].reduce((names, language) => names.exclude(language), this.__patterns.identifier);
    this._more_of_name = new Pattern(this._input).matching(acorn.identifierMatch);
    // The names of the sections that end somewhere. Other tags are values.
    this._sections = new Set([...source_text.matchAll(/{%[-+]?\s*end(\w+)/g)].map(match => match[1]));
    this.__patterns.identifier = { read: () => this._read_name() };
    if (this._templates.has_php) {
      this.__patterns.single_quote = this._text_with_short_tags(this.__patterns.single_quote.until(/['\\\n\r]|<\?/));
      this.__patterns.double_quote = this._text_with_short_tags(this.__patterns.double_quote.until(/["\\\n\r]|<\?/));
      this.__patterns.template_text = this._text_with_short_tags(this.__patterns.template_text.until(/[`\\$]|<\?/));
    }
  }

  // Given what reads the text of a string up to a `<?` that it does not know, or to its end.
  _text_with_short_tags(pattern) {
    const read = () => {
      let text = pattern.read();
      while (this._input.test(/<\?/y)) {
        const found = this._input.match(short_tag);
        text += (found ? found[0] : this._input.next()) + pattern.read();
      }
      return text;
    };
    return { read };
  }

  // Values can be anywhere in a name. It ends where another tag starts.
  _read_name() {
    let name = this._names.read();
    while (this._at_value(name)) {
      name += this._templates.read().text.replace(acorn.allLineBreaks, '\n') + this._more_of_name.read();
    }
    return name;
  }

  // Whether the tag here can be part of a name, given what there is of that. Beside one, any
  // code can print the rest of it.
  _at_value(name = '') {
    if (this._input.peek() !== '<') {
      return this._input.test(this._value);
    }
    const found = this._templates.peek_code();
    return !!found && (this._is_kept || (!found.steps.length && (found.prints || (name !== '' && found.has_code))));
  }

  // What a tag is beside does not change what can come after it.
  _get_next_token(previous_token, open_token) {
    return super._get_next_token(before_tags(previous_token), open_token);
  }

  _read_string(c, open_token, whitespace) {
    // Code in `${ }` prints as it was, so its tags do not matter.
    this._is_kept = !!open_token && (open_token.type === TOKEN.START_TEMPLATE_STRING || open_token.text === '${');
    const is_tag = (c === '{' || c === '<') && !this._is_kept && !this._at_value();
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
  _is_value({ text, tag, language, has_code }) {
    if (language) {
      return !tag && has_code;
    }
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
