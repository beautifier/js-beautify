/*jshint esversion: 11, node: true */

// A trial: tokenize, parse to a tree, then let layout/index.ts decide where lines wrap. Only
// the HTML trial and tests use it. See index.js for the current beautifier.

'use strict';

const { layout } = require('../layout');
const { Options } = require('./options');
const { tokenize } = require('./layout_tokenizer');
const { place_tags } = require('./layout_tags');
const { parse } = require('./layout_parser');

const always_if = condition => condition ? 'always' : 'never';
// The boundaries of a separator, or around a block.
const both = value => ({ before: value, after: value });

// A name that needs more padding than this gets none, and the others line up without it.
const max_padding = 16;

// Most tokens ask for a space where the source has one. Only `between` keeps those.
const bracket = { afterOpen: 'never', beforeSeparator: 'never' };

// After a comma between selectors, and after one in a prelude such as `@media a, b`, which only
// `selector_separator_newline` is for.
function create_comma_styles(options, parts) {
  const { selector_separator: separator, selector_separator_newline: is_newline } = options;
  const query = { ...parts, wrap: { afterSeparator: always_if(is_newline) }, indentWrapped: { afterSeparator: 'never' } };
  const selectors = {
    default: query,
    newline: { ...query, wrap: { afterSeparator: 'always' } },
    space: { ...parts, preserveNewlines: {} },
    none: { ...parts, preserveNewlines: {}, space: { ...parts.space, afterSeparator: 'never' } }
  };
  return { 'css.query': query, 'css.selectors': selectors[separator] };
}

const bracket_comma = { space: { after: 'fromToken' }, preserveNewlines: { after: 'always' } }; // see layout_parser.js

// What is in a statement. It only has the newlines that the source has after a comma or colon.
function create_part_styles(options) {
  const combinator = always_if(options.space_around_combinator);
  const parts = {
    space: { ...bracket, afterSeparator: 'always' },
    preserveNewlines: { afterSeparator: 'always' },
    separators: {
      bracketComma: bracket_comma,
      combinator: { space: both(combinator) },
      tag: { preserveNewlines: both('always'), indentWrapped: both('never') } // see layout_tags.js
    }
  };
  const colon = { alignTo: { after: 'value' }, space: { after: 'always' }, preserveNewlines: { after: 'always' } };
  const declaration = aligns_values(options) ? { ...parts, separators: { ...parts.separators, colon } } : parts;
  const lines = { afterOpen: 'always', afterSeparator: 'always', beforeClose: 'always' };
  return {
    ...create_comma_styles(options, parts),
    'css.firstCombinator': { space: { after: combinator } },
    'css.atPrelude': parts,
    'css.declaration': declaration,
    'css.gridDeclaration': { ...declaration, preserveNewlines: { afterSeparator: 'always', between: 'always' } },
    'css.parens': parts,
    'css.map': options.selector_separator_newline ? { wrap: lines, space: bracket, preserveNewlines: lines, separators: { bracketComma: bracket_comma } } : parts
  };
}

// Not in Options, since only this trial has it.
function aligns_values(options) {
  return options.raw_options.align_columns === 'values';
}

const create_columns = options => aligns_values(options) ? { value: { maxPadding: max_padding } } : {};

function create_rule_styles(options) {
  const blank_lines = options.newline_between_rules ? 1 : 0;
  const lines = { wrap: both('always'), preserveNewlines: both('always') };
  const rule = { ...lines, blankLines: both(blank_lines) };
  return {
    'css.rule': rule,
    'css.ruleAfterTag': { ...lines, blankLines: { after: blank_lines } },
    'css.conditionalRule': { wrap: { after: 'always' }, preserveNewlines: { after: 'always' }, blankLines: { after: blank_lines } },
    'css.kept': rule,
    'css.tag': lines
  };
}

// Sections of templating tags, around rules or declarations.
function create_section_styles(options, rule) {
  const inside = { afterOpen: 'always', between: 'always', beforeClose: 'always' };
  const section = {
    columns: create_columns(options),
    wrap: inside,
    preserveNewlines: { ...inside, empty: 'always' },
    separators: {
      'section.middle': { wrap: both('always'), preserveNewlines: both('always'), indentWrapped: { before: 'never' } }
    }
  };
  return {
    'css.section': section,
    'css.section.rules': {
      ...section,
      wrap: { ...section.wrap, ...rule.wrap },
      preserveNewlines: { ...section.preserveNewlines, ...rule.preserveNewlines },
      blankLines: rule.blankLines
    }
  };
}

function create_block_styles(options) {
  const columns = create_columns(options);
  const inside = { afterOpen: 'always', between: 'always', beforeClose: 'always' };
  return {
    root: {
      columns,
      wrap: { between: 'always' },
      preserveNewlines: { between: 'always', beforeClose: 'always' }
    },
    'css.block': {
      columns,
      wrap: { ...inside, before: always_if(options.brace_style === 'expand') },
      space: { before: 'always' },
      preserveNewlines: inside,
      indentWrapped: { before: 'never' }
    }
  };
}

function create_settings(options) {
  const rules = create_rule_styles(options);
  const indent_text = options.indent_with_tabs ? options.indent_char : options.indent_char.repeat(options.indent_size);
  return {
    width: Infinity,
    indent: options.indent_size,
    indentText: indent_text,
    baseIndent: indent_text.repeat(Math.max(options.indent_level, 0)),
    maxBlankLines: Math.max(options.max_preserve_newlines - 1, 0),
    indentBlankLines: options.indent_empty_lines,
    wrapOrder: 'lastFit',
    styles: {
      ...create_block_styles(options),
      ...create_part_styles(options),
      ...rules,
      ...create_section_styles(options, rules['css.rule'])
    }
  };
}

const tag_languages = new Set(['django', 'erb', 'handlebars', 'php']);

// `create_reader` is for tags that only the caller can read. See layout_tokenizer.js.
function parse_source(source_text, options, create_reader) {
  const languages = options.templating.filter(language => tag_languages.has(language));
  const tokens = tokenize(source_text, languages, create_reader);
  return parse(create_reader || languages.length ? place_tags(tokens, source_text) : tokens);
}

function beautify(source_text, raw_options) {
  const options = new Options(raw_options);
  if (options.disabled) {
    return source_text;
  }
  const { eol } = options;
  const [first_eol] = source_text.match(/\r\n|[\n\r]/) || ['\n'];
  const source = source_text.replace(/\r\n?/g, '\n');
  const output = layout(parse_source(source, options), create_settings(options)).toString();
  const end = options.end_with_newline && !output.endsWith('\n') ? '\n' : '';
  return (output + end).replace(/\n/g, eol === 'auto' ? first_eol : eol);
}

module.exports.beautify = beautify;
module.exports.parse_source = parse_source;
module.exports.create_settings = create_settings;
