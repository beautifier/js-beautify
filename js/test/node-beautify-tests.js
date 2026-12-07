/*jshint node:true */

'use strict';

var fs = require('fs'),
  path = require('path'),
  spawnSync = require('child_process').spawnSync,
  SanityTest = require('./sanitytest'),
  Urlencoded = require('../lib/unpackers/urlencode_unpacker'),
  run_javascript_tests = require('./generated/beautify-javascript-tests').run_javascript_tests,
  run_css_tests = require('./generated/beautify-css-tests').run_css_tests,
  run_html_tests = require('./generated/beautify-html-tests').run_html_tests;

function test_legacy_names() {
  var beautify = require('../index');
  var results = new SanityTest();


  console.log('Ensure all expected functions are defined');
  results.expect(typeof beautify.js, 'function');
  results.expect(typeof beautify.css, 'function');
  results.expect(typeof beautify.html, 'function');

  console.log('Ensure defaultOptions are defined');
  results.expect(typeof beautify.js.defaultOptions, 'function');
  results.expect(typeof beautify.css.defaultOptions, 'function');
  results.expect(typeof beautify.html.defaultOptions, 'function');

  console.log('Ensure that legacy import names equal the new ones');
  results.expect(beautify.js, beautify.js_beautify);
  results.expect(beautify.css, beautify.css_beautify);
  results.expect(beautify.html, beautify.html_beautify);
  results.expect(beautify.js.defaultOptions, beautify.js_beautify.defaultOptions);
  results.expect(beautify.css.defaultOptions, beautify.css_beautify.defaultOptions);
  results.expect(beautify.html.defaultOptions, beautify.html_beautify.defaultOptions);

  console.log(results.results_raw());
  return results.get_exitcode();
}

function test_cli_check_option() {
  console.log('Testing CLI --check option...');
  var results = new SanityTest();
  var cliPath = path.resolve(__dirname, '../bin/js-beautify.js');
  var cleanFile = path.resolve(__dirname, 'tmp-check-clean.js');
  var dirtyFile = path.resolve(__dirname, 'tmp-check-dirty.js');
  var unformatted = 'var a=1;';

  try {
    // 1. Clean file should exit with 0
    fs.writeFileSync(cleanFile, 'var a = 1;\n', 'utf8');
    var cleanRun = spawnSync(process.execPath, [cliPath, '--check', cleanFile], { encoding: 'utf8' });
    results.expect(cleanRun.status, 0);

    // 2. Unformatted file should exit with 1, log filepath, and NOT overwrite file (even with --replace)
    fs.writeFileSync(dirtyFile, unformatted, 'utf8');
    var dirtyRun = spawnSync(process.execPath, [cliPath, '--check', '--replace', dirtyFile], { encoding: 'utf8' });
    var afterContent = fs.readFileSync(dirtyFile, 'utf8');

    results.expect(dirtyRun.status, 1);
    results.expect(dirtyRun.stderr.indexOf(dirtyFile) !== -1, true);
    results.expect(afterContent, unformatted);
  } finally {
    if (fs.existsSync(cleanFile)) {
      fs.unlinkSync(cleanFile);
    }
    if (fs.existsSync(dirtyFile)) {
      fs.unlinkSync(dirtyFile);
    }
  }

  console.log(results.results_raw());
  return results.get_exitcode();
}

function node_beautifier_index_tests(name, test_runner) {
  console.log('Testing ' + name + ' with node.js CommonJS (index)...');
  var beautify = require('../index');

  var results = new SanityTest();
  test_runner(
    results,
    Urlencoded,
    beautify.js,
    beautify.html,
    beautify.css);

  console.log(results.results_raw());
  return results.get_exitcode();
}

function node_beautifier_bundle_tests(name, test_runner) {
  console.log('Testing ' + name + ' with node.js CommonJS (bundle)...');
  var beautify = require('../lib/beautifier');

  var results = new SanityTest();
  test_runner(
    results,
    Urlencoded,
    beautify.js,
    beautify.html,
    beautify.css);

  console.log(results.results_raw());
  return results.get_exitcode();
}

if (require.main === module) {
  var exit = 0;
  exit = exit || test_legacy_names();
  exit = exit || test_cli_check_option();
  exit = exit || node_beautifier_index_tests('js-beautifier', run_javascript_tests);
  exit = exit || node_beautifier_index_tests('css-beautifier', run_css_tests);
  exit = exit || node_beautifier_index_tests('html-beautifier', run_html_tests);
  exit = exit || node_beautifier_bundle_tests('js-beautifier', run_javascript_tests);
  exit = exit || node_beautifier_bundle_tests('css-beautifier', run_css_tests);
  exit = exit || node_beautifier_bundle_tests('html-beautifier', run_html_tests);

  process.exit(exit);
}