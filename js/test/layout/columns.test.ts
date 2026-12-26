// Columns: `columns` on a block, and `alignTo` for the boundaries inside it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layout } from '../../src/layout/index.ts';
import type { BlockStyle, Settings } from '../../src/layout/index.ts';
import { parse } from './parse.ts';

const lines: BlockStyle = {
  wrap: { afterOpen: 'always', afterSeparator: 'always', beforeClose: 'always' },
  preserveNewlines: { afterOpen: 'always', afterSeparator: 'always', beforeClose: 'always' },
};
const object: BlockStyle = { ...lines, columns: { value: {} } };
const item: BlockStyle = { separators: { colon: { alignTo: { after: 'value' } } } };
const base: Settings = { width: 80, indent: 4, maxBlankLines: 1, wrapOrder: 'outermost', styles: { object, item } };

function format(source: string, styles: Record<string, BlockStyle> = {}, rest: Partial<Settings> = {}): string {
  return layout(parse(source), { ...base, ...rest, styles: { ...base.styles, ...styles } }).toString();
}
// Of the lines inside the outer braces, without their indent.
const rows = (...args: Parameters<typeof format>) => format(...args).split('\n').slice(1, -1).map(line => line.slice(4));

test('values line up with the widest row', () => {
  assert.equal(format('{a: 1, port: 2, bc: 3}'), '{\n    a:    1,\n    port: 2,\n    bc:   3\n}');
});

test('a row alone in its run, or already level, gets no padding', () => {
  assert.deepEqual(rows('{a: 1}'), ['a: 1']);
  assert.deepEqual(rows('{a: 1, b: 2}'), ['a: 1,', 'b: 2']);
});

test('nothing lines up without a column of that name', () => {
  assert.deepEqual(rows('{a: 1, port: 2}', { object: lines }), ['a: 1,', 'port: 2']);
  assert.deepEqual(rows('{a: 1, port: 2}', { object: { ...lines, columns: { other: {} } } }), ['a: 1,', 'port: 2']);
});

test('a column can be before the separator', () => {
  const before: BlockStyle = { separators: { colon: { alignTo: { before: 'value' }, space: { before: 'always' } } } };
  assert.deepEqual(rows('{a: 1, port: 2}', { item: before }), ['a    : 1,', 'port : 2']);
});

test('blank lines, comment lines and lines with no cell end a run', () => {
  assert.deepEqual(rows('{a: 1,\n\nport: 2, b: 3}'), ['a: 1,', '', 'port: 2,', 'b:    3']);
  assert.deepEqual(rows('{a: 1,\n// c\nport: 2, b: 3}'), ['a: 1,', '// c', 'port: 2,', 'b:    3']);
  assert.deepEqual(rows('{a: 1, name, port: 2, b: 3}'), ['a: 1,', 'name,', 'port: 2,', 'b:    3']);
});

test('comments at the end of a line do not end a run', () => {
  assert.deepEqual(rows('{a: 1, // one\nport: 2, /* two */\nb: 3}'), ['a:    1, // one', 'port: 2, /* two */', 'b:    3']);
});

test('a comment before the name moves the cell, and one before the value means there is none', () => {
  assert.deepEqual(rows('{/* c */ a: 1, port: 2}'), ['/* c */ a: 1,', 'port:      2']);
  assert.deepEqual(rows('{a: /* c */ 1, port: 2, b: 3}'), ['a: /* c */ 1,', 'port: 2,', 'b:    3']);
});

test('a row can start on the last line of a comment', () => {
  assert.equal(format('{/* x\n y */ a: 1, port: 2}'), '{\n    /* x\n y */ a:  1,\n    port: 2\n}');
});

test('a row of several lines ends the run, and stays as it is', () => {
  assert.deepEqual(rows('{a: 1, bcd: 2, longer: {x: 1, yz: 2}, e: 3, fg: 4}'),
    ['a:   1,', 'bcd: 2,', 'longer: {', '    x:  1,', '    yz: 2', '},', 'e:  3,', 'fg: 4']);
  assert.deepEqual(rows('{a: `1\n2`, port: 2, b: 3}'), ['a: `1', '', 'port: 2,', 'b:    3'].map((line, i) => i === 1 ? '' : line));
});

test('a block with a column of its own hides the outer one', () => {
  const inline = { array: { columns: { value: {} } } };
  assert.deepEqual(rows('{a: 1, port: [b: 2], c: 3}', inline), ['a:    1,', 'port: [b: 2],', 'c:    3']);
  assert.deepEqual(rows('{port: 1, [b: 2], c: 3}', inline), ['port: 1,', '[b: 2],', 'c: 3']);
});

test('a line with two cells for one column is not a row', () => {
  const pairs: BlockStyle = { ...object, wrap: { afterOpen: 'always', beforeClose: 'always' } };
  assert.deepEqual(rows('{a: 1, port: 2,\nlonger: 3,\nb: 4}', { object: pairs }), ['a: 1, port: 2,', 'longer: 3,', 'b:      4']);
});

test('a row that needs more than maxPadding is wider than its column', () => {
  const limited = (maxPadding: number) => ({ object: { ...lines, columns: { value: { maxPadding } } } });
  const source = '{a: 1, longest: 2, port: 3, b: 4}';
  assert.deepEqual(rows(source, limited(6)), ['a:       1,', 'longest: 2,', 'port:    3,', 'b:       4']);
  assert.deepEqual(rows(source, limited(5)), ['a:    1,', 'longest: 2,', 'port: 3,', 'b:    4']);
  assert.deepEqual(rows(source, limited(0)), ['a: 1,', 'longest: 2,', 'port: 3,', 'b: 4']);
});

test('a row that padding would make too long gets none', () => {
  const source = '{port: 1, b: "234567", c: 2}';
  assert.deepEqual(rows(source, {}, { width: 19 }), ['port: 1,', 'b:    "234567",', 'c:    2']);
  assert.deepEqual(rows(source, {}, { width: 18 }), ['port: 1,', 'b: "234567",', 'c:    2']);
  assert.deepEqual(rows('{port: 1, b: "234567", // c\nc: 2}', {}, { width: 20 }), ['port: 1,', 'b:    "234567", // c', 'c:    2']);
});

test('columns line up in order, each after the padding of those before it', () => {
  const two: Record<string, BlockStyle> = {
    object: { ...lines, columns: { value: {}, operator: {} } },
    item,
    binary: { alignTo: { beforeSeparator: 'operator' }, space: { beforeSeparator: 'always' } },
  };
  assert.deepEqual(rows('{a: 1 + 2, port: 100 + 3}', two), ['a:    1   + 2,', 'port: 100 + 3']);
});

test('a column of the root covers the first and last lines', () => {
  const styles: Record<string, BlockStyle> = {
    root: { wrap: { between: 'always' }, columns: { value: {} } },
    statement: { separators: { colon: { alignTo: { after: 'value' } } } },
  };
  assert.equal(format('a: 1; port: 2; b: 3;', styles), 'a:    1;\nport: 2;\nb:    3;');
});

test('padding is in spaces after an indent of tabs', () => {
  assert.equal(format('{a: 1, port: 2}', {}, { indentText: '\t' }), '{\n\ta:    1,\n\tport: 2\n}');
});
