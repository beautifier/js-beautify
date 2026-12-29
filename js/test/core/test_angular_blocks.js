/*jshint mocha:true, node:true, esversion: 11 */
'use strict';

const assert = require('assert');
const { InputScanner } = require('../../src/core/inputscanner');
const { read_angular } = require('../../src/core/angular_blocks');

// What Angular's blocks do. The odd ones are from public templates.
describe('angular blocks', () => {
  const read = (text, is_open) => read_angular(new InputScanner(text), is_open);
  const check = (text, ...steps) => assert.deepStrictEqual(read(`${text} after`, true), { text, steps });
  const check_text = (...list) => list.forEach(text => assert.strictEqual(read(text, true), null, text));

  it('open a section', () => {
    check('@if (a) {', 'open');
    check('@if(a){', 'open');
    check('@if (a; as b) {', 'open');
    check('@for (a of b; track a.id) {', 'open');
    check('@switch (a) {', 'open');
    check('@case (1) {', 'open');
    check('@default {', 'open');
    check('@defer {', 'open');
    check('@defer (on viewport;\n  prefetch on idle) {', 'open');
  });

  it('can have brackets and strings in their conditions', () => {
    check('@if (a(b(c({ d: 1 })))) {', 'open');
    check('@if (a === ")") {', 'open');
    check('@if (a === \'\\\')\') {', 'open');
    check('@if (a === `)`) {', 'open');
    check_text('@if (a', '@if (a {', '@if (a) b {', '@if (")" {');
  });

  it('continue one', () => {
    check('@else {', 'else');
    check('@else if (a) {', 'middle');
    check('@empty {', 'else');
    check('@placeholder (minimum 1s) {', 'else');
    check('@loading {', 'else');
    check('@error {', 'else');
  });

  it('close one, only if one is open', () => {
    assert.deepStrictEqual(read('} a', true), { text: '}', steps: ['close'] });
    assert.strictEqual(read('} a', false), null);
    assert.strictEqual(read('} @else {', false), null);
  });

  it('close one and continue it on the same line, as one tag', () => {
    check('} @else {', 'else');
    check('}@else{', 'else');
    check('}  @else if (a) {', 'middle');
    check('} @empty {', 'else');
  });

  it('continue one that goes on after a line or a comment', () => {
    const steps = text => read(text, true);
    ['}\n@else {', '}\n<!-- a --> <!-- b -->\n@else if (a) {', '}<!-- a -->@empty {'].forEach(text => {
      assert.deepStrictEqual(steps(text), { text: '}', steps: ['middle'] });
    });
    ['}\n@if (a) {', '} a @else {', '}\n@else a', '}<!-- @else {'].forEach(text => {
      assert.deepStrictEqual(steps(text), { text: '}', steps: ['close'] });
    });
  });

  it('are not other text with an @', () => {
    check_text('@', '@a', '@if', '@if a', '@media (a) {', '@iffy (a) {', '@if-a {', '@ if (a) {', '@if (a) {{ b }}', '@example.com {');
    assert.strictEqual(read('@if (a) {{{ b }}}', true).text, '@if (a) {');
  });

  it('can be cases without a block', () => {
    assert.deepStrictEqual(read('@case (1)\n@case (2) {', true), { text: '@case (1)', steps: [] });
    assert.deepStrictEqual(read('@default @case (2) {', true), { text: '@default', steps: [] });
    check('@default never;');
  });

  it('can be @let, values and messages, as one token', () => {
    check('@let a = b;');
    check('@let a = { b: ";" };');
    check_text('@let a b;', '@let a = b');
    check('{{ a }}');
    check('{{ a | b: { c: { d: "}}" } } }}');
    check('{{ it\'s }}');
    check('{a, plural, =0 {none} =1 {one {{ b }}} other {{{ c }} more}}');
    check('{ a, select, b {<b>c</b>} other {d {e, plural, other {f}}} }');
    check_text('{ a }', '{', '{a, b}');
  });

  it('go on to the end if a value or a message has none', () => {
    assert.strictEqual(read('{{ a', false).text, '{{ a');
    assert.strictEqual(read('{a, plural, =0 {b}', false).text, '{a, plural, =0 {b}');
  });

  it('take linear time', function() {
    this.timeout(5000);
    ['@if (', '@if ("', '@if ', '@let a = ', '@let a = "', '{{ ', '{{ "', '{a, plural, ', '{a, plural, {{ ', '} ', '}<!-- -->', '@case (1) ', '@'].forEach(part => {
      const input = new InputScanner(part.repeat(1e5));
      while (input.hasNext()) {
        input.readUntil(/[{}@]/g);
        if (!read_angular(input, true)) {
          input.next();
        }
      }
    });
    read('}' + '<!-- -->'.repeat(1e5), true);
    read('}' + '<!--'.repeat(1e5), true);
  });
});
