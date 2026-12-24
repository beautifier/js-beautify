// Input: a tree of blocks and tokens, supplied by the language adapter. The
// break properties say what is allowed, and always beat style.
export type Allowed = 'allow' | 'forbid' | 'require';

interface Breakable {
  breakBefore?: Allowed;
  breakAfter?: Allowed;
}

// A token or comment with `sourceIndent` keeps exactly that indentation, instead
// of the usual one, if it starts a line. Only set it where the source has a
// newline just before. For code that is lined up by hand.
export interface Token extends Breakable {
  text: string;
  role?: 'open' | 'separator' | 'close'; // what this token does in its block
  kind?: string; // for separators: selects an entry in BlockStyle.separators
  // Used where no block style supplies the spacing. 'require' beats any style.
  spaceBefore?: boolean | 'require';
  newlinesBefore?: number; // in the source, since the last token or comment
  commentsBefore?: Comment[]; // everything since the previous token
  sourceIndent?: string;
}

export interface Comment {
  text: string;
  newlinesBefore?: number; // 0 means it trails whatever came before it
  toEndOfLine?: boolean; // like `//`: a newline must follow
  alignLines?: boolean; // indent further lines of the text with the first
  spaceBefore?: boolean; // even straight after an opener, if on the same line
  sourceIndent?: string; // see Token
}

export interface Block extends Breakable {
  kind: string; // selects a BlockStyle
  children: Node[];
  breakInside?: 'allow' | 'forbid'; // 'forbid' also covers nested blocks
}

export type Node = Token | Block;

// Settings: what the user wants. Only applies where the tree allows it.
export type Rule = 'never' | 'always' | 'fill' | 'group' | 'ifBroken' | 'ifMultiline';

export interface GapStyle {
  break: Rule;
  flat?: '' | ' '; // text if the gap does not break; defaults to the token's spacing
  // Also break, and keep blank lines, where the source did. Next to a separator,
  // this includes a newline on its other side, if that side never breaks.
  // 'ifBroken' does so only if another gap in the block breaks.
  preserve?: boolean | 'ifBroken';
  alsoIfBroken?: boolean; // besides the rule, break if another gap in the block does
  blankLines?: number; // at least this many, if the gap breaks
  // When a line is too long, skip this gap if what follows would not fit on a
  // line of its own either, unless there is nothing else to break. For `=`.
  onlyIfNextFits?: boolean;
  // False: a line that starts here lines up with the start of the block, and
  // breaking here does not indent the block's other lines.
  // 'ifIndented': as false, but it follows an indent that another break adds,
  // and it does indent if there are comments in the gap. Otherwise it does not
  // count as a break for the block's other gaps: it is for a brace that has its
  // own line in any case, which does not mean that the block had to wrap.
  indent?: boolean | 'ifIndented';
}

export interface BlockStyle {
  indent?: number; // defaults to Settings.indent
  // 'nested': add to the parent's indent, even if both open on one line.
  // 'shared': blocks that open on the same line share one indent.
  // 'merged': add an indent only if the parent block has not broken.
  indentMode?: 'nested' | 'shared' | 'merged';
  alwaysIndent?: boolean; // even if none of the block's own gaps break
  // The gap before this block, where the parent has no rule of its own for it.
  before?: GapStyle;
  after?: GapStyle; // likewise for the gap after it; `before` wins over `after`
  // Use `before` even if the parent has a rule, unless that is 'always', or if
  // this block only comes first in the one after the gap.
  beforeOverrides?: boolean;
  breaksParent?: boolean; // a break in this block counts as one in its parent
  afterOpen?: GapStyle;
  empty?: GapStyle; // between the opener and closer, with nothing else inside
  beforeSeparator?: GapStyle;
  afterSeparator?: GapStyle;
  // Overrides beforeSeparator and afterSeparator for some kinds of separator.
  separators?: Record<string, { before?: GapStyle; after?: GapStyle }>;
  beforeClose?: GapStyle;
  between?: GapStyle; // neighbours with no separator, such as statements
  minSeparators?: number; // with fewer, separator gaps act as 'never'
}

export interface Settings {
  width: number;
  indent: number;
  indentText?: string; // what to write for each `indent`, if not spaces: a tab
  baseIndent?: string; // written before every line that is not blank
  maxBlankLines: number; // kept in a row, where a gap has 'preserve'
  indentBlankLines?: boolean; // like the lines directly inside the same block
  breakOrder: 'outermost' | 'lastFit';
  styles: Record<string, BlockStyle>;
}

