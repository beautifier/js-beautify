/*jshint mocha:true, node:true, esversion: 11 */
'use strict';

const assert = require('assert');
const { find_page_language } = require('../../src/core/page_language');

describe('the language of a page', () => {
  const check = (language, ...pages) => pages.forEach(page => assert.strictEqual(find_page_language(page), language, page));

  it('is Smarty with one whole section', () => {
    check('smarty', '<p>{if $a}b{/if}</p>', '{t}a{/t}', '{literal}a{/literal}', '{php} a(); {/php}', '<a {if $a}b{/if}>', '<script>a {/b}</script>{strip}{/strip}',
      '{if $a}{literal}<script>{/literal}</script>{/if}', '{if $a}{literal}{{/literal}{/if}');
    check(undefined, '', '<p>{$a}</p>', '{if $a}', '{/if}', '{/if}{if $a}', '{if $a}{/foreach}', '{ if $a }{ /if }', '{php} a');
  });

  it('is not Smarty with other delimiters', () => {
    check(undefined, '<{if $a}>b<{/if}>', '{{if $a}}b{{/if}}', '[{if $a}]b[{/if}]', '{{#if a}}b{{/if}}', '{t}a{/t}{{ /if }}');
  });

  it('is Angular with one whole block', () => {
    check('angular', '@if (a) {\n<b>c</b>\n}', '@if (a) {b} @else {c}', '@for (a of b; track a) {{{ a }}}', 'a@b.c @defer {d}', '<b title="}">@if (a) {c}</b>', '@switch (a) { @case (1) {b} }');
    check(undefined, '{{ a }}', '@if (a) {', '@if (a)\nb\n@endif', '@let a = b;', '@case (1) {b}', '@else {b}', '<b title="@if (a) {c}">d</b>');
  });

  it('is not Angular if it is Razor or Blade', () => {
    check(undefined, '@model A\n@if (a) {\n<b>c</b>\n}', '@if (a) {\n<b>@Model.B</b>\n}', '@{ a(); } @if (a) {b}', '@if (a) {b} else {c}', '@if (a) {b} @foreach (a in b) {c}', '@if (a) {b} @endif', '@if (a) { @(b) }', '@if (a) {b} @* c *@');
  });

  it('does not depend on scripts, styles and comments', () => {
    const sections = ['{if $a}b{/if}', '@if (a) {b}'];
    for (const text of sections) {
      check(undefined, `<script>${text}</script>`, `<STYLE a="b">${text}</STYLE >`, `<!-- ${text} -->`, `<script>${text}`, `<!-- ${text}`);
    }
    check('angular', '<script>@model a</script><!-- @Model.a -->@if (a) {b}');
  });

  it('is found in linear time', function() {
    this.timeout(5000);
    ['<!--', '<script>', '<a "', '<a \'"', '@if (a', '{/a', '{if ', '{{', '<', 'a ', '@if (a) {'].forEach(part => {
      find_page_language(part.repeat(1e5) + '{/a}');
      find_page_language('@if (a) {' + part.repeat(1e5));
    });
  });
});
