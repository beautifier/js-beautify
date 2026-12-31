/*jshint mocha:true, node:true, esversion: 11 */
'use strict';

const assert = require('assert');
const { pair_tags, StepPairer, group_sections } = require('../../src/layout/sections');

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

  // Each word is a tag with these steps: `(` opens, `)` closes, `|` is a middle, `:` an else,
  // `_` a gap.
  describe('of tags without names', () => {
    const steps = { '(': 'open', ')': 'close', '|': 'middle', ':': 'else', '_': 'gap' };
    const read_steps = source => source.split(' ').map(text => {
      return { text, tag: /[a-z]/.test(text) ? undefined : { steps: [...text].map(step => steps[step]) } };
    });
    const pair = nodes => {
      const pairer = new StepPairer();
      nodes.filter(node => node.tag).forEach(node => pairer.add(node.tag));
    };
    const group_steps = source => {
      const nodes = read_steps(source);
      pair(nodes);
      return show(group_sections(nodes, children => ({ children })));
    };

    it('end at the tag that closes what the first one opened', () => {
      assert.strictEqual(group_steps('( x ( y ) ) z'), '[open:( x [open:( y close:)] close:)] z');
      assert.strictEqual(group_steps('( x | y : z )'), '[open:( x separator:| y separator:: z close:)]');
      assert.strictEqual(group_steps('x ) | ( y'), 'x ) | ( y');
      assert.strictEqual(group_steps(')( x )'), '[open:)( x close:)]');
    });

    it('go on if a tag closes and opens', () => {
      assert.strictEqual(group_steps('( x )( y )'), '[open:( x separator:)( y close:)]');
    });

    it('are one if one tag opens several', () => {
      assert.strictEqual(group_steps('(( x ))'), '[open:(( x close:))]');
      assert.strictEqual(group_steps('(( x ) y )'), '[open:(( x separator:) y close:)]');
      assert.strictEqual(group_steps('(( x ): y )'), '[open:(( x separator:): y close:)]');
      assert.strictEqual(group_steps('( x :( y )) z'), '[open:( x separator::( y close:))] z');
    });

    it('can have something between two branches', () => {
      assert.strictEqual(group_steps('( x _ a b | y : z )'), '[open:( x separator:_ separator:a separator:b separator:| y separator:: z close:)]');
      assert.strictEqual(group_steps('( ( x _ a : y ) _ b : z )'), '[open:( [open:( x separator:_ separator:a separator:: y close:)] separator:_ separator:b separator:: z close:)]');
    });

    it('share a tag that closes several, which goes with the outermost', () => {
      assert.strictEqual(group_steps('( x ( y )) z'), '[open:( x [open:( y] close:))] z');
      assert.strictEqual(group_steps('( ( x | y )) z'), '[open:( [open:( x separator:| y] close:))] z');
      assert.strictEqual(group_steps('( ( x )| y )'), '[open:( [open:( x] separator:)| y close:)]');
      assert.strictEqual(group_steps('( ( ( x ))) y'), '[open:( [open:( [open:( x]] close:)))] y');
    });

    it('know which middle tag is for all other cases', () => {
      const is_else = source => {
        const nodes = read_steps(source);
        pair(nodes);
        return nodes.map(({ tag }) => tag.is_else ? 'else' : tag.kind).join(' ');
      };
      assert.strictEqual(is_else('( | : )'), 'open middle else close');
      assert.strictEqual(is_else('( ( ): )'), 'open open else close');
      assert.strictEqual(is_else('( )( )'), 'open middle close');
      assert.strictEqual(is_else('( )) )'), 'open close ');
    });
  });
});
