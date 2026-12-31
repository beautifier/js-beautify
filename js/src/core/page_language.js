/*jshint esversion: 11, node: true */

// Recognises the pages of templating languages whose tags look too much like other text to
// look for them in every page.

'use strict';

const { InputScanner } = require('./inputscanner');
const { read_angular } = require('./angular_blocks');
const { find_smarty_tags } = require('./smarty_tags');
const { pair_tags, StepPairer } = require('../layout/sections');

const not_content = /<!--[^]*?(?:-->|$)|<(script|style)\b[^]*?(?:<\/\1\s*>|$)/gi;
const start_tag = /<[a-zA-Z](?:[^<>"']|"[^"]*"|'[^']*')*>/g;

// `<{/if}>`, `[{/if}]` and `{{/if}}`. But `{literal}{{/literal}` is a `{`.
const other_delimiters = /[<[{]\{\s*\/(?!literal\b)[a-zA-Z]/;
// Razor has `@if (a) {` too, with C# around it. Blade has `@if (a)` and `@endif`.
const razor_or_blade = /(?:^|[\s>"'=])@(?:[{(*]|[A-Z]\w*[.(]|(?:model|using|foreach|while|section|inject|page|addTagHelper|end[a-z]+|include|extends|yield)\b)|\}\s*else\b/;

// Smarty reads scripts too: a `{literal}` can end in one.
function has_smarty(page, content) {
  if (other_delimiters.test(content)) {
    return false;
  }
  const found = [...find_smarty_tags(page)].filter(([position]) => content[position] === '{').map(([, tag]) => tag);
  const tags = found.flatMap(({ tag }) => tag || []);
  pair_tags(tags);
  return tags.some(({ closer }) => closer) || found.some(({ text, is_kept }) => is_kept && text.endsWith('}'));
}

function has_angular(content) {
  if (razor_or_blade.test(content)) {
    return false;
  }
  const input = new InputScanner(content.replace(start_tag, ' '));
  const pairer = new StepPairer();
  input.readUntil(/[{}@]/g);
  while (input.hasNext()) {
    const { steps } = read_angular(input, true) || { steps: [], text: input.next() };
    const tag = { steps };
    pairer.add(tag);
    if (tag.kind === 'close') {
      return true;
    }
    input.readUntil(/[{}@]/g);
  }
  return false;
}

// Returns 'smarty' or 'angular' if the page has one whole section of that language outside
// scripts, styles and comments. Most pages have nothing like a tag of either.
function find_page_language(page) {
  const may_have_smarty = /\{\/[a-zA-Z]/.test(page);
  const may_have_angular = /@(?:if|for|switch|defer)\b/.test(page);
  if (!may_have_smarty && !may_have_angular) {
    return undefined;
  }
  const content = page.replace(not_content, text => ' '.repeat(text.length));
  if (may_have_smarty && has_smarty(page, content)) {
    return 'smarty';
  }
  return may_have_angular && has_angular(content) ? 'angular' : undefined;
}

module.exports = { find_page_language };
