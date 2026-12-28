import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LaidOutBlock, layout } from '../../src/layout/index.ts';
import type { Block, BlockStyle, Follows, Node, Rule, Settings, Space, Token } from '../../src/layout/index.ts';
import { parse } from './parse.ts';

// A rule, and what the boundary follows if that is not 'nothing'.
type Wrap = Rule | `${Rule} ${Follows}`;

function wraps(boundaries: Record<string, Wrap>): BlockStyle {
  const each = (i: number) => Object.fromEntries(Object.entries(boundaries).map(([name, wrap]) => [name, wrap.split(' ')[i]]));
  return { wrap: each(0), wrapFollows: each(1) };
}

function style(indent: number, afterOpen: Wrap, beforeSeparator: Wrap, afterSeparator: Wrap, beforeClose: Wrap): BlockStyle {
  return {
    indent,
    ...wraps({ afterOpen, beforeSeparator, afterSeparator, beforeClose }),
    space: { afterSeparator: 'always' },
  };
}

// Adds to a style's `wrap` and `space`, and sets anything else.
function change(style: BlockStyle, changes: BlockStyle): BlockStyle {
  return { ...style, ...changes, wrap: { ...style.wrap, ...changes.wrap }, space: { ...style.space, ...changes.space } };
}

function settings(all: BlockStyle, width = 80, wrapOrder: Settings['wrapOrder'] = 'outermost'): Settings {
  return { width, indent: 4, maxBlankLines: 1, wrapOrder, styles: { call: all, object: all, array: all } };
}

const format = (block: Block, s: Settings) => layout(block, s).toString();

const object = 'a = { b: 1, c: "Hello"};';
const call = 'total = add(one, multiply(two, three, four), five);';

test('object, closer on its own line', () => {
  assert.equal(format(parse(object), settings(style(2, 'always', 'never', 'always', 'always'))),
`a = {
  b: 1,
  c: "Hello"
};`);
});

test('object, closer on the last line', () => {
  const s = change(style(4, 'always', 'never', 'always', 'never'), { space: { beforeClose: 'always' } });
  assert.equal(format(parse(object), settings(s)),
`a = {
    b: 1,
    c: "Hello" };`);
});

test('every boundary wrapped', () => {
  const s = style(2, 'always', 'always', 'always', 'always');
  assert.equal(format(parse('add(one, multiply(two, three, four), five);'), settings(s)),
`add(
  one
  ,
  multiply(
    two
    ,
    three
    ,
    four
  )
  ,
  five
);`);
});

test('outermost first, one item per line', () => {
  assert.equal(format(parse(call), settings(style(4, 'ifTooLong group', 'never', 'ifTooLong group', 'ifTooLong group'), 35)),
`total = add(
    one,
    multiply(two, three, four),
    five
);`);
});

test('outermost first, packed', () => {
  assert.equal(format(parse(call), settings(style(4, 'never', 'never', 'ifTooLong', 'never'), 35)),
`total = add(one,
    multiply(two, three, four),
    five);`);
});

test('last wrap that fits, as js-beautify does', () => {
  assert.equal(format(parse(call), settings(style(4, 'ifTooLong', 'never', 'ifTooLong', 'never'), 35, 'lastFit')),
`total = add(one, multiply(two,
    three, four), five);`);
});

test('a block that never wraps adds no indent', () => {
  const s = settings(style(4, 'always', 'never', 'always', 'always'));
  s.styles.call = style(4, 'never', 'never', 'never', 'never');
  assert.equal(format(parse('foo(bar({ b: 1, c: 2 }));'), s),
`foo(bar({
    b: 1,
    c: 2
}));`);
});

test('indent follows nesting, not the line a block opens on', () => {
  const s = settings(style(4, 'ifTooLong', 'never', 'ifTooLong', 'never'), 20, 'lastFit');
  assert.equal(format(parse('result = compute(first(aaa, bbb), second(ccc, ddd), third(eee));'), s),
`result = compute(
    first(aaa, bbb),
    second(ccc,
        ddd), third(
        eee));`);
});

