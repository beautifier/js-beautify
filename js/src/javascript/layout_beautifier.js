/*jshint esversion: 11, node: true */

// An alternative to beautifier.js: tokenize, parse to a tree, then let
// core/layout.js decide where lines break. Experimental; see index.js.

'use strict';

const { layout } = require('../core/layout');
const { Options } = require('./options');
const { Tokenizer } = require('./tokenizer');
const { parse } = require('./parser');

// Fails rather than quietly ignoring an option.
function check_supported(options, source_text) {
  const unsupported = ['space_in_paren', 'space_in_empty_paren', 'jslint_happy', 'space_after_anon_function',
    'space_after_named_function', 'keep_array_indentation', 'unescape_strings', 'e4x', 'test_output_raw',
    'end_with_newline', 'indent_with_tabs', 'indent_level', 'indent_empty_lines'
  ].filter(name => options[name]);
  if (!options.space_before_conditional) {
    unsupported.push('space_before_conditional: false');
  }
  if (options.indent_char !== ' ') {
    unsupported.push('indent_char');
  }
  if (options.templating.some(name => name !== 'auto' && name !== 'none')) {
    unsupported.push('templating');
  }
  if (/^[\t ]+\S/.test(source_text)) {
    unsupported.push('an indent before the first line');
  }
  if (unsupported.length) {
    throw new Error('Not supported by the layout engine: ' + unsupported.join(', '));
  }
}

function create_settings(options) {
  const preserve = options.preserve_newlines;
  const never = (flat = '') => ({ break: 'never', flat });
  const always = (flat = ' ') => ({ break: 'always', flat, preserve });
  const fill = (flat = '') => ({ break: 'fill', flat, preserve });
  const comma = options.comma_first ? { before: fill(), after: never(' ') } : { before: never(), after: fill(' ') };
  const declaration = options.comma_first ? { before: always(''), after: never(' ') } : { before: never(), after: always() };
  const position = options.operator_position;
  const unindent = options.unindent_chained_methods ? { indent: false } : {};
  const call_dot = options.break_chained_methods ? always('') : fill();
  const before = {
    break: options.brace_style === 'expand' ? 'always' : 'never',
    flat: ' ',
    preserve: options.brace_style === 'none',
    indent: false
  };

  const separators = {
    comma,
    declaration,
    declarationWord: { after: fill(' ') },
    semicolon: { before: never(), after: never(' ') },
    assign: { before: never(' '), after: fill(' ') },
    arrow: { before: never(' '), after: never(' ') },
    dot: { before: { ...fill(), ...unindent }, after: never() },
    callDot: { before: { ...call_dot, ...unindent }, after: never() },
    otherOperator: { before: { ...never(' '), preserve }, after: fill(' ') },
    operator: {
      before: position === 'before-newline' ? never(' ') : fill(' '),
      after: position === 'after-newline' ? never(' ') : fill(' ')
    }
  };
  const list = {
    afterOpen: fill(),
    beforeSeparator: comma.before,
    afterSeparator: comma.after,
    separators,
    beforeClose: { ...never(), preserve }
  };
  const inline = { before: never(' '), afterOpen: never(' '), between: never(' '), beforeClose: never(' ') };

  return {
    width: options.wrap_line_length || Infinity,
    indent: options.indent_size,
    maxBlankLines: Math.max(options.max_preserve_newlines - 1, 0),
    breakOrder: 'lastFit',
    styles: {
      root: { between: always(), beforeClose: { ...never(), preserve } },
      block: { before, afterOpen: always(''), between: always(), beforeClose: always('') },
      object: {
        before,
        afterOpen: always(''),
        between: { break: 'always', preserve },
        beforeSeparator: declaration.before,
        afterSeparator: declaration.after,
        beforeClose: always('')
      },
      inlineBlock: inline,
      inlineObject: { ...inline, beforeSeparator: never(), afterSeparator: never(' ') },
      call: list,
      // Keeps the code inside `if (...)` apart from the code in its body.
      head: { ...list, alwaysIndent: true },
      index: list,
      array: { ...list, beforeClose: { break: 'ifBroken', flat: '', preserve } },
      statement: { separators },
      functionStatement: { separators, before: { ...always(), blankLines: 1 } },
      invokedFunction: { separators, indent: 0 },
      case: { between: always() },
      caseWithBlock: { between: always(), indent: 0 },
      caseLabel: { separators },
      property: { separators },
      item: { separators, indentMode: 'merged' },
      bodyStatement: { separators, indentMode: 'merged' },
      clause: { between: { break: 'fill', preserve } },
      if: { indent: 0 }
    }
  };
}

function beautify(source_text, raw_options) {
  source_text = source_text || '';
  const options = new Options(raw_options);
  if (options.disabled) {
    return source_text;
  }
  check_supported(options, source_text);

  let eol = options.eol;
  if (eol === 'auto') {
    const first = source_text.match(/\r\n|[\n\r\u2028\u2029]/);
    eol = first ? first[0] : '\n';
  }
  const tree = parse(new Tokenizer(source_text, options).tokenize(), options);
  const output = layout(tree, create_settings(options)).toString();
  return eol === '\n' ? output : output.replace(/\n/g, eol);
}

module.exports.beautify = beautify;
module.exports.create_settings = create_settings;
module.exports.check_supported = check_supported;
