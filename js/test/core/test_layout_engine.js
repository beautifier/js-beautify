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

  it('keeps blank lines before an expanded brace', () => {
    check('a;\n\n{ b; }', 'a;\n\n{\n    b;\n}', { brace_style: 'expand' });
  });

  it('does not move a function to its own line because of an expanded brace', () => {
    check('test("a", function() { b(); });', 'test("a", function()\n{\n    b();\n});', { brace_style: 'expand' });
  });
});
