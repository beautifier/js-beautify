/*jshint esversion: 11, node: true */

// Frames, for the parsers of any language that has elements with a start and an end
// tag, and templating tags. A frame is an element with a section for an edge, such as
// `{{#if a}}<div class="b">{{else}}<div>{{/if}} ... </div>`.

'use strict';

// Items are what a file has in order: { opens: name } and { closes: name } for the tags
// of its elements, and { tag } for templating tags, after pair_tags. Returns the frames,
// as { start, end }. Each of those is an edge:
//   first, last   its items: the two tags of a section, or twice the tag of an element
//   parts         the edges in it, one for each branch that has one
//   names         of the elements that it is a tag of
//   key           the same for two edges that fit. None if the section is not an edge
//   opens         whether it is a start
//   is_optional   whether a branch has no tag, so that the element can be missing
function find_frames(items) {
  const finder = new FrameFinder(items);
  finder.unpaired_edges(0, items.length);
  return finder.frames;
}

class FrameFinder {
  constructor(items) {
    this.items = items;
    this.positions = new Map(items.map((item, i) => [item.tag, i]));
    this.frames = [];
  }

  // The edges in a part of the file whose other edge is not in it. Finds the frames there.
  unpaired_edges(from, to) {
    const closed = [];
    let open = [];
    for (const edge of this.edges(from, to)) {
      if (edge.key && edge.opens) {
        open.push(edge);
        continue;
      }
      const start = edge.key ? open.map(({ key }) => key).lastIndexOf(edge.key) : -1;
      if (start < 0) {
        closed.push(edge);
        open = open.slice(0, first_with_name(open, edge.names));
      } else {
        this.add_frame(open[start], edge);
        open.length = start;
      }
    }
    return [...closed, ...open];
  }

  add_frame(start, end) {
    if (start.parts.length || end.parts.length) {
      this.frames.push({ start, end });
    }
  }

  edges(from, to) {
    const result = [];
    for (let i = from; i < to; i++) {
      const end = this.section_end(i, to);
      result.push(end ? this.section_edge(i, end) : element_edge(this.items[i]));
      i = end || i;
    }
    return result.filter(edge => edge);
  }

  section_end(start, to) {
    const { tag } = this.items[start];
    const end = tag && tag.closer && this.positions.get(tag.closer);
    return end < to ? end : undefined;
  }

  // Nothing if each element in the section has both its tags there.
  section_edge(start, end) {
    const branches = this.branches(start, end);
    const parts = branches.flat();
    if (!parts.length) {
      return undefined;
    }
    const [{ opens }] = parts;
    const is_edge = branches.every(({ length }) => length < 2) && parts.every(part => part.key && part.opens === opens);
    return {
      first: this.items[start],
      last: this.items[end],
      parts,
      names: parts.flatMap(({ names }) => names),
      key: is_edge ? key_of(branches) : undefined,
      opens,
      is_optional: branches.some(({ length }) => !length) || parts.some(part => part.is_optional)
    };
  }

  // The unpaired edges in each branch. Without an `else`, the last one is empty.
  branches(start, end) {
    const { items } = this;
    const result = [];
    let from = start + 1;
    let has_else = false;
    for (let i = from; i < end; i++) {
      const { tag } = items[i];
      if (tag && tag.opener === items[start].tag) {
        result.push(this.unpaired_edges(from, i));
        from = i + 1;
        has_else = tag.is_else;
      }
    }
    result.push(this.unpaired_edges(from, end));
    return has_else ? result : [...result, []];
  }
}

function element_edge(item) {
  const name = item.opens || item.closes;
  return name && { first: item, last: item, parts: [], names: [name], key: name, opens: !!item.opens, is_optional: false };
}

// Where the open elements start that an edge without a partner may end: any with one of
// its names, and so those inside it.
function first_with_name(open, names) {
  const first = open.findIndex(edge => edge.names.some(name => names.includes(name)));
  return first < 0 ? open.length : first;
}

// If every branch has the same tag, the section is like that tag.
function key_of(branches) {
  const keys = branches.map(([edge]) => edge ? edge.key : '');
  return new Set(keys).size === 1 ? keys[0] : `(${keys.join('|')})`;
}

// An edge, and those in its branches.
function with_parts(edge) {
  return [edge, ...edge.parts.flatMap(with_parts)];
}

module.exports = { find_frames, with_parts };
