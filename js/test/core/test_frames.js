/*jshint mocha:true, node:true, esversion: 11 */
'use strict';

const assert = require('assert');
const { pair_tags } = require('../../src/layout/sections');
const { find_frames } = require('../../src/layout/frames');

const kinds = { '[': 'open', '|': 'middle', '?': 'middle', ']': 'close' };

// Each word is an item: `b` and `/b` are the tags of an element, `[`, `|` and `]` those of
// a section, and `?` is a middle tag with a condition.
function read(source) {
  const items = source.split(' ').map(word => {
    if (kinds[word]) {
      return { tag: { kind: kinds[word], name: 'if', is_else: word === '|' } };
    }
    return word[0] === '/' ? { closes: word.slice(1) } : { opens: word };
  });
  pair_tags(items.filter(({ tag }) => tag).map(({ tag }) => tag));
  return items;
}

describe('frames', function() {
  // For each frame: the positions of the first and last item of each edge, then whether the
  // content after each edge is optional.
  const check = (source, expected) => {
    const items = read(source);
    const position = ({ first, last }) => [items.indexOf(first), items.indexOf(last)];
    const frames = find_frames(items).map(({ edges, optional }) => [...edges.flatMap(position), ...optional]);
    assert.deepStrictEqual(frames, expected);
  };

  it('are not elements with two plain tags', () => {
    check('a /a', []);
    check('[ a /a | b /b ] c /c', []);
  });

  it('start or end with a section that has the same tag in every branch', () => {
    check('[ a | a ] /a', [
      [0, 4, 5, 5, false]
    ]);
    check('a [ /a ? /a | /a ]', [
      [0, 0, 1, 7, false]
    ]);
    check('[ a | a ] b /b [ /a | /a ]', [
      [0, 4, 7, 11, false]
    ]);
  });

  it('start and end with the same tags, if the branches differ', () => {
    check('[ a | b ] [ /a | /b ]', [
      [0, 4, 5, 9, false]
    ]);
    check('[ a | b ] [ /b | /a ]', []);
    check('[ a | b ] /b', []);
  });

  it('are optional if a branch has no tag, or one that is optional', () => {
    check('[ a ] [ /a ]', [
      [0, 2, 3, 5, true]
    ]);
    check('[ | a ] [ | /a ]', [
      [0, 3, 4, 7, true]
    ]);
    check('[ a ? a ] [ /a ? /a ]', [
      [0, 4, 5, 9, true]
    ]);
    check('[ [ a ] | [ a ] ] [ /a ]', [
      [0, 8, 9, 11, true]
    ]);
    check('[ a ] /a', []);
  });

  it('can be inside each other, and in a branch', () => {
    check('[ a | a ] [ a | a ] /a /a', [
      [5, 9, 10, 10, false],
      [0, 4, 11, 11, false]
    ]);
    check('[ [ a | a ] /a | b ] /b', [
      [1, 5, 6, 6, false]
    ]);
    check('[ [ a | a ] | a ] /a', [
      [0, 8, 9, 9, false]
    ]);
  });

  it('can have several elements in an edge', () => {
    check('[ a b ] [ /b /a ]', [
      [0, 3, 4, 7, true]
    ]);
    check('[ a b | c ] [ /b /a | /c ]', [
      [0, 5, 6, 11, false]
    ]);
    check('[ a b | a b ] /b /a', [
      [0, 6, 7, 7, 8, 8, false, false]
    ]);
    check('[ a b | a b ] /a', [
      [0, 6, 7, 7, false]
    ]);
    check('[ a b ] [ /b ] [ /a ]', [
      [0, 3, 4, 6, 7, 9, true, true]
    ]);
    check('[ [ a ] [ b ] ] [ [ /b ] [ /a ] ]', [
      [0, 7, 8, 15, true]
    ]);
    check('[ [ a ] [ b ] ] [ [ /a ] [ /b ] ]', []);
    check('[ [ a ] [ b ] | ] [ [ /b ] | ] [ [ /a ] | ]', [
      [0, 8, 9, 14, 15, 20, true, true]
    ]);
  });

  it('can have an edge that ends an element and starts one', () => {
    check('a [ /a b | /a b ] /b', [
      [0, 0, 1, 7, 8, 8, false, false]
    ]);
    check('a [ /a b | /a c ] [ /b | /c ]', [
      [0, 0, 1, 7, 8, 12, false, false]
    ]);
    check('a [ /a [ b ] | /a ] [ /b | ] /a', []);
  });

  it('can have an edge that may do nothing, if it starts what it ends', () => {
    check('a [ /a a ] /a', [
      [0, 0, 1, 4, 5, 5, false, false]
    ]);
    check('a [ [ /a a ] ] /a', [
      [0, 0, 1, 6, 7, 7, false, false]
    ]);
    check('a [ /a a /a a ] /a', [
      [0, 0, 1, 6, 7, 7, false, false]
    ]);
    check('a b [ /b /a a b | /b b ] /b /a', [
      [0, 0, 2, 10, 11, 11, 12, 12, false, false, false]
    ]);
    check('a b [ /b b | /b /a a b ] /b /a', [
      [0, 0, 2, 10, 11, 11, 12, 12, false, false, false]
    ]);
    check('a [ /a b ] /a', []);
    check('a [ /a a [ /a a ] /a | /a ]', [
      [3, 3, 4, 7, 8, 8, false, false],
      [0, 0, 1, 11, false]
    ]);
    check('b [ /a a ] /b', []);
  });

  it('can end with the element around them', () => {
    check('a [ b | b ] [ /b /a | /b /a ]', [
      [1, 5, false],
      [0, 0, 6, 12, false]
    ]);
    check('a [ b | b ] [ /a | /a ]', [
      [0, 0, 6, 10, false]
    ]);
  });

  it('are not made from branches that do different things', () => {
    check('[ a b | a ] /a', []);
    check('b [ a | /b ] /a', []);
    check('a [ /a a | /b b ] /a', []);
    check('a [ b /a | b /a ] /b', []);
    check('a [ [ b /a | b /a ] | /a b ] /b', []);
    check('a [ [ /a b | /a b ] /c | /a ]', []);
    check('a [ [ /a b | /a b ] /b | /a ]', [
      [0, 0, 1, 12, false]
    ]);
  });

  it('do not go past a tag that may end them, or an element around them', () => {
    check('[ a | a ] [ /a ] /a', []);
    check('b [ a | a ] [ /b ] /a', []);
    check('c [ a | a ] [ /b ] /a', [
      [1, 5, 9, 9, false]
    ]);
    check('[ a | a ] b [ /b ] /a', [
      [0, 4, 9, 9, false]
    ]);
    check('b [ a | a ] /b /a', []);
  });

  it('ignore templating tags without a partner', () => {
    check('[ a | a ] ] /a | [', [
      [0, 4, 6, 6, false]
    ]);
    check('[', []);
  });
});
