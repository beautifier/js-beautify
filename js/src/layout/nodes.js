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

// Makes the block of a section, given its tags and what is between them. What comes right after
// the opening tag is indented. So if the first branch is empty, something has to stand for it, or
// the middle tag that ends it would not line up with the others.
function make_section(kind, children) {
  const { 1: second } = children;
  const is_empty = !!second && second.kind === 'section.middle';
  return make_block(kind, is_empty ? [children[0], make_nothing(), ...children.slice(1)] : children);
}

module.exports = { make_block, make_nothing, make_section, make_token, space_word };
