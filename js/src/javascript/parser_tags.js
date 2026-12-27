/*jshint esversion: 11, node: true */

// Finds out where templating tags stand in JavaScript, before parser.js reads it. Most
// sections are around whole statements, properties or items, and become blocks. Others
// are part of an expression, or cross brackets.

'use strict';

const { Token } = require('../core/token');
const { TOKEN } = require('./tokenizer');
const { is_on_new_line, looks_like_object, source_text_of } = require('./parser_nodes');

const openers = new Set([TOKEN.START_EXPR, TOKEN.START_BLOCK, TOKEN.START_TEMPLATE_STRING]);
const closers = new Set([TOKEN.END_EXPR, TOKEN.END_BLOCK, TOKEN.END_TEMPLATE_STRING]);
const closer_of = {
  [TOKEN.START_EXPR]: TOKEN.END_EXPR,
  [TOKEN.START_BLOCK]: TOKEN.END_BLOCK,
  [TOKEN.START_TEMPLATE_STRING]: TOKEN.END_TEMPLATE_STRING
};
const operand_ends = new Set([TOKEN.WORD, TOKEN.STRING, TOKEN.TAG, TOKEN.UNKNOWN, ...closers]);
const before_object = new Set([TOKEN.EQUALS, TOKEN.COMMA, TOKEN.START_EXPR, TOKEN.OPERATOR]);
const before_operand = new Set(['return', 'throw', 'yield', 'default']);
const prefix_operators = new Set(['!', '~', '+', '-', '++', '--', '...']);
const postfix_operators = new Set(['!', '++', '--']);
const before_statement = new Set(['else', 'do']);
const line_starters = new Set(['case', 'default', 'var', 'let', 'const', 'return', 'if', 'for', 'while', 'do', 'switch', 'try', 'throw', 'break', 'continue']);
const complete_words = new Set(['break', 'continue', 'return', 'yield']); // on a line of their own
const ends_all = new Set([...closers, TOKEN.EOF]);
const last_of = list => list[list.length - 1];
const joins_operand = new Set([TOKEN.START_EXPR, TOKEN.START_TEMPLATE_STRING]); // after one

// What a bracket holds: 'statement', 'object', 'item' or, in a template string, 'source'.
// Each token gets the one it is in as `inside`.
class Bracket {
  constructor(holds, opener, parent) {
    this.holds = parent && parent.holds === 'source' ? 'source' : holds;
    this.opener = opener;
    this.parent = parent;
    this.label = undefined; // after `case`, how many `?` have no `:` yet
  }

  // The one that a closer closes, if any. In broken code, others in it may be open.
  closed_by({ type }) {
    for (let bracket = this; bracket.parent; bracket = bracket.parent) {
      if (closer_of[bracket.opener.type] === type) {
        return bracket;
      }
      if (bracket.opener.text === '${' || bracket.opener.type === TOKEN.START_TEMPLATE_STRING) {
        return undefined;
      }
    }
    return undefined;
  }
}

// Marks the `:` of `case a:` and `default:` with `ends_label`.
function find_label_end(token, bracket) {
  const { type, text } = token;
  if (type === TOKEN.RESERVED && (text === 'case' || text === 'default')) {
    bracket.label = 0;
  } else if (type === TOKEN.OPERATOR && bracket.label !== undefined) {
    if (text === '?') {
      bracket.label++;
    } else if (text === ':' && bracket.label-- === 0) {
      token.ends_label = true;
      bracket.label = undefined;
    }
  }
}

class BracketFinder {
  constructor(tokens) {
    this.tokens = tokens;
    this.code = tokens.filter(is_code);
    this.before = undefined; // the last token that is code
    this.count = 0; // of those so far
  }

  find() {
    const root = new Bracket('statement');
    let bracket = root;
    for (const token of this.tokens) {
      if (closers.has(token.type)) {
        const closed = bracket.closed_by(token);
        const outside = bracket.holds === 'source' ? bracket : root; // for a stray closer
        bracket = closed ? closed.parent : outside;
      }
      token.inside = bracket;
      if (openers.has(token.type)) {
        bracket = new Bracket(this.holds_of(token), token, bracket);
      } else {
        find_label_end(token, bracket);
      }
      this.note(token);
    }
  }

