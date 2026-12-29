/*jshint esversion: 11, node: true */

// Tells templating tags from the strings and code of a language that only look like them. See
// template_reader.js for what reads the tags.

'use strict';

const tag_start = /{[{%#]|<[%?]/y;
const quoted = /"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'/.source;

const value_in_text = /{{!--[^]*?--}}|{{{[^]*?}}}|{{[^]*?}}/;
// In code, strings can hold the end of a tag.
const value_of = part => new RegExp(['{{!--[^]*?--}}', '{{!(?!--)[^]*?}}', '{{(?![{!])@}}', '{{{@}}}'].join('|').replace(/@/g, () => part));
const code_tags = { erb: /<%(?!%)[^]*?%>/, php: /<\?(?!xml\b)[^]*?\?>/ };
// A tag has an end. Without one, it is code or text like any other. These have a list of
// patterns for each language.
const tags_in_text = { django: [value_in_text, /{%[^]*?%}|{#[^]*?#}/], handlebars: [value_in_text], ...code_tags };

function any_tag(patterns, languages) {
  const sources = languages.flatMap(language => patterns[language] || []).map(({ source }) => source);
  return new RegExp(sources.join('|') || '(?!)', 'iy');
}

const can_precede_string = /[\s([{,:.=+\-!?&|<>*\/%"'`]$/;
const ends_value = /^(?:,?[^\S\n]*(?:\n|$)|\s*[+;)\]}])/;
const is_only_start = /^\W*$|\w\s+$/; // or only a name after that, such as `{% if `
const goes_on = /^\s*[,.:=?!|&]/; // unless a language has fewer operators

// Whether the quote of a string ends it, given what is around that in a tag. Either the
// string has text such as `{{`, or the tag has a string of its own. No such string starts
// after a name, a closing bracket or a `;`, or is likely to start before a `+`, a `;`, a
// closing bracket or the end of the line. Near the start of the tag, one is not likely to
// start before a comma or another operator either.
function ends_string(before, after, operators) {
  return !can_precede_string.test(before) || ends_value.test(after) || (is_only_start.test(before) && operators.test(after));
}

// Whether the tag is in a string with those quotes, not some of its text and code after it.
function is_in_string(tag, quote, operators = goes_on) {
  const position = tag.replace(/\\[^]/g, '  ').search(quote === '`' ? /`|\$\{/ : quote);
  return position < 0 || (tag[position] === quote && !ends_string(tag.slice(0, position), tag.slice(position + 1), operators));
}

// The text of a string and the tags in it, up to where `pattern` stops for something else.
// `tag` finds one, and is_part(its text) says whether all of that is in the string. A tag
// that the reader knows from a list is.
function read_text(reader, pattern, tag, is_part) {
  const { input } = reader;
  let text = pattern.read();
  while (input.test(reader.text_tag_start)) {
    const known = reader.read_known();
    text += (known ? known.text : read_tag_in_text(input, tag, is_part) || input.next()) + pattern.read();
  }
  return text;
}

function read_tag_in_text(input, tag, is_part) {
  const [found] = input.match(tag) || [''];
  const is_tag = found && is_part(found);
  if (!is_tag && found) {
    input.back(found.length);
  }
  return is_tag ? found : '';
}

// Whether a tag prints a brace of the code around it. Not right after a `{`: with nothing
// between them, the two would come out as one tag.
function is_brace({ brace }, previous_token) {
  return !!brace && !(brace === '}' && previous_token.text === '{' && !previous_token.source);
}

module.exports = { any_tag, code_tags, is_brace, is_in_string, quoted, read_text, tag_start, tags_in_text, value_of };
