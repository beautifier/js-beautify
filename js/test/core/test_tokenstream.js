/*jshint mocha:true */
'use strict';

var assert = require('assert');
var TokenStream = require('../../src/core/tokenstream').TokenStream;

describe('TokenStream', function() {
  var stream;
  var first;
  var second;

  beforeEach(function() {
    stream = new TokenStream();
    first = { text: 'first' };
    second = { text: 'second' };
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
    assert.strictEqual(stream.next(), null);
    assert.strictEqual(stream.peek(-1), second);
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
    var parent = {};
    var childStream = new TokenStream(parent);
    childStream.add(first);
    assert.strictEqual(first.parent, parent);

    stream.add(first);
    assert.strictEqual(first.parent, parent);
    stream.add(second);
    assert.strictEqual(second.parent, undefined);
  });
});
