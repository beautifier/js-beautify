import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LaidOutBlock, layout } from '../../src/layout/index.ts';
import type { Block, BlockStyle, GapStyle, Rule, Settings, Token } from '../../src/layout/index.ts';
import { parse } from './parse.ts';

const gap = (rule: Rule, flat: '' | ' ' = ''): GapStyle => ({ break: rule, flat });

function style(indent: number, afterOpen: Rule, beforeSeparator: Rule, afterSeparator: Rule, beforeClose: Rule): BlockStyle {
  return {
    indent,
    afterOpen: gap(afterOpen),
    beforeSeparator: gap(beforeSeparator),
    afterSeparator: gap(afterSeparator, ' '),
    beforeClose: gap(beforeClose),
  };
}

function settings(all: BlockStyle, width = 80, breakOrder: Settings['breakOrder'] = 'outermost'): Settings {
  return { width, indent: 4, maxBlankLines: 1, breakOrder, styles: { call: all, object: all, array: all } };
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
  const s = { ...style(4, 'always', 'never', 'always', 'never'), beforeClose: gap('never', ' ') };
  assert.equal(format(parse(object), settings(s)),
`a = {
    b: 1,
    c: "Hello" };`);
});

test('every gap broken', () => {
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
  assert.equal(format(parse(call), settings(style(4, 'group', 'never', 'group', 'group'), 35)),
`total = add(
    one,
    multiply(two, three, four),
    five
);`);
});

test('outermost first, packed', () => {
  assert.equal(format(parse(call), settings(style(4, 'never', 'never', 'fill', 'never'), 35)),
`total = add(one,
    multiply(two, three, four),
    five);`);
});

test('last break that fits, as js-beautify does', () => {
  assert.equal(format(parse(call), settings(style(4, 'fill', 'never', 'fill', 'never'), 35, 'lastFit')),
`total = add(one, multiply(two,
    three, four), five);`);
});

test('a block that never breaks adds no indent', () => {
  const s = settings(style(4, 'always', 'never', 'always', 'always'));
  s.styles.call = style(4, 'never', 'never', 'never', 'never');
  assert.equal(format(parse('foo(bar({ b: 1, c: 2 }));'), s),
`foo(bar({
    b: 1,
    c: 2
}));`);
});

test('indent follows nesting, not the line a block opens on', () => {
  const s = settings(style(4, 'fill', 'never', 'fill', 'never'), 20, 'lastFit');
  assert.equal(format(parse('result = compute(first(aaa, bbb), second(ccc, ddd), third(eee));'), s),
`result = compute(
    first(aaa, bbb),
    second(ccc,
        ddd), third(
        eee));`);
});

test('a break that does not indent', () => {
  const root: Block = {
    kind: 'statement',
    children: [
      { text: 'f' },
      { kind: 'body', children: [{ text: '{', role: 'open' }, { text: 'a' }, { text: '}', role: 'close' }] },
    ],
  };
  const s = settings(style(4, 'never', 'never', 'never', 'never'));
  s.styles.body = { ...style(4, 'always', 'never', 'never', 'always'), before: { break: 'always', indent: false } };
  assert.equal(format(root, s), 'f\n{\n    a\n}');
});

test('a required space beats style', () => {
  const root = parse('x = 1.a;');
  const chain = (root.children[0] as Block).children[2] as Block;
  (chain.children[1] as Token).spaceBefore = 'require';
  assert.equal(format(root, operatorSettings('never', 'never', 80)), 'x = 1 .a;');
});

test('outermost does not break unrelated code to shorten a line', () => {
  const s = operatorSettings('group', 'never', 30);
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
  const s = settings(style(4, 'group', 'never', 'group', 'group'), 30);
  const after: GapStyle = { break: 'fill', flat: ' ' };
  s.styles.assign = { beforeSeparator: gap('never', ' '), afterSeparator: after };
  const long = 'total = add(first, second, third, fourth);';
  assert.equal(format(assign(long), s), 'total =\n    add(\n        first,\n        second,\n        third,\n        fourth\n    );');

  after.onlyIfNextFits = true;
  assert.equal(format(assign(long), s), 'total = add(\n    first,\n    second,\n    third,\n    fourth\n);');
  // Fits on its own line, so breaking after `=` is enough.
  assert.equal(format(assign('total = add(first, second);'), { ...s, width: 26 }), 'total =\n    add(first, second);');
  // Nothing else to break.
  assert.equal(format(assign('total = aVeryLongNameThatNeverFitsAnywhere;'), s), 'total =\n    aVeryLongNameThatNeverFitsAnywhere;');
});

