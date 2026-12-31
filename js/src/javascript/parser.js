/*jshint esversion: 11, node: true */

// Builds a tree of blocks and tokens from JavaScript, for layout/index.ts.
//
// This is a loose structural parser, not a full one: it accepts broken and
// incomplete code, and every token and comment ends up in the tree.
// Not covered yet: e4x.

'use strict';

const { Token } = require('../core/token');
const { run_nested } = require('../layout/nesting');
const { make_block, make_nothing, make_section, space_word } = require('../layout/nodes');
const { is_tag_of, own_closer } = require('../layout/sections');
const { TOKEN } = require('./tokenizer');
const { Expression } = require('./parser_expression');
const { place_tags } = require('./parser_tags');
const {
  comments_as_tokens,
  comments_of,
  convert_comments,
  count_touching,
  end_of_template,
  follows_newline,
  is_closer,
  is_on_new_line,
  is_word,
  looks_like_object,
  make_source_token,
  merge_preserved,
  print_as_is,
  printed_text,
  source_indent,
  starts_labelled,
  to_stream
} = require('./parser_nodes');

const unspaced = new Set([TOKEN.SEMICOLON, TOKEN.EOF]); // even after a tag
const leaves_case = new Set(['break', 'continue', 'return', 'throw']);
const on_own_line = new Set(['if', 'for', 'while', 'do']); // as the body of another
const spaced_heads = new Set(['catch', 'with']);
const wraps_before_brace = new Set(['expand', 'none']); // values of brace_style
const block_kinds = new Set(['block', 'inlineBlock']);
const inline_kinds = { block: 'inlineBlock', object: 'inlineObject' }; // on one line

// Puts a blank line after `#!`, given the comments before the first token.
function separate_shebang(comments, token) {
  if (comments[0].text.startsWith('#!')) {
    const next = comments[1] || token;
    next.newlinesBefore = Math.max(next.newlinesBefore, 2);
  }
}

