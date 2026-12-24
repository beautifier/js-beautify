import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layout } from '../../src/layout/index.ts';
import type { BlockStyle, GapStyle, Node, Rule, Settings } from '../../src/layout/index.ts';
import { parse } from './parse.ts';

const runs = Number(process.env.RUNS ?? 3000);

// Small seeded generator, so a failure can be repeated from its seed.
function generator(seed: number) {
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(options: T[]): T => options[Math.floor(random() * options.length)];
  return { random, pick };
}
type Random = ReturnType<typeof generator>;

function randomSource({ random, pick }: Random): string {
  const space = () => random() < 0.75 ? pick(['', ' ']) :
    pick(['\n', '\n\n\n', ' // c\n', '\n// own\n', ' /* c */ ', '\n/* own */\n', '/* a\n b */', '\n/*\n * d\n */\n']);
  const list = (open: string, close: string, item: () => string) =>
    open + space() + Array.from({ length: Math.floor(random() * 4) }, item).join(space() + ',' + space()) + space() + close;
  function expression(depth: number): string {
    const name = pick(['a', 'beta', 'gammaDelta', '"text"']);
    if (depth === 0) return name;
    const inner = () => expression(depth - 1);
    return pick([
      () => name,
      () => name + list('(', ')', inner),
      () => list('[', ']', inner),
      () => list('{', '}', () => 'key:' + space() + inner()),
      () => inner() + space() + pick(['+', '*', '&&']) + space() + inner(),
      () => name + space() + '.' + name + list('(', ')', inner) + space() + '.' + name,
    ])();
  }
  return space() + Array.from({ length: 2 }, () => `x =${space()}${expression(3)}${space()};`).join(space()) + space();
}

function randomSettings({ random, pick }: Random): Settings {
  const gap = (flat: '' | ' '): GapStyle => ({
    wrap: pick<Rule>(['never', 'always', 'fill', 'group', 'ifWrapped', 'ifMultiline']), flat, preserve: pick([true, false, false, 'ifWrapped']), alsoIfWrapped: random() < 0.1, indent: pick([true, true, true, true, true, true, true, true, false, 'ifIndented']), onlyIfNextFits: random() < 0.2,
    blankLines: random() < 0.1 ? 1 : undefined,
  });
  const style = (flat: '' | ' '): BlockStyle => ({
    indentMode: pick(['nested', 'shared', 'merged']),
    beforeOverrides: random() < 0.05, wrappedBubbles: random() < 0.1, alwaysIndent: random() < 0.1, minSeparators: pick([0, 2]), before: random() < 0.1 ? gap(' ') : undefined, after: random() < 0.1 ? gap(' ') : undefined,
    afterOpen: gap(''), beforeSeparator: gap(flat), afterSeparator: gap(' '), beforeClose: gap(''),
  });
  return {
    width: pick([10, 25, 40, 80]), indent: pick([2, 4]), maxBlankLines: pick([0, 1]),
    wrapOrder: pick(['outermost', 'lastFit']),
    styles: {
      root: { between: gap(' '), beforeClose: gap('') },
      call: style(''), object: style(''), array: style(''), binary: style(' '), chain: style(''),
    },
  };
}

// Tokens and comments, ignoring the whitespace inside comments.
function content(source: string): string[] {
  const texts = (node: Node): string[] => 'children' in node ? node.children.flatMap(texts) :
    [...(node.commentsBefore ?? []), node].map(piece => piece.text.replace(/\s+/g, ' '));
  return texts(parse(source));
}

test('no token or comment is lost, moved, or merged', () => {
  for (let seed = 0; seed < runs; seed++) {
    const random = generator(seed);
    const source = randomSource(random);
    const output = layout(parse(source), randomSettings(random)).toString();
    assert.deepEqual(content(output), content(source), `seed ${seed}`);
  }
});

test('formatting twice gives the same result as once', () => {
  for (let seed = 0; seed < runs; seed++) {
    const random = generator(seed);
    const source = randomSource(random);
    const settings = randomSettings(random);
    settings.indentBlankLines = seed % 3 === 0;
    // Not with a width as well: the first run picks wraps using its own indents,
    // and the second is held to the result, so it can need others.
    const keepIndent = seed % 4 === 0;
    if (keepIndent) settings.width = Infinity;
    const once = layout(parse(source, keepIndent), settings).toString();
    assert.equal(layout(parse(once, keepIndent), settings).toString(), once, `seed ${seed}`);
  }
});
