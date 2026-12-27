/*jshint mocha:true */
'use strict';

var assert = require('assert');
var Token = require('../../src/core/token').Token;
var TokenStream = require('../../src/core/tokenstream').TokenStream;

describe('TokenStream', function() {
  var stream;
  var first;
  var second;

  beforeEach(function() {
    stream = new TokenStream();
    first = new Token('TK_WORD', 'first');
    second = new Token('TK_WORD', 'second');
  });

  it('returns null when reading or peeking into an empty stream', function() {
    assert.strictEqual(stream.isEmpty(), true);
    assert.strictEqual(stream.hasNext(), false);
    assert.strictEqual(stream.peek(), null);
    assert.strictEqual(stream.next(), null);
  });

  it('reads tokens in insertion order and keeps them after reaching the end', function() {
    stream.add(first);
    stream.add(second);

    assert.strictEqual(stream.hasNext(), true);
    assert.strictEqual(stream.next(), first);
    assert.strictEqual(stream.next(), second);
    assert.strictEqual(stream.hasNext(), false);
    assert.strictEqual(stream.isEmpty(), false);
    assert.strictEqual(stream.peek(), null);
    assert.strictEqual(stream.peek(0), null);
    assert.strictEqual(stream.next(), null);
    assert.strictEqual(stream.peek(-1), second);
  });

  it('reads tokens added after consumption without resetting the position', function() {
    var third = new Token('TK_WORD', 'third');
    stream.add(first);
    assert.strictEqual(stream.next(), first);
    assert.strictEqual(stream.next(), null);

    stream.add(second);
    assert.strictEqual(stream.hasNext(), true);
    stream.add(third);
    assert.strictEqual(stream.peek(), second);
    assert.strictEqual(stream.next(), second);
    assert.strictEqual(stream.next(), third);
    assert.strictEqual(stream.hasNext(), false);
  });

  it('peeks relative to the next token without consuming it', function() {
    stream.add(first);
    stream.add(second);

    assert.strictEqual(stream.peek(-1), null);
    assert.strictEqual(stream.peek(), first);
    assert.strictEqual(stream.peek(1), second);
    assert.strictEqual(stream.next(), first);
    assert.strictEqual(stream.peek(-1), first);
    assert.strictEqual(stream.peek(), second);
    assert.strictEqual(stream.peek(0), second);
    assert.strictEqual(stream.peek(1), null);
    assert.strictEqual(stream.next(), second);
  });

  it('replays the same tokens after restart', function() {
    stream.add(first);
    stream.add(second);
    stream.next();
    stream.next();

    stream.restart();

    assert.strictEqual(stream.next(), first);
    assert.strictEqual(stream.next(), second);
    assert.strictEqual(stream.hasNext(), false);
  });

  it('sets the parent on added tokens only when the stream has a parent', function() {
    var parent = new Token('TK_START_BLOCK', '{');
    var childStream = new TokenStream(parent);
    childStream.add(first);
    assert.strictEqual(first.parent, parent);

    stream.add(first);
    assert.strictEqual(first.parent, parent);
    stream.add(second);
    assert.strictEqual(second.parent, null);
  });
});
