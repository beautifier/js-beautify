/*jshint esversion: 11, node: true */

// The HTML tokenizer, except that each templating tag in the content of a page is one token.
// Tags that can be part of a section have a `tag`. See layout/sections.js.

'use strict';

const { Tokenizer, TOKEN } = require('./tokenizer');
const { Pattern } = require('../core/pattern');
const { tags_in_code } = require('../core/smarty_tags');
const { TagReader } = require('./layout_tag_reader');

const languages_with_sections = new Set(['django', 'erb', 'php', 'smarty', 'angular']);

class LayoutTokenizer extends Tokenizer {
  // `smarty` has the Smarty tags of the page. See core/smarty_tags.js.
  constructor(source_text, options, smarty) {
    super(source_text, options);
    this._smarty = smarty;
    const languages = options.templating.filter(name => languages_with_sections.has(name));
    this._languages = options.indent_handlebars ? [...languages, 'handlebars'] : languages;
    const has_smarty = languages.includes('smarty');
    // With Smarty on, `<{$a}>` is an element.
    this._other_tag = has_smarty ? /<\{[*\/a-zA-Z][^{}]*\}>/y : /<\{[$*\/a-zA-Z][^{}]*\}>/y;
    this.__patterns.word = this._create_word_pattern();
    if (has_smarty) {
      ['attribute', 'element_name', 'single_quote', 'double_quote'].forEach(name => this._find_smarty_in(this.__patterns[name]));
    }
  }

  // A word ends where a tag starts, or something that only looks like one.
  _create_word_pattern() {
    const word = new Pattern(this._input).matching(/[^\n\r\t <]/);
    if (this._languages.includes('angular')) {
      return word.until(/[\n\r\t <{}@]/);
    } else if (this._languages.includes('smarty')) {
      return word.until(/[\n\r\t <{]/);
    }
    return this._languages.reduce((pattern, language) => pattern.exclude(language), this.__patterns.word);
  }

  // The pattern stops at each `{`, and asks this for the tag there.
  _find_smarty_in(pattern) {
    const { _read_template } = pattern;
    const read_other = () => this._input.peek() === '{' ? this._input.next() : _read_template.call(pattern);
    pattern._read_template = () => {
      const found = this._templates.read_known();
      return found ? found.text : read_other();
    };
  }

  tokenize() {
    this._templates = new TagReader(this._input, this._languages, this._languages.includes('smarty') ? this._smarty : new Map());
    const tokens = super.tokenize();
    this._templates.pair();
    return tokens;
  }

  // The first method that gets to see what is after the whitespace.
  _read_open_handlebars(c, open_token) {
    const can_be_tag = /[<{}@]/.test(c) && !this._is_after_raw_tag();
    const token = can_be_tag && (this._read_other_tag(open_token) || !open_token && this._read_tag());
    return token || super._read_open_handlebars(c, open_token);
  }

  // `<{if $a}>` is not an element. Smarty can have such delimiters, which is not covered.
  _read_other_tag(open_token) {
    const found = this._input.match(this._other_tag);
    return found && this._create_token(open_token ? TOKEN.ATTRIBUTE : TOKEN.TEXT, found[0]);
  }

  // Those of Angular are tags like the others.
  _read_control_flows() {
    return null;
  }

  // Whether an element just started whose content is not HTML.
  _is_after_raw_tag() {
    const { text, opened } = this.__previous;
    const name = opened && text === '>' ? opened.text.slice(1).toLowerCase() : '';
    return name === 'script' || name === 'style' || this._is_content_unformatted(name);
  }

  // Only the page can tell which Smarty tags are in a script or style.
  _read_script_and_style(c, previous_token) {
    const token = super._read_script_and_style(c, previous_token);
    if (token) {
      const end = this._input.__position;
      token.smarty = tags_in_code(this._smarty, end - token.text.length, end);
    }
    return token;
  }

  _read_tag() {
    const found = this._templates.read();
    if (!found) {
      return null;
    }
    const token = this._create_token(TOKEN.TEXT, found.text);
    token.tag = found.tag;
    return token;
  }
}

module.exports.Tokenizer = LayoutTokenizer;
