/*jshint esversion: 11, node: true */

// Frames, for the parsers of any language that has elements with a start and an end
// tag, and templating tags. A frame is an element with a section for an edge, such as
// `{{#if a}}<div class="b">{{else}}<div>{{/if}} ... </div>`. Its edges and its content take
// turns, since `{{#if a}}</div><div>{{/if}}` ends one element and starts the next.

'use strict';

const { own_closer } = require('./sections');

// Items are what a file has in order: { opens: name } and { closes: name } for the tags
// of its elements, and { tag } for templating tags, after pair_tags. Returns the frames:
//   edges         in order. The last one ends the frame, or another element around it does
//   optional      for the content after each edge: whether it can be there without an element
//
// Each edge has:
//   first, last   its items: the two tags of a section, or twice the tag of an element
//   branches      the edges in each branch of a section. None for the tag of an element
//   names         of all elements that it has tags of
//   closes, opens the elements that it ends and starts, in order, as { key, names, is_optional }.
//                 The start and the end of an element have the same key
//   is_known      whether it is clear what it ends and starts
function find_frames(items) {
  const finder = new FrameFinder(items);
  finder.read(0, items.length);
  return finder.frames;
}

class FrameFinder {
  constructor(items) {
    this.items = items;
    this.positions = new Map(items.map((item, i) => [item.tag, i]));
    this.frames = [];
  }

  // Finds the frames in a part of the file. Returns the edges that need one outside it:
  // those that end elements, and in `open` the frames without an end. It is not clear what
  // the part does if an element is still open where one from outside ends.
  read(from, to) {
    const result = { closed: [], open: [], is_known: true };
    for (const edge of this.edges(from, to)) {
      const matches = edge.is_known ? find_matches(result.open, edge.closes) : undefined;
      if (!matches) {
        result.open.length = first_with_name(result.open, edge.names);
        result.closed.push(edge);
        result.is_known = result.is_known && edge.is_known && !result.open.length;
      } else if (matches.length) {
        this.add_edge(result.open, edge, matches);
      } else {
        result.open.push({ edges: [edge], optional: [is_optional(edge.opens)], units: edge.opens });
      }
    }
    return result;
  }

  // Adds an edge to the outermost frame that it ends an element of.
  add_edge(open, edge, matches) {
    const { index, position } = matches[matches.length - 1];
    const frame = open[index];
    const ended = new Set(matches.map(({ unit }) => unit));
    const inner = open.splice(index + 1).filter(({ units }) => units.every(unit => ended.has(unit)));
    inner.forEach(other => this.add_frame(other));
    frame.edges.push(edge);
    frame.units = [...frame.units.slice(0, position), ...edge.opens];
    if (frame.units.length) {
      frame.optional.push(is_optional(frame.units));
    } else {
      this.add_frame(open.pop());
    }
  }

  add_frame({ edges, optional }) {
    if (edges.some(({ branches }) => branches.length)) {
      this.frames.push({ edges, optional });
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
    const closer = own_closer(tag);
    const end = closer && this.positions.get(closer);
    return end < to ? end : undefined;
  }

  // Nothing if each element in the section has both its tags there.
  section_edge(start, end) {
    const results = this.branches(start, end);
    const branches = results.map(({ closed, open }) => [...closed, ...open.flatMap(({ edges }) => edges)]);
    const parts = branches.flat();
    if (!parts.length) {
      return undefined;
    }
    const names = parts.flatMap(part => part.names);
    return { first: this.items[start], last: this.items[end], branches, names, ...merge(results.map(effect_of)) };
  }

  // What each branch does. Without an `else`, the last one is empty.
  branches(start, end) {
    const { items } = this;
    const result = [];
    let from = start + 1;
    let has_else = false;
    for (let i = from; i < end; i++) {
      const { tag } = items[i];
      if (tag && tag.opener === items[start].tag) {
        result.push(this.read(from, i));
        from = i + 1;
        has_else = tag.is_else;
      }
    }
    result.push(this.read(from, end));
    return has_else ? result : [...result, { closed: [], open: [], is_known: true }];
  }
}

function element_edge(item) {
  const name = item.opens || item.closes;
  const units = [{ key: name, names: [name], is_optional: false }];
  return name && {
    first: item,
    last: item,
    branches: [],
    names: [name],
    closes: item.closes ? units : [],
    opens: item.opens ? units : [],
    is_known: true
  };
}

function is_optional(units) {
  return units.every(unit => unit.is_optional);
}

// The open elements that an edge ends, from the innermost. Others inside those end too.
function find_matches(open, closes) {
  const units = open.flatMap((frame, index) => frame.units.map((unit, position) => ({ index, position, unit })));
  const matches = [];
  let end = units.length;
  for (const { key } of closes) {
    end = units.slice(0, end).map(({ unit }) => unit.key).lastIndexOf(key);
    if (end < 0) {
      return undefined;
    }
    matches.push(units[end]);
  }
  return matches;
}

// Where the open elements start that an edge without a partner may end: any with one of
// its names, and so those inside it.
function first_with_name(open, names) {
  const first = open.findIndex(({ units }) => units.some(unit => unit.names.some(name => names.includes(name))));
  return first < 0 ? open.length : first;
}

// The elements that a branch ends and starts, over all its edges.
function effect_of({ closed, open, is_known }) {
  const closes = [];
  const opens = [];
  for (const edge of closed) {
    for (const unit of edge.closes) {
      if (!opens.length) {
        closes.push(unit);
      } else if (opens.pop().key !== unit.key) {
        is_known = false;
      }
    }
    opens.push(...edge.opens);
  }
  opens.push(...open.flatMap(({ units }) => units));
  return { closes, opens, is_known };
}

// What a section does, from what each branch does. A branch that starts what it ends, such
// as `</div><div>`, can also do nothing, or do it for fewer elements.
function merge(effects) {
  const is_known = effects.every(effect => effect.is_known);
  const [most] = [...effects].sort((a, b) => b.opens.length - a.opens.length);
  if (effects.every(effect => is_turn(effect) && keys_of(most.closes).startsWith(keys_of(effect.closes)))) {
    return { closes: most.closes, opens: most.opens, is_known };
  }
  const closes = merge_units(effects.map(effect => [...effect.closes].reverse())).reverse();
  return { closes, opens: merge_units(effects.map(effect => effect.opens)), is_known };
}

function is_turn({ closes, opens }) {
  return keys_of([...closes].reverse()) === keys_of(opens);
}

function keys_of(units) {
  return units.map(({ key }) => `${key} `).join('');
}

// One list for the elements in all branches, from the outermost. If the branches have
// different numbers of them, they count as one element. A branch with none does not matter.
function merge_units(branches) {
  const lengths = new Set(branches.map(({ length }) => length).filter(length => length));
  if (lengths.size > 1) {
    return [merge_unit(branches)];
  }
  const [length = 0] = lengths;
  return Array.from({ length }, (_, i) => merge_unit(branches.map(units => units.slice(i, i + 1))));
}

// If every branch has the same tag, the section is like that tag.
function merge_unit(branches) {
  const keys = branches.map(units => units.map(({ key }) => key).join(' '));
  return {
    key: new Set(keys).size === 1 ? keys[0] : `(${keys.join('|')})`,
    names: branches.flat().flatMap(({ names }) => names),
    is_optional: branches.some(units => is_optional(units))
  };
}

// An edge, and those in its branches.
function with_parts(edge) {
  return [edge, ...edge.branches.flat().flatMap(with_parts)];
}

module.exports = { find_frames, with_parts };
