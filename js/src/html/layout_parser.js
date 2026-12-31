/*jshint esversion: 11, node: true */

// Builds a tree of blocks and tokens from HTML, for layout/index.ts. A trial of
// several languages in one tree: a script or style becomes part of the tree of its page.
//
// It covers tags, attributes, text, scripts and styles. Preformatted text stays as
// it is. A section of templating tags indents what is in it, if both its
// tags are directly in the same element. An element without a closing tag ends at
// the closing tag of one around it.
//
// An element with a section for one of its edges, or for both, becomes a frame:
// `{% if a %}<div class="b">{% else %}<div>{% endif %} ... </div>`. Its children are edges and
// bodies in turn, since `{% if a %}</div><div>{% endif %}` is an edge between two bodies. If a
// branch has no tag of the element, that is an optional wrapper:
// `{% if a %}<div>{% endif %} ... {% if a %}</div>{% endif %}`. See layout/frames.js.

'use strict';

const { make_block, make_section, make_token } = require('../layout/nodes');
const { group_sections } = require('../layout/sections');
const { find_frames, with_parts } = require('../layout/frames');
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

const embedded_names = { script: 'javascript', style: 'css' }; // the only language in each

const block_kinds = new Set(['html.block', 'html.embedded', 'html.blockSection', 'html.blockSection.flat', 'html.blockFrame']);

const block_edges = new Set(['html.blockEdge', 'html.blockEdge.flat']);

function has_block(nodes) {
  return nodes.some(node => block_kinds.has(node.kind));
}

function make_html_section(children) {
  const kind = has_block(children) ? 'html.blockSection' : 'html.section';
  return make_section(children[0].tag.is_flat ? `${kind}.flat` : kind, children);
}

// `div` for both `<div` and `</div`. Nothing for templating tags.
function tag_name(token) {
  return token.type === TOKEN.TAG_OPEN && token.text[0] === '<' ? token.text.replace(/^<\/?/, '').toLowerCase() : '';
}

function is_closing_tag(token) {
  return token.type === TOKEN.TAG_OPEN && token.text.startsWith('</');
}

function is_closing_tag_of(names, token) {
  return is_closing_tag(token) && names.includes(tag_name(token));
}

// Whether the token is the first tag of the section, or a middle one.
function is_tag_of(first, token) {
  return token === first.token || !!token.tag && token.tag.opener === first.tag;
}

