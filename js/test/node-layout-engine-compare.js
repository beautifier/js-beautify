/*jshint esversion: 11, node: true */

// Compares the experimental layout engine with the current one: first whether
// the output is the same, then how long each takes.
//
// node js/test/node-layout-engine-compare.js output [cases.json] [group]
// node js/test/node-layout-engine-compare.js time [seconds]
//
// cases.json is a list of { group, input, options }, such as the one recorded
// from js-beautify's own tests in code-layout.

'use strict';

const { performance } = require('perf_hooks');

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const beautify = require('../src/index').js;
const { layout } = require('../src/core/layout');
const { create_settings } = require('../src/javascript/layout_beautifier');
const { Options } = require('../src/javascript/options');
const { Tokenizer } = require('../src/javascript/tokenizer');
const { parse } = require('../src/javascript/parser');

const files = ['underscore.js', 'underscore-min.js', 'github-min.js'];
const read = file => fs.readFileSync(path.join(__dirname, '../../test/resources', file), 'utf8');
const with_layout = options => ({ ...options, layout_engine: true });

// Every token and comment, ignoring the whitespace around and inside comments.
function token_texts(source, options) {
  const texts = [];
  const add = token => texts.push(token.type.includes('COMMENT') || token.type === 'TK_UNKNOWN' ? token.text.replace(/\s+/g, ' ').trim() : token.text);
  const stream = new Tokenizer(source, new Options(options)).tokenize();
  for (let token = stream.next(); token; token = stream.next()) {
    if (token.comments_before) {
      for (let comment = token.comments_before.next(); comment; comment = token.comments_before.next()) {
        add(comment);
      }
    }
    add(token);
  }
  return texts.join('\0');
}

function describe(source, output, options) {
  const lines = output.split('\n');
  const too_long = options.wrap_line_length ? lines.filter(line => line.length > options.wrap_line_length).length : 0;
  const kept = token_texts(source, options) === token_texts(output, options);
  return `${lines.length} lines, ${too_long} too long, tokens ${kept ? 'kept' : 'CHANGED'}`;
}

function compare_files() {
  for (const file of files) {
    for (const wrap_line_length of [0, 80]) {
      const expected = beautify(read(file), { wrap_line_length }).split('\n');
      const actual = beautify(read(file), with_layout({ wrap_line_length })).split('\n');
      // Lines that only one side has, whatever their position.
      const counts = new Map();
      expected.forEach(line => counts.set(line, (counts.get(line) || 0) + 1));
      const added = actual.filter(line => {
        const count = counts.get(line) || 0;
        counts.set(line, count - 1);
        return count <= 0;
      });
      const missing = expected.length - (actual.length - added.length);
      const same = expected.join('\n') === actual.join('\n');
      console.log(`${file}, width ${wrap_line_length || 'none'}: ${same ? 'identical' : `${missing} of ${expected.length} lines differ`}`);
      const again = beautify(actual.join('\n'), with_layout({ wrap_line_length })) === actual.join('\n');
      const again_current = beautify(expected.join('\n'), { wrap_line_length }) === expected.join('\n');
      console.log(`  current: ${describe(read(file), expected.join('\n'), { wrap_line_length })}, second run ${again_current ? 'same' : 'differs'}`);
      console.log(`  layout:  ${describe(read(file), actual.join('\n'), { wrap_line_length })}, second run ${again ? 'same' : 'differs'}`);
      let shown = 0;
      for (let i = 0; i < expected.length && !same && shown < 1; i++) {
        if (expected[i] !== actual[i]) {
          shown++;
          console.log(`  first at line ${i + 1}\n    current: ${JSON.stringify(expected.slice(Math.max(i - 1, 0), i + 4).map(l => l.slice(0, 110)))}\n    layout:  ${JSON.stringify(actual.slice(Math.max(i - 1, 0), i + 4).map(l => l.slice(0, 110)))}`);
        }
      }
    }
  }
}