test('preserve ifBroken, alsoIfBroken and empty', () => {
  const s = settings(style(4, 'fill', 'never', 'fill', 'never'), 20);
  s.styles.call.beforeClose = { break: 'never', flat: '', preserve: 'ifBroken' };
  assert.equal(format(parse('add(one\n);'), s), 'add(one);');
  assert.equal(format(parse('add(one, two, three, four\n);'), s), 'add(one, two, three,\n    four\n);');

  s.styles.call.afterSeparator = { break: 'fill', flat: ' ', alsoIfBroken: true };
  assert.equal(format(parse('add(one, two);'), s), 'add(one, two);');
  assert.equal(format(parse('add(one, two, three, four);'), s), 'add(one,\n    two,\n    three,\n    four);');

  s.styles.call.empty = { break: 'never', flat: ' ' };
  assert.equal(format(parse('add();'), s), 'add( );');
});

test('indentText and baseIndent', () => {
  const s = { ...settings(style(4, 'fill', 'never', 'fill', 'never'), 20), indentText: '\t', baseIndent: '  ' };
  assert.equal(format(parse('add(one, two, three, four);'), s), '  add(one, two,\n  \tthree, four);');
  s.styles.root = { between: { break: 'always', preserve: true } };
  s.maxBlankLines = 1;
  assert.equal(format(parse('a;\n\nb; /* c\nd */ e;'), s), '  a;\n\n  b;\n  /* c\nd */ e;');
});

test('indent ifIndented', () => {
  const s = settings(style(4, 'never', 'never', 'fill', 'always'), 20);
  s.styles.call.beforeSeparator = { break: 'always', flat: '', indent: 'ifIndented' };
  s.styles.call.beforeClose = { break: 'never', flat: '' };
  assert.equal(format(parse('add(one, two);'), s), 'add(one\n, two);');
  s.styles.call.afterOpen = { break: 'always', flat: '' };
  assert.equal(format(parse('add(one, two);'), s), 'add(\n    one\n    , two);');
});

test('ifMultiline, breaksParent and beforeOverrides', () => {
  const s = settings(style(4, 'never', 'never', 'fill', 'never'), 20);
  s.styles.object = style(4, 'ifMultiline', 'never', 'ifMultiline', 'ifMultiline');
  assert.equal(format(parse('x = {a: add(one, two)};'), { ...s, width: 40 }), 'x = {a: add(one, two)};');
  // The object breaks only because the call did, so the call stays broken even
  // though it would now fit.
  assert.equal(format(parse('x = {a: add(one, two)};'), s), 'x = {\n    a: add(one,\n        two)\n};');

  const t = settings(style(4, 'never', 'never', 'never', 'ifBroken'));
  t.styles.array = { ...style(2, 'never', 'never', 'always', 'never'), breaksParent: true };
  assert.equal(format(parse('add([1, 2]);'), t), 'add([1,\n      2]\n);');
  t.styles.array = { ...style(2, 'never', 'never', 'never', 'never'), beforeOverrides: true, before: { break: 'always', flat: '' } };
  assert.equal(format(parse('add([1, 2]);'), t), 'add(\n    [1, 2]\n);');
});

test('beforeOverrides leaves a gap that always breaks as it is', () => {
  const s = settings(style(4, 'never', 'never', 'always', 'never'));
  s.styles.array = { ...style(2, 'never', 'never', 'never', 'never'), beforeOverrides: true, before: { break: 'always', flat: '', indent: false } };
  assert.equal(format(parse('add(1, [2]);'), s), 'add(1,\n    [2]);');
});

test('indentBlankLines and sourceIndent', () => {
  const s = settings(style(4, 'never', 'never', 'never', 'never'));
  const kept: BlockStyle['between'] = { break: 'always', flat: ' ', preserve: true };
  s.styles.root = { between: kept };
  s.styles.object = { afterOpen: { ...kept, flat: '' }, beforeSeparator: { break: 'never', flat: '' }, afterSeparator: kept, beforeClose: { ...kept, flat: '' } };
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
  s.styles.root = { between: gap('always') };
  s.styles.rule = { before: { break: 'always', blankLines: 1 }, after: { break: 'always', blankLines: 1 } };
  assert.equal(format(root, s), 'a\n\nb\n\nc\n\n// e\nd\nf');
});