test('a wrap that does not indent', () => {
  const root: Block = {
    kind: 'statement',
    children: [
      { text: 'f' },
      { kind: 'body', children: [{ text: '{', role: 'open' }, { text: 'a' }, { text: '}', role: 'close' }] },
    ],
  };
  const s = settings(style(4, 'never', 'never', 'never', 'never'));
  s.styles.body = change(style(4, 'always', 'never', 'never', 'always'), { wrap: { before: 'always' }, indentWrapped: { before: 'never' } });
  assert.equal(format(root, s), 'f\n{\n    a\n}');
});

test('a required space beats style', () => {
  const root = parse('x = 1.a;');
  const chain = (root.children[0] as Block).children[2] as Block;
  (chain.children[1] as Token).spaceBefore = 'require';
  assert.equal(format(root, operatorSettings('never', 'never', 80)), 'x = 1 .a;');
});

test('a style can override the space a token prefers or avoids, but not one it requires', () => {
  const spaces = (space?: Space) => (['avoid', 'prefer', 'require', undefined] as const).map(spaceBefore => {
    const root: Block = { kind: 'root', children: [{ text: 'a' }, { text: 'b', spaceBefore }] };
    return format(root, { ...settings({}), styles: space ? { root: { space: { between: space } } } : {} });
  });
  assert.deepEqual(spaces('fromToken'), ['ab', 'a b', 'a b', 'ab']);
  assert.deepEqual(spaces(), ['ab', 'a b', 'a b', 'ab']); // no style
  assert.deepEqual(spaces('never'), ['ab', 'ab', 'a b', 'ab']);
  assert.deepEqual(spaces('always'), ['a b', 'a b', 'a b', 'a b']);
});

test('a style that says nothing about space leaves it to the tokens', () => {
  const list: Block = {
    kind: 'list',
    children: [
      { text: '(', role: 'open' }, { text: 'a', spaceBefore: 'prefer' }, { text: ',', role: 'separator', spaceBefore: 'prefer' }, { text: 'b' },
      { text: 'c', spaceBefore: 'prefer' }, { text: ')', role: 'close', spaceBefore: 'prefer' },
    ],
  };
  const empty: Block = { kind: 'list', children: [{ text: '(', role: 'open' }, { text: ')', role: 'close', spaceBefore: 'prefer' }] };
  for (const style of [undefined, {}, { indent: 2 }, { wrap: { afterOpen: 'never' } }] as (BlockStyle | undefined)[]) {
    const styles: Settings['styles'] = style ? { list: style } : {};
    assert.equal(format(list, { ...settings({}), styles }), '( a ,b c )');
    assert.equal(format(empty, { ...settings({}), styles }), '( )');
  }
});

test('a comment has a space straight after an opener only if it requires one or the style adds it', () => {
  const comment = (space: Space, spaceBefore?: 'require') => format({
    kind: 'call',
    children: [{ text: '(', role: 'open' }, { text: 'a', commentsBefore: [{ text: '/* c */', spaceBefore }] }],
  }, settings({ space: { afterOpen: space } }));
  assert.equal(comment('never'), '(/* c */ a');
  assert.equal(comment('never', 'require'), '( /* c */ a');
  assert.equal(comment('always'), '( /* c */ a');
});

test('outermost does not wrap unrelated code to shorten a line', () => {
  const s = operatorSettings('ifTooLong group', 'never', 30);
  assert.equal(format(parse('x = abcdef(first, second); y = a.b;'), s),
`x = abcdef(first,
    second); y = a.b;`);
});

test('onlyIfNextFits', () => {
  const assign = (source: string) => {
    const [name, equals, value, end] = (parse(source).children[0] as Block).children;
    const separator: Token = { ...equals as Token, role: 'separator' };
    return { kind: 'root', children: [{ kind: 'assign', children: [name, separator, value, end] }] };
  };
  const s = settings(style(4, 'ifTooLong group', 'never', 'ifTooLong group', 'ifTooLong group'), 30);
  s.styles.assign = { wrap: { afterSeparator: 'ifTooLong' }, space: { beforeSeparator: 'always', afterSeparator: 'always' } };
  const long = 'total = add(first, second, third, fourth);';
  assert.equal(format(assign(long), s), 'total =\n    add(\n        first,\n        second,\n        third,\n        fourth\n    );');

  s.styles.assign.onlyIfNextFits = { afterSeparator: true };
  assert.equal(format(assign(long), s), 'total = add(\n    first,\n    second,\n    third,\n    fourth\n);');
  // Fits on its own line, so wrapping after `=` is enough.
  assert.equal(format(assign('total = add(first, second);'), { ...s, width: 26 }), 'total =\n    add(first, second);');
  // Nothing else to wrap.
  assert.equal(format(assign('total = aVeryLongNameThatNeverFitsAnywhere;'), s), 'total =\n    aVeryLongNameThatNeverFitsAnywhere;');
});

