/*jshint mocha:true */
'use strict';

var assert = require('assert');
var Tokenizer = require('../../src/javascript/tokenizer').Tokenizer;
var TOKEN = require('../../src/javascript/tokenizer').TOKEN;
var Options = require('../../src/javascript/options').Options;

// The tests of the javascript output are in test/data/javascript/tests.js. These basic ones are for what
// the output can't show. python/jsbeautifier/tests/core/test_javascript_tokenizer.py has the same tests.

function tokenize(input) {
  var stream = new Tokenizer(input, new Options()).tokenize();
  var tokens = [];
  while (stream.hasNext()) {
    tokens.push(stream.next());
  }
  return tokens;
}

function types_and_texts(input) {
  return tokenize(input).map(function(token) {
    return [token.type, token.text];
  });
}

describe('JavaScript Tokenizer', function() {
  it('should split a template string into its delimiters and text', function() {
    assert.deepStrictEqual(types_and_texts('` a\r\n} $ \\` \\${ `'), [
      [TOKEN.START_TEMPLATE_STRING, '`'],
      [TOKEN.RAW, ' a\n} $ \\` \\${ '],
      [TOKEN.END_TEMPLATE_STRING, '`'],
      [TOKEN.EOF, '']
    ]);
  });

  it('should read the inside of an expression as code', function() {
    assert.deepStrictEqual(types_and_texts('`a ${ {b: "}"} } c`'), [
      [TOKEN.START_TEMPLATE_STRING, '`'],
      [TOKEN.RAW, 'a '],
      [TOKEN.START_BLOCK, '${'],
      [TOKEN.START_BLOCK, '{'],
      [TOKEN.WORD, 'b'],
      [TOKEN.OPERATOR, ':'],
      [TOKEN.STRING, '"}"'],
      [TOKEN.END_BLOCK, '}'],
      [TOKEN.END_BLOCK, '}'],
      [TOKEN.RAW, ' c'],
      [TOKEN.END_TEMPLATE_STRING, '`'],
      [TOKEN.EOF, '']
    ]);
  });

  it('should keep all whitespace next to a delimiter in the text', function() {
    assert.deepStrictEqual(types_and_texts('` \r\n  ${a} \n\t\n `'), [
      [TOKEN.START_TEMPLATE_STRING, '`'],
      [TOKEN.RAW, ' \n  '],
      [TOKEN.START_BLOCK, '${'],
      [TOKEN.WORD, 'a'],
      [TOKEN.END_BLOCK, '}'],
      [TOKEN.RAW, ' \n\t\n '],
      [TOKEN.END_TEMPLATE_STRING, '`'],
      [TOKEN.EOF, '']
    ]);
  });

  it('should connect the start and end of nested template strings', function() {
    var tokens = tokenize('`${`a`}`');
    assert.strictEqual(tokens[0].closed, tokens[6]);
    assert.strictEqual(tokens[1].closed, tokens[5]);
    assert.strictEqual(tokens[2].closed, tokens[4]);
    assert.strictEqual(tokens[6].opened, tokens[0]);
    assert.strictEqual(tokens[3].parent, tokens[2]);
  });

  it('should not close an unfinished template string', function() {
    var tokens = tokenize('`a ${b');
    assert.strictEqual(tokens.length, 5);
    assert.strictEqual(tokens[0].closed, null);
    assert.strictEqual(tokens[2].closed, null);
  });
});