  note(token) {
    const { holds, opener } = token.inside;
    if (token.type === TOKEN.TAG && opener && holds !== 'source') {
      opener.holds = holds; // for parser.js
    }
    if (is_code(token)) {
      this.before = token;
      this.count++;
    }
  }

  holds_of(token) {
    if (token.type === TOKEN.START_TEMPLATE_STRING || token.text === '${') {
      return 'source';
    }
    if (token.type === TOKEN.START_EXPR) {
      return 'item';
    }
    const { code, count } = this;
    return this.needs_value() || looks_like_object(offset => code[count + offset]) ? 'object' : 'statement';
  }

  needs_value() {
    const { before } = this;
    if (!before || before.ends_label || before.text === '=>') {
      return false;
    }
    return before_object.has(before.type) || (before.type === TOKEN.RESERVED && before_operand.has(before.text));
  }
}

function find_brackets(tokens) {
  new BracketFinder(tokens).find();
}

// Other tags say nothing about the code around them.
function is_code(token) {
  return token.type !== TOKEN.TAG || token.is_operand;
}

function ends_operand({ type, text }) {
  return operand_ends.has(type) || (type === TOKEN.RESERVED && complete_words.has(text)) ||
    (type === TOKEN.OPERATOR && postfix_operators.has(text));
}

// Whether the token can only go on with what is before it.
function never_starts({ type, text }) {
  return type === TOKEN.DOT || type === TOKEN.COMMA || type === TOKEN.EQUALS || type === TOKEN.SEMICOLON ||
    (type === TOKEN.OPERATOR && !prefix_operators.has(text));
}

// Whether the token can start something after an operand.
function may_start(token) {
  return !never_starts(token) && !joins_operand.has(token.type) && !(token.type === TOKEN.OPERATOR && /^[-+]$/.test(token.text));
}

class TagPlaces {
  constructor(tokens) {
    this.tokens = tokens;
    this.count = 0; // of what is known about the tags
    this.positions = new Map(); // of each tag. Those in preserved code have none
    tokens.forEach((token, i) => {
      if (token.tag) {
        this.positions.set(token.tag, i);
      }
    });
  }

  // The place of the last code before one place, but not before another.
  code_before(position, start = 0) {
    do {
      position--;
    } while (position >= start && !is_code(this.tokens[position]));
    return position >= start ? position : -1;
  }

  code_after(position) {
    do {
      position++;
    } while (position < this.tokens.length && !is_code(this.tokens[position]));
    return position;
  }

  has_newline(from, to) {
    return this.tokens.slice(from + 1, to + 1).some(is_on_new_line);
  }

  // Whether what is before the tag there is complete: a statement, property or item.
  is_after_whole(position) {
    const before = this.code_before(position);
    if (before < 0 || this.tokens.slice(before + 1, position).some(token => token.place)) {
      return true;
    }
    const token = this.tokens[before];
    if (openers.has(token.type)) {
      return true;
    }
    const { holds } = this.tokens[position].inside;
    if (this.is_separator(token, holds) || (holds === 'statement' && before_statement.has(token.text))) {
      return true;
    }
    return holds !== 'item' && ends_operand(token) && this.has_newline(before, position);
  }

  // Whether the code after the tag there starts something new.
  is_before_whole(position) {
    const after = this.code_after(position);
    const token = this.tokens[after];
    const { holds } = this.tokens[position].inside;
    if (!token || ends_all.has(token.type) || this.is_before_place(position, after, holds)) {
      return true;
    }
    if (holds === 'item' || token.type === TOKEN.COMMA) {
      return holds !== 'statement' && token.type === TOKEN.COMMA;
    }
    return may_start(token) && (this.has_newline(position, after) || this.ends_statement(position, token));
  }

  // Whether another tag that gets a line of its own comes before the code after it.
  is_before_place(position, after, holds) {
    return this.tokens.slice(position + 1, after + 1).some(({ place, starts_member, tag }) =>
      starts_member || (place && (holds !== 'item' || tag.kind !== 'open')));
  }

