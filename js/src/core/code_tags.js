/*jshint esversion: 11, node: true */

// Reads ERB and PHP tags, which hold code. What a tag does for the sections of a page
// depends on the words in it: whether what it opens is closed in the same tag, for
// example. Strings and comments do not count. Each reader returns:
//   text
//   steps     what it does, in order
//   prints    whether it only stands for a value, such as `<?= $a ?>`, unless it has steps
//   has_code  whether there is more in it than comments
// The steps are:
//   'close'   ends what an earlier tag opened
//   'middle'  starts another branch of it
//   'else'    the same, for all other cases
//   'open'    opens what a later tag ends
// See StepPairer in layout/sections.js.

'use strict';

const { InputScanner } = require('./inputscanner');

const last_of = list => list[list.length - 1];

class CodeReader {
  constructor(input) {
    this.input = input;
    this.steps = [];
    this.has_code = false;
    this.unclosed = 0; // of what this tag opened
    this.before = '\n'; // the word before
    this.parens = []; // the word before each `(` that is open
    this.header = undefined; // the word before the `(` of a `)` that came just before
  }

  read() {
    for (let word = this.next_word(); word; word = this.next_word()) {
      this.has_code = this.has_code || word !== '\n';
      this.read_word(word);
    }
    return [...this.steps, ...Array(this.unclosed).fill('open')];
  }

  read_word(word) {
    const { header } = this;
    this.header = undefined;
    if (word === '(') {
      this.parens.push(this.before);
    } else if (word === ')') {
      this.header = this.parens.pop();
    } else {
      this.read_code(word, header);
    }
    this.before = word;
  }

  open() {
    this.unclosed++;
  }

  close() {
    if (this.unclosed) {
      this.unclosed--;
    } else {
      this.end_branch();
      this.steps.push('close');
    }
  }

  middle(step) {
    if (!this.unclosed) {
      this.end_branch();
      this.steps.push(step);
    }
  }

  // A branch that ends in the tag it starts in holds nothing.
  end_branch() {
    if (this.steps.length && last_of(this.steps) !== 'close') {
      this.steps.pop();
    }
  }

  open_brace() {
    if (this.before === 'else' && !this.unclosed && last_of(this.steps) === 'close') {
      this.steps[this.steps.length - 1] = 'else'; // `} else {`
    } else {
      this.open();
    }
  }
}

