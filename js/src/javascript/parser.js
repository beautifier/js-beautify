/*jshint esversion: 11, node: true */

// Builds a tree of blocks and tokens from JavaScript, for core/layout.js.
//
// This is a loose structural parser, not a full one: it accepts broken and
// incomplete code, and every token and comment ends up in the tree.
// Not covered yet: e4x.

'use strict';

const { TOKEN, positionable_operators } = require('./tokenizer');

const positionable = new Set(positionable_operators);
const prefix_operators = new Set(['!', '~', '+', '-', '++', '--', '...']);
const word_operators = new Set(['in', 'of', 'instanceof', 'as']);
const restricted = new Set(['async', 'break', 'continue', 'return', 'throw', 'yield']);
const line_starters = new Set(['var', 'let', 'const', 'return', 'if', 'for', 'while', 'do', 'switch', 'try', 'throw', 'break', 'continue']);
const declarations = new Set(['var', 'let', 'const']);
const body_words = new Set(['function', 'class', 'try', 'async', 'export']);
const call_words = new Set(['function', 'typeof', 'super', 'import']);
const value_words = new Set(['this', 'null', 'true', 'false', 'super']);
const name_words = new Set(['get', 'set', 'as', 'from']); // reserved in some places only
const never_continues = new Set([TOKEN.OPERATOR, TOKEN.DOT, TOKEN.COMMA, TOKEN.EQUALS, TOKEN.START_EXPR]);

// Blocks and tokens always get the same properties in the same order, which
// keeps them fast to read.
function make_block(kind, children, break_before) {
  return { kind, children, breakInside: undefined, breakBefore: break_before, breakAfter: undefined };
}

function is_closer(token) {
  return token.type === TOKEN.END_EXPR || token.type === TOKEN.END_BLOCK || token.type === TOKEN.EOF;
}

function convert_comments(stream) {
  const comments = [];
  // Unknown text counts as a comment here. For `#!` and `#include` lines, it
  // includes the newline after them.
  let swallowed = 0;
  for (let comment = stream.next(); comment; comment = stream.next()) {
    const ends_line = comment.text.endsWith('\n');
    const indent = comment.whitespace_before;
    let text = comment.text.trimEnd();
    let align = false;
    if (text.includes('\n')) {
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
      alignLines: align
    });
    swallowed = ends_line ? 1 : 0;
  }
  return { comments, swallowed };
}

