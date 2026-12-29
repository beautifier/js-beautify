// Settings that the engine does not know are errors: ignoring them would hide typing
// mistakes. TypeScript finds these too, but most callers are plain JavaScript.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layout } from '../../src/layout/index.ts';
import type { Block, Settings } from '../../src/layout/index.ts';

const valid = { width: 80, indent: 4, maxBlankLines: 1, wrapOrder: 'outermost', styles: {} };
const run = (settings: unknown) => layout({ kind: 'root', children: [{ text: 'a' }] }, settings as Settings).toString();
const fails = (change: object, message: string) => assert.throws(() => run({ ...valid, ...change }), { message });

test('every setting there is', () => {
  const all = {
    width: Infinity,
    indent: 0,
    indentText: '\t',
    baseIndent: '',
    maxBlankLines: 0,
    indentBlankLines: true,
    wrapOrder: 'lastFit',
    styles: {
      call: {
        wrap: { before: 'never', after: 'always', afterOpen: 'ifTooLong', empty: 'ifNothingElse' },
        wrapFollows: { before: 'nothing', after: 'group', beforeSeparator: 'block', afterSeparator: 'branch', beforeClose: 'nothing', between: 'nothing' },
        space: { before: 'never', after: 'always', between: 'fromToken' },
        preserveNewlines: { before: 'never', after: 'always', between: 'ifWrapped' },
        indentWrapped: { before: 'never', after: 'always', between: 'ifIndented' },
        countsAsWrap: { before: false },
        blankLines: { before: 2 },
        onlyIfNextFits: { afterSeparator: true },
        indent: 2,
        indentMode: 'nested',
        alwaysIndent: true,
        beforeOverrides: false,
        wrappedBubbles: true,
        separators: { comma: { wrap: { before: 'never', after: 'ifTooLong' }, blankLines: { after: 0 } } },
        minItems: 2,
        alignTo: { afterSeparator: 'value' },
        columns: { value: { maxPadding: 16 }, other: {} },
      },
      item: { indentMode: 'shared' },
      list: { indentMode: 'merged' },
    },
  };
  assert.equal(run(all), 'a');
});

test('a setting that is undefined is one that is left out', () => {
  assert.equal(run({ ...valid, indentText: undefined, styles: { call: { wrap: undefined, space: { before: undefined } } } }), 'a');
});

test('a kind of block, separator or column that is undefined is one that is left out', () => {
  const token = (text: string, more = {}) => ({ text, ...more });
  const inner = { kind: 'item', children: [token('b'), token(':', { role: 'separator', kind: 'colon' }), token('c')] };
  const call = { kind: 'call', children: [token('a(', { role: 'open' }), inner, token(',', { role: 'separator', kind: 'comma' }), token('d'), token(')', { role: 'close' })] };
  const tree = { kind: 'root', children: [call] } as Block;
  const wrap = { afterOpen: 'always', afterSeparator: 'always', beforeClose: 'always' };
  const outputs = [
    [{ call: { wrap } }, { call: { wrap }, item: undefined, other: undefined }],
    [{ call: { wrap, separators: {} } }, { call: { wrap, separators: { comma: undefined } } }],
    [{ call: { wrap, columns: {} }, item: {} }, { call: { wrap, columns: { value: undefined } }, item: { separators: undefined, columns: undefined } }],
  ].map(pair => pair.map(styles => layout(tree, { ...valid, styles } as unknown as Settings).toString()));
  for (const [leftOut, isUndefined] of outputs) {
    assert.equal(leftOut, 'a(\n    b:c,\n    d\n)');
    assert.equal(isUndefined, leftOut);
  }
});

// Every call of layout reads all of its settings, which counts for small files.
test('separators that kinds of block share are only read once', () => {
  const readsWith = (count: number) => {
    let reads = 0;
    const separators = { get comma() { reads++; return { wrap: { after: 'ifTooLong' } }; } };
    const styles = Object.fromEntries(Array.from({ length: count }, (_, i) => ['kind' + i, { separators }]));
    assert.equal(run({ ...valid, styles }), 'a');
    return reads;
  };
  assert.equal(readsWith(20), readsWith(1));
});

test('unknown names', () => {
  fails({ widht: 80 }, 'Unknown setting: widht');
  fails({ styles: { call: { warp: {} } } }, 'Unknown setting: styles.call.warp');
  fails({ styles: { call: { wrap: { afterOpener: 'ifTooLong' } } } }, 'Unknown setting: styles.call.wrap.afterOpener');
  fails({ styles: { call: { separators: { comma: { wrap: { afterSeparator: 'ifTooLong' } } } } } }, 'Unknown setting: styles.call.separators.comma.wrap.afterSeparator');
  fails({ styles: { call: { toString: 1 } } }, 'Unknown setting: styles.call.toString');
  fails({ styles: { call: { columns: { value: { padding: 1 } } } } }, 'Unknown setting: styles.call.columns.value.padding');
});

test('unknown words', () => {
  fails({ wrapOrder: 'innermost' }, 'Setting wrapOrder must be one of outermost, lastFit, not "innermost"');
  fails({ styles: { call: { space: { empty: true } } } }, 'Setting styles.call.space.empty must be one of never, always, fromToken, not true');
  fails({ styles: { call: { indentMode: 'join' } } }, 'Setting styles.call.indentMode must be one of nested, shared, merged, aligned, not "join"');
});

test('values of another type', () => {
  fails({ width: '80' }, 'Setting width must be a number, 0 or more, not "80"');
  fails({ width: NaN }, 'Setting width must be a number, 0 or more, not NaN');
  fails({ styles: { call: { indent: -1 } } }, 'Setting styles.call.indent must be a number, 0 or more, not -1');
  fails({ styles: { call: { countsAsWrap: { before: 'always' } } } }, 'Setting styles.call.countsAsWrap.before must be true or false, not "always"');
  fails({ styles: { call: { alignTo: { afterOpen: true } } } }, 'Setting styles.call.alignTo.afterOpen must be a string, not true');
  fails({ baseIndent: 4 },'Setting baseIndent must be a string, not 4');
  fails({ styles: { call: { wrap: 'always' } } }, 'Setting styles.call.wrap must be an object, not "always"');
  fails({ styles: { call: null } }, 'Setting styles.call must be an object, not null');
});

test('settings that are missing', () => {
  for (const name of ['width', 'indent', 'maxBlankLines', 'wrapOrder', 'styles']) fails({ [name]: undefined }, `Setting ${name} is missing`);
  assert.throws(() => run(undefined), { message: 'Settings must be an object, not undefined' });
});
