/*jshint esversion: 11, node: true */

// A trial: lays out a page and the scripts in it as one tree. Nothing uses it
// yet except its tests. See layout_parser.js for what it covers.

'use strict';

const { layout } = require('../layout');
const { Options } = require('./options');
const { Tokenizer } = require('./tokenizer');
const { parse } = require('./layout_parser');
const javascript = require('../javascript/layout_beautifier');
const { Options: JavascriptOptions } = require('../javascript/options');

function create_styles(options) {
  const preserve = options.preserve_newlines ? 'always' : 'never';
  const from_token = { between: 'fromToken' };
  return {
    root: { wrap: { between: 'fill' }, space: from_token, preserveNewlines: { between: preserve } },
    'html.tag': { wrap: { between: 'fill' }, space: from_token },
    // Its content is on the lines between its tags, or all on one line.
    'html.blockTag': { wrap: { between: 'fill', after: 'group' }, space: from_token, preserveNewlines: { after: preserve }, alsoIfWrapped: { after: true } },
    'html.block': {
      wrap: { before: 'always', after: 'always', between: 'fill', beforeClose: 'group' },
      space: from_token,
      preserveNewlines: { before: preserve, after: preserve, between: preserve, beforeClose: preserve },
      alsoIfWrapped: { beforeClose: true }
    },
    'html.inline': {
      wrap: { between: 'fill', beforeClose: 'fill' },
      space: { between: 'fromToken', beforeClose: 'fromToken' },
      preserveNewlines: { between: preserve, beforeClose: preserve },
      wrappedBubbles: true
    },
    'html.embedded': {
      wrap: { before: 'always', after: 'always', between: 'always', beforeClose: 'always' },
      preserveNewlines: { before: preserve, after: preserve, between: preserve }
    }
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
    wrapOrder: 'lastFit',
    styles: { ...embedded_styles(javascript.create_settings(js_options)), ...create_styles(options) }
  };
  return layout(tree, settings).toString();
}

module.exports.beautify = beautify;
