/*jshint esversion: 11, node: true */

// Reads one expression for parser.js, which reads the brackets, braces and
// template strings in it.

'use strict';

const { TOKEN, positionable_operators } = require('./tokenizer');
const { is_on_new_line, is_word, never_starts, prefix_operators } = require('./parser_nodes');

const positionable = new Set(positionable_operators);
const postfix_operators = new Set(['!', '++', '--']);
const starts_operand = new Set(['!', '~', '++', '--']); // on a new line
const word_operators = new Set(['in', 'of', 'instanceof', 'as']);
const restricted = new Set(['async', 'break', 'continue', 'return', 'throw', 'yield']);
const line_starters = new Set(['var', 'let', 'const', 'return', 'if', 'for', 'while', 'do', 'switch', 'try', 'throw', 'break', 'continue']);
const module_words = new Set(['import', 'export']);
const before_specifiers = new Set(['import', 'export', 'type', ',']);
const declarations = new Set(['var', 'let', 'const']);
const body_words = new Set(['function', 'class', 'try', 'async', 'export']);
const call_words = new Set(['do', 'function', 'typeof', 'super', 'import']);
const value_words = new Set(['this', 'null', 'true', 'false', 'super']);
const name_words = new Set(['get', 'set', 'as', 'from']); // reserved in some places only
const before_star = new Set(['', 'function', 'yield', '.']);
const generator_words = new Set(['function', 'yield']);
const function_words = new Set(['function', 'async']);
const before_property = new Set(['{', ',']);
const never_continues = new Set([TOKEN.OPERATOR, TOKEN.DOT, TOKEN.COMMA, TOKEN.EQUALS, TOKEN.START_EXPR]);

// Whether the token can go on with an operand on the line above.
function continues_operand(token) {
  if (never_continues.has(token.type)) {
    return !starts_operand.has(token.text);
  }
  return word_operators.has(token.text) || token.type === TOKEN.START_BLOCK;
}

// Whether the token starts a statement after one of the `restricted` words, which may need
// nothing after them. A `*` can start a method of a class.
function starts_after_restricted(token) {
  return is_on_new_line(token) && (!never_starts(token) || token.text === '*');
}

function never_starts_item(token) {
  return token.type === TOKEN.COMMA || token.type === TOKEN.EOF ||
    (token.type === TOKEN.OPERATOR && !prefix_operators.has(token.text));
}

// A flat run of operands and operators. The whole run gets one indent, whatever
// the precedence, so there is nothing to gain from nesting.
//
// The context is 'statement', 'member' (of a class), 'property' (of an object),
// 'case', or 'item' (in brackets, of the given kind).
class Expression {
  constructor(parser, context, list_kind) {
    this.parser = parser;
    this.context = context;
    this.list_kind = list_kind;
    this.start = parser.position;
    const first = parser.current.text;
    this.is_statement = context === 'statement' || context === 'member';
    this.is_declaration = this.is_statement && declarations.has(first);
    this.is_module = module_words.has(first);
    this.has_body = context === 'member' || body_words.has(first);

    this.nodes = [];
    this.previous = undefined; // the last token read, and its text
    this.last = '';
    this.after_restricted = false; // `previous` is one of those words
    this.is_operand = false; // whether `previous` ends an operand
    this.glued = false; // no space after `previous`
    this.label_end = -1; // where a `:` that is not part of `?:` ended
    this.colon_end = -1; // where a `:` ended that the `{` after it can leave once it wraps
    this.ternary_depth = 0;
    this.assigned = false; // since the last comma
    this.is_class = false; // the next `{` starts the body of a class
    this.needs_body = false; // after `function` or `class`, until the `{`
    this.is_method = false; // after `name() {}`, if in an object
    this.sections = undefined; // for each one around the current token, the state before it
  }

  // Returns the nodes, or a generator that does: see run_nested.
  read() {
    const nested = this.read_flat();
    return nested ? this.read_nested(nested) : this.finish();
  }

  * read_nested(nested) {
    while (nested) {
      this.push(yield nested, true);
      this.note_previous();
      nested = this.read_flat();
    }
    return this.finish();
  }

