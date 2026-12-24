/*jshint esversion: 11, node: true */

// Sections, such as `{{#if a}} ... {{else}} ... {{/if}}`, for the parsers of any
// language that templating tags can appear in. A tag is { kind, name }, where kind
// is 'open', 'middle' or 'close'. A node made from one has it as `node.tag`.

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

// Turns each section whose two tags are both among the children into one node, which
// make_section(children) returns. Other tags stay as they are.
function group_sections(children, make_section) {
  const positions = new Map(children.map((child, i) => [child.tag, i]));

  function group(from, to) {
    const result = [];
    for (let i = from; i < to; i++) {
      const { tag } = children[i];
      const end = tag && tag.closer ? positions.get(tag.closer) : undefined;
      if (end < to) {
        result.push(section(i, end));
        i = end;
      } else {
        result.push(children[i]);
      }
    }
    return result;
  }

  function section(start, end) {
    const opener = children[start];
    const content = group(start + 1, end);
    for (const node of content) {
      if (node.tag && node.tag.opener === opener.tag) {
        node.role = 'separator';
        node.kind = 'section.middle';
      }
    }
    opener.role = 'open';
    children[end].role = 'close';
    return make_section([opener, ...content, children[end]]);
  }

  return group(0, children.length);
}

module.exports = { pair_tags, group_sections };