// The boundary before a child, owned by the block that holds the child. Where
// nothing can ever cause a break there is no Gap: the text on each side is
// joined into one piece.
interface Gap {
  owner: LaidOutBlock;
  index: number; // in LaidOutBlock.leaves
  next: Token;
  text: string; // of the next token, and any joined to it
  role: Token['role']; // role of the child after the gap
  afterOpen: boolean;
  style: GapStyle; // from the settings, and shared with other gaps
  flat: string;
  forbidden: boolean;
  fixed: boolean; // breaks before any fitting is done
  followsBreaks: boolean; // breaks along with any other gap in the block
  broken: boolean; // change this only through breakGap
}

// What any style in the settings asks for, so that the usual cases can skip work.
interface Features {
  sharedIndent: boolean;
  outerEffects: boolean; // a break can affect blocks further out
  overrides: boolean; // beforeOverrides
}

function featuresOf(settings: Settings): Features {
  const styles = Object.values(settings.styles);
  const hasRule = (style: BlockStyle, rule: Rule) => Object.values(style).some(value => (value as GapStyle)?.break === rule);
  return {
    sharedIndent: styles.some(style => style.indentMode === 'shared'),
    outerEffects: styles.some(style => style.breaksParent || hasRule(style, 'ifMultiline')),
    overrides: styles.some(style => style.beforeOverrides),
  };
}

export class LaidOutBlock {
  readonly kind: string;
  readonly settings: Settings;
  readonly children: (Token | LaidOutBlock)[] = [];
  readonly gaps: Gap[] = []; // may be fewer than the children: see Gap
  readonly parent: LaidOutBlock | null;
  readonly position: number; // in the parent's gaps, of the first one after this block
  readonly depth: number;
  readonly forbid: boolean;
  readonly isBelowMinimum: boolean; // has fewer separators than minSeparators
  readonly style: BlockStyle;
  readonly indent: number;
  readonly leaves: Gap[]; // every gap in the tree, in order; shared by all blocks
  readonly firstLeaf: number; // the one whose text includes this block's first token
  // True if one of this block's own gaps broke, other than those that do not
  // count: see GapStyle.indent. Or if a block inside did, with breaksParent.
  isBroken = false;
  // True if any gap in this block broke. Covers the blocks inside it only with
  // features.outerEffects.
  hasBreak = false;
  // True if one of them was a gap that indents. Only then does the block add
  // its indent, unless the style has alwaysIndent.
  isIndented = false;
  // The root counts changes that can affect indents, so that blocks can remember
  // their indent until the next one.
  readonly root: LaidOutBlock;
  readonly features: Features; // shared by all blocks
  private hasMultilineGaps = false; // some gap has the rule 'ifMultiline'
  indentVersion = 0;
  private rememberedIndent = 0;
  private rememberedVersion = -1;

  constructor(block: Block, settings: Settings, parent: LaidOutBlock | null, leaves: Gap[], gapBefore: Gap | null) {
    this.kind = block.kind;
    this.settings = settings;
    this.parent = parent;
    this.style = settings.styles[block.kind] ?? {};
    const forbid = block.breakInside === 'forbid';
    if (parent) {
      this.root = parent.root;
      this.features = parent.features;
      this.position = parent.gaps.length;
      this.depth = parent.depth + 1;
      this.forbid = forbid || parent.forbid;
      this.indent = this.style.indent ?? settings.indent;
    } else {
      this.root = this;
      this.features = featuresOf(settings);
      this.position = 0;
      this.depth = 0;
      this.forbid = forbid;
      this.indent = 0;
      gapBefore = this.startGap(firstToken(block));
    }
    this.isIndented = this.style.alwaysIndent ?? false;
    this.leaves = leaves;
    this.firstLeaf = gapBefore ? leaves.length : leaves.length - 1;
    this.isBelowMinimum = hasTooFewSeparators(block, this.style);
    this.addChildren(block.children, gapBefore);
  }