  // Reads up to the end, or up to brackets, braces or a template string. Returns the
  // generator that reads those.
  read_flat() {
    const parser = this.parser;
    while (!parser.at_closer() && !this.ends_before(parser.current)) {
      const nested = this.add(parser.current);
      if (nested) {
        return nested;
      }
      this.note_previous();
    }
    return undefined;
  }

  note_previous() {
    const token = this.parser.tokens[this.parser.position - 1];
    if (token.type === TOKEN.TAG && !token.is_operand) {
      return;
    }
    this.previous = token;
    this.last = this.previous.text;
    this.after_restricted = this.previous.type === TOKEN.RESERVED && restricted.has(this.last);
  }

  finish() {
    const last = this.nodes[this.nodes.length - 1];
    if (this.ends_preserved(this.parser.current)) {
      last.wrapAfter = 'require';
    } else if (last && last.text === ':') { // a label with nothing after it, in broken code
      last.wrapAfter = undefined;
    }
    return this.nodes;
  }

  // Where it ends

  ends_before(token) {
    switch (token.type) {
      case TOKEN.TAG:
        return this.ends_before_tag(token);
      case TOKEN.SEMICOLON:
        return true;
      case TOKEN.COMMA:
        return !this.is_statement || this.ends_without_separator(token);
      case TOKEN.OPERATOR:
        return this.ends_case(token) || this.ends_without_separator(token);
    }
    return this.ends_without_separator(token);
  }

  ends_before_tag(token) {
    return !!token.place || (!!token.starts_member && !!this.previous) || (token.is_operand && this.ends_without_separator(token));
  }

  // At the `:` of `case a:`.
  ends_case(token) {
    return this.context === 'case' && token.text === ':' && this.ternary_depth === 0 && this.nodes.length > 0;
  }

  ends_without_separator(token) {
    if (!this.previous || !(this.is_statement || this.context === 'property')) {
      return this.ends_preserved(token);
    }
    if (token.type === TOKEN.UNKNOWN || this.previous.type === TOKEN.UNKNOWN) {
      return true;
    }
    return this.is_statement ? this.ends_statement(token) || this.ends_at_bracket(token) : this.ends_property(token);
  }

  // At the end of the line after code between `beautify preserve` comments, in
  // brackets. It may hold any number of items, so what comes next is a new one.
  ends_preserved(token) {
    return this.context === 'item' && !!this.previous && !!this.previous.directives &&
      is_on_new_line(token) && !never_starts_item(token);
  }

  ends_property(token) {
    const { type, newlines } = token;
    if (this.previous.type === TOKEN.END_BLOCK && (this.is_method || newlines) && !never_continues.has(type)) {
      return true;
    }
    // Without a `,`, as in QML.
    return this.is_operand && newlines > 0 && is_word(token) && !word_operators.has(token.text);
  }

  // Semicolons are optional, so a newline may end a statement.
  ends_statement(token) {
    if (this.parser.at_word('else') || this.parser.at_default_label()) {
      return true;
    }
    if (this.after_restricted) {
      return starts_after_restricted(token);
    }
    const on_new_line = is_on_new_line(token);
    if (this.previous.type === TOKEN.END_BLOCK) {
      return this.ends_after_brace(token, on_new_line);
    }
    if (this.starts_statement(token)) {
      return on_new_line || !this.is_qml_property();
    }
    return this.is_operand && on_new_line && !continues_operand(token);
  }

  ends_after_brace(token, on_new_line) {
    if (token.text === 'from') {
      return false;
    }
    if (this.has_body) {
      return token.type !== TOKEN.START_EXPR || on_new_line;
    }
    return !continues_operand(token);
  }

  starts_statement(token) {
    return this.is_operand && token.type === TOKEN.RESERVED && line_starters.has(token.text) && this.last !== 'declare';
  }

  // `property var x`
  is_qml_property() {
    const before = this.parser.tokens[this.parser.position - 2];
    return this.last === 'property' && !(before && before.type === TOKEN.DOT);
  }

  // Without a `;`, in `let a\n[b] = c` and `a = b()\n{ ... }`.
  ends_at_bracket(token) {
    if (!token.newlines || !this.is_operand || this.has_body) {
      return false;
    }
    if (token.text === '[') {
      return this.is_declaration && !this.assigned;
    }
    return token.type === TOKEN.START_BLOCK && this.previous.type === TOKEN.END_EXPR && this.assigned && !this.needs_body;
  }

