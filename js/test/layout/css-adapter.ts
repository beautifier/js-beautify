// Builds a layout tree from CSS (and simple Less and Sass), and turns
// js-beautify's CSS options into layout settings. A trial.
import type { Block, BlockStyle, Comment, Node, Settings, Token } from '../../src/layout/index.ts';
import type { TaggedToken } from './css-tags.ts';
import { createRequire } from 'node:module';
import { placeTags } from './css-tags.ts';

const require = createRequire(import.meta.url);
const { Tokenizer, TOKEN } = require('../../src/css/tokenizer.js');
const { is_tag_of } = require('../../src/layout/sections.js');
const { Tokenizer: TagTokenizer } = require('../../src/css/layout_tokenizer.js');

export type JsbOptions = Record<string, unknown>;

// What the tokenizer makes; only the parts used here.
interface CssToken {
  type: string;
  text: string;
  newlines: number;
  full_whitespace_before: string;
  previous: CssToken;
  next: CssToken | null;
  closed: CssToken | null;
  tag?: TaggedToken['tag'];
  is_tag?: boolean; // undefined for ordinary CSS, and false for a value
}

// The last token of what has to stay in one piece: an interpolation such as
// `#{$a}`, which prints as it is, or an operator such as `>=`.
function lastOfPiece(token: CssToken): CssToken {
  if (token.type === TOKEN.INTERPOLATION_OPEN) return token.closed ?? token;
  const { next } = token;
  const isOperator = next?.text && next.is_tag === undefined && !next.full_whitespace_before && /^([~|^$*<>=!]=|=<)$/.test(token.text + next.text);
  return isOperator ? next : token;
}