function compare_cases(file, group) {
  const totals = { same: 0, different: 0, unsupported: 0, error: 0 };
  for (const test of JSON.parse(fs.readFileSync(file, 'utf8'))) {
    let outcome, actual;
    try {
      actual = beautify(test.input, with_layout(test.options));
      outcome = actual === beautify(test.input, test.options) ? 'same' : 'different';
      if (token_texts(actual, test.options) !== token_texts(test.input, test.options)) {
        outcome = 'error';
      }
    } catch (error) {
      outcome = error.message.startsWith('Not supported') ? 'unsupported' : 'error';
      actual = error.stack;
    }
    totals[outcome]++;
    if (outcome === 'error' || (outcome === 'different' && group && test.group.includes(group))) {
      console.log(JSON.stringify(test.options), JSON.stringify(test.input), '\n  current:', JSON.stringify(beautify(test.input, test.options)), '\n  layout: ', JSON.stringify(actual));
    }
  }
  console.log('recorded cases:', totals);
}

// Runs every stage in turn, so that anything else slowing the machine down
// affects them all.
function time_file(file, wrap_line_length, seconds) {
  const source = read(file);
  const raw = { wrap_line_length };
  const options = new Options(raw);
  const settings = create_settings(options);
  const tokenize = () => new Tokenizer(source, options).tokenize();
  const stages = {
    current: () => beautify(source, raw),
    layout: () => beautify(source, with_layout(raw))
  };
  const names = [...Object.keys(stages), 'tokenize', 'parse', 'fit', 'print'];
  const times = Object.fromEntries(names.map(name => [name, []]));
  const start = performance.now();
  for (let round = 0; performance.now() - start < seconds * 1000; round++) {
    const warm = performance.now() - start > seconds * 300;
    const record = (name, fn) => { // jshint ignore:line
      const from = performance.now();
      const result = fn();
      if (warm) {
        times[name].push(performance.now() - from);
      }
      return result;
    };
    const order = round % 2 ? ['current', 'layout'] : ['layout', 'current'];
    order.forEach(name => record(name, stages[name]));
    const tokens = record('tokenize', tokenize);
    const tree = record('parse', () => parse(tokens, options));
    const result = record('fit', () => layout(tree, settings));
    record('print', () => result.toString());
  }
  const row = {};
  for (const name of names) {
    const sorted = times[name].sort((a, b) => a - b);
    row[name] = sorted[Math.floor(sorted.length / 2)];
  }
  row.ratio = row.layout / row.current;
  row.runs = times.current.length;
  return row;
}

const [mode, first, second, third] = process.argv.slice(2);
if (mode === 'output') {
  compare_files();
  if (first) {
    compare_cases(first, second);
  }
} else if (mode === 'one') {
  console.log(JSON.stringify(time_file(first, Number(second), Number(third))));
} else if (mode === 'cold') {
  const source = read(first);
  const options = { wrap_line_length: Number(second) };
  const start = performance.now();
  beautify(source, third === 'layout' ? with_layout(options) : options);
  console.log(performance.now() - start);
} else if (mode === 'time') {
  const node = args => {
    const run = spawnSync(process.execPath, [__filename, ...args], { encoding: 'utf8' });
    if (run.status !== 0) {
      throw new Error(run.stderr);
    }
    return JSON.parse(run.stdout);
  };
  const rows = {};
  console.log('load', os.loadavg().map(n => n.toFixed(1)).join(' '));
  for (const file of files) {
    for (const width of ['0', '80']) {
      const row = node(['one', file, width, first || '20']);
      const cold = { current: [], layout: [] };
      for (let i = 0; i < 11; i++) {
        for (const engine of i % 2 ? ['current', 'layout'] : ['layout', 'current']) {
          cold[engine].push(node(['cold', file, width, engine]));
        }
      }
      const median = list => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
      row['cold current'] = median(cold.current);
      row['cold layout'] = median(cold.layout);
      rows[`${file} ${width === '0' ? 'none' : width}`] = Object.fromEntries(Object.entries(row).map(([key, value]) => [key, +value.toFixed(2)]));
    }
  }
  console.table(rows);
  console.log('load', os.loadavg().map(n => n.toFixed(1)).join(' '));
} else {
  console.log('Usage: node-layout-engine-compare.js output [cases.json] [group] | time [seconds]');
}
