/*jshint mocha:true, node:true, esversion: 6 */
'use strict';

const assert = require('assert');
const { js } = require('../../src/index');
const { parse_source } = require('../../src/javascript/layout_beautifier');
const { Options } = require('../../src/javascript/options');

// Cases that the generated tests do not cover. Those run with this engine too:
// see node-layout-engine-tests.js.
describe('layout engine', function() {
  const check = (source, expected, options) => {
    assert.strictEqual(js(source, Object.assign({ layout_engine: true }, options)), expected);
  };

  it('adds a blank line after #!, whatever comes next', () => {
    check('#!/bin/node\na;', '#!/bin/node\n\na;');
    check('#!/bin/node\n/* c */\na;', '#!/bin/node\n\n/* c */\na;');
    check('#!/bin/node\n// c\na;', '#!/bin/node\n\n// c\na;');
  });

  it('indents an expanded brace after a declaration comma', () => {
    check('let i = a, {b} = t;', 'let i = a,\n    {\n        b\n    } = t;', { brace_style: 'expand' });
  });

  describe('comments before the next case', () => {
    // Formatting the result again must not change it.
    const check_case = (body, expected) => {
      const result = `switch (a) {\n    case 1:\n${expected}\n    case 2:\n        c();\n}`;
      check(`switch (a) {\ncase 1:\n${body}\ncase 2:\nc();\n}`, result);
      check(result, result);
    };

    it('line up with it if the code above does not run on into it', () => {
      for (const end of ['break;', 'return b;', 'throw b;', 'continue;', 'break']) {
        check_case(`b();\n${end}\n// c`, `        b();\n        ${end}\n    // c`);
      }
    });

    it('stay with the code above if it does', () => {
      check_case('b();\n// fallthrough', '        b();\n        // fallthrough');
      check_case('b();\n/* fallthrough */', '        b();\n        /* fallthrough */');
      check_case('if (b) return;\n// fallthrough', '        if (b) return;\n        // fallthrough');
      check_case('// c', '        // c');
    });

    it('keep their order, blank lines and place at the end of a line', () => {
      check_case('b(); // c', '        b(); // c');
      check_case('b(); // c\n// d', '        b(); // c\n        // d');
      check_case('b(); /* c */\n// d\n\n// e', '        b(); /* c */\n        // d\n\n        // e');
      check_case('b();\n\n// c\n', '        b();\n\n        // c\n');
    });

    it('keep the shape of further lines', () => {
      check_case('b();\n/*\n * c\n *\n * d\n */', '        b();\n        /*\n         * c\n         *\n         * d\n         */');
      check_case('b();\n/* c\n\n   d */', '        b();\n        /* c\n\n           d */');
    });

    it('work the same for default', () => {
      check('switch (a) {\ncase 1:\nb();\n// c\ndefault:\nd();\n}',
        'switch (a) {\n    case 1:\n        b();\n        // c\n    default:\n        d();\n}');
    });
  });

  describe('template strings', () => {
    // The kinds of the blocks in a tree, and the text of its tokens.
    const outline = node => node.children ? [node.kind, ...node.children.map(outline)] : node.text;

    it('are part of the tree, with the code inside them', () => {
      const inner = ['template.template', ' `', 'c', '`'];
      const substitution = ['template.substitution', '${', 'f', ['template.call', '(', 'b', ',', inner, ')'], '}'];
      assert.deepStrictEqual(outline(parse_source('`a ${f(b, `c`)}`', new Options())),
        ['root', ['statement', ['template', '`', 'a ', substitution, '`']], '']);
    });

    it('print as they were', () => {
      check('x=`${f( a,b,()=>{ return  1 } )}  ${ {a:1} /* c */ }`;y=1', 'x = `${f( a,b,()=>{ return  1 } )}  ${ {a:1} /* c */ }`;\ny = 1');
      check('x=`${[[1],[2]]}${ function(){ if(a) if(b) c; else d } }`', 'x = `${[[1],[2]]}${ function(){ if(a) if(b) c; else d } }`');
      check('x=`${a // b\n  + c}`', 'x = `${a // b\n  + c}`', { brace_style: 'expand' });
      check('f(`aaaa ${b, c} dddd`, e)', 'f(\n    `aaaa ${b, c} dddd`,\n    e)', { wrap_line_length: 10 });
    });
  });

  it('knows that a "/" after an object divides', () => {
    check('x={}/2;y=1/3', 'x = {} / 2;\ny = 1 / 3');
    check('x={a:1}/2;y=1/3', 'x = {\n    a: 1\n} / 2;\ny = 1 / 3');
    check('x=`${{} / 2}`;y=1', 'x = `${{} / 2}`;\ny = 1');
    check('if(a){}/2;y=1/.test(b)', 'if (a) {}\n/2;y=1/.test(b)');
  });

  it('starts a statement at "!" or "~" on a new line', () => {
    check('a\n!b', 'a\n!b');
    check('a\n~b', 'a\n~b');
    check('a\n/* c */!b', 'a\n/* c */ !b');
    check('return\n/* c */ b', 'return\n/* c */ b');
    check('a = b\n!function() {}()', 'a = b\n! function() {}()', { preserve_newlines: false });
    check('a &&\n!b', 'a &&\n    !b');
  });

  it('puts a comment that is alone in braces on its own line', () => {
    check('if (x) {/* c */}', 'if (x) {\n    /* c */\n}');
    check('if (x) {\n\n// c\n\n}', 'if (x) {\n\n    // c\n\n}');
    check('x = {/* c */};', 'x = {\n    /* c */\n};', { preserve_newlines: false });
    check('if (x) { // c\n}', 'if (x) { // c\n}');
    check('if (x) { // c\n/* d */}', 'if (x) { // c\n    /* d */\n}');
    check('if (x) {/* c */}', 'if (x) { /* c */ }', { brace_style: 'collapse,preserve-inline' });
  });

  it('starts a property on a new line if the comma is missing', () => {
    check('x = {\na: 1\nb: 2 }', 'x = {\n    a: 1\n    b: 2\n}');
    check('x = {a: 1\nin b}', 'x = {\n    a: 1 in b\n}', { preserve_newlines: false });
    check('x = {get\nb() {}}', 'x = {\n    get b() {}\n}', { preserve_newlines: false });
  });

  it('keeps QML declarations on one line', () => {
    check('property var x', 'property var x');
    check('property\nvar x', 'property\nvar x');
    check('a.property var x', 'a.property\nvar x');
  });

  it('does not take a line separator in a string for the line ending', () => {
    check('a = "\u2028";\nb', 'a = "\u2028";\nb', { eol: 'auto' });
    check('a;\r\nb', 'a;\r\nb', { eol: 'auto' });
  });

  it('keeps blank lines before an expanded brace', () => {
    check('a;\n\n{ b; }', 'a;\n\n{\n    b;\n}', { brace_style: 'expand' });
  });

  it('keeps an object beside the word before it if a newline would end the statement', () => {
    for (const word of ['return', 'throw', 'yield']) {
      check(`${word} {a};`, `${word} {\n    a\n};`, { brace_style: 'expand' });
    }
  });

  it('does not move a function to its own line because of an expanded brace', () => {
    check('test("a", function() { b(); });', 'test("a", function()\n{\n    b();\n});', { brace_style: 'expand' });
  });
});
