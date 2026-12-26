#!/usr/bin/env node

/*jshint node:true */

// Runs the generated JavaScript and HTML tests with the layout engine doing the
// JavaScript. The engine differs from the tests in some cases. Those
// are listed as intended, a gap to fix, or invalid code, with their output, in
// resources/layout-engine-differences.json. This fails on any other difference,
// on a changed output, and on an entry that is no longer needed.
//
// With --json, prints the differences that are not listed, to add to the file.

'use strict';

const SanityTest = require('./sanitytest');
const Urlencoded = require('../src/unpackers/urlencode_unpacker');
const { js, css, html } = require('../src/index');
const { run_javascript_tests } = require('./generated/beautify-javascript-tests');
const { run_html_tests } = require('./generated/beautify-html-tests');
const listed_groups = require('./resources/layout-engine-differences.json');

// The tests set these for every case, or change them without affecting layout.
const ignored_options = new Set(['selector_separator', 'eol', 'disabled', 'test_output_raw']);
const defaults = {
  indent_size: 4,
  indent_char: ' ',
  preserve_newlines: true,
  jslint_happy: false,
  space_before_conditional: true,
  break_chained_methods: false,
  end_with_newline: false
};

function changed_options(options) {
  const result = {};
  for (const name of Object.keys(options || {}).sort()) {
    if (!ignored_options.has(name) && options[name] !== defaults[name]) {
      result[name] = options[name];
    }
  }
  return result;
}

const key_of = (options, input) => JSON.stringify([options, input]);

function run_tests() {
  const listed = new Map();
  for (const group of listed_groups) {
    for (const entry of group.cases) {
      listed.set(key_of(entry.options, entry.input), entry);
    }
  }
  const used = new Set();
  const unlisted = new Map();
  const problems = [];
  const counts = { passed: 0, listed: 0, layout: 0, current: 0 };
  let last_options;

  // Options may be inherited, so they cannot be copied.
  const with_layout = options => Object.assign(Object.create(options || {}), { layout_engine: true });

  function layout_js(source, options) {
    last_options = options;
    try {
      const output = js(source, with_layout(options));
      counts.layout++;
      return output;
    } catch (error) {
      if (!/^Not supported by the layout engine/.test(error.message)) {
        problems.push(`Crashed on ${JSON.stringify(source)}\n${error.stack}`);
        return '';
      }
      counts.current++;
      return js(source, options);
    }
  }
  layout_js.defaultOptions = js.defaultOptions;
  const layout_html = (source, options) => html(source, options, layout_js, css);

  function check(output, input, expected) {
    if (output === expected) {
      counts.passed++;
      return true;
    }
    const options = changed_options(last_options);
    const key = key_of(options, input);
    const entry = listed.get(key);
    if (entry && entry.output === output) {
      counts.listed++;
      used.add(key);
    } else {
      unlisted.set(key, { options, input, output });
      problems.push(`${entry ? 'A listed difference changed' : 'New difference'}, with ${JSON.stringify(options)}\n` +
        `---- input\n${input}\n---- expected\n${entry ? entry.output : expected}\n---- output\n${output}`);
    }
    const second = js(output, with_layout(last_options));
    if (second !== output) {
      problems.push(`A second run changes the output, with ${JSON.stringify(options)}\n` +
        `---- first\n${output}\n---- second\n${second}`);
    }
    return false; // the tests then skip further checks of the same input
  }

  [run_javascript_tests, run_html_tests].forEach(run => {
    const results = new SanityTest();
    let format;
    results.test_function = fn => {
      format = fn;
    };
    results.expect = (input, expected) => check(format(input), input, expected);
    run(results, Urlencoded, layout_js, layout_html, css);
  });

  for (const [key, entry] of listed) {
    if (!used.has(key) && !unlisted.has(key)) {
      problems.push(`No longer different, so remove it from the list: ${JSON.stringify(entry)}`);
    }
  }
  return { counts, problems, unlisted: [...unlisted.values()] };
}

if (require.main === module) {
  const { counts, problems, unlisted } = run_tests();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(unlisted, null, 2));
  } else {
    console.log('Testing the layout engine...');
    problems.forEach(problem => console.log(problem + '\n'));
    console.log(`${counts.passed} checks passed, ${counts.listed} differences as listed, ${problems.length} problems.`);
    console.log(`The layout engine ran ${counts.layout} times. ${counts.current} runs with unsupported options used the current engine.`);
    process.exitCode = problems.length || !counts.passed ? 1 : 0;
  }
}