  private addChildren(children: Node[], gapBefore: Gap | null) {
    const { leaves } = this;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const gap = i > 0 ? this.addGap(children, i) : gapBefore;
      if (isBlock(child)) {
        this.children.push(new LaidOutBlock(child, this.settings, this, leaves, gap));
        continue;
      }
      this.children.push(child);
      if (gap) {
        gap.text = child.text;
        leaves.push(gap);
      } else {
        leaves[leaves.length - 1].text += child.text;
      }
    }
  }

  // True if any newline falls inside this block. A block where this is false
  // is what a line-based printer would call a line, or part of one.
  get isMultiline(): boolean {
    return this.gaps.some(gap => gap.broken || gap.next.commentsBefore?.some(c => c.text.includes('\n'))) ||
      this.children.some(c => c instanceof LaidOutBlock ? c.isMultiline : c.text.includes('\n'));
  }

  // The indent for lines that start directly inside this block.
  get innerIndent(): number {
    const { indentVersion } = this.root;
    if (this.rememberedVersion !== indentVersion) {
      const merged = this.style.indentMode === 'merged' && this.parent?.isIndented;
      this.rememberedIndent = this.outerIndent + (this.isIndented && !merged ? this.indent : 0);
      this.rememberedVersion = indentVersion;
    }
    return this.rememberedIndent;
  }

  // The indent this block starts from; also used for its closing token.
  get outerIndent(): number {
    let parent = this.parent;
    if (this.style.indentMode === 'shared') {
      while (parent && this.opensOnSameLineAs(parent)) parent = parent.parent;
    }
    return parent?.innerIndent ?? 0;
  }

  toString(): string {
    const printer = new Printer(this.settings);
    write(this.leaves, 0, this.settings, printer);
    return printer.output;
  }

  isInside(other: LaidOutBlock): boolean {
    let block: LaidOutBlock | null = this;
    while (block && block.depth > other.depth) block = block.parent;
    return block === other;
  }

  // Whether the line this block ends on goes on to a gap that may break in a
  // block further out.
  hasOuterBreakAfter(): boolean {
    let block: LaidOutBlock = this;
    while (block.parent) {
      const { gaps } = block.parent;
      for (let i = block.position; i < gaps.length; i++) {
        if (gaps[i].broken) return false;
        if (canBreak(gaps[i])) return true;
      }
      block = block.parent;
    }
    return false;
  }

  private opensOnSameLineAs(ancestor: LaidOutBlock): boolean {
    for (let i = this.firstLeaf; i > ancestor.firstLeaf; i--) {
      if (this.leaves[i].broken) return false;
    }
    return true;
  }

  // If one 'group' gap in a block breaks, for any reason, they all do. Returns
  // whether this broke any more gaps.
  breakFollowers(): boolean {
    let changed = this.hasMultilineGaps && this.breakWhere(gap => gap.style.break === 'ifMultiline');
    if (!this.isBroken) return changed;
    changed = this.breakWhere(gap => gap.followsBreaks) || changed;
    const groupBroke = this.gaps.some(gap => gap.broken && gap.style.break === 'group');
    return (groupBroke && this.breakWhere(gap => gap.style.break === 'group')) || changed;
  }

  // Returns whether there were any such gaps left to break.
  private breakWhere(applies: (gap: Gap) => boolean): boolean {
    let changed = false;
    for (const gap of this.gaps) {
      if (gap.broken || gap.forbidden || !applies(gap)) continue;
      breakGap(gap);
      changed = true;
    }
    return changed;
  }

  // Records that a block directly inside this one has a break. Returns whether
  // that changed anything here.
  noteInnerBreak(inner: LaidOutBlock): boolean {
    const { hasBreak, isBroken } = this;
    this.hasBreak = true;
    if (inner.isBroken && inner.style.breaksParent) this.isBroken = true;
    return !hasBreak || isBroken !== this.isBroken;
  }

  private startGap(next: Token): Gap {
    return {
      owner: this, index: 0, next, text: '', role: undefined, afterOpen: false,
      style: commentsOnly, flat: '', forbidden: true, fixed: false,
      followsBreaks: false, broken: false,
    };
  }

  // Returns null if the child joins the text before it. Runs for every token,
  // so it avoids creating anything but the gap itself.
  private addGap(siblings: Node[], i: number): Gap | null {
    const previous = siblings[i - 1];
    const child = siblings[i];
    const previousRole = role(previous);
    const childRole = role(child);
    const next = firstToken(child);
    const style = this.gapStyle(previous, previousRole, child, childRole) ?? unstyled;
    const allowed = this.allowedBetween(previous, child);
    const flat = flatText(style, next);
    const mustBreak = allowed ? allowed === REQUIRE : this.breaksFromStart(siblings, i, style, next);
    const followsBreaks = followsOthers(style, next);
    const forbidden = allowed === FORBID;
    const mayBreak = !forbidden && (followsBreaks || this.canFitterBreak(style));
    if (!mustBreak && !mayBreak && !next.commentsBefore?.length) {
      this.joinSpacing(flat, childRole, next);
      return null;
    }
    return this.keepGap(mustBreak, {
      owner: this,
      index: this.leaves.length,
      next,
      text: '',
      role: childRole,
      afterOpen: previousRole === 'open',
      style,
      flat,
      forbidden,
      fixed: false,
      followsBreaks,
      broken: false,
    });
  }

  private keepGap(mustBreak: boolean, gap: Gap): Gap {
    gap.fixed = mustBreak || commentsBreak(gap);
    if (gap.fixed) breakGap(gap);
    if (gap.style.break === 'ifMultiline') this.hasMultilineGaps = true;
    this.gaps.push(gap);
    return gap;
  }

  // REQUIRE, FORBID, or 0 if the tree leaves it to the style.
  private allowedBetween(previous: Node, next: Node): number {
    const allowed = breaksAfter(previous) | breaksBefore(next) | (this.forbid ? FORBID : 0);
    if (allowed === (REQUIRE | FORBID)) {
      throw new Error(`Break in "${this.kind}" block is both required and forbidden`);
    }
    return allowed;
  }

  // Whether the style breaks the gap before child i, however long the lines are.
  private breaksFromStart(siblings: Node[], i: number, style: GapStyle, next: Token): boolean {
    return style.break === 'always' ||
      (style.preserve === true && (hasNewline(next) || this.newlineAcrossSeparator(siblings, i)));
  }

  // 'group' counts even without a width: another gap in the block can break it.
  private canFitterBreak(style: GapStyle): boolean {
    return style.break === 'group' || (style.break === 'fill' && this.settings.width !== Infinity);
  }

  private joinSpacing(flat: string, nextRole: Token['role'], next: Token) {
    const isEndOfInput = nextRole === 'close' && !this.parent && next.text === '';
    if (!isEndOfInput) this.leaves[this.leaves.length - 1].text += flat;
  }

  private gapStyle(previous: Node, previousRole: Token['role'], next: Node, nextRole: Token['role']): GapStyle | undefined {
    const style = this.ownGapStyle(previous, previousRole, next, nextRole);
    if (!this.features.overrides || style?.break === 'always') return style;
    for (let node = next; isBlock(node); node = node.children[0]) {
      const inner = this.settings.styles[node.kind];
      if (inner?.beforeOverrides) return inner.before;
    }
    return style;
  }

  private ownGapStyle(previous: Node, previousRole: Token['role'], next: Node, nextRole: Token['role']): GapStyle | undefined {
    if (nextRole === 'close') return previousRole === 'open' ? this.emptyStyle(next) : this.style.beforeClose;
    if (previousRole === 'open') return this.style.afterOpen;
    if (nextRole === 'separator') return this.separatorStyle(next as Token, 'before');
    if (previousRole === 'separator') return this.separatorStyle(previous as Token, 'after');
    return this.betweenStyle(previous, next);
  }

  private emptyStyle(closer: Node): GapStyle {
    if (this.style.empty) return this.style.empty;
    const hasComments = !!firstToken(closer).commentsBefore?.length;
    return hasComments && this.style.afterOpen?.preserve ? commentsOnly : emptyBlock;
  }

  private betweenStyle(previous: Node, next: Node): GapStyle | undefined {
    const { styles } = this.settings;
    return (isBlock(next) ? styles[next.kind]?.before : undefined) ??
      (isBlock(previous) ? styles[previous.kind]?.after : undefined) ??
      this.style.between;
  }

  private separatorStyle(separator: Token, side: 'before' | 'after'): GapStyle | undefined {
    const style = this.style.separators?.[separator.kind ?? '']?.[side] ??
      (side === 'before' ? this.style.beforeSeparator : this.style.afterSeparator);
    return style && this.isBelowMinimum ? { ...style, break: 'never' } : style;
  }

  // `a\n&& b` becomes `a &&\nb` if the style only breaks after `&&`. If the
  // other side could break too, a newline there belongs to that side.
  private newlineAcrossSeparator(siblings: Node[], i: number): boolean {
    const other = acrossSeparator(siblings, i);
    if (other <= 0 || other >= siblings.length) return false;
    const previous = siblings[other - 1];
    const next = siblings[other];
    const previousRole = role(previous);
    const nextRole = role(next);
    if (previousRole === 'open' || nextRole === 'close') return false;
    const token = firstToken(next);
    return !token.commentsBefore?.length && hasNewline(token) &&
      neverBreaks(this.gapStyle(previous, previousRole, next, nextRole));
  }
}

