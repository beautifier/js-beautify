// Input: a tree of blocks and tokens, supplied by the language adapter. The
// wrap properties say what is allowed, and always beat style.
export type Allowed = 'allow' | 'forbid' | 'require';

interface Wrappable {
  wrapBefore?: Allowed;
  wrapAfter?: Allowed;
}

// A token or comment with `sourceIndent` keeps exactly that indentation, instead
// of the usual one, if it starts a line. Only set it where the source has a
// newline just before. For code that is lined up by hand.
export interface Token extends Wrappable {
  text: string;
  role?: 'open' | 'separator' | 'close'; // what this token does in its block
  kind?: string; // for separators: selects an entry in BlockStyle.separators
  // 'avoid' (the default) and 'prefer' are used unless the style says 'never' or
  // 'always'. 'require' beats any style.
  spaceBefore?: 'avoid' | 'prefer' | 'require';
  newlinesBefore?: number; // in the source, since the last token or comment
  commentsBefore?: Comment[]; // everything since the previous token
  sourceIndent?: string;
}

export interface Comment {
  text: string;
  newlinesBefore?: number; // 0 means it trails whatever came before it
  toEndOfLine?: boolean; // like `//`: a newline must follow
  alignLines?: boolean; // indent further lines of the text with the first
  spaceBefore?: 'require'; // even straight after an opener, if on the same line
  sourceIndent?: string; // see Token
}

export interface Block extends Wrappable {
  kind: string; // selects a BlockStyle
  children: Node[];
  wrapInside?: 'allow' | 'forbid'; // 'forbid' also covers nested blocks
}

export type Node = Token | Block;

// Settings: what the user wants. Only applies where the tree allows it. The words are
// in lists so that checkSettings can use the same ones.
//
// When a boundary wraps by itself:
// - ifTooLong: if the line is too long, and this is the best place to wrap it
// - ifNothingElse: if the line is too long, and has nothing else to wrap
const rules = ['never', 'ifTooLong', 'ifNothingElse', 'always'] as const;
export type Rule = typeof rules[number];

// What else makes it wrap, by having a wrap in it:
// - group: the block's other boundaries that follow the group
// - block: any of the block's own boundaries
// - branch: the block, and all the blocks inside it
const followed = ['nothing', 'group', 'block', 'branch'] as const;
export type Follows = typeof followed[number];

// What to print between two tokens if the boundary does not wrap: nothing, one space,
// or what the token after it asks for with `spaceBefore`.
const spaces = ['never', 'always', 'fromToken'] as const;
export type Space = typeof spaces[number];

const preserveWords = ['never', 'always', 'ifWrapped'] as const;
const indentWords = ['always', 'never', 'ifIndented'] as const;
const indentModes = ['nested', 'shared', 'merged', 'aligned'] as const;
const wrapOrders = ['outermost', 'lastFit'] as const;

const sideNames = ['before', 'after'] as const;
const boundaryNames = [...sideNames, 'afterOpen', 'empty', 'beforeSeparator', 'afterSeparator', 'beforeClose', 'between'] as const;
type BoundaryName = typeof boundaryNames[number];

// One property for each boundary, by name. A boundary that is left out has the default.
interface BoundarySettings<Name extends string> {
  wrap?: Partial<Record<Name, Rule>>; // default 'never'
  wrapFollows?: Partial<Record<Name, Follows>>; // default 'nothing'
  // false: a wrap here does not count as the block having wrapped, unless there are
  // comments at the boundary. Only what follows the branch follows it. For a brace that
  // has its own line in any case, which does not mean that the block had to wrap.
  countsAsWrap?: Partial<Record<Name, boolean>>; // default true
  space?: Partial<Record<Name, Space>>; // default 'fromToken'
  // 'always': also wrap, and keep blank lines, where the source did. Next to a
  // separator, this includes a newline on its other side, if that side never wraps.
  // 'ifWrapped' does so only if another boundary in the block wraps.
  preserveNewlines?: Partial<Record<Name, typeof preserveWords[number]>>; // default 'never'
  // 'never': a line that starts here lines up with the start of the block, and
  // wrapping here does not indent the block's other lines.
  // 'ifIndented': as 'never', but it follows an indent that another wrap adds,
  // and it does indent if there are comments at the boundary.
  indentWrapped?: Partial<Record<Name, typeof indentWords[number]>>; // default 'always'
  blankLines?: Partial<Record<Name, number>>; // at least this many, if the boundary wraps
  // When a line is too long, skip this boundary if what follows would not fit on a
  // line of its own either, unless there is nothing else to wrap. For `=`.
  onlyIfNextFits?: Partial<Record<Name, boolean>>;
  // The name of a column. What follows the boundary lines up with the same place in the
  // lines above and below. See BlockStyle.columns.
  alignTo?: Partial<Record<Name, string>>;
}

// Rows are lines next to each other that each hold one whole child of the block, or more,
// and one boundary for the column. The widest row sets the place.
export interface Column {
  // A row that is wider than the narrowest one by more than this is left out, and the
  // others line up without it. So is one that would become too long. Default: no limit.
  maxPadding?: number;
}

// The boundaries are:
// - before: before this block. The parent's `between` applies if no setting
//   here names it.
// - after: likewise, after this block. The next block's `before` wins over it.
// - afterOpen, beforeSeparator, afterSeparator, beforeClose
// - empty: between the opener and closer, with nothing else inside
// - between: neighbours with no separator, such as statements
export interface BlockStyle extends BoundarySettings<BoundaryName> {
  indent?: number; // defaults to Settings.indent
  // 'nested': add to the parent's indent, even if both open on one line.
  // 'shared': blocks that open on the same line share one indent.
  // 'merged': add an indent only if the parent block has not wrapped.
  // 'aligned': lines start below what follows the opening token, or below the start of
  // the block if it has none. This does not use `indent`.
  indentMode?: typeof indentModes[number];
  alwaysIndent?: boolean; // even if none of the block's own boundaries wrap
  // Use `before` for any boundary in the parent, unless its rule there is 'always', and
  // also if this block only comes first in the one after the boundary.
  beforeOverrides?: boolean;
  // If this block is wrapped, its parent counts as wrapped too. That goes on
  // further out only if the parent has this set as well.
  wrappedBubbles?: boolean;
  // Replaces beforeSeparator and afterSeparator for some kinds of separator.
  separators?: Record<string, BoundarySettings<typeof sideNames[number]>>;
  // With fewer items, the block's own boundaries only wrap if a line is too long: 'always'
  // acts as 'ifTooLong'. The items are what is between its separators, or if it has none,
  // each child other than its brackets.
  minItems?: number;
  // By name, for `alignTo` in this block or in those inside it that have no column of that
  // name themselves. Padding never makes a line wrap.
  columns?: Record<string, Column>;
}

export interface Settings {
  width: number;
  indent: number;
  indentText?: string; // what to write for each `indent`, if not spaces: a tab
  baseIndent?: string; // written before every line that is not blank
  maxBlankLines: number; // kept in a row, where a boundary preserves newlines
  indentBlankLines?: boolean; // like the lines directly inside the same block
  wrapOrder: typeof wrapOrders[number];
  // By kind of block. One that is missing has the default for everything: it never
  // wraps, and has the spacing of its tokens.
  styles: Record<string, BlockStyle>;
}

