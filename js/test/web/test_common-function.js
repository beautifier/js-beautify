/*jshint mocha:true */
'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');

// Only urlencode_unpacker.js exports via module.exports; P_A_C_K_E_R and
// JavascriptObfuscator are browser-only globals (plain `var X = {...}`
// declarations meant to be loaded via <script> tags), so they're run as
// source into the sandbox below instead of required.
var Urlencoded = require('../../src/unpackers/urlencode_unpacker');

function runFileInContext(sandbox, filePath) {
  var source = fs.readFileSync(filePath, 'utf8');
  vm.runInContext(source, sandbox, { filename: path.basename(filePath) });
}

// web/common-function.js is a browser script (no module.exports) that relies
// on globals like window/requirejs/jQuery/the unpacker libs loaded via <script>
// tags. Load it into a sandboxed vm context with just the globals its
// pure/logic functions need, then pull those functions off the sandbox.
function loadCommonFunctions() {
  var sandbox = {
    window: { location: { href: '' } },
    requirejs: function() {},
    Urlencoded: Urlencoded
  };
  sandbox.requirejs.config = function() {};

  vm.createContext(sandbox);
  runFileInContext(sandbox, path.join(__dirname, '../sanitytest.js'));
  runFileInContext(sandbox, path.join(__dirname, '../../src/unpackers/p_a_c_k_e_r_unpacker.js'));
  runFileInContext(sandbox, path.join(__dirname, '../../src/unpackers/javascriptobfuscator_unpacker.js'));
  runFileInContext(sandbox, path.join(__dirname, '../../../web/common-function.js'));
  return sandbox;
}

describe('web/common-function.js', function() {
  var common = loadCommonFunctions();

  describe('any', function() {
    it('returns the first argument when truthy', function() {
      assert.equal(common.any(1, 2), 1);
    });
    it('falls back to the second argument when the first is falsy', function() {
      assert.equal(common.any(0, 2), 2);
      assert.equal(common.any(null, 'x'), 'x');
    });
  });

  describe('mergeObjects', function() {
    it('overrides base options with additional options', function() {
      assert.deepEqual(
        common.mergeObjects({ a: 1, b: 2 }, { b: 3, c: 4 }), { a: 1, b: 3, c: 4 });
    });
    it('returns a copy of the base options when no additional options are given', function() {
      assert.deepEqual(common.mergeObjects({ a: 1 }, {}), { a: 1 });
    });
  });

  describe('unpacker_filter', function() {
    it('passes through source with no leading comments', function() {
      assert.equal(common.unpacker_filter('var a = 1;'), '\nvar a = 1;');
    });

    it('preserves a single leading block comment', function() {
      assert.equal(
        common.unpacker_filter('/* comment */var a = 1;'),
        '/* comment */\nvar a = 1;');
    });

    it('preserves a single leading line comment', function() {
      assert.equal(
        common.unpacker_filter('// comment\nvar a = 1;'),
        '// comment\nvar a = 1;');
    });

    // Regression test for #1546: a second leading comment used to lose its
    // formatting because whitespace was stripped after every comment instead
    // of once after all leading comments were collected.
    it('preserves multiple leading block comments in order', function() {
      var input = '/* first */\n/* second */\nvar a = 1;';
      assert.equal(common.unpacker_filter(input), input);
    });

    it('preserves a mix of leading line and block comments', function() {
      var input = '// line one\n/* block two */\nvar a = 1;';
      assert.equal(common.unpacker_filter(input), input);
    });

    it('unpacks urlencoded source after stripping leading comments', function() {
      assert.equal(
        common.unpacker_filter('/* encoded */javascript:var%20a=1'),
        '/* encoded */\n\njavascript:var a=1');
    });

    // Regression test for #1610: '$' in unpacked strings was interpreted as
    // String.prototype.replace substitution patterns (e.g. $' / $& / $` / $$).
    it('unpacks JavascriptObfuscator source containing $ without corruption', function() {
      var input = [
        'var _0xbe98 = ["\\x63\\x75\\x72\\x72\\x65\\x6e\\x63\\x79\\x53\\x79\\x6d\\x62\\x6f\\x6c", "\\x24"];',
        'var a = {};',
        "a['\\x61'] = '\\x31';",
        "a['\\x62'] = 0x2;",
        'a[_0xbe98[0]] = _0xbe98[1];',
        "a['\\x63'] = 0x3;"
      ].join('\n');
      var expected = [
        '',
        '',
        'var a = {};',
        "a['\\x61'] = '\\x31';",
        "a['\\x62'] = 0x2;",
        "a['currencySymbol'] = '$';",
        "a['\\x63'] = 0x3;"
      ].join('\n');

      assert.equal(common.unpacker_filter(input), expected);
    });
  });

  describe('JavascriptObfuscator', function() {
    it('passes its built-in SanityTest suite', function() {
      var st = common.JavascriptObfuscator.run_tests(new common.SanityTest());
      assert.equal(st.get_exitcode(), 0, st.results_raw());
    });

    // Regression tests for #1610.
    it('preserves literal $, $$, $&, $`, and $\' sequences when unpacking', function() {
      assert.equal(
        common.JavascriptObfuscator.unpack('var _0x1234=["\\x24"];a=_0x1234[0];b=1;'),
        "a='$';b=1;");
      assert.equal(
        common.JavascriptObfuscator.unpack('var _0x1234=["\\x24\\x24"];a=_0x1234[0];b=1;'),
        "a='$$';b=1;");
      assert.equal(
        common.JavascriptObfuscator.unpack('var _0x1234=["\\x24\\x26"];a=_0x1234[0];b=1;'),
        "a='$&';b=1;");
      assert.equal(
        common.JavascriptObfuscator.unpack('var _0x1234=["\\x24\\x60"];prefix;_0x1234[0];suffix;'),
        "prefix;'$`';suffix;");
      assert.equal(
        common.JavascriptObfuscator.unpack('var _0x1234=["\\x24\\x27"];prefix;_0x1234[0];suffix;'),
        "prefix;'$\\'';suffix;");
    });
  });
});
