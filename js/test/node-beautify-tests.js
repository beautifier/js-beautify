/*jshint node:true */

'use strict';

var SanityTest = require('./sanitytest'),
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
  results.expect(typeof beautify.defaultOptions, 'function');
  results.expect(typeof beautify.js.defaultOptions, 'function');
  results.expect(typeof beautify.css.defaultOptions, 'function');
  results.expect(typeof beautify.html.defaultOptions, 'function');

  var defaults = beautify.defaultOptions();
  results.expect(defaults.indent_size, 4);
  results.expect(defaults.raw_options, undefined);
  results.expect(typeof defaults.js, 'object');
  results.expect(typeof defaults.css, 'object');
  results.expect(typeof defaults.html, 'object');
  results.expect(defaults.js.raw_options, undefined);
  results.expect(defaults.js.indent_size, undefined);
  results.expect(defaults.css.raw_options, undefined);
  results.expect(defaults.css.indent_size, undefined);
  results.expect(defaults.html.raw_options, undefined);
  results.expect(defaults.html.indent_size, undefined);
  results.expect(defaults.js.brace_style, 'collapse');
  results.expect(defaults.css.selector_separator_newline, true);
  results.expect(defaults.css.selector_separator, 'default');

  console.log('Ensure invalid selector_separator values are errors');
  ['invalid', ' ', 'none space'].forEach(function(value) {
    var message = '';
    try {
      beautify.css('a,b {}', { selector_separator: value });
    } catch (e) {
      message = e.message;
    }
    results.expect(message.indexOf("The option 'selector_separator'") !== -1, true);
  });
  results.expect(defaults.html.indent_scripts, 'normal');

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
  exit = exit || node_beautifier_index_tests('js-beautifier', run_javascript_tests);
  exit = exit || node_beautifier_index_tests('css-beautifier', run_css_tests);
  exit = exit || node_beautifier_index_tests('html-beautifier', run_html_tests);
  exit = exit || node_beautifier_bundle_tests('js-beautifier', run_javascript_tests);
  exit = exit || node_beautifier_bundle_tests('css-beautifier', run_css_tests);
  exit = exit || node_beautifier_bundle_tests('html-beautifier', run_html_tests);

  process.exit(exit);
}