test('ifNothingElse', () => {
  const s = settings(style(4, 'never branch', 'never', 'never branch', 'never branch'), 30);
  s.styles.array = style(4, 'never', 'never', 'ifTooLong', 'never');
  const short = 'x = [{ a: 1, b: 2 }, { c: 3, d: 4 }];';
  const long = 'x = { alpha: 1, beta: 2, gamma: 3 };';
  assert.equal(format(parse(long), s), 'x = {alpha: 1, beta: 2, gamma: 3};');

  s.styles.object = change(s.styles.object, { wrap: { afterOpen: 'ifNothingElse' } });
  assert.equal(format(parse(long), s), 'x = {\n    alpha: 1,\n    beta: 2,\n    gamma: 3\n};');
  assert.equal(format(parse(long), { ...s, width: 34 }), 'x = {alpha: 1, beta: 2, gamma: 3};');
  // The array can wrap, so the objects stay whole.
  assert.equal(format(parse(short), s), 'x = [{a: 1, b: 2},\n    {c: 3, d: 4}];');
});

test('preserveNewlines ifWrapped, a boundary that also follows its block, and empty', () => {
  const s = settings(style(4, 'ifTooLong', 'never', 'ifTooLong', 'never'), 20);
  s.styles.call.preserveNewlines = { beforeClose: 'ifWrapped' };
  assert.equal(format(parse('add(one\n);'), s), 'add(one);');
  assert.equal(format(parse('add(one, two, three, four\n);'), s), 'add(one, two, three,\n    four\n);');

  s.styles.call.wrapFollows = { afterSeparator: 'block' };
  assert.equal(format(parse('add(one, two);'), s), 'add(one, two);');
  assert.equal(format(parse('add(one, two, three, four);'), s), 'add(one,\n    two,\n    three,\n    four);');

  s.styles.call = change(s.styles.call, { space: { empty: 'always' } });
  assert.equal(format(parse('add();'), s), 'add( );');
});

test('indentText and baseIndent', () => {
  const s = { ...settings(style(4, 'ifTooLong', 'never', 'ifTooLong', 'never'), 20), indentText: '\t', baseIndent: '  ' };
  assert.equal(format(parse('add(one, two, three, four);'), s), '  add(one, two,\n  \tthree, four);');
  s.styles.root = { wrap: { between: 'always' }, preserveNewlines: { between: 'always' } };
  s.maxBlankLines = 1;
  assert.equal(format(parse('a;\n\nb; /* c\nd */ e;'), s), '  a;\n\n  b;\n  /* c\nd */ e;');
});

test('indentWrapped ifIndented, and countsAsWrap', () => {
  const s = settings(style(4, 'never', 'never', 'ifTooLong', 'always'), 20);
  s.styles.call = change(s.styles.call, { wrap: { beforeSeparator: 'always', beforeClose: 'never' }, indentWrapped: { beforeSeparator: 'ifIndented' } });
  assert.equal(format(parse('add(one, two);'), s), 'add(one\n, two);');
  const wrapped = change(s.styles.call, { wrap: { afterOpen: 'always' } });
  assert.equal(format(parse('add(one, two);'), { ...s, styles: { call: wrapped } }), 'add(\n    one\n    , two);');

  // Whether the wrap before the comma makes the `)` follow.
  const closer: BlockStyle = { ...s.styles.call, wrapFollows: { beforeClose: 'block' } };
  assert.equal(format(parse('add(one, two);'), { ...s, styles: { call: closer } }), 'add(one\n    , two\n);');
  const uncounted = { ...s, styles: { call: { ...closer, countsAsWrap: { beforeSeparator: false } } } };
  assert.equal(format(parse('add(one, two);'), uncounted), 'add(one\n, two);');
  // With a comment there, it counts after all.
  assert.equal(format(parse('add(one /* c */, two);'), uncounted), 'add(one /* c */\n    , two\n);');
});

