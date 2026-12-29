/*jshint esversion: 11, node: true */

// An alternative to beautifier.js: tokenize, parse to a tree, then let
// layout/index.ts decide where lines wrap. Experimental; see index.js.

'use strict';

const { layout } = require('../layout');
const { Options } = require('./options');
const { Tokenizer } = require('./tokenizer');
const { Tokenizer: TagTokenizer } = require('./layout_tokenizer');
const { parse } = require('./parser');

// Fails rather than quietly ignoring an option.
function check_supported(options) {
  const unsupported = ['test_output_raw'].filter(name => options[name]);
  if (unsupported.length) {
    throw new Error('Not supported by the layout engine: ' + unsupported.join(', '));
  }
}

const always_if = condition => condition ? 'always' : 'never';
const for_boundary = (name, value) => ({
  [name]: value
});

function create_separators(options) {
  const preserve = always_if(options.preserve_newlines);
  // The side of a comma that can wrap.
  const comma_boundary = value => for_boundary(options.comma_first ? 'before' : 'after', value);
  const comma = { wrap: comma_boundary('ifTooLong'), space: { after: 'always' }, preserveNewlines: comma_boundary(preserve) };
  const assign = { wrap: { after: 'ifTooLong' }, space: { before: 'always', after: 'always' }, preserveNewlines: { after: preserve } };
  const dot = {
    wrap: { before: 'ifTooLong' },
    space: { after: 'never' },
    preserveNewlines: { before: preserve },
    indentWrapped: { before: always_if(!options.unindent_chained_methods) }
  };
  const before_operator = options.operator_position !== 'before-newline';
  const after_operator = options.operator_position !== 'after-newline';
  return {
    comma,
    // A function gets its own line once the list has another newline.
    functionComma: { ...comma, wrapFollows: comma_boundary('block') },
    declaration: { ...comma, wrap: comma_boundary('always') },
    declarationWord: { ...assign, space: { after: 'always' } },
    semicolon: { space: { after: 'always' } },
    assign,
    arrow: assign,
    dot,
    callDot: { ...dot, wrap: { before: options.break_chained_methods ? 'always' : 'ifTooLong' } },
    tag: { preserveNewlines: { before: preserve, after: preserve } }, // see parser_tags.js
    otherOperator: { ...assign, preserveNewlines: { before: preserve, after: preserve } },
    operator: {
      wrap: { before: before_operator ? 'ifTooLong' : 'never', after: after_operator ? 'ifTooLong' : 'never' },
      space: { before: 'always', after: 'always' },
      preserveNewlines: { before: before_operator ? preserve : 'never', after: after_operator ? preserve : 'never' }
    }
  };
}

// The boundary next to a comma that can wrap, in a block's own settings.
const comma_boundary_of = options => options.comma_first ? 'beforeSeparator' : 'afterSeparator';

function create_list_styles(options, separators) {
  const preserve = always_if(options.preserve_newlines);
  const comma_boundary = comma_boundary_of(options);
  const inside = always_if(options.space_in_paren);
  const list = {
    wrap: { afterOpen: 'ifTooLong', ...for_boundary(comma_boundary, 'ifTooLong') },
    space: { empty: always_if(options.space_in_paren && options.space_in_empty_paren), afterOpen: inside, afterSeparator: 'always', beforeClose: inside },
    preserveNewlines: { afterOpen: preserve, beforeClose: options.preserve_newlines ? 'ifWrapped' : 'never', ...for_boundary(comma_boundary, preserve) },
    separators
  };
  // With keep_array_indentation, arrays only wrap where the source does.
  const kept_array = { ...list, preserveNewlines: { ...list.preserveNewlines, afterOpen: 'always', beforeClose: 'always' } };
  const array = { ...list, wrapFollows: { beforeClose: 'block' } };
  return {
    call: list,
    // Keeps the code inside `if (...)` apart from the code in its body.
    head: {
      ...list,
      alwaysIndent: true,
      space: { ...list.space, before: options.space_before_conditional ? 'always' : 'fromToken' },
      preserveNewlines: { ...list.preserveNewlines, before: preserve }
    },
    index: list,
    array: options.keep_array_indentation ? kept_array : array
  };
}

// A name that needs more padding than this gets none, and the others line up without it.
const max_padding = 16;

