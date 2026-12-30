/*jshint esversion: 11, node: true */

// Makes the blocks and tokens that index.ts takes. They always get the same
// properties in the same order, which keeps them fast to read.

'use strict';

function make_block(kind, children, wrap_before) {
  return { kind, children, wrapInside: undefined, wrapBefore: wrap_before, wrapAfter: undefined };
}

// The parsers work out whether they want a space as a boolean. This is the only
// place that turns it into the word that index.ts takes.
function space_word(is_wanted) {
  return is_wanted ? 'prefer' : 'avoid';
}

function make_token(text, newlines, space_before = true) {
  return { text, role: undefined, kind: undefined, spaceBefore: space_word(space_before), newlinesBefore: newlines, commentsBefore: undefined, wrapBefore: undefined, wrapAfter: undefined, sourceIndent: undefined };
}

// Stands where the source has nothing, on the line of what is before it.
function make_nothing() {
  return { ...make_token('', 0, false), wrapBefore: 'forbid' };
}

module.exports = { make_block, make_nothing, make_token, space_word };
