/*jshint esversion: 11, node: true */

// Builds a tree of blocks and tokens from HTML, for core/layout.js. A trial of
// several languages in one tree: a script becomes part of the tree of its page.
//
// It covers tags, attributes, text and scripts. Styles and preformatted text
// stay as they are. Templating tags are kept, but they are not indented. An
// element without a closing tag ends at the closing tag of one around it.

'use strict';

const { TOKEN } = require('./tokenizer');
const { get_custom_beautifier_name } = require('./beautifier');

function make_block(kind, children, break_before) {
  return { kind, children, breakInside: undefined, breakBefore: break_before, breakAfter: undefined };
}

function make_token(text, space_before, newlines, break_before, role) {
  return { text, role, kind: undefined, spaceBefore: space_before, newlinesBefore: newlines, commentsBefore: undefined, breakBefore: break_before, breakAfter: undefined, sourceIndent: undefined };
}

function has_space(token) {
  return token.newlines > 0 || token.whitespace_before !== '';
}

function whitespace(token) {
  return '\n'.repeat(token.newlines) + token.whitespace_before;
}

function first_token(node) {
  return node.children ? first_token(node.children[0]) : node;
}

// `languages.javascript(text)` returns { nodes, comments }: the statements, and
// the comments left over after them.
function parse(token_stream, options, languages) {
  let current = token_stream.next();

  function advance() {
    const token = current;
    current = token_stream.next();
    return token;
  }

  // `div` for both `<div` and `</div`. Nothing for templating tags.
  function tag_name(token) {
    return token.type === TOKEN.TAG_OPEN && token.text[0] === '<' ? token.text.replace(/^<\/?/, '').toLowerCase() : '';
  }

  function is_closing_tag(token) {
    return token.type === TOKEN.TAG_OPEN && token.text.startsWith('</');
  }

  // Custom elements are inline unless the options say otherwise.
  function is_inline(name) {
    return !name || options.inline.includes(name) || (options.inline_custom_elements && name.includes('-'));
  }

  // The attributes of a tag and its `>`, after its first token.
  function rest_of_tag(open) {
    const parts = [];
    let joins = false;
    while (current !== open.closed && current.type !== TOKEN.EOF) {
      const token = advance();
      if (joins || token.type === TOKEN.EQUALS) {
        parts[parts.length - 1].text += token.text;
      } else {
        parts.push(make_token(token.text, true, token.newlines));
      }
      joins = token.type === TOKEN.EQUALS;
    }
    if (current === open.closed) {
      parts.push(make_token(advance().text, open.closed.text === '/>', 0, 'forbid'));
    }
    return parts;
  }

  // `</div>` as one token.
  function closing_tag(space_before, break_before, role) {
    const open = advance();
    const text = [open, ...rest_of_tag(open)].map(token => token.text).join('');
    return make_token(text, space_before, open.newlines, break_before, role);
  }

  // Breaking a line where there was no space would add one to the page. That
  // only does no harm next to a block element.
  function break_before(token, beside_block) {
    return beside_block || has_space(token) ? undefined : 'forbid';
  }

  // Everything up to the closing tag of an element that is open.
  function content(open_names, is_block) {
    const nodes = [];
    let beside_block = is_block; // whether the last thing was a block's edge
    while (current.type !== TOKEN.EOF && !(is_closing_tag(current) && open_names.includes(tag_name(current)))) {
      const token = current;
      const space = has_space(token) && !(is_block && !nodes.length);
      const is_block_element = token.type === TOKEN.TAG_OPEN && !is_closing_tag(token) && !is_inline(tag_name(token));
      const allowed = break_before(token, beside_block || is_block_element);
      if (is_closing_tag(token)) {
        nodes.push(closing_tag(space, allowed)); // a stray one
      } else if (token.type === TOKEN.TAG_OPEN) {
        nodes.push(element(space, allowed, open_names));
      } else {
        nodes.push(make_token(advance().text, space, token.newlines, allowed));
      }
      beside_block = is_block_element;
    }
    return nodes;
  }

  function element(space_before, allowed, open_names) {
    const open = advance();
    const name = tag_name(open);
    const is_block = !is_inline(name);
    const kind = is_block ? 'html.block' : 'html.inline';
    const tag = make_block(is_block ? 'html.blockTag' : 'html.tag',[make_token(open.text, space_before, open.newlines), ...rest_of_tag(open)]);
    const is_empty = !name || !open.closed || open.closed.text === '/>' || options.void_elements.includes(name);
    if (is_empty) {
      return make_block(kind, [tag], allowed);
    }
    if (name === 'script' || name === 'style' || options.content_unformatted.includes(name) || options.unformatted.includes(name)) {
      return raw_element(open, name, tag, kind, allowed);
    }
    const children = [tag, ...content([...open_names, name], is_block)];
    if (tag_name(current) === name) {
      const space = has_space(current) && !is_block;
      children.push(closing_tag(space, break_before(current, is_block), 'close'));
    }
    return make_block(kind, children, allowed);
  }

  // An element whose text is not HTML. The tokenizer finds where it ends, so
  // another language can read the text on its own.
  function raw_element(open, name, tag, kind, allowed) {
    const start = current;
    let text = '';
    while (current.type !== TOKEN.EOF && !(is_closing_tag(current) && tag_name(current) === name)) {
      text += whitespace(current) + current.text;
      advance();
    }
    const is_closed = current.type !== TOKEN.EOF;
    const language = name === 'script' ? languages[get_custom_beautifier_name(name, open)] : undefined;
    // More than one token means that there are templating tags at the start.
    const is_code = start.next === current && !start.text.startsWith('<!');
    if (language && text && is_closed && is_code) {
      return embedded(language(start.text), tag, allowed);
    }
    if (is_closed) {
      text += whitespace(current);
    }
    const children = [tag];
    if (text) {
      children.push(make_token(text, false, 0));
    }
    if (is_closed) {
      children.push(closing_tag(false, undefined, 'close'));
    }
    const block = make_block(kind, children, allowed);
    block.breakInside = 'forbid';
    return block;
  }

  function embedded({ nodes, comments }, tag, allowed) {
    const close = closing_tag(false, undefined, 'close');
    close.commentsBefore = comments;
    const children = [tag, close];
    if (nodes.length) {
      children.splice(1, 0, make_block('program', nodes));
    }
    // A comment right after `<script>` goes on the next line, like the code.
    const { commentsBefore } = first_token(children[1]);
    if (commentsBefore) {
      commentsBefore[0].newlinesBefore = Math.max(commentsBefore[0].newlinesBefore, 1);
    }
    return make_block('html.embedded', children, allowed);
  }

  const children = content([], true);
  children.push(make_token('', false, 0, undefined, 'close')); // the end of the input
  return make_block('root', children);
}

module.exports.parse = parse;
