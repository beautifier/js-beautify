/*jshint esversion: 11, node: true */

// Says what a templating tag does, from its text: { kind, name }, where kind is
// 'value', 'open', 'middle' or 'close', or 'kept' if the text up to its closing tag
// should stay as it is. A middle tag without a condition also has `is_else`. See
// layout/sections.js.

'use strict';

const middle_names = new Set(['else', 'elif', 'elseif', 'empty']);
// The content of these is not in the language of the page, or its whitespace is
// part of the key that a translation is looked up by.
const kept_names = new Set(['verbatim', 'raw', 'comment', 'blocktranslate', 'blocktrans']);

// Any name can open a section: that depends on whether there is a tag that closes it.
function django_tag(text) {
  const [, name] = /^\{%[-+]?\s*(\w*)/.exec(text);
  if (name.startsWith('end')) {
    return { kind: 'close', name: name.slice(3) };
  }
  if (kept_names.has(name)) {
    return { kind: 'kept', name };
  }
  if (middle_names.has(name)) {
    return { kind: 'middle', name, is_else: /^\{%[-+]?\s*else\s*[-+]?%\}$/.test(text) };
  }
  return { kind: 'open', name };
}

const handlebars_kinds = { '#': 'open', '^': 'open', '/': 'close' };

function handlebars_tag(text) {
  const [, sign, name] = /^\{\{~?\s*([#\^\/]?)[>*]?\s*([^\s}~]*)/.exec(text);
  if (name === 'else' || sign === '^' && !name) {
    return { kind: 'middle', name, is_else: /^\{\{~?\s*(else|\^)\s*~?\}\}$/.test(text) };
  }
  return { kind: handlebars_kinds[sign] || 'value', name };
}

module.exports = { django_tag, handlebars_tag };