test('following a branch, wrappedBubbles and beforeOverrides', () => {
  const s = settings(style(4, 'never', 'never', 'ifTooLong', 'never'), 20);
  s.styles.object = style(4, 'never branch', 'never', 'never branch', 'never branch');
  assert.equal(format(parse('x = {a: add(one, two)};'), { ...s, width: 40 }), 'x = {a: add(one, two)};');
  // The object wraps only because the call did, so the call stays wrapped even
  // though it would now fit.
  assert.equal(format(parse('x = {a: add(one, two)};'), s), 'x = {\n    a: add(one,\n        two)\n};');

  const t = settings(style(4, 'never', 'never', 'never', 'never block'));
  t.styles.array = { ...style(2, 'never', 'never', 'always', 'never'), wrappedBubbles: true };
  assert.equal(format(parse('add([1, 2]);'), t), 'add([1,\n      2]\n);');
  t.styles.array = change(style(2, 'never', 'never', 'never', 'never'), { beforeOverrides: true, wrap: { before: 'always' } });
  assert.equal(format(parse('add([1, 2]);'), t), 'add(\n    [1, 2]\n);');
});

test('beforeOverrides leaves a boundary that always wraps as it is', () => {
  const s = settings(style(4, 'never', 'never', 'always', 'never'));
  s.styles.array = change(style(2, 'never', 'never', 'never', 'never'), { beforeOverrides: true, wrap: { before: 'always' }, indentWrapped: { before: 'never' } });
  assert.equal(format(parse('add(1, [2]);'), s), 'add(1,\n    [2]);');
});

test('indentBlankLines and sourceIndent', () => {
  const s = settings(style(4, 'never', 'never', 'never', 'never'));
  s.styles.root = { wrap: { between: 'always' }, preserveNewlines: { between: 'always' } };
  s.styles.object = {
    wrap: { afterOpen: 'always', afterSeparator: 'always', beforeClose: 'always' },
    preserveNewlines: { afterOpen: 'always', afterSeparator: 'always', beforeClose: 'always' },
  };
  const source = 'x = {\n\n  a: 1,\n\n b: 2\n\n      };\n\ny;';
  assert.equal(format(parse(source), { ...s, indentBlankLines: true, baseIndent: '> ' }),
    '> x = {\n>     \n>     a: 1,\n>     \n>     b: 2\n>     \n> };\n> \n> y;');
  assert.equal(format(parse(source, true), s), source);
  assert.equal(format(parse('x = {a: 1, b: 2};', true), s), 'x = {\n    a: 1,\n    b: 2\n};');
});

test('alwaysIndent', () => {
  const s = settings(style(4, 'never', 'never', 'never', 'never'));
  s.styles.object = style(4, 'always', 'never', 'always', 'always');
  const source = 'if({ a: 1 });';
  assert.equal(format(parse(source), s), 'if({\n    a: 1\n});');
  s.styles.call.alwaysIndent = true;
  assert.equal(format(parse(source), s), 'if({\n        a: 1\n    });');
});

test('blankLines, before and after a kind of block', () => {
  const rule = (name: string): Block => ({ kind: 'rule', children: [{ text: name }] });
  const root: Block = {
    kind: 'root',
    children: [{ text: 'a' }, rule('b'), rule('c'), { text: 'd', commentsBefore: [{ text: '// e', newlinesBefore: 1, toEndOfLine: true }] }, { text: 'f' }],
  };
  const s = settings(style(4, 'never', 'never', 'never', 'never'));
  s.styles.root = { wrap: { between: 'always' } };
  s.styles.rule = { wrap: { before: 'always', after: 'always' }, blankLines: { before: 1, after: 1 } };
  assert.equal(format(root, s), 'a\n\nb\n\nc\n\n// e\nd\nf');
});