  // What it holds

  push(node, is_operand, glued = false) {
    this.nodes.push(node);
    this.is_operand = is_operand;
    this.glued = glued;
  }

  // Adds the token, or returns a generator that reads the node which starts with it.
  add(token) {
    switch (token.type) {
      case TOKEN.TAG:
        return this.add_tag(token);
      case TOKEN.COMMA:
        return this.add_comma();
      case TOKEN.EQUALS:
        return this.add_equals();
      case TOKEN.DOT:
        return this.add_dot();
      case TOKEN.OPERATOR:
        return this.add_operator(token);
      case TOKEN.START_BLOCK:
        return this.braces();
      case TOKEN.START_EXPR:
        return this.brackets(token);
      case TOKEN.START_TEMPLATE_STRING:
        return this.template(token);
    }
    return this.add_operand(token);
  }

  // A tag that is part of the expression. Its spaces stay as they were.
  add_section_tag(token) {
    const starts_value = !this.parser.follows_tag() && !!this.previous && this.previous.type === TOKEN.EQUALS;
    const node = this.parser.take_tag('separator', 'tag');
    if (starts_value) {
      node.spaceBefore = 'prefer';
    }
    node.wrapBefore = this.after_restricted && is_on_new_line(token) ? 'require' : this.wrap_before();
    this.nodes.push(node);
    this.glued = false;
    this.follow_section(token.tag);
  }

  // The code after a tag follows what is before it, but each branch follows what is
  // before the section.
  follow_section(tag) {
    if (!tag) {
      return;
    }
    this.sections = this.sections || [];
    const section = this.sections[this.sections.length - 1];
    if (tag.closer) {
      const { previous, last, is_operand, after_restricted, ternary_depth } = this;
      this.sections.push({ closer: tag.closer, before: { previous, last, is_operand, after_restricted, ternary_depth } });
    } else if (section && tag === section.closer) {
      this.sections.pop();
    } else if (section && tag.opener && tag.opener.closer === section.closer) {
      Object.assign(this, section.before);
    }
  }

  add_tag(token) {
    return token.is_operand ? this.add_value_tag() : this.add_section_tag(token);
  }

  // Such as `{% url "a" %}`. It may be only a part of a name.
  add_value_tag() {
    const spaced = this.is_operand ? this.parser.is_spaced() : !this.glued;
    this.push(this.parser.take(spaced, this.wrap_before()), true);
  }

  add_comma() {
    const parser = this.parser;
    const follows_tag = parser.follows_tag();
    const comma = parser.take(false, undefined, 'separator', this.is_declaration && this.assigned ? 'declaration' : 'comma');
    if (follows_tag) {
      comma.newlinesBefore = 0; // it would go before the tag
    }
    if (parser.options.comma_first && parser.at_word('function')) {
      comma.wrapBefore = 'require';
    }
    this.push(comma, false);
    this.assigned = false;
  }

  add_equals() {
    const equals = this.parser.take(true, undefined, 'separator', 'assign');
    equals.newlinesBefore = 0;
    this.push(equals, false);
    this.assigned = true;
  }

  add_dot() {
    const dot = this.parser.take(false, undefined, 'separator', this.last === ')' ? 'callDot' : 'dot');
    // `1 .toFixed()` needs its space: `1.` is a complete number. In a template,
    // the space is part of the token.
    if (/^\d+$/.test(this.last) && !this.parser.in_template) {
      dot.spaceBefore = 'require';
    }
    this.push(dot, false);
  }

  add_operator(token) {
    const { text } = token;
    if (text === '::') {
      this.push(this.parser.take(false, 'forbid'), false, true);
    } else if (!this.is_operand && this.is_prefix(text)) {
      this.add_prefix(text);
    } else if (this.is_operand && postfix_operators.has(text)) {
      this.add_postfix(token);
    } else if (text === ':' && this.ternary_depth === 0) {
      this.add_colon();
    } else {
      this.add_infix(text);
    }
  }

