/*jshint esversion: 11, node: true */

// Finds out where templating tags stand in CSS, before layout_parser.js reads it. Sections
// around whole rules or declarations become blocks. Others are part of a selector or a
// value, or cross braces. Each tag that is not part of a selector or a value gets a
// `place`: 'section' or 'alone'.

'use strict';

const { end_of_split, find_tags, is_part, merge_parts } = require('../layout/section_tokens');

const last_of = list => list[list.length - 1];
const is_code = token => !token.is_tag;

const depth_changes = { '{': 1, '(': 1, '}': -1, ')': -1 };
const depth_change = ({ text }) => depth_changes[text] || 0;

const ends_whole = new Set([';', '{', '}']);
const goes_on = new Set(['{', ':', ',', ';', '>', '+', '~']); // with what is before it

// The brackets that are left after a `)` or `}`. Follows what the parser does with those that
// do not match.
function close_bracket(text, inside, root) {
  if (text === ')') {
    return inside.text === '(' ? inside.parent : inside;
  }
  while (inside.text === '(') {
    inside = inside.parent;
  }
  return inside.parent || root;
}

// Sets `inside` to { text, parent }: the brackets directly around each token.
function find_brackets(tokens) {
  const root = { text: '{', parent: undefined };
  let inside = root;
  for (const token of tokens) {
    const change = depth_change(token);
    if (change < 0) {
      inside = close_bracket(token.text, inside, root);
    }
    token.inside = inside;
    if (change > 0) {
      inside = { text: token.text, parent: inside };
    }
  }
}

// If each branch of a section opens a block, the source stays as it is up to where that ends.
function keep_splits(tokens, source_text) {
  return merge_parts(tokens, (all, i) => end_of_split(all, i, depth_change), parts => {
    const [first] = parts;
    const last = last_of(parts);
    const text = source_text.slice(first.text_start, last.end);
    return { ...first, text, tag: undefined, is_tag: false, source: undefined, is_kept: last.text === '}', end: last.end };
  });
}

function starts_line({ newlinesBefore, commentsBefore, place, is_kept }) {
  return newlinesBefore > 0 || commentsBefore.length > 0 || place || is_kept;
}

class Places {
  constructor(tokens) {
    this.tokens = tokens;
    this.placed = new Set(); // the positions of the tags that have a place
  }

  code_before(i) {
    do {
      i--;
    } while (i >= 0 && !is_code(this.tokens[i]));
    return this.tokens[i];
  }

  code_after(i) {
    do {
      i++;
    } while (!is_code(this.tokens[i]));
    return i;
  }

  // Whether the code before a tag is a whole rule or declaration.
  is_after_whole(i) {
    if (this.tokens[i].inside.text === '(') {
      return false;
    }
    const before = this.code_before(i);
    return !before || before.is_kept || before.place === 'alone' || ends_whole.has(before.text);
  }

  is_before_closer(i) {
    return ['}', ''].includes(this.tokens[this.code_after(i)].text);
  }

  // Whether each branch ends with a whole rule or declaration. A section that shares its last
  // tag ends with a branch of the section around it, which does.
  holds_whole({ tags, is_shared }) {
    if (!this.is_after_whole(tags[0])) {
      return false;
    }
    const last = last_of(tags);
    if (is_shared || this.is_before_closer(last)) {
      return true;
    }
    return this.is_empty(tags) ? this.ends_line(last) : tags.every(i => this.is_after_whole(i));
  }

  // Whether there is no code between those tags.
  is_empty(tags) {
    return this.code_after(tags[0]) > last_of(tags);
  }

  // Whether what is next gets a line of its own, and does not go on with the tag. A comment
  // does, and so does a tag that has a place.
  ends_line(i) {
    const after = this.code_after(i);
    return !goes_on.has(this.tokens[after].text) && this.tokens.slice(i + 1, after + 1).some(starts_line);
  }

  stands_alone(i) {
    return this.is_after_whole(i) && (this.is_before_closer(i) || this.ends_line(i));
  }

  // A tag that has a place can mean that what is beside it is whole, so this tries again
  // until it finds nothing new.
  find() {
    const tags = find_tags(this.tokens, token => token.is_tag);
    const values = this.tokens.map((token, i) => i).filter(i => this.tokens[i].is_value);
    let count;
    do {
      count = this.placed.size;
      this.place_alone(values);
      tags.forEach(found => this.place_tag(found)); // jshint ignore:line
    } while (this.placed.size > count);
  }

  place_alone(positions) {
    for (const i of positions) {
      if (this.stands_alone(i)) {
        this.set_place(i, 'alone');
      }
    }
  }

  place_tag(found) {
    const { position, section } = found;
    if (is_part(this.tokens, found)) {
      return;
    }
    if (!section) {
      this.place_alone([position]);
    } else if (section.crosses) {
      // Before any of them has a place, since that would count for the next one.
      section.tags.filter(i => this.stands_alone(i)).forEach(i => this.set_place(i, 'alone'));
    } else if (this.holds_whole(section)) {
      section.tags.forEach(i => this.set_place(i, 'section'));
    }
  }

  set_place(i, place) {
    if (!this.placed.has(i)) {
      this.tokens[i].place = place;
      this.placed.add(i);
    }
  }
}

// Returns the tokens with a `place` for each tag that has one.
function place_tags(tokens, source_text) {
  find_brackets(tokens);
  const result = keep_splits(tokens, source_text);
  find_brackets(result);
  new Places(result).find();
  return result;
}

module.exports.place_tags = place_tags;
