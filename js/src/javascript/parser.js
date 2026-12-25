/*jshint esversion: 11, node: true */

// Builds a tree of blocks and tokens from JavaScript, for layout/index.ts.
//
// This is a loose structural parser, not a full one: it accepts broken and
// incomplete code, and every token and comment ends up in the tree.
// Not covered yet: e4x.

'use strict';

const { run_nested } = require('../layout/nesting');
const { make_block, make_token, space_word } = require('../layout/nodes');
const { TOKEN } = require('./tokenizer');
const { Expression } = require('./parser_expression');
const {
  comments_as_tokens,
  convert_comments,
  follows_newline,
  is_word,
  make_source_token,
  merge_preserved,
  print_as_is,
  source_indent
} = require('./parser_nodes');

const leaves_case = new Set(['break', 'continue', 'return', 'throw']);
const labelled = new Set(['do', 'for', 'if', 'switch', 'try', 'while', 'with']);
const on_own_line = new Set(['if', 'for', 'while', 'do']); // as the body of another
const spaced_heads = new Set(['catch', 'with']);
const object_prefixes = new Set(['get', 'set', '...']);
const key_types = new Set([TOKEN.STRING, TOKEN.START_TEMPLATE_STRING, TOKEN.WORD, TOKEN.RESERVED]);
const wraps_before_brace = new Set(['expand', 'none']); // values of brace_style
const block_kinds = new Set(['block', 'inlineBlock']);
const inline_kinds = { block: 'inlineBlock', object: 'inlineObject' }; // on one line

function is_closer(token) {
  return token.type === TOKEN.END_EXPR || token.type === TOKEN.END_BLOCK || token.type === TOKEN.EOF;
}

function starts_labelled(token) {
  return token.type === TOKEN.RESERVED && labelled.has(token.text);
}

// Puts a blank line after `#!`, given the comments before the first token.
function separate_shebang(comments, token) {
  if (comments[0].text.startsWith('#!')) {
    const next = comments[1] || token;
    next.newlinesBefore = Math.max(next.newlinesBefore, 2);
  }
}

// The methods that read code which can nest are generators: see run_nested.
class Parser {
  constructor(tokenizer, options, has_preserved, expanded) {
    this.tokenizer = tokenizer;
    this.options = options;
    this.expanded = expanded; // positions of each `{` that does not stay on one line
    this.tokens = []; // those read so far
    this.position = 0;
    if (has_preserved) {
      while (this.peek(this.tokens.length)) {} // jshint ignore:line
      this.tokens = merge_preserved(this.tokens);
    }
    this.current = this.peek(0);
    this.last_text = '';
    this.in_inline = false; // directly in braces that stay on one line
    this.in_array = false; // directly in one, not in a call or braces inside it
    this.in_template = false; // where the source is kept as it is
  }

  // The token that many places ahead, if any. Reads no further than that, so
  // that the tokenizer can use what is known by then: see `ends_operand`.
  peek(offset) {
    while (this.tokens.length <= this.position + offset) {
      const token = this.tokenizer.read_token();
      if (!token) {
        return undefined;
      }
      this.tokens.push(token);
    }
    return this.tokens[this.position + offset];
  }

  at_text(text) {
    return this.current.text === text && this.current.type !== TOKEN.STRING;
  }

  at_word(word) {
    return this.current.type === TOKEN.RESERVED && this.current.text === word;
  }

  at_closer() {
    return is_closer(this.current);
  }

  // At `default:`, and not `export default`.
  at_default_label() {
    return this.at_word('default') && this.peek(1).text === ':';
  }

  * root() {
    const children = [];
    while (this.current.type !== TOKEN.EOF) {
      children.push(yield this.statement());
    }
    // The end of the input, which holds any comments left over.
    const end = this.take(false, undefined, 'close');
    end.newlinesBefore = 0;
    children.push(end);
    return make_block('root', children);
  }

  take(space_before, wrap_before, role, kind) {
    const token = this.current;
    this.position++;
    this.current = this.peek(0);
    if (token.text) {
      this.last_text = token.text;
    }
    if (this.in_template) {
      return make_source_token(token);
    }
    const { keep_array_indentation } = this.options;
    const keep_indent = keep_array_indentation && this.in_array;
    const { comments, swallowed } = convert_comments(token, keep_indent);
    const node = {
      text: token.text,
      role,
      kind,
      spaceBefore: space_word(space_before),
      newlinesBefore: token.newlines + swallowed,
      commentsBefore: comments,
      wrapBefore: wrap_before,
      wrapAfter: undefined,
      sourceIndent: source_indent(token, keep_indent || (keep_array_indentation && token.text === '['))
    };
    if (this.position === 1 && comments) {
      separate_shebang(comments, node);
    }
    return node;
  }