test('comma first', () => {
  const s = { ...style(2, 'always', 'always', 'never', 'always') };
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
  callIn(whole).breakInside = 'forbid';
  assert.equal(format(whole, always), 'f(a, g(b))');

  const comment = parse('f(a, b)');
  (callIn(comment).children[2] as Token).breakAfter = 'require';
  assert.equal(format(comment, never), 'f(a,\n  b)');

  const block = parse('f(a, g(b))');
  (callIn(block).children[3] as Block).breakBefore = 'forbid';
  callIn(block).children[3] = { ...callIn(block).children[3], breakInside: 'forbid' } as Block;
  assert.equal(format(block, settings(style(2, 'never', 'never', 'always', 'never'))), 'f(a, g(b))');
});

test('isMultiline marks what would have been a line', () => {
  const root = layout(parse(call), settings(style(4, 'group', 'never', 'group', 'group'), 35));
  const add = ((root.children[0] as LaidOutBlock).children[2] as LaidOutBlock).children[1] as LaidOutBlock;
  const multiply = add.children[3] as LaidOutBlock;
  assert.equal(root.isMultiline, true);
  assert.equal(root.isBroken, false); // contains newlines, but not its own
  assert.equal(add.isBroken, true);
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

function operatorSettings(before: Rule, after: Rule, width: number): Settings {
  const s = settings(style(4, 'fill', 'never', 'fill', 'never'), width);
  s.styles.binary = { beforeSeparator: gap(before, ' '), afterSeparator: gap(after, ' ') };
  s.styles.chain = { beforeSeparator: gap(before), afterSeparator: gap('never') };
  return s;
}

test('operators, on either side of the newline', () => {
  const source = 'x = alpha * beta + gamma * delta;';
  assert.equal(format(parse(source), operatorSettings('never', 'fill', 25)),
`x = alpha * beta +
    gamma * delta;`);
  assert.equal(format(parse(source), operatorSettings('fill', 'never', 25)),
`x = alpha * beta
    + gamma * delta;`);
});

test('method chain', () => {
  assert.equal(format(parse('x = items.filter(a).map(b).join(c);'), operatorSettings('group', 'never', 25)),
`x = items
    .filter(a)
    .map(b)
    .join(c);`);
});

test('minSeparators keeps short chains whole', () => {
  const s = operatorSettings('fill', 'never', 30);
  s.styles.chain.minSeparators = 2;
  assert.equal(format(parse('console.log(alpha, beta, gamma, delta);'), s),
`console.log(alpha, beta,
    gamma, delta);`);
  assert.equal(format(parse('x = items.filter(a).map(b).join(c);'), s),
`x = items.filter(a).map(b)
    .join(c);`);
});

function commentSettings(all: BlockStyle, width = 80): Settings {
  const s = settings(all, width);
  s.styles.root = { between: { break: 'always', flat: ' ', preserve: true } };
  return s;
}

const packed = style(4, 'never', 'never', 'fill', 'never');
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
  callIn(root).breakInside = 'forbid';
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

test('preserve keeps newlines, and blank lines up to a limit', () => {
  const s = commentSettings(packed);
  const source = 'f(a,\nb, c);\n\n\n\ng();';
  assert.equal(format(parse(source), s), 'f(a, b, c);\n\ng();');
  s.styles.call = { ...packed, afterSeparator: { break: 'fill', flat: ' ', preserve: true } };
  assert.equal(format(parse(source), s), 'f(a,\n    b, c);\n\ng();');
  s.maxBlankLines = 0;
  assert.equal(format(parse(source), s), 'f(a,\n    b, c);\ng();');
});

test('group with preserve: inline unless the source was not', () => {
  const s = commentSettings(style(4, 'group', 'never', 'group', 'group'));
  s.styles.object.afterOpen = { break: 'group', flat: ' ', preserve: true };
  s.styles.object.beforeClose = { break: 'group', flat: ' ' };
  assert.equal(format(parse('a = {b: 1, c: 2};'), s), 'a = { b: 1, c: 2 };');
  assert.equal(format(parse('a = {\nb: 1, c: 2};'), s), 'a = {\n    b: 1,\n    c: 2\n};');
});

test('preserve moves a newline to the side of the separator that may break', () => {
  const s = operatorSettings('never', 'fill', 80);
  s.styles.binary.afterSeparator!.preserve = true;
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
      plus: { before: gap('never', ' '), after: gap('always', ' ') },
      dot: { before: gap('always'), after: gap('never') },
    },
  };
  assert.equal(format(outer, s), 'f(a\n    .b +\n    c)');
  s.styles.call.afterOpen = gap('always');
  assert.equal(format(outer, s), 'f(\n    a\n    .b +\n    c)');
});
