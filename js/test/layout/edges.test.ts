// Edges that the parser in this folder does not produce, or that random cases
// rarely reach. Mutation testing showed that nothing else covered them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layout } from '../../src/layout/index.ts';
import { parse } from './parse.ts';
import type { Block, BlockStyle, Follows, Node, Settings, Token } from '../../src/layout/index.ts';

const keepsAfter: BlockStyle = { space: { afterSeparator: 'always' }, preserveNewlines: { afterSeparator: 'always' } };
const keepsBefore: BlockStyle = { preserveNewlines: { beforeSeparator: 'always' } };

function format(children: Node[], styles: Record<string, BlockStyle>, rest: Partial<Settings> = {}): string {
  const settings: Settings = { width: 80, indent: 4, maxBlankLines: 1, wrapOrder: 'outermost', styles, ...rest };
  return layout({ kind: 'root', children }, settings).toString();
}

test('later lines of a token get no base indent', () => {
  assert.equal(format([{ text: '`a\nb`' }], {}, { baseIndent: '> ' }), '> `a\nb`');
  assert.equal(format([{ text: '`a\nb`', commentsBefore: [{ text: '/* c */' }] }], {}, { baseIndent: '> ' }), '> /* c */ `a\nb`');
});

test('a block with nothing in it is left out', () => {
  const empty: Block = { kind: 'call', children: [] };
  const nested: Block = { kind: 'call', children: [empty, { kind: 'call', children: [empty] }] };
  const lines: Record<string, BlockStyle> = { root: { wrap: { between: 'always' } }, call: { wrap: { before: 'always' }, wrappedBubbles: true } };
  for (const nothing of [empty, nested]) {
    assert.equal(format([], lines), '');
    assert.equal(format([nothing], lines, { baseIndent: '> ' }), '');
    assert.equal(format([nothing, { text: 'a' }, nothing, { text: 'b' }, nothing], lines), 'a\nb');
    assert.equal(format([{ text: 'a' }, { kind: 'call', children: [nothing, { text: 'b' }] }], lines), 'a\nb');
  }
});

test('leaving out an empty block does not change the tree', () => {
  const children: Node[] = [{ text: 'a' }, { kind: 'call', children: [] }];
  format(children, {});
  assert.equal(children.length, 2);
});

test('a wrap that the tree both requires and forbids is an error', () => {
  assert.throws(() => format([{ text: 'a', wrapAfter: 'require' }, { text: 'b', wrapBefore: 'forbid' }], {}), /Wrap in "root" block is both required and forbidden/);
});

test('no space before the end of the input',() => {
  assert.equal(format([{ text: 'a' }, { text: '', role: 'close' }], { root: { space: { beforeClose: 'always' } } }), 'a');
});

test('onlyIfNextFits, at the exact width and with a multi-line token', () => {
  const styles: Record<string, BlockStyle> = {
    assign: { wrap: { afterSeparator: 'ifTooLong' }, space: { beforeSeparator: 'always', afterSeparator: 'always' }, onlyIfNextFits: { afterSeparator: true } },
    call: { wrap: { afterOpen: 'ifTooLong', beforeClose: 'ifTooLong' }, wrapFollows: { afterOpen: 'group', beforeClose: 'group' } },
  };
  const assign = (argument: string): Node[] => {
    const call: Block = { kind: 'call', children: [{ text: 'add(', role: 'open' }, { text: argument }, { text: ')', role: 'close' }] };
    return [{ kind: 'assign', children: [{ text: 'total' }, { text: '=', role: 'separator' }, call] }];
  };
  assert.equal(format(assign('three'), styles, { width: 14 }), 'total =\n    add(three)');
  assert.equal(format(assign('three'), styles, { width: 13 }), 'total = add(\n    three\n)');
  assert.equal(format(assign('`a\nb`'), styles, { width: 12 }), 'total = add(\n    `a\nb`\n)');
});

test('onlyIfNextFits, with a comment and with a value that is already wrapped', () => {
  const equals: Node = { text: '=', role: 'separator' };
  const spaced: BlockStyle = { wrap: { between: 'ifTooLong', afterSeparator: 'ifTooLong' }, space: { between: 'always', beforeSeparator: 'always', afterSeparator: 'always' }, onlyIfNextFits: { afterSeparator: true } };
  const commented: Node[] = [{ text: 'let' }, { text: 'total' }, equals, { text: 'three', commentsBefore: [{ text: '/* c */' }] }];
  assert.equal(format([{ kind: 'assign', children: commented }], { assign: spaced }, { width: 17 }), 'let total =\n    /* c */ three');
  assert.equal(format([{ kind: 'assign', children: commented }], { assign: spaced }, { width: 16 }), 'let\n    total =\n    /* c */ three');

  const call: Block = { kind: 'call', children: [{ text: 'add(', role: 'open' }, { text: 'three' }, { text: ')', role: 'close' }] };
  const styles: Record<string, BlockStyle> = { assign: spaced, call: { wrap: { afterOpen: 'always', beforeClose: 'always' } } };
  assert.equal(format([{ kind: 'assign', children: [{ text: 'total' }, { text: 'more' }, equals, call] }], styles, { width: 15 }),
    'total\n    more = add(\n        three\n    )');
});