test('blankLines after a kind of block are also for comments at the end', () => {
  const s = settings(style(4, 'never', 'never', 'never', 'never'));
  s.styles.block = { wrap: { between: 'always', beforeSeparator: 'always', afterSeparator: 'always', beforeClose: 'always' }, preserveNewlines: { beforeClose: 'always' } };
  s.styles.rule = { wrap: { after: 'always' }, blankLines: { after: 1 } };
  const rule = (name: string): Block => ({ kind: 'rule', children: [{ text: name }] });
  const block = (last: Node, next: Partial<Token>, role: Token['role'] = 'close'): Block => ({ kind: 'block', children: [{ text: '{', role: 'open' }, last, { text: '}', role, ...next }] });
  const own = { commentsBefore: [{ text: '/* b */', newlinesBefore: 1 }], newlinesBefore: 1 };
  const check = (root: Block, expected: string) => assert.equal(format(root, s), expected);
  check(block(rule('a'), own), '{a\n\n/* b */\n}');
  check(block(rule('a'), own, 'separator'), '{a\n\n/* b */\n}');
  check(block({ kind: 'rules', children: [rule('a')] }, own), '{a\n\n/* b */\n}');
  check(block(rule('a'), {}), '{a\n}');
  check(block({ text: 'a' }, own), '{a\n/* b */\n}');
  check(block(rule('a'), { commentsBefore: [{ text: '/* b */' }] }), '{a /* b */\n}'); // it stays beside the rule
  check({ ...block(rule('a'), { commentsBefore: [{ text: '// b', newlinesBefore: 1, toEndOfLine: true }] }), wrapInside: 'forbid' }, '{a // b\n}');
  s.styles.plain = { wrap: { before: 'always' }, blankLines: { before: 0 } };
  check({ kind: 'block', children: [rule('a'), { kind: 'plain', children: [{ text: 'c', ...own }] }] }, 'a\n/* b */\nc'); // the start of a block decides
  s.styles.block.blankLines = { beforeClose: 2 };
  check(block(rule('a'), own), '{a\n\n\n/* b */\n}');
});

test('comma first', () => {
  const s = style(2, 'always', 'always', 'never', 'always');
  assert.equal(format(parse(object), settings(s)),
`a = {
  b: 1
  , c: "Hello"
};`);
});

// `f(a, b)` parses to root > statement > term > [f, call > [open, a, separator, b, close]].
const callIn = (root: Block) => ((root.children[0] as Block).children[0] as Block).children[1] as Block;

test('tree properties beat style', () => {
  const always = settings(style(2, 'always', 'always', 'always', 'always'));
  const never = settings(style(2, 'never', 'never', 'never', 'never'));

  const whole = parse('f(a, g(b))');
  callIn(whole).wrapInside = 'forbid';
  assert.equal(format(whole, always), 'f(a, g(b))');

  const comment = parse('f(a, b)');
  (callIn(comment).children[2] as Token).wrapAfter = 'require';
  assert.equal(format(comment, never), 'f(a,\n  b)');

  const block = parse('f(a, g(b))');
  (callIn(block).children[3] as Block).wrapBefore = 'forbid';
  callIn(block).children[3] = { ...callIn(block).children[3], wrapInside: 'forbid' } as Block;
  assert.equal(format(block, settings(style(2, 'never', 'never', 'always', 'never'))), 'f(a, g(b))');
});

// What the `)` of the call does when it follows its group, its block, or its branch.
test('following a group, a block or a branch', () => {
  const styles = (follows: Follows): Settings['styles'] => ({
    call: { wrap: { afterOpen: 'ifTooLong' }, wrapFollows: { afterOpen: 'group', beforeClose: follows }, preserveNewlines: { afterOpen: 'always', afterSeparator: 'always' } },
    object: { wrapFollows: { beforeClose: 'block' }, preserveNewlines: { afterOpen: 'always' } },
  });
  const all = (source: string) => (['nothing', 'group', 'block', 'branch'] as const)
    .map(follows => format(parse(source), { ...settings({}), width: Infinity, styles: styles(follows) }).endsWith('\n);'));
  assert.deepEqual(all('add(\nfirst, { b: 1 });'), [false, true, true, true]);
  assert.deepEqual(all('add(first,\n{ b: 1 });'), [false, false, true, true]);
  assert.deepEqual(all('add(first, {\nb: 1 });'), [false, false, false, true]);
});

test('isMultiline marks what would have been a line', () => {
  const root = layout(parse(call), settings(style(4, 'ifTooLong group', 'never', 'ifTooLong group', 'ifTooLong group'), 35));
  const add = ((root.children[0] as LaidOutBlock).children[2] as LaidOutBlock).children[1] as LaidOutBlock;
  const multiply = add.children[3] as LaidOutBlock;
  assert.equal(root.isMultiline, true);
  assert.equal(root.isWrapped, false); // contains newlines, but not its own
  assert.equal(add.isWrapped, true);
  assert.equal(multiply.isMultiline, false);
});

