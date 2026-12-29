/*jshint esversion: 11, node: true */

// Builds a tree of blocks and tokens from CSS, and from simple Less and Sass, for
// layout/index.ts. It accepts broken and incomplete code, and every token and comment ends
// up in the tree.

'use strict';

const { make_block } = require('../layout/nodes');
const { is_tag_of } = require('../layout/sections');

// These get no space on either side.
const attribute_operators = new Set(['=', '~=', '|=', '^=', '$=', '*=']);
const combinators = new Set(['>', '+', '~']);

// At-rules whose prelude is like a selector, since their block holds more rules or declarations.
const nested_at_rules = new Set(['@page', '@font-face', '@keyframes', '@media', '@supports', '@document']);
const conditional = new Set(['@media', '@supports', '@document']);
const grids = new Set(['grid', 'grid-template', 'grid-template-areas']);

const rule_kinds = new Set(['css.rule', 'css.ruleAfterTag', 'css.conditionalRule', 'css.section.rules', 'css.kept']);
const paren_depths = { '(': 1, ')': -1 };
const bracket_depths = { '[': 1, ']': -1 };
const ends_brackets = new Set(['{', '}', ';']); // even if they are open

const last_of = list => list[list.length - 1];
const is_middle = ({ tag }) => tag.kind === 'middle';

function set_newline(piece) {
  piece.newlinesBefore = piece.newlinesBefore || 1;
}

// The current beautifier gives every block comment its own line, and any comment that
// follows a brace.
function separate_comments(tokens) {
  let before = '';
  for (const token of tokens) {
    const { commentsBefore, text } = token;
    let needs_newline = before === '{' || before === '}';
    for (const comment of commentsBefore) {
      const is_block = !comment.toEndOfLine;
      if (is_block || needs_newline) {
        set_newline(comment);
      }
      needs_newline = is_block;
    }
    if (commentsBefore.length && needs_newline && text) { // not at the end of the input
      set_newline(token);
    }
    before = text;
  }
}

// Reads the parts of a selector, of the start of an at-rule, of a declaration, or of an item
// in parentheses.
class PartReader {
  constructor(parser, context) {
    this.parser = parser;
    this.context = context;
    this.nodes = [];
    this.in_value = false; // after the colon of a declaration
    this.is_glued = false; // to the operator of an attribute
  }

  read() {
    while (!this.at_end()) {
      this.read_part(this.parser.current);
    }
    return this.nodes;
  }

  at_end() {
    const { parser } = this;
    return parser.at_statement_end() || (this.context === 'item' && parser.at(')', ','));
  }

  read_part({ text, is_tag }) {
    if (is_tag) {
      this.add_tag();
    } else if (text === ',') {
      this.nodes.push(this.parser.take_comma());
      this.is_glued = false;
    } else if (this.is_colon(text)) {
      this.add_separator('colon');
      this.in_value = true;
    } else if (combinators.has(text) && this.context !== 'item' && !this.in_value) {
      this.add_combinator();
    } else if (attribute_operators.has(text)) {
      this.nodes.push(this.parser.take({ spaceBefore: 'avoid' }));
      this.is_glued = true;
    } else {
      this.add_word(text);
    }
  }

  // Whether this ends the name in a declaration. The one in `&:hover` does not.
  is_colon(text) {
    return text === ':' && this.context === 'declaration' && !this.in_value && this.parser.text_before() !== '&';
  }

  add_separator(kind) {
    this.nodes.push(this.parser.take({ role: 'separator', kind }));
  }

  // In `a, > b`, one that follows a comma is not between two things, but starts a selector.
  add_combinator() {
    if (this.follows_comma()) {
      this.nodes.push(make_block('css.firstCombinator', [this.parser.take({ spaceBefore: 'avoid' })]));
    } else {
      this.add_separator('combinator');
    }
  }

  follows_comma() {
    const before = last_of(this.nodes);
    return !!before && before.kind === 'comma';
  }

  add_tag() {
    const before = last_of(this.nodes);
    this.add_separator('tag');
    if (before && before.kind === 'colon') {
      last_of(this.nodes).spaceBefore = 'prefer';
    }
    this.is_glued = false;
  }

  add_word(text) {
    const space_before = this.is_spaced(text) && !this.is_glued ? 'prefer' : 'avoid';
    const { parser, nodes } = this;
    // The parentheses of a Sass map: `$name: (key: value, ...)`
    const is_map = this.in_value && this.starts_with('$');
    nodes.push(text === '(' ? parser.parens(space_before, is_map ? 'css.map' : 'css.parens') : parser.take({ spaceBefore: space_before }));
    this.is_glued = false;
  }

  is_spaced(text) {
    const { current, previous } = this.parser;
    return current.spaceBefore === 'prefer' || (text === '!' && !(previous && previous.is_tag)) || this.is_default();
  }

  // The value in `@name: value` as a parameter.
  is_default() {
    return this.context === 'item' && this.starts_with('@') && this.nodes[1].text === ':';
  }