  // Whether a statement ends at the tag there, even with no newline before the next.
  ends_statement(position, next) {
    if (this.tokens[position].inside.holds !== 'statement') {
      return false;
    }
    const last = this.tokens[this.code_before(position)];
    return (next.type === TOKEN.RESERVED && line_starters.has(next.text)) || (!!last && last.type === TOKEN.END_BLOCK);
  }

  // Whether the tag there is at the start of a statement or property that it is part of.
  starts_member(position) {
    const { holds } = this.tokens[position].inside;
    const next = this.tokens[this.code_after(position)];
    return (holds === 'statement' || holds === 'object') && !!next && this.is_after_whole(position) &&
      may_start(next);
  }

  is_separator({ type, ends_label }, holds) {
    return type === TOKEN.SEMICOLON || (holds === 'statement' && ends_label) || type === (holds === 'statement' ? TOKEN.END_BLOCK : TOKEN.COMMA);
  }

  // Whether the tag there can have a line of its own.
  stands_alone(position) {
    const { holds } = this.tokens[position].inside;
    return (holds === 'statement' || holds === 'object') && this.is_after_whole(position) && this.is_before_whole(position);
  }

  // The places of the tags of the section that starts there, in order.
  section_tags(position) {
    const { tag } = this.tokens[position];
    const end = this.positions.get(tag.closer);
    const result = [];
    for (let i = position; i <= end; i++) {
      const other = this.tokens[i].tag;
      if (other === tag || i === end || (other && other.opener === tag)) {
        result.push(i);
      }
    }
    return result;
  }

  // Whether a section holds whole statements, properties or items.
  holds_whole(tags) {
    const { inside } = this.tokens[tags[0]];
    if (inside.holds === 'source' || !this.is_after_whole(tags[0])) {
      return false;
    }
    const is_ended = this.is_before_whole(last_of(tags));
    const branches = tags.slice(1).map((end, i) => this.branch(tags[i], end)).filter(branch => !!branch);
    if (!branches.length) {
      return is_ended;
    }
    const joins = this.follows_operand(tags[0]) ? token => !may_start(token) : never_starts;
    return branches.every(({ first, last }) => !joins(first) && (is_ended || this.is_separator(last, inside.holds)));
  }

  // The first and last code between two tags, if any.
  branch(start, end) {
    const last = this.code_before(end, start + 1);
    return last < 0 ? undefined : { first: this.tokens[this.code_after(start)], last: this.tokens[last] };
  }

  // Whether a bracket after the tag there would go with the statement before it.
  follows_operand(position) {
    const before = this.tokens[this.code_before(position)];
    return this.tokens[position].inside.holds === 'statement' && !!before && ends_operand(before) && before.type !== TOKEN.END_BLOCK;
  }

  // Sets the `place` of each tag that is not part of an expression: 'section', if it
  // becomes a block with the others of its section, or 'alone'.
  find() {
    const tags = this.find_tags();
    let count;
    do { // what has a place can mean that what is beside it is complete
      count = this.count;
      tags.forEach(tag => this.place(tag));
    } while (this.count > count);
  }

  // Returns the first tag of each section, and the tags that are in none. The first
  // tag has the `section`: the places of all its tags, and whether it crosses anything.
  find_tags() {
    const result = []; // { position, section, outer }, where outer is a section
    const open = [];
    const in_section = new Set();
    this.tokens.forEach((token, i) => {
      if (token.type !== TOKEN.TAG || in_section.has(i)) {
        return;
      }
      while (open.length && last_of(last_of(open).tags) < i) {
        open.pop();
      }
      const outer = last_of(open);
      const section = this.section_at(i, outer);
      result.push({ position: i, section, outer });
      if (section) {
        section.tags.forEach(tag => in_section.add(tag));
      }
      if (section && !section.crosses) {
        open.push(section);
      }
    });
    return result;
  }

