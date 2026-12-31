// Checks that every output in docs/layout/examples is what the engine gives for
// the source and settings above it, and that all settings are formatted alike, with
// one property on a line. To rewrite both instead, run:
//
//   UPDATE_EXAMPLES=1 node --test js/test/layout/examples.test.ts
//
// The README there describes the blocks that an example is made of.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { layout } from '../../src/layout/index.ts';
import type { Node, Settings } from '../../src/layout/index.ts';
import { parse } from './parse.ts';

type Json = Record<string, any>;

const folder = new URL('../../../docs/layout/examples/', import.meta.url);
const require = createRequire(import.meta.url);
const beautify = require('../../src/index.js');
const { parse_source: parseCss } = require('../../src/css/layout_beautifier.js');
const defaults: Settings = { width: 80, indent: 4, maxBlankLines: 1, wrapOrder: 'outermost', styles: {} };

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

function merge(base: Json, changes: Json): Json {
  const result = { ...base };
  for (const [key, value] of Object.entries(changes)) {
    result[key] = isObject(value) && isObject(base[key]) ? merge(base[key], value) : value;
  }
  return result;
}

// `changes` goes from a kind of block, or the text of a token, to properties.
function changeTree(node: Node, changes: Json): Node {
  Object.assign(node, changes['children' in node ? node.kind : node.text]);
  if ('children' in node) node.children.forEach(child => changeTree(child, changes));
  return node;
}

function withOutputs(doc: string): string {
  let language = '', source = '';
  let base: Json = {}, change: Json = {}, tree: Json = {};
  let format = () => '';
  const formatTree = () => {
    const root = changeTree(language === 'css' ? parseCss(source, { templating: [] }) : parse(source), tree);
    return layout(root as ReturnType<typeof parse>, merge(merge(defaults, base), change) as Settings).toString();
  };
  const blocks: Record<string, (text: string, language: string) => void> = {
    source(text, name) {
      source = text.trimEnd();
      language = name;
      base = change = tree = {};
      format = formatTree;
    },
    base(text) { base = JSON.parse(text); },
    settings(text) { change = JSON.parse(text); },
    tree(text) { tree = JSON.parse(text); },
    options(text) {
      const options = JSON.parse(text);
      format = () => beautify[language](source, options);
    },
  };
  return doc.replace(/^```(\w+)(?: (\w+))?\n([^]*?)^```$/gm, (whole, name, role, text) => {
    if (!role) return whole;
    if (role === 'output') return `\`\`\`${name} output\n${format()}\n\`\`\``;
    assert.ok(Object.hasOwn(blocks, role), `unknown kind of block: ${role}`);
    blocks[role](text, name);
    return name === 'json' ? `\`\`\`json ${role}\n${JSON.stringify(JSON.parse(text), null, 2)}\n\`\`\`` : whole;
  });
}

for (const name of readdirSync(folder).filter(file => file.endsWith('.md'))) {
  test(`example outputs and formatting are up to date: ${name}`, () => {
    const file = new URL(name, folder);
    const doc = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    const expected = withOutputs(doc);
    if (process.env.UPDATE_EXAMPLES) writeFileSync(file, expected);
    else assert.equal(doc, expected);
  });
}
