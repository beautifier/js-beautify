// Edges that the parser in this folder does not produce, or that random cases
// rarely reach. Mutation testing showed that nothing else covered them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layout } from '../../src/layout/index.ts';
import type { Block, BlockStyle, GapStyle, Node, Settings } from '../../src/layout/index.ts';

const never: GapStyle = { break: 'never', flat: '' };
const kept: GapStyle = { break: 'never', flat: ' ', preserve: true };

function format(children: Node[], styles: Record<string, BlockStyle>, rest: Partial<Settings> = {}): string {
  const settings: Settings = { width: 80, indent: 4, maxBlankLines: 1, breakOrder: 'outermost', styles, ...rest };
  return layout({ kind: 'root', children }, settings).toString();
}

test('later lines of a token get no base indent', () => {
  assert.equal(format([{ text: '`a\nb`' }], {}, { baseIndent: '> ' }), '> `a\nb`');
  assert.equal(format([{ text: '`a\nb`', commentsBefore: [{ text: '/* c */' }] }], {}, { baseIndent: '> ' }), '> /* c */ `a\nb`');
});

test('a block with nothing in it is an error', () => {
  const empty: Block = { kind: 'call', children: [] };
  const styles: Record<string, BlockStyle> = { other: { beforeOverrides: true }, root: { afterSeparator: kept } };
  assert.throws(() => format([], {}), /Block "root" is empty/);
  assert.throws(() => format([empty], {}), /Block "call" is empty/);
  assert.throws(() => format([{ text: 'a' }, empty], styles), /Block "call" is empty/);
  assert.throws(() => format([{ text: 'a' }, { text: ',', role: 'separator' }, empty], styles), /Block "call" is empty/);
});

test('no space before the end of the input',() => {
  assert.equal(format([{ text: 'a' }, { text: '', role: 'close' }], { root: { beforeClose: { break: 'never', flat: ' ' } } }), 'a');
});

test('onlyIfNextFits, at the exact width and with a multi-line token', () => {
  const styles: Record<string, BlockStyle> = {
    assign: { beforeSeparator: { break: 'never', flat: ' ' },afterSeparator: { break: 'fill', flat: ' ', onlyIfNextFits: true } },
    call: { afterOpen: { break: 'group', flat: '' }, beforeClose: { break: 'group', flat: '' } },
  };
  const assign = (argument: string): Node[] => {
    const call: Block = { kind: 'call', children: [{ text: 'add(', role: 'open' }, { text: argument }, { text: ')', role: 'close' }] };
    return [{ kind: 'assign', children: [{ text: 'total' }, { text: '=', role: 'separator' }, call] }];
  };
  assert.equal(format(assign('three'), styles, { width: 14 }), 'total =\n    add(three)');
  assert.equal(format(assign('three'), styles, { width: 13 }), 'total = add(\n    three\n)');
  assert.equal(format(assign('`a\nb`'), styles, { width: 12 }), 'total = add(\n    `a\nb`\n)');
});

test('a forbidden break with a comment does not follow other breaks', () => {
  const call = (separator: GapStyle): Record<string, BlockStyle> => ({
    call: { afterOpen: { break: 'always' }, beforeSeparator: never, afterSeparator: separator, beforeClose: never },
  });
  const source: Block = {
    kind: 'call',
    children: [
      { text: '(', role: 'open' }, { text: 'a' }, { text: ',', role: 'separator' },
      { text: 'b', breakBefore: 'forbid', commentsBefore: [{ text: '/* c */' }] }, { text: ')', role: 'close' },
    ],
  };
  for (const rule of ['ifBroken', 'ifMultiline', 'group'] as const) {
    assert.equal(format([source], call({ break: rule, flat: ' ' })), '(\n    a, /* c */ b)', rule);
  }
});

test('a separator at either end of a block', () => {
  const a: Node = { text: 'a', newlinesBefore: 1 };
  const comma: Node = { text: ',', role: 'separator', newlinesBefore: 1 };
  const styles: Record<string, BlockStyle> = { root: { beforeSeparator: never, afterSeparator: kept } };
  assert.equal(format([comma, { text: 'a' }], styles), ', a');
  assert.equal(format([a, { ...comma, newlinesBefore: 0 }], { root: { beforeSeparator: { ...kept, flat: '' } } }), 'a,');

  // A newline next to a bracket is not the separator's to keep.
  const open: Node = { text: '(', role: 'open' };
  const close: Node = { text: ')', role: 'close', newlinesBefore: 1 };
  assert.equal(format([open, comma, { text: 'a' }], { root: { ...styles.root, afterOpen: never } }), '(, a');
  assert.equal(format([{ text: 'a' }, { ...comma, newlinesBefore: 0 }, close], { root: { beforeSeparator: { ...kept, flat: '' }, afterSeparator: never, beforeClose: never } }), 'a,)');
});
