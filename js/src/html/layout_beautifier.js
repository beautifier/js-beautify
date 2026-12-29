/*jshint esversion: 11, node: true */

// A trial: lays out a page and the scripts and styles in it as one tree. Nothing uses
// it yet except its tests. See layout_parser.js for what it covers.

'use strict';

const { layout } = require('../layout');
const { find_page_language } = require('../core/page_language');
const { Options } = require('./options');
const { Tokenizer } = require('./layout_tokenizer');
const { parse } = require('./layout_parser');
const javascript = require('../javascript/layout_beautifier');
const { Options: JavascriptOptions } = require('../javascript/options');
const css = require('../css/layout_beautifier');
const { Options: CssOptions } = require('../css/options');

// The attributes of a tag, and the end of it.
function create_tag_style(options) {
  const is_forced = options.wrap_attributes.startsWith('force');
  const is_expanded = options.wrap_attributes === 'force-expand-multiline';
  const is_aligned = options.wrap_attributes.includes('aligned');
  const preserve = options.wrap_attributes.startsWith('preserve') ? 'always' : 'never';
  // If aligned, the first attribute has the same column on a line of its own.
  const wrap_first = is_aligned ? 'never' : 'ifTooLong';
  return {
    indent: options.wrap_attributes_indent_size,
    indentMode: is_aligned ? 'aligned' : 'shared', // shared with the element, which starts on the same line
    minItems: Math.max(options.wrap_attributes_min_attrs, 0),
    wrap: { afterOpen: is_expanded ? 'always' : wrap_first, between: is_forced ? 'always' : 'ifTooLong' },
    wrapFollows: { beforeClose: is_expanded ? 'block' : 'nothing' },
    preserveNewlines: { afterOpen: preserve, between: preserve, beforeClose: preserve }
  };
}

// Sections of templating tags. A middle tag, such as `{{else}}`, lines up with the
// tags around the section.
function create_section_style(preserve, around_middle) {
  return {
    wrap: { between: 'ifTooLong' },
    wrapFollows: { beforeClose: 'block' },
    preserveNewlines: { empty: preserve, afterOpen: preserve, between: preserve, beforeClose: preserve },
    wrappedBubbles: true,
    separators: {
      'section.middle': {
        wrap: { before: around_middle, after: around_middle },
        preserveNewlines: { before: preserve, after: preserve },
        indentWrapped: { before: 'never' }
      }
    }
  };
}

// The styles of all sections. Those with a tag such as `{strip}` do not indent their content.
function create_section_styles(preserve) {
  const block_section = create_section_style(preserve, 'always');
  const styles = {
    'html.section': create_section_style(preserve, 'never'),
    // With a block element in it, each tag has its own line.
    'html.blockSection': {
      ...block_section,
      wrap: { before: 'always', after: 'always', afterOpen: 'always', between: 'ifTooLong', beforeClose: 'always' },
      preserveNewlines: { ...block_section.preserveNewlines, before: preserve, after: preserve }
    },
    'html.blockEdge': { ...block_section, wrap: { afterOpen: 'always', between: 'ifTooLong', beforeClose: 'always' } }
  };
  for (const [kind, style] of Object.entries(styles)) {
    styles[`${kind}.flat`] = { ...style, indent: 0 };
  }
  return styles;
}

// The content of a frame, without the edges around it.
function create_body_style(preserve, rule) {
  return {
    wrap: { afterOpen: rule, between: 'ifTooLong', beforeClose: rule },
    preserveNewlines: { empty: preserve, afterOpen: preserve, between: preserve, beforeClose: preserve },
    wrappedBubbles: true
  };
}

function create_frame_styles(options, preserve) {
  const styles = {
    'html.blockFrame': { indent: 0, wrap: { before: 'always', after: 'always' }, preserveNewlines: { before: preserve, after: preserve } },
    'html.inlineFrame': { indent: 0, wrappedBubbles: true },
    'html.emptyBody': { wrap: { empty: 'always' }, preserveNewlines: { empty: preserve } }
  };
  const bodies = {
    'html.blockBody': create_body_style(preserve, 'always'),
    'html.textBody': { ...create_body_style(preserve, 'ifTooLong'), wrapFollows: { afterOpen: 'block', beforeClose: 'block' } },
    'html.inlineBody': create_body_style(preserve, 'ifTooLong')
  };
  // Not in Options, since only this trial has it.
  const indent = options._get_boolean('indent_optional_wrappers', true) ? {} : { indent: 0 };
  for (const [kind, style] of Object.entries(bodies)) {
    styles[kind] = style;
    styles[`${kind}.optional`] = { ...style, ...indent };
  }
  return styles;
}