function parse(token_stream, options) {
  const tokens = [];
  for (let token = token_stream.next(); token; token = token_stream.next()) {
    tokens.push(token);
  }
  let position = 0;
  let current = tokens[0];
  let last_text = '';

  const at_text = text => current.text === text && current.type !== TOKEN.STRING;
  const at_word = word => current.type === TOKEN.RESERVED && current.text === word;

  function take(space_before, break_before, role, kind) {
    const token = current;
    current = tokens[++position];
    if (token.text) {
      last_text = token.text;
    }
    let newlines = token.newlines;
    let comments;
    if (token.comments_before) {
      const converted = convert_comments(token.comments_before);
      comments = converted.comments;
      newlines += converted.swallowed;
    }
    return {
      text: token.text,
      role,
      kind,
      spaceBefore: space_before,
      newlinesBefore: newlines,
      commentsBefore: comments,
      breakBefore: break_before,
      breakAfter: undefined
    };
  }

  function statement() {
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
          return do_statement();
        case 'for':
        case 'while':
        case 'with':
          return clause([take(true)], true);
        case 'switch':
          return switch_statement();
      }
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
    children.push(make_block('block', cases));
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
    while (!is_closer(current) && !at_word('case') && !at_word('default')) {
      children.push(statement());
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
      children.push(bracket('head', true, 'forbid'));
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
      return { text: '', role: undefined, kind: undefined, spaceBefore: false, newlinesBefore: 0, commentsBefore: undefined, breakBefore: 'forbid', breakAfter: undefined };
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
      const is_else_if = at_word('if');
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
      children.push(take(true, 'forbid'));
      head(children);
    }
    if (at_text(';')) {
      children.push(take(false, 'forbid'));
    }
    return make_block('clause', children);
  }

  function looks_like_object() {
    const next = tokens[position + 1];
    const second = tokens[position + 2];
    if (!next || !second) {
      return false;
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

  function brace(kind, break_before) {
    const inline = is_inline();
    const is_object = kind === 'object';
    const children = [take(true, undefined, 'open')];
    while (!is_closer(current)) {
      if (!is_object) {
        children.push(statement());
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
    if (at_text('}')) {
      children.push(take(true, undefined, 'close'));
    }
    if (inline) {
      kind = is_object ? 'inlineObject' : 'inlineBlock';
    }
    return make_block(kind, children, break_before);
  }

  function bracket(kind, space_before, break_before) {
    const children = [take(space_before, undefined, 'open')];
    let row_end = '';
    while (!is_closer(current)) {
      const item = expression('item');
      // Rows of a nested array always get their own lines.
      if (kind === 'array' && item.length && item[0].kind === 'array' && item[0].children &&
        (children.length === 1 || row_end === ']' || row_end === '}')) {
        const first = children.length > 1 && options.comma_first ? children[children.length - 1] : item[0];
        first.breakBefore = 'require';
      }
      row_end = last_text;
      if (item.length) {
        children.push(item.length === 1 ? item[0] : make_block('item', item));
      }
      if (at_text(',')) {
        children.push(take(true, undefined, 'separator'));
      } else if (at_text(';')) {
        children.push(take(true, undefined, 'separator', 'semicolon'));
      }
    }
    if (current.type === TOKEN.END_EXPR) {
      children.push(take(true, undefined, 'close'));
    }
    return make_block(kind, children, break_before);
  }

  // A flat run of operands and operators. The whole run gets one indent,
  // whatever the precedence, so there is nothing to gain from nesting.
  function expression(context) {
    const nodes = [];
    const start = position;
    const is_statement = context === 'statement';
    const is_declaration = is_statement && declarations.has(current.text);
    const has_body = body_words.has(current.text);
    let previous;
    let is_operand = false; // whether `previous` ends an operand
    let glued = false; // no space after `previous`
    let ternary_depth = 0;
    let assigned = false;

    while (!is_closer(current)) {
      const token = current;
      const { type, text } = token;
      const last = previous ? previous.text : '';
      const after_restricted = previous !== undefined && previous.type === TOKEN.RESERVED && restricted.has(last);
      const break_before = after_restricted ? 'forbid' : undefined;

      if (type === TOKEN.SEMICOLON ||
        (is_statement && previous && ends_statement(token, previous, is_operand, has_body))) {
        break;
      }

      if (type === TOKEN.COMMA) {
        if (!is_statement) {
          break;
        }
        nodes.push(take(true, undefined, 'separator', is_declaration && assigned ? 'declaration' : 'comma'));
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
      } else if (type === TOKEN.OPERATOR && !is_operand && (prefix_operators.has(text) || !nodes.length)) {
        nodes.push(take(!glued || (/^[-+]/.test(text) && /^[-+]/.test(last)), break_before));
        glued = true;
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
          colon.breakAfter = 'forbid';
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
        const is_labelled = is_statement && last === ':' && ternary_depth === 0;
        const is_object = looks_like_object() || (last !== '=>' && !is_operand && !is_labelled &&
          (!previous || previous.type === TOKEN.EQUALS || previous.type === TOKEN.OPERATOR || after_restricted || last === 'default'));
        // `{` stays beside these even when braces are expanded.
        const stays = (previous && previous.type === TOKEN.EQUALS) || last === 'return' || last === 'throw' ||
          (!previous && start > 0 && tokens[start - 1].type === TOKEN.START_EXPR && options.brace_style === 'collapse');
        nodes.push(brace(is_object ? 'object' : 'block', stays ? 'forbid' : undefined));
        is_operand = true;
        glued = false;
      } else if (type === TOKEN.START_EXPR) {
        const kind = text !== '[' ? 'call' : is_operand ? 'index' : 'array';
        const follows = is_operand || call_words.has(last);
        nodes.push(bracket(kind, !glued && !follows, follows ? 'forbid' : break_before));
        is_operand = true;
        glued = false;
      } else {
        if (is_declaration && !previous) {
          nodes.push(take(true, undefined, 'separator', 'declarationWord'));
        } else {
          // In `a, function() {}` outside brackets, the function gets a new line.
          const starts_line = is_statement && text === 'function' && last === ',';
          nodes.push(take(!glued || text === 'function', starts_line ? 'require' : break_before));
        }
        glued = false;
        is_operand = type !== TOKEN.RESERVED || last === '.' || value_words.has(text) ||
          (name_words.has(text) && (previous !== undefined || context !== 'property'));
      }
      previous = tokens[position - 1];
    }
    return nodes;
  }

  // Semicolons are optional, so a newline may end a statement.
  function ends_statement(token, previous, is_operand, has_body) {
    if (at_word('else')) {
      return true;
    }
    if (previous.type === TOKEN.END_BLOCK) {
      if (token.text === 'from') {
        return false;
      }
      if (has_body) {
        return token.type !== TOKEN.START_EXPR;
      }
    }
    if (previous.type === TOKEN.RESERVED && restricted.has(previous.text)) {
      return token.newlines > 0;
    }
    if (is_operand && token.type === TOKEN.RESERVED && line_starters.has(token.text)) {
      return true;
    }
    if (!is_operand || (!token.newlines && previous.type !== TOKEN.END_BLOCK)) {
      return false;
    }
    if (never_continues.has(token.type)) {
      return token.text === '++' || token.text === '--';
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