function hasTooFewSeparators(block: Block, { minSeparators }: BlockStyle): boolean {
  return minSeparators !== undefined &&
    block.children.filter(child => role(child) === 'separator').length < minSeparators;
}

// Where the gap before child i touches a separator, the child after the gap on
// the separator's other side. Otherwise 0. May be past the last child.
function acrossSeparator(siblings: Node[], i: number): number {
  if (role(siblings[i]) === 'separator') return i + 1;
  return role(siblings[i - 1]) === 'separator' ? i - 1 : 0;
}

function flatText(style: GapStyle, next: Token): string {
  if (next.spaceBefore === 'require') return ' ';
  return style.flat ?? (next.spaceBefore ? ' ' : '');
}

// Whether the rule only breaks a gap because of breaks elsewhere.
function onlyFollows(rule: Rule): boolean {
  return rule === 'ifBroken' || rule === 'ifMultiline';
}

function followsOthers(style: GapStyle, next: Token): boolean {
  return onlyFollows(style.break) || !!style.alsoIfBroken || (style.preserve === 'ifBroken' && hasNewline(next));
}

function neverBreaks(style: GapStyle = unstyled): boolean {
  return style.break === 'never' && !style.preserve && !style.alsoIfBroken;
}

const unstyled: GapStyle = { break: 'never' };
const emptyBlock: GapStyle = { break: 'never', flat: '' };
const commentsOnly: GapStyle = { ...emptyBlock, preserve: true };

