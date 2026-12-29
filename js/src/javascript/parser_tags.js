/*jshint esversion: 11, node: true */

// Finds out where templating tags stand in JavaScript, before parser.js reads it. Most
// sections are around whole statements, properties or items, and become blocks. Others
// are part of an expression, or cross brackets.

'use strict';

const { Token } = require('../core/token');
const { code_after, end_of_split, find_tags, is_part, merge_parts } = require('../layout/section_tokens');
const { own_closer } = require('../layout/sections');
const { TOKEN } = require('./tokenizer');
const { is_on_new_line, is_word, looks_like_object, never_starts, source_text_of } = require('./parser_nodes');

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
const postfix_operators = new Set(['!', '++', '--']);
const case_words = new Set(['case', 'default']);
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
    this.is_case = false; // after `case` or `default`, up to the `:`
    this.ternaries = 0; // how many `?` have no `:` yet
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

  // Marks the `:` of each label in it, given its tokens in order and the code before each.
  // `label` is 'case' for `case a:` and `default:`, and otherwise 'name'.
  find_label(token, before) {
    const { type, text } = token;
    if (this.holds !== 'statement') {
      return;
    }
    if (type === TOKEN.RESERVED && case_words.has(text)) {
      this.is_case = true;
      this.ternaries = 0;
    } else if (type === TOKEN.OPERATOR && text === '?') {
      this.ternaries++;
    } else if (type === TOKEN.OPERATOR && text === ':') {
      this.read_colon(token, before);
    }
  }

  read_colon(token, before) {
    if (this.ternaries) {
      this.ternaries--;
    } else if (this.is_case || (before && is_word(before))) {
      token.label = this.is_case ? 'case' : 'name';
      this.is_case = false;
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
        // The code after a stray one is in no brackets, unless parser.js reads it as an operand.
        const outside = bracket.holds === 'source' || token.type === TOKEN.END_TEMPLATE_STRING ? bracket : root;
        bracket = closed ? closed.parent : outside;
      }
      token.inside = bracket;
      if (openers.has(token.type)) {
        bracket = new Bracket(this.holds_of(token), token, bracket);
      } else {
        bracket.find_label(token, this.before);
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
    if (!before || before.label || before.text === '=>') {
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

// Whether the token can start something after an operand.
function may_start(token) {
  return !never_starts(token) && !joins_operand.has(token.type) && !(token.type === TOKEN.OPERATOR && /^[-+]$/.test(token.text));
}

class TagPlaces {
  constructor(tokens) {
    this.tokens = tokens;
    this.count = 0; // of what is known about the tags
  }

  // The place of the last code before one place, but not before another.
  code_before(position, start = 0) {
    do {
      position--;
    } while (position >= start && !is_code(this.tokens[position]));
    return position >= start ? position : -1;
  }

  code_after(position) {
    return code_after(this.tokens, position, is_code);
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
    if (ends_all.has(token.type) || this.is_before_place(position, after, holds)) {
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
    return (holds === 'statement' || holds === 'object') && this.is_after_whole(position) && may_start(next);
  }

  is_separator({ type, label }, holds) {
    return type === TOKEN.SEMICOLON || label === 'case' || type === (holds === 'statement' ? TOKEN.END_BLOCK : TOKEN.COMMA);
  }

  // Whether the tag there can have a line of its own.
  stands_alone(position) {
    const { holds } = this.tokens[position].inside;
    return (holds === 'statement' || holds === 'object') && this.is_after_whole(position) && this.is_before_whole(position);
  }

  // Whether a section holds whole statements, properties or items. One that shares its last tag
  // ends with a branch of the section around it, which does.
  holds_whole({ tags, is_shared }) {
    const { inside } = this.tokens[tags[0]];
    if (inside.holds === 'source' || !this.is_after_whole(tags[0])) {
      return false;
    }
    const is_ended = is_shared || this.is_before_whole(last_of(tags));
    const branches = tags.slice(1).map((end, i) => this.branch(tags[i], end)).filter(branch => !!branch);
    if (!branches.length) {
      return is_ended;
    }
    const joins = this.follows_operand(tags[0]) ? token => !may_start(token) : never_starts;
    return branches.every(({ first, last }) => !joins(first) && (is_ended || this.is_separator(last, inside.holds)));
  }

  // The first and last code between two tags, if any.
  branch(start, end) {
    const last = this.code_before(end, start);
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
    const tags = find_tags(this.tokens, token => token.type === TOKEN.TAG);
    let count;
    do { // what has a place can mean that what is beside it is complete
      count = this.count;
      tags.forEach(tag => this.place(tag));
    } while (this.count > count);
  }

  place(found) {
    const { position, section } = found;
    const token = this.tokens[position];
    if (token.place || is_part(this.tokens, found)) {
      return;
    }
    if (!token.starts_member && this.starts_member(position)) {
      token.starts_member = true;
      this.count++;
    }
    const tags = section ? section.tags : [position];
    if (!section || section.crosses) {
      tags.filter(tag => this.stands_alone(tag)).forEach(tag => this.set_place(tag, 'alone'));
    } else if (this.holds_whole(section)) {
      tags.forEach(tag => this.set_place(tag, 'section'));
    }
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
  const closer = own_closer(tag);
  if (!closer) {
    return undefined;
  }
  let end = start + 1;
  let commas = 0;
  while (tokens[end].tag !== closer) {
    if (tokens[end].type === TOKEN.COMMA) {
      commas++;
    } else if (!tokens[end].tag || tokens[end].tag.opener !== tag) {
      return undefined;
    }
    end++;
  }
  return commas === 1 ? end : undefined;
}

// For a section that opens brackets in each branch: where those close again. In a
// template string, the source stays in any case.
function end_of_kept(tokens, start) {
  const depth_change = ({ type }) => openers.has(type) ? 1 : closers.has(type) ? -1 : 0;
  return tokens[start].inside.holds === 'source' ? undefined : end_of_split(tokens, start, depth_change);
}

const merge_as = type => tokens => merge(type, tokens);

// Returns the tokens that parser.js reads, with a `place` for each tag that has one.
function place_tags(tokens) {
  find_brackets(tokens);
  const result = merge_parts(merge_parts(tokens, end_of_kept, merge_as(TOKEN.WORD)), end_of_comma, merge_as(TOKEN.COMMA));
  find_brackets(result);
  new TagPlaces(result).find();
  return result;
}

module.exports = { place_tags };