test('minItems counts what is between separators, or each child if there are none', () => {
  const styles = (minItems: number): Record<string, BlockStyle> => ({
    list: { minItems, wrap: { afterOpen: 'always', between: 'always', beforeSeparator: 'always' }, wrapFollows: { beforeClose: 'block' } },
  });
  const open: Node = { text: '(', role: 'open' };
  const close: Node = { text: ')', role: 'close' };
  const words: Node = { kind: 'list', children: [open, { text: 'a' }, { text: 'b' }, close] };
  assert.equal(format([{ kind: 'list', children: [open, { text: 'a' }, close] }], styles(2)), '(a)');
  assert.equal(format([words], styles(3)), '(ab)');
  assert.equal(format([words], styles(2)), '(\n    a\n    b\n)');
  const pairs: Node = { kind: 'list', children: [{ kind: 'call', children: [{ text: 'a' }, { text: '()' }] }, { text: 'b' }, { text: ',', role: 'separator' }, { text: 'c' }] };
  assert.equal(format([pairs], styles(3)), 'a()b,c');
  assert.equal(format([pairs], styles(2)), 'a()\n    b\n    ,c');
});

test('a line is only filled once what wraps before it, because of it, has wrapped', () => {
  const words = (text: string): Node[] => text.split(' ').map(word => ({ text: word, spaceBefore: 'prefer' }));
  const list = (kind: string, children: Node[]): Node => ({ kind, children: [{ text: '(', role: 'open' }, ...children, { text: ')', role: 'close' }] });
  const styles: Record<string, BlockStyle> = {
    list: { wrap: { between: 'ifTooLong' }, wrapFollows: { afterOpen: 'block', beforeClose: 'block' } },
    inner: { wrap: { between: 'ifTooLong' }, wrappedBubbles: true },
  };
  const at = (width: number): Partial<Settings> => ({ width, wrapOrder: 'lastFit' });
  assert.equal(format([list('list', words('aaa bbb ccc ddd eee'))], styles, at(14)), '(\n    aaa bbb\n    ccc ddd\n    eee\n)');
  // The block inside counts for the one around it, which then has the only wraps needed.
  assert.equal(format([list('list', [{ kind: 'inner', children: words('aaa bbb ccc') }])], styles, at(12)), '(\n    aaa bbb\n        ccc\n)');
  assert.equal(format([list('list', [{ kind: 'inner', children: words('aa bb cc') }])], styles, at(9)), '(\n    aa bb\n        cc\n)');
  assert.equal(format([{ text: 'long' }, list('list', [{ kind: 'inner', children: words('aa bb cc') }])], styles, at(12)), 'long(\n    aa bb cc\n)');
});

test('lines before a choice are measured again if it wraps something before them', () => {
  const comma: Node = { text: ',', role: 'separator' };
  const list = (kind: string, ...items: Node[]): Node => ({ kind, children: [{ text: '(', role: 'open' }, ...items, { text: ')', role: 'close' }] });
  const source = [{ text: 'f' }, list('outer', list('inner', { text: 'aa' }, comma, { text: 'bb' }), comma, { text: 'd' }, comma, { text: 'cc' })];
  const styles = (outer: BlockStyle): Record<string, BlockStyle> => ({
    outer: { alwaysIndent: true, indent: 8, ...outer },
    inner: { wrap: { afterSeparator: 'ifTooLong' } },
  });
  const group = { wrap: { afterOpen: 'ifTooLong', afterSeparator: 'ifTooLong' }, wrapFollows: { afterOpen: 'group', afterSeparator: 'group' } } as const;
  assert.equal(format(source, styles(group), { width: 13 }), 'f(\n        (aa,\n            bb),\n        d,\n        cc)');
  // These do not count as wraps, so they cannot be wrapped in place of the choice.
  const uncounted = { wrap: { afterSeparator: 'ifTooLong' }, wrapFollows: { afterOpen: 'block', beforeSeparator: 'block' }, countsAsWrap: { afterOpen: false, beforeSeparator: false } } as const;
  assert.equal(format(source, styles(uncounted), { width: 13 }), 'f(\n        (aa,\n            bb)\n        ,d\n        ,\n        cc)');
});

