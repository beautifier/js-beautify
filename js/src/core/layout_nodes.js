/*jshint esversion: 11, node: true */

// Makes the blocks and tokens that layout.js takes. They always get the same
// properties in the same order, which keeps them fast to read.

'use strict';

function make_block(kind, children, break_before) {
  return { kind, children, breakInside: undefined, breakBefore: break_before, breakAfter: undefined };
}

function make_token(text, newlines, space_before = true) {
  return { text, role: undefined, kind: undefined, spaceBefore: space_before, newlinesBefore: newlines, commentsBefore: undefined, breakBefore: undefined, breakAfter: undefined, sourceIndent: undefined };
}

module.exports = { make_block, make_token };