function create_brace_styles(options) {
  const preserve = always_if(options.preserve_newlines);
  const comma_boundary = comma_boundary_of(options);
  const expand = options.brace_style === 'expand';
  const block = {
    beforeOverrides: expand,
    wrap: { before: always_if(expand), afterOpen: 'always', between: 'always', beforeClose: 'always' },
    space: { before: 'always', between: 'always' },
    preserveNewlines: {
      before: expand || options.brace_style === 'none' ? preserve : 'never',
      empty: preserve,
      afterOpen: preserve,
      between: preserve,
      beforeClose: preserve
    },
    indentWrapped: { before: 'ifIndented' },
    countsAsWrap: { before: false }
  };
  // On one line or not, each object has its own column.
  const columns = options.align_values ? { value: { maxPadding: max_padding } } : {};
  const inline = {
    wrap: { afterOpen: 'ifNothingElse' },
    wrapFollows: { afterOpen: 'branch', between: 'branch', beforeClose: 'branch' },
    space: { before: 'always', afterOpen: 'always', between: 'always', beforeClose: 'always' },
    preserveNewlines: { empty: preserve }
  };
  return {
    block,
    switchBlock: options.jslint_happy ? { ...block, indent: 0 } : block,
    object: {
      ...block,
      columns,
      wrap: { ...block.wrap, ...for_boundary(comma_boundary, 'always') },
      space: { before: 'always', afterSeparator: 'always' },
      preserveNewlines: { ...block.preserveNewlines, ...for_boundary(comma_boundary, preserve) }
    },
    inlineBlock: inline,
    inlineObject: {
      ...inline,
      columns,
      wrapFollows: { ...inline.wrapFollows, afterSeparator: 'branch' },
      space: { ...inline.space, afterSeparator: 'always' }
    }
  };
}

function create_statement_styles(options, separators) {
  const preserve = always_if(options.preserve_newlines);
  const lines = { wrap: { between: 'always' }, space: { between: 'always' }, preserveNewlines: { between: preserve } };
  const code = { separators };
  return {
    root: { ...lines, preserveNewlines: { between: preserve, beforeClose: preserve } },
    statement: code,
    functionStatement: {
      wrap: { before: 'always' },
      space: { before: 'always' },
      preserveNewlines: { before: preserve },
      blankLines: { before: 1 },
      separators
    },
    invokedFunction: { ...code, indent: 0 },
    specifiers: { ...code, indent: 0 }, // the names in `import` or `export`
    case: lines,
    caseWithBlock: { ...lines, indent: 0 },
    caseLabel: code,
    property: options.align_values ? { separators: { ...separators, colon: { alignTo: { after: 'value' } } } } : code,
    item: { ...code, indentMode: 'merged', wrappedBubbles: true },
    bodyStatement: { ...code, indentMode: 'merged' },
    clause: { wrap: { between: 'ifTooLong' }, preserveNewlines: { between: preserve } },
    if: { ...lines, wrap: {}, indent: 0 },
    doLoop: { ...lines, wrap: { between: 'ifTooLong' }, indent: 0 }
  };
}

// Sections of templating tags. A middle tag, such as `{{else}}`, lines up with the
// tags around the section.
function create_section_style(style, preserve, wrap) {
  const both = { before: wrap, after: wrap };
  const keep = { before: preserve, after: preserve };
  const inside = { empty: preserve, afterOpen: preserve, between: preserve, beforeClose: preserve };
  return {
    ...style,
    wrap: { ...style.wrap, ...both, afterOpen: wrap, between: wrap, beforeClose: wrap === 'always' ? wrap : 'never' },
    wrapFollows: { beforeClose: 'block' },
    space: { ...style.space, afterOpen: 'fromToken', beforeClose: 'fromToken', empty: 'fromToken' },
    preserveNewlines: { ...style.preserveNewlines, ...keep, ...inside },
    separators: {
      ...style.separators,
      'section.middle': { wrap: both, preserveNewlines: keep, indentWrapped: { before: 'never' } }
    }
  };
}

function create_section_styles(options, { object, call }) {
  const preserve = always_if(options.preserve_newlines);
  return {
    'section.block': create_section_style({}, preserve, 'always'),
    'section.object': create_section_style({ ...object, columns: {}, beforeOverrides: false }, preserve, 'always'),
    'section.items': create_section_style({ ...call, wrappedBubbles: true }, preserve, 'ifTooLong')
  };
}

