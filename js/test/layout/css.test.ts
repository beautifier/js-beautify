import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import type { Token } from '../../src/layout/index.ts';

type JsbOptions = Record<string, unknown>;

const require = createRequire(import.meta.url);
const format: (input: string, options: JsbOptions) => string = require('../../src/css/layout_beautifier.js').beautify;
const tokenizer = require('../../src/css/layout_tokenizer.js');
const tokenize = (source: string): Token[] => tokenizer.tokenize(source, []);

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
  const { run_css_tests } = require('../generated/beautify-css-tests.js');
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

const cases = recordCases();
const texts = (source: string) =>
  tokenize(source).flatMap(t => [...t.commentsBefore!.map(c => c.text), t.text]);

test('every CSS token survives', () => {
  for (const { input, options } of cases) {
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

test('parameters keep their operators, and get a space before a default', () => {
  assert.equal(format('a{b(@c:d,@e+f,g:h)}', {}), 'a {\n    b(@c: d, @e+f, g:h)\n}');
});

test('CSS has the options for indents and newlines', () => {
  const source = 'a{\r\n\r\nb:c}';
  assert.equal(format(source, {}), 'a {\r\n\r\n    b: c\r\n}');
  assert.equal(format(source, { eol: '\n', indent_with_tabs: true, indent_level: 1, indent_empty_lines: true }), '\ta {\n\t\t\n\t\tb: c\n\t}');
  assert.equal(format('a{}\rb{}', { newline_between_rules: false, end_with_newline: true }), 'a {}\rb {}\r');
  assert.equal(format(source, { disabled: true }), source);
  assert.equal(format('a{\n\n\n\nb:c}', { max_preserve_newlines: 2, indent_size: 1, indent_char: '-' }), 'a {\n\n-b: c\n}');
  assert.equal(format('a{\n\nb:c}', { preserve_newlines: false }), 'a {\n    b: c\n}');
});

test('comments at the end are apart from a rule before them', () => {
  const beautifier = require('../../src/css/index.js');
  const check = (source: string, expected: string, options: JsbOptions = {}) => {
    assert.equal(beautifier(source, options), expected);
    assert.equal(format(source, options), expected);
    assert.equal(format(expected, options), expected);
  };
  check('a{}/* b */', 'a {}\n\n/* b */');
  check('a{} // b', 'a {}\n\n// b');
  check('a{}\n// b\n/* c */\n\n\n\n/* d */\n\n', 'a {}\n\n// b\n/* c */\n\n\n\n/* d */');
  check('a{}/* b */ // c\n', 'a {}\n\n/* b */\n// c');
  check('@media a{b{}/* c */}', '@media a {\n    b {}\n\n    /* c */\n}');
  check('a{b{}// c\n}d{}', 'a {\n    b {}\n\n    // c\n}\n\nd {}');
  check('a{b:c;/* d */}', 'a {\n    b: c;\n    /* d */\n}');
  check('a{b{}\n}', 'a {\n    b {}\n}');
  check('@import "a";/* b */', '@import "a";\n/* b */');
  check('a{}\n\n\n\n/* b */', 'a {}\n\n/* b */', { preserve_newlines: false });
  check('a{}\n/* b */', 'a {}\n/* b */', { newline_between_rules: false });
});

test('end_with_newline is also for comments', () => {
  const check = (source: string, expected: string) => assert.equal(format(source, { end_with_newline: true }), expected);
  check('a{}/* b */', 'a {}\n\n/* b */\n');
  check('a{}// b\n', 'a {}\n\n// b\n');
  check('/* a */', '/* a */\n');
  check('a{}\r\nb{}', 'a {}\r\n\r\nb {}\r\n');
  check('', '\n');
  check('a\\\n', 'a\\\n'); // it is part of the last token
});

// Only lists of selectors have it, as in js-beautify.
test('selector_separator decides what is after a comma between selectors', () => {
  const source = 'a,\nb:is(c,d){e:f,g}\n@media h,i{j,k{}}';
  const rest = (comma: string) => ` {\n    e: f, g\n}\n\n@media h,\ni {\n    j${comma}k {}\n}`;
  const check = (selector_separator: string, expected: string, options: JsbOptions = {}) =>
    assert.equal(format(source, { selector_separator, ...options }), expected);
  check('space', 'a, b:is(c, d)' + rest(', '));
  check('none', 'a,b:is(c, d)' + rest(','));
  check('newline', 'a,\nb:is(c, d)' + rest(',\n    ').replace('h,\ni', 'h, i'), { selector_separator_newline: false });
});

test('a selector that starts with a combinator is like any other in its list', () => {
  const source = 'a{>b,+ c>d,~e{}}';
  const around = { space_around_combinator: true };
  assert.equal(format(source, {}), 'a {\n    >b,\n    +c>d,\n    ~e {}\n}');
  assert.equal(format(source, around), 'a {\n    > b,\n    + c > d,\n    ~ e {}\n}');
  assert.equal(format(source, { selector_separator_newline: false }), 'a {\n    >b, +c>d, ~e {}\n}');
  assert.equal(format(source, { selector_separator: 'none', ...around }), 'a {\n    > b,+ c > d,~ e {}\n}');
});

// Tailwind takes a space as the end of a class.
test('commas in square brackets keep the spaces of the source', () => {
  const stays = (source: string) => assert.equal(format(source, {}), source);
  stays('.a {\n    @apply [b:c_1s,d_2s] [e:f(g,h(i,j)),k] l\n}');
  stays('$a: [b,c, d];\n$e: [f,\n    g,h];\n$i: (\n    j: [k,l],\n    m:[n, o]\n);');
  assert.equal(format('a{b:[c,d;e:f(g,h)]}', {}), 'a {\n    b: [c,d;\n    e: f(g, h)]\n}'); // until the end of a statement
  assert.equal(format('a[b,c],d{}', {}), 'a[b,c],\nd {}');
});

test('the rows of a grid keep their lines', () => {
  for (const name of ['grid', 'grid-template', 'grid-template-areas']) {
    const source = `a {\n    ${name}:\n        "b c" 40px\n        "d e" 40px / 1fr 1fr;\n}`;
    assert.equal(format(source, {}), source);
  }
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

// `and (` and `a [b]` mean something else without the space, but `a, [b]` does not.
test('no space before a bracket is lost in CSS', () => {
  const isSpaced = (source: string) => tokenize(source)
    .filter((t, i, all) => (t.text === '(' || t.text === '[') && all[i - 1]?.text !== ',').map(t => t.spaceBefore === 'prefer' || !!t.newlinesBefore);
  for (const { input, options } of cases) {
    const after = isSpaced(format(input, options));
    isSpaced(input).forEach((spaced, i) => assert.ok(!spaced || after[i], JSON.stringify(input)));
  }
});

test('formatting CSS twice gives the same result as once', () => {
  const unstable = cases.filter(({ input, options }) => {
    const once = format(input, options);
    return format(once, options) !== once;
  });
  assert.deepEqual(unstable.map(c => c.input), []);
});

// A minimum, so that new CSS cases do not have to match. Raise it when more do.
// The known misses are:
// - `>=` and `<=` in parentheses, which always get spaces
// - Less rulesets as arguments
// - comments and Less guards after a comma, with a selector_separator
// - js-beautify indents everything as far as the first line of the input
// - with newline_between_rules, it adds a blank line after `@media {` if the
//   first selector has a comma or a comment before it
// - it leaves `color:red` without a space inside a Less `({ ... })`, and keeps
//   the space in `two : 2` after a comment
// - it writes `@page:first` as `@page: first`
// - unfinished input, such as `a:not\`; and a newline at the end of empty input
test('matches js-beautify on CSS', () => {
  const same = cases.filter(c => format(c.input, c.options) === c.expected).length;
  assert.ok(same >= 1579, `${same} of ${cases.length} match`); // of 1711
});
