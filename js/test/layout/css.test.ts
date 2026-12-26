import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { layout } from '../../src/layout/index.ts';
import { cssSettingsFor, parseCss, tokenizeCss } from './css-adapter.ts';
import type { JsbOptions } from './css-adapter.ts';

interface Case { input: string; options: JsbOptions; expected: string }

// Left out of the recorded options: the result is the same without them.
const defaults: JsbOptions = {
  indent_size: 4, indent_char: ' ', preserve_newlines: true, jslint_happy: false,
  space_before_conditional: true, break_chained_methods: false, selector_separator: '\n',
  end_with_newline: false, eol: '\n', disabled: false, test_output_raw: false,
};

// Every case in the generated CSS tests ("make generate-tests"), without
// running them: the stand-ins for the beautifiers hand back the options in use.
function recordCases(): Case[] {
  const { run_css_tests } = createRequire(import.meta.url)('../generated/beautify-css-tests.js');
  const found = new Set<string>();
  let run: (input: string) => JsbOptions;
  let group = '';
  const recorder = {
    test_function(fn: typeof run, name: string) { run = fn; group = name; },
    expect(input: unknown, expected: string) {
      if (group.startsWith('eol ') || typeof input !== 'string') return true;
      const options: JsbOptions = JSON.parse(JSON.stringify(run(input)));
      if (options.test_output_raw || options.disabled) return true;
      for (const key in defaults) if (options[key] === defaults[key]) delete options[key];
      found.add(JSON.stringify({ group, input, options, expected }));
      return true;
    },
  };
  const returnOptions = (_: string, options: JsbOptions) => options;
  run_css_tests(recorder, { run_tests() {} }, returnOptions, returnOptions, returnOptions);
  return [...found].map(text => JSON.parse(text));
}

const supported = recordCases().filter(c => cssSettingsFor(c.options));
const format = (input: string, options: JsbOptions) =>
  layout(parseCss(input), cssSettingsFor(options)!).toString();
const texts = (source: string) =>
  tokenizeCss(source).flatMap(t => [...t.commentsBefore!.map(c => c.text), t.text]);

test('every CSS token survives', () => {
  for (const { input, options } of supported) {
    assert.deepEqual(texts(format(input, options)), texts(input), JSON.stringify(input));
  }
});

test('CSS operators of two characters stay whole', () => {
  assert.equal(format('@media (a) and width >= 600px{}', {}), '@media (a) and width >= 600px {}');
  assert.equal(format('a[b~="c"]~d{}', {}), 'a[b~="c"]~d {}');
  assert.equal(format('@if $a == 1{}', {}), '@if $a == 1 {}');
});

test('CSS is split as in js-beautify', () => {
  // A nested interpolation, or a "}" in a string inside one, does not end it.
  assert.equal(format('a{b:#{"}"};c:d}', {}), 'a {\n    b: #{"}"};\n    c: d\n}');
  assert.equal(format('a{b:#{f(#{$c})};c:d}', {}), 'a {\n    b: #{f(#{$c})};\n    c: d\n}');
  // An unfinished string or url ends with its line.
  assert.equal(format('a{b:"c\nd}', {}), 'a {\n    b: "c\n        d\n}');
  assert.equal(format('a{b:url(  c;d  )}', {}), 'a {\n    b: url(c;d)\n}');
  assert.equal(format('a{b:url(c//d\ne}', {}), 'a {\n    b: url(c//d\n        e\n}');
  // No spaces around the operators of an attribute.
  assert.equal(format('a[b |= "c"][d $="e"]{}', {}), 'a[b|="c"][d$="e"] {}');
});

test('CSS values line up with align_columns', () => {
  const lines = (...rows: string[]) => ['a {', ...rows.map(row => '    ' + row), '}'].join('\n');
  const source = 'a{color:red;--b:1px 2px;margin:0;b{c:d;width:1px}top:0;left:0}';
  const nested = ['', 'b {', '    c:     d;', '    width: 1px', '}', ''];
  const expected = lines('color:  red;', '--b:    1px 2px;', 'margin: 0;', ...nested, 'top:  0;', 'left: 0');
  assert.equal(format(source, { align_columns: 'values' }).replace(/ +$/gm, ''), expected.replace(/ +$/gm, ''));
  assert.equal(format(format(source, { align_columns: 'values' }), { align_columns: 'values' }), format(source, { align_columns: 'values' }));
  assert.equal(format('a{b:c;de:f}', {}), lines('b: c;', 'de: f'));
  assert.equal(format('$a:1;$bcd:2;', { align_columns: 'values' }), '$a:   1;\n$bcd: 2;');
});

test('broken CSS does not stop the trial', () => {
  assert.doesNotThrow(() => format('(~$x):[$x~=@{', {}));
  assert.doesNotThrow(() => format('(@media grid:["t"/{){url(@y', {}));
  assert.equal(format('a).b({c', {}), 'a).b({\n    c');
  for (const input of [';', ':', ',', '}', ')', ']', '=', '!', 'url(>=']) assert.equal(format(input, {}), input);
});

// `and (` and `a [b]` mean something else without the space.
test('no space before a bracket is lost in CSS', () => {
  const isSpaced = (source: string) => tokenizeCss(source)
    .filter(t => t.text === '(' || t.text === '[').map(t => t.spaceBefore === 'prefer' || !!t.newlinesBefore);
  for (const { input, options } of supported) {
    const after = isSpaced(format(input, options));
    isSpaced(input).forEach((spaced, i) => assert.ok(!spaced || after[i], JSON.stringify(input)));
  }
});

test('formatting CSS twice gives the same result as once', () => {
  const unstable = supported.filter(({ input, options }) => {
    const once = format(input, options);
    return format(once, options) !== once;
  });
  assert.deepEqual(unstable.map(c => c.input), []);
});

// A minimum, so that new CSS cases do not have to match. Raise it when more do.
// The known misses are:
// - `>=` and `<=` in parentheses, which always get spaces
// - lines kept in `grid`, Less rulesets as arguments, and commas in `[ ]`
// - selectors with a selector_separator other than a newline
// - js-beautify indents everything as far as the first line of the input
// - with newline_between_rules, it adds a blank line after `@media {` if the
//   first selector has a comma or a comment before it
// - it leaves `color:red` without a space inside a Less `({ ... })`, and keeps
//   the space in `two : 2` after a comment
// - it writes `@page:first` as `@page: first`
// - unfinished input, such as `a:not\`; and a newline at the end of empty input
test('matches js-beautify on CSS', () => {
  const same = supported.filter(c => format(c.input, c.options) === c.expected).length;
  assert.ok(same >= 1490, `${same} of ${supported.length} match`); // of 1653
});