function create_settings(options, first_indent = '') {
  const indent_text = options.indent_with_tabs ? options.indent_char : options.indent_char.repeat(options.indent_size);
  const separators = create_separators(options);
  const brace_styles = create_brace_styles(options);
  const list_styles = create_list_styles(options, separators);
  return {
    width: Math.max(options.wrap_line_length, 0) || Infinity,
    indent: options.indent_size,
    indentText: indent_text,
    baseIndent: options.indent_level > 0 ? indent_text.repeat(options.indent_level) : first_indent,
    maxBlankLines: Math.max(options.max_preserve_newlines - 1, 0),
    indentBlankLines: options.indent_empty_lines,
    wrapOrder: 'lastFit',
    styles: {
      ...create_statement_styles(options, separators),
      ...brace_styles,
      ...list_styles,
      ...create_section_styles(options, { ...brace_styles, ...list_styles })
    }
  };
}

const tag_starts = { django: /{[{%#]/, handlebars: /{{/, erb: /<%/, php: /<\?/ };

// `create_reader` is for tags that only the caller can read. See layout_tokenizer.js.
function create_tokenizer(source_text, options, create_reader) {
  const { templating } = options;
  const has_tags = create_reader || templating.some(language => tag_starts[language] && tag_starts[language].test(source_text));
  const tokenizer = has_tags ? new TagTokenizer(source_text, options, create_reader) : new Tokenizer(source_text, options);
  tokenizer.start();
  return tokenizer;
}

function has_preserved(source_text) {
  return source_text.includes(' preserve:start ');
}

function parse_source(source_text, options, create_reader) {
  return parse(create_tokenizer(source_text, options, create_reader), options, has_preserved(source_text));
}

// Whether the parser can read the same tokens again. Not if it merged some of them. And a `/`
// or `<` after an object can be read in two ways, which depends on whether the parser was at
// the `}` by then: that can change once other braces wrap.
function can_repeat(tokens, { has_tags }, source_text) {
  return !has_tags && !has_preserved(source_text) &&
    !tokens.some((token, i) => i > 0 && tokens[i - 1].ends_operand && /^[\/<]/.test(token.text));
}

const inline_kinds = new Set(['inlineBlock', 'inlineObject']);

const is_split = block => block.hasWrap && inline_kinds.has(block.kind);

// Adds the positions of braces that should stay on one line, but do not. Those inside
// others of them may fit once the outer ones wrap, so they only count if they have more
// text than fits in the width.
function find_split_braces(root, width, found) {
  let length = 0; // of the text so far
  const around = [{ block: root, next: 0, start: 0, is_inside: false }]; // each block around the text
  while (around.length) {
    const place = around[around.length - 1];
    const { block, start, is_inside } = place;
    const child = block.children[place.next++];
    if (child && child.children) {
      around.push({ block: child, next: 0, start: length, is_inside: is_inside || is_split(block) });
    } else if (child) {
      length += child.text.length;
    } else {
      around.pop();
      if (is_split(block) && (!is_inside || length - start > width)) {
        found.add(block.children[0].position);
      }
    }
  }
}

// Braces that stay on one line have other rules than those that wrap. If they cannot
// stay on one line after all, start again with them as the other kind. Otherwise
// formatting the output again would change it.
function layout_source(source_text, options, settings) {
  const expanded = new Set();
  // Without a width, the outer braces make no difference to what fits.
  const width = options.wrap_line_length;
  let tokenizer = create_tokenizer(source_text, options);
  let tokens = [];
  for (;;) {
    const result = layout(parse(tokenizer, options, has_preserved(source_text), expanded, tokens), settings);
    const count = expanded.size;
    if (options.brace_preserve_inline) {
      find_split_braces(result, width, expanded);
    }
    if (expanded.size === count) {
      return result;
    }
    if (!can_repeat(tokens, tokenizer, source_text)) {
      tokenizer = create_tokenizer(source_text, options);
      tokens = [];
    }
  }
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
  let output = layout_source(source_text, options, create_settings(options, source_text.match(/^[\t ]*/)[0])).toString();
  if (options.end_with_newline) {
    output += '\n';
  }
  return eol === '\n' ? output : output.replace(/\n/g, eol);
}

module.exports.beautify = beautify;
module.exports.parse_source = parse_source;
module.exports.create_settings = create_settings;
module.exports.check_supported = check_supported;
