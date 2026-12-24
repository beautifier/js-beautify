/*jshint esversion: 11, node: true */

// A trial: lays out a page and the scripts in it as one tree. Nothing uses it
// yet except its tests. See layout_parser.js for what it covers.

'use strict';

const { layout } = require('../core/layout');
const { Options } = require('./options');
const { Tokenizer } = require('./tokenizer');
const { parse } = require('./layout_parser');
const javascript = require('../javascript/layout_beautifier');
const { Options: JavascriptOptions } = require('../javascript/options');

function create_styles(options) {
  const preserve = options.preserve_newlines;
  const always = { break: 'always', flat: '', preserve };
  const fill = { break: 'fill', preserve };
  const edge = { break: 'group', flat: '', preserve, alsoIfBroken: true };
  return {
    root: { between: fill, beforeClose: { break: 'never', flat: '' } },
    'html.tag': { between: { break: 'fill' } },
    // Its content is on the lines between its tags, or all on one line.
    'html.blockTag': { between: { break: 'fill' }, after: edge },
    'html.block': { before: always, after: always, between: fill, beforeClose: edge },
    'html.inline': { between: fill, beforeClose: fill, breaksParent: true },
    'html.embedded': { before: always, after: always, between: always, beforeClose: { break: 'always', flat: '' } }
  };
}

// The styles of a language inside the page, with its own indent.
function embedded_styles({ indent, styles }) {
  const result = { program: { ...styles.root, indent: 0 } };
  for (const [kind, style] of Object.entries(styles)) {
    if (kind !== 'root') {
      result[kind] = { indent, ...style };
    }
  }
  return result;
}

function beautify(source_text, raw_options) {
  const options = new Options(raw_options);
  const js_options = new JavascriptOptions(raw_options);
  const source = source_text.replace(/\r\n?/g, '\n');
  const languages = {
    javascript: text => {
      const { children } = javascript.parse_source(text, js_options);
      const end = children.pop();
      return { nodes: children, comments: end.commentsBefore };
    }
  };
  const tree = parse(new Tokenizer(source, options).tokenize(), options, languages);
  const settings = {
    width: options.wrap_line_length || Infinity,
    indent: options.indent_size,
    indentText: options.indent_with_tabs ? options.indent_char : options.indent_char.repeat(options.indent_size),
    maxBlankLines: Math.max(options.max_preserve_newlines - 1, 0),
    indentBlankLines: options.indent_empty_lines,
    breakOrder: 'lastFit',
    styles: { ...embedded_styles(javascript.create_settings(js_options)), ...create_styles(options) }
  };
  return layout(tree, settings).toString();
}

module.exports.beautify = beautify;
