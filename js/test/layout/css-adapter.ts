// Builds a layout tree from CSS (and simple Less and Sass), and turns
// js-beautify's CSS options into layout settings. A trial.
import type { Block, BlockStyle, Comment, Node, Settings, Token } from '../../src/layout/index.ts';
import { createRequire } from 'node:module';

const { Tokenizer, TOKEN } = createRequire(import.meta.url)('../../src/css/tokenizer.js');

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
}

// The last token of what has to stay in one piece: an interpolation such as
// `#{$a}`, which prints as it is, or an operator such as `>=`.
function lastOfPiece(token: CssToken): CssToken {
  if (token.type === TOKEN.INTERPOLATION_OPEN) return token.closed ?? token;
  const { next } = token;
  const isOperator = next?.text && !next.full_whitespace_before && /^([~|^$*<>=!]=|=<)$/.test(token.text + next.text);
  return isOperator ? next : token;
}

// A string without its last quote ends with its line, and so does an unclosed url.
function isUnfinished({ type, text, previous, next }: CssToken): boolean {
  if (next!.type === TOKEN.EOF) return false;
  if (type === TOKEN.STRING) return !/^(["'])(?:\\[^]|(?!\1)[^\\])*\1$/.test(text);
  return type === TOKEN.WORD && next!.type !== TOKEN.PAREN_CLOSE && previous.type === TOKEN.PAREN_OPEN &&
    !previous.full_whitespace_before && previous.previous.text.toLowerCase() === 'url';
}

// The end of the input is an empty token, which holds any comments before it.
export function tokenizeCss(source: string): Token[] {
  const tokens: Token[] = [];
  let commentsBefore: Comment[] = [];
  let token: CssToken | null = new Tokenizer(source).tokenize().next();
  while (token) {
    const { type } = token;
    const newlinesBefore = type === TOKEN.EOF ? 0 : token.newlines;
    const spaceBefore = token.full_whitespace_before ? 'prefer' : 'avoid';
    const last = lastOfPiece(token);
    let { text } = token;
    while (token !== last) {
      token = token.next!;
      text += token.full_whitespace_before + token.text;
    }
    if (type === TOKEN.COMMENT || type === TOKEN.BLOCK_COMMENT) {
      commentsBefore.push({ text: text.trimEnd(), newlinesBefore, toEndOfLine: type === TOKEN.COMMENT });
    } else {
      tokens.push({ text, newlinesBefore, spaceBefore, commentsBefore, wrapAfter: type !== TOKEN.EOF && isUnfinished(token) ? 'require' : undefined });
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

export function parseCss(source: string): Block {
  const tokens = tokenizeCss(source);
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

  function statements(): Node[] {
    const nodes: Node[] = [];
    while (!at('}', '')) nodes.push(statement());
    return nodes;
  }

  // Looks ahead to see whether this ends with a block or a semicolon.
  function opensBlock(): boolean {
    let depth = 0;
    for (let n = i; tokens[n].text; n++) {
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
    while (!at('{', '}', ';', '')) {
      const { text } = tokens[i];
      if (text === ')' && context === 'item') break;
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
        const isSpaced = tokens[i].spaceBefore === 'prefer' || text === '!' || isDefault;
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
  'align_columns',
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
    separators: { combinator: { space: { before: combinator, after: combinator } } },
  };
  const align = options.align_columns === 'values';
  const columns: BlockStyle['columns'] = align ? { value: { maxPadding: 16 } } : {};
  const declaration: BlockStyle = align ? { ...run, separators: { ...run.separators, colon: { alignTo: { after: 'value' }, space: { after: 'always' }, preserveNewlines: { after: 'always' } } } } : run;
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
      rule: {
        wrap: { before: 'always', after: 'always' },
        preserveNewlines: { before: 'always', after: 'always' },
        blankLines: { before: blankLines, after: blankLines },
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
