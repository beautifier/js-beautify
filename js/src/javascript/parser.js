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

function make_token(text, newlines) {
  return { text, role: undefined, kind: undefined, spaceBefore: true, newlinesBefore: newlines, commentsBefore: undefined, breakBefore: undefined, breakAfter: undefined, sourceIndent: undefined };
}

function source_text(token) {
  return '\n'.repeat(token.newlines) + token.whitespace_before + token.text;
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

function parse(token_stream, options, has_preserved) {
  let tokens = [];
  for (let token = token_stream.next(); token; token = token_stream.next()) {
    tokens.push(token);
  }
  if (has_preserved) {
    tokens = merge_preserved(tokens);
  }
  const first_comment = tokens[0].comments_before ? tokens[0].comments_before.peek().text : '';
  let position = 0;
  let current = tokens[0];
  let last_text = '';
  let in_array = false; // directly in one, not in a call or braces inside it

  const at_text = text => current.text === text && current.type !== TOKEN.STRING;
  const at_word = word => current.type === TOKEN.RESERVED && current.text === word;

  function take(space_before, break_before, role, kind) {
    const token = current;
    current = tokens[++position];
    if (token.text) {
      last_text = token.text;
    }
    let newlines = token.newlines;
    const keep_indent = options.keep_array_indentation && in_array;
    let comments;
    if (token.comments_before) {
      const converted = convert_comments(token.comments_before, keep_indent);
      comments = converted.comments;
      newlines += converted.swallowed;
      if (position === 1 && /^#!/.test(first_comment)) { // gets a blank line after it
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
      sourceIndent: source_indent(token, keep_indent || (options.keep_array_indentation && token.text === '['))
    };
  }

  function statement() {
    const node = unterminated_statement();
    if (at_text(';') && !current.newlines && last_text === '}') { // `if (a) {};`
      node.children.push(take(false, 'forbid'));
    }
    return node;
  }

  function unterminated_statement() {
    if (at_text('{') && !looks_like_object()) {
      return make_block('statement', [brace('block')]);
    }
    if (current.type === TOKEN.RESERVED) {
      switch (current.text) {
        case 'if':
          return if_statement();
        case 'try':
          return try_statement();
        case 'do':
          if (tokens[position + 1].text === '(' && tokens[position + 2].text === ')') {
            break; // a call, in broken code
          }
          return do_statement();
        case 'for':
        case 'while':
        case 'with':
          return clause([take(true)], true);
        case 'switch':
          return switch_statement();
      }
    }
    if (current.type === TOKEN.WORD && tokens[position + 1].text === ':' &&
      tokens[position + 2] && tokens[position + 2].type === TOKEN.RESERVED && labelled.has(tokens[position + 2].text)) {
      const label = [take(true), take(false, 'forbid')];
      const labelled_statement = statement();
      labelled_statement.breakBefore = 'forbid';
      label.push(labelled_statement);
      return make_block('statement', label);
    }
    const start = position;
    // A function gets a blank line above it, unless it has a comment there.
    let kind = 'statement';
    if (at_word('function') && !current.comments_before) {
      kind = 'functionStatement';
    } else if (current.type === TOKEN.OPERATOR && tokens[position + 1].text === 'function') {
      kind = 'invokedFunction'; // `!function() {}()`
    }
    const children = expression('statement');
    if (at_text(';')) {
      children.push(take(false, 'forbid'));
    }
    if (position === start) { // a stray closer
      children.push(take(true));
    }
    return make_block(kind, children);
  }

  // Part of a class body.
  function member() {
    const start = position;
    const children = expression('member');
    if (at_text(';')) {
      children.push(take(false, 'forbid'));
    }
    if (position === start) {
      children.push(take(true));
    }
    return make_block('statement', children);
  }

  function switch_statement() {
    const children = [take(true)];
    head(children);
    if (!at_text('{')) {
      children.push(body());
      return make_block('clause', children);
    }
    const cases = [take(true, undefined, 'open')];
    while (!is_closer(current)) {
      cases.push(at_word('case') || at_word('default') ? switch_case() : statement());
    }
    if (at_text('}')) {
      cases.push(take(true, undefined, 'close'));
    }
    children.push(make_block(options.jslint_happy ? 'flatBlock' : 'block', cases));
    return make_block('clause', children);
  }

  // `case x:` and the statements after it.
  function switch_case() {
    const is_default = at_word('default');
    const label = [take(true)];
    if (!is_default) {
      label.push(...expression('case'));
    }
    if (at_text(':')) {
      label.push(take(false, 'forbid'));
    }
    const children = [make_block('caseLabel', label)];
    // Statements after `case x: {}` are not indented.
    const has_block = at_text('{');
    if (has_block) {
      children.push(brace('block'));
    }
    let runs_on = true;
    while (!is_closer(current) && !at_word('case') && !at_word('default')) {
      runs_on = !(current.type === TOKEN.RESERVED && leaves_case.has(current.text));
      children.push(statement());
    }
    // Comments like `// fallthrough` go with these statements, not the next case.
    if (runs_on && current.comments_before && !is_closer(current)) {
      const { comments, swallowed } = convert_comments(current.comments_before, false);
      const own_line = comments.findIndex(comment => comment.newlinesBefore > 0);
      if (own_line >= 0) {
        children.push(...comments_as_tokens(comments, own_line));
        current.comments_before = null;
        current.newlines += swallowed;
      } else {
        current.comments_before.restart();
      }
    }
    return make_block(has_block ? 'caseWithBlock' : 'case', children);
  }

  // Such as `while (...) body`, given the words that start it.
  function clause(children, has_head, break_before) {
    if (has_head) {
      head(children);
    }
    children.push(body());
    return make_block('clause', children, break_before);
  }

  // The bracketed part of `if (...)`; missing in broken code.
  function head(children) {
    if (at_text('(')) {
      const spaced = options.space_before_conditional || last_text === 'catch' || last_text === 'with';
      children.push(bracket('head', spaced, 'forbid'));
    }
  }

  function body() {
    if (at_text(';')) {
      return take(false, 'forbid');
    }
    if (at_text('{')) {
      return brace('block');
    }
    if (is_closer(current)) {
      return { text: '', role: undefined, kind: undefined, spaceBefore: false, newlinesBefore: 0, commentsBefore: undefined, breakBefore: 'forbid', breakAfter: undefined, sourceIndent: undefined };
    }
    const break_before = at_word('if') || at_word('for') || at_word('while') || at_word('do') ? 'require' : 'allow';
    const node = statement();
    // Shares one indent with the clause if both break.
    if (node.kind === 'statement') {
      node.kind = 'bodyStatement';
    }
    node.breakBefore = break_before;
    return node;
  }

  // Whether `else`, `catch` or `finally` goes on the line of the `}` before it.
  // Not if the `}` closes something further in, as in `if (a) for (;;) {} else`.
  function break_after_brace(previous) {
    const last = previous.children[previous.children.length - 1];
    let joins = false;
    if ((last.kind === 'block' || last.kind === 'inlineBlock') && !current.comments_before) {
      joins = options.brace_style === 'none' ? !current.newlines : options.brace_style === 'collapse';
    }
    return joins ? 'forbid' : 'require';
  }

  function try_statement() {
    const children = [clause([take(true)], false)];
    while (at_word('catch') || at_word('finally')) {
      const break_before = break_after_brace(children[children.length - 1]);
      children.push(clause([take(true)], true, break_before));
    }
    return make_block('if', children);
  }

  function if_statement() {
    const children = [clause([take(true)], true)];
    while (at_word('else')) {
      const break_before = break_after_brace(children[children.length - 1]);
      const words = [take(true)];
      const is_else_if = at_word('if') && !current.comments_before;
      if (is_else_if) {
        words.push(take(true, 'forbid'));
      }
      children.push(clause(words, is_else_if, break_before));
      if (!is_else_if) {
        break;
      }
    }
    return make_block('if', children);
  }

  function do_statement() {
    const children = [take(true), body()];
    if (at_word('while')) {
      const last = children[1].kind;
      const has_braces = last === 'block' || last === 'inlineBlock';
      const end = [take(true, has_braces ? 'forbid' : last_text === '}' ? 'require' : undefined)];
      head(end);
      if (at_text(';')) {
        end.push(take(false, 'forbid'));
      }
      return make_block('doLoop', [make_block('clause', children), make_block('clause', end)]);
    }
    return make_block('clause', children);
  }

  function looks_like_object() {
    const next = tokens[position + 1];
    const second = tokens[position + 2];
    if (!next || !second) {
      return false;
    }
    const third = tokens[position + 3];
    if (second.text === ':' && third && third.type === TOKEN.RESERVED && labelled.has(third.text)) {
      return false; // `{ a: for (...) ... }`
    }
    if ((second.text === ':' || second.text === ',') &&
      (next.type === TOKEN.STRING || next.type === TOKEN.WORD || next.type === TOKEN.RESERVED)) {
      return true;
    }
    return (next.text === 'get' || next.text === 'set' || next.text === '...') &&
      (second.type === TOKEN.WORD || second.type === TOKEN.RESERVED);
  }

  // With "preserve-inline", a block with no newline in it stays on one line.
  function is_inline() {
    if (!options.brace_preserve_inline) {
      return false;
    }
    let depth = 0;
    for (let i = position; i < tokens.length; i++) {
      if (i > position && tokens[i].newlines) {
        return false;
      }
      if (tokens[i].type === TOKEN.START_BLOCK) {
        depth++;
      } else if (tokens[i].type === TOKEN.END_BLOCK && --depth === 0) {
        return true;
      }
    }
    return false;
  }

  // `do {`, and `function() {}` with nothing in it.
  function stays_when_expanded() {
    const before = index => position >= index ? tokens[position - index].text : '';
    return before(1) === 'do' || (before(1) === ')' && before(2) === '(' && before(3) === 'function' &&
      tokens[position + 1].text === '}' && !tokens[position + 1].comments_before);
  }

  // Whether `{` stays on the line, whatever the source had.
  function is_collapsed() {
    return options.brace_style !== 'expand' && options.brace_style !== 'none' && !is_inline() &&
      !(in_array && options.keep_array_indentation);
  }

  // A lone newline inside `{}` is dropped, but blank lines are kept. Comments
  // inside it get their own lines, apart from a `//` one on the line of the `{`.
  function close_brace(children) {
    const close = take(true, undefined, 'close');
    const comments = close.commentsBefore;
    if (children.length === 1 && comments) {
      const start = comments.findIndex(comment => comment.newlinesBefore > 0 || !comment.toEndOfLine);
      if (start >= 0) {
        children.push(...comments_as_tokens(comments, start));
        close.commentsBefore = undefined;
      }
    } else if (children.length === 1 && (close.newlinesBefore < 2 || options.max_preserve_newlines < 2)) {
      close.newlinesBefore = 0;
    }
    children.push(close);
  }

  function brace(kind, break_before, is_class) {
    const inline = is_inline();
    if (!break_before && (options.brace_style === 'expand' || options.brace_style === 'none') && stays_when_expanded()) {
      break_before = 'forbid';
    }
    const is_object = kind === 'object';
    const was_in_array = in_array;
    in_array = false;
    const open = take(true, undefined, 'open');
    if (options.brace_style === 'expand' && !inline && break_before !== 'forbid' && open.commentsBefore) {
      open.newlinesBefore = Math.max(open.newlinesBefore, 1); // the newline goes after the comments
    }
    const children = [open];
    while (!is_closer(current)) {
      if (!is_object) {
        children.push(is_class ? member() : statement());
        continue;
      }
      const property = expression('property');
      if (property.length) {
        children.push(make_block('property', property));
      }
      if (at_text(',')) {
        children.push(take(true, undefined, 'separator'));
      } else if (at_text(';')) {
        children.push(take(false, 'forbid'));
      }
    }
    in_array = was_in_array;
    if (at_text('}')) {
      close_brace(children);
    }
    if (inline) {
      kind = is_object ? 'inlineObject' : 'inlineBlock';
    }
    return make_block(kind, children, break_before);
  }

  function bracket(kind, space_before, break_before) {
    const children = [take(space_before, undefined, 'open')];
    const was_in_array = in_array;
    in_array = kind === 'array';
    let row_end = '';
    while (!is_closer(current)) {
      const item = expression('item', kind);
      // Rows of a nested array always get their own lines.
      if (kind === 'array' && !options.keep_array_indentation && item.length && item[0].kind === 'array' && item[0].children &&
        (children.length === 1 || row_end === ']' || row_end === '}')) {
        const first = children.length > 1 && options.comma_first ? children[children.length - 1] : item[0];
        first.breakBefore = 'require';
      }
      row_end = last_text;
      if (item.length) {
        children.push(item.length === 1 ? item[0] : make_block('item', item));
      }
      if (at_text(',')) {
        const comma = take(true, undefined, 'separator');
        if (at_word('function') || (kind === 'array' && row_end === '}' &&
            (current.type === TOKEN.WORD || current.type === TOKEN.RESERVED))) {
          comma.kind = 'functionComma';
        }
        children.push(comma);
      } else if (at_text(';')) {
        children.push(take(true, undefined, 'separator', 'semicolon'));
      }
    }
    if (current.type === TOKEN.END_EXPR) {
      children.push(take(true, undefined, 'close'));
    }
    in_array = was_in_array;
    return make_block(kind, children, break_before);
  }

  // A flat run of operands and operators. The whole run gets one indent,
  // whatever the precedence, so there is nothing to gain from nesting.
  function expression(context, list_kind) {
    const nodes = [];
    const start = position;
    const is_statement = context === 'statement' || context === 'member';
    const is_list = is_statement || context === 'property'; // may lack separators
    const is_declaration = is_statement && declarations.has(current.text);
    const has_body = context === 'member' || body_words.has(current.text);
    let is_class = false;
    let needs_body = false; // after `function` or `class`, until the `{`
    let after_label = false; // `previous` is a `:` that is not part of `?:`
    let previous;
    let is_operand = false; // whether `previous` ends an operand
    let glued = false; // no space after `previous`
    let ternary_depth = 0;
    let assigned = false;
    let is_method = false; // `name() {}` in an object

    while (!is_closer(current)) {
      const token = current;
      const { type, text } = token;
      const is_labelled = after_label;
      after_label = false;
      const last = previous ? previous.text : '';
      const after_restricted = previous !== undefined && previous.type === TOKEN.RESERVED && restricted.has(last);
      const break_before = after_restricted ? 'forbid' : undefined;

      if (type === TOKEN.SEMICOLON ||
        (is_statement && previous && ends_statement(token, previous, is_operand, has_body))) {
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
        const comma = take(true, undefined, 'separator', is_declaration && assigned ? 'declaration' : 'comma');
        if (options.comma_first && at_word('function')) {
          comma.breakBefore = 'require';
        }
        nodes.push(comma);
        assigned = is_operand = glued = false;
      } else if (type === TOKEN.EQUALS) {
        const equals = take(true, undefined, 'separator', 'assign');
        equals.newlinesBefore = 0;
        nodes.push(equals);
        assigned = true;
        is_operand = glued = false;
      } else if (type === TOKEN.DOT) {
        // `1 .toFixed()` needs its space: `1.` is a complete number.
        nodes.push(take(/^\d+$/.test(last) && 'require', undefined, 'separator', last === ')' ? 'callDot' : 'dot'));
        is_operand = glued = false;
      } else if (text === '::') {
        nodes.push(take(false, 'forbid'));
        is_operand = false;
        glued = true;
      } else if (text === '*' && !is_operand && (!previous || last === 'function' || last === 'yield' || last === '.')) {
        nodes.push(take(!previous, previous && 'forbid')); // a generator, or `import a.*`
      } else if (type === TOKEN.OPERATOR && !is_operand && (prefix_operators.has(text) || !nodes.length)) {
        nodes.push(take(!glued || (/^[-+]/.test(text) && /^[-+]/.test(last)), break_before));
        glued = prefix_operators.has(text);
      } else if (type === TOKEN.OPERATOR && is_operand && (text === '++' || text === '--')) {
        nodes.push(take(false, 'forbid'));
      } else if (type === TOKEN.OPERATOR) {
        if (text === '?') {
          ternary_depth++;
        }
        if (text === ':' && ternary_depth === 0 && context === 'case') {
          break;
        }
        if (text === ':' && ternary_depth === 0) {
          const colon = take(false, 'forbid');
          if (!at_text('{') || options.brace_style !== 'expand' || is_inline()) {
            colon.breakAfter = 'forbid';
          }
          after_label = is_statement;
          nodes.push(colon);
        } else {
          if (text === ':') {
            ternary_depth--;
          }
          const kind = text === '=>' ? 'arrow' : text === ':' || positionable.has(text) ? 'operator' : 'otherOperator';
          nodes.push(take(true, undefined, 'separator', kind));
        }
        is_operand = glued = false;
      } else if (type === TOKEN.START_BLOCK) {
        const is_object = !is_class && (looks_like_object() || (last !== '=>' && !is_operand && !is_labelled &&
          (!previous || previous.type === TOKEN.EQUALS || previous.type === TOKEN.OPERATOR || after_restricted || last === 'default')));
        // `{` stays beside these even when braces are expanded.
        let brace_break;
        if ((previous && previous.type === TOKEN.EQUALS) || last === 'return' || last === 'throw') {
          brace_break = 'forbid';
        } else if (context === 'item' && !previous) {
          const after_comma = tokens[start - 1].text === ',';
          if (is_collapsed() && !(after_comma && (list_kind === 'array' || current.comments_before))) {
            brace_break = 'forbid';
          }
        } else if (last === '=>' && is_collapsed()) {
          brace_break = 'forbid';
        }
        needs_body = false;
        is_method = context === 'property' && last === ')';
        nodes.push(brace(is_object ? 'object' : 'block', brace_break, is_class));
        is_class = false;
        is_operand = true;
        glued = false;
      } else if (type === TOKEN.START_EXPR) {
        const kind = text !== '[' ? 'call' : is_operand ? 'index' : 'array';
        const is_named = text === '(' && (context === 'member' || context === 'property') && nodes.length === 1 &&
          (word_operators.has(last) || previous.type === TOKEN.RESERVED); // `in() {}`
        const follows = is_operand || is_named || call_words.has(last) || (last === '*' && !is_operand && nodes.length > 1 && nodes[nodes.length - 1].breakBefore === 'forbid');
        const spaced = text === '(' && space_after_function(last, context, assigned);
        nodes.push(bracket(kind, spaced || (!glued && !follows), follows ? 'forbid' : break_before));
        is_operand = true;
        glued = false;
      } else {
        if (is_declaration && !previous) {
          nodes.push(take(true, undefined, 'separator', 'declarationWord'));
        } else {
          // In `a, function() {}` outside brackets, the function gets a new line.
          const starts_line = is_statement && text === 'function' && last === ',' && !options.comma_first;
          const is_tagged = is_operand && text[0] === '`' && !token.newlines && !token.whitespace_before;
          nodes.push(take(!is_tagged && (!glued || text === 'function'), starts_line ? 'require' : break_before));
        }
        if (type === TOKEN.RESERVED && text === 'class' && last !== '.' && !at_text(':')) {
          is_class = true;
        }
        needs_body = needs_body || text === 'function' || text === 'class';
        glued = false;
        is_operand = type !== TOKEN.RESERVED || last === '.' || value_words.has(text) ||
          (name_words.has(text) && (previous !== undefined || context !== 'property'));
      }
      previous = tokens[position - 1];
    }
    return nodes;
  }

  // For `(` after `last`: whether it is a function's, and gets a space.
  function space_after_function(last, context, assigned) {
    const previous = tokens[position - 1];
    let start = tokens[position - 2];
    if (!start) {
      return last === 'function' && options.space_after_anon_function;
    }
    if (last === 'function' || last === 'typeof' ||
      (last === '*' && (start.text === 'function' || start.text === 'yield'))) {
      return previous.type !== TOKEN.WORD && options.space_after_anon_function;
    }
    if (!options.space_after_named_function || previous.type !== TOKEN.WORD) {
      return false;
    }
    if (start.text === '*') {
      start = tokens[position - 3] || start;
    }
    return start.text === 'function' || start.text === 'async' || (context === 'member' && !assigned) ||
      (context === 'property' && (start.text === '{' || start.text === ','));
  }

  // Semicolons are optional, so a newline may end a statement.
  function ends_statement(token, previous, is_operand, has_body) {
    if (at_word('else') || (tokens[position + 1].text === ':' && at_word('default'))) {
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
      const before = tokens[position - 2];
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

  const children = [];
  while (current.type !== TOKEN.EOF) {
    children.push(statement());
  }
  // The end of the input, which holds any comments left over.
  const end = take(false, undefined, 'close');
  end.newlinesBefore = 0;
  children.push(end);
  return make_block('root', children);
}

module.exports.parse = parse;