test('wraps that follow a choice are not kept if a preserved one makes it unnecessary', () => {
  const twice = (source: string, width: number, styles: Record<string, BlockStyle>, expected: string) => {
    const settings: Settings = { width, indent: 2, maxBlankLines: 1, wrapOrder: 'lastFit', styles };
    assert.equal(layout(parse(source), settings).toString(), expected);
    assert.equal(layout(parse(expected), settings).toString(), expected);
  };
  // Found by random cases, and shortened. The source is not valid code.
  twice('{ext"*eta};gammaDelta(et]/*c/]).gammaDelta/c', 40, {
    root: { wrapFollows: { between: 'branch' } },
    object: { wrap: { beforeClose: 'ifTooLong' }, wrapFollows: { afterOpen: 'branch' } },
    binary: { space: { afterSeparator: 'always' } },
    chain: { wrap: { afterSeparator: 'ifTooLong' }, space: { afterSeparator: 'always' }, preserveNewlines: { afterSeparator: 'always' } },
  }, '{ext " * eta};\ngammaDelta(et] / * c / ]).\n  gammaDelta / c');
  twice('*"text".beta(beta,*/)text")x=a;', 40, {
    call: { minItems: 3, wrap: { afterSeparator: 'always' }, wrapFollows: { afterOpen: 'branch' } },
    binary: { space: { afterSeparator: 'always' } },
    chain: { wrapFollows: { afterSeparator: 'branch' }, space: { afterSeparator: 'always' }, preserveNewlines: { afterSeparator: 'always' } },
  }, '* "text".\n  beta(beta, * / ) text ") x = a;');
});

test('a newline moves to the front of a separator that wraps there', () => {
  assert.equal(format([{ text: 'a' }, { text: ',', role: 'separator' }, { text: 'b', newlinesBefore: 1 }], { root: keepsBefore }), 'a\n,b');
});

test('an indent shared with a parent that starts a line', () => {
  const object: Block = { kind: 'object', children: [{ text: '{', role: 'open' }, { text: 'b' }, { text: '}', role: 'close' }] };
  const call: Block = { kind: 'call', children: [{ text: '(', role: 'open' }, object, { text: ',', role: 'separator' }, { text: 'c' }, { text: ')', role: 'close' }] };
  const styles: Record<string, BlockStyle> = {
    root: { wrap: { between: 'always' } },
    call: { wrap: { afterSeparator: 'always' } },
    object: { indentMode: 'shared', wrap: { afterOpen: 'always', beforeClose: 'always' } },
  };
  assert.equal(format([{ text: 'a' }, call], styles), 'a\n({\n    b\n},\n    c)');
});

const aligned = (wrap: BlockStyle['wrap'], more: BlockStyle = {}): Record<string, BlockStyle> => ({ tag: { indentMode: 'aligned', wrap, ...more } });
const tag = (open: string, ...items: Node[]): Node => ({ kind: 'tag', children: [{ text: open, role: 'open' }, ...items, { text: '>', role: 'close' }] });
const item = (text: string, more: Partial<Token> = {}): Node => ({ text, spaceBefore: 'prefer', ...more });

test('aligned lines start below what follows the opening token', () => {
  const each = aligned({ between: 'always' });
  assert.equal(format([tag('<a', item('b'), item('c'))], each), '<a b\n   c>');
  assert.equal(format([{ text: 'text ' }, tag('<a', item('b'), item('c'))], each), 'text <a b\n        c>');
  assert.equal(format([tag('(', { text: 'b' }, { text: 'c' })], each), '(b\n c>');
  assert.equal(format([tag('<a', item('b'), tag('(', { text: 'c' }, { text: 'd' }), item('e'))], each), '<a b\n   (c\n    d>\n   e>');
  assert.equal(format([tag('<a', tag('(', { text: 'c' }, { text: 'd' }), item('e'))], each), '<a(c\n   d>\n  e>');
});

test('aligned lines of a block with no opening token start below the block', () => {
  const words: Node = { kind: 'tag', children: [item('b'), item('c')] };
  assert.equal(format([{ text: 'a =' }, words], aligned({ between: 'always' })), 'a = b\n    c');
  assert.equal(format([{ text: 'a =' }, words], { root: { wrap: { between: 'always' } }, ...aligned({ between: 'always' }) }), 'a =\nb\nc');
});

test('an aligned block starts its lines at the same column if its first item wraps too', () => {
  assert.equal(format([tag('<a', item('b'), item('c'))], aligned({ afterOpen: 'always', beforeClose: 'always' })), '<a\n   b c\n>');
});