function canBreak(gap: Gap): boolean {
  if (gap.broken || gap.forbidden) return false;
  const rule = gap.style.break;
  return (rule === 'fill' || rule === 'group') && !isEndOfInput(gap);
}

function breakGap(gap: Gap) {
  const { owner } = gap;
  gap.broken = true;
  owner.hasBreak = true;
  if (gap.style.indent !== 'ifIndented' || indents(gap)) owner.isBroken = true;
  const startsIndent = !owner.isIndented && indents(gap);
  if (startsIndent) owner.isIndented = true;
  // With 'shared', an indent also depends on which gaps are broken.
  if (startsIndent || owner.features.sharedIndent) owner.root.indentVersion++;
}

function indents(gap: Gap): boolean {
  const { indent = true } = gap.style;
  return indent === true || (indent === 'ifIndented' && !!gap.next.commentsBefore?.length);
}

export function layout(root: Block, settings: Settings): LaidOutBlock {
  const leaves: Gap[] = [];
  const result = new LaidOutBlock(root, settings, null, leaves, null);
  const owners: LaidOutBlock[] = [];
  for (const gap of leaves) if (gap.owner.gaps[0] === gap) owners.push(gap.owner);
  for (;;) {
    for (const owner of owners) breakTogether(owner);
    fit(leaves, settings);
    if (!settlePreserved(leaves)) return result;
    undoBreaks(leaves, owners);
    result.indentVersion++;
  }
}

// Formatting the output again would preserve some of its breaks, which can make
// other breaks unnecessary. Settle that now, so that a second run is a no-op.
// Returns whether starting again from the fixed breaks could change anything.
function settlePreserved(leaves: Gap[]): boolean {
  const preserved = leaves.filter(isNewlyPreserved);
  for (const gap of preserved) {
    if (gap.style.preserve === true) gap.fixed = true;
    else gap.followsBreaks = true;
  }
  return preserved.length > 0 && leaves.some(gap => gap.broken && !gap.fixed && !onlyFollows(gap.style.break));
}

function isNewlyPreserved({ broken, fixed, followsBreaks, style: { preserve } }: Gap): boolean {
  return broken && !fixed && (preserve === true || (preserve === 'ifBroken' && !followsBreaks));
}

// Goes back to only the fixed breaks.
function undoBreaks(leaves: Gap[], owners: LaidOutBlock[]) {
  for (const owner of owners) {
    owner.isIndented = owner.style.alwaysIndent ?? false;
    // A block can count as broken without having any gaps: see breaksParent.
    for (let block: LaidOutBlock | null = owner; block?.hasBreak; block = block.parent) {
      block.isBroken = block.hasBreak = false;
    }
  }
  for (const gap of leaves) {
    gap.broken = false;
    if (gap.fixed) breakGap(gap);
  }
}

// Breaks gaps until every line fits, or has no gap left that may break.
function fit(leaves: Gap[], settings: Settings) {
  let start = 0;
  for (;;) {
    const fitter = new Fitter(settings);
    write(leaves, start, settings, fitter);
    const choice = fitter.choice;
    if (!choice) return;
    // Lines before the changed block are already done, so go back no further
    // than the line it starts on.
    const changed = breakChoice(choice);
    start = changed ? changed.firstLeaf : choice.index - 1;
    while (start > 0 && !leaves[start].broken) start--;
  }
}

// Returns the outermost block that this changed beyond the gap itself, if any.
// Mostly that can only be its owner: the indent, and the gaps that break together.
function breakChoice(choice: Gap): LaidOutBlock | null {
  const { owner } = choice;
  const { isBroken: wasBroken, hasBreak: hadBreak, isIndented: wasIndented } = owner;
  breakGap(choice);
  const mayHaveFollowers = !wasBroken || !hadBreak || choice.style.break === 'group';
  const outermost = mayHaveFollowers ? breakTogether(owner) : null;
  return outermost ?? (owner.isIndented !== wasIndented ? owner : null);
}

