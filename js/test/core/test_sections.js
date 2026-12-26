/*jshint mocha:true, node:true, esversion: 11 */
'use strict';

const assert = require('assert');
const { pair_tags, group_sections } = require('../../src/layout/sections');

describe('layout sections', function() {
  // `+a` opens a, `/a` closes it, and `|` is a middle tag. Other words are text.
  const kinds = { '+': 'open', '/': 'close', '|': 'middle' };
  const read = source => source.split(' ').map(text => {
    const kind = kinds[text[0]];
    return { text, tag: kind && { kind, name: text.slice(1) } };
  });
  const show = nodes => nodes.map(node => node.children ? `[${show(node.children)}]` : (node.role ? `${node.role}:` : '') + node.text).join(' ');
  const group = source => {
    const nodes = read(source);
    pair_tags(nodes.map(node => node.tag).filter(Boolean));
    return show(group_sections(nodes, children => ({ children })));
  };

  it('are blocks from an opening tag to its closing tag', () => {
    assert.strictEqual(group('x +a y /a z'), 'x [open:+a y close:/a] z');
    assert.strictEqual(group('+a +a x /a /a'), '[open:+a [open:+a x close:/a] close:/a]');
    assert.strictEqual(group('+a /a'), '[open:+a close:/a]');
  });

  it('are divided by their middle tags', () => {
    assert.strictEqual(group('+a x | y /a'), '[open:+a x separator:| y close:/a]');
    assert.strictEqual(group('+a +b | /b | /a'), '[open:+a [open:+b separator:| close:/b] separator:| close:/a]');
  });

  it('leave tags without a partner alone', () => {
    assert.strictEqual(group('+a x'), '+a x');
    assert.strictEqual(group('x /a |'), 'x /a |');
    assert.strictEqual(group('+a +b | y /a /b'), '[open:+a +b separator:| y close:/a] /b');
  });

  it('need both tags among the same children', () => {
    const nodes = read('+a x /a');
    pair_tags([nodes[0].tag, nodes[2].tag]);
    assert.strictEqual(show(group_sections(nodes.slice(0, 2), children => ({ children }))), '+a x');
    assert.strictEqual(show(group_sections(nodes.slice(1), children => ({ children }))), 'x /a');
  });
});