test('aligned lines follow text and comments with newlines, and the indent of their line', () => {
  const each = aligned({ between: 'always' });
  assert.equal(format([{ text: '`x\n12`' }, tag('<a', item('b'), item('c'))], each), '`x\n12`<a b\n      c>');
  assert.equal(format([tag('<a', item('b', { commentsBefore: [{ text: '/**/' }] }), item('c'))], each), '<a /**/ b\n   c>');
  assert.equal(format([tag('<a', item('`x\n y`'), item('c'))], each, { baseIndent: '> ' }), '> <a `x\n y`\n>    c>');
  const inner: Node = { kind: 'inner', children: [{ text: '{', role: 'open' }, tag('<a', item('b'), item('c')), { text: '}', role: 'close' }] };
  const styles = { ...each, inner: { wrap: { afterOpen: 'always', beforeClose: 'always' } } as BlockStyle };
  assert.equal(format([inner], styles), '{\n    <a b\n       c>\n}');
  assert.equal(format([inner], styles, { baseIndent: '> ' }), '> {\n>     <a b\n>        c>\n> }');
  assert.equal(format([inner], styles, { indentText: '\t' }), '{\n\t<a b\n\t   c>\n}');
  assert.equal(format([{ text: '`\n`' }, tag('(', { text: 'b' }, { text: 'c' })], each, { baseIndent: '>>>> ' }), '>>>> `\n`(b\n>>>> c>');
});

test('a line that is too long wraps by its aligned indent', () => {
  const styles = aligned({ between: 'ifTooLong' });
  const source = [{ text: 'text ' }, tag('<a', item('bb'), item('cc'), item('dd'))];
  assert.equal(format(source, styles, { width: 14, wrapOrder: 'lastFit' }), 'text <a bb cc\n        dd>');
  assert.equal(format(source, styles, { width: 13, wrapOrder: 'lastFit' }), 'text <a bb cc\n        dd>');
  assert.equal(format(source, styles, { width: 12, wrapOrder: 'lastFit' }), 'text <a bb\n        cc\n        dd>');
});

test('a forbidden wrap with a comment does not follow other wraps', () => {
  const call = (afterSeparator: Follows): Record<string, BlockStyle> => ({
    call: { wrap: { afterOpen: 'always', afterSeparator: 'ifTooLong' }, wrapFollows: { afterOpen: 'group', afterSeparator }, space: { afterSeparator: 'always' } },
  });
  const source: Block = {
    kind: 'call',
    children: [
      { text: '(', role: 'open' }, { text: 'a' }, { text: ',', role: 'separator' },
      { text: 'b', wrapBefore: 'forbid', commentsBefore: [{ text: '/* c */' }] }, { text: ')', role: 'close' },
    ],
  };
  for (const follows of ['block', 'branch', 'group'] as const) {
    assert.equal(format([source], call(follows)), '(\n    a, /* c */ b)', follows);
  }
});

test('a separator at either end of a block', () => {
  const a: Node = { text: 'a', newlinesBefore: 1 };
  const comma: Node = { text: ',', role: 'separator', newlinesBefore: 1 };
  assert.equal(format([comma, { text: 'a' }], { root: keepsAfter }), ', a');
  assert.equal(format([a, { ...comma, newlinesBefore: 0 }], { root: keepsBefore }), 'a,');

  // A newline next to a bracket is not the separator's to keep.
  const open: Node = { text: '(', role: 'open' };
  const close: Node = { text: ')', role: 'close', newlinesBefore: 1 };
  assert.equal(format([open, comma, { text: 'a' }], { root: keepsAfter }), '(, a');
  assert.equal(format([{ text: 'a' }, { ...comma, newlinesBefore: 0 }, close], { root: keepsBefore }), 'a,)');
});

test('an outermost block that would merge its indent with its parent', () => {
  assert.equal(format([{ text: 'a' }, { text: 'b' }], { root: { indentMode: 'merged', wrap: { between: 'always' } } }), 'a\nb');
});

test('blocks nested 50,000 levels deep', () => {
  const nest = (inner: string): Block => {
    let block: Block = { kind: 'call', children: [{ text: inner }] };
    for (let i = 0; i < 50000; i++) block = { kind: 'call', children: [{ text: '(', role: 'open' }, block, { text: ')', role: 'close' }] };
    return block;
  };
  const styles = { call: { wrap: { afterOpen: 'always', beforeClose: 'always' } } } as const;
  const settings: Settings = { width: 80, indent: 0, maxBlankLines: 1, wrapOrder: 'outermost', styles };
  const wrapped = layout(nest('a'), settings);
  assert.ok(wrapped.toString() === '(\n'.repeat(50000) + 'a' + '\n)'.repeat(50000));
  assert.equal(wrapped.isMultiline, true);
  assert.equal(layout(nest('a'), { ...settings, styles: {} }).isMultiline, false);
  assert.equal(layout(nest('a\nb'), { ...settings, styles: {} }).isMultiline, true);
});