// Breaks the gaps that follow from others in a block having broken, there and
// further out. Returns the outermost block where it broke more, if any.
function breakTogether(owner: LaidOutBlock): LaidOutBlock | null {
  if (!owner.hasBreak) return null;
  let outermost = owner.breakFollowers() ? owner : null;
  if (!owner.features.outerEffects) return outermost;
  for (let block = owner; block.parent; block = block.parent) {
    // If this is not news to the parent, then nor is it to any block further out.
    if (!block.parent.noteInnerBreak(block)) break;
    if (block.parent.breakFollowers()) outermost = block.parent;
  }
  return outermost;
}

// Columns, or the exact text to use. -1: the text that follows has its own.
type Indent = number | string;

// Receives the output, piece by piece.
interface Sink {
  newline(indent: Indent): void;
  text(text: string): void;
  lineComment(text: string): void;
  gap(gap: Gap): void; // an unbroken gap that could break here
  end?(): void; // after the last piece
  done: boolean; // set to stop early
}

class Printer implements Sink {
  output = '';
  done = false;
  private settings: Settings;
  private indent: Indent = 0; // still to be written, so that blank lines stay empty

  constructor(settings: Settings) {
    this.settings = settings;
  }

  newline(indent: Indent) {
    if (this.settings.indentBlankLines && this.output) this.writeIndent();
    this.output += '\n';
    this.indent = indent;
  }

  text(text: string) {
    if (!text) return;
    this.writeIndent();
    this.output += text;
  }

  private writeIndent() {
    if (this.indent === -1) return;
    this.output += typeof this.indent === 'string' ? this.indent : this.indentText(this.indent);
    this.indent = -1;
  }

  lineComment(text: string) { this.text(text); }
  gap() {}

  private indentText(columns: number): string {
    const { indent, indentText, baseIndent = '' } = this.settings;
    if (indentText === undefined || !indent) return baseIndent + ' '.repeat(columns);
    return baseIndent + indentText.repeat(Math.floor(columns / indent)) + ' '.repeat(columns % indent);
  }
}

// Finds the first line that is too long and picks the next gap to break in it.
class Fitter implements Sink {
  choice: Gap | undefined;
  done = false;
  private settings: Settings;
  private width = 0; // without a trailing end-of-line comment
  private candidates: { gap: Gap; column: number }[] = [];
  private shallowest: LaidOutBlock | undefined; // owner among the candidates
  private fallback: Gap | undefined; // used if there are no candidates
  private isSettled = false; // later gaps on this line cannot change the choice

  constructor(settings: Settings) {
    this.settings = settings;
    this.newline(0);
  }

  newline(indent: Indent) {
    this.end();
    this.width = indent === -1 ? 0 : indentWidth(indent, this.settings);
    this.candidates = [];
    this.shallowest = undefined;
    this.fallback = undefined;
    this.isSettled = false;
  }

  text(text: string) {
    this.width += text.length;
    // Past the limit, a later gap can only win by belonging to a block further
    // out. Without this check, wrapping one very long line would take time
    // proportional to the square of its length.
    if (this.width > this.settings.width && this.isSettled) this.end();
  }

  lineComment() {}

  gap(gap: Gap) {
    const { width, breakOrder } = this.settings;
    const chosen = this.shallowest;
    if (gap.style.onlyIfNextFits && !nextFits(gap, width)) {
      this.fallback = this.fallback ?? gap;
      return;
    }
    if (chosen && this.isUnrelated(gap, chosen)) return;
    this.candidates.push({ gap, column: this.width });
    if (chosen && gap.owner.depth >= chosen.depth) return;
    this.shallowest = gap.owner;
    this.isSettled = breakOrder === 'lastFit' || !gap.owner.hasOuterBreakAfter();
  }

  // Past the limit, breaking an unrelated block would not shorten the part that
  // is too long.
  private isUnrelated(gap: Gap, chosen: LaidOutBlock): boolean {
    const { width, breakOrder } = this.settings;
    return breakOrder === 'outermost' && this.width > width && !chosen.isInside(gap.owner);
  }

  end() {
    const { width, breakOrder } = this.settings;
    if (this.done || this.width <= width) return;
    let candidates = this.candidates;
    if (!candidates.length) {
      this.choice = this.fallback;
      this.done = this.choice !== undefined;
      return;
    }
    if (breakOrder === 'outermost') {
      let depth = Infinity;
      for (const { gap } of candidates) depth = Math.min(depth, gap.owner.depth);
      candidates = candidates.filter(c => c.gap.owner.depth === depth);
    }
    this.choice = (candidates.filter(c => c.column <= width).pop() ?? candidates[0]).gap;
    this.done = true;
  }
}