  take_semicolon(children) {
    if (this.at_text(';')) {
      children.push(this.take(false, 'forbid'));
    }
  }

  // Also to be run with `yield`.
  expression(context, list_kind) {
    return new Expression(this, context, list_kind).read();
  }

  * statement() {
    const node = yield this.unterminated_statement();
    if (!this.current.newlines && this.last_text === '}') { // `if (a) {};`
      this.take_semicolon(node.children);
    }
    return node;
  }

  unterminated_statement() {
    if (this.at_text('{') && !this.looks_like_object()) {
      return this.block_statement();
    }
    if (this.current.type === TOKEN.WORD && this.peek(1).text === ':' && starts_labelled(this.peek(2))) {
      return this.labelled_statement();
    }
    return (this.current.type === TOKEN.RESERVED && this.keyword_statement()) ||
      this.expression_statement('statement', this.statement_kind());
  }

  * block_statement() {
    return make_block('statement', [(yield this.brace('block'))]);
  }

  * labelled_statement() {
    const label = [this.take(true), this.take(false, 'forbid')];
    const node = yield this.statement();
    node.wrapBefore = 'forbid';
    label.push(node);
    return make_block('statement', label);
  }

  // For a reserved word: what reads a statement that starts with it, such as `if`.
  // Otherwise undefined.
  keyword_statement() {
    switch (this.current.text) {
      case 'if':
        return this.if_statement();
      case 'try':
        return this.try_statement();
      case 'do':
        return this.is_call_of_do() ? undefined : this.do_statement();
      case 'for':
      case 'while':
      case 'with':
        return this.clause([this.take(true)], true);
      case 'switch':
        return this.switch_statement();
    }
    return undefined;
  }

  // `do()`, in broken code.
  is_call_of_do() {
    return this.peek(1).text === '(' && this.peek(2).text === ')';
  }

  statement_kind() {
    // A function gets a blank line above it, unless it has a comment there.
    if (this.at_word('function') && !this.current.comments_before) {
      return 'functionStatement';
    }
    if (this.current.type === TOKEN.OPERATOR && this.peek(1).text === 'function') {
      return 'invokedFunction'; // `!function() {}()`
    }
    return 'statement';
  }

  * expression_statement(context, kind) {
    const start = this.position;
    const children = yield this.expression(context);
    this.take_semicolon(children);
    if (this.position === start) { // a stray closer
      children.push(this.take(true));
    }
    return make_block(kind, children);
  }

  * switch_statement() {
    const children = [this.take(true)];
    yield this.head(children);
    if (!this.at_text('{')) {
      children.push(yield this.body());
      return make_block('clause', children);
    }
    const cases = [this.take(true, undefined, 'open')];
    while (!this.at_closer()) {
      cases.push(yield this.at_case() ? this.switch_case() : this.statement());
    }
    if (this.at_text('}')) {
      cases.push(this.take(false, undefined, 'close'));
    } else {
      this.take_unclosed_comments(cases);
    }
    children.push(make_block(this.options.jslint_happy ? 'flatBlock' : 'block', cases));
    return make_block('clause', children);
  }

  at_case() {
    return this.at_word('case') || this.at_word('default');
  }

  // `case x:` and the statements after it.
  * switch_case() {
    const children = [(yield this.case_label())];
    // Statements after `case x: {}` are not indented.
    const has_block = this.at_text('{');
    if (has_block) {
      children.push(yield this.brace('block'));
    }
    let runs_on = true;
    while (!this.at_closer() && !this.at_case()) {
      runs_on = !(this.current.type === TOKEN.RESERVED && leaves_case.has(this.current.text));
      children.push(yield this.statement());
    }
    if (runs_on && !this.at_closer()) {
      this.take_own_line_comments(children);
    }
    return make_block(has_block ? 'caseWithBlock' : 'case', children);
  }

