// Finds out where templating tags stand in CSS, before css-adapter.ts reads it. Sections
// around whole rules or declarations become blocks. Others are part of a selector or a
// value, or cross braces.
import type { Token } from '../../src/layout/index.ts';
import { createRequire } from 'node:module';

const { end_of_split, find_tags, is_part, merge_parts } = createRequire(import.meta.url)('../../src/layout/section_tokens.js');

interface Tag { kind: 'open' | 'middle' | 'close'; name: string; closer?: Tag; opener?: Tag }

export interface TaggedToken extends Token {
  tag?: Tag; // if it can be part of a section
  isTag?: boolean; // also a comment, but not a value such as `{{ a }}`
  isValue?: boolean;
  place?: 'section' | 'alone'; // for a tag that is not part of a selector or a value
  isKept?: boolean; // several tokens of the source in one, which ends with a block
  inside?: Bracket;
  start: number; // where its whitespace starts in the source
  textStart: number;
  end: number;
}

interface Bracket { text: '{' | '('; parent?: Bracket }

const isCode = (token: TaggedToken) => !token.isTag;

// Follows what the parser does with brackets that do not match.
function findBrackets(tokens: TaggedToken[]) {
  const root: Bracket = { text: '{' };
  let inside = root;
  for (const token of tokens) {
    if (token.text === ')' && inside.text === '(') inside = inside.parent!;
    if (token.text === '}') {
      while (inside.text === '(') inside = inside.parent!;
      inside = inside.parent ?? root;
    }
    token.inside = inside;
    if (token.text === '{' || token.text === '(') inside = { text: token.text, parent: inside };
  }
}

const depthChange = ({ text }: Token) => text === '{' || text === '(' ? 1 : text === '}' || text === ')' ? -1 : 0;

// If each branch of a section opens a block, the source stays as it is up to where that ends.
function keepSplits(tokens: TaggedToken[], source: string): TaggedToken[] {
  return merge_parts(tokens, (all: TaggedToken[], i: number) => end_of_split(all, i, depthChange), (parts: TaggedToken[]) => {
    const [first] = parts;
    const last = parts[parts.length - 1];
    const text = source.slice(first.textStart, last.end);
    return { ...first, text, tag: undefined, isTag: false, isKept: last.text === '}', end: last.end };
  });
}

interface Section { tags: number[]; crosses: boolean; is_shared: boolean }
interface Found { position: number; section?: Section }

class Places {
  tokens: TaggedToken[];
  private count = 0; // of the tags that have a place
  constructor(tokens: TaggedToken[]) {
    this.tokens = tokens;
  }

  private codeBefore(i: number): TaggedToken | undefined {
    do i--; while (i >= 0 && !isCode(this.tokens[i]));
    return this.tokens[i];
  }

  private codeAfter(i: number): number {
    do i++; while (!isCode(this.tokens[i]));
    return i;
  }

  // Whether the code before a tag is a whole rule or declaration.
  private isAfterWhole(i: number): boolean {
    const { inside } = this.tokens[i];
    if (inside!.text === '(') return false;
    const before = this.codeBefore(i);
    return !before || before.isKept || isAlone(before) || [';', '{', '}'].includes(before.text);
  }

  private isBeforeCloser(i: number): boolean {
    return ['}', ''].includes(this.tokens[this.codeAfter(i)].text);
  }

  // Whether each branch ends with a whole rule or declaration. A section that shares its last
  // tag ends with a branch of the section around it, which does.
  private holdsWhole({ tags, is_shared }: Section): boolean {
    if (!this.isAfterWhole(tags[0])) return false;
    const last = tags[tags.length - 1];
    if (is_shared || this.isBeforeCloser(last)) return true;
    const isEmpty = tags.slice(1).every((end, n) => this.tokens.slice(tags[n] + 1, end).every(token => !isCode(token)));
    return isEmpty ? this.endsLine(last) : tags.slice(1).every(i => this.isAfterWhole(i));
  }

  // Whether what is next gets a line of its own, and does not go on with the tag. A comment
  // does, and so does a tag that has a place.
  private endsLine(i: number): boolean {
    const after = this.codeAfter(i);
    return !['{', ':', ',', ';', '>', '+', '~'].includes(this.tokens[after].text) &&
      this.tokens.slice(i + 1, after + 1).some(startsLine);
  }

  private standsAlone(i: number): boolean {
    return this.isAfterWhole(i) && (this.isBeforeCloser(i) || this.endsLine(i));
  }

  // A tag that has a place can mean that what is beside it is whole, so this tries again
  // until it finds nothing new.
  find() {
    const tags = find_tags(this.tokens, (token: TaggedToken) => token.isTag);
    let count: number;
    do {
      count = this.count;
      this.tokens.forEach((token, i) => {
        if (token.isValue && this.standsAlone(i)) this.setPlace(i, 'alone');
      });
      tags.forEach((found: Found) => this.placeTag(found));
    } while (this.count > count);
  }

  private placeTag(found: Found) {
    if (is_part(this.tokens, found)) return;
    const { position, section } = found;
    if (!section || section.crosses) {
      (section?.tags ?? [position]).filter(i => this.standsAlone(i)).forEach(i => this.setPlace(i, 'alone'));
    } else if (this.holdsWhole(section)) {
      section.tags.forEach(i => this.setPlace(i, 'section'));
    }
  }

  private setPlace(i: number, place: TaggedToken['place']) {
    if (this.tokens[i].place) return;
    this.tokens[i].place = place;
    this.count++;
  }
}

const startsLine = ({ newlinesBefore, commentsBefore, place, isKept }: TaggedToken) =>
  newlinesBefore! > 0 || commentsBefore!.length > 0 || !!place || !!isKept;
const isAlone = (token: TaggedToken) => token.place === 'alone';

// Returns the tokens with a `place` for each tag that has one.
export function placeTags(tokens: TaggedToken[], source: string): TaggedToken[] {
  findBrackets(tokens);
  const result = keepSplits(tokens, source);
  findBrackets(result);
  new Places(result).find();
  return result;
}
