/*jshint esversion: 11, node: true */

// Reads the tags of templating languages for the tokenizer of any language that they can
// appear in. See template_tags.js, code_tags.js and layout/sections.js.

'use strict';

const { Pattern } = require('./pattern');
const { django_tag, handlebars_tag } = require('./template_tags');
const { read_erb, read_php } = require('./code_tags');
const { tag_start } = require('./tag_patterns');
const { StepPairer, pair_tags } = require('../layout/sections');

class TemplateReader {
  // `languages` has some of 'django', 'erb', 'handlebars' and 'php'.
  constructor(input, languages) {
    this.input = input;
    this.has_django = languages.includes('django');
    this.has_handlebars = languages.includes('handlebars');
    this.has_erb = languages.includes('erb');
    this.has_php = languages.includes('php');
    this.text_tag_start = tag_start; // where a tag can start in a string
    this.tags = { django: [], handlebars: [] };
    this.pairers = { erb: new StepPairer(), php: new StepPairer() };

    const pattern = (start, end) => new Pattern(input).starting_with(start).until_after(end);
    this.django = pattern(/{%/, /%}/);
    this.django_comment = pattern(/{#/, /#}/);
    this.values = [pattern(/{{!--/, /--}}/), pattern(/{{{/, /}}}/), pattern(/{{/, /}}/)];
  }

  // The tag that starts that many places ahead, if a list of tags has it. Those are tags
  // wherever they are, and whatever they look like. They have `prints`, `brace` and `is_flat`
  // too: see smarty_tags.js. This class has no such list.
  peek_known() {
    return undefined;
  }

  read_known() {
    const found = this.peek_known(0);
    if (found) {
      this.input.__position += found.text.length;
    }
    return found;
  }

  // Finds the partners of the tags read so far, once there are no more. Those of ERB and PHP
  // tags are known earlier.
  pair() {
    pair_tags(this.tags.django);
    pair_tags(this.tags.handlebars);
  }

  // Returns { text, tag }, or null if no tag starts here. There is only a `tag` if it can
  // be part of a section. For ERB and PHP, also what code_tags.js says.
  read() {
    if (this.input.peek() === '<') {
      return this.read_code();
    }
    if (this.input.peek(1) === '{') {
      return this.read_value();
    }
    if (!this.has_django) {
      return null;
    }
    const text = this.django_comment.read();
    return text ? { text } : this.read_django();
  }

  read_code() {
    const found = this.find_code();
    if (found && found.steps.length) {
      found.tag = { steps: found.steps };
      this.pairers[found.language].add(found.tag);
    }
    return found;
  }

  // The ERB or PHP tag that starts here, without reading it.
  peek_code() {
    const found = this.find_code();
    if (found) {
      this.input.back(found.text.length);
    }
    return found;
  }

  find_code() {
    const erb = this.has_erb && read_erb(this.input);
    if (erb) {
      return { ...erb, language: 'erb' };
    }
    const php = this.has_php && read_php(this.input);
    return php ? { ...php, language: 'php' } : null;
  }

  // `{{` is in both languages, but it only starts a section in Handlebars.
  read_value() {
    if (!this.has_handlebars && !this.has_django) {
      return null;
    }
    const text = this.values.reduce((found, pattern) => found || pattern.read(), '');
    return this.result(text, this.has_handlebars && !text.startsWith('{{!') && handlebars_tag(text), 'handlebars');
  }

  read_django() {
    const text = this.django.read();
    if (!text) {
      return null;
    }
    const tag = django_tag(text);
    if (tag.kind === 'kept') {
      const rest = this.input.match(new RegExp(`[^]*?{%[-+]?\\s*end${tag.name}\\b[^]*?%}`, 'y'));
      return { text: text + (rest ? rest[0] : '') };
    }
    return this.result(text, tag, 'django');
  }

  result(text, tag, language) {
    if (!tag || tag.kind === 'value') {
      return { text };
    }
    this.tags[language].push(tag);
    return { text, tag };
  }
}

module.exports = { TemplateReader };