test('shared indent', () => {
  const s = settings(style(4, 'never', 'never', 'always', 'never'));
  s.styles.object = style(4, 'always', 'never', 'always', 'always');
  assert.equal(format(parse('foo({ a: 1 }, b);'), s),
`foo({
        a: 1
    },
    b);`);
  s.styles.object.indentMode = 'shared';
  assert.equal(format(parse('foo({ a: 1 }, b);'), s),
`foo({
    a: 1
},
    b);`);
});

function operatorSettings(before: Wrap, after: Wrap, width: number): Settings {
  const s = settings(style(4, 'ifTooLong', 'never', 'ifTooLong', 'never'), width);
  s.styles.binary = { ...wraps({ beforeSeparator: before, afterSeparator: after }), space: { beforeSeparator: 'always', afterSeparator: 'always' } };
  s.styles.chain = wraps({ beforeSeparator: before });
  return s;
}

test('operators, on either side of the newline', () => {
  const source = 'x = alpha * beta + gamma * delta;';
  assert.equal(format(parse(source), operatorSettings('never', 'ifTooLong', 25)),
`x = alpha * beta +
    gamma * delta;`);
  assert.equal(format(parse(source), operatorSettings('ifTooLong', 'never', 25)),
`x = alpha * beta
    + gamma * delta;`);
});

test('method chain', () => {
  assert.equal(format(parse('x = items.filter(a).map(b).join(c);'), operatorSettings('ifTooLong group', 'never', 25)),
`x = items
    .filter(a)
    .map(b)
    .join(c);`);
});

test('minItems only wraps a short chain if it is too long', () => {
  const s = operatorSettings('always', 'never', 80);
  s.styles.chain.minItems = 3;
  assert.equal(format(parse('x = items.filter(a);'), s), 'x = items.filter(a);');
  assert.equal(format(parse('x = items.filter(a);'), { ...s, width: 18 }), 'x = items\n    .filter(a);');
  assert.equal(format(parse('x = items.filter(a).map(b);'), s), 'x = items\n    .filter(a)\n    .map(b);');
});

function commentSettings(all: BlockStyle, width = 80): Settings {
  const s = settings(all, width);
  s.styles.root = { wrap: { between: 'always' }, space: { between: 'always' }, preserveNewlines: { between: 'always' } };
  return s;
}

const packed = style(4, 'never', 'never', 'ifTooLong', 'never');
const expanded = style(4, 'always', 'never', 'always', 'always');

test('comments stay with their neighbours', () => {
  const source = `// file
a = { // open
b: 1, // about b

// about c
c: 2 /* two */, /* three */ d: 3
// last
};
// end`;
  assert.equal(format(parse(source), commentSettings(expanded)),
`// file
a = { // open
    b: 1, // about b
    // about c
    c: 2 /* two */,
    /* three */ d: 3
    // last
};
// end`);
});

test('a line comment forces a newline, whatever the style or tree says', () => {
  const root = parse('f(a, // why\nb);');
  assert.equal(format(root, commentSettings(packed)), 'f(a, // why\n    b);');
  callIn(root).wrapInside = 'forbid';
  assert.equal(format(root, commentSettings(packed)), 'f(a, // why\n    b);');
});

test('a file with only a comment', () => {
  assert.equal(format(parse('/* a */'), commentSettings(packed)), '/* a */');
  assert.equal(format(parse('// a\n'), commentSettings(packed)), '// a');
});

test('a trailing line comment does not count toward the width', () => {
  const source = 'f(a, b); // a long remark about this call';
  assert.equal(format(parse(source), commentSettings(packed, 20)), source);
});

test('multi-line comments', () => {
  assert.equal(format(parse('a = {\n/*\n* one\n*/\nb: 1, /* x\n  y */ c: 2 };'), commentSettings(expanded)),
`a = {
    /*
     * one
     */
    b: 1,
    /* x
  y */ c: 2
};`);
});

test('preserveNewlines keeps newlines, and blank lines up to a limit', () => {
  const s = commentSettings(packed);
  const source = 'f(a,\nb, c);\n\n\n\ng();';
  assert.equal(format(parse(source), s), 'f(a, b, c);\n\ng();');
  s.styles.call = { ...packed, preserveNewlines: { afterSeparator: 'always' } };
  assert.equal(format(parse(source), s), 'f(a,\n    b, c);\n\ng();');
  s.maxBlankLines = 0;
  assert.equal(format(parse(source), s), 'f(a,\n    b, c);\ng();');
});

