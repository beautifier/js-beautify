/*jshint esversion: 11, node: true */

// Builds a tree of blocks and tokens from HTML, for layout/index.ts. A trial of
// several languages in one tree: a script becomes part of the tree of its page.
//
// It covers tags, attributes, text and scripts. Styles and preformatted text
// stay as they are. A section of templating tags indents what is in it, if both its
// tags are directly in the same element. An element without a closing tag ends at
// the closing tag of one around it.
//
// An optional wrapper is an element whose start and end tag are each alone in a section:
// `{% if a %}<div>{% endif %} ... {% if a %}</div>{% endif %}`. It becomes a frame, with
// three children: a section, the body, and a section.

'use strict';

const { make_block, make_token } = require('../layout/nodes');
const { group_sections } = require('../layout/sections');
const { TOKEN } = require('./tokenizer');
const { get_custom_beautifier_name } = require('./beautifier');

function make_part(text, space_before, newlines, wrap_before, role) {
  const part = make_token(text, newlines, space_before);
  part.wrapBefore = wrap_before;
  part.role = role;
  return part;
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

const block_kinds = new Set(['html.block', 'html.embedded', 'html.blockSection', 'html.blockFrame']);

function has_block(nodes) {
  return nodes.some(node => block_kinds.has(node.kind));
}

function make_section(children) {
  return make_block(has_block(children) ? 'html.blockSection' : 'html.section', children);
}

// Whether a section starts at the first token, ends right after the tag at the second,
// and so holds nothing else.
function is_section_of(token, tag) {
  const after = tag.closed && tag.closed.next;
  return !!token.tag && !!token.tag.closer && !!after && after.tag === token.tag.closer;
}

// `div` for both `<div` and `</div`. Nothing for templating tags.
function tag_name(token) {
  return token.type === TOKEN.TAG_OPEN && token.text[0] === '<' ? token.text.replace(/^<\/?/, '').toLowerCase() : '';
}

function is_closing_tag(token) {
  return token.type === TOKEN.TAG_OPEN && token.text.startsWith('</');
}

// Wrapping a line where there was no space would add one to the page. That
// only does no harm next to a block element.
function wrap_before(token, beside_block) {
  return beside_block || has_space(token) ? undefined : 'forbid';
}

class Parser {
  constructor(token_stream, options, languages) {
    this.token_stream = token_stream;
    this.options = options;
    this.languages = languages;
    this.frame_ends = new Set(); // where the last section of each open frame starts
    this.current = token_stream.next();
  }

  advance() {
    const token = this.current;
    this.current = this.token_stream.next();
    return token;
  }

  at_end() {
    return this.current.type === TOKEN.EOF;
  }

  at_closing_tag_of(names) {
    return is_closing_tag(this.current) && names.includes(tag_name(this.current));
  }

  root() {
    const children = this.content([], true);
    children.push(make_part('', false, 0, undefined, 'close')); // the end of the input
    return make_block('root', children);
  }

  // Custom elements are inline unless the options say otherwise.
  is_inline(name) {
    return !name || this.options.inline.includes(name) || (this.options.inline_custom_elements && name.includes('-'));
  }

  starts_block_element(token) {
    return token.type === TOKEN.TAG_OPEN && !is_closing_tag(token) && !this.is_inline(tag_name(token));
  }

  // Whether the text of an element stays as it is, or is in another language.
  is_raw(name) {
    return name === 'script' || name === 'style' ||
      this.options.content_unformatted.includes(name) || this.options.unformatted.includes(name);
  }

  // Everything up to the closing tag of an element that is open.
  content(open_names, is_block) {
    const nodes = [];
    let beside_block = is_block; // whether the last thing was a block's edge
    while (!this.at_end() && !this.at_closing_tag_of(open_names) && !this.frame_ends.has(this.current)) {
      const token = this.current;
      const frame_end = this.end_of_frame(token);
      const is_block_element = this.starts_block_element(token);
      const space = has_space(token) && !(is_block && !nodes.length);
      const allowed = wrap_before(token, beside_block || is_block_element);
      nodes.push(frame_end ? this.frame(frame_end, space, allowed, open_names) : this.node(space, allowed, open_names));
      beside_block = is_block_element;
    }
    return group_sections(nodes, make_section);
  }

  // If an optional wrapper starts at the token: where its last section starts.
  end_of_frame(token) {
    const open = token.next;
    if (!open || !is_section_of(token, open) || !this.has_content(open)) {
      return undefined;
    }
    const name = tag_name(open);
    let depth = 1;
    let previous = open;
    for (let other = open.next; other; other = other.next) {
      if (tag_name(other) === name) {
        depth += is_closing_tag(other) ? -1 : 1;
        if (!depth) {
          return is_section_of(previous, other) ? previous : undefined;
        }
      }
      previous = other;
    }
    return undefined;
  }

  // Whether the token starts an element with HTML in it.
  has_content(token) {
    const name = tag_name(token);
    return !is_closing_tag(token) && !this.is_empty(token, name) && !this.is_raw(name);
  }

  // An optional wrapper. The body starts and ends with an empty token, so that its
  // lines get an indent, and the sections around it do not. Whitespace on either side of
  // those sections counts as in text, even for a block element: it shows when the page
  // does not have the wrapper.
  frame(end, space_before, allowed, open_names) {
    const is_block = this.starts_block_element(this.current.next);
    const start_section = this.frame_section(space_before, this.current.newlines, is_block);
    this.frame_ends.add(end);
    const content = this.content(open_names, false);
    this.frame_ends.delete(end);

    const { current } = this;
    const body = [make_part('', false, 0, undefined, 'open'), ...content];
    const body_kind = has_block(content) ? 'html.blockBody' : is_block ? 'html.textBody' : 'html.inlineBody';
    const children = [start_section, make_block(body_kind, body)];
    if (current === end) { // not if the closing tag of an outer element came first
      body.push(make_part('', has_space(current), current.newlines, wrap_before(current, has_block(content.slice(-1))), 'close'));
      children.push(this.frame_section(false, 0, is_block));
    }
    return make_block(is_block ? 'html.blockFrame' : 'html.inlineFrame', children, allowed);
  }

  // The section at either end of an optional wrapper, with a single tag in it.
  frame_section(space_before, newlines, is_block) {
    const open = make_part(this.advance().text, space_before, newlines, undefined, 'open');
    const tag = this.current;
    const space = has_space(tag);
    const allowed = wrap_before(tag, is_block);
    const node = is_closing_tag(tag) ? this.closing_tag(space, allowed) : this.start_tag('html.tag', space, allowed);
    const close = this.advance();
    return make_block('html.section', [open, node, make_part(close.text, has_space(close), close.newlines, wrap_before(close, is_block), 'close')]);
  }

  // An element or a piece of text.
  node(space_before, allowed, open_names) {
    if (is_closing_tag(this.current)) {
      return this.closing_tag(space_before, allowed); // a stray one
    }
    if (this.current.type === TOKEN.TAG_OPEN) {
      return this.element(space_before, allowed, open_names);
    }
    const { text, newlines, tag } = this.advance();
    const part = make_part(text, space_before, newlines, allowed);
    part.tag = tag;
    return part;
  }

  element(space_before, allowed, open_names) {
    const open = this.current;
    const name = tag_name(open);
    const is_block = !this.is_inline(name);
    const kind = is_block ? 'html.block' : 'html.inline';
    const tag = this.start_tag(is_block ? 'html.blockTag' : 'html.tag', space_before);
    if (this.is_empty(open, name)) {
      return make_block(kind, [tag], allowed);
    }
    if (this.is_raw(name)) {
      return this.raw_element(open, tag, kind, allowed);
    }
    const children = [tag, ...this.content([...open_names, name], is_block)];
    if (tag_name(this.current) === name) {
      children.push(this.closing_tag(has_space(this.current) && !is_block, wrap_before(this.current, is_block), 'close'));
    }
    return make_block(kind, children, allowed);
  }

  start_tag(kind, space_before, allowed) {
    const open = this.advance();
    const has_attributes = /^<[^!]/.test(open.text); // unlike templating tags and `<!DOCTYPE`
    const children = [make_part(open.text, space_before, open.newlines, undefined, 'open'), ...this.rest_of_tag(open)];
    return make_block(has_attributes ? kind : 'html.otherTag', children, allowed);
  }

  // Whether an element is over at the end of its first tag.
  is_empty(open, name) {
    return !name || !open.closed || open.closed.text === '/>' || this.options.void_elements.includes(name);
  }

  // The attributes of a tag and its `>`, after its first token.
  rest_of_tag(open) {
    const parts = [];
    let joins = false;
    while (this.current !== open.closed && !this.at_end()) {
      const token = this.advance();
      const is_equals = token.type === TOKEN.EQUALS;
      if (joins || (is_equals && parts.length)) {
        parts[parts.length - 1].text += token.text;
      } else {
        parts.push(make_part(token.text, true, token.newlines));
      }
      joins = is_equals;
    }
    if (this.current === open.closed) {
      const { text, newlines } = this.advance();
      parts.push(make_part(text, text === '/>', newlines, undefined, 'close'));
    }
    return parts;
  }

  // `</div>` as one token.
  closing_tag(space_before, allowed, role) {
    const open = this.advance();
    const text = [open, ...this.rest_of_tag(open)].map(token => token.text).join('');
    return make_part(text, space_before, open.newlines, allowed, role);
  }

  // An element whose text is not HTML. The tokenizer finds where it ends, so
  // another language can read the text on its own.
  raw_element(open, tag, kind, allowed) {
    const start = this.current;
    const text = this.raw_text(tag_name(open));
    // More than one token means that there are templating tags at the start.
    const is_whole = !this.at_end() && start.next === this.current;
    const language = is_whole && this.language_of(open, start);
    if (language) {
      return this.embedded(language(start.text), tag, allowed);
    }
    const children = [tag];
    if (text) {
      children.push(make_part(text, false, 0, 'forbid'));
    }
    if (!this.at_end()) {
      children.push(this.closing_tag(false, 'forbid', 'close'));
    }
    const block = make_block(kind, children, allowed);
    if (this.options.unformatted.includes(tag_name(open))) {
      block.wrapInside = 'forbid';
    }
    return block;
  }

  // The source up to the closing tag, or to the end if there is none.
  raw_text(name) {
    let text = '';
    while (!this.at_end() && !this.at_closing_tag_of([name])) {
      text += whitespace(this.current) + this.current.text;
      this.advance();
    }
    return this.at_end() ? text : text + whitespace(this.current);
  }

  // What reads the text of an element, if anything can.
  language_of(open, content) {
    const name = tag_name(open);
    return name === 'script' && !content.text.startsWith('<!') && this.languages[get_custom_beautifier_name(name, open)];
  }

  embedded({ nodes, comments }, tag, allowed) {
    const close = this.closing_tag(false, undefined, 'close');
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
}

// `languages.javascript(text)` returns { nodes, comments }: the statements, and
// the comments left over after them.
function parse(token_stream, options, languages) {
  return new Parser(token_stream, options, languages).root();
}

module.exports.parse = parse;
