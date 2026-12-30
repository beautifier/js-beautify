/*

  The MIT License (MIT)

  Copyright (c) 2007-2018 Einar Lielmanis, Liam Newman, and contributors.

  Permission is hereby granted, free of charge, to any person
  obtaining a copy of this software and associated documentation files
  (the "Software"), to deal in the Software without restriction,
  including without limitation the rights to use, copy, modify, merge,
  publish, distribute, sublicense, and/or sell copies of the Software,
  and to permit persons to whom the Software is furnished to do so,
  subject to the following conditions:

  The above copyright notice and this permission notice shall be
  included in all copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
  EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
  MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
  NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS
  BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN
  ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
  CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  SOFTWARE.
*/

//
// simple unpacker/deobfuscator for scripts messed up with javascriptobfuscator.com
// written by Einar Lielmanis <einar@beautifier.io>
//
// usage:
//
// if (JavascriptObfuscator.detect(some_string)) {
//     var unpacked = JavascriptObfuscator.unpack(some_string);
// }
//
//

/*jshint strict:false */

var JavascriptObfuscator = {
  detect: function(str) {
    var matches = /^var (_0x[a-f\d]+) ?\= ?\[(.*?)\];/.exec(str);
    if (!matches) {
      return false;
    }
    var rest = str.substring(matches[0].length);
    var usage = new RegExp(matches[1] + '\\[' + '\\d+' + '\\]');
    return usage.test(rest);
  },

  unpack: function(str) {
    if (JavascriptObfuscator.detect(str)) {
      var matches = /var (_0x[a-f\d]+) ?\= ?\[(.*?)\];/.exec(str);
      if (matches) {
        var var_name = matches[1];
        var strings = JavascriptObfuscator._smart_split(matches[2]);
        str = str.substring(matches[0].length);
        for (var k in strings) {
          str = str.split(var_name + '[' + k + ']').join(
            JavascriptObfuscator._fix_quotes(JavascriptObfuscator._unescape(strings[k])));
        }
      }
    }
    return str;
  },

  _fix_quotes: function(str) {
    var matches = /^"(.*)"$/.exec(str);
    if (matches) {
      str = matches[1];
      str = "'" + str.replace(/'/g, "\\'") + "'";
    }
    return str;
  },

  _smart_split: function(str) {
    var strings = [];
    var pos = 0;
    while (pos < str.length) {
      if (str.charAt(pos) === '"') {
        // new word
        var word = '';
        pos += 1;
        while (pos < str.length) {
          if (str.charAt(pos) === '"') {
            break;
          }
          if (str.charAt(pos) === '\\') {
            word += '\\';
            pos++;
          }
          word += str.charAt(pos);
          pos++;
        }
        strings.push('"' + word + '"');
      }
      pos += 1;
    }
    return strings;
  },


  _unescape: function(str) {
    // inefficient if used repeatedly or on small strings, but wonderful on single large chunk of text
    for (var i = 32; i < 128; i++) {
      str = str.replace(new RegExp('\\\\x' + i.toString(16), 'ig'), String.fromCharCode(i));
    }
    str = str.replace(/\\x09/g, "\t");
    return str;
  },

  run_tests: function(sanity_test) {
    var t = sanity_test || new SanityTest();

    t.test_function(JavascriptObfuscator._smart_split, "JavascriptObfuscator._smart_split");
    t.expect('', []);
    t.expect('"a", "b"', ['"a"', '"b"']);
    t.expect('"aaa","bbbb"', ['"aaa"', '"bbbb"']);
    t.expect('"a", "b\\\""', ['"a"', '"b\\\""']);
    t.test_function(JavascriptObfuscator._unescape, 'JavascriptObfuscator._unescape');
    t.expect('\\x40', '@');
    t.expect('\\x10', '\\x10');
    t.expect('\\x1', '\\x1');
    t.expect("\\x61\\x62\\x22\\x63\\x64", 'ab"cd');
    t.test_function(JavascriptObfuscator.detect, 'JavascriptObfuscator.detect');
    t.expect('', false);
    t.expect('abcd', false);
    t.expect('var _0xaaaa', false);
    t.expect('var _0xaaaa = ["a", "b"];alert(_0xaaaa[0]);', true);
    t.expect('var _0xaaaa=["a", "b"];alert(_0xaaaa[0]);', true);
    t.expect('var _0x1234=["a","b"];alert(_0x1234[0]);', true);
    t.expect('var _0xaaaa=["a","b"];var x=1;', false);
    t.expect('var _0x3e5f=[\'testing\'];\n// comment\nif (a) { b(); }', false);
    t.test_function(JavascriptObfuscator.unpack, 'JavascriptObfuscator.unpack');
    t.expect('var _0x3e5f=[\'testing\'];\n// comment\nif (a) { b(); }', 'var _0x3e5f=[\'testing\'];\n// comment\nif (a) { b(); }');
    t.expect(
      'var _0xbe98 = ["\\x63\\x75\\x72\\x72\\x65\\x6e\\x63\\x79\\x53\\x79\\x6d\\x62\\x6f\\x6c", "\\x24"];\n' +
      'var a = {};\n' +
      "a['\\x61'] = '\\x31';\n" +
      "a['\\x62'] = 0x2;\n" +
      'a[_0xbe98[0]] = _0xbe98[1];\n' +
      "a['\\x63'] = 0x3;",
      '\nvar a = {};\n' +
      "a['\\x61'] = '\\x31';\n" +
      "a['\\x62'] = 0x2;\n" +
      "a['currencySymbol'] = '$';\n" +
      "a['\\x63'] = 0x3;"
    );
    t.expect('var _0x1234=["\\x24"];a=_0x1234[0];b=1;', "a='$';b=1;");
    t.expect('var _0x1234=["\\x24\\x24"];a=_0x1234[0];b=1;', "a='$$';b=1;");
    t.expect('var _0x1234=["\\x24\\x26"];a=_0x1234[0];b=1;', "a='$&';b=1;");
    t.expect('var _0x1234=["\\x24\\x60"];prefix;_0x1234[0];suffix;', "prefix;'$`';suffix;");
    t.expect('var _0x1234=["\\x24\\x27"];prefix;_0x1234[0];suffix;', "prefix;'$\\'';suffix;");
    t.expect('var _0x1234=["$","$$","$&","$`","$\'"];a=[_0x1234[0],_0x1234[1],_0x1234[2],_0x1234[3],_0x1234[4]];b=1;',
      "a=['$','$$','$&','$`','$\\''];b=1;");
    return t;
  }


};
