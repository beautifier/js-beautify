/*jshint esversion: 11, node: true */

// An alternative to beautifier.js: tokenize, parse to a tree, then let
// core/layout.js decide where lines break. Experimental; see index.js.

'use strict';

const { layout } = require('../core/layout');
const { Options } = require('./options');
const { Tokenizer } = require('./tokenizer');
const { parse } = require('./parser');

// Fails rather than quietly ignoring an option.
function check_supported(options) {
  const unsupported = ['test_output_raw'].filter(name => options[name]);
  if (unsupported.length) {
    throw new Error('Not supported by the layout engine: ' + unsupported.join(', '));
  }
}

function create_settings(options, first_indent = '') {
  const preserve = options.preserve_newlines;
  const indent_text = options.indent_with_tabs ? options.indent_char : options.indent_char.repeat(options.indent_size);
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
    preserve: ['expand', 'none'].includes(options.brace_style) && preserve,
    indent: 'ifIndented'
  };

  const separators = {
    comma,
    // A function gets its own line once the list has another newline.
    functionComma: options.comma_first ?
      { before: { ...comma.before, alsoIfBroken: true }, after: comma.after } :
      { before: comma.before, after: { ...comma.after, alsoIfBroken: true } },
    declaration,
    declarationWord: { after: fill(' ') },
    semicolon: { before: never(), after: never(' ') },
    assign: { before: never(' '), after: fill(' ') },
    arrow: { before: never(' '), after: fill(' ') },
    dot: { before: { ...fill(), ...unindent }, after: never() },
    callDot: { before: { ...call_dot, ...unindent }, after: never() },
    otherOperator: { before: { ...never(' '), preserve }, after: fill(' ') },
    operator: {
      before: position === 'before-newline' ? never(' ') : fill(' '),
      after: position === 'after-newline' ? never(' ') : fill(' ')
    }
  };
  const inside = options.space_in_paren ? ' ' : '';
  const list = {
    empty: never(options.space_in_empty_paren ? inside : ''),
    afterOpen: fill(inside),
    beforeSeparator: comma.before,
    afterSeparator: comma.after,
    separators,
    beforeClose: { ...never(inside), preserve: preserve && 'ifBroken' }
  };
  const empty = { ...never(), preserve };
  // With keep_array_indentation, arrays only break where the source does.
  const array = options.keep_array_indentation ?
    { ...list, afterOpen: { ...list.afterOpen, preserve: true }, beforeClose: { ...never(inside), preserve: true } } :
    { ...list, beforeClose: { break: 'ifBroken', flat: inside, preserve: preserve && 'ifBroken' } };
  const beforeOverrides = options.brace_style === 'expand';
  const block = { empty, before, beforeOverrides, afterOpen: always(''), between: always(), beforeClose: always('') };
  const unless_multiline = { break: 'ifMultiline', flat: ' ' };
  const inline = {
    empty,
    before: never(' '),
    afterOpen: unless_multiline,
    between: unless_multiline,
    beforeClose: unless_multiline
  };

  return {
    width: options.wrap_line_length || Infinity,
    indent: options.indent_size,
    indentText: indent_text,
    baseIndent: options.indent_level > 0 ? indent_text.repeat(options.indent_level) : first_indent,
    maxBlankLines: Math.max(options.max_preserve_newlines - 1, 0),
    indentBlankLines: options.indent_empty_lines,
    breakOrder: 'lastFit',
    styles: {
      root: { between: always(), beforeClose: { ...never(), preserve } },
      block,
      flatBlock: { ...block, indent: 0 },
      object: {
        empty,
        before,
        beforeOverrides,
        afterOpen: always(''),
        between: { break: 'always', preserve },
        beforeSeparator: declaration.before,
        afterSeparator: declaration.after,
        beforeClose: always('')
      },
      inlineBlock: inline,
      inlineObject: { ...inline, beforeSeparator: never(), afterSeparator: unless_multiline },
      call: list,
      // Keeps the code inside `if (...)` apart from the code in its body.
      head: { ...list, alwaysIndent: true },
      index: list,
      array,
      statement: { separators },
      functionStatement: { separators, before: { ...always(), blankLines: 1 } },
      invokedFunction: { separators, indent: 0 },
      case: { between: always() },
      caseWithBlock: { between: always(), indent: 0 },
      caseLabel: { separators },
      property: { separators },
      item: { separators, indentMode: 'merged', breaksParent: true },
      bodyStatement: { separators, indentMode: 'merged' },
      clause: { between: { break: 'fill', preserve } },
      if: { indent: 0, between: { break: 'never', flat: ' ', preserve } },
      doLoop: { indent: 0, between: fill(' ') }
    }
  };
}

function parse_source(source_text, options) {
  const tokenizer = new Tokenizer(source_text, options);
  tokenizer.start();
  return parse(tokenizer, options, /beautify preserve:start/.test(source_text));
}

function beautify(source_text, raw_options) {
  source_text = source_text || '';
  const options = new Options(raw_options);
  if (options.disabled) {
    return source_text;
  }
  check_supported(options);

  let eol = options.eol;
  if (eol === 'auto') {
    const first = source_text.match(/\r\n|[\n\r]/);
    eol = first ? first[0] : '\n';
  }
  const tree = parse_source(source_text, options);
  let output = layout(tree, create_settings(options, source_text.match(/^[\t ]*/)[0])).toString();
  if (options.end_with_newline) {
    output += '\n';
  }
  return eol === '\n' ? output : output.replace(/\n/g, eol);
}

module.exports.beautify = beautify;
module.exports.parse_source = parse_source;
module.exports.create_settings= create_settings;
module.exports.check_supported = check_supported;
