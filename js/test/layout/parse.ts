import type { Block, Comment, Node, Token } from '../../src/layout/index.ts';

const brackets: Record<string, string> = { '(': 'call', '{': 'object', '[': 'array' };
const operators = [['||'], ['&&'], ['+', '-'], ['*', '/']]; // loosest first

// Just enough JS-like syntax for the tests. Not a real parser.
export function parse(source: string, keepIndent = false): Block {
  const scanned = scan(source, keepIndent);
  const texts = scanned.map(t => t.text);
  let i = 0;

  function token(role?: Token['role']): Token {
    if (i >= texts.length) throw new Error('Unexpected end of input');
    const result = scanned[i++];
    return { ...result, role, spaceBefore: i > 1 && !';:,.)]}'.includes(result.text) ? 'prefer' : 'avoid' };
  }

  // Without a space before it.
  function glued(node: Node): Node {
    let first = node;
    while ('children' in first) first = first.children[0];
    first.spaceBefore = 'avoid';
    return node;
  }

  function wrap(kind: string, children: Node[]): Node {
    return children.length === 1 ? children[0] : { kind, children };
  }

  function sequence(stop: string): Node[] {
    const nodes: Node[] = [];
    while (texts[i] && !stop.includes(texts[i])) {
      if (texts[i] === ':') nodes.push({ ...token('separator'), kind: 'colon' });
      else nodes.push('=;'.includes(texts[i]) ? token() : binary(0));
    }
    return nodes;
  }

  function binary(level: number): Node {
    if (level === operators.length) return chain();
    const children = [binary(level + 1)];
    while (operators[level].includes(texts[i])) children.push(token('separator'), binary(level + 1));
    return wrap('binary', children);
  }

  function chain(): Node {
    const children = [term()];
    while (texts[i] === '.') children.push(token('separator'), glued(term()));
    return wrap('chain', children);
  }

  function term(): Node {
    const children: Node[] = [texts[i] in brackets ? bracket() : token()];
    while (texts[i] === '(' || texts[i] === '[') children.push(glued(bracket()));
    return wrap('term', children);
  }

  function bracket(): Block {
    const kind = brackets[texts[i]];
    const children: Node[] = [token('open')];
    while (texts[i] && !')}]'.includes(texts[i])) {
      const item = wrap('item', sequence(',)}]'));
      children.push(children.length === 1 ? glued(item) : item);
      if (texts[i] === ',') children.push(token('separator'));
    }
    if (!texts[i]) throw new Error('Unclosed bracket');
    children.push(token('close'));
    return { kind, children };
  }

  const children: Node[] = [];
  while (texts[i]) {
    const statement = sequence(';');
    if (texts[i] === ';') statement.push(token());
    children.push({ kind: 'statement', children: statement });
  }
  return { kind: 'root', children: [...children, token('close')] };
}

// The last token is empty; it holds any comments at the end of the input.
function scan(source: string, keepIndent: boolean): Token[] {
  const tokens: Token[] = [];
  let newlinesBefore = 0;
  let sourceIndent: string | undefined;
  let commentsBefore: Comment[] = [];
  const pattern = /(\s+)|(\/\/[^\n]*|\/\*[^]*?\*\/)|"[^"]*"|`[^`]*`|\w+|&&|\|\||[^\s\w]/g;
  for (const [text, space, comment] of source.matchAll(pattern)) {
    if (space) {
      newlinesBefore += space.split('\n').length - 1;
      if (keepIndent && newlinesBefore) sourceIndent = space.split('\n').pop();
      continue;
    }
    if (comment) {
      const lines = comment.split('\n').map(line => line.trim());
      const alignLines = lines.length > 1 && lines.slice(1).every(line => line.startsWith('*'));
      commentsBefore.push({
        text: alignLines ? lines.join('\n ') : comment.trimEnd(),
        newlinesBefore: newlinesBefore || undefined, alignLines, toEndOfLine: comment.startsWith('//'), sourceIndent,
      });
    } else {
      // Leaves out what is empty, as a real parser would.
      tokens.push({ text, newlinesBefore: newlinesBefore || undefined, commentsBefore: commentsBefore.length ? commentsBefore : undefined, sourceIndent });
      commentsBefore = [];
    }
    newlinesBefore = 0;
    sourceIndent = undefined;
  }
  return [...tokens, { text: '', newlinesBefore, commentsBefore: commentsBefore.length ? commentsBefore : undefined }];
}
