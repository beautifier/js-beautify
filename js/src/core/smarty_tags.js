/*jshint esversion: 11, node: true */

// Finds the tags of Smarty, with its usual delimiters. A `{` starts one if there is no
// space after it, and if it does not look like an object or a block of code. The tag ends
// at the `}` that is not in a string or in other braces. See layout/sections.js for `tag`.

'use strict';

const { InputScanner } = require('./inputscanner');

const single_quoted = /'(?:\\[^]|[^'\\])*'/.source;
// A tag in a string can hold quotes. A `{` that does not start one is text.
const tag_in_string = /\{[$\w\/](?:[^{}"']|'[^']*'|"[^"{}]*")*\}/.source;
const double_quoted = `"(?:\\\\[^]|${tag_in_string}|(?!${tag_in_string})\\{|[^"\\\\{])*"`;

// What is in a tag, with others inside it as values.
function content(depth) {
  const nested = depth ? `|\\{${content(depth - 1)}\\}` : '';
  return `(?:[^{}"']|${double_quoted}|${single_quoted}${nested})*`;
}

const rest = `${content(4)}\\}`;
const comment = /\{\*[^]*?(?:\*\}|$)/y;
const named = new RegExp(`\\{(\\/?)([a-zA-Z_][\\w-]*?)(?=[\\s}|]|->)${rest}`, 'y');
const value_start = /[$#(!\-\/+@{\\"']|\d+\D|[a-zA-Z_][\w\\]*(?:\(|::\w)/.source;
const code_start = /"[^"]*"\s*:|'[^']*'\s*:|-[\w-]+:|#\w+\s*[{(]/.source; // such as `{"a": 1}` and `{#a {`
const value = new RegExp(`\\{(?=${value_start})(?!${code_start})${rest}`, 'y');

// Those for all other cases, and those with a condition.
const else_names = new Set(['else', 'foreachelse', 'sectionelse', 'forelse']);
const condition = /^\{else(?:if|\s+if)\b/;
const flat_names = new Set(['literal', 'strip']);

// Any other name can open a section: that depends on whether there is a tag that closes it.
function smarty_tag(text, sign, name) {
  if (sign) {
    return { kind: 'close', name };
  }
  if (else_names.has(name) || name === 'elseif') {
    return { kind: 'middle', name, is_else: !condition.test(text) };
  }
  return { kind: 'open', name, is_flat: flat_names.has(name) };
}

// Returns { text, tag }, or null if no tag starts here. There is only a `tag` if it can be
// part of a section. With `is_kept`, it is code that is not Smarty's, with the tags around it.
function read_smarty(input) {
  const other = input.match(comment);
  const found = !other && input.match(named);
  if (!found) {
    const [text] = other || input.match(value) || [];
    return text ? { text } : null;
  }
  const [text, sign, name] = found;
  if (!sign && name === 'php') {
    return { text: text + input.match(/[^]*?(?:\{\/php\s*\}|$)/y)[0], is_kept: true };
  }
  return { text, tag: smarty_tag(text, sign, name) };
}

// Returns a map from the position of each tag in a page to what read_smarty says about it.
// In `{literal}`, everything up to `{/literal}` is text.
function find_smarty_tags(page) {
  const input = new InputScanner(page);
  const result = new Map();
  let position = input.readUntil(/\{/g).length;
  while (input.hasNext()) {
    const found = read_smarty(input);
    if (found) {
      result.set(position, found);
    }
    position += (found ? found.text : input.next()).length;
    const is_literal = found && found.tag && found.tag.kind === 'open' && found.tag.name === 'literal';
    position += input.readUntil(is_literal ? /\{\/literal\s*\}/g : /\{/g).length;
  }
  return result;
}

const braces = { ldelim: '{', rdelim: '}' };
// These are not values for the code around them. Neither is `{$a = 1}`.
const silent_names = new Set(['append', 'assign', 'config_load', ...flat_names, ...Object.keys(braces)]);
const assignment = /^\{\$(?:->|[^\s=(|<>!])+\s*=(?!=)/;

// Whether the tag has a partner that it may indent with. An opening one needs one that closes it.
function is_in_section({ kind, name }, closed_names) {
  return !flat_names.has(name) && (kind !== 'open' || closed_names.has(name));
}

function code_tag({ text, tag, is_kept }, closed_names) {
  if (tag && is_in_section(tag, closed_names)) {
    return { text, tag, prints: false };
  }
  const name = tag && tag.name;
  const is_silent = is_kept || silent_names.has(name) || text.startsWith('{*') || assignment.test(text);
  return { text, prints: !is_silent, brace: braces[name], is_flat: flat_names.has(name) };
}

// The tags in one part of a page, such as a script, for the tokenizer of its language: a map
// from their positions in it to { text, tag, prints, brace, is_flat }. Only a tag of a section
// that indents has a `tag`. Any other `prints` a value, stands for a `brace`, is a tag of a
// section that `is_flat`, or is none of those, such as a comment.
function tags_in_code(tags, start, end) {
  const found = [];
  for (let position = start; position < end; position++) {
    if (tags.has(position)) {
      found.push([position - start, tags.get(position)]);
    }
  }
  const closers = found.flatMap(([, { tag }]) => tag && tag.kind === 'close' ? tag.name : []);
  const closed_names = new Set(closers);
  return new Map(found.map(([position, tag]) => [position, code_tag(tag, closed_names)]));
}

module.exports = { find_smarty_tags, tags_in_code };
