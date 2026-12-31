/*jshint mocha:true, node:true, esversion: 9 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { html, js } = require('../../src/index');
const { parse_source } = require('../../src/javascript/layout_beautifier');
const { Options } = require('../../src/javascript/options');
const { Tokenizer } = require('../../src/javascript/tokenizer');
const { make_token } = require('../../src/layout/nodes');

// Cases that the generated tests do not cover. Those run with this engine too:
// see node-layout-engine-tests.js.
describe('layout engine', function() {
  const check = (source, expected, options) => {
    assert.strictEqual(js(source, Object.assign({ layout_engine: true }, options)), expected);
  };
  // Formatting the result again must not change it.
  const check_twice = (source, expected, options) => {
    check(source, expected, options);
    check(expected, expected, options);
  };

  describe('option', () => {
    // The current engine moves the comment to its own line.
    const source = 'a; /* b\nc */';
    const moved = 'a;\n/* b\nc */';

    it('can have a dash, or be one of the options for JavaScript only', () => {
      for (const options of [{ layout_engine: true }, { 'layout-engine': true }, { js: { layout_engine: true } }, { 'layout-engine': false, js: { layout_engine: true } }]) {
        assert.strictEqual(js(source, options), source);
      }
      for (const options of [undefined, {}, { layout_engine: false }, { layout_engine: true, js: { layout_engine: false } }, { css: { layout_engine: true } }]) {
        assert.strictEqual(js(source, options), moved);
      }
    });

    it('applies to the scripts of a page', () => {
      const page = code => `<script>\n${code.replace(/^(?!c)/gm, '    ')}\n</script>`;
      for (const options of [{ layout_engine: true }, { 'layout-engine': true }, { js: { layout_engine: true } }, { html: { js: { layout_engine: true } } }]) {
        assert.strictEqual(html(page(source), options), page(source));
      }
      assert.strictEqual(html(page(source), { css: { layout_engine: true } }), page(moved));
    });

    it('is not one of the defaults', () => {
      assert.ok(!Object.keys(js.defaultOptions()).includes('layout_engine'));
    });

    it('can be in the config file of the command line', () => {
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-engine-'));
      try {
        const file = path.join(folder, 'a.js');
        const run = () => execFileSync(process.execPath, [path.join(__dirname, '../../bin/js-beautify.js'), file], { cwd: folder, encoding: 'utf8' }).trimEnd();
        fs.writeFileSync(file, source);
        assert.strictEqual(run(), moved);
        for (const options of [{ layout_engine: true }, { 'layout-engine': true }, { js: { layout_engine: true } }]) {
          fs.writeFileSync(path.join(folder, '.jsbeautifyrc'), JSON.stringify(options));
          assert.strictEqual(run(), source);
        }
      } finally {
        fs.rmSync(folder, { recursive: true });
      }
    });
  });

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

    it('stay beside the code above if they are all on one line', () => {
      const lines = (...cases) => ['switch (a) {', ...cases, '}'].join('\n');
      for (const options of [{}, { preserve_newlines: false }]) {
        for (const label of ['case 2', 'default']) {
          const next = [`    ${label}:`, '        c();'];
          check_twice(`switch (a) { case 1: /* b */ ${label}: c(); }`, lines('    case 1: /* b */', ...next), options);
          check_twice(`switch (a) { case 1: b(); /* c */ /* d */ ${label}: c(); }`, lines('    case 1:', '        b(); /* c */ /* d */', ...next), options);
          check_twice(`switch (a) { case 1: { b(); } /* c */ ${label}: c(); }`, lines('    case 1: {', '        b();', '    } /* c */', ...next), options);
          check_twice(`switch (a) { case 1: break; /* c */ ${label}: c(); }`, lines('    case 1:', '        break;', '    /* c */ ' + next[0].trim(), next[1]), options);
        }
      }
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

  it('keeps a TypeScript "!" with the operand before it', () => {
    for (const code of ['a = b! / 2;', 'a = b()!.c;', 'b![0]!(c!);', 'a = b! + c! || d!;', 'a = b! as T;', 'let x!: T;', 'b! = 1;', 'x = b!!;', 'a = b!;\nc();']) {
      check_twice(code, code);
    }
    check_twice('a = b!\nc()', 'a = b!\nc()');
    check_twice('a = b ! / 2;', 'a = b! / 2;');
  });

  it('starts an operand at "!" after a word or bracket that is not one', () => {
    for (const code of ['x = void!/["]/.test(y);', 'x = void !a;', 'x = void !-a;', 'for await (const x of y) !/["]/.test(x) && z();', 'if (a) !b;', 'x = a && !b;']) {
      check_twice(code, code);
    }
    check_twice('x = (void\n!a);', 'x = (void !a);');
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

  it('keeps the lines of a comment in braces that would stay on one line', () => {
    const inline = { brace_style: 'collapse,preserve-inline' };
    check('if (x) { /* a\n * b\n */ }', 'if (x) {\n    /* a\n     * b\n     */\n}', inline);
    check('if (x) { /* a\n * b\n */ y; }', 'if (x) {\n    /* a\n     * b\n     */ y;\n}', inline);
    check('if (x) { /* a */ y; }', 'if (x) { /* a */ y; }', inline);
  });

  describe('further lines of a comment', () => {
    it('stay as they are if the comment does not start its line', () => {
      for (const options of [{}, { keep_array_indentation: true }]) {
        for (const code of ['x = [\n    a, /* b\n c */ d\n]', 'if (a) {\n    b; /* c\n        d */\n}', 'f(a, /* b\n        c */ d)', '/* a */ /* b\n      c */ d']) {
          check_twice(code, code, options);
        }
      }
      check_twice('if (a) { b; /* c\n d */ e }', 'if (a) {\n    b;\n    /* c\n d */ e\n}');
    });

    it('line up again if it does, or if they start with a "*"', () => {
      check_twice('if (a) {\n  /* b\n     c */\n}', 'if (a) {\n    /* b\n       c */\n}');
      check_twice('  /* a\n     b */ c', '\t/* a\n\t   b */ c', { indent_with_tabs: true, indent_level: 1 });
      check_twice('if (a) {\n  b; /* c\n* d\n*/\n}', 'if (a) {\n    b; /* c\n     * d\n     */\n}');
    });

    it('stay as they are in an array that keeps its indentation', () => {
      const keep = { keep_array_indentation: true };
      check_twice('x = [\n  1,\n    /* a\n  * b\n   */\n  2]', 'x = [\n  1,\n    /* a\n  * b\n   */\n  2]', keep);
      check_twice('x = [a\n/* b\n*/]', 'x = [a /* b\n*/\n]', keep);
    });
  });

  it('keeps characters that JavaScript does not know, beside the code that they were beside', () => {
    for (const odd of ['\f', '\v', '\0', '\u200b', '\\']) {
      check_twice(`a;${odd}\nb`, `a;${odd}\nb`);
      check_twice(`a;\n${odd}\nb;${odd}${odd}`, `a;\n${odd}\nb;${odd}${odd}`);
      check_twice(`if (a) {${odd}\n  b${odd};\n}`, `if (a) {${odd}\n    b${odd};\n}`);
      check_twice(`a${odd} = [${odd}\n1, 2]`, `a${odd} = [${odd}\n    1, 2\n]`);
      check_twice(`a; // b${odd} \nc`, `a; // b${odd}\nc`);
      check_twice(`/*\n * b${odd} \n */`, `/*\n * b${odd}\n */`);
      check_twice(`f(a, ${odd}  b)`, `f(a, ${odd} b)`);
      check_twice('`${a' + odd + ' }`', '`${a' + odd + ' }`');
    }
  });

  it('has no space after the "*" of a generator with a computed name', () => {
    check('class A { *[b]() {} }', 'class A {\n    *[b]() {}\n}');
    check('x = { *[b]() {} }', 'x = {\n    *[b]() {}\n}');
    check('yield* [a]', 'yield*[a]');
    check('a * [b]', 'a * [b]');
  });

  it('ends a statement before a bracket only where it cannot continue', () => {
    check('let a\n[b] = c', 'let a\n[b] = c');
    check('let a = b\n[c]', 'let a = b[c]');
    check('a = b\n[c]', 'a = b[c]');
    check('a = b()\n{ c }', 'a = b()\n{\n    c\n}');
    check('a = function()\n{ c }', 'a = function() {\n    c\n}');
  });

  it('goes on with a word such as "yield" on the line before, if the code cannot start a statement', () => {
    check_twice('x = a ? yield\n: b', 'x = a ? yield :\n    b');
    check_twice('x = a\n? yield // c\n: d', 'x = a ?\n    yield // c\n    : d');
    check_twice('let a = yield\n, b = 2', 'let a = yield,\n    b = 2');
    check_twice('async\n.series([]);\nasync\n= 1', 'async\n    .series([]);\nasync = 1');
  });

  it('ends a statement after a word such as "yield" at the end of a line', () => {
    for (const next of ['[a]', '(a)', '-a', '!a', '/a/', '`a`']) {
      check_twice(`yield\n${next}`, `yield\n${next}`);
    }
    check_twice('class A {\n    async\n    * b() {}\n}', 'class A {\n    async\n    * b() {}\n}');
  });

  // With a newline there, `async` would be a field, and the method a plain generator.
  it('keeps "async" and the "*" of a method on one line', () => {
    const methods = ['async *bbbbbbbbbbbbbbbbbb', 'static async *b', 'async *#b', 'async *[b]', 'async *"b"', 'async *\nb', 'async /* c */ *b'];
    for (const operator_position of ['before-newline', 'after-newline', 'preserve-newline']) {
      for (const wrap_line_length of [0, 1, 20]) {
        const options = { operator_position, wrap_line_length };
        for (const method of methods) {
          for (const start of ['class A {', 'export default {']) {
            const output = js(`${start} ${method}() {} }`, { layout_engine: true, ...options });
            assert.match(output, /async (\/\* c \*\/ )?\*/);
            check(output, output, options);
          }
        }
      }
    }
    const after = { operator_position: 'after-newline', wrap_line_length: 20 };
    check_twice('class A {\n    async *bbbbbbbbbbbbbbbb() {}\n}', 'class A {\n    async * bbbbbbbbbbbbbbbb() {}\n}', after);
    check_twice('xxxxxxxx = async * bbbbbbbbbb', 'xxxxxxxx =\n    async * bbbbbbbbbb', after);
  });

  it('keeps a newline between "async" and "*"', () => {
    check_twice('class A {\nasync\n*b() {}\n}', 'class A {\n    async\n    * b() {}\n}', { operator_position: 'after-newline' });
  });

  // The tokenizer makes each tag a name, or a part of a name or string, for either engine.
  describe('templating tags', () => {
    const templating = ['django', 'erb', 'handlebars', 'php'];
    const check_both = (source, expected) => {
      assert.strictEqual(js(source, { templating }), expected);
      check_twice(source, expected, { templating });
    };

    it('stay on their lines, and do not indent the code between them', () => {
      check_both('{{#if a}}\nb( );\n{{else}}\nc( );\n{{/if}}', '{{#if a}}\nb();\n{{else}}\nc();\n{{/if}}');
      check_both('x = {\n{% if a %}\nb: 1,\n{% endif %}\nc: 2\n}', 'x = {\n    {% if a %}\n    b: 1,\n    {% endif %}\n    c: 2\n}');
      check_both('f(<?php echo  "}" ?>,b)', 'f(<?php echo  "}" ?>, b)');
    });

    it('can be a part of a name or a string', () => {
      check_both('a_{{ b }}_c=1;x="{{ "d" }}"+<%= e  %>', 'a_{{ b }}_c = 1;\nx = "{{ "d" }}" + <%= e  %>');
    });

    it('are code if their language is not in the options', () => {
      check_twice('{{ a }}', '{\n    {\n        a\n    }\n}');
    });
  });

  it('tells apart the uses of ":" and "{"', () => {
    check('switch (a) { case b ? c : d: e }', 'switch (a) {\n    case b ? c : d:\n        e\n}');
    check('{ a: for (;;) b }', '{\n    a: for (;;) b\n}');
    check('a: { b }', 'a:\n{\n    b\n}', { brace_style: 'expand' });
    check('x = { a: { b: 1 } }', 'x = {\n    a:\n    {\n        b: 1\n    }\n}', { brace_style: 'expand' });
    check('x = { a: { b: 1 } }', 'x = { a: { b: 1 } }', { brace_style: 'expand,preserve-inline' });
  });

  it('has no space between a comment after the name of a property and the ":"', () => {
    check_twice('x = { a /* b */: 1 }', 'x = {\n    a /* b */: 1\n}');
  });

  it('reads words such as "get", "in" and "do" by where they are', () => {
    check('x = { get a() {}, get: 1, get() {}, in() {} }', 'x = {\n    get a() {},\n    get: 1,\n    get() {},\n    in() {}\n}');
    check('get(a)', 'get(a)');
    check('do(); x', 'do();\nx');
  });

  it('gives a function a new line, a blank line or an indent by where it is', () => {
    check('a;function f() {}', 'a;\n\nfunction f() {}');
    check('a, function() {}', 'a,\n    function() {}');
    check('a, b, function() {}', 'a, b\n    , function() {}', { comma_first: true });
    check('!function() {\na}()', '! function() {\n    a\n}()');
    check('!function() { a }\n.call(this);', '! function() {\n    a\n}\n.call(this);');
  });

  it('keeps blank lines in empty braces if they may be kept', () => {
    check('x = {\n\n}', 'x = {\n\n}');
    check('x = {\n\n}', 'x = {}', { max_preserve_newlines: 1 });
  });

  it('indents an array in an object in an array as in the source', () => {
    check('x = [{ a: [\n  1,\n    2] }]', 'x = [{\n    a: [\n  1,\n    2]\n}]', { keep_array_indentation: true });
  });

  it('indents a comma that starts a row as the row was in the source', () => {
    const options = { keep_array_indentation: true, comma_first: true };
    check('a = [\n    1,\n  2,\n3,\n        4\n];', 'a = [\n    1\n  , 2\n, 3\n        , 4\n];', options);
    check('a = [\n    1\n  ,\n      2\n];', 'a = [\n    1\n  , 2\n];', options);
  });

  it('keeps a comment before preserved code', () => {
    const preserved = '/* c */\n/* beautify preserve:start */\n  x  =  1;\n/* beautify preserve:end */';
    check(`a;\n${preserved}\nb`, `a;\n${preserved}\nb`);
  });

  describe('beautify directives', () => {
    const both = '/* beautify ignore:start preserve:start */\n  {{(;\n /* beautify ignore:end */\n  b  =  1;';
    const ignored = '/* beautify ignore:start */\n  b,,,{ 1;\n}  ';
    it('preserve code if the same comment starts to ignore it', () => {
      const closed = both + '\n /* beautify preserve:end */';
      check_twice(`a  =  1;\n ${closed}\n  c  =  1;`, `a = 1;\n${closed}\nc = 1;`);
      check_twice(`if (a) {\n${closed}\nc  =  1;\n}`, `if (a) {\n    ${closed}\n    c = 1;\n}`);
      check_twice(`if (a) {\n${both}\n}`, `if (a) {\n    ${both}\n}`);
    });

    it('keep the newline after preserved code in brackets', () => {
      const rows = '/* beautify preserve:start */\n1,  0,\n0,  1,\n/* beautify preserve:end */';
      for (const next of ['4, 5', '-4, 5', '[4], [5]', '{}']) {
        check_twice(`x = [\n${rows}\n${next}\n]`, `x = [\n    ${rows}\n    ${next.replace('], ', '],\n    ')}\n]`);
      }
      check_twice(`f(\n${rows}\n${rows}\n)`, `f(\n    ${rows}\n    ${rows}\n)`);
      check_twice(`f(\n${rows} + 1)`, `f(\n    ${rows} + 1)`);
      check_twice(`f(\n${rows}\n? a : b)`, `f(\n    ${rows} ?\n    a : b)`);
      check(`f(${rows}\n`, `f(${rows}`);
    });

    it('indent the start of ignored code that never ends like the code around it', () => {
      check_twice(`if (a) {\nb;\n${ignored}`, `if (a) {\n    b;\n    ${ignored}`);
      check_twice(`if (a) {\n${ignored}`, `if (a) {\n\t${ignored}`, { indent_with_tabs: true });
      check_twice(`f(function() {\nx = {\n${ignored}`, `f(function() {\n    x = {\n        ${ignored}`);
    });

    it('keep the end of ignored code that never ends', () => {
      check_twice(ignored, ignored);
      check_twice(ignored + '\n', ignored + '\n', { end_with_newline: true });
      const preserved = '/* beautify preserve:start */\n' + ignored;
      check_twice(preserved + '\n\n', preserved + '\n', { end_with_newline: true });
      check_twice(ignored.replace(/\n/g, '\r\n'), ignored.replace(/\n/g, '\r\n'), { eol: 'auto' });
    });
  });

  it('indents comments in brackets that are never closed', () => {
    check('if (a) {\nb; // c\n// d\n\n/* e */', 'if (a) {\n    b; // c\n    // d\n\n    /* e */');
    check('x = {\na: 1,\n// d', 'x = {\n    a: 1,\n    // d');
    check('x = {\na:\n// d', 'x = {\n    a:\n    // d');
    check('f(a\n// c\n// d', 'f(a\n    // c\n    // d', { preserve_newlines: false });
    check('switch (a) {\ncase 1:\nb;\n// c', 'switch (a) {\n    case 1:\n        b;\n    // c');
  });

  it('does not take the wrong bracket for the end of the input', () => {
    check('f({\n// c\n)', 'f({\n    // c\n)');
    check('x = `${[a\n// c\n', 'x = `${[a\n// c\n');
  });

  // The type checker does not see the parsers.
  describe('spaceBefore', () => {
    const tokens_of = node => node.children ? node.children.flatMap(tokens_of) : [node];
    const tokens = source => tokens_of(parse_source(source, new Options()));
    const words = source => tokens(source).map(token => [token.text, token.spaceBefore]);

    it('is a word on every token', () => {
      assert.strictEqual(make_token('a', 0).spaceBefore, 'prefer');
      assert.strictEqual(make_token('a', 0, true).spaceBefore, 'prefer');
      assert.strictEqual(make_token('a', 0, false).spaceBefore, 'avoid');
      assert.deepStrictEqual(words('a.b = `c${d}`;'), [
        ['a', 'prefer'],
        ['.', 'avoid'],
        ['b', 'prefer'],
        ['=', 'prefer'],
        ['`', 'prefer'],
        ['c', 'avoid'],
        ['${', 'avoid'],
        ['d', 'avoid'],
        ['}', 'avoid'],
        ['`', 'avoid'],
        [';', 'avoid'],
        ['', 'avoid']
      ]);
    });

    it('is required before a dot after a number, except in a template, which keeps its own', () => {
      assert.deepStrictEqual(words('1 .a').slice(0, 2), [
        ['1', 'prefer'],
        ['.', 'require']
      ]);
      check('1 .a', '1 .a');
      check('`${1 .a}`', '`${1 .a}`');
    });

    it('is required or left out on a comment', () => {
      assert.strictEqual(tokens('f(/* c */ a)')[2].commentsBefore[0].spaceBefore, 'require');
      check('f(/* c */ a)', 'f( /* c */ a)');
    });
  });

  describe('braces that stay on one line', () => {
    const inline = width => ({ brace_style: 'collapse,preserve-inline', wrap_line_length: width });
    const expand = { brace_style: 'expand,preserve-inline' };

    it('wrap like any others if what is in them wraps', () => {
      check_twice('define(exports, "Name", { enumerable: true, get: function() { return errors.Name; } });',
        'define(exports, "Name", {\n    enumerable: true,\n    get: function() { return errors.Name; }\n});', inline(60));
      check_twice('x = function() { return some.long(name) + other };',
        'x = function() {\n    return some.long(name) +\n        other\n};', inline(28));
      check_twice('function f() { if (a) for (;;) { b } }', 'function f() {\n    if (a)\n        for (;;) { b }\n}', inline(0));
    });

    it('wrap if they are too long, and nothing else can wrap', () => {
      check_twice('const config = { name: "example", version: "1.0.0" };',
        'const config = {\n    name: "example",\n    version: "1.0.0"\n};', inline(40));
      check_twice('x = function() { return aaaaaaaaaaaaaaaaaaaa };', 'x = function() {\n    return aaaaaaaaaaaaaaaaaaaa\n};', inline(30));
      check_twice('x = [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }];',
        'x = [{ x: 1, y: 2 },\n    { x: 3, y: 4 },\n    { x: 5, y: 6 }\n];', inline(30));
    });

    // Those that wrap are laid out again, from the same tokens if possible.
    it('do not change how the code is read once they wrap', () => {
      check_twice('x = function() { return { a: 1 } / bbbbbbbbbbbb / c };',
        'x = function() {\n    return { a: 1 } / bbbbbbbbbbbb / c\n};', inline(40));
      check_twice('switch (a) {\n    case 1:\n        b({ c: ddddddddddddddd });\n        // e\n    case 2:\n        f\n}',
        'switch (a) {\n    case 1:\n        b({\n            c: ddddddddddddddd\n        });\n        // e\n    case 2:\n        f\n}', inline(30));
      const kept = '/* beautify preserve:start */\na  =  1;\n/* beautify preserve:end */\n';
      check_twice(kept + 'x = { a: bbbbbbbbbbbbbbb };', kept + 'x = {\n    a: bbbbbbbbbbbbbbb\n};', inline(20));
    });

    it('are read from the source only once', () => {
      const { start } = Tokenizer.prototype;
      let count = 0;
      Tokenizer.prototype.start = function() {
        count++;
        return start.call(this);
      };
      try {
        check('x = { a: bbbbbbbbb };', 'x = {\n    a: bbbbbbbbb\n};', inline(20));
        check('x = function() { return { a: b }/c/d };', 'x = function() {\n    return { a: b } / c / d\n};', inline(30));
      } finally {
        Tokenizer.prototype.start = start;
      }
      assert.strictEqual(count, 2);
    });

    it('are read as any others if they have more text than fits in the width', () => {
      const kind_of = (source, width) => {
        const options = new Options(Object.assign({ templating: ['none'] }, inline(width)));
        return parse_source(source, options).children[0].children[2].kind;
      };
      const source = 'x = { a: bbbbbbbb };';
      assert.strictEqual(kind_of(source, 11), 'object'); // the text is `{a:bbbbbbbb}`
      assert.strictEqual(kind_of(source, 12), 'inlineObject');
      assert.strictEqual(kind_of(source, 0), 'inlineObject');
      assert.strictEqual(kind_of(source, -1), 'inlineObject');
      // Each line counts on its own if there are some in a string. The last ones here have 10
      // characters without the spaces.
      for (const lines of ['x = { a: `bbbb\nbbbbbb`, c };', 'x = { a: "bbbb\\\nbbbbbb", c };',
          'x = { a: `${b}\nbbbbbb`, c };', 'x = { a: `${b\n + bbbb}`, c };', 'x = { a: `${b /*\n*/ + bbbb}`, c };'
        ]) {
        assert.strictEqual(kind_of(lines, 9), 'object');
        assert.strictEqual(kind_of(lines, 10), 'inlineObject');
      }
    });

    // To see whether the outer ones stay on one line, the parser reads ahead.
    it('leave a `/` after an object to be read as an operator', () => {
      check_twice('x = function() { return { a: 1 }/b/c };', 'x = function() { return { a: 1 } / b / c };', inline(0));
      check_twice('x = function() { return { a: 1 }/b/c;\n};', 'x = function() {\n    return { a: 1 } / b / c;\n};', inline(0));
      check_twice('x = function() { y = { a: { b: 1 }/c/d }/e/f; if (g) { h } /i/.j(); };',
        'x = function() { y = { a: { b: 1 } / c / d } / e / f; if (g) { h } /i/.j(); };', inline(0));
      // Braces after it that do not end on the line are not part of the outer ones.
      check_twice('x = function() { y = { a: 1 }/"b/c }", { d: 1,\ne: 2 }; };',
        'x = function() {\n    y = { a: 1 } / "b/c }", {\n        d: 1,\n        e: 2\n    };\n};', inline(0));
      // What is open there is still open, such as a template, brackets or an HTML comment.
      check_twice('x = function() { return [`${[{ a: 1 }/b/c]}d  e`,f] };', 'x = function() { return [`${[{ a: 1 }/b/c]}d  e`, f] };', inline(0));
      check_twice('x = [function() { return [`${[{ a: 1 }/b/c]}d  e`, (f\n)] }];',
        'x = [function() {\n    return [`${[{ a: 1 }/b/c]}d  e`, (f)]\n}];', inline(0));
      check_twice('<!-- a\nx = function() { return { a: 1 }/b/c;\n-->\nd\n};', '<!-- a\nx = function() {\n    return { a: 1 } / b / c;\n    -->\n    d\n};', inline(0));
    });

    it('stay beside what is before them if they do not wrap', () => {
      check_twice('xxxxxxxxxx = { a: bbbb };', 'xxxxxxxxxx = {\n    a: bbbb\n};', inline(16));
      check_twice('x = {\na:\n/* c */\nb };', 'x = {\n    a: /* c */ b\n};', expand);
      check_twice('x = {\na:\n/* c */ { b: 1 } };', 'x = {\n    a: /* c */ { b: 1 }\n};', expand);
      check_twice('x = {\na: /* c */\n{ b: 1 } };', 'x = {\n    a: /* c */\n        {\n            b: 1\n        }\n};',
        Object.assign({ wrap_line_length: 12 }, expand));
      check_twice('do\n/* c */\n{ b } while (a);', 'do /* c */ { b } while (a);', expand);
      check_twice('ffffffffffff(/* a */ { b: 1 });', 'ffffffffffff(\n    /* a */ { b: 1 });', Object.assign({ wrap_line_length: 24 }, expand));
      check_twice('f(/* a */ { b: ccccccccccc });', 'f( /* a */\n    {\n        b: ccccccccccc\n    });', Object.assign({ wrap_line_length: 16 }, expand));
    });

    // All tokens are read first if some of the code is kept as it is.
    it('are not read again beside code that is kept', () => {
      const kept = '/* beautify preserve:start */\na  =  1;\n/* beautify preserve:end */';
      check_twice(`x = function() { return { a: 1 }/b/c };\n${kept}`, `x = function() { return { a: 1 } /b/c };\n${kept}`, inline(0));
    });

    it('can hold a template string that never ends', () => {
      check_twice('x = { a: `b${ c };', 'x = {\n    a: `b${ c };', inline(80));
    });

    it('have the same rules as any others once they wrap', () => {
      const wrapped = brace_style => ({ brace_style, wrap_line_length: 28 });
      check_twice('x = function() { if (a) { b } else { c } };',
        'x = function() {\n    if (a) { b } else { c }\n};', wrapped('collapse,preserve-inline'));
      check_twice('x = function() { if (a) { b } else { c } };',
        'x = function() {\n    if (a) { b }\n    else { c }\n};', wrapped('end-expand,preserve-inline'));
      check_twice('f({ a: { bbbbbbbb: cc } });',
        'f(\n{\n    a:\n    {\n        bbbbbbbb: cc\n    }\n});', { brace_style: 'expand,preserve-inline', wrap_line_length: 20 });
    });

    it('include empty ones, unless they keep a blank line', () => {
      check_twice('function f() {\n}', 'function f() {}', expand);
      check_twice('if (a)\n{\n}\nelse\n{\n}', 'if (a) {}\nelse {}', expand);
      check_twice('if (a) {\n\n}', 'if (a)\n{\n\n}', expand);
      check_twice('if (a) {\n\n}', 'if (a)\n{\n\n}', Object.assign({ max_preserve_newlines: 2 }, expand));
      check_twice('if (a) {\n\n}', 'if (a) {}', Object.assign({ max_preserve_newlines: 1 }, expand));
      check_twice('if (a) {\n\n}', 'if (a) {}', Object.assign({ preserve_newlines: false }, expand));
      check_twice('if (a) {\n// c\n}', 'if (a)\n{\n    // c\n}', expand);
    });

    it('keep else, catch and finally on the line', () => {
      for (const code of ['if (a) { b } else { c }', 'if (a) b; else c', 'try { b } catch (e) { c } finally { d }']) {
        const line = `function f() { ${code} }`;
        check_twice(line, line, expand);
      }
      check_twice('if (a) { b } else { c }', 'if (a) { b }\nelse { c }', expand);
      check_twice('function f() { if (a) { b } else { c } }\nif (a) { b } else { c }',
        'function f() { if (a) { b } else { c } }\nif (a) { b }\nelse { c }', expand);
    });
  });

  it('lines up the names in import and export', () => {
    const narrow = { wrap_line_length: 30 };
    for (const start of ['export', 'import', 'export type', 'import x,']) {
      check_twice(`${start} { aaaaaaaa as bbbbbbbb, default as ccccccc, ddddd } from "x";`,
        `${start} {\n    aaaaaaaa as bbbbbbbb,\n    default as ccccccc, ddddd\n} from "x";`, narrow);
    }
    // Code in braces still indents when it wraps.
    check_twice('export function f() { aaaaaaaaaaaa = bbbbbbbbbb + cccccccc; }',
      'export function f() {\n    aaaaaaaaaaaa =\n        bbbbbbbbbb + cccccccc;\n}', narrow);
  });

  describe('formatting existing code twice', () => {
    const folders = ['../../src/core', '../../src/css', '../../src/html', '../../src/javascript', '../../../test/resources'];
    const files = folders.flatMap(folder => fs.readdirSync(path.join(__dirname, folder))
      .filter(name => name.endsWith('.js')).map(name => path.join(__dirname, folder, name)));

    for (const brace_style of ['collapse', 'expand', 'none']) {
      for (const wrap_line_length of [0, 40, 80]) {
        it(`gives the same as once, with ${brace_style} and ${wrap_line_length || 'no'} width`, function() {
          this.timeout(20000);
          for (const file of files) {
            const options = { layout_engine: true, brace_style: brace_style + ',preserve-inline', wrap_line_length };
            const once = js(fs.readFileSync(file, 'utf8'), options);
            assert.ok(js(once, options) === once, file);
          }
        });
      }
    }
  });

  it('accepts code that is cut off', () => {
    check('if (a)', 'if (a)');
    check('do', 'do');
    check('{b', '{\n    b', { brace_style: 'collapse,preserve-inline' });
    check('x = {`a', 'x = {\n    `a');
  });

  it('accepts statements in a switch before the first case', () => {
    check('switch (a) { b; case 1: c; }', 'switch (a) {\n    b;\n    case 1:\n        c;\n}');
  });

  it('accepts a label with no statement after it', () => {
    check('if (a) l: else b', 'if (a) l:\nelse b');
    check('switch (a) { case 1: l:\n// c\ndefault: }', 'switch (a) {\n    case 1:\n        l:\n        // c\n    default:\n}');
    check('a:, function() {}', 'a:\n    , function() {}', { comma_first: true });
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

  describe('align_columns', () => {
    const values = { align_columns: 'values' };
    const object = (...lines) => ['x = {', ...lines.map(line => '    ' + line), '}'].join('\n');

    it('lines up the values of an object', () => {
      check('x = {a: 1, port: b, "c-d": [1, 2], [e]: f(1)}', object('a:     1,', 'port:  b,', '"c-d": [1, 2],', '[e]:   f(1)'), values);
      check_twice(object('a: -1,', 'bc: d ? e : f, // g', 'h: {},', 'i: "j:k"'), object('a:  -1,', 'bc: d ? e : f, // g', 'h:  {},', 'i:  "j:k"'), values);
    });

    it('is off by default', () => {
      check('x = {a: 1, port: 2}', object('a: 1,', 'port: 2'));
      check('x = {a: 1, port: 2}', object('a: 1,', 'port: 2'), { align_columns: 'none' });
    });

    it('starts again after a function, a method or a shorthand', () => {
      const lines = ['a:   1,', 'bcd: 2,', 'longer: function() {', '    e();', '},', 'f:  3,', 'gh: 4,', 'i,', 'j() {},', 'k:   5,', 'lmn: 6'];
      check_twice(object(...lines), object(...lines), values);
    });

    it('gives an object inside another its own column', () => {
      const lines = ['a: {', '    b:   1,', '    cde: 2', '},', 'f:   3,', 'ghi: 4'];
      check_twice(object(...lines), object(...lines), values);
    });

    it('works with braces that stay on one line', () => {
      const options = { brace_style: 'collapse,preserve-inline', ...values };
      check_twice(object('a: { b: 1, cde: 2 },', 'fgh: { i: 3 }'), object('a:   { b: 1, cde: 2 },', 'fgh: { i: 3 }'), options);
      check('f({ a: 1, bcd: { e: 2 } })', 'f({ a: 1, bcd: { e: 2 } })', options);
    });

    it('works with other styles of braces and commas', () => {
      check_twice(object('a: 1', ', bcd: 2', ', e: 3'), object('a:     1', ', bcd: 2', ', e:   3'), { comma_first: true, ...values });
      check_twice(object('a: 1,', 'bcd: 2,', 'e:', '{', '    f: 3', '}'), object('a:   1,', 'bcd: 2,', 'e:', '{', '    f: 3', '}'), { brace_style: 'expand', ...values });
      check('x = {a: 1, bcd: 2}', 'x = {\n\ta:   1,\n\tbcd: 2\n}', { indent_with_tabs: true, ...values });
    });

    it('leaves out a very long name, and a line that would be too long', () => {
      const name = 'a'.repeat(18);
      check(`x = {b: 1, ${name}: 2, cd: 3}`, object('b:  1,', `${name}: 2,`, 'cd: 3'), values);
      check(`x = {b: 1, ${name.slice(1)}: 2, cd: 3}`, object('b:                 1,', `${name.slice(1)}: 2,`, 'cd:                3'), values);
      check('x = {b: "12345", cde: 1}', object('b: "12345",', 'cde: 1'), { wrap_line_length: 16, ...values });
      check('x = {b: "12345", cde: 1}', object('b:   "12345",', 'cde: 1'), { wrap_line_length: 17, ...values });
    });

    it('does not touch other colons', () => {
      const source = 'switch (a) {\n    case 1:\n        b;\n    case 234:\n        c;\n}\nd: e;\nfgh: i;';
      check_twice(source, source, values);
    });

    it('rejects other values', () => {
      for (const value of ['all', 'none,values', '']) {
        assert.throws(() => js('a', { layout_engine: true, align_columns: value }), /align_columns/);
      }
    });

    it('is in the default options as a user can pass it', () => {
      const defaults = js.defaultOptions();
      assert.strictEqual(defaults.align_columns, 'none');
      assert.ok(!('align_values' in defaults));
    });
  });

  describe('code nested 10,000 levels deep', () => {
    const depth = 10000;
    const nest = (open, inner, close) => open.repeat(depth) + inner + close.repeat(depth);
    const cases = {
      brackets: nest('[', '', ']'),
      calls: nest('f(', '', ')'),
      objects: 'x = ' + nest('{a:', '1', '}'),
      blocks: nest('if (a) {', '', '}'),
      functions: nest('f(function() {', '', '})'),
      'cases of a switch': nest('switch (a) {case b:', '', '}'),
      'bodies without braces': nest('if (a) ', 'b', ''),
      'try and do': nest('try {do {', '', '} while (a)} finally {}'),
      labels: nest('a: for (;;) ', 'b', ''),
      templates: nest('`${', 'a', '}`'),
      'brackets that are never closed': nest('[', '', ''),
    };
    for (const [name, source] of Object.entries(cases)) {
      it('works for ' + name, function() {
        this.timeout(20000);
        // Without an indent: the output would be too long for a string.
        const options = { indent_size: 0 };
        assert.ok(js(source, { layout_engine: true, ...options }) === js(source, options));
      });
    }

    it('works for braces that may stay on one line, to a lower depth', function() {
      this.timeout(20000);
      const nest = (open, inner, close) => open.repeat(6000) + inner + close.repeat(6000); // slow beyond that
      const line = nest('{', 'a', '}');
      const options = { layout_engine: true, indent_size: 0, brace_style: 'collapse,preserve-inline' };
      assert.ok(js(line, options) === nest('{ ', 'a', ' }'));
      assert.ok(js(line, { wrap_line_length: 40, ...options }).split('\n').every(text => text.length <= 40));
    });
  });
});
