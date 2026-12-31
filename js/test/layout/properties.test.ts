import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layout } from '../../src/layout/index.ts';
import type { BlockStyle, Follows, Node, Rule, Settings, Space } from '../../src/layout/index.ts';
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
  const boundary = (space: Space) => ({
    wrap: pick<Rule>(['never', 'never', 'always', 'ifTooLong', 'ifTooLong', 'ifNothingElse']), wrapFollows: pick<Follows>(['nothing', 'nothing', 'group', 'block', 'branch']), space, preserveNewlines: pick(['always', 'never', 'never', 'ifWrapped']), countsAsWrap: random() < 0.9,
    indentWrapped: pick(['always', 'always', 'always', 'always', 'always', 'always', 'always', 'always', 'never', 'ifIndented']), onlyIfNextFits: random() < 0.2,
    blankLines: random() < 0.1 ? 1 : undefined,
  });
  // From properties for each boundary to boundaries for each property.
  const byProperty = (boundaries: Record<string, ReturnType<typeof boundary> | undefined>): BlockStyle => {
    const result: Record<string, Record<string, unknown>> = {};
    for (const [name, properties] of Object.entries(boundaries)) {
      for (const [property, value] of Object.entries(properties ?? {})) (result[property] ??= {})[name] = value;
    }
    return result;
  };
  const style = (beforeSeparator: Space): BlockStyle => ({
    indentMode: pick(['nested', 'shared', 'merged', 'aligned']),
    beforeOverrides: random() < 0.05, wrappedBubbles: random() < 0.1, alwaysIndent: random() < 0.1, minItems: pick([0, 3]),
    columns: random() < 0.5 ? { value: { maxPadding: pick([undefined, 2]) } } : undefined, alignTo: random() < 0.2 ? { [pick(['beforeSeparator', 'afterSeparator', 'afterOpen', 'beforeClose'])]: 'value' } : undefined,
    ...byProperty({
      before: random() < 0.1 ? boundary('always') : undefined, after: random() < 0.1 ? boundary('always') : undefined,
      afterOpen: boundary('never'), beforeSeparator: boundary(beforeSeparator), afterSeparator: boundary('always'), beforeClose: boundary('never'), between: boundary('fromToken'),
    }),
  });
  return {
    width: pick([10, 25, 40, 80]), indent: pick([2, 4]), maxBlankLines: pick([0, 1]),
    wrapOrder: pick(['outermost', 'lastFit']),
    styles: {
      root: byProperty({ between: boundary('always'), beforeClose: boundary('never') }),
      call: style('never'), object: style('never'), array: style('never'), binary: style('always'), chain: style('never'),
      item: { separators: { colon: { alignTo: { [pick(['before', 'after'])]: pick(['value', 'none']) } } } },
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

test('columns change nothing but spaces within lines, and make no line too long', () => {
  for (let seed = 0; seed < runs; seed++) {
    const random = generator(seed);
    const source = randomSource(random);
    const settings = randomSettings(random);
    const styles = Object.fromEntries(Object.entries(settings.styles).map(([kind, style]) => [kind, { ...style, columns: undefined }]));
    const [aligned, plain] = [settings, { ...settings, styles }].map(s => layout(parse(source), s).toString().split('\n'));
    assert.equal(aligned.length, plain.length, `seed ${seed}`);
    aligned.forEach((line, i) => {
      assert.equal(line.search(/\S/), plain[i].search(/\S/), `seed ${seed}`);
      assert.equal(line.replace(/ /g, ''), plain[i].replace(/ /g, ''), `seed ${seed}`);
      if (line !== plain[i]) assert.ok(line.replace(/ ?\/\/.*/, '').length <= settings.width, `seed ${seed}`);
    });
  }
});
