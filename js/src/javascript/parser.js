/*jshint esversion: 11, node: true */

// Builds a tree of blocks and tokens from JavaScript, for core/layout.js.
//
// This is a loose structural parser, not a full one: it accepts broken and
// incomplete code, and every token and comment ends up in the tree.
// Not covered yet: e4x.

'use strict';

const { Token } = require('../core/token');
const { TokenStream } = require('../core/tokenstream');
const { TOKEN, positionable_operators } = require('./tokenizer');

const positionable = new Set(positionable_operators);
const prefix_operators = new Set(['!', '~', '+', '-', '++', '--', '...']);
const word_operators = new Set(['in', 'of', 'instanceof', 'as']);
const restricted = new Set(['async', 'break', 'continue', 'return', 'throw', 'yield']);
const line_starters = new Set(['var', 'let', 'const', 'return', 'if', 'for', 'while', 'do', 'switch', 'try', 'throw', 'break', 'continue']);
const leaves_case = new Set(['break', 'continue', 'return', 'throw']);
const declarations =new Set(['var', 'let', 'const']);
const body_words = new Set(['function', 'class', 'try', 'async', 'export']);
const call_words = new Set(['do', 'function', 'typeof', 'super', 'import']);
const value_words = new Set(['this', 'null', 'true', 'false', 'super']);
const name_words = new Set(['get', 'set', 'as', 'from']); // reserved in some places only
const labelled = new Set(['do', 'for', 'if', 'switch', 'try', 'while', 'with']);
const never_continues = new Set([TOKEN.OPERATOR, TOKEN.DOT, TOKEN.COMMA, TOKEN.EQUALS, TOKEN.START_EXPR]);

// Blocks and tokens always get the same properties in the same order, which
// keeps them fast to read.
function make_block(kind, children, break_before) {
  return { kind, children, breakInside: undefined, breakBefore: break_before, breakAfter: undefined };
}

function is_closer(token) {
  return token.type === TOKEN.END_EXPR || token.type === TOKEN.END_BLOCK || token.type === TOKEN.EOF;
}

// The indentation a token keeps if it starts a line, as it did in the source.
function source_indent(token, keep) {
  return keep && token.newlines ? token.whitespace_before : undefined;
}

// Whether a comment right before the token has a newline before it, as in
// `a\n/* c */ b`.
function follows_comment_line(token) {
  const comments = token.comments_before;
  let found = false;
  if (comments) {
    for (let comment = comments.next(); comment; comment = comments.next()) {
      found = found || comment.newlines > 0;
    }
    comments.restart();
  }
  return found;
}

function convert_comments(stream, keep_indent) {
  const comments = [];
  // Unknown text counts as a comment here. For `#!` and `#include` lines, it
  // includes the newline after them.
  let swallowed = 0;
  for (let comment = stream.next(); comment; comment = stream.next()) {
    const ends_line = comment.text.endsWith('\n');
    const indent = comment.whitespace_before;
    let text = comment.text.trimEnd();
    let align = false;
    const is_ignored = comment.directives && comment.directives.ignore === 'start';
    if (text.includes('\n') && !is_ignored) {
      const lines = text.split('\n');
      const rest = lines.slice(1);
      const is_starred = rest.every(line => line.trim().startsWith('*'));
      align = is_starred || rest.every(line => !line || line.startsWith(indent));
      if (align) {
        text = [lines[0], ...rest.map(line => is_starred ? ' ' + line.trim() : line.slice(indent.length))].join('\n').trimEnd();
      }
    }
    comments.push({
      text,
      newlinesBefore: comment.newlines + swallowed,
      toEndOfLine: comment.type === TOKEN.COMMENT || ends_line,
      alignLines: align,
      spaceBefore: true,
      sourceIndent: source_indent(comment, keep_indent)
    });
    swallowed = ends_line ? 1 : 0;
  }
  return { comments, swallowed };
}