// A string without its last quote ends with its line, and so does an unclosed url.
function isUnfinished({ type, text, previous, next }: CssToken): boolean {
  if (next!.type === TOKEN.EOF) return false;
  // A tag in it may have quotes of its own.
  if (type === TOKEN.STRING) return !/^(["'])(?:\\[^]|(?!\1)[^\\])*\1$/.test(text.replace(/{{.*?}}|{%.*?%}|{#.*?#}|<%.*?%>|<\?.*?\?>/g, ''));
  return type === TOKEN.WORD && next!.type !== TOKEN.PAREN_CLOSE && previous.type === TOKEN.PAREN_OPEN &&
    !previous.full_whitespace_before && previous.previous.text.toLowerCase() === 'url';
}

const commentTypes = new Set([TOKEN.COMMENT, TOKEN.BLOCK_COMMENT]);

// The templating languages whose tags are read.
const languagesOf = (templating: string[]) => templating.filter(name => ['django', 'erb', 'handlebars', 'php'].includes(name));

// The end of the input is an empty token, which holds any comments before it.
export function tokenizeCss(source: string, templating: string[] = []): TaggedToken[] {
  const languages = languagesOf(templating);
  const tokens: TaggedToken[] = [];
  let end = 0;
  let commentsBefore: Comment[] = [];
  const tokenizer = languages.length ? new TagTokenizer(source, languages) : new Tokenizer(source);
  let token: CssToken | null = tokenizer.tokenize().next();
  while (token) {
    const { type, tag, is_tag: isTag } = token;
    const start = end;
    const textStart = start + token.full_whitespace_before.length;
    const newlinesBefore = type === TOKEN.EOF ? 0 : token.newlines;
    const spaceBefore = token.full_whitespace_before ? 'prefer' : 'avoid';
    const last = lastOfPiece(token);
    let { text } = token;
    while (token !== last) {
      token = token.next!;
      text += token.full_whitespace_before + token.text;
    }
    end = textStart + text.length;
    if (commentTypes.has(type)) {
      commentsBefore.push({ text: text.trimEnd(), newlinesBefore, toEndOfLine: type === TOKEN.COMMENT });
    } else {
      tokens.push({ text, newlinesBefore, spaceBefore, commentsBefore, wrapAfter: type !== TOKEN.EOF && isUnfinished(token) ? 'require' : undefined, tag, isTag: !!isTag, isValue: isTag === false, start, textStart, end });
      commentsBefore = [];
    }
    token = token.next;
  }
  return tokens;
}

// These get no space on either side.
const attributeOperators = new Set(['=', '~=', '|=', '^=', '$=', '*=']);

// At-rules whose block holds more rules, so their prelude is like a selector.
const nestedAtRules = new Set(['@page', '@font-face', '@keyframes', '@media', '@supports', '@document']);
const conditional = new Set(['@media', '@supports', '@document']);

export function parseCss(source: string, templating: string[] = []): Block {
  const found = tokenizeCss(source, templating);
  const tokens = languagesOf(templating).length ? placeTags(found, source) : found;
  let i = 0;

  // js-beautify gives every block comment its own line, and any comment that
  // follows a brace.
  tokens.forEach((token, t) => {
    const pieces = [...token.commentsBefore!, token];
    pieces.forEach((piece, n) => {
      const isBlock = (p: Comment | Token | undefined) => p && p !== token && !(p as Comment).toEndOfLine;
      const followsBrace = n === 0 && piece !== token && ['{', '}'].includes(tokens[t - 1]?.text);
      if (isBlock(piece) || followsBrace || (isBlock(pieces[n - 1]) && token.text)) piece.newlinesBefore ||= 1;
    });
  });

  const at = (...texts: string[]) => texts.includes(tokens[i].text);
  const take = (extra: Partial<Token> = {}): Token => ({ ...tokens[i++], ...extra });

  // Up to the end of the block, or of the branch of a section.
  function statements(): Node[] {
    const nodes: Node[] = [];
    while (!at('}', '') && !atSectionEnd()) {
      const follows = isTagAlone(nodes[nodes.length - 1]);
      const node = tokens[i].place ? placedTag() : statement();
      if (follows && node.kind === 'rule') node.kind = 'ruleAfterTag';
      nodes.push(node);
    }
    return nodes;
  }

  function atSectionEnd(): boolean {
    const { place, tag } = tokens[i];
    return place === 'section' && tag!.kind !== 'open';
  }

  const isTagAlone = (node?: Node) => node?.kind === 'tag';

  function placedTag(): Node {
    return tokens[i].place === 'section' ? section() : { kind: 'tag', children: [loneTag()] };
  }

  // It stays beside the code that it was beside, but not beside what starts a block.
  function loneTag(): Token {
    const { newlinesBefore, commentsBefore } = tokens[i];
    const isFirst = i === 0 || tokens[i - 1].text === '{' || (tokens[i - 1].place === 'section' && tokens[i - 1].tag!.kind !== 'close');
    const isBeside = !isFirst && !newlinesBefore && !commentsBefore!.length;
    return take({ wrapBefore: isBeside ? 'forbid' : undefined });
  }

  function section(): Block {
    const opener = tokens[i].tag;
    const isOwn = () => atSectionEnd() && is_tag_of(opener, tokens[i].tag); // and not of a section around it
    const children: Node[] = [take({ role: 'open' }), ...statements()];
    while (isOwn() && tokens[i].tag!.kind === 'middle') {
      children.push(take({ role: 'separator', kind: 'section.middle' }), ...statements());
    }
    if (isOwn()) children.push(take({ role: 'close' }));
    return { kind: children.some(isRule) ? 'section.rules' : 'section', children };
  }

  const isRule = ({ kind }: Node) => ['rule', 'ruleAfterTag', 'conditionalRule', 'section.rules', 'kept'].includes(kind!);

  // Looks ahead to see whether this ends with a block or a semicolon.
  function opensBlock(): boolean {
    let depth = 0;
    for (let n = i; tokens[n].text && !tokens[n].place && !tokens[n].isKept; n++) {
      const { text } = tokens[n];
      if (text === '(') depth++;
      if (text === ')') depth = Math.max(depth - 1, 0);
      if (depth > 0) continue;
      if (text === '{') return true;
      if (text === ';' || text === '}') return false;
    }
    return false;
  }

  function statement(): Node {
    const first = tokens[i].text;
    if (tokens[i].isKept) return { kind: 'kept', children: [take()] };
    if (opensBlock()) {
      const isAtRule = first.startsWith('@') && !nestedAtRules.has(first);
      const kind = conditional.has(first) ? 'conditionalRule' : 'rule';
      const prelude = run(isAtRule ? 'atPrelude' : 'selectors');
      return { kind, children: [...(prelude.length ? [{ kind: isAtRule ? 'atPrelude' : 'selectors', children: prelude }] : []), ...(at('{') ? [block()] : [])] };
    }
    const isDeclaration = !first.startsWith('@') || tokens[i + 1].text === ':';
    const isGrid = ['grid-template', 'grid-template-areas'].includes(first);
    const children = run(isDeclaration ? 'declaration' : 'atPrelude');
    if (at(';')) children.push(take({ spaceBefore: 'avoid', wrapBefore: tokens[i - 1]?.wrapAfter ? undefined : 'forbid' }));
    return { kind: isGrid ? 'gridDeclaration' : isDeclaration ? 'declaration' : 'atPrelude', children };
  }

  function block(): Block {
    const children: Node[] = [take({ role: 'open' }), ...statements()];
    if (at('}')) children.push(take({ role: 'close', spaceBefore: 'avoid' }));
    return { kind: 'block', children };
  }

  function run(context: 'selectors' | 'atPrelude' | 'declaration' | 'item'): Node[] {
    const nodes: Node[] = [];
    let inValue = false;
    let glued = false;
    while (!at('{', '}', ';', '') && !tokens[i].place && !tokens[i].isKept) {
      const { text } = tokens[i];
      if (text === ')' && context === 'item') break;
      if (tokens[i].isTag) {
        const follows = (nodes[nodes.length - 1] as Token)?.kind === 'colon';
        nodes.push(take({ role: 'separator', kind: 'tag', ...(follows && { spaceBefore: 'prefer' }) }));
        glued = false;
        continue;
      }
      if (text === ',') {
        if (context === 'item') break;
        nodes.push(take({ role: 'separator', kind: 'comma' }));
        glued = false;
      } else if (text === ':' && context === 'declaration' && !inValue && tokens[i - 1]?.text !== '&') {
        nodes.push(take({ role: 'separator', kind: 'colon' }));
        inValue = true;
      } else if (['>', '+', '~'].includes(text) && context !== 'item' && !inValue) {
        nodes.push(take({ role: 'separator', kind: 'combinator' }));
      } else if (attributeOperators.has(text)) {
        nodes.push(take({ spaceBefore: 'avoid' }));
        glued = true;
      } else {
        // `@name: value` as a parameter
        const isDefault = context === 'item' && nodes.length === 2 && (nodes[1] as Token).text === ':' &&
          (nodes[0] as Token).text?.startsWith('@');
        const isSpaced = tokens[i].spaceBefore === 'prefer' || (text === '!' && !tokens[i - 1]?.isTag) || isDefault;
        const spaceBefore = isSpaced && !glued ? 'prefer' : 'avoid';
        // A Sass map: `$name: (key: value, ...)`
        const isMap = inValue && nodes.length === 2 && (nodes[0] as Token).text?.startsWith('$');
        if (text === '(') nodes.push(parens(spaceBefore, isMap ? 'map' : 'parens'));
        else nodes.push(take({ spaceBefore }));
        glued = false;
      }
    }
    return nodes;
  }

  function parens(spaceBefore: Token['spaceBefore'], kind: string): Block {
    const children: Node[] = [take({ role: 'open', spaceBefore })];
    while (!at(')', '}', '')) {
      if (at('{')) children.push(block()); // a Less detached ruleset
      const item = run('item');
      if (item.length) children.push({ kind: 'item', children: item });
      if (at(',', ';')) children.push(take({ role: 'separator' }));
    }
    if (at(')')) children.push(take({ role: 'close', spaceBefore: 'avoid' }));
    return { kind, children };
  }

  const children = statements();
  while (tokens[i].text) { // a stray `}`
    children.push(take(), ...statements());
  }
  children.push(take({ role: 'close', spaceBefore: 'avoid' }));
  return { kind: 'root', children };
}

const supported = new Set([
  'indent_size', 'selector_separator_newline', 'newline_between_rules', 'preserve_newlines', 'max_preserve_newlines',
  'space_around_combinator', 'space_around_selector_separator', 'brace_style', 'end_with_newline', 'selector_separator',
  'keep_array_indentation', // only affects JavaScript
  'align_columns', 'templating',
]);

export function cssSettingsFor(options: JsbOptions): Settings | undefined {
  if (Object.keys(options).some(key => !supported.has(key))) return undefined;
  const isOn = (key: string, byDefault: boolean) => (options[key] ?? byDefault) === true;
  const max = isOn('preserve_newlines', true) ? Number(options.max_preserve_newlines ?? Infinity) : 0;
  const blankLines = isOn('newline_between_rules', true) ? 1 : 0;
  const combinator = isOn('space_around_combinator', false) || isOn('space_around_selector_separator', false) ? 'always' : 'never';

  const separatorNewline = isOn('selector_separator_newline', true) ? 'always' : 'never';
  // Most tokens ask for a space where the source has one. Only `between` keeps those.
  const bracket = { afterOpen: 'never', beforeSeparator: 'never' } as const;
  // No newlines but those of the source, after a comma or colon.
  const run: BlockStyle = {
    space: { ...bracket, afterSeparator: 'always' },
    preserveNewlines: { afterSeparator: 'always' },
    separators: {
      combinator: { space: { before: combinator, after: combinator } },
      tag: { preserveNewlines: { before: 'always', after: 'always' }, indentWrapped: { before: 'never', after: 'never' } }, // see css-tags.ts
    },
  };
  const align = options.align_columns === 'values';
  const columns: BlockStyle['columns'] = align ? { value: { maxPadding: 16 } } : {};
  const declaration: BlockStyle = align ? { ...run, separators: { ...run.separators, colon: { alignTo: { after: 'value' }, space: { after: 'always' }, preserveNewlines: { after: 'always' } } } } : run;
  const apart = (count: number): BlockStyle => ({
    wrap: { before: 'always', after: 'always' },
    preserveNewlines: { before: 'always', after: 'always' },
    blankLines: { before: count, after: count },
  });
  const rule = apart(blankLines);
  // Of templating tags, around rules or declarations.
  const section: BlockStyle = {
    columns,
    wrap: { afterOpen: 'always', between: 'always', beforeClose: 'always' },
    preserveNewlines: { empty: 'always', afterOpen: 'always', between: 'always', beforeClose: 'always' },
    separators: {
      'section.middle': { wrap: { before: 'always', after: 'always' }, preserveNewlines: { before: 'always', after: 'always' }, indentWrapped: { before: 'never' } },
    },
  };
  return {
    width: Infinity,
    indent: Number(options.indent_size ?? 4),
    maxBlankLines: Math.max(max - 1, 0),
    wrapOrder: 'lastFit',
    styles: {
      root: {
        columns,
        wrap: { between: 'always', beforeClose: options.end_with_newline ? 'always' : 'never' },
        preserveNewlines: { between: 'always', beforeClose: 'always' },
      },
      rule,
      ruleAfterTag: { ...rule, blankLines: { after: blankLines } },
      kept: rule,
      tag: { wrap: { before: 'always', after: 'always' }, preserveNewlines: { before: 'always', after: 'always' } },
      section,
      'section.rules': {
        ...section,
        wrap: { ...section.wrap, ...rule.wrap },
        preserveNewlines: { ...section.preserveNewlines, ...rule.preserveNewlines },
        blankLines: rule.blankLines,
      },
      conditionalRule: { wrap: { after: 'always' }, preserveNewlines: { after: 'always' }, blankLines: { after: blankLines } },
      block: {
        columns,
        wrap: { before: options.brace_style === 'expand' ? 'always' : 'never', afterOpen: 'always', between: 'always', beforeClose: 'always' },
        space: { before: 'always' },
        preserveNewlines: { afterOpen: 'always', between: 'always', beforeClose: 'always' },
        indentWrapped: { before: 'never' },
      },
      selectors: { ...run, wrap: { afterSeparator: separatorNewline }, indentWrapped: { afterSeparator: 'never' } },
      atPrelude: run,
      declaration,
      gridDeclaration: { ...declaration, preserveNewlines: { afterSeparator: 'always', between: 'always' } },
      parens: run,
      map: separatorNewline === 'always' ? {
        wrap: { afterOpen: 'always', afterSeparator: 'always', beforeClose: 'always' },
        space: bracket,
        preserveNewlines: { afterOpen: 'always', afterSeparator: 'always', beforeClose: 'always' },
      } : run,
    },
  };
}
