/*jshint mocha:true, node:true, esversion: 9 */
'use strict';

const assert = require('assert');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../../..');

// In js/src, but not loaded by anything there.
const separate = new Set([
  'js/src/cli.js', // a copy in js/lib runs
  'js/src/javascript/no_layout_beautifier.js', // see "browser" in package.json
  'js/src/unpackers/javascriptobfuscator_unpacker.js',
  'js/src/unpackers/myobfuscate_unpacker.js',
  'js/src/unpackers/p_a_c_k_e_r_unpacker.js',
  'js/src/unpackers/urlencode_unpacker.js',
]);

function packed_files() {
  const output = execSync('npm pack --dry-run --json --ignore-scripts', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
  const result = JSON.parse(output);
  return Object.values(result)[0].files.map(file => file.path);
}

// The files that a file loads with a relative path, from the root of the project.
function loaded_by(file) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  return [...text.matchAll(/\brequire\('(\.[^']*)'\)/g)].map(match => {
    const found = require.resolve(path.resolve(root, path.dirname(file), match[1]));
    return path.relative(root, found).split(path.sep).join('/');
  });
}

function reachable_from(starts) {
  const found = new Set(starts);
  for (const file of found) { // grows as it goes
    loaded_by(file).forEach(next => found.add(next));
  }
  return found;
}

describe('npm package', function() {
  this.timeout(60000);
  let packed, used;

  before(() => {
    packed = packed_files();
    used = reachable_from(packed.filter(file => file === 'js/index.js' || file.startsWith('js/bin/')));
  });

  it('has every file that it loads', () => {
    assert.ok(used.has('js/src/layout/index.js'));
    assert.deepStrictEqual([...used].filter(file => !packed.includes(file)), []);
  });

  it('has no other source files', () => {
    const others = packed.filter(file => file.startsWith('js/src/') && !used.has(file) && !separate.has(file));
    assert.deepStrictEqual(others, []);
  });
});
