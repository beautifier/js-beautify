/*jshint mocha:true, node:true, esversion: 6 */
'use strict';

const assert = require('assert');
const { js } = require('../../src/index');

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

  it('keeps blank lines before an expanded brace', () => {
    check('a;\n\n{ b; }', 'a;\n\n{\n    b;\n}', { brace_style: 'expand' });
  });

  it('does not move a function to its own line because of an expanded brace', () => {
    check('test("a", function() { b(); });', 'test("a", function()\n{\n    b();\n});', { brace_style: 'expand' });
  });
});
