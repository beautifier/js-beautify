/*jshint esversion: 11, node: true */

// Reads the tags of templating languages in the content of a page: also those of Smarty and
// Angular, which only the HTML trial has so far. See core/template_reader.js.

'use strict';

const { TemplateReader } = require('../core/template_reader');
const { find_smarty_tags } = require('../core/smarty_tags');
const { read_angular } = require('../core/angular_blocks');
const { StepPairer, pair_tags } = require('../layout/sections');

// These start a section in Handlebars, and nothing in Angular.
const handlebars_section = /\{\{~?\s*(?:[#\^\/]|else\b)/y;

class TagReader extends TemplateReader {
  // `languages` can also have 'smarty' and 'angular'.
  constructor(input, languages, page) {
    super(input, languages);
    this.smarty = languages.includes('smarty') ? find_smarty_tags(page) : new Map();
    this.smarty_tags = [];
    this.has_angular = languages.includes('angular');
    this.pairers.angular = new StepPairer();
  }

  pair() {
    super.pair();
    pair_tags(this.smarty_tags);
  }

  read() {
    const found = this.read_smarty();
    if (found && found.tag) {
      this.smarty_tags.push(found.tag);
    }
    return found || this.read_block() || (/[{<]/.test(this.input.peek()) ? super.read() : null);
  }

  // The Smarty tag that starts here, wherever that is in the page.
  read_smarty() {
    const found = this.smarty.get(this.input.__position);
    if (found) {
      this.input.__position += found.text.length;
    }
    return found;
  }

  // Whether there are Smarty tags in the text that was read last.
  had_smarty({ length }) {
    const end = this.input.__position;
    let position = end - length;
    while (position < end && !this.smarty.has(position)) {
      position++;
    }
    return position < end;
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