function indentWidth(indent: Indent, settings: Settings): number {
  return typeof indent === 'string' ? indent.length : indent + (settings.baseIndent?.length ?? 0);
}

// Whether the child after the gap would fit on one line if the gap broke, along
// with anything that has to stay on the line with it, such as `;`.
function nextFits(gap: Gap, width: number): boolean {
  const { owner, index } = gap;
  const { leaves } = owner;
  let column = widthOfIndentIfBroken(gap);
  for (let i = index; i < leaves.length && column <= width; i++) {
    const { flat, broken } = leaves[i];
    if (i > index) {
      const isInside = leaves[i].owner.depth > owner.depth;
      if (broken) return !isInside;
      if (!isInside && canBreak(leaves[i])) return true;
      column += flat.length;
    }
    column += widthOnOneLine(leaves[i]);
  }
  return column <= width;
}

function widthOfIndentIfBroken(gap: Gap): number {
  const { owner } = gap;
  const wasIndented = owner.isIndented;
  if (indents(gap)) owner.isIndented = true;
  owner.root.indentVersion++;
  const width = indentWidth(lineIndent(gap), owner.settings);
  owner.isIndented = wasIndented;
  owner.root.indentVersion++;
  return width;
}

// Of the comments and text after the gap. Infinity if the text has a newline.
function widthOnOneLine({ next, text }: Gap): number {
  if (text.includes('\n')) return Infinity;
  let width = text.length;
  for (const comment of next.commentsBefore ?? []) if (!comment.toEndOfLine) width += comment.text.length + 1;
  return width;
}

function lineIndent(gap: Gap): Indent {
  if (gap.next.sourceIndent !== undefined) return gap.next.sourceIndent;
  return gap.role === 'close' || gap.style.indent === false ? gap.owner.outerIndent : gap.owner.innerIndent;
}

// Writes out the text and the gaps, from the given leaf on.
function write(leaves: Gap[], start: number, settings: Settings, sink: Sink) {
  for (let index = start; index < leaves.length && !sink.done; index++) {
    const gap = leaves[index];
    const comments = gap.next.commentsBefore;
    if (comments?.length) writeWithComments(gap, comments, settings, sink);
    else writeWithoutComments(gap, settings, sink);
  }
  sink.end?.();
}

// The usual case, kept fast.
function writeWithoutComments(gap: Gap, settings: Settings, sink: Sink) {
  if (gap.broken) {
    writeNewlines(gap, gap.next, true, lineIndent(gap), settings, sink);
  } else {
    if (canBreak(gap)) sink.gap(gap);
    if (gap.index > 0) sink.text(isEndOfInput(gap) ? '' : gap.flat);
  }
  writeText(gap.text, -1, sink);
}

function writeWithComments(gap: Gap, comments: Comment[], settings: Settings, sink: Sink) {
  const last = comments.length;
  const newlines = newlinePositions(gap, comments);
  const candidate = canBreak(gap) ? optionalPosition(gap, comments) : -1;
  const writeGap = (i: number, piece: Comment | Token, indent: Indent) => {
    if (i === candidate) sink.gap(gap);
    if (newlines.includes(i)) writeNewlines(gap, piece, i === newlines[0], indent, settings, sink);
    else if (gap.index > 0 || i > 0) sink.text(spacing(gap, comments, i));
  };
  comments.forEach((comment, i) => {
    const indent = comment.sourceIndent ?? gap.owner.innerIndent;
    writeGap(i, comment, indent);
    if (comment.toEndOfLine) sink.lineComment(comment.text);
    else writeText(comment.text, comment.alignLines ? indent : -1, sink);
  });
  writeGap(last, gap.next, lineIndent(gap));
  writeText(gap.text, -1, sink);
}

// The indent is for further lines of the text.
function writeText(text: string, indent: Indent, sink: Sink) {
  if (!text.includes('\n')) return sink.text(text);
  text.split('\n').forEach((part, i) => {
    if (i > 0) sink.newline(indent);
    sink.text(part);
  });
}

// Starts a new line for a piece of the gap, after any blank lines.
function writeNewlines(gap: Gap, piece: Comment | Token, isFirst: boolean, indent: Indent, settings: Settings, sink: Sink) {
  const { preserve, blankLines = 0 } = gap.style;
  let count = preserve ? Math.min((piece.newlinesBefore ?? 0) - 1, settings.maxBlankLines) : 0;
  if (isFirst) count = Math.max(count, blankLines);
  for (; count > 0; count--) sink.newline(settings.indentBlankLines ? gap.owner.innerIndent : 0);
  sink.newline(indent);
}

