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
// Unpacker for Dean Edward's p.a.c.k.e.r, a part of javascript beautifier
//
// usage:
//
// if (P_A_C_K_E_R.detect(some_string)) {
//     var unpacked = P_A_C_K_E_R.unpack(some_string);
// }
//
//

/*jshint strict:false */

var P_A_C_K_E_R = {
  detect: function(str) {
    return (P_A_C_K_E_R.get_chunks(str).length > 0);
  },

  // Finds each packed chunk in a single pass over the input. The whole chunk
  // pattern used to be one regex with several lazy [\s\S]*? parts, which
  // backtracks cubically on hostile input, so it is split into the parts below.
  get_chunks: function(str) {
    var header = /eval\s*\(\s*\(?\s*function\s*\(p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e/g;
    var split = /\.split\(['"]\|['"]\)/g;
    var heads = [];
    var match;
    while ((match = header.exec(str)) !== null) {
      heads.push(match);
    }

    var chunks = [];
    var pos = 0;
    var splitMatch = null;
    for (var i = 0; i < heads.length; i++) {
      var start = heads[i].index;
      var headEnd = start + heads[i][0].length;
      if (start < pos) {
        continue;
      }
      // The first .split('|') after this header (reuse the last one found if it is still ahead).
      if (!splitMatch || splitMatch.index < headEnd) {
        split.lastIndex = headEnd;
        splitMatch = split.exec(str);
        if (!splitMatch) {
          break;
        }
      }
      // A header whose .split('|') belongs to a later header is malformed; skip it.
      if (i + 1 < heads.length && heads[i + 1].index < splitMatch.index) {
        continue;
      }
      var end = P_A_C_K_E_R._find_chunk_end(str, splitMatch.index + splitMatch[0].length);
      if (end < 0) {
        // No closing parens after this point, so none for any later header either.
        break;
      }
      chunks.push(str.substring(start, end));
      pos = end;
    }
    return chunks;
  },

  // Returns the index just past the first ")" "\s*" [")"] "\s*" ")" sequence at or after
  // `from`, or -1. Same text as /[\s\S]*?\)\s*\)?\s*\)/ but without backtracking.
  _find_chunk_end: function(str, from) {
    var len = str.length;
    var i = str.indexOf(')', from);
    while (i !== -1) {
      var k = i + 1;
      while (k < len && /\s/.test(str.charAt(k))) {
        k++;
      }
      if (str.charAt(k) === ')') {
        var m = k + 1;
        while (m < len && /\s/.test(str.charAt(m))) {
          m++;
        }
        return str.charAt(m) === ')' ? m + 1 : k + 1;
      }
      i = str.indexOf(')', k);
    }
    return -1;
  },

  unpack: function(str) {
    var chunks = P_A_C_K_E_R.get_chunks(str);
    for (var i = 0; i < chunks.length; i++) {
      var chunk = chunks[i];
      str = str.split(chunk).join(P_A_C_K_E_R.unpack_chunk(chunk));
    }
    return str;
  },

  _filterargs: function(source) {
    var juicers = [
      /^}\s*\('([\s\S]*)',\s*(\d+|\[\]),\s*(\d+),\s*'([\s\S]*)'\.split\(['"]\|['"]\)(?:,\s*(\d+),\s*([\s\S]*)\)\))?/,
      /^}\s*\("([\s\S]*)",\s*(\d+|\[\]),\s*(\d+),\s*"([\s\S]*)"\.split\(['"]\|['"]\)(?:,\s*(\d+),\s*([\s\S]*)\)\))?/
    ];
    // Where each juicer may start. If it fails at the first "}(" it fails at every later one
    // too, so trying only the first (anchored with ^) avoids a rescan from every "}(".
    var starts = [/}\s*\('/, /}\s*\("/];
    for (var i = 0; i < juicers.length; i++) {
      var from = source.search(starts[i]);
      if (from < 0) {
        continue;
      }
      var match = source.slice(from).match(juicers[i]);
      if (match) {
        var radixStr = match[2];
        var radix = radixStr === '[]' ? 62 : parseInt(radixStr, 10);
        var count = parseInt(match[3], 10);
        return {
          payload: match[1],
          radix: radix,
          count: count,
          symtab: match[4].split('|')
        };
      }
    }
    return null;
  },

  _unbaser: function(base) {
    var ALPHABET_62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var ALPHABET_95 = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~';
    var dict = {};
    var alphabet;
    if (base >= 2 && base <= 62) {
      alphabet = ALPHABET_62.slice(0, base);
    } else if (base === 95) {
      alphabet = ALPHABET_95;
    } else {
      throw new Error('Unsupported base ' + base);
    }
    for (var i = 0; i < alphabet.length; i++) {
      dict[alphabet.charAt(i)] = i;
    }
    return function(str) {
      var ret = 0;
      var pow = 1;
      for (var k = str.length - 1; k >= 0; k--) {
        var cipher = str.charAt(k);
        if (!(cipher in dict)) {
          return NaN;
        }
        ret += dict[cipher] * pow;
        pow *= base;
      }
      return ret;
    };
  },

  _replacestrings: function(source) {
    var match = source.match(/var\s+(_\w+)\s*=\s*\["([\s\S]*?)"\];/);
    if (match) {
      var varname = match[1];
      var strings = match[2];
      // Remove only the table, and keep the code on both sides of it.
      source = source.slice(0, match.index) + source.slice(match.index + match[0].length);
      var lookup = strings.split('","');
      var variable;
      for (var index = 0; index < lookup.length; index++) {
        variable = varname + '[' + index + ']';
        source = source.split(variable).join('"' + lookup[index] + '"');
      }
    }
    return source;
  },

  unpack_chunk: function(str) {
    try {
      var args = P_A_C_K_E_R._filterargs(str);
      if (!args) {
        return str;
      }
      if (args.count !== args.symtab.length) {
        return str;
      }
      var unbase = P_A_C_K_E_R._unbaser(args.radix);
      var payload = args.payload.replace(/\\([\\'"])/g, '$1');
      var symtab = args.symtab;
      var source = payload.replace(/\b\w+\b/g, function(word) {
        var val = unbase(word);
        if (!isNaN(val) && val < symtab.length && symtab[val]) {
          return symtab[val];
        }
        return word;
      });
      return P_A_C_K_E_R._replacestrings(source);
    } catch (e) {
      return str;
    }
  },

  run_tests: function(sanity_test) {
    var t = sanity_test || new SanityTest();

    var pk1 = "eval(function(p,a,c,k,e,r){e=String;if(!''.replace(/^/,String)){while(c--)r[c]=k[c]||c;k=[function(e){return r[e]}];e=function(){return'\\\\w+'};c=1};while(c--)if(k[c])p=p.replace(new RegExp('\\\\b'+e(c)+'\\\\b','g'),k[c]);return p}('0 2=1',3,3,'var||a'.split('|'),0,{}))";
    var unpk1 = 'var a=1';
    var pk2 = "eval(function(p,a,c,k,e,r){e=String;if(!''.replace(/^/,String)){while(c--)r[c]=k[c]||c;k=[function(e){return r[e]}];e=function(){return'\\\\w+'};c=1};while(c--)if(k[c])p=p.replace(new RegExp('\\\\b'+e(c)+'\\\\b','g'),k[c]);return p}('0 2=1',3,3,'foo||b'.split('|'),0,{}))";
    var unpk2 = 'foo b=1';
    // For static unpacking, a count/symtab length mismatch represents corrupted/malformed packer data
    var pk_broken = "eval(function(p,a,c,k,e,r){BORKBORK;if(!''.replace(/^/,String)){while(c--)r[c]=k[c]||c;k=[function(e){return r[e]}];e=function(){return'\\\\w+'};c=1};while(c--)if(k[c])p=p.replace(new RegExp('\\\\b'+e(c)+'\\\\b','g'),k[c]);return p}('0 2=1',3,4,'var||a'.split('|'),0,{}))";
    var pk3 = "eval(function(p,a,c,k,e,r){e=String;if(!''.replace(/^/,String)){while(c--)r[c]=k[c]||c;k=[function(e){return r[e]}];e=function(){return'\\\\w+'};c=1};while(c--)if(k[c])p=p.replace(new RegExp('\\\\b'+e(c)+'\\\\b','g'),k[c]);return p}('0 2=1{}))',3,3,'var||a'.split('|'),0,{}))";
    var unpk3 = 'var a=1{}))';

    t.test_function(P_A_C_K_E_R.detect, "P_A_C_K_E_R.detect");
    t.expect('', false);
    t.expect('var a = b', false);
    t.test_function(P_A_C_K_E_R.unpack, "P_A_C_K_E_R.unpack");
    t.expect(pk_broken, pk_broken);
    t.expect(pk1, unpk1);
    t.expect(pk2, unpk2);
    t.expect(pk3, unpk3);
    t.expect("function test (){alert ('This is a test!')}; " +
      "eval(function(p,a,c,k,e,r){e=String;if(!''.replace(/^/,String))" +
      "{while(c--)r[c]=k[c]||c;k=[function(e){return r[e]}];e=function" +
      "(){return'\\w+'};c=1};while(c--)if(k[c])p=p.replace(new RegExp(" +
      "'\\b'+e(c)+'\\b','g'),k[c]);return p}('0 2=\\\'{Íâ–+›ï;ã†Ù¥#\\\'',3,3," +
      "'var||a'.split('|'),0,{}))",
      "function test (){alert ('This is a test!')}; var a='{Íâ–+›ï;ã†Ù¥#'");


    var filler = '\nfiller\n';
    t.expect(filler + pk1 + "\n" + pk_broken + filler + pk2 + filler, filler + unpk1 + "\n" + pk_broken + filler + unpk2 + filler);

    return t;
  }
};
