/*jshint esversion: 11, node: true */

// Reads the tags of templating languages in a page, and in its scripts and styles: also those
// of Smarty and Angular, which only the HTML trial has. See core/template_reader.js.

'use strict';

const { TemplateReader } = require('../core/template_reader');
const { read_angular } = require('../core/angular_blocks');
const { StepPairer, pair_tags } = require('../layout/sections');

// These start a section in Handlebars, and nothing in Angular.
const handlebars_section = /\{\{~?\s*(?:[#\^\/]|else\b)/y;

class TagReader extends TemplateReader {
  // `languages` can also have 'angular'. `smarty` is a map from the position of each Smarty
  // tag in the input to that tag. See core/smarty_tags.js.
  constructor(input, languages, smarty) {
    super(input, languages);
    this.smarty = smarty;
    this.text_tag_start = /\{|<[%?]/y;
    this.smarty_tags = [];
    this.has_angular = languages.includes('angular');
    this.pairers.angular = new StepPairer();
  }

  pair() {
    super.pair();
    pair_tags(this.smarty_tags);
  }

  read() {
    const found = this.read_known();
    if (found && found.tag) {
      this.smarty_tags.push(found.tag);
    }
    return found || this.read_block() || (/[{<]/.test(this.input.peek()) ? super.read() : null);
  }

  peek_known(offset) {
    return this.smarty.get(this.input.__position + offset);
  }

  read_block() {
    if (!this.has_angular || this.has_handlebars && this.input.test(handlebars_section)) {
      return null;
    }
    const pairer = this.pairers.angular;
    const found = read_angular(this.input, pairer.open.length > 0);
    if (found && found.steps.length) {
      found.tag = { steps: found.steps };
      pairer.add(found.tag);
    }
    return found;
  }
}

module.exports = { TagReader };
