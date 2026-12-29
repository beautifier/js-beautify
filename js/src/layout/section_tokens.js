/*jshint esversion: 11, node: true */

// Finds sections of templating tags in a list of tokens, for a parser that has to know
// where they stand before it reads the code. See sections.js for `token.tag`. Each token
// also has `inside`: the same value for all those directly in the same brackets.

'use strict';

const { own_closer } = require('./sections');

const last_of = list => list[list.length - 1];

// The place of the first code after a tag. There is always some: the end of the input counts.
function code_after(tokens, position, is_code) {
  do {
    position++;
  } while (!is_code(tokens[position]));
  return position;
}

// Returns the first tag of each section, and the tags that are in none, in order:
// { position, section, outer }. A section is { tags, crosses }: the positions of its
// tags, and whether it crosses brackets or another section. `outer` is the one around it. If
// a section has no closing tag of its own, the last tag is that of the outer one: it `is_shared`.
function find_tags(tokens, is_tag) {
  // Not of tags that became part of another token.
  const positions = new Map(tokens.map((token, i) => [token.tag, i]));
  positions.delete(undefined);
  const result = [];
  const open = [];
  const in_section = new Set();
  tokens.forEach((token, i) => {
    if (!is_tag(token) || in_section.has(i)) {
      return;
    }
    while (open.length && last_of(last_of(open).tags) < i) {
      open.pop();
    }
    const outer = last_of(open);
    const end = token.tag && positions.get(token.tag.closer);
    if (end === undefined) {
      result.push({ position: i, section: undefined, outer });
      return;
    }
    const section = make_section(tokens, i, end, outer);
    result.push({ position: i, section, outer });
    section.tags.forEach(tag => in_section.add(tag));
    if (!section.crosses) {
      open.push(section);
    }
  });
  return result;
}

function make_section(tokens, start, end, outer) {
  const { tag, inside } = tokens[start];
  const tags = [start];
  for (let i = start + 1; i < end; i++) {
    if (tokens[i].tag && tokens[i].tag.opener === tag) {
      tags.push(i);
    }
  }
  tags.push(end);
  const is_shared = !own_closer(tag);
  const crosses_brackets = tags.some(i => tokens[i].inside !== inside);
  return { tags, crosses: crosses_brackets || crosses_outer(tags, is_shared, outer), is_shared };
}

// Whether a section ends in another branch of the outer one than it starts in, or shares
// its last tag with one that is not the outer one.
function crosses_outer(tags, is_shared, outer) {
  if (!outer) {
    return is_shared;
  }
  const end = last_of(tags);
  return outer.tags.some(i => i > tags[0] && i < end) || (is_shared && !outer.tags.includes(end));
}

// Whether the section around a tag is part of something that is not a block. If so, the
// tag is too. Tags that are not part of such a thing have a `place`.
function is_part(tokens, { position, outer }) {
  const outer_tag = outer && tokens[outer.tags[0]];
  return !!outer && !outer_tag.place && outer_tag.inside === tokens[position].inside;
}

// Counts the brackets that are open, going by the first branch of each section.
class SplitReader {
  constructor(first_closer, depth_change) {
    this.first_closer = first_closer;
    this.depth_change = depth_change;
    this.depth = 0;
    this.open = []; // the last tag of each section around the token
    this.skipped = undefined; // the one of a section that is past its first branch
  }

  // Returns false if the brackets cannot match.
  read(token) {
    if (token.tag) {
      return this.read_tag(token.tag);
    }
    if (!this.skipped) {
      this.depth += this.depth_change(token);
    }
    return this.depth >= 0;
  }

  read_tag(tag) {
    if (tag.closer) {
      this.open.push(tag.closer);
    } else if (tag === last_of(this.open)) {
      while (tag === last_of(this.open)) { // it can close several
        this.open.pop();
      }
      this.skipped = this.skipped === tag ? undefined : this.skipped;
      return tag !== this.first_closer || this.depth > 0;
    } else if (tag.kind !== 'open') {
      return this.read_middle(tag);
    }
    return true;
  }

  read_middle({ opener }) {
    if (!opener || !this.open.includes(opener.closer)) {
      return false; // it is of a section that starts before this
    }
    this.skipped = this.skipped || opener.closer;
    return true;
  }
}

// Whether a section starts there with a middle tag that is in other brackets than it.
function splits_brackets(tokens, start) {
  const { tag, inside } = tokens[start];
  if (!tag || !tag.closer) {
    return false;
  }
  for (let i = start + 1; i < tokens.length && tokens[i].tag !== tag.closer; i++) {
    if (tokens[i].tag && tokens[i].tag.opener === tag && tokens[i].inside !== inside) {
      return true;
    }
  }
  return false;
}

// A tree cannot hold brackets that open in one of several branches. So the source stays
// as it is from the start of such a section to where they close. Returns that place, if
// there is one. depth_change(token) is 1 for a bracket that opens, and -1 for one that closes.
function end_of_split(tokens, start, depth_change) {
  if (!splits_brackets(tokens, start)) {
    return undefined;
  }
  const reader = new SplitReader(tokens[start].tag.closer, depth_change);
  for (let i = start; i < tokens.length && reader.read(tokens[i]); i++) {
    if (!reader.depth && !reader.open.length) {
      return i;
    }
  }
  return undefined;
}

// Replaces the tokens from each place to the one that find_end(tokens, place) returns for
// it, if any, with merge(those tokens).
function merge_parts(tokens, find_end, merge) {
  const result = [];
  for (let i = 0; i < tokens.length; i++) {
    const end = find_end(tokens, i);
    result.push(end ? merge(tokens.slice(i, end + 1)) : tokens[i]);
    i = end || i;
  }
  return result;
}

module.exports = { code_after, find_tags, is_part, end_of_split, merge_parts };
