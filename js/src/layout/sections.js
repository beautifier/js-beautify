/*jshint esversion: 11, node: true */

// Sections, such as `{{#if a}} ... {{else}} ... {{/if}}`, for the parsers of any
// language that templating tags can appear in. A tag is { kind, name }, where kind
// is 'open', 'middle' or 'close', or { steps }. A node made from one has it as `node.tag`.

'use strict';

// Finds the partner of each tag: `opener.closer`, and `opener` of the other tags.
// Takes all the tags of one templating language in a file, in order. An opening tag
// that has no closing tag stands alone, so it needs no list of names.
function pair_tags(tags) {
  const open = []; // { tag, middles }
  for (const tag of tags) {
    if (tag.kind === 'open') {
      open.push({ tag, middles: [] });
    } else if (tag.kind === 'close') {
      close_section(open, tag);
    } else if (open.length) {
      open[open.length - 1].middles.push(tag);
    }
  }
}

function close_section(open, closer) {
  const start = open.map(({ tag }) => tag.name).lastIndexOf(closer.name);
  if (start < 0) {
    return;
  }
  const opener = open[start].tag;
  opener.closer = closer;
  // Tags that opened since then stand alone, so their middle tags are not theirs.
  const middles = open.splice(start).flatMap(section => section.middles);
  for (const middle of middles) {
    middle.opener = opener;
  }
}

// The same for the tags of a language whose closing tags have no names, such as PHP. Its tags
// have `steps` instead of a kind: any number of 'close', 'middle' and 'else', and then of
// 'open'. Or only a 'gap': it ends a branch, and the next tag of the section starts another.
// Sets their kind, by one rule: a tag goes with the outermost section it does something for,
// and what one tag opens is one section. So `endwhile; else:` is a middle tag of the `if`
// around the loop. The section of the loop ends there too, without a tag of its own.
class StepPairer {
  constructor() {
    this.open = []; // { tag, middles, count }, where count is how many things have to close
  }

  // Takes the tags in order. Each has a kind right away.
  add(tag) {
    const { open } = this;
    const opens = tag.steps.filter(step => step === 'open').length;
    const section = take_steps(open, tag);
    if (!section && opens) {
      tag.kind = 'open';
      open.push({ tag, middles: [], count: opens });
    } else if (section && section.count + opens) {
      tag.kind = 'middle';
      section.middles.push(tag);
      section.count += opens;
    } else if (section) {
      tag.kind = 'close';
      end_section(open.pop(), tag);
    }
  }
}

// Returns the outermost open section that a tag closes or continues, if there is one.
function take_steps(open, tag) {
  let section;
  for (const step of tag.steps) {
    if (step === 'open') {
      break;
    }
    if (section && !section.count && open.length > 1) {
      end_section(open.pop(), tag);
    }
    section = open[open.length - 1];
    if (section && step === 'close') {
      section.count = Math.max(section.count - 1, 0);
    }
    tag.is_else = step === 'else';
    tag.starts_gap = step === 'gap';
  }
  return section;
}

function end_section(section, closer) {
  section.tag.closer = closer;
  for (const tag of [...section.middles, closer]) {
    tag.opener = section.tag;
  }
}

// The closing tag of a section, unless there is none or it goes with a section around it.
function own_closer(tag) {
  const closer = tag && tag.closer;
  return closer && (!closer.opener || closer.opener === tag) ? closer : undefined;
}

// Whether a tag closes or continues the section that another one opens.
function is_tag_of(opener, tag) {
  return tag === own_closer(opener) || tag.opener === opener;
}

// Turns each section whose two tags are both among the children into one node, which
// make_section(children) returns. Other tags stay as they are.
function group_sections(children, make_section) {
  return new Grouper(children, make_section).group(0, children.length);
}

class Grouper {
  constructor(children, make_section) {
    this.children = children;
    this.make_section = make_section;
    this.positions = new Map(children.map((child, i) => [child.tag, i]));
  }

  group(from, to) {
    const result = [];
    for (let i = from; i < to; i++) {
      const last = this.end_of_section(this.children[i], to);
      result.push(last === undefined ? this.children[i] : this.section(i, last));
      i = last === undefined ? i : last;
    }
    return result;
  }

  // The position of the closing tag, or of what is before it if that goes with another section.
  end_of_section({ tag }, to) {
    const closer = tag && tag.closer;
    const last = this.positions.get(closer) - (own_closer(tag) ? 0 : 1);
    return closer && last < to ? last : undefined;
  }

  section(start, last) {
    const opener = this.children[start];
    const content = this.group(start + 1, last + 1);
    set_roles(content, opener.tag);
    opener.role = 'open';
    return this.make_section([opener, ...content]);
  }
}

// What is between two branches is like a middle tag.
function set_roles(content, opener) {
  let in_gap = false;
  for (const node of content) {
    const is_tag = !!node.tag && is_tag_of(opener, node.tag);
    if (is_tag && node.tag === own_closer(opener)) {
      node.role = 'close';
    } else if (is_tag || in_gap) {
      node.role = 'separator';
      node.kind = 'section.middle';
    }
    in_gap = is_tag ? node.tag.starts_gap : in_gap;
  }
}

module.exports = { pair_tags, StepPairer, group_sections, is_tag_of, own_closer };