  // Whether there is a name with that sign, and one thing after it.
  starts_with(sign) {
    const { length, 0: first } = this.nodes;
    return length === 2 && !!first.text && first.text.startsWith(sign);
  }
}

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.position = 0;
    this.brackets = 0; // the square brackets that are open in the statement
  }

  get current() {
    return this.tokens[this.position];
  }

  get previous() {
    return this.tokens[this.position - 1];
  }

  text_before() {
    return this.previous && this.previous.text;
  }

  at(...texts) {
    return texts.includes(this.current.text);
  }

  // Where no statement goes on: at a brace, a `;`, or something that has a line of its own.
  at_statement_end() {
    const { place, is_kept } = this.current;
    return this.at('{', '}', ';', '') || !!place || is_kept;
  }

  // At a tag that ends a branch of a section.
  at_section_end() {
    const { place, tag } = this.current;
    return place === 'section' && tag.kind !== 'open';
  }

  take(changes) {
    const token = Object.assign(this.current, changes);
    this.position++;
    this.brackets = ends_brackets.has(token.text) ? 0 : Math.max(this.brackets + (bracket_depths[token.text] || 0), 0);
    return token;
  }

  // In square brackets, a space can mean something: `[a,b]` can be one Tailwind class.
  take_comma() {
    return this.take({ role: 'separator', kind: this.brackets ? 'bracketComma' : 'comma' });
  }

  read(context) {
    return new PartReader(this, context).read();
  }

  root() {
    const children = this.statements();
    while (this.current.text) { // a stray `}`
      children.push(this.take(), ...this.statements());
    }
    children.push(this.take({ role: 'close', spaceBefore: 'avoid' }));
    return make_block('root', children);
  }

  // Up to the end of the block, or of the branch of a section.
  statements() {
    const nodes = [];
    while (!this.at('}', '') && !this.at_section_end()) {
      const node = this.current.place ? this.placed_tag() : this.statement();
      const before = last_of(nodes);
      if (before && before.kind === 'css.tag' && node.kind === 'css.rule') {
        node.kind = 'css.ruleAfterTag';
      }
      nodes.push(node);
    }
    return nodes;
  }

  placed_tag() {
    return this.current.place === 'section' ? this.section() : make_block('css.tag', [this.lone_tag()]);
  }

  // It stays beside the code that it was beside, but not beside what starts a block.
  lone_tag() {
    const { newlinesBefore, commentsBefore } = this.current;
    const is_beside = !this.is_first() && !newlinesBefore && !commentsBefore.length;
    return this.take({ wrapBefore: is_beside ? 'forbid' : undefined });
  }

  // Whether nothing is before this in its block or its branch.
  is_first() {
    const { previous } = this;
    return !previous || previous.text === '{' || (previous.place === 'section' && previous.tag.kind !== 'close');
  }

  section() {
    const opener = this.current.tag;
    const is_own = () => this.at_section_end() && is_tag_of(opener, this.current.tag); // and not of a section around it
    const children = [this.take({ role: 'open' }), ...this.statements()];
    while (is_own() && is_middle(this.current)) {
      children.push(this.take({ role: 'separator', kind: 'section.middle' }), ...this.statements());
    }
    if (is_own()) {
      children.push(this.take({ role: 'close' }));
    }
    return make_block(children.some(({ kind }) => rule_kinds.has(kind)) ? 'css.section.rules' : 'css.section', children);
  }

  statement() {
    if (this.current.is_kept) {
      return make_block('css.kept', [this.take()]);
    }
    return this.opens_block() ? this.rule() : this.declaration();
  }

  // Looks ahead to see whether a statement ends with a block, and not with a semicolon.
  opens_block() {
    let depth = 0;
    for (let i = this.position; !this.ends_lookahead(i); i++) {
      const { text } = this.tokens[i];
      depth = Math.max(depth + (paren_depths[text] || 0), 0);
      if (!depth && ['{', ';', '}'].includes(text)) {
        return text === '{';
      }
    }
    return false;
  }

  ends_lookahead(i) {
    const { text, place, is_kept } = this.tokens[i];
    return !text || !!place || is_kept;
  }

  rule() {
    const { text } = this.current;
    const at_context = nested_at_rules.has(text) ? 'query' : 'atPrelude';
    const context = text.startsWith('@') ? at_context : 'selectors';
    const parts = this.read(context);
    const children = parts.length ? [make_block(`css.${context}`, parts)] : [];
    if (this.at('{')) {
      children.push(this.block());
    }
    return make_block(conditional.has(text) ? 'css.conditionalRule' : 'css.rule', children);
  }

  // A declaration, or an at-rule without a block.
  declaration() {
    const { text } = this.current;
    const context = !text.startsWith('@') || this.tokens[this.position + 1].text === ':' ? 'declaration' : 'atPrelude';
    const children = this.read(context);
    if (this.at(';')) {
      const ends_line = this.previous && this.previous.wrapAfter;
      children.push(this.take({ spaceBefore: 'avoid', wrapBefore: ends_line ? undefined : 'forbid' }));
    }
    return make_block(grids.has(text) ? 'css.gridDeclaration' : `css.${context}`, children);
  }

  block() {
    const children = [this.take({ role: 'open' }), ...this.statements()];
    if (this.at('}')) {
      children.push(this.take({ role: 'close', spaceBefore: 'avoid' }));
    }
    return make_block('css.block', children);
  }

  parens(space_before, kind) {
    const children = [this.take({ role: 'open', spaceBefore: space_before })];
    while (!this.at(')', '}', '')) {
      children.push(...this.item());
    }
    if (this.at(')')) {
      children.push(this.take({ role: 'close', spaceBefore: 'avoid' }));
    }
    return make_block(kind, children);
  }

  // Up to the separator after it. A block in parentheses is a detached ruleset of Less.
  item() {
    const nodes = this.at('{') ? [this.block()] : [];
    const parts = this.read('item');
    if (parts.length) {
      nodes.push(make_block('css.item', parts));
    }
    if (this.at(',', ';')) {
      nodes.push(this.take_comma());
    }
    return nodes.length ? nodes : [this.take()]; // source that is kept
  }
}

// `tokens` is what layout_tokenizer.js returns.
function parse(tokens) {
  separate_comments(tokens);
  const root = new Parser(tokens).root();
  tokens.filter(({ source }) => source).forEach(token => { token.text = token.source; });
  return root;
}

module.exports.parse = parse;