  * case_label() {
    const has_value = this.at_word('case');
    const label = [this.take(true)];
    if (has_value) {
      label.push(...(yield this.expression('case')));
    }
    if (this.at_text(':')) {
      label.push(this.take(false, 'forbid'));
    }
    return make_block('caseLabel', label);
  }

  // Comments at the end of the input belong to the innermost brackets that were
  // never closed. In a template string they are part of its text instead.
  take_unclosed_comments(children) {
    if (this.current.type === TOKEN.EOF && !this.in_template) {
      this.take_own_line_comments(children);
    }
  }

  // Comments like `// fallthrough` go with the statements before them, not with
  // the next case.
  take_own_line_comments(children) {
    const { comments, swallowed } = convert_comments(this.current, false);
    const own_line = comments ? comments.findIndex(comment => comment.newlinesBefore > 0) : -1;
    if (own_line >= 0) {
      const tokens = comments_as_tokens(comments, own_line);
      tokens.forEach(token => {
        token.wrapBefore = 'require';
      });
      children.push(...tokens);
      this.current.comments_before = null;
      this.current.newlines += swallowed;
    }
  }

  // Such as `while (...) body`, given the words that start it.
  * clause(children, has_head, wrap_before) {
    if (has_head) {
      yield this.head(children);
    }
    children.push(yield this.body());
    return make_block('clause', children, wrap_before);
  }

  // The bracketed part of `if (...)`; missing in broken code.
  * head(children) {
    if (this.at_text('(')) {
      const spaced = this.options.space_before_conditional || spaced_heads.has(this.last_text);
      children.push(yield this.bracket('head', spaced, 'forbid'));
    }
  }

  * body() {
    if (this.at_text(';')) {
      return this.take(false, 'forbid');
    }
    if (this.at_text('{')) {
      return yield this.brace('block');
    }
    if (this.at_closer()) {
      const nothing = make_token('', 0, false);
      nothing.wrapBefore = 'forbid';
      return nothing;
    }
    const wrap_before = this.current.type === TOKEN.RESERVED && on_own_line.has(this.current.text) ? 'require' : 'allow';
    const node = yield this.statement();
    // Shares one indent with the clause if both wrap.
    if (node.kind === 'statement') {
      node.kind = 'bodyStatement';
    }
    node.wrapBefore = wrap_before;
    return node;
  }

  // Whether `else`, `catch` or `finally` goes on the line of the `}` before it.
  // Not if the `}` closes something further in, as in `if (a) for (;;) {} else`.
  wrap_after_brace(previous) {
    if (this.in_inline) {
      return undefined;
    }
    const last = previous.children[previous.children.length - 1];
    let joins = false;
    if (block_kinds.has(last.kind) && !this.current.comments_before) {
      joins = this.options.brace_style === 'none' ? !this.current.newlines : this.options.brace_style === 'collapse';
    }
    return joins ? 'forbid' : 'require';
  }

  * try_statement() {
    const children = [(yield this.clause([this.take(true)], false))];
    while (this.at_word('catch') || this.at_word('finally')) {
      const wrap_before = this.wrap_after_brace(children[children.length - 1]);
      children.push(yield this.clause([this.take(true)], true, wrap_before));
    }
    return make_block('if', children);
  }

  * if_statement() {
    const children = [(yield this.clause([this.take(true)], true))];
    while (this.at_word('else')) {
      const wrap_before = this.wrap_after_brace(children[children.length - 1]);
      const words = [this.take(true)];
      const is_else_if = this.at_word('if') && !this.current.comments_before;
      if (is_else_if) {
        words.push(this.take(true, 'forbid'));
      }
      children.push(yield this.clause(words, is_else_if, wrap_before));
      if (!is_else_if) {
        break;
      }
    }
    return make_block('if', children);
  }

  * do_statement() {
    const children = [this.take(true), yield this.body()];
    if (this.at_word('while')) {
      const has_braces = block_kinds.has(children[1].kind);
      const end = [this.take(true, has_braces ? 'forbid' : this.last_text === '}' ? 'require' : undefined)];
      yield this.head(end);
      this.take_semicolon(end);
      return make_block('doLoop', [make_block('clause', children), make_block('clause', end)]);
    }
    return make_block('clause', children);
  }