// Comments usually belong to the token after them. This makes them items of
// their own instead, from the given one on: one token for each line that can be
// indented. Any comments before that still trail what came before them.
function comments_as_tokens(comments, start) {
  const result = [];
  for (const { text, newlinesBefore, alignLines } of comments.slice(start)) {
    let newlines = newlinesBefore;
    for (const line of alignLines ? text.split('\n') : [text]) {
      result.push(make_token(line, newlines));
      newlines = 1;
    }
  }
  if (start > 0) {
    result[0].commentsBefore = comments.slice(0, start);
  }
  return result;
}

function make_token(text, newlines, space_before = true) {
  return { text, role: undefined, kind: undefined, spaceBefore: space_before, newlinesBefore: newlines, commentsBefore: undefined, breakBefore: undefined, breakAfter: undefined, sourceIndent: undefined };
}

function source_text(token) {
  return '\n'.repeat(token.newlines) + token.whitespace_before + token.text;
}

function source_text_with_comments(token) {
  let text = '';
  const comments = token.comments_before;
  for (let comment = comments && comments.next(); comment; comment = comments.next()) {
    text += source_text(comment);
  }
  return text + source_text(token);
}

// No settings name these kinds, so nothing changes how the blocks print.
function print_as_is(node) {
  node.breakBefore = node.breakAfter = undefined;
  if (node.children) {
    node.kind = 'template.' + node.kind;
    node.children.forEach(print_as_is);
  }
}

// Turns everything from `beautify preserve:start` to `preserve:end` into one
// token, comments included, so that nothing changes it.
function merge_preserved(tokens) {
  const result = [];
  let raw = null;
  for (const token of tokens) {
    const comments = [];
    for (let comment = token.comments_before && token.comments_before.next(); comment; comment = token.comments_before.next()) {
      const directive = comment.directives && comment.directives.preserve;
      if (raw) {
        raw.text += source_text(comment);
        if (directive === 'end') {
          raw = null;
        }
      } else if (directive === 'start') {
        raw = new Token(TOKEN.UNKNOWN, comment.text, comment.newlines, comment.whitespace_before);
        raw.comments_before = to_stream(comments.splice(0));
        result.push(raw);
      } else {
        comments.push(comment);
      }
    }
    token.comments_before = to_stream(comments);
    if (raw && token.type !== TOKEN.EOF) {
      raw.text += source_text(token);
    } else {
      result.push(token);
    }
  }
  return result;
}

function to_stream(comments) {
  if (!comments.length) {
    return null;
  }
  const stream = new TokenStream();
  comments.forEach(comment => stream.add(comment));
  return stream;
}