test('group with preserveNewlines: inline unless the source was not', () => {
  const s = commentSettings(style(4, 'ifTooLong group', 'never', 'ifTooLong group', 'ifTooLong group'));
  s.styles.object = change(s.styles.object, { space: { afterOpen: 'always', beforeClose: 'always' }, preserveNewlines: { afterOpen: 'always' } });
  assert.equal(format(parse('a = {b: 1, c: 2};'), s), 'a = { b: 1, c: 2 };');
  assert.equal(format(parse('a = {\nb: 1, c: 2};'), s), 'a = {\n    b: 1,\n    c: 2\n};');
});

test('preserveNewlines moves a newline to the side of the separator that may wrap', () => {
  const s = operatorSettings('never', 'ifTooLong', 80);
  s.styles.binary.preserveNewlines = { afterSeparator: 'always' };
  assert.equal(format(parse('x = a\n+ b + c;'), s), 'x = a +\n    b + c;');
});

test('separator kinds, and merged indent', () => {
  const plus: Token = { text: '+', role: 'separator', kind: 'plus' };
  const dot: Token = { text: '.', role: 'separator', kind: 'dot' };
  const root: Block = {
    kind: 'call',
    children: [
      { text: '(', role: 'open' },
      { kind: 'expression', children: [{ text: 'a' }, dot, { text: 'b' }, plus, { text: 'c' }] },
      { text: ')', role: 'close' },
    ],
  };
  const outer: Block = { kind: 'statement', children: [{ text: 'f' }, root] };
  const s = settings(style(4, 'never', 'never', 'never', 'never'));
  s.styles.expression = {
    indentMode: 'merged',
    separators: {
      plus: { wrap: { after: 'always' }, space: { before: 'always', after: 'always' } },
      dot: { wrap: { before: 'always' } },
    },
  };
  assert.equal(format(outer, s), 'f(a\n    .b +\n    c)');
  s.styles.call = change(s.styles.call, { wrap: { afterOpen: 'always' } });
  assert.equal(format(outer, s), 'f(\n    a\n    .b +\n    c)');
});

test('boundaries that no setting names', () => {
  const source = 'add(one, two);';
  const withCall = (call: BlockStyle): Settings => ({ ...settings({}), styles: { call } });
  // A boundary that is left out never wraps, and has the spacing of its tokens. That is
  // the same whether or not the kind of block has a style.
  assert.equal(format(parse(source), { ...settings({}), styles: {} }), 'add(one, two);');
  assert.equal(format(parse(source), { ...withCall({}), width: 5 }), 'add(one, two);');
  assert.equal(format(parse(source), withCall({ space: { afterOpen: 'always' } })), 'add( one, two);');
  assert.equal(format(parse(source), withCall({ space: { afterSeparator: 'never' } })), 'add(one,two);');
  assert.equal(format(parse('add(\none);'), withCall({ indent: 2, preserveNewlines: { afterOpen: 'always' } })), 'add(\n  one);');
});

test('a kind of separator has its own rules for both sides', () => {
  const root: Block = {
    kind: 'list',
    children: [{ text: 'a' }, { text: ',', role: 'separator', kind: 'comma' }, { text: 'b' }, { text: ';', role: 'separator' }, { text: 'c' }],
  };
  const list: BlockStyle = { wrap: { beforeSeparator: 'always' }, space: { afterSeparator: 'always' }, separators: { comma: { wrap: { after: 'always' } } } };
  assert.equal(format(root, { ...settings({}), styles: { list } }), 'a,\nb\n; c');
});

test('a separator can follow wraps further inside', () => {
  const inner: Block = { kind: 'inner', children: [{ text: 'b' }, { text: 'c' }] };
  const root: Block = { kind: 'list', children: [{ text: 'a' }, { text: ',', role: 'separator', kind: 'comma' }, inner] };
  const list: BlockStyle = { separators: { comma: { wrapFollows: { after: 'branch' } } } };
  assert.equal(format(root, { ...settings({}), styles: { list, inner: { indent: 0, wrap: { between: 'always' } } } }), 'a,\nb\nc');
});