function create_styles(options) {
  const preserve = options.preserve_newlines ? 'always' : 'never';
  const tag = create_tag_style(options);
  return {
    root: { wrap: { between: 'ifTooLong' }, preserveNewlines: { between: preserve } },
    'html.otherTag': { wrap: { afterOpen: 'ifTooLong', between: 'ifTooLong' } },
    'html.tag': tag,
    // Its content is on the lines between its tags, or all on one line.
    'html.blockTag': {
      ...tag,
      wrap: { ...tag.wrap, after: 'ifTooLong' },
      wrapFollows: { ...tag.wrapFollows, after: 'block' },
      preserveNewlines: { ...tag.preserveNewlines, after: preserve }
    },
    'html.block': {
      wrap: { before: 'always', after: 'always', between: 'ifTooLong', beforeClose: 'ifTooLong' },
      wrapFollows: { beforeClose: 'block' },
      preserveNewlines: { before: preserve, after: preserve, between: preserve, beforeClose: preserve }
    },
    'html.inline': {
      wrap: { between: 'ifTooLong', beforeClose: 'ifTooLong' },
      preserveNewlines: { between: preserve, beforeClose: preserve },
      wrappedBubbles: true
    },
    ...create_frame_styles(options, preserve),
    ...create_section_styles(preserve),
    'html.embedded': {
      wrap: { before: 'always', after: 'always', between: 'always', beforeClose: 'always' },
      preserveNewlines: { before: preserve, after: preserve, between: preserve, beforeClose: 'always' } // for a comment at the end
    }
  };
}

// The styles of a language inside the page, with its own indent. Its root has that kind there.
function embedded_styles({ indent, styles }, root_kind) {
  const result = {};
  result[root_kind] = { ...styles.root, indent: 0 };
  for (const [kind, style] of Object.entries(styles)) {
    if (kind !== 'root') {
      result[kind] = { indent, ...style };
    }
  }
  return result;
}

// Reads the text of an element for layout_parser.js.
function create_reader({ parse_source }, options, kind) {
  return text => {
    const { children } = parse_source(text, options);
    const end = children.pop();
    return { kind, nodes: children, comments: end.commentsBefore };
  };
}

// The templating languages of a page. With `auto`, that depends on what is in it.
function find_languages(source, options) {
  const { templating } = options;
  if (options._get_array('templating', ['auto']).join() !== 'auto') {
    // Smarty has other uses for the braces of Django and Handlebars. The current beautifier
    // also has it off if one of those is on.
    const has_others = templating.includes('django') || templating.includes('handlebars');
    return has_others ? templating.filter(name => name !== 'smarty') : templating;
  }
  const language = find_page_language(source);
  if (language === 'smarty') {
    return ['erb', 'php', 'smarty'];
  }
  return language ? [...templating, language] : templating;
}

function beautify(source_text, raw_options) {
  const source = source_text.replace(/\r\n?/g, '\n');
  const options = new Options(raw_options);
  options.templating = find_languages(source, options);
  options.indent_handlebars = options.indent_handlebars && !options.templating.includes('smarty');
  // A script or style can have the tags that the page has, except for those that only HTML
  // has so far, unless the options for its language say otherwise.
  const embedded_languages = options.templating.filter(name => name !== 'smarty' && name !== 'angular');
  const embedded_options = { ...raw_options, templating: embedded_languages.length ? embedded_languages : ['none'] };
  const js_options = new JavascriptOptions(embedded_options);
  const css_options = new CssOptions(embedded_options);
  const languages = {
    script: create_reader(javascript, js_options, 'program'),
    style: css_options.disabled ? undefined : create_reader(css, css_options, 'css.program')
  };
  const tree = parse(new Tokenizer(source, options).tokenize(), options, languages);
  const settings = {
    width: Math.max(options.wrap_line_length, 0) || Infinity,
    indent: options.indent_size,
    indentText: options.indent_with_tabs ? options.indent_char : options.indent_char.repeat(options.indent_size),
    maxBlankLines: Math.max(options.max_preserve_newlines - 1, 0),
    indentBlankLines: options.indent_empty_lines,
    wrapOrder: 'lastFit',
    styles: {
      ...embedded_styles(javascript.create_settings(js_options), 'program'),
      ...embedded_styles(css.create_settings(css_options), 'css.program'),
      ...create_styles(options)
    }
  };
  return layout(tree, settings).toString();
}

module.exports.beautify = beautify;