  // For a `{`: whether what follows can only be in an object.
  looks_like_object() {
    const next = this.peek(1);
    if (is_closer(next)) {
      return false;
    }
    const last = this.end_of_template(1); // of the first item
    const second = this.peek(last + 1);
    if (!second) {
      return false;
    }
    if (second.text === ':' && starts_labelled(this.peek(last + 2))) {
      return false; // `{ a: for (...) ... }`
    }
    if ((second.text === ':' || second.text === ',') && key_types.has(next.type)) {
      return true;
    }
    return object_prefixes.has(next.text) && is_word(second);
  }

  // If the token that many places ahead starts a template string, the place of
  // the token that ends it. Otherwise the same place.
  end_of_template(offset) {
    let depth = 0;
    for (let token = this.peek(offset); token; token = this.peek(++offset)) {
      if (token.type === TOKEN.START_TEMPLATE_STRING) {
        depth++;
      } else if (token.type === TOKEN.END_TEMPLATE_STRING) {
        depth--;
      }
      if (depth <= 0) {
        break;
      }
    }
    return offset;
  }

  // Whether `{}` with nothing in it but that many newlines loses them.
  drops_newlines(count) {
    return count < 2 || this.options.max_preserve_newlines < 2 || !this.options.preserve_newlines;
  }

  // At a `{`: whether it will be printed as `{}`.
  is_empty_pair() {
    const next = this.peek(1);
    return next.type === TOKEN.END_BLOCK && !next.comments_before && this.drops_newlines(next.newlines);
  }

  // With "preserve-inline", a block with no newline in it stays on one line.
  is_inline() {
    if (!this.options.brace_preserve_inline || this.expanded.has(this.position)) {
      return false;
    }
    return this.is_empty_pair() || this.is_on_one_line();
  }

  // Whether there is no newline from a `{` to its `}`.
  is_on_one_line() {
    let depth = 0;
    let offset = 0;
    for (let token = this.current; token; token = this.peek(offset)) {
      if (offset > 0 && follows_newline(token)) {
        return false;
      }
      if (token.type === TOKEN.START_BLOCK) {
        depth++;
      } else if (token.type === TOKEN.END_BLOCK && --depth === 0) {
        return true;
      }
      offset = this.end_of_template(offset) + 1;
    }
    return false;
  }

  // `do {`, and `function() {}` with nothing in it.
  stays_when_expanded() {
    if (!wraps_before_brace.has(this.options.brace_style)) {
      return false;
    }
    const before = index => this.position >= index ? this.tokens[this.position - index].text : '';
    return before(1) === 'do' || (before(1) === ')' && before(2) === '(' && before(3) === 'function' &&
      this.peek(1).text === '}' && !this.peek(1).comments_before);
  }

  // Whether `{` stays on the line, whatever the source had.
  is_collapsed() {
    return !wraps_before_brace.has(this.options.brace_style) && !this.is_inline() &&
      !(this.in_array && this.options.keep_array_indentation);
  }

  // A lone newline inside `{}` is dropped, but blank lines are kept. Comments
  // inside it get their own lines, apart from a `//` one on the line of the `{`.
  close_brace(children) {
    const close = this.take(false, undefined, 'close');
    const comments = close.commentsBefore;
    if (children.length === 1 && comments) {
      const start = comments.findIndex(comment => comment.newlinesBefore > 0 || !comment.toEndOfLine);
      if (start >= 0) {
        children.push(...comments_as_tokens(comments, start));
        close.commentsBefore = undefined;
      }
    } else if (children.length === 1 && this.drops_newlines(close.newlinesBefore)) {
      close.newlinesBefore = 0;
    }
    children.push(close);
  }

  * brace(kind, wrap_before, is_class) {
    const inline = this.is_inline();
    if (!wrap_before && this.stays_when_expanded()) {
      wrap_before = 'forbid';
    }
    const is_object = kind === 'object';
    const { position, in_array: was_in_array, in_inline: was_in_inline } = this;
    this.in_array = false;
    this.in_inline = inline;
    const children = [this.open_brace(!inline && wrap_before !== 'forbid')];
    children[0].position = position;
    while (!this.at_closer()) {
      if (is_object) {
        yield this.take_property(children);
      } else {
        children.push(yield is_class ? this.expression_statement('member', 'statement') : this.statement());
      }
    }
    this.in_array = was_in_array;
    this.in_inline = was_in_inline;
    if (this.at_text('}')) {
      this.current.ends_operand = is_object;
      this.close_brace(children);
    } else {
      this.take_unclosed_comments(children);
    }
    return make_block(inline ? inline_kinds[kind] : kind, children, wrap_before);
  }

