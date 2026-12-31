/*jshint mocha:true, node:true, esversion: 6 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

// The files for browsers, built by webpack.
describe('bundles', () => {
  const bundles = {
    'beautify.js': bundle => bundle.js_beautify,
    'beautifier.js': bundle => bundle.js,
    'beautifier.min.js': bundle => bundle.js
  };

  for (const name of Object.keys(bundles)) {
    const file = path.join(__dirname, '../../lib', name);

    it(`${name} does not include the layout engine`, () => {
      assert.ok(!fs.readFileSync(file, 'utf8').includes('preserveNewlines'));
      const beautify = bundles[name](require(file));
      assert.strictEqual(beautify('a=1'), 'a = 1');
      assert.throws(() => beautify('a=1', { layout_engine: true }), /layout engine is not in the browser build/);
    });
  }
});