  // After what looks like an operand. A `!` is TypeScript's `b!`, or starts another
  // operand, as in `void !a` and `for await (a of b) !c`.
  add_postfix(token) {
    const spaced = token.newlines > 0 || token.whitespace_before !== '';
    if (token.text === '!' && (this.last === 'void' || (spaced && !never_starts_item(this.parser.peek(1))))) {
      this.push(this.parser.take(spaced), false, true);
    } else {
      this.push(this.parser.take(false, 'forbid'), true);
    }
  }

  // When no operand is before it.
  is_prefix(text) {
    return prefix_operators.has(text) || !this.nodes.length || (text === '*' && before_star.has(this.last));
  }

  add_prefix(text) {
    if (text === '*' && before_star.has(this.last)) { // a generator, or `import a.*`
      this.push(this.parser.take(!this.previous, this.previous && 'forbid'), false, this.glued);
      return;
    }
    const joins = /^[-+]/.test(text) && /^[-+]/.test(this.last); // `- -a` is not `--a`
    this.push(this.parser.take(!this.glued || joins, this.wrap_before()), false, prefix_operators.has(text));
  }

  add_colon() {
    const parser = this.parser;
    // Only the one after the name of a property counts as a separator.
    const ends_name = this.context === 'property' && this.nodes.length === 1;
    const colon = ends_name ? parser.take(false, 'forbid', 'separator', 'colon') : parser.take(false, 'forbid');
    if (parser.at_text('{') && parser.options.brace_style === 'expand') {
      this.colon_end = parser.position; // it only stays beside the colon if it is on one line
    } else if (!never_starts_item(parser.current)) {
      colon.wrapAfter = 'forbid';
    }
    if (this.is_statement) {
      this.label_end = parser.position;
    }
    this.push(colon, false);
  }

  add_infix(text) {
    const starts_branch = this.parser.follows_tag() && is_on_new_line(this.parser.current);
    let kind = positionable.has(text) ? 'operator' : 'otherOperator';
    if (text === '?') {
      this.ternary_depth++;
    } else if (text === ':') {
      this.ternary_depth--;
      kind = 'operator';
    } else if (text === '=>') {
      kind = 'arrow';
    }
    // On a new line after `async`, a `*` would start another member or statement.
    const wrap_before = text === '*' ? this.wrap_before() : undefined;
    // After a tag, it stays on its line whatever `operator_position` says.
    this.push(this.parser.take(true, wrap_before, 'separator', starts_branch ? 'tag' : kind), false);
  }

  braces() {
    const kind = !this.is_class && this.is_object() ? 'object' : 'block';
    const must_stay = this.must_stay();
    const stays = must_stay || this.stays_if_wrapped();
    const stays_if_inline = must_stay || this.colon_end === this.parser.position;
    this.needs_body = false;
    this.is_method = this.last === ')';
    const has_specifiers = this.is_module && before_specifiers.has(this.last);
    const braces = this.parser.brace(kind, stays, stays_if_inline, this.is_class);
    this.is_class = false;
    return has_specifiers ? this.specifiers(braces) : braces;
  }

  // The names in `import { a }`, given what reads its braces.
  * specifiers(braces) {
    const node = yield braces;
    node.children.filter(child => child.kind === 'statement').forEach(child => {
      child.kind = 'specifiers';
    });
    return node;
  }

  is_object() {
    const { holds } = this.parser.current; // see parser_tags.js
    if (holds) {
      return holds === 'object';
    }
    return this.parser.looks_like_object() ||
      (!this.is_operand && this.last !== '=>' && this.label_end !== this.parser.position && this.needs_operand());
  }

  // Whether what is before it needs a value here.
  needs_operand() {
    return !this.previous || this.after_restricted || this.last === 'default' ||
      this.previous.type === TOKEN.EQUALS || this.previous.type === TOKEN.OPERATOR;
  }

  // `{` stays beside these even when braces are expanded.
  must_stay() {
    return this.after_restricted || (!!this.previous && this.previous.type === TOKEN.EQUALS);
  }

  // Whether `{` stays beside what is before it if there is a wrap inside the braces.
  stays_if_wrapped() {
    const may_stay = this.previous ? this.last === '=>' : this.context === 'item' && !this.is_own_row();
    return may_stay && this.parser.is_collapsed();
  }