class Parser {
  constructor(tokenizer, options, has_preserved) {
    this.tokenizer = tokenizer;
    this.options = options;
    this.tokens = []; // those read so far
    this.position = 0;
    if (has_preserved) {
      while (this.peek(this.tokens.length)) {} // jshint ignore:line
      this.tokens = merge_preserved(this.tokens);
    }
    this.current = this.peek(0);
    const comments = this.current.comments_before;
    this.first_comment = comments ? comments.peek().text : '';
    this.last_text = '';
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

  root() {
    const children = [];
    while (this.current.type !== TOKEN.EOF) {
      children.push(this.statement());
    }
    // The end of the input, which holds any comments left over.
    const end = this.take(false, undefined, 'close');
    end.newlinesBefore = 0;
    children.push(end);
    return make_block('root', children);
  }

  take(space_before, break_before, role, kind) {
    const token = this.current;
    this.position++;
    this.current = this.peek(0);
    if (token.text) {
      this.last_text = token.text;
    }
    if (this.in_template) {
      return make_token(source_text_with_comments(token), 0, false);
    }
    let newlines = token.newlines;
    const keep_indent = this.options.keep_array_indentation && this.in_array;
    let comments;
    if (token.comments_before) {
      const converted = convert_comments(token.comments_before, keep_indent);
      comments = converted.comments;
      newlines += converted.swallowed;
      if (this.position === 1 && /^#!/.test(this.first_comment)) { // gets a blank line after it
        if (comments.length > 1) {
          comments[1].newlinesBefore = Math.max(comments[1].newlinesBefore, 2);
        } else {
          newlines = Math.max(newlines, 2);
        }
      }
    }
    return {
      text: token.text,
      role,
      kind,
      spaceBefore: space_before,
      newlinesBefore: newlines,
      commentsBefore: comments,
      breakBefore: break_before,
      breakAfter: undefined,
      sourceIndent: source_indent(token, keep_indent || (this.options.keep_array_indentation && token.text === '['))
    };
  }

  statement() {
    const node = this.unterminated_statement();
    if (this.at_text(';') && !this.current.newlines && this.last_text === '}') { // `if (a) {};`
      node.children.push(this.take(false, 'forbid'));
    }
    return node;
  }

  unterminated_statement() {
    if (this.at_text('{') && !this.looks_like_object()) {
      return make_block('statement', [this.brace('block')]);
    }
    if (this.current.type === TOKEN.RESERVED) {
      switch (this.current.text) {
        case 'if':
          return this.if_statement();
        case 'try':
          return this.try_statement();
        case 'do':
          if (this.peek(1).text === '(' && this.peek(2) && this.peek(2).text === ')') {
            break; // a call, in broken code
          }
          return this.do_statement();
        case 'for':
        case 'while':
        case 'with':
          return this.clause([this.take(true)], true);
        case 'switch':
          return this.switch_statement();
      }
    }
    if (this.current.type === TOKEN.WORD && this.peek(1).text === ':' &&
      this.peek(2) && this.peek(2).type === TOKEN.RESERVED && labelled.has(this.peek(2).text)) {
      const label = [this.take(true), this.take(false, 'forbid')];
      const labelled_statement = this.statement();
      labelled_statement.breakBefore = 'forbid';
      label.push(labelled_statement);
      return make_block('statement', label);
    }
    const start = this.position;
    // A function gets a blank line above it, unless it has a comment there.
    let kind = 'statement';
    if (this.at_word('function') && !this.current.comments_before) {
      kind = 'functionStatement';
    } else if (this.current.type === TOKEN.OPERATOR && this.peek(1).text === 'function') {
      kind = 'invokedFunction'; // `!function() {}()`
    }
    const children = this.expression('statement');
    if (this.at_text(';')) {
      children.push(this.take(false, 'forbid'));
    }
    if (this.position === start) { // a stray closer
      children.push(this.take(true));
    }
    return make_block(kind, children);
  }

  // Part of a class body.
  member() {
    const start = this.position;
    const children = this.expression('member');
    if (this.at_text(';')) {
      children.push(this.take(false, 'forbid'));
    }
    if (this.position === start) {
      children.push(this.take(true));
    }
    return make_block('statement', children);
  }

  switch_statement() {
    const children = [this.take(true)];
    this.head(children);
    if (!this.at_text('{')) {
      children.push(this.body());
      return make_block('clause', children);
    }
    const cases = [this.take(true, undefined, 'open')];
    while (!is_closer(this.current)) {
      cases.push(this.at_word('case') || this.at_word('default') ? this.switch_case() : this.statement());
    }
    if (this.at_text('}')) {
      cases.push(this.take(true, undefined, 'close'));
    }
    children.push(make_block(this.options.jslint_happy ? 'flatBlock' : 'block', cases));
    return make_block('clause', children);
  }

  // `case x:` and the statements after it.
  switch_case() {
    const is_default = this.at_word('default');
    const label = [this.take(true)];
    if (!is_default) {
      label.push(...this.expression('case'));
    }
    if (this.at_text(':')) {
      label.push(this.take(false, 'forbid'));
    }
    const children = [make_block('caseLabel', label)];
    // Statements after `case x: {}` are not indented.
    const has_block = this.at_text('{');
    if (has_block) {
      children.push(this.brace('block'));
    }
    let runs_on = true;
    while (!is_closer(this.current) && !this.at_word('case') && !this.at_word('default')) {
      runs_on = !(this.current.type === TOKEN.RESERVED && leaves_case.has(this.current.text));
      children.push(this.statement());
    }
    // Comments like `// fallthrough` go with these statements, not the next case.
    if (runs_on && this.current.comments_before && !is_closer(this.current)) {
      const { comments, swallowed } = convert_comments(this.current.comments_before, false);
      const own_line = comments.findIndex(comment => comment.newlinesBefore > 0);
      if (own_line >= 0) {
        children.push(...comments_as_tokens(comments, own_line));
        this.current.comments_before = null;
        this.current.newlines += swallowed;
      } else {
        this.current.comments_before.restart();
      }
    }
    return make_block(has_block ? 'caseWithBlock' : 'case', children);
  }

  // Such as `while (...) body`, given the words that start it.
  clause(children, has_head, break_before) {
    if (has_head) {
      this.head(children);
    }
    children.push(this.body());
    return make_block('clause', children, break_before);
  }

  // The bracketed part of `if (...)`; missing in broken code.
  head(children) {
    if (this.at_text('(')) {
      const spaced = this.options.space_before_conditional || this.last_text === 'catch' || this.last_text === 'with';
      children.push(this.bracket('head', spaced, 'forbid'));
    }
  }

  body() {
    if (this.at_text(';')) {
      return this.take(false, 'forbid');
    }
    if (this.at_text('{')) {
      return this.brace('block');
    }
    if (is_closer(this.current)) {
      return { text: '', role: undefined, kind: undefined, spaceBefore: false, newlinesBefore: 0, commentsBefore: undefined, breakBefore: 'forbid', breakAfter: undefined, sourceIndent: undefined };
    }
    const break_before = this.at_word('if') || this.at_word('for') || this.at_word('while') || this.at_word('do') ? 'require' : 'allow';
    const node = this.statement();
    // Shares one indent with the clause if both break.
    if (node.kind === 'statement') {
      node.kind = 'bodyStatement';
    }
    node.breakBefore = break_before;
    return node;
  }

  // Whether `else`, `catch` or `finally` goes on the line of the `}` before it.
  // Not if the `}` closes something further in, as in `if (a) for (;;) {} else`.
  break_after_brace(previous) {
    const last = previous.children[previous.children.length - 1];
    let joins = false;
    if ((last.kind === 'block' || last.kind === 'inlineBlock') && !this.current.comments_before) {
      joins = this.options.brace_style === 'none' ? !this.current.newlines : this.options.brace_style === 'collapse';
    }
    return joins ? 'forbid' : 'require';
  }

  try_statement() {
    const children = [this.clause([this.take(true)], false)];
    while (this.at_word('catch') || this.at_word('finally')) {
      const break_before = this.break_after_brace(children[children.length - 1]);
      children.push(this.clause([this.take(true)], true, break_before));
    }
    return make_block('if', children);
  }

  if_statement() {
    const children = [this.clause([this.take(true)], true)];
    while (this.at_word('else')) {
      const break_before = this.break_after_brace(children[children.length - 1]);
      const words = [this.take(true)];
      const is_else_if = this.at_word('if') && !this.current.comments_before;
      if (is_else_if) {
        words.push(this.take(true, 'forbid'));
      }
      children.push(this.clause(words, is_else_if, break_before));
      if (!is_else_if) {
        break;
      }
    }
    return make_block('if', children);
  }

  do_statement() {
    const children = [this.take(true), this.body()];
    if (this.at_word('while')) {
      const last = children[1].kind;
      const has_braces = last === 'block' || last === 'inlineBlock';
      const end = [this.take(true, has_braces ? 'forbid' : this.last_text === '}' ? 'require' : undefined)];
      this.head(end);
      if (this.at_text(';')) {
        end.push(this.take(false, 'forbid'));
      }
      return make_block('doLoop', [make_block('clause', children), make_block('clause', end)]);
    }
    return make_block('clause', children);
  }

  looks_like_object() {
    const next = this.peek(1);
    if (!next || is_closer(next)) {
      return false;
    }
    const last = this.end_of_template(1); // of the first item
    const second = this.peek(last + 1);
    if (!second) {
      return false;
    }
    const third = second.text === ':' ? this.peek(last + 2) : undefined;
    if (second.text === ':' && third && third.type === TOKEN.RESERVED && labelled.has(third.text)) {
      return false; // `{ a: for (...) ... }`
    }
    if ((second.text === ':' || second.text === ',') &&
      (next.type === TOKEN.STRING || next.type === TOKEN.START_TEMPLATE_STRING || next.type === TOKEN.WORD || next.type === TOKEN.RESERVED)) {
      return true;
    }
    return (next.text === 'get' || next.text === 'set' || next.text === '...') &&
      (second.type === TOKEN.WORD || second.type === TOKEN.RESERVED);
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

  // With "preserve-inline", a block with no newline in it stays on one line.
  is_inline() {
    if (!this.options.brace_preserve_inline) {
      return false;
    }
    let depth = 0;
    let offset = 0;
    for (let token = this.current; token; token = this.peek(offset)) {
      if (offset > 0 && token.newlines) {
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
    const before = index => this.position >= index ? this.tokens[this.position - index].text : '';
    return before(1) === 'do' || (before(1) === ')' && before(2) === '(' && before(3) === 'function' &&
      this.peek(1).text === '}' && !this.peek(1).comments_before);
  }

  // Whether `{` stays on the line, whatever the source had.
  is_collapsed() {
    return this.options.brace_style !== 'expand' && this.options.brace_style !== 'none' && !this.is_inline() &&
      !(this.in_array && this.options.keep_array_indentation);
  }

  // A lone newline inside `{}` is dropped, but blank lines are kept. Comments
  // inside it get their own lines, apart from a `//` one on the line of the `{`.
  close_brace(children) {
    const close = this.take(true, undefined, 'close');
    const comments = close.commentsBefore;
    if (children.length === 1 && comments) {
      const start = comments.findIndex(comment => comment.newlinesBefore > 0 || !comment.toEndOfLine);
      if (start >= 0) {
        children.push(...comments_as_tokens(comments, start));
        close.commentsBefore = undefined;
      }
    } else if (children.length === 1 && (close.newlinesBefore < 2 || this.options.max_preserve_newlines < 2)) {
      close.newlinesBefore = 0;
    }
    children.push(close);
  }

  brace(kind, break_before, is_class) {
    const inline = this.is_inline();
    if (!break_before && (this.options.brace_style === 'expand' || this.options.brace_style === 'none') && this.stays_when_expanded()) {
      break_before = 'forbid';
    }
    const is_object = kind === 'object';
    const was_in_array = this.in_array;
    this.in_array = false;
    const open = this.take(true, undefined, 'open');
    if (this.options.brace_style === 'expand' && !inline && break_before !== 'forbid' && open.commentsBefore) {
      open.newlinesBefore = Math.max(open.newlinesBefore, 1); // the newline goes after the comments
    }
    const children = [open];
    while (!is_closer(this.current)) {
      if (!is_object) {
        children.push(is_class ? this.member() : this.statement());
        continue;
      }
      const property = this.expression('property');
      if (property.length) {
        children.push(make_block('property', property));
      }
      if (this.at_text(',')) {
        children.push(this.take(true, undefined, 'separator'));
      } else if (this.at_text(';')) {
        children.push(this.take(false, 'forbid'));
      }
    }
    this.in_array = was_in_array;
    if (this.at_text('}')) {
      this.current.ends_operand = is_object;
      this.close_brace(children);
    }
    if (inline) {
      kind = is_object ? 'inlineObject' : 'inlineBlock';
    }
    return make_block(kind, children, break_before);
  }

  bracket(kind, space_before, break_before) {
    const children = [this.take(space_before, undefined, 'open')];
    const was_in_array = this.in_array;
    this.in_array = kind === 'array';
    let row_end = '';
    while (!is_closer(this.current)) {
      const item = this.expression('item', kind);
      // Rows of a nested array always get their own lines.
      if (kind === 'array' && !this.options.keep_array_indentation && item.length && item[0].kind === 'array' && item[0].children &&
        (children.length === 1 || row_end === ']' || row_end === '}')) {
        const first = children.length > 1 && this.options.comma_first ? children[children.length - 1] : item[0];
        first.breakBefore = 'require';
      }
      row_end = this.last_text;
      if (item.length) {
        children.push(item.length === 1 ? item[0] : make_block('item', item));
      }
      if (this.at_text(',')) {
        const comma = this.take(true, undefined, 'separator');
        if (this.at_word('function') || (kind === 'array' && row_end === '}' &&
            (this.current.type === TOKEN.WORD || this.current.type === TOKEN.RESERVED))) {
          comma.kind = 'functionComma';
        }
        children.push(comma);
      } else if (this.at_text(';')) {
        children.push(this.take(true, undefined, 'separator', 'semicolon'));
      }
    }
    if (this.current.type === TOKEN.END_EXPR) {
      children.push(this.take(true, undefined, 'close'));
    }
    this.in_array = was_in_array;
    return make_block(kind, children, break_before);
  }

  // A template string. The code inside it is in the tree like any other code,
  // but all of it prints as it was.
  template(space_before, break_before) {
    const children = [this.take(space_before, break_before)];
    const was_in_template = this.in_template;
    this.in_template = true;
    while (this.current.type !== TOKEN.END_TEMPLATE_STRING && this.current.type !== TOKEN.EOF) {
      if (this.current.type === TOKEN.START_TEMPLATE_STRING) { // in broken code
        children.push(this.template());
      } else {
        children.push(this.current.text === '${' ? this.substitution() : this.take());
      }
    }
    if (this.current.type === TOKEN.END_TEMPLATE_STRING) {
      children.push(this.take());
    } else if (!was_in_template) { // never closed, so it has everything that is left
      children.push(make_token(source_text_with_comments(this.current), 0, false));
      this.current.comments_before = null;
    }
    this.in_template = was_in_template;
    if (!this.in_template) {
      children.slice(1).forEach(print_as_is);
    }
    return make_block('template', children, break_before);
  }

  substitution() {
    const children = [this.take()];
    while (this.current.type !== TOKEN.END_BLOCK && this.current.type !== TOKEN.EOF) {
      const nodes = this.expression('item');
      children.push(...(nodes.length ? nodes : [this.take()]));
    }
    if (this.current.type === TOKEN.END_BLOCK) {
      children.push(this.take());
    }
    return make_block('substitution', children);
  }

  // A flat run of operands and operators. The whole run gets one indent,
  // whatever the precedence, so there is nothing to gain from nesting.
  expression(context, list_kind) {
    const nodes = [];
    const start = this.position;
    const is_statement = context === 'statement' || context === 'member';
    const is_list = is_statement || context === 'property'; // may lack separators
    const is_declaration = is_statement && declarations.has(this.current.text);
    const has_body = context === 'member' || body_words.has(this.current.text);
    let is_class = false;
    let needs_body = false; // after `function` or `class`, until the `{`
    let after_label = false; // `previous` is a `:` that is not part of `?:`
    let previous;
    let is_operand = false; // whether `previous` ends an operand
    let glued = false; // no space after `previous`
    let ternary_depth = 0;
    let assigned = false;
    let is_method = false; // `name() {}` in an object

    while (!is_closer(this.current)) {
      const token = this.current;
      const { type, text } = token;
      const is_labelled = after_label;
      after_label = false;
      const last = previous ? previous.text : '';
      const after_restricted = previous !== undefined && previous.type === TOKEN.RESERVED && restricted.has(last);
      const break_before = after_restricted ? 'forbid' : undefined;

      if (type === TOKEN.SEMICOLON ||
        (is_statement && previous && this.ends_statement(token, previous, is_operand, has_body))) {
        break;
      }
      // Without a `;`, in `let a\n[b] = c` and `a = b()\n{ ... }`.
      if (is_statement && previous && token.newlines && is_operand && !has_body && (
          (text === '[' && is_declaration && !assigned) ||
          (type === TOKEN.START_BLOCK && previous.type === TOKEN.END_EXPR && assigned && !needs_body))) {
        break;
      }
      if (previous && is_list && (type === TOKEN.UNKNOWN || previous.type === TOKEN.UNKNOWN)) {
        break;
      }
      if (context === 'property' && previous && previous.type === TOKEN.END_BLOCK && (is_method || token.newlines) &&
        type !== TOKEN.OPERATOR && !never_continues.has(type)) {
        break;
      }
      // Without a `,`, as in QML.
      if (context === 'property' && is_operand && token.newlines && !word_operators.has(text) &&
        (type === TOKEN.WORD || type === TOKEN.RESERVED)) {
        break;
      }

      if (type === TOKEN.COMMA) {
        if (!is_statement) {
          break;
        }
        const comma = this.take(true, undefined, 'separator', is_declaration && assigned ? 'declaration' : 'comma');
        if (this.options.comma_first && this.at_word('function')) {
          comma.breakBefore = 'require';
        }
        nodes.push(comma);
        assigned = is_operand = glued = false;
      } else if (type === TOKEN.EQUALS) {
        const equals = this.take(true, undefined, 'separator', 'assign');
        equals.newlinesBefore = 0;
        nodes.push(equals);
        assigned = true;
        is_operand = glued = false;
      } else if (type === TOKEN.DOT) {
        // `1 .toFixed()` needs its space: `1.` is a complete number.
        nodes.push(this.take(/^\d+$/.test(last) && 'require', undefined, 'separator', last === ')' ? 'callDot' : 'dot'));
        is_operand = glued = false;
      } else if (text === '::') {
        nodes.push(this.take(false, 'forbid'));
        is_operand = false;
        glued = true;
      } else if (text === '*' && !is_operand && (!previous || last === 'function' || last === 'yield' || last === '.')) {
        nodes.push(this.take(!previous, previous && 'forbid')); // a generator, or `import a.*`
      } else if (type === TOKEN.OPERATOR && !is_operand && (prefix_operators.has(text) || !nodes.length)) {
        nodes.push(this.take(!glued || (/^[-+]/.test(text) && /^[-+]/.test(last)), break_before));
        glued = prefix_operators.has(text);
      } else if (type === TOKEN.OPERATOR && is_operand && (text === '++' || text === '--')) {
        nodes.push(this.take(false, 'forbid'));
      } else if (type === TOKEN.OPERATOR) {
        if (text === '?') {
          ternary_depth++;
        }
        if (text === ':' && ternary_depth === 0 && context === 'case') {
          break;
        }
        if (text === ':' && ternary_depth === 0) {
          const colon = this.take(false, 'forbid');
          if (!this.at_text('{') || this.options.brace_style !== 'expand' || this.is_inline()) {
            colon.breakAfter = 'forbid';
          }
          after_label = is_statement;
          nodes.push(colon);
        } else {
          if (text === ':') {
            ternary_depth--;
          }
          const kind = text === '=>' ? 'arrow' : text === ':' || positionable.has(text) ? 'operator' : 'otherOperator';
          nodes.push(this.take(true, undefined, 'separator', kind));
        }
        is_operand = glued = false;
      } else if (type === TOKEN.START_BLOCK) {
        const is_object = !is_class && (this.looks_like_object() || (last !== '=>' && !is_operand && !is_labelled &&
          (!previous || previous.type === TOKEN.EQUALS || previous.type === TOKEN.OPERATOR || after_restricted || last === 'default')));
        // `{` stays beside these even when braces are expanded.
        let brace_break;
        if ((previous && previous.type === TOKEN.EQUALS) || after_restricted) {
          brace_break = 'forbid';
        } else if (context === 'item' && !previous) {
          const after_comma = this.tokens[start - 1].text === ',';
          if (this.is_collapsed() && !(after_comma && (list_kind === 'array' || this.current.comments_before))) {
            brace_break = 'forbid';
          }
        } else if (last === '=>' && this.is_collapsed()) {
          brace_break = 'forbid';
        }
        needs_body = false;
        is_method = context === 'property' && last === ')';
        nodes.push(this.brace(is_object ? 'object' : 'block', brace_break, is_class));
        is_class = false;
        is_operand = true;
        glued = false;
      } else if (type === TOKEN.START_EXPR) {
        const kind = text !== '[' ? 'call' : is_operand ? 'index' : 'array';
        const is_named = text === '(' && (context === 'member' || context === 'property') && nodes.length === 1 &&
          (word_operators.has(last) || previous.type === TOKEN.RESERVED); // `in() {}`
        const follows = is_operand || is_named || call_words.has(last) || (last === '*' && !is_operand && nodes.length > 1 && nodes[nodes.length - 1].breakBefore === 'forbid');
        const spaced = text === '(' && this.space_after_function(last, context, assigned);
        nodes.push(this.bracket(kind, spaced || (!glued && !follows), follows ? 'forbid' : break_before));
        is_operand = true;
        glued = false;
      } else {
        if (is_declaration && !previous) {
          nodes.push(this.take(true, undefined, 'separator', 'declarationWord'));
        } else {
          // In `a, function() {}` outside brackets, the function gets a new line.
          const starts_line = is_statement && text === 'function' && last === ',' && !this.options.comma_first;
          const is_tagged = is_operand && text[0] === '`' && !token.newlines && !token.whitespace_before;
          const spaced = !is_tagged && (!glued || text === 'function');
          const line_break = starts_line ? 'require' : break_before;
          nodes.push(type === TOKEN.START_TEMPLATE_STRING ? this.template(spaced, line_break) : this.take(spaced, line_break));
        }
        if (type === TOKEN.RESERVED && text === 'class' && last !== '.' && !this.at_text(':')) {
          is_class = true;
        }
        needs_body = needs_body || text === 'function' || text === 'class';
        glued = false;
        is_operand = type !== TOKEN.RESERVED || last === '.' || value_words.has(text) ||
          (name_words.has(text) && (previous !== undefined || context !== 'property'));
      }
      previous = this.tokens[this.position - 1];
    }
    return nodes;
  }

  // For `(` after `last`: whether it is a function's, and gets a space.
  space_after_function(last, context, assigned) {
    const previous = this.tokens[this.position - 1];
    let start = this.tokens[this.position - 2];
    if (!start) {
      return last === 'function' && this.options.space_after_anon_function;
    }
    if (last === 'function' || last === 'typeof' ||
      (last === '*' && (start.text === 'function' || start.text === 'yield'))) {
      return previous.type !== TOKEN.WORD && this.options.space_after_anon_function;
    }
    if (!this.options.space_after_named_function || previous.type !== TOKEN.WORD) {
      return false;
    }
    if (start.text === '*') {
      start = this.tokens[this.position - 3] || start;
    }
    return start.text === 'function' || start.text === 'async' || (context === 'member' && !assigned) ||
      (context === 'property' && (start.text === '{' || start.text === ','));
  }

  // Semicolons are optional, so a newline may end a statement.
  ends_statement(token, previous, is_operand, has_body) {
    if (this.at_word('else') || (this.at_word('default') && this.peek(1).text === ':')) {
      return true;
    }
    const on_new_line = token.newlines > 0 || follows_comment_line(token);
    if (previous.type === TOKEN.END_BLOCK) {
      if (token.text === 'from') {
        return false;
      }
      if (has_body) {
        return token.type !== TOKEN.START_EXPR || on_new_line;
      }
    }
    if (previous.type === TOKEN.RESERVED && restricted.has(previous.text)) {
      return on_new_line;
    }
    if (is_operand && token.type === TOKEN.RESERVED && line_starters.has(token.text) && previous.text !== 'declare') {
      const before = this.tokens[this.position - 2];
      const is_qml = previous.text === 'property' && !(before && before.type === TOKEN.DOT); // `property var x`
      return !is_qml || on_new_line;
    }
    if (!is_operand || (!on_new_line && previous.type !== TOKEN.END_BLOCK)) {
      return false;
    }
    if (never_continues.has(token.type)) {
      return token.text === '++' || token.text === '--' || token.text === '!' || token.text === '~';
    }
    return !word_operators.has(token.text) && token.type !== TOKEN.START_BLOCK;
  }
}

function parse(tokenizer, options, has_preserved) {
  return new Parser(tokenizer, options, has_preserved).root();
}

module.exports.parse = parse;