// What is wrong with a setting, given its path. Every call of layout checks all of its
// settings, so nothing puts a path together before there is something wrong.
type Problem = (path: string) => string;
// The set has what `once` has checked in the same call.
type Check = (value: unknown, checked: Set<unknown>) => Problem | undefined;

function expected(what: string, matches: (value: unknown) => boolean): Check {
  return value => matches(value) ? undefined :
    path => `Setting ${path} must be ${what}, not ${typeof value === 'string' ? JSON.stringify(value) : value}`;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isNumber = expected('a number, 0 or more', value => typeof value === 'number' && value >= 0);
const isBoolean = expected('true or false', value => typeof value === 'boolean');
const isString = expected('a string', value => typeof value === 'string');
const isAnObject = expected('an object', isObject);
const isOneOf = (words: readonly string[]) => expected('one of ' + words.join(', '), value => words.includes(value as string));

// An object with settings in it, given what finds the check for each name. As everywhere
// here, undefined is the same as leaving the name out.
function settingsIn(checkFor: (name: string) => Check | undefined): Check {
  return (value, checked) => {
    if (!isObject(value)) return isAnObject(value, checked);
    for (const name of Object.keys(value)) {
      const problem = problemIn(value[name], checkFor(name), checked);
      if (problem) return path => problem(path ? path + '.' + name : name);
    }
    return undefined;
  };
}

function problemIn(value: unknown, check: Check | undefined, checked: Set<unknown>): Problem | undefined {
  if (!check) return path => 'Unknown setting: ' + path;
  return value === undefined ? undefined : check(value, checked);
}

// For an object that several styles can share. Only for one setting: an object that is
// right for one may be wrong for another.
function once(check: Check): Check {
  return (value, checked) => {
    if (checked.has(value)) return undefined;
    checked.add(value);
    return check(value, checked);
  };
}

function named(checks: Record<string, Check>): Check {
  const known = new Map(Object.entries(checks));
  return settingsIn(name => known.get(name));
}

// For names that the language decides, such as kinds of block.
const anyName = (check: Check) => settingsIn(() => check);

function boundaryChecks(names: readonly string[]): Record<keyof BoundaryStyle, Check> {
  const forEachName = (check: Check) => named(Object.fromEntries(names.map(name => [name, check])));
  return {
    wrap: forEachName(isOneOf(rules)),
    wrapFollows: forEachName(isOneOf(followed)),
    countsAsWrap: forEachName(isBoolean),
    space: forEachName(isOneOf(spaces)),
    preserveNewlines: forEachName(isOneOf(preserveWords)),
    indentWrapped: forEachName(isOneOf(indentWords)),
    blankLines: forEachName(isNumber),
    onlyIfNextFits: forEachName(isBoolean),
    alignTo: forEachName(isString),
  };
}

const styleChecks: Record<keyof BlockStyle, Check> = {
  ...boundaryChecks(boundaryNames),
  indent: isNumber,
  indentMode: isOneOf(indentModes),
  alwaysIndent: isBoolean,
  beforeOverrides: isBoolean,
  wrappedBubbles: isBoolean,
  separators: once(anyName(named(boundaryChecks(sideNames)))),
  minItems: isNumber,
  columns: anyName(named({ maxPadding: isNumber })),
};

const settingsChecks: Record<keyof Settings, Check> = {
  width: isNumber,
  indent: isNumber,
  indentText: isString,
  baseIndent: isString,
  maxBlankLines: isNumber,
  indentBlankLines: isBoolean,
  wrapOrder: isOneOf(wrapOrders),
  styles: anyName(named(styleChecks)),
};
const checkNamed = named(settingsChecks);
const required = ['width', 'indent', 'maxBlankLines', 'wrapOrder', 'styles'] as const;

// Settings often come from plain JavaScript or JSON, where nothing else finds a
// mistake in them. Past this, the engine trusts them.
function checkSettings(settings: Settings) {
  if (!isObject(settings)) throw new Error(`Settings must be an object, not ${settings}`);
  const problem = checkNamed(settings, new Set());
  if (problem) throw new Error(problem(''));
  for (const name of required) if (settings[name] === undefined) throw new Error(`Setting ${name} is missing`);
}

// The settings of one boundary, together.
interface BoundaryStyle {
  wrap: Rule;
  wrapFollows: Follows;
  countsAsWrap: boolean;
  space: Space;
  preserveNewlines: typeof preserveWords[number];
  indentWrapped: typeof indentWords[number];
  blankLines: number;
  onlyIfNextFits: boolean;
  alignTo: string; // empty for none
}

type SeparatorStyles = Record<string, { before: BoundaryStyle; after: BoundaryStyle }>; // by kind

// The settings of one kind of block, grouped by boundary instead of by property.
interface BoundaryStyles {
  // Only those that a setting names. For `before`, `after` and `empty`, something else
  // decides about the others. The rest have the defaults.
  boundaries: Partial<Record<BoundaryName, BoundaryStyle>>;
  separators: SeparatorStyles;
  withFewItems?: BoundaryStyles; // for blocks with fewer than minItems
}

const defaults: BoundaryStyle = {
  wrap: 'never',
  wrapFollows: 'nothing',
  countsAsWrap: true,
  space: 'fromToken',
  preserveNewlines: 'never',
  indentWrapped: 'always',
  blankLines: 0,
  onlyIfNextFits: false,
  alignTo: '',
};
const properties = Object.keys(defaults) as (keyof BoundaryStyle)[];

// The style of each boundary that the settings name. Settings name few of them, and every
// call of layout does this, so it only looks at what is there.
function namedStyles<Name extends string>(settings: BoundarySettings<Name>): Partial<Record<Name, BoundaryStyle>> {
  const styles: Partial<Record<Name, BoundaryStyle>> = {};
  for (const property of properties) {
    const values = settings[property];
    for (const name in values) {
      if (values[name] !== undefined) (styles[name] ??= { ...defaults })[property] = values[name] as never;
    }
  }
  return styles;
}

// Everywhere in the settings, undefined is the same as leaving the name out.
function definedIn<Value>(named: Record<string, Value> = {}): [string, Value][] {
  return Object.entries(named).filter(([, value]) => value !== undefined);
}

function separatorStylesOf(settings: BlockStyle['separators']): SeparatorStyles {
  const separators: SeparatorStyles = {};
  for (const [kind, sides] of definedIn(settings)) {
    separators[kind] = { before: defaults, after: defaults, ...namedStyles(sides) };
  }
  return separators;
}

function boundaryStylesOf(style: BlockStyle, separators: SeparatorStyles): BoundaryStyles {
  const styles: BoundaryStyles = { boundaries: namedStyles(style), separators };
  if (style.minItems) styles.withFewItems = withoutAlways(styles);
  return styles;
}

function withoutAlways({ boundaries, separators }: BoundaryStyles): BoundaryStyles {
  const change = <Name extends string>(sides: Record<Name, BoundaryStyle>) =>
    Object.fromEntries(Object.entries<BoundaryStyle>(sides).map(([name, side]) => [name, side.wrap === 'always' ? { ...side, wrap: 'ifTooLong' } : side])) as Record<Name, BoundaryStyle>;
  return {
    boundaries: change(boundaries as Record<BoundaryName, BoundaryStyle>),
    separators: Object.fromEntries(Object.entries(separators).map(([kind, sides]) => [kind, change(sides)])),
  };
}

// The boundary before a child, owned by the block that holds the child. The first
// one is before the whole input, for comments at the start. Where
// nothing can ever cause a wrap or padding there is no Boundary: the text on each side is
// joined into one piece.
interface Boundary {
  owner: LaidOutBlock;
  index: number; // in LaidOutBlock.leaves
  next: Token;
  text: string; // of the next token, and any joined to it
  role: Token['role']; // role of the child after the boundary
  afterOpen: boolean;
  style: BoundaryStyle; // from the settings, and shared with other boundaries
  space: string; // printed if the boundary does not wrap; includes padding, once that is known
  forbidden: boolean;
  fixed: boolean; // wraps before any fitting is done
  followsWraps: boolean; // wraps along with any other boundary in the block
  wrapped: boolean; // change this only through wrapBoundary
  chosen: boolean; // wrapped by fitting, and not only because another boundary is
  alignments: Alignment[] | null; // in the order of their offsets
}

// Where the lines of an 'aligned' block start: below this place in a boundary's text. It is
// past the end of the text if a space comes first.
interface Alignment {
  block: LaidOutBlock;
  offset: number;
}

// The styles, and what any of them asks for, so that the usual cases can skip work.
interface Features {
  boundaryStyles: Map<string, BoundaryStyles>; // by kind of block
  sharedIndent: boolean;
  outerEffects: boolean; // a wrap can affect blocks further out
  overrides: boolean; // beforeOverrides
}

function featuresOf(settings: Settings): Features {
  const named = definedIn(settings.styles);
  const styles = named.map(([, style]) => style);
  // Kinds of block often share one object of separators.
  const separators = new Map([...new Set(styles.map(style => style.separators))].map(shared => [shared, separatorStylesOf(shared)]));
  return {
    boundaryStyles: new Map(named.map(([kind, style]) => [kind, boundaryStylesOf(style, separators.get(style.separators)!)])),
    sharedIndent: styles.some(style => style.indentMode === 'shared'),
    outerEffects: styles.some(style => style.wrappedBubbles || followsBranch(style)) ||
      [...separators.keys()].some(shared => definedIn(shared).some(([, sides]) => followsBranch(sides))),
    overrides: styles.some(style => style.beforeOverrides),
  };
}

function followsBranch({ wrapFollows }: BoundarySettings<string>): boolean {
  return !!wrapFollows && Object.values(wrapFollows).includes('branch');
}

// Code can nest deeper than JavaScript's stack allows, so nothing in the engine calls
// itself for the blocks inside a block or around it.
export class LaidOutBlock {
  readonly kind: string;
  readonly settings: Settings;
  readonly children: (Token | LaidOutBlock)[] = [];
  readonly boundaries: Boundary[] = []; // may be fewer than the children: see Boundary
  readonly parent: LaidOutBlock | null;
  readonly position: number; // in the parent's boundaries, of the first one after this block
  readonly depth: number;
  readonly forbid: boolean;
  readonly style: BlockStyle;
  readonly indent: number;
  readonly leaves: Boundary[]; // every boundary in the tree, in order; shared by all blocks
  readonly firstLeaf: number; // the one whose text includes this block's first token
  // True if one of this block's own boundaries wrapped, other than those that do not
  // count: see BoundarySettings.countsAsWrap. Or if a block inside did, with wrappedBubbles.
  isWrapped = false;
  // True if any boundary in this block wrapped. Covers the blocks inside it only with
  // features.outerEffects.
  hasWrap = false;
  // True if one of them was a boundary that indents. Only then does the block add
  // its indent, unless the style has alwaysIndent.
  isIndented = false;
  // The root counts changes that can affect indents, so that blocks can remember
  // their indent until the next one.
  readonly root: LaidOutBlock;
  readonly features: Features; // shared by all blocks
  private readonly boundaryStyles: BoundaryStyles;
  private readonly source: Node[];
  private readonly boundaryBefore: Boundary | null; // null if it joins the text before it
  private hasBranchFollowers = false; // some boundary follows the branch
  indentVersion = 0;
  private alignedColumn = 0; // see alignTo
  private rememberedIndent = 0;
  private rememberedVersion = -1;

  constructor(block: Block, settings: Settings, parent: LaidOutBlock | null, leaves: Boundary[], boundaryBefore: Boundary | null) {
    this.kind = block.kind;
    this.settings = settings;
    this.parent = parent;
    this.style = settings.styles[block.kind] ?? {};
    const forbid = block.wrapInside === 'forbid';
    if (parent) {
      this.root = parent.root;
      this.features = parent.features;
      this.position = parent.boundaries.length;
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
      boundaryBefore = this.startBoundary(firstToken(block));
    }
    this.boundaryStyles = boundaryStylesFor(block, this.style, this.features);
    this.isIndented = this.style.alwaysIndent ?? false;
    this.leaves = leaves;
    this.firstLeaf = boundaryBefore ? leaves.length : leaves.length - 1;
    this.source = block.children;
    this.boundaryBefore = boundaryBefore;
  }

  // Goes on from the last child it added. Stops after a block, and returns it: what is
  // in that block comes first.
  addChildren(): LaidOutBlock | null {
    const { leaves, source } = this;
    for (let i = this.children.length; i < source.length; i++) {
      const child = source[i];
      const boundary = i > 0 ? this.addBoundary(source, i) : this.boundaryBefore;
      if (this.style.indentMode === 'aligned') this.addAlignment(i, boundary);
      if (isBlock(child)) {
        const block = new LaidOutBlock(child, this.settings, this, leaves, boundary);
        this.children.push(block);
        return block;
      }
      this.children.push(child);
      if (boundary) {
        boundary.text = child.text;
        leaves.push(boundary);
      } else {
        leaves[leaves.length - 1].text += child.text;
      }
    }
    return null;
  }

  // Notes the place if the lines start below child i, which has not been added yet.
  private addAlignment(i: number, boundary: Boundary | null) {
    if (i !== (role(this.source[0]) === 'open' ? 1 : 0)) return;
    const startsText = i === 0 && boundary;
    const holder = startsText || this.leaves[this.leaves.length - 1];
    const offset = startsText ? 0 : holder.text.length + (boundary?.space.length ?? 0);
    (holder.alignments ??= []).push({ block: this, offset });
  }

  // For an 'aligned' block, as soon as it is known where on its line it starts.
  alignTo(column: number) {
    if (column === this.alignedColumn) return;
    this.alignedColumn = column;
    this.root.indentVersion++;
  }

  // True if any newline falls inside this block. A block where this is false
  // is what a line-based printer would call a line, or part of one.
  get isMultiline(): boolean {
    const blocks: LaidOutBlock[] = [this];
    for (let block = blocks.pop(); block; block = blocks.pop()) {
      if (block.boundaries.some(boundary => boundary.wrapped || boundary.next.commentsBefore?.some(c => c.text.includes('\n')))) return true;
      for (const child of block.children) {
        if (child instanceof LaidOutBlock) blocks.push(child);
        else if (child.text.includes('\n')) return true;
      }
    }
    return false;
  }

  // The indent for lines that start directly inside this block.
  get innerIndent(): number {
    const { indentVersion } = this.root;
    if (this.rememberedVersion === indentVersion) return this.rememberedIndent;
    const outdated: LaidOutBlock[] = [];
    let known: LaidOutBlock | null = this;
    for (; known && known.rememberedVersion !== indentVersion; known = known.startsFrom()) outdated.push(known);
    let indent = known?.rememberedIndent ?? 0;
    for (let block = outdated.pop(); block; block = outdated.pop()) {
      indent = block.indentFrom(indent);
      block.rememberedIndent = indent;
      block.rememberedVersion = indentVersion;
    }
    return indent;
  }

  // The indent this block starts from; also used for its closing token.
  get outerIndent(): number {
    return this.startsFrom()?.innerIndent ?? 0;
  }

  // The block whose inner indent this one starts from.
  private startsFrom(): LaidOutBlock | null {
    let parent = this.parent;
    if (this.style.indentMode === 'shared') {
      while (parent && this.opensOnSameLineAs(parent)) parent = parent.parent;
    }
    return parent;
  }

  // The indent of its lines, given the one it starts from.
  private indentFrom(outer: number): number {
    const { indentMode } = this.style;
    if (!this.isIndented || (indentMode === 'merged' && this.parent?.isIndented)) return outer;
    return indentMode === 'aligned' ? this.alignedColumn : outer + this.indent;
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

  // Whether the line this block ends on goes on to a candidate in a block further
  // out.
  hasOuterWrapAfter(): boolean {
    let block: LaidOutBlock = this;
    while (block.parent) {
      const { boundaries } = block.parent;
      for (let i = block.position; i < boundaries.length; i++) {
        if (boundaries[i].wrapped) return false;
        if (isCandidate(boundaries[i])) return true;
      }
      block = block.parent;
    }
    return false;
  }

  private opensOnSameLineAs(ancestor: LaidOutBlock): boolean {
    for (let i = this.firstLeaf; i > ancestor.firstLeaf; i--) {
      if (this.leaves[i].wrapped) return false;
    }
    return true;
  }

  // Wraps the boundaries that follow from what has wrapped. Returns whether there were
  // any more of them.
  wrapFollowers(): boolean {
    let changed = this.hasBranchFollowers && this.wrapWhere(boundary => boundary.style.wrapFollows === 'branch');
    if (!this.isWrapped) return changed;
    changed = this.wrapWhere(boundary => boundary.followsWraps) || changed;
    const groupWrapped = this.boundaries.some(boundary => boundary.wrapped && boundary.style.wrapFollows === 'group');
    return (groupWrapped && this.wrapWhere(boundary => boundary.style.wrapFollows === 'group')) || changed;
  }

  // Returns whether there were any such boundaries left to wrap.
  private wrapWhere(applies: (boundary: Boundary) => boolean): boolean {
    let changed = false;
    for (const boundary of this.boundaries) {
      if (boundary.wrapped || boundary.forbidden || !applies(boundary)) continue;
      wrapBoundary(boundary);
      changed = true;
    }
    return changed;
  }

  // Records that a block directly inside this one has a wrap. Returns whether
  // that changed anything here.
  noteInnerWrap(inner: LaidOutBlock): boolean {
    const { hasWrap, isWrapped } = this;
    this.hasWrap = true;
    if (inner.isWrapped && inner.style.wrappedBubbles) this.isWrapped = true;
    return !hasWrap || isWrapped !== this.isWrapped;
  }

  private startBoundary(next: Token): Boundary {
    return {
      owner: this, index: 0, next, text: '', role: undefined, afterOpen: false,
      style: commentsOnly, space: '', forbidden: true, fixed: false,
      followsWraps: false, wrapped: false, chosen: false, alignments: null,
    };
  }

  // Returns null if the child joins the text before it. Runs for every token,
  // so it avoids creating anything but the boundary itself.
  private addBoundary(siblings: Node[], i: number): Boundary | null {
    const previous = siblings[i - 1];
    const child = siblings[i];
    const previousRole = role(previous);
    const childRole = role(child);
    const next = firstToken(child);
    const style = this.boundaryStyle(previous, previousRole, child, childRole) ?? defaults;
    const allowed = this.allowedBetween(previous, child);
    const space = spaceText(style, next);
    const mustWrap = allowed ? allowed === REQUIRE : this.wrapsFromStart(siblings, i, style, next);
    const followsWraps = followsBlock(style, next);
    const forbidden = allowed === FORBID;
    const mayWrap = !forbidden && (followsWraps || this.canFitterWrap(style));
    if (!mustWrap && !mayWrap && joinsText(style, next)) {
      this.joinSpacing(space, childRole, next);
      return null;
    }
    const boundary: Boundary = {
      owner: this,
      index: this.leaves.length,
      next,
      text: '',
      role: childRole,
      afterOpen: previousRole === 'open',
      style,
      space,
      forbidden,
      fixed: false,
      followsWraps,
      wrapped: false,
      chosen: false,
      alignments: null,
    };
    if (startsWithOwnLine(boundary)) boundary.style = this.withBlankLinesAfter(previous, style);
    return this.keepBoundary(mustWrap, boundary);
  }

  // The least blank lines after a block also go before comments that are left at the end.
  private withBlankLinesAfter(node: Node, style: BoundaryStyle): BoundaryStyle {
    const { boundaryStyles } = this.features;
    while (isBlock(node)) {
      const after = boundaryStyles.get(node.kind)?.boundaries.after;
      if (after) return { ...style, blankLines: Math.max(after.blankLines, style.blankLines) };
      node = node.children[node.children.length - 1];
    }
    return style;
  }

  private keepBoundary(mustWrap: boolean, boundary: Boundary): Boundary {
    boundary.fixed = mustWrap || commentsWrap(boundary);
    if (boundary.fixed) wrapBoundary(boundary);
    if (boundary.style.wrapFollows === 'branch') this.hasBranchFollowers = true;
    this.boundaries.push(boundary);
    return boundary;
  }

  // REQUIRE, FORBID, or 0 if the tree leaves it to the style.
  private allowedBetween(previous: Node, next: Node): number {
    const allowed = wrapsAfter(previous) | wrapsBefore(next) | (this.forbid ? FORBID : 0);
    if (allowed === (REQUIRE | FORBID)) {
      throw new Error(`Wrap in "${this.kind}" block is both required and forbidden`);
    }
    return allowed;
  }

  // Whether the style wraps the boundary before child i, however long the lines are.
  private wrapsFromStart(siblings: Node[], i: number, style: BoundaryStyle, next: Token): boolean {
    return style.wrap === 'always' ||
      (style.preserveNewlines === 'always' && (hasNewline(next) || this.newlineAcrossSeparator(siblings, i)));
  }

  // A group counts even without a width: another boundary in the block can wrap it.
  private canFitterWrap(style: BoundaryStyle): boolean {
    return style.wrapFollows === 'group' || (wrapsLongLines(style) && this.settings.width !== Infinity);
  }

  private joinSpacing(space: string, nextRole: Token['role'], next: Token) {
    const isEndOfInput = nextRole === 'close' && !this.parent && next.text === '';
    if (!isEndOfInput) this.leaves[this.leaves.length - 1].text += space;
  }

  private boundaryStyle(previous: Node, previousRole: Token['role'], next: Node, nextRole: Token['role']): BoundaryStyle | undefined {
    const style = this.ownBoundaryStyle(previous, previousRole, next, nextRole);
    if (!this.features.overrides || style?.wrap === 'always') return style;
    for (let node = next; isBlock(node); node = node.children[0]) {
      if (this.settings.styles[node.kind]?.beforeOverrides) return this.features.boundaryStyles.get(node.kind)?.boundaries.before;
    }
    return style;
  }

  private ownBoundaryStyle(previous: Node, previousRole: Token['role'], next: Node, nextRole: Token['role']): BoundaryStyle | undefined {
    const { boundaries } = this.boundaryStyles;
    if (nextRole === 'close') return previousRole === 'open' ? this.emptyStyle(next) : boundaries.beforeClose;
    if (previousRole === 'open') return boundaries.afterOpen;
    if (nextRole === 'separator') return this.separatorStyle(next as Token, 'before');
    if (previousRole === 'separator') return this.separatorStyle(previous as Token, 'after');
    return this.betweenStyle(previous, next);
  }

  private emptyStyle(closer: Node): BoundaryStyle {
    const { empty, afterOpen = defaults } = this.boundaryStyles.boundaries;
    if (empty) return empty;
    const hasComments = !!firstToken(closer).commentsBefore?.length;
    return hasComments && afterOpen.preserveNewlines !== 'never' ? commentsOnly : defaults;
  }

  private betweenStyle(previous: Node, next: Node): BoundaryStyle | undefined {
    const { boundaryStyles } = this.features;
    return (isBlock(next) ? boundaryStyles.get(next.kind)?.boundaries.before : undefined) ??
      (isBlock(previous) ? boundaryStyles.get(previous.kind)?.boundaries.after : undefined) ??
      this.boundaryStyles.boundaries.between;
  }

  private separatorStyle(separator: Token, side: 'before' | 'after'): BoundaryStyle | undefined {
    const { boundaries, separators } = this.boundaryStyles;
    return separators[separator.kind ?? '']?.[side] ?? (side === 'before' ? boundaries.beforeSeparator : boundaries.afterSeparator);
  }

  // `a\n&& b` becomes `a &&\nb` if the style only wraps after `&&`. If the
  // other side could wrap too, a newline there belongs to that side.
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
      neverWraps(this.boundaryStyle(previous, previousRole, next, nextRole));
  }
}

function boundaryStylesFor(block: Block, style: BlockStyle, features: Features): BoundaryStyles {
  const styles = features.boundaryStyles.get(block.kind) ?? unstyledBlock;
  return styles.withFewItems && hasFewItems(block, style) ? styles.withFewItems : styles;
}

function hasFewItems({ children }: Block, { minItems = 0 }: BlockStyle): boolean {
  const separators = children.filter(child => role(child) === 'separator').length;
  const items = separators ? separators + 1 : children.filter(child => !role(child)).length;
  return items < minItems;
}

// Where the boundary before child i touches a separator, the child after the boundary on
// the separator's other side. Otherwise 0. May be past the last child.
function acrossSeparator(siblings: Node[], i: number): number {
  if (role(siblings[i]) === 'separator') return i + 1;
  return role(siblings[i - 1]) === 'separator' ? i - 1 : 0;
}

function spaceText({ space }: BoundaryStyle, { spaceBefore }: Token): string {
  const hasSpace = spaceBefore === 'require' || space === 'always' || (space === 'fromToken' && spaceBefore === 'prefer');
  return hasSpace ? ' ' : '';
}

// Whether any wrap in the block wraps the boundary too, unless that wrap does not count.
function followsBlock(style: BoundaryStyle, next: Token): boolean {
  return style.wrapFollows === 'block' || style.wrapFollows === 'branch' || (style.preserveNewlines === 'ifWrapped' && hasNewline(next));
}

// Whether the text on each side of a boundary that cannot wrap may become one piece.
function joinsText({ alignTo }: BoundaryStyle, { commentsBefore }: Token): boolean {
  return !alignTo && !commentsBefore?.length;
}

function neverWraps(style: BoundaryStyle = defaults): boolean {
  return style.wrap === 'never' && style.wrapFollows === 'nothing' && style.preserveNewlines === 'never';
}

const commentsOnly: BoundaryStyle = { ...defaults, preserveNewlines: 'always' };
const unstyledBlock: BoundaryStyles = { boundaries: {}, separators: {} };

// Whether fitting may choose this wrap point. Other rules wrap without a choice.
function isCandidate(boundary: Boundary): boolean {
  if (boundary.wrapped || boundary.forbidden) return false;
  return wrapsLongLines(boundary.style) && !isEndOfInput(boundary);
}

function wrapsLongLines({ wrap }: BoundaryStyle): boolean {
  return wrap === 'ifTooLong' || wrap === 'ifNothingElse';
}

function wrapBoundary(boundary: Boundary) {
  const { owner } = boundary;
  boundary.wrapped = true;
  owner.hasWrap = true;
  if (countsAsWrap(boundary)) owner.isWrapped = true;
  const startsIndent = !owner.isIndented && indents(boundary);
  if (startsIndent) owner.isIndented = true;
  // With 'shared', an indent also depends on which boundaries are wrapped.
  if (startsIndent || owner.features.sharedIndent) owner.root.indentVersion++;
}

function countsAsWrap(boundary: Boundary): boolean {
  return boundary.style.countsAsWrap || hasComments(boundary);
}

function indents(boundary: Boundary): boolean {
  const { indentWrapped } = boundary.style;
  return indentWrapped === 'always' || (indentWrapped === 'ifIndented' && hasComments(boundary));
}

function hasComments({ next }: Boundary): boolean {
  return !!next.commentsBefore?.length;
}

export function layout(root: Block, settings: Settings): LaidOutBlock {
  checkSettings(settings);
  const leaves: Boundary[] = [];
  const result = new LaidOutBlock(withoutEmptyBlocks(root), settings, null, leaves, null);
  for (let block: LaidOutBlock | null = result; block;) block = block.addChildren() ?? block.parent;
  const owners: LaidOutBlock[] = [];
  for (const boundary of leaves) if (boundary.owner.boundaries[0] === boundary) owners.push(boundary.owner);
  for (;;) {
    for (const owner of owners) wrapTogether(owner);
    fit(leaves, settings);
    if (!settlePreserved(leaves)) break;
    undoWraps(leaves, owners);
    result.indentVersion++;
  }
  alignColumns(leaves, settings);
  return result;
}

// Pads the boundaries that align to a column. The wraps are final by now, so that padding
// cannot cause one, which could move the column again.
function alignColumns(leaves: Boundary[], settings: Settings) {
  const names = new Set(definedIn(settings.styles).flatMap(([, style]) => Object.keys(style.columns ?? {})));
  for (const name of names) for (const run of findRuns(leaves, settings, name)) padRun(run, name, settings.width);
}

// A line that is a row for one column.
interface Row {
  owner: LaidOutBlock; // the block with the column
  line: number;
  width: number; // of the whole line
  boundary: Boundary; // the one to pad
  column: number; // where it ends
}

// Groups of rows on lines next to each other, in the same block.
function findRuns(leaves: Boundary[], settings: Settings, name: string): Row[][] {
  const runs: Row[][] = [];
  let previous: Row | undefined;
  for (const row of findRows(leaves, settings, name)) {
    if (previous?.owner === row.owner && previous.line === row.line - 1) runs[runs.length - 1].push(row);
    else runs.push([row]);
    previous = row;
  }
  return runs;
}

function findRows(leaves: Boundary[], settings: Settings, name: string): Row[] {
  const meter = new LineMeter(settings);
  const starts = leaves.filter(boundary => boundary.wrapped || boundary.index === 0);
  const rows = starts.flatMap((start, i) => readRow(leaves.slice(start.index, starts[i + 1]?.index), starts[i + 1], name, meter));
  meter.end();
  for (const row of rows) row.width = meter.widths[row.line];
  return rows;
}

// Measures what is from one wrap to the next. Returns a row, or nothing if it is not one.
function readRow([start, ...rest]: Boundary[], next: Boundary | undefined, name: string, meter: LineMeter): Row[] {
  const { owner } = start;
  writeBoundary(start, owner.settings, meter);
  const { line } = meter;
  writeBoundaryText(start, meter);
  const rows: Row[] = [];
  for (const boundary of rest) {
    writeBoundary(boundary, owner.settings, meter);
    if (isCellOf(owner, boundary, name)) rows.push({ owner, line, width: 0, boundary, column: meter.width });
    writeBoundaryText(boundary, meter);
  }
  const staysInside = meter.line === line && (!next || next.owner === owner);
  return staysInside && rows.length === 1 ? rows : [];
}

function isCellOf(owner: LaidOutBlock, boundary: Boundary, name: string): boolean {
  if (boundary.style.alignTo !== name || hasComments(boundary)) return false;
  let block: LaidOutBlock | null = boundary.owner;
  while (block && !block.style.columns?.[name]) block = block.parent;
  return block === owner;
}

function padRun(run: Row[], name: string, width: number) {
  const { maxPadding = Infinity } = run[0].owner.style.columns![name];
  const columns = run.map(row => row.column);
  const narrowest = columns.reduce((a, b) => Math.min(a, b));
  const widest = columns.reduce((a, b) => b - narrowest <= maxPadding ? Math.max(a, b) : a, narrowest);
  for (const { boundary, column, width: rowWidth } of run) {
    const padding = widest - column;
    if (padding > 0 && rowWidth + padding <= width) boundary.space += ' '.repeat(padding);
  }
}

// Formatting the output again would preserve some of its wraps, which can make
// other wraps unnecessary. Settle that now, so that a second run is a no-op.
// Returns whether starting again from the fixed wraps could change anything.
function settlePreserved(leaves: Boundary[]): boolean {
  const preserved = leaves.filter(isNewlyPreserved);
  for (const boundary of preserved) {
    if (boundary.style.preserveNewlines === 'always') boundary.fixed = true;
    else boundary.followsWraps = true;
  }
  return preserved.length > 0 && leaves.some(boundary => boundary.chosen && !boundary.fixed);
}

function isNewlyPreserved({ wrapped, fixed, followsWraps, style: { preserveNewlines } }: Boundary): boolean {
  return wrapped && !fixed && (preserveNewlines === 'always' || (preserveNewlines === 'ifWrapped' && !followsWraps));
}

// Goes back to only the fixed wraps.
function undoWraps(leaves: Boundary[], owners: LaidOutBlock[]) {
  for (const owner of owners) {
    owner.isIndented = owner.style.alwaysIndent ?? false;
    // A block can count as wrapped without a wrap of its own: see wrappedBubbles.
    for (let block: LaidOutBlock | null = owner; block?.hasWrap; block = block.parent) {
      block.isWrapped = block.hasWrap = false;
    }
  }
  for (const boundary of leaves) {
    boundary.wrapped = boundary.chosen = false;
    if (boundary.fixed) wrapBoundary(boundary);
  }
}

// Wraps boundaries until every line fits, or has no boundary left that may wrap.
function fit(leaves: Boundary[], settings: Settings) {
  let start = 0;
  for (;;) {
    const fitter = new Fitter(settings);
    write(leaves, start, settings, fitter);
    if (!fitter.choice) return;
    const choice = firstToWrap(fitter.choice);
    choice.chosen = true;
    // Lines before the changed block are already done, so go back no further
    // than the line it starts on.
    const changed = wrapChoice(choice);
    start = changed ? changed.firstLeaf : choice.index - 1;
    while (start > 0 && !leaves[start].wrapped) start--;
  }
}

// If wrapping the choice would also wrap a boundary before it, that one comes first: it
// moves the text of the line, so the best place to wrap what is left may be another one.
function firstToWrap(choice: Boundary): Boundary {
  let first = choice;
  let block: LaidOutBlock | null = countsAsWrap(choice) ? choice.owner : null;
  while (block && !block.isWrapped) {
    const follower = block.boundaries.find(boundary => boundary.followsWraps && !boundary.forbidden && countsAsWrap(boundary));
    if (follower && follower.index < first.index) first = follower;
    block = block.style.wrappedBubbles ? block.parent : null;
  }
  return first;
}

// Returns the outermost block that this changed beyond the boundary itself, if any.
// Mostly that can only be its owner: the indent, and the boundaries that wrap together.
function wrapChoice(choice: Boundary): LaidOutBlock | null {
  const { owner } = choice;
  const { isWrapped: wasWrapped, hasWrap: hadWrap, isIndented: wasIndented } = owner;
  wrapBoundary(choice);
  const mayHaveFollowers = !wasWrapped || !hadWrap || choice.style.wrapFollows === 'group';
  const outermost = mayHaveFollowers ? wrapTogether(owner) : null;
  return outermost ?? (owner.isIndented !== wasIndented ? owner : null);
}

// Wraps the boundaries that follow from others in a block having wrapped, there and
// further out. Returns the outermost block where it wrapped more, if any.
function wrapTogether(owner: LaidOutBlock): LaidOutBlock | null {
  if (!owner.hasWrap) return null;
  let outermost = owner.wrapFollowers() ? owner : null;
  if (!owner.features.outerEffects) return outermost;
  for (let block = owner; block.parent; block = block.parent) {
    // If this is not news to the parent, then nor is it to any block further out.
    if (!block.parent.noteInnerWrap(block)) break;
    if (block.parent.wrapFollowers()) outermost = block.parent;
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
  candidate(boundary: Boundary): void; // see isCandidate
  alignment(block: LaidOutBlock, space: number): void; // after this much more space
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
  candidate() {}
  alignment() {}

  private indentText(columns: number): string {
    const { indent, indentText, baseIndent = '' } = this.settings;
    if (indentText === undefined || !indent) return baseIndent + ' '.repeat(columns);
    return baseIndent + indentText.repeat(Math.floor(columns / indent)) + ' '.repeat(columns % indent);
  }
}

// Finds the first line that is too long and picks the next boundary to wrap in it.
class Fitter implements Sink {
  choice: Boundary | undefined;
  done = false;
  private settings: Settings;
  private width = 0; // without a trailing end-of-line comment
  private candidates: { boundary: Boundary; column: number }[] = [];
  private shallowest: LaidOutBlock | undefined; // owner among the candidates
  private fallback: Boundary | undefined; // used if there are no candidates
  private isSettled = false; // later boundaries on this line cannot change the choice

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
    // Past the limit, a later boundary can only win by belonging to a block further
    // out. Without this check, wrapping one very long line would take time
    // proportional to the square of its length.
    if (this.width > this.settings.width && this.isSettled) this.end();
  }

  lineComment() {}

  // The printer needs the same columns, and by then they are all known.
  alignment(block: LaidOutBlock, space: number) {
    block.alignTo(Math.max(this.width + space - (this.settings.baseIndent?.length ?? 0), 0));
  }

  candidate(boundary: Boundary) {
    const { width, wrapOrder } = this.settings;
    const chosen = this.shallowest;
    if (isLastResort(boundary, width)) {
      this.fallback = this.fallback ?? boundary;
      return;
    }
    if (chosen && this.isUnrelated(boundary, chosen)) return;
    this.candidates.push({ boundary, column: this.width });
    if (chosen && boundary.owner.depth >= chosen.depth) return;
    this.shallowest = boundary.owner;
    this.isSettled = wrapOrder === 'lastFit' || !boundary.owner.hasOuterWrapAfter();
  }

  // Past the limit, wrapping an unrelated block would not shorten the part that
  // is too long.
  private isUnrelated(boundary: Boundary, chosen: LaidOutBlock): boolean {
    const { width, wrapOrder } = this.settings;
    return wrapOrder === 'outermost' && this.width > width && !chosen.isInside(boundary.owner);
  }

  end() {
    const { width, wrapOrder } = this.settings;
    if (this.done || this.width <= width) return;
    let candidates = this.candidates;
    if (!candidates.length) {
      this.choice = this.fallback;
      this.done = this.choice !== undefined;
      return;
    }
    if (wrapOrder === 'outermost') {
      let depth = Infinity;
      for (const { boundary } of candidates) depth = Math.min(depth, boundary.owner.depth);
      candidates = candidates.filter(c => c.boundary.owner.depth === depth);
    }
    this.choice = (candidates.filter(c => c.column <= width).pop() ?? candidates[0]).boundary;
    this.done = true;
  }
}

// Measures each line as the Fitter does.
class LineMeter implements Sink {
  done = false;
  line = 0;
  width: number; // of the line so far
  widths: number[] = []; // of the lines before it
  private settings: Settings;

  constructor(settings: Settings) {
    this.settings = settings;
    this.width = indentWidth(0, settings);
  }

  newline(indent: Indent) {
    this.end();
    this.line++;
    this.width = indent === -1 ? 0 : indentWidth(indent, this.settings);
  }

  text(text: string) { this.width += text.length; }
  lineComment() {}
  candidate() {}
  alignment() {}
  end() { this.widths.push(this.width); }
}

// Whether to wrap the boundary only if there is nothing else to wrap.
function isLastResort(boundary: Boundary, width: number): boolean {
  return boundary.style.wrap === 'ifNothingElse' || (boundary.style.onlyIfNextFits && !nextFits(boundary, width));
}

function indentWidth(indent: Indent, settings: Settings): number {
  return typeof indent === 'string' ? indent.length : indent + (settings.baseIndent?.length ?? 0);
}

// Whether the child after the boundary would fit on one line if the boundary wrapped, along
// with anything that has to stay on the line with it, such as `;`.
function nextFits(boundary: Boundary, width: number): boolean {
  const { owner, index } = boundary;
  const { leaves } = owner;
  let column = widthOfIndentIfWrapped(boundary);
  for (let i = index; i < leaves.length && column <= width; i++) {
    const { space, wrapped } = leaves[i];
    if (i > index) {
      const isInside = leaves[i].owner.depth > owner.depth;
      if (wrapped) return !isInside;
      if (!isInside && isCandidate(leaves[i])) return true;
      column += space.length;
    }
    column += widthOnOneLine(leaves[i]);
  }
  return column <= width;
}

function widthOfIndentIfWrapped(boundary: Boundary): number {
  const { owner } = boundary;
  const wasIndented = owner.isIndented;
  if (indents(boundary)) owner.isIndented = true;
  owner.root.indentVersion++;
  const width = indentWidth(lineIndent(boundary), owner.settings);
  owner.isIndented = wasIndented;
  owner.root.indentVersion++;
  return width;
}

// Of the comments and text after the boundary. Infinity if the text has a newline.
function widthOnOneLine({ next, text }: Boundary): number {
  if (text.includes('\n')) return Infinity;
  let width = text.length;
  for (const comment of next.commentsBefore ?? []) if (!comment.toEndOfLine) width += comment.text.length + 1;
  return width;
}

function lineIndent(boundary: Boundary): Indent {
  if (boundary.next.sourceIndent !== undefined) return boundary.next.sourceIndent;
  return boundary.role === 'close' || boundary.style.indentWrapped === 'never' ? boundary.owner.outerIndent : boundary.owner.innerIndent;
}

// Writes out the text and the boundaries, from the given leaf on.
function write(leaves: Boundary[], start: number, settings: Settings, sink: Sink) {
  for (let index = start; index < leaves.length && !sink.done; index++) {
    writeBoundary(leaves[index], settings, sink);
    writeBoundaryText(leaves[index], sink);
  }
  sink.end?.();
}

// Everything up to the text after the boundary.
function writeBoundary(boundary: Boundary, settings: Settings, sink: Sink) {
  const comments = boundary.next.commentsBefore;
  if (comments?.length) writeWithComments(boundary, comments, settings, sink);
  else writeWithoutComments(boundary, settings, sink);
}

// The usual case, kept fast.
function writeWithoutComments(boundary: Boundary, settings: Settings, sink: Sink) {
  if (boundary.wrapped) {
    writeNewlines(boundary, boundary.next, true, lineIndent(boundary), settings, sink);
  } else {
    if (isCandidate(boundary)) sink.candidate(boundary);
    if (boundary.index > 0) sink.text(isEndOfInput(boundary) ? '' : boundary.space);
  }
}

function writeWithComments(boundary: Boundary, comments: Comment[], settings: Settings, sink: Sink) {
  const last = comments.length;
  const newlines = newlinePositions(boundary, comments);
  const candidate = isCandidate(boundary) ? optionalPosition(boundary, comments) : -1;
  const writePosition = (i: number, piece: Comment | Token, indent: Indent) => {
    if (i === candidate) sink.candidate(boundary);
    if (newlines.includes(i)) writeNewlines(boundary, piece, i === newlines[0], indent, settings, sink);
    else if (boundary.index > 0 || i > 0) sink.text(spacing(boundary, comments, i));
  };
  comments.forEach((comment, i) => {
    const indent = comment.sourceIndent ?? boundary.owner.innerIndent;
    writePosition(i, comment, indent);
    if (comment.toEndOfLine) sink.lineComment(comment.text);
    else writeText(comment.text, comment.alignLines ? indent : -1, sink);
  });
  writePosition(last, boundary.next, lineIndent(boundary));
}

function writeBoundaryText({ text, alignments }: Boundary, sink: Sink) {
  if (!alignments) return writeText(text, -1, sink);
  let written = 0;
  for (const { block, offset } of alignments) {
    writeText(text.slice(written, offset), -1, sink);
    sink.alignment(block, Math.max(offset - text.length, 0));
    written = offset;
  }
  writeText(text.slice(written), -1, sink);
}

// The indent is for further lines of the text.
function writeText(text: string, indent: Indent, sink: Sink) {
  if (!text.includes('\n')) return sink.text(text);
  text.split('\n').forEach((part, i) => {
    if (i > 0) sink.newline(indent);
    sink.text(part);
  });
}

// Starts a new line for a piece at the boundary, after any blank lines.
function writeNewlines(boundary: Boundary, piece: Comment | Token, isFirst: boolean, indent: Indent, settings: Settings, sink: Sink) {
  const { preserveNewlines, blankLines } = boundary.style;
  let count = preserveNewlines !== 'never' ? Math.min((piece.newlinesBefore ?? 0) - 1, settings.maxBlankLines) : 0;
  if (isFirst) count = Math.max(count, blankLines);
  for (; count > 0; count--) sink.newline(settings.indentBlankLines ? boundary.owner.innerIndent : 0);
  sink.newline(indent);
}

// Before a piece at the boundary that does not start a line.
function spacing(boundary: Boundary, comments: Comment[], i: number): string {
  if (i === comments.length) return spaceAfterComments(boundary);
  const { toEndOfLine, spaceBefore } = comments[i];
  return i === 0 && boundary.afterOpen && !toEndOfLine && spaceBefore !== 'require' ? boundary.space : ' ';
}

function spaceAfterComments(boundary: Boundary): string {
  if (isEndOfInput(boundary)) return '';
  return boundary.role ? boundary.space : ' ';
}

// Which pieces at a boundary (its comments, then its token) start a new line.
function newlinePositions(boundary: Boundary, comments: Comment[]): number[] {
  const positions: number[] = [];
  for (let i = 0; i <= comments.length; i++) {
    if (followsLineComment(boundary, comments, i) || keepsNewline(boundary, comments, i)) positions.push(i);
  }
  if (boundary.wrapped && !positions.length) positions.push(optionalPosition(boundary, comments));
  return positions;
}

// Beats 'forbid': without a newline, the comment would swallow the code.
function followsLineComment(boundary: Boundary, comments: Comment[], i: number): boolean {
  return i > 0 && !!comments[i - 1].toEndOfLine && !(i === comments.length && isEndOfInput(boundary));
}

// Whether a piece at the boundary stays on a new line because it was on one.
function keepsNewline(boundary: Boundary, comments: Comment[], i: number): boolean {
  const isToken = i === comments.length;
  const hadNewline = !!(isToken ? boundary.next : comments[i]).newlinesBefore;
  if (boundary.index === 0) return hadNewline && i > 0 && !(isToken && isEndOfInput(boundary));
  if (boundary.forbidden) return false;
  return isToken ? hadNewline && boundary.wrapped : hasOwnLine(boundary, comments, i);
}

// In `/* c */ b` the comment belongs to `b`, even at the start of a line. It has
// its own line only if a newline follows it, or it is on a new line after
// another comment.
function hasOwnLine(boundary: Boundary, comments: Comment[], i: number): boolean {
  if (!comments[i].newlinesBefore) return false;
  return i > 0 || isEndOfInput(boundary) || comments.some(c => c.toEndOfLine) ||
    [...comments.slice(1), boundary.next].some(piece => piece.newlinesBefore);
}

// Whether comments with a line of their own come first, and then a separator or closing token.
function startsWithOwnLine(boundary: Boundary): boolean {
  const { next: { commentsBefore }, role } = boundary;
  return !!commentsBefore?.length && (role === 'separator' || role === 'close') && !boundary.forbidden && hasOwnLine(boundary, commentsBefore, 0);
}

// Where a newline goes if nothing in the source decides it. A comment stays
// with whatever it was next to, but never moves away from the item it follows
// to join a separator or closing token.
function optionalPosition(boundary: Boundary, comments: Comment[]): number {
  return boundary.next.newlinesBefore || boundary.role ? comments.length : 0;
}

// Whether the comments wrap the boundary, whatever the style says.
function commentsWrap(boundary: Boundary): boolean {
  const comments = boundary.next.commentsBefore;
  if (!comments) return false;
  return comments.some((_, i) => followsLineComment(boundary, comments, i + 1) ||
    (!boundary.forbidden && hasOwnLine(boundary, comments, i)));
}

// Adapters can end the input with an empty closing token to hold comments.
function isEndOfInput(boundary: Boundary): boolean {
  return (boundary.role === 'close' || boundary.index === 0) && !boundary.owner.parent && boundary.next.text === '';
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

function firstToken(node: Node): Token {
  while (isBlock(node)) node = node.children[0];
  return node;
}

// Leaves out blocks with no tokens in them, so that every other block has a first token.
function withoutEmptyBlocks(root: Block): Block {
  const blocks = [root];
  for (const block of blocks) for (const child of block.children) if (isBlock(child)) blocks.push(child);
  if (blocks.every(block => block.children.length)) return root;
  const kept = new Map<Node, Node | null>();
  for (const block of blocks.reverse()) { // the blocks inside it come first
    const children = block.children.map(child => isBlock(child) ? kept.get(child)! : child).filter(child => child);
    kept.set(block, children.length ? { ...block, children } : null);
  }
  return kept.get(root) as Block | null ?? { ...root, children: [{ text: '' }] };
}

// What the node, and anything at that edge of it, says about wrapping there.
const REQUIRE = 1;
const FORBID = 2;

function wrapsBefore(node: Node): number {
  let found = 0;
  for (;;) {
    found |= toFlag(node.wrapBefore);
    if (!isBlock(node)) return found;
    node = node.children[0];
  }
}

function wrapsAfter(node: Node): number {
  let found = 0;
  for (;;) {
    found |= toFlag(node.wrapAfter);
    if (!isBlock(node)) return found;
    node = node.children[node.children.length - 1];
  }
}

function toFlag(allowed: Allowed | undefined): number {
  return allowed === 'require' ? REQUIRE : allowed === 'forbid' ? FORBID : 0;
}