// The methods that read code which can nest are generators: see run_nested.
class Parser {
  constructor(tokenizer, options, has_preserved) {
    this.tokenizer = tokenizer;
    this.options = options;
    this.width = Math.max(options.wrap_line_length, 0) || Infinity;
    this.tokens = []; // those read so far
    this.position = 0;
    const { has_tags } = tokenizer;
    this.reads_all = has_preserved || has_tags; // before it parses any
    if (this.reads_all) {
      while (this.peek(this.tokens.length)) {} // jshint ignore:line
      this.tokens = merge_preserved(this.tokens);
    }
    if (has_tags) {
      tokenizer.pair_tags();
      this.tokens = place_tags(this.tokens);
    }
    this.current = this.peek(0);
    this.last_text = '';
    // Directly in braces that stay on one line: what to change in the tree if they do not
    // after all. Pairs of a node and its new properties. Otherwise null.
    this.once_wrapped = null;
    this.has_reread = false; // whether any tokens were read again: see note_end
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
      if (token.type === TOKEN.END_BLOCK && !this.reads_all) {
        token.end = this.tokenizer.get_place(); // see note_end
      }
      this.tokens.push(token);
    }
    return this.tokens[this.position + offset];
  }

  // Whether the token is after a tag that is not a value.
  follows_tag() {
    const before = this.tokens[this.position - 1];
    return !!before && before.type === TOKEN.TAG && !before.is_operand;
  }

  // Whether the token, which gets that role, keeps the space that the source has.
  has_own_space(role) {
    return this.follows_tag() && role !== 'separator' && !unspaced.has(this.current.type);
  }

  at_text(text) {
    return this.current.text === text && this.current.type !== TOKEN.STRING;
  }

  at_word(word) {
    return this.current.type === TOKEN.RESERVED && this.current.text === word;
  }

  at_closer() {
    return is_closer(this.current) || this.at_section_end();
  }

  // At a tag that ends a branch of a section: see parser_tags.js.
  at_section_end() {
    const { place, tag } = this.current;
    return place === 'section' && tag.kind !== 'open';
  }

  // At `default:`, and not `export default`.
  at_default_label() {
    return this.at_word('default') && this.peek(1).text === ':';
  }

  * root() {
    const children = [];
    while (this.current.type !== TOKEN.EOF) {
      this.add(children, yield this.member(children, 'section.block', this.statement));
    }
    // The end of the input, which holds any comments left over.
    const end = this.take(false, undefined, 'close');
    end.newlinesBefore = 0;
    children.push(end);
    return make_block('root', children);
  }

  take(space_before, wrap_before, role, kind) {
    const token = this.current;
    const spaced = this.has_own_space(role) ? this.is_spaced() : space_before;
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
    const { comments, swallowed } = convert_comments(token, keep_indent, this.position === 1);
    const node = {
      text: printed_text(token),
      role,
      kind,
      spaceBefore: space_word(spaced),
      newlinesBefore: token.newlines + swallowed,
      commentsBefore: comments,
      wrapBefore: wrap_before,
      wrapAfter: undefined,
      sourceIndent: source_indent(token, keep_indent || (keep_array_indentation && token.text === '['))
    };
    if (this.position === 1 && comments) {
      separate_shebang(comments, node);
    }
    node.text += this.take_touching_text();
    return node;
  }

  // Such as a form feed just after the last token.
  take_touching_text() {
    if (!this.current || !this.current.comments_before) {
      return '';
    }
    const comments = comments_of(this.current);
    const touching = comments.splice(0, count_touching(comments));
    if (touching.length) {
      this.replace_comments(to_stream(comments));
    }
    return touching.map(({ text }) => text).join('');
  }

  // Reads a tag on its own, a section, or with `read` what else the block has there. Also
  // to be run with `yield`. Gives a node, unless `read` adds those to the children itself.
  member(children, section_kind, read) {
    const { place, tag } = this.current;
    if (place === 'alone') {
      return this.take_lone_tag();
    }
    if (place === 'section' && tag.kind === 'open') {
      return this.section(section_kind, read);
    }
    return read.call(this, children);
  }

  add(children, node) {
    if (node) {
      children.push(node);
    }
  }

  take_tag(role, kind) {
    const { last_text } = this;
    const spaced = this.is_spaced();
    const node = this.take(spaced, undefined, role, kind);
    this.last_text = last_text;
    return node;
  }

  // Whether the source has whitespace before the token.
  is_spaced() {
    return this.current.newlines > 0 || this.current.whitespace_before !== '';
  }

  // Such as a comment. It stays beside the code that it was beside.
  take_lone_tag() {
    const is_beside = !is_on_new_line(this.current);
    const node = this.take_tag();
    if (is_beside && this.position > 1) {
      node.wrapBefore = 'forbid';
    }
    if (!is_closer(this.current) && !this.current.place && !is_on_new_line(this.current)) {
      node.wrapAfter = 'forbid';
    }
    return node;
  }

  * section(kind, read) {
    const opener = this.current.tag;
    const children = [this.take_tag('open')];
    while (this.current.type !== TOKEN.EOF) {
      if (!this.at_section_end()) {
        this.add(children, yield this.member(children, kind, read));
      } else if (!is_tag_of(opener, this.current.tag)) { // it goes with a section around this one
        break;
      } else if (this.current.tag !== own_closer(opener)) {
        children.push(this.take_tag('separator', 'section.middle'));
      } else {
        children.push(this.take_tag('close'));
        break;
      }
    }
    return make_section(kind, children);
  }

  class_member() {
    return this.expression_statement('member', 'statement');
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
    // A function gets a blank line above it, unless it has a comment there, or a tag of a
    // section that does not indent.
    const before = this.tokens[this.position - 1];
    if (this.at_word('function') && !this.current.comments_before && !(before && before.is_flat)) {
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
      this.add(cases, yield this.member(cases, 'section.block', this.switch_member));
    }
    if (this.at_text('}')) {
      cases.push(this.take(false, undefined, 'close'));
    } else {
      this.take_unclosed_comments(cases);
    }
    children.push(make_block('switchBlock', cases));
    return make_block('clause', children);
  }

  at_case() {
    return this.at_word('case') || this.at_word('default');
  }

  // At a section that starts with a case.
  at_case_section() {
    let offset = 0;
    while (this.peek(offset).place === 'section' && this.peek(offset).tag.kind === 'open') {
      offset++;
    }
    const { type, text } = this.peek(offset);
    return offset > 0 && type === TOKEN.RESERVED && (text === 'case' || text === 'default');
  }

  switch_member() {
    return this.at_case() ? this.switch_case() : this.statement();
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
    while (!this.at_closer() && !this.at_case() && !this.at_case_section()) {
      runs_on = !(this.current.type === TOKEN.RESERVED && leaves_case.has(this.current.text));
      this.add(children, yield this.member(children, 'section.block', this.statement));
    }
    if (runs_on && !this.at_closer()) {
      this.take_case_comments(children);
    }
    return make_block(has_block ? 'caseWithBlock' : 'case', children);
  }

  // Those that go with the statements before them, and not with the next case.
  take_case_comments(children) {
    this.take_own_line_comments(children);
    // Any others are beside the code above, so the next case has to be on a new line.
    if (!is_on_new_line(this.current)) {
      this.replace_comments(this.current.comments_before, 1);
    }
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

  // Goes on with a copy of the token that has those comments before it, and that many more
  // newlines.
  replace_comments(comments, newlines = 0) {
    this.current = Object.assign(new Token(), this.current);
    this.current.comments_before = comments;
    this.current.newlines += newlines;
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
      this.replace_comments(null, swallowed);
    }
  }

  // Such as `while (...) body`, given the words that start it.
  * clause(children, has_head) {
    if (has_head) {
      yield this.head(children);
    }
    children.push(yield this.body());
    return make_block('clause', children);
  }

  // One that comes after another, such as `else`.
  * next_clause(children, has_head, wrap_before) {
    const node = yield this.clause(children, has_head);
    this.unless_inline(node, 'wrapBefore', wrap_before);
    return node;
  }

  // The bracketed part of `if (...)`; missing in broken code.
  * head(children) {
    if (this.at_text('(')) {
      const spaced = spaced_heads.has(this.last_text);
      children.push(yield this.bracket('head', spaced, 'forbid'));
    }
  }

  * body() {
    if (this.current.place && !this.at_section_end()) {
      return yield this.member([], 'section.block', this.statement);
    }
    if (this.at_text(';')) {
      return this.take(false, 'forbid');
    }
    if (this.at_text('{')) {
      return yield this.brace('block');
    }
    if (this.at_closer()) {
      return make_nothing();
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
      children.push(yield this.next_clause([this.take(true)], true, wrap_before));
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
      children.push(yield this.next_clause(words, is_else_if, wrap_before));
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

  // For a `{`: whether it starts an object, going by what follows.
  looks_like_object() {
    return looks_like_object(offset => this.peek(offset));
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
    if (!this.options.brace_preserve_inline) {
      return false;
    }
    const is_inside = this.once_wrapped && !this.has_reread; // then the scan for those covered it
    return is_inside || this.is_empty_pair() || this.fits_on_one_line();
  }

  // Whether there is no newline from a `{` to its `}`, and not more text than fits in the
  // width, wherever the line starts.
  fits_on_one_line() {
    let left = this.width;
    let depth = 0;
    let offset = 0;
    for (let token = this.current; token; token = this.peek(offset)) {
      if (token.place || (offset > 0 && follows_newline(token))) {
        return false;
      }
      const end = end_of_template(ahead => this.peek(ahead), offset);
      left = this.room_after(offset, end, left);
      if (left < 0) {
        return false;
      }
      if (token.type === TOKEN.START_BLOCK) {
        depth++;
      } else if (token.type === TOKEN.END_BLOCK && --depth === 0) {
        return true;
      }
      offset = end + 1;
    }
    return false;
  }

  // The most room there can be on the line after the tokens at those offsets, which are read
  // already, given how much there was before them. A string can have newlines in it.
  room_after(first, last, left) {
    const end = Math.min(this.position + last + 1, this.tokens.length); // a string may never end
    for (let i = this.position + first; i < end; i++) {
      const token = this.tokens[i];
      const line_start = token.text.lastIndexOf('\n') + 1;
      left = (line_start > 0 || follows_newline(token) ? this.width : left) - (token.text.length - line_start);
    }
    return left;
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

  // Whether a `{` that wraps inside stays on the line, whatever the source had.
  is_collapsed() {
    return !wraps_before_brace.has(this.options.brace_style) &&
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

  // `stays` is whether the `{` stays beside what is before it, and `stays_if_inline` the same
  // for braces that stay on one line.
  * brace(kind, stays, stays_if_inline, is_class) {
    const inline = this.is_inline();
    const always_stays = this.stays_when_expanded();
    const wrap_before = always_stays || stays ? 'forbid' : undefined;
    const { in_array: was_in_array, once_wrapped: was_once_wrapped } = this;
    const changes = inline ? [] : null;
    this.in_array = false;
    this.once_wrapped = changes;
    const children = [this.open_brace(!wrap_before)];
    children[0].once_wrapped = changes;
    yield this.brace_members(children, kind, is_class);
    this.in_array = was_in_array;
    this.once_wrapped = was_once_wrapped;
    if (this.at_text('}')) {
      this.note_end(kind);
      this.close_brace(children);
    } else {
      this.take_unclosed_comments(children);
    }
    if (!inline) {
      return make_block(kind, children, wrap_before);
    }
    const block = make_block(inline_kinds[kind], children, always_stays || stays_if_inline ? 'forbid' : undefined);
    changes.push([block, { kind, wrapBefore: wrap_before }]);
    return block;
  }

  // The value of a property that only applies once the braces around it wrap.
  unless_inline(node, name, value) {
    if (this.once_wrapped) {
      this.once_wrapped.push([node, {
        [name]: value
      }]);
    } else {
      node[name] = value;
    }
  }

  // At a `}`. After an object, a `/` or `<` is an operator. If the tokens after it are read
  // already, to see if other braces stay on one line, the tokenizer did not know that yet.
  note_end(kind) {
    const { current, position } = this;
    current.ends_operand = kind === 'object';
    const next = this.tokens[position + 1];
    if (current.ends_operand && current.end && next && next.type === TOKEN.STRING) { // a regular expression, or XML
      this.tokens.length = position + 1;
      this.tokenizer.go_back(current, current.end);
      this.has_reread = true;
    }
  }

  * brace_members(children, kind, is_class) {
    const is_object = kind === 'object';
    const read = is_object ? this.take_property : is_class ? this.class_member : this.statement;
    while (!this.at_closer()) {
      this.add(children, yield this.member(children, is_object ? 'section.object' : 'section.block', read));
    }
  }

  open_brace(may_wrap) {
    const open = this.take(true, undefined, 'open');
    if (this.options.brace_style === 'expand' && may_wrap && open.commentsBefore) {
      this.unless_inline(open, 'newlinesBefore', Math.max(open.newlinesBefore, 1)); // the newline goes after the comments
    }
    return open;
  }

  // A property of an object, and the separator after it.
  * take_property(children) {
    const property = yield this.expression('property');
    if (property.length) {
      children.push(make_block('property', property));
    }
    if (this.current.type === TOKEN.COMMA) {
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
    const read_item = function*(siblings) {
      row_end = this.add_item(siblings, yield this.expression('item', kind), row_end);
    };
    while (!this.at_closer()) {
      if (this.current.place) {
        this.add(children, yield this.member(children, 'section.items', read_item));
      } else {
        row_end = this.add_item(children, yield this.expression('item', kind), row_end);
      }
    }
    if (this.current.type === TOKEN.END_EXPR) {
      children.push(this.take(false, undefined, 'close'));
    } else {
      this.take_unclosed_comments(children);
    }
    this.in_array = was_in_array;
    return make_block(kind, children, wrap_before);
  }

  // Adds an item and the separator after it, given how the one before it ended. Returns
  // how this one ended.
  add_item(children, item, last_end) {
    if (this.in_array && (children.length === 1 || last_end === ']' || last_end === '}')) {
      this.start_row(children, item);
    }
    const row_end = this.last_text;
    if (item.length) {
      const is_whole = item.length === 1 && item[0].role !== 'separator';
      children.push(is_whole ? item[0] : make_block('item', item));
    }
    this.take_separator(children, row_end);
    return row_end;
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
    if (this.current.type === TOKEN.COMMA) {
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
      this.replace_comments(null);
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

function parse(tokenizer, options, has_preserved) {
  return run_nested(new Parser(tokenizer, options, has_preserved).root());
}

module.exports.parse = parse;