  open_brace(may_wrap) {
    const open = this.take(true, undefined, 'open');
    if (this.options.brace_style === 'expand' && may_wrap && open.commentsBefore) {
      open.newlinesBefore = Math.max(open.newlinesBefore, 1); // the newline goes after the comments
    }
    return open;
  }

  // A property of an object, and the separator after it.
  * take_property(children) {
    const property = yield this.expression('property');
    if (property.length) {
      children.push(make_block('property', property));
    }
    if (this.at_text(',')) {
      children.push(this.take(false, undefined, 'separator'));
    } else {
      this.take_semicolon(children);
    }
  }

  * bracket(kind, space_before, wrap_before) {
    const children = [this.take(space_before, undefined, 'open')];
    const was_in_array = this.in_array;
    this.in_array = kind === 'array';
    let row_end = '';
    while (!this.at_closer()) {
      const item = yield this.expression('item', kind);
      if (this.in_array && (children.length === 1 || row_end === ']' || row_end === '}')) {
        this.start_row(children, item);
      }
      row_end = this.last_text;
      if (item.length) {
        children.push(item.length === 1 ? item[0] : make_block('item', item));
      }
      this.take_separator(children, row_end);
    }
    if (this.current.type === TOKEN.END_EXPR) {
      children.push(this.take(false, undefined, 'close'));
    } else {
      this.take_unclosed_comments(children);
    }
    this.in_array = was_in_array;
    return make_block(kind, children, wrap_before);
  }

  // Rows of a nested array always get their own lines.
  start_row(children, item) {
    const { keep_array_indentation, comma_first } = this.options;
    if (!keep_array_indentation && item.length && item[0].kind === 'array' && item[0].children) {
      const first = children.length > 1 && comma_first ? children[children.length - 1] : item[0];
      first.wrapBefore = 'require';
    }
  }

  // The `,` or `;` after an item in brackets, which ended with the given text.
  take_separator(children, item_end) {
    if (this.at_text(',')) {
      children.push(this.take_comma(item_end));
    } else if (this.at_text(';')) {
      children.push(this.take(false, undefined, 'separator', 'semicolon'));
    }
  }

  take_comma(item_end) {
    const comma = this.take(false, undefined, 'separator');
    if (this.at_word('function') || (this.in_array && item_end === '}' && is_word(this.current))) {
      comma.kind = 'functionComma';
    }
    if (comma.sourceIndent === undefined) { // it may start the row of the next item
      comma.sourceIndent = source_indent(this.current, this.in_array && this.options.keep_array_indentation);
    }
    return comma;
  }

  // A template string. The code inside it is in the tree like any other code,
  // but all of it prints as it was.
  * template(space_before, wrap_before) {
    const children = [this.take(space_before, wrap_before)];
    const was_in_template = this.in_template;
    this.in_template = true;
    while (this.current.type !== TOKEN.END_TEMPLATE_STRING && this.current.type !== TOKEN.EOF) {
      if (this.current.type === TOKEN.START_TEMPLATE_STRING) { // in broken code
        children.push(yield this.template());
      } else {
        children.push(this.current.text === '${' ? (yield this.substitution()) : this.take());
      }
    }
    if (this.current.type === TOKEN.END_TEMPLATE_STRING) {
      children.push(this.take());
    } else if (!was_in_template) { // never closed, so it has everything that is left
      children.push(make_source_token(this.current));
      this.current.comments_before = null;
    }
    this.in_template = was_in_template;
    if (!this.in_template) {
      children.slice(1).forEach(print_as_is);
    }
    return make_block('template', children, wrap_before);
  }

  * substitution() {
    const children = [this.take()];
    while (this.current.type !== TOKEN.END_BLOCK && this.current.type !== TOKEN.EOF) {
      const nodes = yield this.expression('item');
      children.push(...(nodes.length ? nodes : [this.take()]));
    }
    if (this.current.type === TOKEN.END_BLOCK) {
      children.push(this.take());
    }
    return make_block('substitution', children);
  }
}

function parse(tokenizer, options, has_preserved, expanded = new Set()) {
  return run_nested(new Parser(tokenizer, options, has_preserved, expanded).root());
}

module.exports.parse = parse;