// Before a piece of the gap that does not start a line.
function spacing(gap: Gap, comments: Comment[], i: number): string {
  if (i === comments.length) return spaceAfterComments(gap);
  const { toEndOfLine, spaceBefore } = comments[i];
  return i === 0 && gap.afterOpen && !toEndOfLine && !spaceBefore ? gap.flat : ' ';
}

function spaceAfterComments(gap: Gap): string {
  if (isEndOfInput(gap)) return '';
  return gap.role ? gap.flat : ' ';
}

// Which pieces of a gap (its comments, then its token) start a new line.
function newlinePositions(gap: Gap, comments: Comment[]): number[] {
  const positions: number[] = [];
  for (let i = 0; i <= comments.length; i++) {
    if (followsLineComment(gap, comments, i) || keepsNewline(gap, comments, i)) positions.push(i);
  }
  if (gap.broken && !positions.length) positions.push(optionalPosition(gap, comments));
  return positions;
}

// Beats 'forbid': without a newline, the comment would swallow the code.
function followsLineComment(gap: Gap, comments: Comment[], i: number): boolean {
  return i > 0 && !!comments[i - 1].toEndOfLine && !(i === comments.length && isEndOfInput(gap));
}

// Whether a piece of the gap stays on a new line because it was on one.
function keepsNewline(gap: Gap, comments: Comment[], i: number): boolean {
  const isToken = i === comments.length;
  const hadNewline = !!(isToken ? gap.next : comments[i]).newlinesBefore;
  if (gap.index === 0) return hadNewline && i > 0 && !(isToken && isEndOfInput(gap));
  if (gap.forbidden) return false;
  return isToken ? hadNewline && gap.broken : hasOwnLine(gap, comments, i);
}

// In `/* c */ b` the comment belongs to `b`, even at the start of a line. It has
// its own line only if a newline follows it, or it is on a new line after
// another comment.
function hasOwnLine(gap: Gap, comments: Comment[], i: number): boolean {
  if (!comments[i].newlinesBefore) return false;
  return i > 0 || isEndOfInput(gap) || comments.some(c => c.toEndOfLine) ||
    [...comments.slice(1), gap.next].some(piece => piece.newlinesBefore);
}

// Where a newline goes if nothing in the source decides it. A comment stays
// with whatever it was next to, but never moves away from the item it follows
// to join a separator or closing token.
function optionalPosition(gap: Gap, comments: Comment[]): number {
  return gap.next.newlinesBefore || gap.role ? comments.length : 0;
}

// Whether the comments break the gap, whatever the style says.
function commentsBreak(gap: Gap): boolean {
  const comments = gap.next.commentsBefore;
  if (!comments) return false;
  return comments.some((_, i) => followsLineComment(gap, comments, i + 1) ||
    (!gap.forbidden && hasOwnLine(gap, comments, i)));
}

// Adapters can end the input with an empty closing token to hold comments.
function isEndOfInput(gap: Gap): boolean {
  return (gap.role === 'close' || gap.index === 0) && !gap.owner.parent && gap.next.text === '';
}

function isBlock(node: Node): node is Block {
  return (node as Block).children !== undefined;
}

function role(node: Node): Token['role'] {
  return (node as Token).role;
}

function hasNewline(token: Token): boolean {
  return !!token.newlinesBefore || (token.commentsBefore?.some(comment => comment.newlinesBefore) ?? false);
}

// Runs on every block before anything else looks inside it, so this is where
// empty ones are caught.
function firstToken(node: Node): Token {
  while (isBlock(node)) {
    if (!node.children.length) throw new Error(`Block "${node.kind}" is empty`);
    node = node.children[0];
  }
  return node;
}

// What the node, and anything at that edge of it, says about breaking there.
const REQUIRE = 1;
const FORBID = 2;

function breaksBefore(node: Node): number {
  let found = 0;
  for (;;) {
    found |= toFlag(node.breakBefore);
    if (!isBlock(node)) return found;
    node = node.children[0];
  }
}

function breaksAfter(node: Node): number {
  let found = 0;
  for (;;) {
    found |= toFlag(node.breakAfter);
    if (!isBlock(node)) return found;
    node = node.children[node.children.length - 1];
  }
}

function toFlag(allowed: Allowed | undefined): number {
  return allowed === 'require' ? REQUIRE : allowed === 'forbid' ? FORBID : 0;
}
