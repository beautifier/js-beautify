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
const tag_languages = ['django', 'handlebars', 'erb', 'php'];
const tag_start = /{[{%#]|<[%?]/y;

const value_in_text = /{{!--[^]*?--}}|{{{[^]*?}}}|{{[^]*?}}/;
// In code, strings can hold the end of a tag.
const value_of = part => new RegExp(['{{!--[^]*?--}}', '{{!(?!--)[^]*?}}', '{{(?![{!])@}}', '{{{@}}}'].join('|').replace(/@/g, () => part));
const quoted = /"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'/.source;
const value_in_code = value_of(`(?:${quoted}|[^"'\`])*?`);
// Where a block can start, one that holds a `;` is a block in a block. None starts with `#` or `^`.
const value_or_block = value_of(`(?:[#^][^]*?|(?:${quoted}|[^;"'\`])*?)`);
const code_tags = { erb: /<%(?!%)[^]*?%>/, php: /<\?(?!xml\b)[^]*?\?>/ };
// A tag has an end. Without one, it is code or text like any other.
const tags_in_text = { django: [value_in_text, /{%[^]*?%}|{#[^]*?#}/], handlebars: [value_in_text], ...code_tags };
// In code, a `{` before a private field is not the start of a `{#` comment.
const django_in_code = /{%[^]*?%}|{#(?![\w$]+\s*[=;(])[^]*?#}/;
const tags_in_code = { django: [value_in_code, django_in_code], handlebars: [value_in_code], ...code_tags };
const tags_or_blocks = { django: [value_or_block, django_in_code], handlebars: [value_or_block], ...code_tags };
// A `{` after one of these is not a block, unless that is a `=>` or a `:`.
const before_value = new Set([TOKEN.EQUALS, TOKEN.COMMA, TOKEN.START_EXPR, TOKEN.OPERATOR, TOKEN.DOT]);

function any_tag(patterns, languages) {
  return new RegExp(languages.flatMap(language => patterns[language] || []).map(({ source }) => source).join('|'), 'iy');
}

const can_precede_string = /[\s([{,:.=+\-!?&|<>*\/%"'`]$/;
const ends_value = /^(?:,?[^\S\n]*(?:\n|$)|\s*[+;)\]}])/;
const is_only_start = /^\W*$|\w\s+$/; // or only a name after that, such as `{% if `
const goes_on = /^\s*[,.:=?!|&]/;

// Whether the quote of a string ends it, given what is around that in a tag. Either the
// string has text such as `{{`, or the tag has a string of its own. No such string starts
// after a name, a closing bracket or a `;`, or is likely to start before a `+`, a `;`, a
// closing bracket or the end of the line. Near the start of the tag, one is not likely to
// start before a comma or another operator either.
function ends_string(before, after) {
  return !can_precede_string.test(before) || ends_value.test(after) || (is_only_start.test(before) && goes_on.test(after));
}

// Whether the tag is in a string with those quotes, not some of its text and code after it.
function is_in_string(tag, quote) {
  const position = tag.replace(/\\[^]/g, '  ').search(quote === '`' ? /`|\$\{/ : quote);
  return position < 0 || (tag[position] === quote && !ends_string(tag.slice(0, position), tag.slice(position + 1)));
}

class LayoutTokenizer extends Tokenizer {
  constructor(source_text, options) {
    super(source_text, options);
    this._tag_in_text = any_tag(tags_in_text, options.templating);
    this._tag_in_code = any_tag(tags_in_code, options.templating);
    this._tag_or_block = any_tag(tags_or_blocks, options.templating);
    const without_sections = options.templating.includes('django') ? only_values : no_values;
    this._value = options.templating.includes('handlebars') ? value_or_name : without_sections;
    this._is_kept = false; // whether tags in the code are part of its text
    const without_tags = pattern => tag_languages.reduce((result, language) => result.exclude(language), pattern);
    this._names = without_tags(this.__patterns.identifier);
    this._more_of_name = new Pattern(this._input).matching(acorn.identifierMatch);
    // The names of the sections that end somewhere. Other tags are values.
    this._sections = new Set([...source_text.matchAll(/{%[-+]?\s*end(\w+)/g)].map(match => match[1]));
    this.__patterns.identifier = { read: () => this._read_name() };
    for (const [name, quote, end] of [
        ['single_quote', "'", /['\\\n\r]/],
        ['double_quote', '"', /["\\\n\r]/],
        ['template_text', '`', /[`\\$]/]
      ]) {
      const pattern = without_tags(this.__patterns[name]).until(new RegExp(`${end.source}|${tag_start.source}`));
      this.__patterns[name] = { read: () => this._read_text(pattern, quote) };
    }
  }

  // Finds out whether there are tags, for parser.js. If not, that has to read one token at a
  // time, as it does without this tokenizer.
  start() {
    super.start();
    this.has_tags = false;
    while (this.read_token()) {} // jshint ignore:line
    super.start();
  }

  _reset() {
    super._reset();
    this._templates = new TemplateReader(this._input, this._options.templating);
  }

  // The text of a string and the tags in it, up to where `pattern` stops for something else.
  _read_text(pattern, quote) {
    let text = pattern.read();
    while (this._input.test(tag_start)) {
      text += this._read_tag_in_text(quote) || this._input.next();
      text += pattern.read();
    }
    return text;
  }

  _read_tag_in_text(quote) {
    const found = this._input.match(this._tag_in_text);
    if (found && !is_in_string(found[0], quote)) {
      this._input.back(found[0].length);
      return '';
    }
    return found && found[0];
  }

  // Values can be anywhere in a name. It ends where another tag starts.
  _read_name() {
    let name = this._names.read();
    while (this._at_value(name)) {
      name += this._templates.read().text.replace(acorn.allLineBreaks, '\n') + this._more_of_name.read();
    }
    return name;
  }

  // Whether there is a tag here, right after that name, if any.
  _at_tag(name = '') {
    const { type, text } = this.__previous;
    const after_block = !before_value.has(type) || text === '=>' || text === ':';
    const can_be_block = name ? /^(?:do|else|try|finally|static)$/.test(name) : after_block;
    return this._input.test(can_be_block ? this._tag_or_block : this._tag_in_code);
  }

  // Whether the tag here can be part of a name, given what there is of that. Beside one, any
  // code can print the rest of it.
  _at_value(name = '') {
    if (!this._at_tag(name)) {
      return false;
    }
    if (this._input.peek() !== '<') {
      return this._input.test(this._value);
    }
    const found = this._templates.peek_code();
    return this._is_kept || (!found.steps.length && (found.prints || (name !== '' && found.has_code)));
  }

  // What a tag is beside does not change what can come after it.
  _get_next_token(previous_token, open_token) {
    return super._get_next_token(before_tags(previous_token), open_token);
  }

  _read_string(c, open_token, whitespace) {
    // Code in `${ }` prints as it was, so its tags do not matter.
    this._is_kept = !!open_token && (open_token.type === TOKEN.START_TEMPLATE_STRING || open_token.text === '${');
    const is_tag = !this._is_kept && this._at_tag() && !this._at_value();
    return is_tag ? this._read_tag() : super._read_string(c, open_token, whitespace);
  }

  _read_tag() {
    const found = this._templates.read();
    this.has_tags = true;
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