const ruby_word = /#[^\n]*|'(?:\\[^]|[^'\\])*'?|<<[~\-]?(["'`]?)([A-Z_]\w*)\1|%[wWiIqQr]?[(\[{]|(?:\.\s*|::|[@$:])[a-zA-Z_]\w*|[a-zA-Z_]\w*[?!]?(?::(?!:))?|\d[\w.]*|[^\S\n]+|[^]/y;
// Up to its end, or to code inside it. Those in brackets can hold brackets.
const ruby_texts = {
  '"': /(?:\\[^]|(?!#\{)[^"\\])*(?:"|#\{)?/y,
  '`': /(?:\\[^]|(?!#\{)[^`\\])*(?:`|#\{)?/y,
  '/': /(?:\\[^]|(?!#\{)[^\/\\\n])*(?:\/|#\{)?/y,
  '(': /(?:\\[^]|(?!#\{)[^()\\]|\([^()]*\))*(?:\)|#\{)?/y,
  '[': /(?:\\[^]|(?!#\{)[^[\]\\]|\[[^[\]]*\])*(?:\]|#\{)?/y,
  '{': /(?:\\[^]|(?!#\{)[^{}\\]|\{[^{}]*\})*(?:\}|#\{)?/y
};
// After these, `if` starts a statement or a value. After others, it is a condition for what is before it.
const starts_value = /^(?:#\{|[\n;=(\[{,|&!?:+<>*~\-]|then|else|elsif|do|begin|and|or|not|when|ensure|in|if|unless|while|until|case|\w+:)$/;
const ruby_conditions = new Set(['if', 'unless', 'while', 'until', 'for']);
const ruby_openers = new Set(['case', 'begin', 'def', 'class', 'module']);
const ruby_middles = new Set(['elsif', 'when', 'in', 'rescue', 'ensure']);

// Ruby, and as much of JavaScript as sections need, for EJS and others that use the same tags.
class RubyReader extends CodeReader {
  constructor(input) {
    super(input);
    this.is_loop = false; // whether a `do` belongs to the loop that is before it
    this.texts = []; // around the code that is in a text: { start, braces }
    this.braces = 0;
    this.heredocs = []; // the names of those that start on the next line
  }

  // The next word that is not space or a comment. A text is the word `"`, after a `#{` for each code in it.
  next_word() {
    let word = ' ';
    while (word && /^(?:#|[^\S\n])/.test(word)) {
      const match = this.input.match(ruby_word);
      word = match && match[0];
      if (match && match[2]) {
        this.heredocs.push(match[2]);
      }
    }
    return word && this.whole_word(word);
  }

  whole_word(word) {
    if (word === '\n') {
      this.skip_heredocs();
    }
    const start = this.start_of_text(word);
    return start ? this.read_text(start) : word;
  }

  // What the text starts with that this word starts, or goes on with after the code in it.
  start_of_text(word) {
    if (word === '}' && this.texts.length && last_of(this.texts).braces === this.braces) {
      return this.texts.pop().start;
    }
    const is_text = word === '/' ? starts_value.test(this.before) : /^(?:["`]|%[^])/.test(word);
    return is_text ? last_of(word) : undefined;
  }

  read_text(start) {
    const [text] = this.input.match(ruby_texts[start]);
    if (text.endsWith('#{')) {
      this.texts.push({ start, braces: this.braces });
      return '#{';
    } else if (text === '/') { // `//` starts a comment in JavaScript
      this.input.match(/[^\n]*/y);
    }
    return '"';
  }

  skip_heredocs() {
    for (const name of this.heredocs) {
      this.input.readUntilAfter(new RegExp(`^[^\\S\\n]*${name}$|$(?![^])`, 'gm'));
    }
    this.heredocs = [];
  }

  read_code(word, header) {
    if (word === '{') {
      this.read_brace(header);
    } else if (word === '}' || word === 'end') {
      this.braces -= word === '}' ? 1 : 0;
      this.close();
    } else if (word === 'do') {
      this.read_do();
    } else if ((word === '\n' || word === ';') && !this.parens.length) {
      this.is_loop = false;
    } else {
      this.read_name(word);
    }
  }

  read_name(word) {
    const is_start = starts_value.test(this.before);
    if (ruby_openers.has(word) || is_start && ruby_conditions.has(word)) {
      this.open();
      this.is_loop = /^(?:while|until|for)$/.test(word);
    } else if (is_start && word === 'else') {
      this.middle('else');
    } else if (is_start && ruby_middles.has(word)) {
      this.middle('middle');
    }
  }

  read_do() {
    if (!this.is_loop) {
      this.open();
    }
    this.is_loop = false;
  }

  // The `{` of `if (a) {` belongs to the `if`.
  read_brace(header) {
    this.braces++;
    if (!ruby_conditions.has(header)) {
      this.open_brace();
    }
  }
}

const php_word = /\?>|(?:\/\/|#(?!\[))(?:(?!\?>)[^\n])*|\/\*|"(?:\\[^]|[^"\\])*"?|'(?:\\[^]|[^'\\])*'?|`(?:\\[^]|[^`\\])*`?|<<<[ \t]*(["']?)([a-zA-Z_]\w*)\1\n|(?:->|::|\$)\s*[a-zA-Z_]\w*|[a-zA-Z_]\w*|\d[\w.]*|::|\s+|[^]/y;
const php_start = /<\?(?!xml\b)(?:=|php\b)?/iy;
const php_openers = new Set(['if', 'for', 'foreach', 'while', 'switch']);

class PhpReader extends CodeReader {
  constructor(input) {
    super(input);
    this.text = input.match(php_start)[0];
    this.label = undefined; // { name, depth } of a `case` or `default` before its `:`
  }

  // The next word that is not space or a comment, in lower case. Nothing at the end of the tag.
  next_word() {
    for (let match = this.input.match(php_word); match; match = this.input.match(php_word)) {
      const [word, , heredoc] = match;
      this.text += word;
      if (word === '?>') {
        return undefined;
      } else if (heredoc) {
        this.text += this.input.readUntilAfter(new RegExp(`^[ \\t]*${heredoc}\\b|$(?![^])`, 'gm'));
        return '"';
      } else if (word === '/*') {
        this.text += this.input.readUntilAfter(/\*\//g);
      } else if (!/^(?:\s|\/\/|#.)/.test(word)) {
        return word.toLowerCase();
      }
    }
    return undefined;
  }

  read_word(word) {
    super.read_word(word === 'if' && this.before === 'else' ? 'elseif' : word);
  }

  read_code(word, header) {
    if (word === ':') {
      this.read_colon(header);
    } else if (word === '{') {
      this.open_brace();
    } else if (word === '}' || word.startsWith('end') && php_openers.has(word.slice(3))) {
      this.close();
    } else if (word === 'case' || word === 'default') {
      this.label = { name: word, depth: this.parens.length };
    } else if (word === ';') {
      this.label = undefined;
    }
  }

  read_colon(header) {
    if (php_openers.has(header)) {
      this.open();
    } else if (header === 'elseif') {
      this.middle('middle');
    } else if (this.before === 'else') {
      this.middle('else');
    } else if (this.label && this.label.depth === this.parens.length) {
      this.middle(this.label.name === 'default' ? 'else' : 'middle');
      this.label = undefined;
    }
  }
}

// At a `<`: reads the tag there, if there is one.
function read_erb(input) {
  if (!input.test(/<%(?!%)/y)) {
    return null;
  }
  const text = input.readUntilAfter(/%>/g);
  const code = text.replace(/^<%[-_=|]*|[-_]?%>$/g, '');
  const reader = new RubyReader(new InputScanner(code));
  const steps = reader.read();
  return { text, steps, prints: /^<%[-_|]?=/.test(text), has_code: reader.has_code };
}

function read_php(input) {
  if (!input.test(php_start)) {
    return null;
  }
  const reader = new PhpReader(input);
  const steps = reader.read();
  const { text, has_code } = reader;
  return { text, steps, prints: /^<\?(?:=|php\s+(?:echo|print)\b)/i.test(text), has_code };
}

module.exports = { read_erb, read_php };
