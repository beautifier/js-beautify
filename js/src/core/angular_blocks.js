/*jshint esversion: 11, node: true */

// Reads the blocks of Angular's templates, such as `@if (a) {` and its `}`. What a tag does
// is in `steps`, as in code_tags.js. `{{ a }}`, `@let` and messages with cases, such as
// `{a, plural, =1 {one} other {many}}`, are one token each, and do nothing.

'use strict';

const opening = 'if|for|switch|case|default|defer|boundary|content';
const continuing = 'else(?:\\s+if)?|empty|placeholder|loading|error';
const string = /"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|`(?:\\[^]|[^`\\])*`/.source;

function parens(depth) {
  return `\\((?:[^()"'\`]|${string}${depth ? `|${parens(depth - 1)}` : ''})*\\)`;
}

const condition = parens(5);
// Up to the `{` of a block. `{{` is the start of a value, but `{{{` is a `{` before one.
const up_to_content = `(?![\\w-])(?:\\s*${condition})?\\s*\\{(?!\\{(?!\\{))`;
const block = new RegExp(`@(?:(${opening})|(${continuing}))${up_to_content}`, 'y');
const next_block = new RegExp(`[ \\t]*@(${continuing})${up_to_content}`, 'y');
const goes_on = new RegExp(`(?:\\s|<!--(?:(?!-->)[^])*-->)*@(?:${continuing})${up_to_content}`, 'y');

const let_tag = new RegExp(`@let\\s+[\\w$]+\\s*=(?:[^@;"'\`]|${string})*;`, 'y');
// It has the content of the case after it.
const empty_case = new RegExp(`@(?:case(?:\\s*${condition})?|default)(?=\\s*@(?:case|default)\\b)|@default\\s+never\\s*;`, 'y');
// Without an end, it goes on to that of the page. The same goes for a message.
const value = new RegExp(`\\{\\{(?:(?!\\}\\})[^"'\`]|${string})*\\}\\}|\\{\\{[^]*?(?:\\}\\}|$)`, 'y');
const message_start = /\{\s*[^{},]+,\s*(?:plural|select|selectordinal)\s*,/y;
const case_before_value = /\{(?=\{\{(?!\{))/y;
const message_part = /[^{}]+|[{}]/y;

function continuing_step(name) {
  return /^else\s/.test(name) ? 'middle' : 'else';
}

function read_message(input) {
  const start = input.match(message_start);
  if (!start) {
    return '';
  }
  let [text] = start;
  for (let depth = 1; depth && input.hasNext();) {
    const [part] = input.match(case_before_value) || input.match(value) || input.match(message_part);
    text += part;
    depth += { '{': 1, '}': -1 } [part] || 0;
  }
  return text;
}

function read_value(input) {
  const [text] = input.match(value) || [read_message(input)];
  return text ? { text, steps: [] } : null;
}

// `} @else {` is one tag, unless there are lines between.
function read_end(input) {
  input.next();
  const next = input.match(next_block);
  if (next) {
    return { text: `}${next[0]}`, steps: [continuing_step(next[1])] };
  }
  return { text: '}', steps: [input.test(goes_on) ? 'middle' : 'close'] };
}

function read_start(input) {
  const alone = input.match(let_tag) || input.match(empty_case);
  if (alone) {
    return { text: alone[0], steps: [] };
  }
  const [text, opens, continues] = input.match(block) || [];
  return text ? { text, steps: [opens ? 'open' : continuing_step(continues)] } : null;
}

// Returns { text, steps }, or null if there is only text here. A `}` is text unless a
// block is open.
function read_angular(input, is_open) {
  const c = input.peek();
  if (c === '}') {
    return is_open ? read_end(input) : null;
  }
  return c === '{' ? read_value(input) : read_start(input);
}

module.exports = { read_angular };