  // For a `{` that starts an item: whether it can get a line of its own.
  is_own_row() {
    const parser = this.parser;
    const before = parser.tokens[this.start - 1];
    return !!before.directives || // see ends_preserved
      before.type === TOKEN.TAG || (before.type === TOKEN.COMMA && (this.list_kind === 'array' || parser.current.comments_before));
  }

  brackets(token) {
    const { text } = token;
    const follows = this.is_operand || this.is_called(text);
    const spaced = (text === '(' && this.space_after_function()) || (!this.glued && !follows);
    const kind = text !== '[' ? 'call' : this.is_operand ? 'index' : 'array';
    return this.parser.bracket(kind, spaced, follows && !this.parser.follows_tag() ? 'forbid' : this.wrap_before());
  }

  template(token) {
    return this.parser.template(!this.glued && !this.is_tagged(token), this.wrap_before());
  }

  // Whether a bracket goes with what is before it, even if that is no operand.
  is_called(text) {
    if (call_words.has(this.last)) {
      return true;
    }
    const count = this.nodes.length;
    if (this.last === '*') { // `*[a]() {}` and `function*(`
      return count === 1 || this.nodes[count - 1].wrapBefore === 'forbid';
    }
    return text === '(' && count === 1 && this.names_method();
  }

  // `in() {}`
  names_method() {
    return !!this.previous && (this.context === 'member' || this.context === 'property') &&
      (word_operators.has(this.last) || this.previous.type === TOKEN.RESERVED);
  }

  // For a `(`: whether it is a function's, and gets a space.
  space_after_function() {
    const { tokens, position, options } = this.parser;
    const name = tokens[position - 1];
    const before = tokens[position - 2];
    if (!before) {
      return this.last === 'function' && options.space_after_anon_function;
    }
    if (this.is_unnamed(before)) {
      return name.type !== TOKEN.WORD && options.space_after_anon_function;
    }
    return options.space_after_named_function && name.type === TOKEN.WORD &&
      this.is_function_name(before.text === '*' && tokens[position - 3] || before);
  }

  // Whether `previous` has no name after it yet, given the token before it.
  is_unnamed(before) {
    return this.last === 'function' || this.last === 'typeof' || (this.last === '*' && generator_words.has(before.text));
  }

  // Given the token before the name.
  is_function_name(before) {
    return function_words.has(before.text) || (this.context === 'member' && !this.assigned) ||
      (this.context === 'property' && before_property.has(before.text));
  }

  add_operand(token) {
    const { type, text } = token;
    if (this.is_declaration && !this.previous) {
      this.nodes.push(this.parser.take(true, undefined, 'separator', 'declarationWord'));
    } else {
      this.nodes.push(this.take_operand(token));
    }
    if (text === 'class' && this.starts_class(type)) {
      this.is_class = true;
    }
    this.needs_body = this.needs_body || text === 'function' || text === 'class';
    this.is_operand = type !== TOKEN.RESERVED || this.is_value(text);
    this.glued = false;
  }

  take_operand(token) {
    const is_function = token.text === 'function';
    // In `a, function() {}` outside brackets, the function gets a new line.
    const starts_line = is_function && this.is_statement && this.last === ',' && !this.parser.options.comma_first;
    const wrap_before = starts_line ? 'require' : this.wrap_before();
    return this.parser.take(this.is_spaced_operand(token), wrap_before);
  }

  is_spaced_operand(token) {
    if (this.is_operand && this.previous && this.previous.type === TOKEN.TAG) { // it may go on with a value
      return this.parser.is_spaced();
    }
    return (!this.glued || token.text === 'function') && !this.is_tagged(token);
  }

  // Whether the token is the template string of a tagged one, with no space.
  is_tagged(token) {
    return this.is_operand && token.text[0] === '`' && !token.newlines && !token.whitespace_before;
  }

  // For `class`, once read: whether it is a name instead.
  starts_class(type) {
    return type === TOKEN.RESERVED && this.last !== '.' && !this.parser.at_text(':');
  }

  // Whether a reserved word is an operand here.
  is_value(text) {
    return this.last === '.' || value_words.has(text) ||
      (name_words.has(text) && (this.previous !== undefined || this.context !== 'property'));
  }

  wrap_before() {
    return this.after_restricted ? 'forbid' : undefined;
  }
}

module.exports.Expression = Expression;
