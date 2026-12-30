/*jshint mocha:true */
'use strict';

var assert = require('assert');
var Tokenizer = require('../../src/css/tokenizer').Tokenizer;
var TOKEN = require('../../src/css/tokenizer').TOKEN;

// The tests of the css output are in test/data/css/tests.js. These basic ones are for what the
// output can't show. python/jsbeautifier/tests/core/test_css_tokenizer.py has the same tests.

function tokenize(input) {
  var stream = new Tokenizer(input).tokenize();
  var tokens = [];
  while (stream.hasNext()) {
    tokens.push(stream.next());
  }
  return tokens;
}

function texts(input) {
  return tokenize(input).map(function(token) {
    return token.text;
  });
}

function text_of(token) {
  return token && token.text;
}

describe('CSS Tokenizer', function() {
  it('should return only EOF for empty input', function() {
    var tokens = tokenize('');
    assert.strictEqual(tokens.length, 1);
    assert.strictEqual(tokens[0].type, TOKEN.EOF);
  });

  it('should have a type for each kind of token', function() {
    var tokens = tokenize('@a &.b#{$c}[d="e"] > f, g { h: i(j) !k; } /* l */ // m\n@');
    assert.deepStrictEqual(tokens.map(function(token) {
      return [token.type, token.text];
    }), [
      [TOKEN.AT_KEYWORD, '@a'],
      [TOKEN.PARENT_SELECTOR, '&'],
      [TOKEN.WORD, '.b'],
      [TOKEN.INTERPOLATION_OPEN, '#{'],
      [TOKEN.VARIABLE, '$c'],
      [TOKEN.INTERPOLATION_CLOSE, '}'],
      [TOKEN.BRACKET_OPEN, '['],
      [TOKEN.WORD, 'd'],
      [TOKEN.EQUALS, '='],
      [TOKEN.STRING, '"e"'],
      [TOKEN.BRACKET_CLOSE, ']'],
      [TOKEN.OPERATOR, '>'],
      [TOKEN.WORD, 'f'],
      [TOKEN.COMMA, ','],
      [TOKEN.WORD, 'g'],
      [TOKEN.BLOCK_OPEN, '{'],
      [TOKEN.WORD, 'h'],
      [TOKEN.COLON, ':'],
      [TOKEN.WORD, 'i'],
      [TOKEN.PAREN_OPEN, '('],
      [TOKEN.WORD, 'j'],
      [TOKEN.PAREN_CLOSE, ')'],
      [TOKEN.EXCLAMATION, '!'],
      [TOKEN.WORD, 'k'],
      [TOKEN.SEMICOLON, ';'],
      [TOKEN.BLOCK_CLOSE, '}'],
      [TOKEN.BLOCK_COMMENT, '/* l */'],
      [TOKEN.COMMENT, '// m'],
      [TOKEN.UNKNOWN, '@'],
      [TOKEN.EOF, '']
    ]);
  });

  it('should split names from operators', function() {
    assert.deepStrictEqual(texts('$a>$b'), ['$a', '>', '$b', '']);
    assert.deepStrictEqual(texts('@media(@b-c'), ['@media', '(', '@b-c', '']);
    assert.deepStrictEqual(texts('a$=~*=^|+/<'), ['a', '$', '=', '~', '*', '=', '^', '|', '+', '/', '<', '']);
    assert.strictEqual(tokenize('a$=')[1].type, TOKEN.OPERATOR);
  });

  it('should reproduce the input exactly', function() {
    [
      ' \n\ta  \n\n  b\t\n',
      'a{b:c}/* d */// e\n\n@media (min-width: 1px) { f { g: h } }\n',
      'a\u00a0b\u2028c\fd\v\ufeff',
      '#{$a + "}"} @{b} url( "c" ) url( d e ) URL(f',
      '/* beautify ignore:start */ {{{ " /* beautify ignore:end */ a',
      'a::b{c:"d\\"e\nf\'g',
      '$\u00e9\ud83d\ude00\\\ud83d\ude00 \ud83d',
      '"\\', 'url(\\', '$a\\: \\', '\\', '/', '/*', '//', '#', '@', '$', '@{', '#{', '"'
    ].forEach(function(input) {
      assert.strictEqual(tokenize(input).map(function(token) {
        return token.full_whitespace_before + token.text;
      }).join(''), input);
    });
  });

  it('should keep all whitespace, and only count newlines', function() {
    var token = tokenize('a \n\u00a0\u2028\n  b')[1];
    assert.strictEqual(token.full_whitespace_before, ' \n\u00a0\u2028\n  ');
    assert.strictEqual(token.whitespace_before, '  ');
    assert.strictEqual(token.newlines, 2);
  });

  it('should end strings at the quote, the end of the line or the end of the input', function() {
    assert.deepStrictEqual(texts('"a\\"\'b"\'"\''), ['"a\\"\'b"', '\'"\'', '']);
    assert.deepStrictEqual(texts('"a\\\nb\nc'), ['"a\\\nb', 'c', '']);
    assert.deepStrictEqual(texts('"a\\'), ['"a\\', '']);
  });

  it('should read the content of an unquoted url as one word', function() {
    assert.deepStrictEqual(texts('URL( a:b;c,d//e{\\) )f'), ['URL', '(', 'a:b;c,d//e{\\)', ')', 'f', '']);
    assert.deepStrictEqual(texts('url(a \n;b'), ['url', '(', 'a', ';', 'b', '']);
    assert.deepStrictEqual(texts('url(a\\  )'), ['url', '(', 'a\\ ', ')', '']);
    assert.strictEqual(tokenize('url("a")')[2].type, TOKEN.STRING);
    assert.deepStrictEqual(texts('url (a;b)'), ['url', '(', 'a', ';', 'b', ')', '']);
  });

  it('should link open and close tokens', function() {
    var tokens = tokenize('a{b(#{c}[d])}');
    // Position of each open token and its close token
    [
      [1, 11],
      [3, 10],
      [4, 6],
      [7, 9]
    ].forEach(function(pair) {
      assert.strictEqual(tokens[pair[0]].closed, tokens[pair[1]]);
      assert.strictEqual(tokens[pair[1]].opened, tokens[pair[0]]);
    });
    assert.deepStrictEqual(tokens.map(function(token) {
      return text_of(token.parent);
    }), [null, null, '{', '{', '(', '#{', '(', '(', '[', '(', '{', null, null]);
  });

  it('should only close the innermost open token', function() {
    var tokens = tokenize('){(a}[b]');
    assert.deepStrictEqual(tokens.map(function(token) {
      return text_of(token.closed);
    }), [null, null, null, null, null, ']', null, null, null]);
    assert.deepStrictEqual(tokens.map(function(token) {
      return text_of(token.parent);
    }), [null, null, '{', '(', '(', '(', '[', '(', '(']);
  });
});