// Whether a branch of the section between the two tags ends after the tag of an element.
function is_end_of_branch(first, last, token) {
  const { next } = token.closed || token;
  return next === last.token || is_tag_of(first, next);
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
    this.current = token_stream.next();
    this.frames = new Map(); // by the token that each starts at
    this.frame_tags = new Set(); // the start and end tags of the elements that are frames
    this.frame_ends = new Set(); // where the later edges of each open frame start, and those in their branches
    for (const frame of find_frames(this.frame_items())) {
      this.frames.set(frame.edges[0].first.token, frame);
      const tags = frame.edges.flatMap(with_parts).filter(({ branches }) => !branches.length);
      tags.forEach(({ first }) => this.frame_tags.add(first.token));
    }
  }

  // The tags that can be part of a frame. See layout/frames.js.
  frame_items() {
    const items = [];
    for (let token = this.current; token; token = token.next) {
      const name = tag_name(token);
      if (token.tag) {
        items.push({ token, tag: token.tag });
      } else if (is_closing_tag(token)) {
        items.push({ token, closes: name });
      } else if (!this.is_empty(token, name)) {
        items.push({ token, opens: name });
      }
      token = this.end_of_tag(token, name);
    }
    return items;
  }

  // The last token of a tag, and of the text after it if that is not HTML.
  end_of_tag(token, name) {
    let last = name && token.closed || token;
    if (name && !is_closing_tag(token) && !this.is_empty(token, name) && this.is_raw(name)) {
      while (last.next && !is_closing_tag_of([name], last.next)) {
        last = last.next;
      }
    }
    return last;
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
    return is_closing_tag_of(names, this.current);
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
    return this.nodes_until(() => this.at_closing_tag_of(open_names) || this.frame_ends.has(this.current), open_names, is_block);
  }

  nodes_until(is_end, open_names, is_block, nodes = []) {
    let beside_block = is_block; // whether the last thing was a block's edge
    while (!this.at_end() && !is_end()) {
      const token = this.current;
      const edges = this.block_edges(token);
      const is_hidden = beside_block && (edges.before || !nodes.length); // a space here never shows
      const space = has_space(token) && !is_hidden;
      const allowed = wrap_before(token, beside_block || edges.before);
      nodes.push(this.node(space, allowed, open_names));
      beside_block = edges.after;
    }
    return group_sections(nodes, make_html_section);
  }

  // Whether what starts at the token has the edge of a block element before and after it.
  block_edges(token) {
    const frame = this.frames.get(token);
    if (frame) {
      const { edges } = frame;
      return { before: this.starts_with_block(edges[0]), after: this.ends_with_block(edges[edges.length - 1]) };
    }
    const is_block = this.starts_block_element(token) || this.is_block_tag(token);
    return { before: is_block, after: is_block };
  }

  // Whether the token is a tag of a block element that is a frame.
  is_block_tag(token) {
    return this.frame_tags.has(token) && !this.is_inline(tag_name(token));
  }

  // Whether an edge of a frame starts with the tag of a block element, in every branch.
  starts_with_block({ first, branches }) {
    if (!branches.length) {
      return this.is_block_tag(first.token);
    }
    return branches.every(([part]) => !!part && is_tag_of(first, part.first.token.previous) && this.starts_with_block(part));
  }

  ends_with_block({ first, last, branches }) {
    if (!branches.length) {
      return this.is_block_tag(last.token);
    }
    return branches.every(parts => {
      const part = parts[parts.length - 1];
      return !!part && is_end_of_branch(first, last, part.last.token) && this.ends_with_block(part);
    });
  }

  // The edges and the content of an element take turns. See layout/frames.js.
  frame({ edges, optional }, space_before, allowed, open_names) {
    const is_block = !edges.some(({ names }) => names.some(name => this.is_inline(name)));
    const ends = edges.slice(1).flatMap(with_parts).map(({ first }) => first.token);
    const children = [this.edge(edges[0], space_before)];
    ends.forEach(token => this.frame_ends.add(token));
    for (let i = 0; i < optional.length; i++) {
      const body = this.body(edges[i], is_block, optional[i], open_names);
      const next = edges[i + 1];
      children.push(body);
      if (!next || this.current !== next.first.token) { // the closing tag of an outer element came first
        break;
      }
      const is_empty = body.children.length === 1;
      const after_block = is_empty && this.ends_with_block(edges[i]);
      body.children.push(this.end_of_body(next, after_block, has_block(body.children.slice(-1))));
      children.push(this.edge(next, false, 0));
      if (is_empty && children.slice(-3).some(({ kind }) => block_edges.has(kind))) {
        body.kind = 'html.emptyBody';
      }
    }
    ends.forEach(token => this.frame_ends.delete(token));
    return make_block(is_block ? 'html.blockFrame' : 'html.inlineFrame', children, allowed);
  }

  // It starts and ends with an empty token, so that its lines get an indent, and the edges
  // around it do not. Whitespace beside a section counts as in text, even for a block
  // element, if there is a page where it shows: one without the element, or with text there.
  body(edge, is_block, is_optional, open_names) {
    const content = this.content(open_names, this.ends_with_block(edge));
    const kind = has_block(content) ? 'html.blockBody' : is_block ? 'html.textBody' : 'html.inlineBody';
    const children = [make_part('', false, 0, undefined, 'open'), ...content];
    return make_block(is_optional ? `${kind}.optional` : kind, children);
  }

  end_of_body(next, after_block, beside_block) {
    const { current } = this;
    const drops_space = after_block || this.starts_with_block(next);
    const allowed = wrap_before(current, drops_space || beside_block);
    return make_part('', has_space(current) && !drops_space, current.newlines, allowed, 'close');
  }

  // An edge of a frame: a tag, or a section with some in its branches.
  edge({ last, branches }, space_before, newlines = this.current.newlines) {
    if (!branches.length) {
      return this.frame_tag(space_before);
    }
    const after = last.token.next;
    const open = this.text(space_before);
    open.newlinesBefore = newlines;
    this.frame_ends.add(last.token); // of elements in it that have no end
    const [section] = this.nodes_until(() => this.current === after, [], false, [open]);
    this.frame_ends.delete(last.token);
    section.kind = section.kind.replace('blockSection', 'blockEdge'); // the frame has the wraps around it
    return section;
  }

  // A tag of an element that is a frame.
  frame_tag(space_before, allowed) {
    return is_closing_tag(this.current) ? this.closing_tag(space_before, allowed) : this.start_tag('html.tag', space_before, allowed);
  }

  // A frame, an element or a piece of text.
  node(space_before, allowed, open_names) {
    const frame = this.frames.get(this.current);
    if (frame) {
      return this.frame(frame, space_before, allowed, open_names);
    }
    if (this.frame_tags.has(this.current)) {
      return this.frame_tag(space_before, allowed);
    }
    if (is_closing_tag(this.current)) {
      return this.closing_tag(space_before, allowed); // a stray one
    }
    if (this.current.type === TOKEN.TAG_OPEN) {
      return this.element(space_before, allowed, open_names);
    }
    return this.text(space_before, allowed);
  }

  text(space_before, allowed) {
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
    // Templating tags at the start are tokens of their own: a comment, or more than one.
    const is_whole = start.type === TOKEN.TEXT && !this.at_end() && start.next === this.current;
    const language = is_whole && this.language_of(open, start);
    const code = language && language(start);
    if (code) {
      return this.embedded(code, tag, allowed);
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
    const is_known = !!embedded_names[name] && embedded_names[name] === get_custom_beautifier_name(name, open);
    return is_known && !content.text.startsWith('<!') && this.languages[name];
  }

  embedded({ kind, nodes, comments }, tag, allowed) {
    const close = this.closing_tag(false, undefined, 'close');
    close.newlinesBefore = 1; // no blank lines at the end
    close.commentsBefore = comments;
    const children = [tag, close];
    if (nodes.length) {
      children.splice(1, 0, make_block(kind, nodes));
    }
    // A comment right after `<script>` goes on the next line, like the code.
    const { commentsBefore } = first_token(children[1]);
    if (commentsBefore && commentsBefore.length) {
      commentsBefore[0].newlinesBefore = Math.max(commentsBefore[0].newlinesBefore, 1);
    }
    return make_block('html.embedded', children, allowed);
  }
}

// `languages` has what reads the token of a `script` and a `style`, if anything does. Each
// returns { kind, nodes, comments }: the statements, the kind of block for them, and the
// comments left over after them. If its source has to stay as it is, it returns nothing.
function parse(token_stream, options, languages) {
  return new Parser(token_stream, options, languages).root();
}

module.exports.parse = parse;
