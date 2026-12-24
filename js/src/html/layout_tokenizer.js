/*jshint esversion: 11, node: true */

// The HTML tokenizer, except that each Handlebars or Django tag in the content of a
// page is one token. Tags that can be part of a section have a `tag`. See
// layout/sections.js.

'use strict';

const { Tokenizer, TOKEN } = require('./tokenizer');
const { Pattern } = require('../core/pattern');
const { django_tag, handlebars_tag } = require('../core/template_tags');
const { pair_tags } = require('../layout/sections');

class LayoutTokenizer extends Tokenizer {
  constructor(source_text, options) {
    super(source_text, options);
    this._has_django = options.templating.includes('django');
    // A word ends where a tag starts.
    this.__patterns.word = this.__patterns.word.exclude('django');
    this.__patterns.word_control_flow_close_excluded = this.__patterns.word_control_flow_close_excluded.exclude('django');

    const pattern = (start, end) => new Pattern(this._input).starting_with(start).until_after(end);
    this._django = pattern(/{%/, /%}/);
    this._django_comment = pattern(/{#/, /#}/);
    this._values = [pattern(/{{!--/, /--}}/), pattern(/{{{/, /}}}/), pattern(/{{/, /}}/)];
  }

  tokenize() {
    this._tags = { django: [], handlebars: [] };
    const tokens = super.tokenize();
    pair_tags(this._tags.django);
    pair_tags(this._tags.handlebars);
    return tokens;
  }

  _read_open_handlebars(c, open_token) {
    const is_content = !open_token || open_token.type === TOKEN.CONTROL_FLOW_OPEN;
    const token = c === '{' && is_content && !this._is_after_raw_tag() && this._read_tag();
    return token || super._read_open_handlebars(c, open_token);
  }

  // Whether an element just started whose content is not HTML.
  _is_after_raw_tag() {
    const { text, opened } = this.__previous;
    const name = opened && text === '>' ? opened.text.slice(1).toLowerCase() : '';
    return name === 'script' || name === 'style' || this._is_content_unformatted(name);
  }

  _read_tag() {
    if (this._input.peek(1) === '{') {
      return this._read_value();
    }
    if (!this._has_django) {
      return null;
    }
    const comment = this._django_comment.read();
    if (comment) {
      return this._create_token(TOKEN.TEXT, comment);
    }
    return this._read_django();
  }

  // `{{` is in both languages, but it only starts a section in Handlebars.
  _read_value() {
    const { indent_handlebars } = this._options;
    if (!indent_handlebars && !this._has_django) {
      return null;
    }
    const text = this._values.reduce((found, pattern) => found || pattern.read(), '');
    return this._create_tag(text, indent_handlebars && !text.startsWith('{{!') && handlebars_tag(text), 'handlebars');
  }

  _read_django() {
    const text = this._django.read();
    if (!text) {
      return null;
    }
    const tag = django_tag(text);
    if (tag.kind === 'kept') {
      const rest = this._input.match(new RegExp(`[^]*?{%[-+]?\\s*end${tag.name}\\b[^]*?%}`, 'y'));
      return this._create_token(TOKEN.TEXT, text + (rest ? rest[0] : ''));
    }
    return this._create_tag(text, tag, 'django');
  }

  _create_tag(text, tag, language) {
    const token = this._create_token(TOKEN.TEXT, text);
    if (tag && tag.kind !== 'value') {
      token.tag = tag;
      this._tags[language].push(tag);
    }
    return token;
  }
}

module.exports.Tokenizer = LayoutTokenizer;
