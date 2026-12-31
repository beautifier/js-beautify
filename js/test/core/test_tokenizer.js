/*jshint mocha:true */
'use strict';

var assert = require('assert');

// How the tokens connect is the same for each language, see core/tokenizer.js.
var inputs = {
  // a "#!" is read only at the start, and a "-->" as a comment only after a "<!--"
  javascript: '#!/bin/node\n--> a = [{ b: (1) }, // c\n/* d */ /* e */ `f ${ {g: h} }`]; <!-- i\nj(/k/) /* l */',
  css: '/* a */ @media (b: c) { d[e="f"], g#{$h} { i: j(k); /* l */ } } /* m */ /* n */',
  html: '<!-- a --><div b="c" {{d}}>e<!-- f --><p>g</p></div><script>h < i;</script>{{#if j}}k{{/if}}<!-- l -->'
};

function new_tokenizer(language, input) {
  var Tokenizer = require('../../src/' + language + '/tokenizer').Tokenizer;
  var Options = require('../../src/' + language + '/options').Options;
  return new Tokenizer(input, new Options());
}

function from_stream(stream) {
  var tokens = [];
  while (stream.hasNext()) {
    tokens.push(stream.next());
  }
  return tokens;
}

function read_one_at_a_time(tokenizer) {
  var tokens = [];
  tokenizer.start();
  var token = tokenizer.read_token();
  while (token) {
    tokens.push(token);
    token = tokenizer.read_token();
  }
  return tokens;
}

function text_of(token) {
  return token && token.text;
}

// Everything about each token, with the place of the other tokens that it connects to
function describe_tokens(tokens) {
  return tokens.map(function(token) {
    return {
      type: token.type,
      text: token.text,
      newlines: token.newlines,
      whitespace_before: token.whitespace_before,
      comments_before: token.comments_before && describe_tokens(from_stream(token.comments_before)),
      parent: tokens.indexOf(token.parent),
      opened: tokens.indexOf(token.opened),
      closed: tokens.indexOf(token.closed),
      previous: tokens.indexOf(token.previous),
      next: tokens.indexOf(token.next)
    };
  });
}

describe('Tokenizer', function() {
  Object.keys(inputs).forEach(function(language) {
    describe('read_token, for ' + language, function() {
      it('should give the same tokens as tokenize', function() {
        // also where the input ends inside of a comment, string or bracket
        for (var end = 0; end <= inputs[language].length; end++) {
          var input = inputs[language].slice(0, end);
          assert.deepStrictEqual(
            describe_tokens(read_one_at_a_time(new_tokenizer(language, input))),
            describe_tokens(from_stream(new_tokenizer(language, input).tokenize())),
            input);
        }
      });

      it('should return null after the end of the input', function() {
        var tokenizer = new_tokenizer(language, inputs[language]);
        var tokens = read_one_at_a_time(tokenizer);
        assert.strictEqual(tokens[tokens.length - 1].type, 'TK_EOF');
        assert.strictEqual(tokenizer.read_token(), null);
      });

      it('should start again from any token after start', function() {
        var tokenizer = new_tokenizer(language, inputs[language]);
        var expected = describe_tokens(from_stream(tokenizer.tokenize()));
        for (var count = 1; count <= expected.length; count++) {
          tokenizer.start();
          for (var i = 0; i < count; i++) {
            tokenizer.read_token();
          }
          assert.deepStrictEqual(describe_tokens(read_one_at_a_time(tokenizer)), expected);
        }
      });
    });
  });

  it('should connect a token when it is read, before the next one', function() {
    var tokenizer = new_tokenizer('javascript', '/* a */ /* b */ ([c]) // d');
    tokenizer.start();

    var paren = tokenizer.read_token();
    assert.strictEqual(paren.text, '(');
    assert.deepStrictEqual(from_stream(paren.comments_before).map(text_of), ['/* a */', '/* b */']);
    assert.strictEqual(paren.parent, null);
    assert.strictEqual(paren.next, null);

    var bracket = tokenizer.read_token();
    assert.strictEqual(paren.next, bracket);
    assert.strictEqual(bracket.previous, paren);
    assert.strictEqual(bracket.parent, paren);
    assert.strictEqual(bracket.comments_before, null);

    assert.strictEqual(tokenizer.read_token().parent, bracket);

    assert.strictEqual(bracket.closed, null);
    var bracket_end = tokenizer.read_token();
    assert.strictEqual(bracket.closed, bracket_end);
    assert.strictEqual(bracket_end.opened, bracket);
    assert.strictEqual(bracket_end.parent, paren);

    var paren_end = tokenizer.read_token();
    assert.strictEqual(paren_end.opened, paren);
    assert.strictEqual(paren_end.parent, null);

    var end = tokenizer.read_token();
    assert.strictEqual(end.type, 'TK_EOF');
    assert.deepStrictEqual(from_stream(end.comments_before).map(text_of), ['// d']);
  });
});
