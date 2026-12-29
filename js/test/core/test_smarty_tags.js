/*jshint mocha:true, node:true, esversion: 11 */
'use strict';

const assert = require('assert');
const { find_smarty_tags, tags_in_code } = require('../../src/core/smarty_tags');

// Where Smarty's tags are, and what they do. The odd ones are from public templates.
describe('smarty tags', () => {
  it('can be those in one part of a page', () => {
    const page = '{if $a}<script>{$b}{$c = 1}{$d->e=1}{$f==1}{$g[1]=2}{if $h}{else}{/if}{* i *}{literal}{j}{/literal}{ldelim}{k}{rdelim}{php}l{/php}{l}</script>{/l}';
    const start = page.indexOf('{$b');
    const tags = [...tags_in_code(find_smarty_tags(page), start, page.indexOf('</'))];
    const kind_of = ({ tag, prints, brace, is_flat }) => brace || tag && tag.kind || prints && 'value' || is_flat && 'flat' || 'silent';
    assert.deepStrictEqual(tags.map(([, tag]) => `${tag.text} ${kind_of(tag)}`), [
      '{$b} value', '{$c = 1} silent', '{$d->e=1} silent', '{$f==1} value', '{$g[1]=2} silent', '{if $h} open', '{else} middle', '{/if} close', '{* i *} silent',
      '{literal} flat', '{/literal} flat', '{ldelim} {', '{k} value', '{rdelim} }', '{php}l{/php} silent', '{l} value'
    ]);
    tags.forEach(([position, { text }]) => assert.ok(page.startsWith(text, start + position)));
    assert.strictEqual(tags_in_code(find_smarty_tags(page), start, page.indexOf('{$c')).size, 1);
  });

  const find = text => [...find_smarty_tags(text)].map(([position, found]) => ({ position, ...found }));
  const texts = text => find(text).map(found => found.text);
  // One tag, up to its end.
  const check = (text, kind, name) => {
    const [found] = find(`${text} after`);
    assert.strictEqual(found && found.text, text);
    assert.deepStrictEqual(found.tag && [found.tag.kind, found.tag.name], kind && [kind, name], text);
  };
  const check_text = text => assert.deepStrictEqual(texts(text), []);

  it('open, continue and close a section by name', () => {
    check('{if $a}', 'open', 'if');
    check('{foreach from=$a item=b}', 'open', 'foreach');
    check('{my-block}', 'open', 'my-block');
    check('{assign var="a" value=1}', 'open', 'assign'); // it is alone without a `{/assign}`
    check('{include|upper file="a"}', 'open', 'include');
    check('{else}', 'middle', 'else');
    check('{elseif $a}', 'middle', 'elseif');
    check('{else if $a}', 'middle', 'else');
    check('{foreachelse}', 'middle', 'foreachelse');
    check('{/if}', 'close', 'if');
    check('{/if }', 'close', 'if');
  });

  it('say which middle tag is for all other cases', () => {
    const is_else = text => find(text)[0].tag.is_else;
    ['{else}', '{else }', '{foreachelse}', '{sectionelse}', '{forelse}'].forEach(text => assert.strictEqual(is_else(text), true, text));
    ['{elseif $a}', '{else if $a}'].forEach(text => assert.strictEqual(is_else(text), false, text));
  });

  it('can be values and comments', () => {
    ['{$a}', '{$a.b|default:"}"}', '{#a#}', '{"a"|b}', '{\'a\'|b}', '{a()}', '{A::b($c)}', '{A\\B::c}', '{(1+2)*$a}', '{!$a}', '{-$a}', '{1+2}', '{0}', '{$a->b(\'}\')}', '{* {if} \n } *}'].forEach(text => check(text));
  });

  it('can have strings and tags in them', () => {
    check('{if $a == "}"}', 'open', 'if');
    check('{if $a == \'}\\\'}\'}', 'open', 'if');
    check('{t a="b\\"}"}', 'open', 't');
    check('{t a="b {if "c"}}d{/if} {$d["e"]}"}', 'open', 't');
    check('{t a="{"}', 'open', 't');
    check('{link a={$b|c:{$d}}}', 'open', 'link');
    check('{$a = [\n  1\n]}');
    check('{{if $a}}');
  });

  it('are not braces before a space, or of code', () => {
    ['{ if $a }', '{\nif}', '{}', '{', 'a {', '{if', '{if $a', '{$a "}', '{a}'.slice(0, 2)].forEach(check_text);
    ['{a:1}', '{"a": 1}', '{\'a\' : 1}', '{color:red}', '{color:rgb(1,2,3)}', '{-webkit-a:b}', '{#a {b:c}}', '{a.b = 1;}'].forEach(check_text);
  });

  it('are all found, in order', () => {
    assert.deepStrictEqual(find('a{b}{ {$c}\n{/b}').map(({ position, text }) => [position, text]), [
      [1, '{b}'],
      [6, '{$c}'],
      [11, '{/b}']
    ]);
  });

  it('are off in {literal}, up to the first {/literal}', () => {
    assert.deepStrictEqual(texts('{literal}{$a}{* {literal}{/literal}{$b}{/literal }'), ['{literal}', '{/literal}', '{$b}', '{/literal }']);
    assert.deepStrictEqual(texts('{literal}{$a}'), ['{literal}']);
    check('{literal}', 'open', 'literal');
    check('{/literal}', 'close', 'literal');
  });

  it('leave the content of {literal} and {strip} level with them', () => {
    assert.deepStrictEqual(['{literal}', '{strip}', '{if $a}'].map(text => find(text)[0].tag.is_flat), [true, true, false]);
  });

  it('keep the code in {php}', () => {
    assert.deepStrictEqual(find('{php} if ($a) { {/php} {$b}'), [
      { position: 0, text: '{php} if ($a) { {/php}', is_kept: true },
      { position: 23, text: '{$b}' }
    ]);
    assert.deepStrictEqual(texts('{php} {$a}'), ['{php} {$a}']);
  });

  it('take linear time', function() {
    this.timeout(5000);
    ['{', '{a ', '{$a', '{a "', '{a \'', '{a "{b', '{a \'"', '{a "" ', '{*', '{php', '{php}', '{literal}', '{"', '{"{a\'', '"', '{a {b '].forEach(part => {
      ['', '{a ', '{a "'].forEach(start => find_smarty_tags(start + part.repeat(3e4)));
    });
  });
});
