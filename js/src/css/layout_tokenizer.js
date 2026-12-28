/*jshint esversion: 11, node: true */

// The CSS tokenizer, except that Handlebars, Django, ERB and PHP tags are tokens. In a string or an
// unquoted url, they are part of its text. Only the layout engine's CSS trial uses it.

'use strict';

const { Tokenizer, TOKEN } = require('./tokenizer');
const { Pattern } = require('../core/pattern');
const { TemplateReader } = require('../core/template_reader');

const tag_starts = { django: ['{{', '{%', '{#'], erb: ['<%'], handlebars: ['{{'], php: ['<?'] };
// In a string, a tag has to end on the same line.
const tags_on_line = { '{{': '{{{.*?}}}|{{.*?}}', '{%': '{%.*?%}', '{#': '{#.*?#}', '<%': '<%.*?%>', '<?': '<\\?.*?\\?>' };

// Whether a tag without a section is one, and not a comment or a statement.
function is_value({ text, prints }) {
  return prints || (text.startsWith('{{') && !text.startsWith('{{!'));
}

class LayoutTokenizer extends Tokenizer {
  // `languages` has some of 'django', 'erb', 'handlebars' and 'php'.
  constructor(source_text, languages) {
    super(source_text);
    this._templates = new TemplateReader(this._input, languages);
    this._starts = new Set(languages.flatMap(language => tag_starts[language]));
    const in_text = new RegExp([...this._starts].map(start => tags_on_line[start]).join('|'), 'y');
    const reader = new Pattern(this._input);
    this.__patterns.single_quote = this._text_with_tags(reader.until(/['\n\\{<]/), in_text);
    this.__patterns.double_quote = this._text_with_tags(reader.until(/["\n\\{<]/), in_text);
    this.__patterns.url = this._text_with_tags(reader.until(/[)\n\\{<]/), in_text);
  }

  tokenize() {
    const tokens = super.tokenize();
    this._templates.pair();
    return tokens;
  }

  // Given what reads the text up to a `{` or `<`, or to its end.
  _text_with_tags(pattern, tag) {
    const read = () => {
      let text = pattern.read();
      while (this._input.peek() === '{' || this._input.peek() === '<') {
        const found = this._input.match(tag);
        text += (found ? found[0] : this._input.next()) + pattern.read();
      }
      return text;
    };
    return { read };
  }

  _starts_tag(index) {
    return this._starts.has(this._input.peek(index) + this._input.peek(index + 1));
  }

  // The first method that gets to see what is after the whitespace.
  _read_url(c, previous_token) {
    return super._read_url(c, previous_token) || this._read_tag();
  }

  _read_tag() {
    const found = this._starts_tag(0) && this._templates.read();
    if (!found) {
      return null;
    }
    const token = this._create_token(TOKEN.WORD, found.text);
    token.is_tag = !!found.tag || !is_value(found);
    token.tag = found.tag;
    return token;
  }

  // `#{{ id }}` is not `#{` and then something else.
  _read_interpolation(c, open_token) {
    if ((c === '#' || c === '@') && this._starts_tag(1)) {
      return this._create_token(TOKEN.WORD, this._input.next());
    }
    return super._read_interpolation(c, open_token);
  }
}

module.exports.Tokenizer = LayoutTokenizer;