  // The section that starts there, if any, given the one around it.
  section_at(position, outer) {
    const { tag, inside } = this.tokens[position];
    if (!tag || !this.positions.has(tag.closer)) {
      return undefined;
    }
    const tags = this.section_tags(position);
    const crosses_brackets = tags.some(i => this.tokens[i].inside !== inside);
    const crosses_outer = !!outer && outer.tags.some(i => i > position && i < last_of(tags));
    return { tags, crosses: crosses_brackets || crosses_outer };
  }

  place({ position, section, outer }) {
    const token = this.tokens[position];
    if (token.place || this.is_in_expression(token, outer)) {
      return;
    }
    if (!token.starts_member && this.starts_member(position)) {
      token.starts_member = true;
      this.count++;
    }
    const tags = section ? section.tags : [position];
    if (!section || section.crosses) {
      tags.filter(tag => this.stands_alone(tag)).forEach(tag => this.set_place(tag, 'alone'));
    } else if (this.holds_whole(tags)) {
      tags.forEach(tag => this.set_place(tag, 'section'));
    }
  }

  // Whether the section around a tag is part of an expression, so the tag is too.
  is_in_expression(token, outer) {
    const outer_tag = outer && this.tokens[outer.tags[0]];
    return !!outer && !outer_tag.place && outer_tag.inside === token.inside;
  }

  set_place(position, place) {
    if (!this.tokens[position].place) {
      this.tokens[position].place = place;
      this.count++;
    }
  }
}

function merge(type, tokens) {
  const [first, ...rest] = tokens;
  const result = new Token(type, first.text + rest.map(token => source_text_of(token)).join(''), first.newlines, first.whitespace_before);
  result.comments_before = first.comments_before;
  return result;
}

// If the section that starts there is only around a comma, such as
// `{% if not forloop.last %},{% endif %}`: the place of its last tag.
function end_of_comma(tokens, start) {
  const { tag } = tokens[start];
  if (!tag || !tag.closer) {
    return undefined;
  }
  let end = start + 1;
  let commas = 0;
  while (tokens[end].type === TOKEN.COMMA || (tokens[end].tag && tokens[end].tag.opener === tag)) {
    commas += tokens[end].type === TOKEN.COMMA ? 1 : 0;
    end++;
  }
  return commas === 1 && tokens[end].tag === tag.closer ? end : undefined;
}

// Counts the brackets that are open, going by the first branch of each section.
class SplitReader {
  constructor(first_closer) {
    this.first_closer = first_closer;
    this.depth = 0;
    this.open = []; // the last tag of each section around the token
    this.skipped = undefined; // the one of a section that is past its first branch
  }

  // Returns false if the brackets cannot match.
  read({ type, tag }) {
    if (tag) {
      return this.read_tag(tag);
    }
    if (!this.skipped) {
      this.depth += openers.has(type) ? 1 : closers.has(type) ? -1 : 0;
    }
    return this.depth >= 0;
  }

  read_tag(tag) {
    if (tag.closer) {
      this.open.push(tag.closer);
    } else if (tag === last_of(this.open)) {
      this.open.pop();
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
  if (!tag || !tag.closer || inside.holds === 'source') {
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
// there is one.
function end_of_split(tokens, start) {
  if (!splits_brackets(tokens, start)) {
    return undefined;
  }
  const reader = new SplitReader(tokens[start].tag.closer);
  for (let i = start; tokens[i].type !== TOKEN.EOF && reader.read(tokens[i]); i++) {
    if (!reader.depth && !reader.open.length) {
      return i;
    }
  }
  return undefined;
}

// Makes one token of the given type from the tokens between each place and the one that
// find_end(tokens, place) returns for it, if any.
function merge_parts(tokens, type, find_end) {
  const result = [];
  for (let i = 0; i < tokens.length; i++) {
    const end = find_end(tokens, i);
    result.push(end ? merge(type, tokens.slice(i, end + 1)) : tokens[i]);
    i = end || i;
  }
  return result;
}

// Returns the tokens that parser.js reads, with a `place` for each tag that has one.
function place_tags(tokens) {
  find_brackets(tokens);
  const result = merge_parts(merge_parts(tokens, TOKEN.WORD, end_of_split), TOKEN.COMMA, end_of_comma);
  find_brackets(result);
  new TagPlaces(result).find();
  return result;
}

module.exports = { place_tags };
