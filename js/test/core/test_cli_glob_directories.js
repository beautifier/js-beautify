/*jshint mocha:true, esversion:6 */
'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var spawnSync = require('child_process').spawnSync;

describe('CLI glob directories', function() {
  it('formats files matched recursively without trying to read directories', function() {
    var root = fs.mkdtempSync(path.join(process.cwd(), 'cli-glob-'));
    try {
      fs.mkdirSync(path.join(root, 'nested'));
      var file = path.join(root, 'nested', 'example.js');
      fs.writeFileSync(file, 'var a=1;');
      var result = spawnSync(process.execPath, [
        path.resolve('js/src/cli.js'), '--type', 'js', '**/*'
      ], {
        cwd: root,
        encoding: 'utf8',
        env: Object.assign({}, process.env, { USERPROFILE: root })
      });
      assert.strictEqual(result.error, undefined);
      assert.strictEqual(result.status, 0, result.stderr);
      assert.strictEqual(result.stderr.indexOf('EISDIR'), -1, result.stderr);
      assert.strictEqual(fs.readFileSync(file, 'utf8'), 'var a = 1;');
      assert.ok(fs.statSync(path.join(root, 'nested')).isDirectory());
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
