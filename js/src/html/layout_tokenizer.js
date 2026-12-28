/*jshint esversion: 11, node: true */

// The HTML tokenizer, except that each Handlebars, Django, ERB or PHP tag in the content of
// a page is one token. Tags that can be part of a section have a `tag`. See
// layout/sections.js.

'use strict';

const { Tokenizer, TOKEN } = require('./tokenizer');
const { TemplateReader } = require('../core/template_reader');

const languages_with_sections = new Set(['django', 'erb', 'php']);

class LayoutTokenizer extends Tokenizer {
  constructor(source_text, options) {
    super(source_text, options);
    // A word ends where a tag starts.
    for (const name of ['word', 'word_control_flow_close_excluded']) {
      for (const language of languages_with_sections) {
        this.__patterns[name] = this.__patterns[name].exclude(language);
      }
    }
  }

  tokenize() {
    const { templating, indent_handlebars } = this._options;
    const languages = templating.filter(name => languages_with_sections.has(name));
    this._templates = new TemplateReader(this._input, indent_handlebars ? [...languages, 'handlebars'] : languages);
    const tokens = super.tokenize();
    this._templates.pair();
    return tokens;
  }

  _read_open_handlebars(c, open_token) {
    const is_content = !open_token || open_token.type === TOKEN.CONTROL_FLOW_OPEN;
    const token = /[{<]/.test(c) && is_content && !this._is_after_raw_tag() && this._read_tag();
    return token || super._read_open_handlebars(c, open_token);
  }

  // Whether an element just started whose content is not HTML.
  _is_after_raw_tag() {
    const { text, opened } = this.__previous;
    const name = opened && text === '>' ? opened.text.slice(1).toLowerCase() : '';
    return name === 'script' || name === 'style' || this._is_content_unformatted(name);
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
