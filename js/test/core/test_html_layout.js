/*jshint mocha:true, node:true, esversion: 6 */
'use strict';

const assert = require('assert');
const { beautify } = require('../../src/html/layout_beautifier');

// A trial of HTML, JavaScript and CSS in one tree. See html/layout_parser.js.
describe('html layout', function() {
  // Formatting the result again must not change it.
  const check = (source, expected, options) => {
    assert.strictEqual(beautify(source, options), expected);
    assert.strictEqual(beautify(expected, options), expected);
  };

  describe('scripts', () => {
    it('are formatted inside the page', () => {
      check('<div><p>Hello <b>big</b> world</p><script>if(a){b();}</script></div>',
        '<div>\n    <p>Hello <b>big</b> world</p>\n    <script>\n        if (a) {\n            b();\n        }\n    </script>\n</div>');
    });

    it('line up their statements', () => {
      check('<script>a;\nb;</script>', '<script>\n    a;\n    b;\n</script>');
    });

    it('wrap at the width of the page', () => {
      check('<div><script>total = add(first, second, third);</script></div>',
        '<div>\n    <script>\n        total = add(first,\n            second, third);\n    </script>\n</div>', { wrap_line_length: 32 });
    });

    it('keep multi-line strings as they are', () => {
      check('<div><script>x = `a\n  b\nc`;</script></div>', '<div>\n    <script>\n        x = `a\n  b\nc`;\n    </script>\n</div>');
    });

    it('keep their comments', () => {
      check('<script>// a\nb; // c\n// d\n</script>', '<script>\n    // a\n    b; // c\n    // d\n</script>');
      check('<script>// a</script>', '<script>\n    // a\n</script>');
      check('<script>/* a */ b; /* c */</script>', '<script>\n    /* a */ b; /* c */\n</script>');
      check('<script>b;\n\n/* c */\n\n</script>', '<script>\n    b;\n\n    /* c */\n</script>');
    });

    it('end at the closing tag, even in the middle of a string', () => {
      check('<script>a = "</script><p>b</p>', '<script>\n    a = "\n</script>\n<p>b</p>');
    });

    it('can have their own indent', () => {
      check('<div><script>if(a){b();}</script></div>',
        '<div>\n  <script>\n    if (a) {\n        b();\n    }\n  </script>\n</div>', { indent_size: 2, js: { indent_size: 4 } });
    });

    it('stay as they are if they start with a template tag', () => {
      check('<script>{{a}}\n  if(b){}</script>', '<script>{{a}}\n  if(b){}</script>');
      check('<script>{{! a }}</script><style>\n{{!-- b --}}</style>', '<script>{{! a }}</script>\n<style>\n{{!-- b --}}</style>');
      check('<style>{{! a }}</style', '<style>{{! a }}</style');
    });

    it('do not end in a templating tag', () => {
      for (const tag of ['{% a "</script>" %}', '{# </script> #}', '{{ a "</script>" }}', '{{!-- </script> --}}', '<%= "</script>" %>', '<?php echo "</SCRIPT >"; ?>']) {
        check(`<script>a( );\n${tag}\nb( );</script><p>c</p>`, `<script>\n    a();\n    ${tag}\n    b();\n</script>\n<p>c</p>`);
      }
    });

    it('have the tags of the languages that the page has', () => {
      const source = (code, end) => `<script>\n${code}{{#if b}}\nc();\n${end}\n</script>`;
      check(source('a({{ b }});\n', '{{/if}}'), '<script>\n    a({{ b }});\n    {{#if b}}\n        c();\n    {{/if}}\n</script>');
      check('<script>\n<?php if ($a): ?>\nb("<?= $a["c"] ?>");\n<?php endif; ?>\n</script>', '<script>\n    <?php if ($a): ?>\n        b("<?= $a["c"] ?>");\n    <?php endif; ?>\n</script>');
      check('<script>\n<% if a %>\nb();\n<% end %>\n{% if a %}\nb();\n{% endif %}\n</script>', '<script>\n    <% if a %>\n        b();\n    <% end %>\n    {% if a %}\n        b();\n    {% endif %}\n</script>');
    });

    it('have the tags of other languages only if an option for JavaScript says so', () => {
      const source = '<script>\n<% if a %>\nb();\n<% end %>\n</script>';
      const is_tag = '<script>\n    <% if a %>\n        b();\n    <% end %>\n</script>';
      const is_code = beautify(source, { js: { templating: ['none'] } });
      assert.notStrictEqual(is_code, is_tag);
      check(source, is_code, { templating: ['php'] });
      check(source, is_code, { html: { templating: ['php'] } });
      check(source, is_tag, { html: { templating: ['erb'] } });
      check(source, is_tag, { html: { templating: ['php'] }, js: { templating: ['erb'] } });
    });

    it('stay as they are if empty,or not JavaScript', () => {
      check('<div><script></script><script src="a.js"></script></div>', '<div>\n    <script></script>\n    <script src="a.js"></script>\n</div>');
      check('<script type="text/template"><p>\n  x</p></script>', '<script type="text/template"><p>\n  x</p></script>');
    });
  });

  describe('styles', () => {
    const plain = 'a{b:c}\nd,e{f:g}';

    it('are formatted inside the page', () => {
      check(`<div><p>a</p><style>${plain}</style></div>`,
        '<div>\n    <p>a</p>\n    <style>\n        a {\n            b: c\n        }\n\n        d,\n        e {\n            f: g\n        }\n    </style>\n</div>');
      check('<style>@import "a";</style><script>if(a){b}</script>', '<style>\n    @import "a";\n</style>\n<script>\n    if (a) {\n        b\n    }\n</script>');
      check('<STYLE type="text/css" media="b">\n\na{}\n\n\n</STYLE>', '<STYLE type="text/css" media="b">\n    a {}\n</STYLE>');
    });

    it('do not wrap at the width of the page', () => {
      check('<style>a{b:c d e f g h i j k l m n o p}</style>', '<style>\n    a {\n        b: c d e f g h i j k l m n o p\n    }\n</style>', { wrap_line_length: 20 });
    });

    it('keep their comments', () => {
      check('<style>/* a */b{/* c */}/* d\n  e */</style>', '<style>\n    /* a */\n    b {\n        /* c */\n    }\n\n    /* d\n  e */\n</style>');
      check('<style>/* a */</style>', '<style>\n    /* a */\n</style>');
      check('<style>/*<![CDATA[*/a{}/*]]>*/</style>', '<style>\n    /*<![CDATA[*/\n    a {}\n\n    /*]]>*/\n</style>');
    });

    it('have comments at the end apart from a rule before them', () => {
      check('<style>a{b{}/* c */}/* d */</style>', '<style>\n    a {\n        b {}\n\n        /* c */\n    }\n\n    /* d */\n</style>');
      check('<style>a{}\n// b\n\n// c\n\n</style>', '<style>\n    a {}\n\n    // b\n\n    // c\n</style>');
      check('<style>@import "a";/* b */</style>', '<style>\n    @import "a";\n    /* b */\n</style>');
      check('<style>a{}/* b */</style>', '<style>\n    a {}\n    /* b */\n</style>', { newline_between_rules: false });
      check('<script>a();\n/* b */</script>', '<script>\n    a();\n    /* b */\n</script>');
    });

    it('have the options for CSS', () => {
      check('<div><style>a,b{c:d}</style></div>', '<div>\n  <style>\n    a, b\n    {\n        c: d\n    }\n  </style>\n</div>', { indent_size: 2, css: { indent_size: 4, brace_style: 'expand', selector_separator_newline: false } });
      check('<style>a>b,c{}d{}</style>', '<style>\n\ta > b,c {}\n\td {}\n</style>', { indent_with_tabs: true, selector_separator: 'none', newline_between_rules: false, space_around_combinator: true });
      check(`<style>${plain}</style>`, `<style>${plain}</style>`, { css: { disabled: true } });
    });

    it('have the tags of the languages that the page has', () => {
      check('<style>\n.a{width:{{ w }}px;\n{% if b %}\ncolor:<?= $c ?>;\n{% endif %}\n}\n<% if d %>\n.e-<%= f %>{}\n<% end %>\n</style>',
        '<style>\n    .a {\n        width: {{ w }}px;\n        {% if b %}\n            color: <?= $c ?>;\n        {% endif %}\n    }\n\n    <% if d %>\n        .e-<%= f %> {}\n    <% end %>\n</style>');
      check('<style>\n{% if a %}\nb{}\n{% endif %}\n</style>', '<style>\n    {% if a %}\n        b {}\n    {% endif %}\n</style>');
    });

    it('have the tags of other languages only if an option for CSS says so', () => {
      const source = '<style>a{<% if b %>c:d;<% end %>}</style>';
      const is_tag = '<style>\n    a {\n        <% if b %>\n            c: d;\n        <% end %>\n    }\n</style>';
      const is_code = beautify(source, { css: { templating: ['none'] } });
      assert.notStrictEqual(is_code, is_tag);
      check(source, is_code, { templating: ['php'] });
      check(source, is_tag, { html: { templating: ['php'] }, css: { templating: ['erb'] } });
    });

    it('stay as they are if empty, not CSS, or in a comment of HTML', () => {
      for (const text of ['<style></style>', '<style type="text/less">a{b:c}</style>', '<style type="text/javascript">a={b}</style>', '<style><!--\na{b:c}\n--></style>',
          '<style><![CDATA[a{b:c}]]></style>', '<script type="text/css">a{b:c}</script>'
        ]) {
        check(text, text);
      }
      check('<style>  \n </style>', '<style>\n </style>');
    });
  });

  describe('templating sections', () => {
    it('indent what is in them', () => {
      check('{{#if b}}<div>c</div>{{else}}<p>d</p>{{/if}}', '{{#if b}}\n    <div>c</div>\n{{else}}\n    <p>d</p>\n{{/if}}');
      check('<ul>{% for i in x %}{% if i %}<li>{{ i }}</li>{% else %}<li>none</li>{% endif %}{% endfor %}</ul>',
        '<ul>\n    {% for i in x %}{% if i %}\n        <li>{{ i }}</li>\n    {% else %}\n        <li>none</li>\n    {% endif %}{% endfor %}\n</ul>');
      check('<ul>\n{% for i in x %}\n{% if i %}\n<li>{{ i }}</li>\n{% endif %}\n{% endfor %}\n</ul>',
        '<ul>\n    {% for i in x %}\n        {% if i %}\n            <li>{{ i }}</li>\n        {% endif %}\n    {% endfor %}\n</ul>');
    });

    it('can have empty branches, whose tags line up with the others', () => {
      check('{% if a %}\n{% elif b %}\n\n{% else %}\n<p>c</p>\n{% endif %}', '{% if a %}\n{% elif b %}\n\n{% else %}\n    <p>c</p>\n{% endif %}');
      check('<p>a {{#if b}}\n{{else}}\nc\n{{/if}}</p>', '<p>\n    a {{#if b}}\n    {{else}}\n        c\n    {{/if}}\n</p>');
      check('<p>a{% if b %}{% else %}c{% endif %}</p>', '<p>a{% if b %}{% else %}c{% endif %}</p>');
      check('{% if a %}\n{% else %}\n<div>\n{% endif %}\n<p>b</p>\n{% if a %}\n{% else %}\n</div>\n{% endif %}',
        '{% if a %}\n{% else %}\n    <div>\n{% endif %}\n    <p>b</p>\n{% if a %}\n{% else %}\n    </div>\n{% endif %}');
    });

    it('need no list of tag names', () => {
      check('<div>\n{% load a %}\n{% cache 500 side %}\n{% include "a" %}\n{% endcache %}\n{% widget %}\n<p>x</p>\n</div>',
        '<div>\n    {% load a %}\n    {% cache 500 side %}\n        {% include "a" %}\n    {% endcache %}\n    {% widget %}\n    <p>x</p>\n</div>');
    });

    it('stay on their line in text, and never get a space', () => {
      check('<p>a{{#if b}}c{{/if}}d {% if e %}f{% else %}g{% endif %}.</p>', '<p>a{{#if b}}c{{/if}}d {% if e %}f{% else %}g{% endif %}.</p>');
      check('<p>a{{b}}c {{ d }} {# e #}f</p>', '<p>a{{b}}c {{ d }} {# e #}f</p>');
    });

    it('wrap the element around them if they wrap', () => {
      check('<p>{{#if a}}some words that are too long{{/if}}</p>',
        '<p>\n    {{#if a}}some words\n        that are too\n        long{{/if}}\n</p>', { wrap_line_length: 24 });
      check('<p>{{#if a}} some words that are too long {{/if}}</p>',
        '<p>\n    {{#if a}} some words\n        that are too\n        long\n    {{/if}}\n</p>', { wrap_line_length: 24 });
      check('<b>a {% if b %}<p>x</p>{% endif %} c</b>', '<b>a\n    {% if b %}\n        <p>x</p>\n    {% endif %}\n    c</b>');
    });

    it('can start with ^, and have it as their middle tag', () => {
      check('{{#if a}}<p>b</p>{{^}}<p>c</p>{{/if}}', '{{#if a}}\n    <p>b</p>\n{{^}}\n    <p>c</p>\n{{/if}}');
      check('{{^a}}<p>b</p>{{/a}}', '{{^a}}\n    <p>b</p>\n{{/a}}');
    });

    it('indent values and comments in them', () => {
      check('{{#if a}}\n{{b}}\n{{! c }}\n{{/if}}', '{{#if a}}\n    {{b}}\n    {{! c }}\n{{/if}}');
    });

    it('are not blocks in a start tag', () => {
      check('<div {% if b %}class="x" {% endif %} id="c">d</div>', '<div {% if b %}class="x" {% endif %} id="c">d</div>');
    });

    it('do not indent if their tags are in different elements', () => {
      check('<div>\n{% if a %}\n</div>\n<p>\n{% endif %}\n</div>', '<div>\n    {% if a %}\n</div>\n<p>\n    {% endif %}\n    </div>');
      check('<p>{{#if a}}<b>{{/if}}c{{#if a}}</b>{{/if}}</p>', '<p>{{#if a}}<b>{{/if}}c{{#if a}}</b>{{/if}}</p>');
    });

    it('pair only with tags of the same language', () => {
      check('{% if a %}\n{{#if b}}\n<p>c</p>\n{{else}}\n<p>d</p>\n{{/if}}\n{% endif %}',
        '{% if a %}\n    {{#if b}}\n        <p>c</p>\n    {{else}}\n        <p>d</p>\n    {{/if}}\n{% endif %}');
      check('{% if a %}\n{{#if b}}\n{% endif %}\n{{/if}}', '{% if a %}\n    {{#if b}}\n{% endif %}\n{{/if}}');
    });

    it('keep the text of tags that are not HTML, or to be translated', () => {
      const kept = '{% verbatim %}\n  {{#if}}  <p>\n{% if %}  \n  {% endverbatim %}';
      check(`<div>\n${kept}\n<p>x</p></div>`, `<div>\n    ${kept}\n    <p>x</p>\n</div>`);
      check('<p>{% blocktranslate %} a  b\n\n{% plural %}  c {% endblocktranslate %}</p>', '<p>{% blocktranslate %} a  b\n\n{% plural %}  c {% endblocktranslate %}</p>');
      check('{% comment %}\n<p>x</p>', '{% comment %}\n<p>x</p>');
    });

    it('can hold the end of the element around them, if that is not HTML', () => {
      for (const [start, end] of [
          ['<style type="text/less">', '</style>'],
          ['<pre>', '</pre>'],
          ['<TEXTAREA>', '</TEXTAREA >'],
          ['<script type="text/template">', '</script>']
        ]) {
        const source = `${start}{# ${end} #}  a <?= "${end}" ?>  b${end.replace(' ', '')}`;
        check(source, source);
      }
    });

    it('are not looked for in preformatted text, or if their language is off', () => {
      check('<pre>{% if a %}\n  b{% endif %}</pre>', '<pre>{% if a %}\n  b{% endif %}</pre>');
      for (const [start, end] of [
          ['<style type="text/less">', '</style>'],
          ['<script type="text/template">', '</script>'],
          ['<TEXTAREA>', '</TEXTAREA>']
        ]) {
        check(`${start}{% if a %}<!-- ${end}<p>b</p><!-- c -->`, `${start}{% if a %}<!-- ${end}\n<p>b</p>\n<!-- c -->`);
      }
      check('<pre />{% if a %}<p>x</p>{% endif %}', '<pre />\n{% if a %}\n    <p>x</p>\n{% endif %}');
      check('<p>a > {% if a %}x{% endif %}</p>', '<p>a > {% if a %}x{% endif %}</p>');
      check('<p>{{ a  b }}</p>', '<p>{{ a b }}</p>', { indent_handlebars: false, templating: ['php'] });
      check('{{#if a}}\n<p>b</p>\n{{/if}}', '{{#if a}}\n    <p>b</p>\n{{/if}}', { templating: ['handlebars'] });
      check('{% if a %}\n<p>b</p>\n{% endif %}', '{% if a %}\n<p>b</p>\n{% endif %}', { templating: ['php'] });
      check('{{#if a}}\n<p>b</p>\n{{/if}}', '{{#if a}}\n<p>b</p>\n{{/if}}', { indent_handlebars: false });
      check('{{ a }}{% if b %}\n<p>c{{ d }}</p>\n{% endif %}', '{{ a }}{% if b %}\n    <p>c{{ d }}</p>\n{% endif %}', { indent_handlebars: false, templating: ['django'] });
    });
  });

  describe('sections of ERB and PHP', () => {
    it('indent what is in them', () => {
      check('<ul><% for a in b %><li><%= a %></li><% end %></ul>',
        '<ul>\n    <% for a in b %>\n        <li><%= a %></li>\n    <% end %>\n</ul>');
      check('<%= form_for a do |f| %><p>b</p><% if c %><p>d</p><% elsif e %><p>f</p><% else %><p>g</p><% end %> <% end %>',
        '<%= form_for a do |f| %>\n    <p>b</p>\n    <% if c %>\n        <p>d</p>\n    <% elsif e %>\n        <p>f</p>\n    <% else %>\n        <p>g</p>\n    <% end %>\n<% end %>');
      check('<?php if ($a): ?><p>b</p><?php else: ?><p>c</p><?php endif; ?>',
        '<?php if ($a): ?>\n    <p>b</p>\n<?php else: ?>\n    <p>c</p>\n<?php endif; ?>');
      check('<?php foreach ($a as $b) { ?><p><?= $b ?></p><?php } ?><p>c</p>',
        '<?php foreach ($a as $b) { ?>\n    <p><?= $b ?></p>\n<?php } ?>\n<p>c</p>');
    });

    it('are not made by tags that are complete', () => {
      check('<?php if ($a) { b(); } ?>\n<p>c</p>\n<%= d if e %>\n<p>f</p>', '<?php if ($a) { b(); } ?>\n<p>c</p>\n<%= d if e %>\n<p>f</p>');
    });

    it('stay on their line in text, and never get a space', () => {
      check('<p>item<% if a %>s<% else %>es<% end %>.</p>', '<p>item<% if a %>s<% else %>es<% end %>.</p>');
      check('<p>item<?php if ($a): ?>s<?php endif ?>.</p>', '<p>item<?php if ($a): ?>s<?php endif ?>.</p>');
    });

    it('have one indent for each tag, however much it opens', () => {
      check('<?php if (a()): while (a()): b(); ?><p>c</p><?php endwhile; else: ?><p>d</p><?php endif; ?>',
        '<?php if (a()): while (a()): b(); ?>\n    <p>c</p>\n<?php endwhile; else: ?>\n    <p>d</p>\n<?php endif; ?>');
    });

    it('can end at the same tag', () => {
      check('<?php foreach ($a as $b): ?>\n<i>c</i>\n<?php if ($b): ?><p>d</p><?php endif; endforeach; ?><p>e</p>',
        '<?php foreach ($a as $b): ?>\n    <i>c</i>\n    <?php if ($b): ?>\n        <p>d</p>\n<?php endif; endforeach; ?>\n<p>e</p>');
    });

    it('can be the edges of elements', () => {
      check('<% if a %><div class="b"><% else %><div><% end %><p>c</p></div><p>d</p>',
        '<% if a %><div class="b"><% else %><div><% end %>\n    <p>c</p>\n</div>\n<p>d</p>');
      check('<?php if ($a) { ?><a href="b"><?php } ?><i>c</i><?php if ($a) { ?></a><?php } ?>',
        '<?php if ($a) { ?><a href="b"><?php } ?><i>c</i><?php if ($a) { ?></a><?php } ?>');
      check('<?php if ($a) { ?><div class="b"><?php } else { ?><div><?php } ?><p>c</p></div><p>d</p>',
        '<?php if ($a) { ?><div class="b"><?php } else { ?><div><?php } ?>\n    <p>c</p>\n</div>\n<p>d</p>');
      check('<ul>\n<?php foreach ($a as $b): if ($b): ?></ul><ul><?php endif; endforeach; ?><li>c</li></ul>',
        '<ul>\n<?php foreach ($a as $b): if ($b): ?></ul><ul><?php endif; endforeach; ?>\n    <li>c</li>\n</ul>');
    });

    it('pair only with tags of the same language', () => {
      check('<% if a %><p>b</p><?php } ?> <% end %>', '<% if a %>\n    <p>b</p>\n    <?php } ?>\n<% end %>');
    });

    it('keep the end of a tag in a string', () => {
      check('<p><?php a("?>"); ?> <b>c</b></p>', '<p><?php a("?>"); ?> <b>c</b></p>');
    });

    it('are not looked for in attributes and preformatted text, or if their language is off', () => {
      check('<a <% if b %>c<% end %>>d</a>', '<a <% if b %>c<% end %>>d</a>');
      check('<pre><% if b %>\nc<% end %></pre>', '<pre><% if b %>\nc<% end %></pre>');
      check('<?php if ($a): ?>\n<p>b</p>\n<?php endif; ?>', '<?php if ($a): ?>\n<p>b</p>\n<?php endif; ?>', { templating: ['erb'] });
    });
  });

  describe('Smarty', () => {
    // Makes a page Smarty.
    const mark = '{if $z}y{/if}\n';

    it('has sections that indent what is in them', () => {
      check('<ul>{foreach $a as $b}{if $b}<li>{$b|escape:"html"}</li>{elseif $c}<li>c</li>{else}<li>{* none *}</li>{/if}{/foreach}</ul>',
        '<ul>\n    {foreach $a as $b}{if $b}\n        <li>{$b|escape:"html"}</li>\n    {elseif $c}\n        <li>c</li>\n    {else}\n        <li>{* none *}</li>\n    {/if}{/foreach}\n</ul>');
      check('{my_block a="}"}\n{include file="b.tpl"}\n{/my_block}', '{my_block a="}"}\n    {include file="b.tpl"}\n{/my_block}');
      check('<p>item{if $a}s{/if}, {$b} {ldelim}c{rdelim}</p>', '<p>item{if $a}s{/if}, {$b} {ldelim}c{rdelim}</p>');
    });

    it('can have sections for the edges of elements', () => {
      check('{if $a}<div class="b">{else}<div>{/if}<p>c</p></div>', '{if $a}<div class="b">{else}<div>{/if}\n    <p>c</p>\n</div>');
      check('{if $a}<a href="{$b}">{/if}\nc\n{if $a}</a>{/if}', '{if $a}<a href="{$b}">{/if}\n    c\n{if $a}</a>{/if}');
    });

    it('is on in attributes', () => {
      check(`${mark}<div {if $a}class="b"{/if} title="{$c|default:"a > b"}"   id="d">e</div>`, `${mark}<div {if $a}class="b" {/if} title="{$c|default:"a > b"}" id="d">e</div>`);
      check(`${mark}<b title="{$a }"  id="c">d</b><i>{$b}</i>`, `${mark}<b title="{$a }" id="c">d</b><i>{$b}</i>`);
      check(`${mark}<b {if $a }title{/if }  id={$a.b }   class=c>d</b>`, `${mark}<b {if $a }title{/if } id={$a.b } class=c>d</b>`);
      check(`${mark}<b title='{$a }'  id="c">d</b>`, `${mark}<b title='{$a }' id="c">d</b>`);
      check(`${mark}<b title="{literal}{/literal}{a:1 }"  id="c">d</b><i>{$b}</i>`, `${mark}<b title="{literal}{/literal}{a:1 }" id="c">d</b><i>{$b}</i>`);
      check(`${mark}<{$a }><p>b</p></{$a }>`, `${mark}<{$a }>\n    <p>b</p>\n</{$a }>`);
      check(`${mark}<{$a}><p>b</p></{$a}>`, `${mark}<{$a}>\n    <p>b</p>\n</{$a}>`);
      check(`${mark}<{$a}  id="b">c</{$a}>`, `${mark}<{$a} id="b">c</{$a}>`);
    });

    it('has text level with {literal} and {strip}', () => {
      check('{strip}<p>a</p>{if $b}<p>c</p>{/if}{/strip}', '{strip}\n<p>a</p>\n{if $b}\n    <p>c</p>\n{/if}{/strip}');
      check('<div>\n{literal}\n<p>a</p>\n{/literal}\n</div>', '<div>\n    {literal}\n    <p>a</p>\n    {/literal}\n</div>');
      check('{if $a} {strip}<p>b</p>{/strip} {/if}', '{if $a}\n    {strip}\n    <p>b</p>\n    {/strip}\n{/if}');
      check('{strip}<p>a</p><div>{/strip} {strip}</div>{/strip}', '{strip}\n<p>a</p>\n<div>\n{/strip}\n{strip}</div>{/strip}');
      check('<p>a{literal}{{/literal}b</p>', '<p>a{literal}{{/literal}b</p>');
      check('{strip}<div>{/strip}<p>a</p>{strip}</div>{/strip}', '{strip}<div>{/strip}\n    <p>a</p>\n{strip}</div>{/strip}');
      check('{strip}\n<p>b</p>\n<div>\n{/strip}\n<p>a</p>\n{strip}\n</div>\n{/strip}', '{strip}\n<p>b</p>\n<div>\n{/strip}\n    <p>a</p>\n{strip}\n</div>\n{/strip}');
    });

    it('is off in {literal}', () => {
      check('{literal}\n{if $a}\n<p>{b  c}</p>\n{/if}\n{/literal}', '{literal}\n{if $a}\n<p>{b c}</p>\n{/if}\n{/literal}');
    });

    it('has scripts and styles with no tags in them', () => {
      check('{literal}<script>if(a){b({c:1});}</script><style>a{b:c}</style>{/literal}',
        '{literal}\n<script>\n    if (a) {\n        b({\n            c: 1\n        });\n    }\n</script>\n<style>\n    a {\n        b: c\n    }\n</style>\n{/literal}');
      check(`${mark}<script>a( {});</script>`, `${mark}<script>\n    a({});\n</script>`);
      check(`${mark}<script>{ a(); }<% if b %>\nc();\n<% end %></script>`, `${mark}<script>\n    {\n        a();\n    }\n    <% if b %>\n        c();\n    <% end %>\n</script>`);
    });

    describe('in scripts', () => {
      // Each script on its own, in a page that is Smarty.
      const script = (source, lines, options) => check(`${mark}<script>${source}</script>`, `${mark}<script>\n${lines.map(line => line && '    ' + line).join('\n')}\n</script>`, options);
      const keeps = source => check(`${mark}<script>${source}</script>`, `${mark}<script>${source}</script>`);

      it('has values that are names, or part of one', () => {
        script('var user={$user|json_encode},a_{$b}_c={func a=b};{$d}({$e.f},g.{$h});', ['var user = {$user|json_encode},', '    a_{$b}_c = {func a=b};', '{$d}({$e.f}, g.{$h});']);
        script('{include file="a.js"}\nb();', ['{include file="a.js"}', 'b();']);
      });

      it('has tags in strings, with any quotes', () => {
        script(`a('{$b['c']}',"{l s="d" js=1}{if $e}f{/if}",'{$g|h:'}'}');`, [`a('{$b['c']}', "{l s="d" js=1}{if $e}f{/if}", '{$g|h:'}'}');`]);
        script('a(`{$b["`"]}`);', ['a(`{$b["`"]}`);']);
      });

      it('has sections that indent what is in them', () => {
        script('{if $a}b();{elseif $c}d();{else}e();{/if}\nf();', ['{if $a}', '    b();', '{elseif $c}', '    d();', '{else}', '    e();', '{/if}', 'f();']);
        script('x={a:1,{foreach $b as $c}{$c}:{$c.d},{/foreach}e:2};y=[{foreach $b as $c}\n{$c},\n{/foreach}];',
          ['x = {', '    a: 1,', '    {foreach $b as $c}', '        {$c}: {$c.d},', '    {/foreach}', '    e: 2', '};', 'y = [{foreach $b as $c}', '        {$c},', '    {/foreach}', '];']);
      });

      it('leaves sections in an expression inline, and keeps branches that open brackets', () => {
        script('a={if $b}1{else}2{/if};', ['a = {if $b}1{else}2{/if};']);
        const kept = '{if $a}\nb(function(){\n{else}\nc(function(){\n{/if}\nd( );\n});';
        check(`${mark}<script>${kept}e();</script>`, `${mark}<script>\n    ${kept}\n    e();\n</script>`);
      });

      it('has comments and assignments, which are not values', () => {
        script('{* a *}\nb();{* c *}\n{assign var="d" value=1}{$e=2}\nf();', ['{* a *}', 'b(); {* c *}', '{assign var="d" value=1} {$e=2}', 'f();']);
      });

      it('has {literal} and {strip} level with the code in them', () => {
        script('{literal}\nif(a){b({c:1});}\n{/literal}\nvar d="{$e}";\n{strip}\nf();\n{/strip}', ['{literal}', 'if (a) {', '    b({', '        c: 1', '    });', '}', '{/literal}', 'var d = "{$e}";', '{strip}', 'f();', '{/strip}']);
        script('{literal}\nfunction a(){\nif(b){{/literal}\nc({$d});\n{literal}}\ne={/literal}{$f}{literal};}\n{/literal}',
          ['{literal}', 'function a() {', '    if (b) {{/literal}', '        c({$d});', '        {literal}', '    }', '    e = {/literal}{$f}{literal};', '}', '{/literal}']);
      });

      it('has tags that hold the end of a script', () => {
        script('a( );{$b|c:"</script>"};\n{* </script> *}\nd( );', ['a();', '{$b|c:"</script>"};', '{* </script> *}', 'd();']);
        const all = [`${mark}<script>a( );{b </script>}`, `${mark}<script>a( );{php}</script>{/php}<p>  c`, `${mark}<style>{b </style>}`, `${mark}<pre>{* </pre> *}  a</pre>`];
        all.forEach(source => check(source, source));
        check('<script>a({$b|c:"</script>"} );</script>', '<script>\n    a({$b|c:"</script>"});\n</script>', { js: { templating: ['smarty'] } });
      });

      it('goes by the {literal} around the script', () => {
        check('{literal}<script>a={$b:1};c="{/literal}{$d}{literal}";</script>\n{if $c}\n{/literal}\n{if $c}\n<p>d</p>\n{/if}',
          '{literal}\n<script>\n    a = {\n        $b: 1\n    };\n    c = "{/literal}{$d}{literal}";\n</script>\n{if $c}\n{/literal}\n{if $c}\n    <p>d</p>\n{/if}');
      });

      it('has {ldelim} and {rdelim} as braces', () => {
        script('$(function(){ldelim}a({ldelim}b:"{ldelim}c{rdelim}"{rdelim});if(d){ldelim}{rdelim}else {ldelim}e();}{rdelim});',
          ['$(function() {ldelim}', '    a({ldelim}', '        b: "{ldelim}c{rdelim}"', '    {rdelim});', '    if (d) {ldelim}{rdelim} else {ldelim}', '        e();', '    }', '{rdelim});']);
      });

      it('has no {rdelim} as a brace right after a `{`, which would be one tag', () => {
        script('if(a){ {rdelim}\nb();', ['if (a) { {rdelim}', '    b();']);
      });

      it('has a blank line before a function, but not after {literal}', () => {
        script('{* a *}\nfunction b(){}\n{literal}\nfunction c(){}\n{/literal}', ['{* a *}', '', 'function b() {}', '{literal}', 'function c() {}', '{/literal}']);
      });

      it('can be next to a number, a `$` or a `#`', () => {
        script('a=1{$b}+{$b}2;$("#{$c}");', ['a = 1 {$b} + {$b}2;', '$("#{$c}");']);
      });

      it('keeps the source if a tag is in several pieces', () => {
        keeps('a( );// {* b\n c *}\nd( );');
        keeps('a( );b=/{$c|d:"/ "}/;');
        keeps('a=`${b}`;');
      });

      it('keeps the source if the page has Smarty, but the options for JavaScript do not', () => {
        const kept = `${mark}<script>a( {$b});</script>`;
        for (const templating of [
            ['php'],
            ['none'],
            ['smarty', 'django']
          ]) {
          check(kept, kept, { js: { templating } });
        }
      });

      it('goes by the options for JavaScript', () => {
        script('a({b:1});', ['a({', '    b: 1', '});'], { js: { templating: ['php'] } });
        check('<script>a({$b});</script>', '<script>\n    a({$b});\n</script>', { js: { templating: ['smarty'] } });
        check('<script>a({$b});</script>', '<script>\n    a({\n        $b\n    });\n</script>');
        check('<script>a({$b},{{ c }});</script>', '<script>\n    a({\n        $b\n    }, {{ c }});\n</script>', { js: { templating: ['smarty', 'django'] } });
      });
    });

    describe('in styles', () => {
      const style = (source, lines, options) => check(`${mark}<style>${source}</style>`, `${mark}<style>\n${lines.map(line => line && '    ' + line).join('\n')}\n</style>`, options);

      it('has values in selectors, values, strings and urls', () => {
        style('.a{$b},#{$c}{color:#{$d};{$e}:{$f}px;g:url({$h["i)"]}.png);j:"{$k["l"]}"}',
          ['.a{$b},', '#{$c} {', '    color: #{$d};', '    {$e}: {$f}px;', '    g: url({$h["i)"]}.png);', '    j: "{$k["l"]}"', '}']);
        check(`${mark}<style>#{$a|b:"\n}"} d{e:f({$g} ,1)}</style>`, `${mark}<style>\n    #{$a|b:"\n}"} d {\n        e: f({$g}, 1)\n    }\n</style>`);
      });

      it('is off for CSS that only looks like it', () => {
        style('a{color:red}b{c:d;}{* e *}\n@media f{g{h:i}}', ['a {', '    color: red', '}', '', 'b {', '    c: d;', '}{* e *}', '@media f {', '    g {', '        h: i', '    }', '}']);
      });

      it('has values that look like calls', () => {
        style('a{b:c(d,1)}', ['a {', '    b: c(d, 1)', '}']);
      });

      it('has sections, comments and {literal}', () => {
        style('{literal}\na{b:c}\n{/literal}\n{if $d}\ne{f:{if $g}h{else}i{/if};{if $j}k:l;{/if}}\n{/if}',
          ['{literal}', 'a {', '    b: c', '}', '{/literal}', '', '{if $d}', '    e {', '        f: {if $g}h{else}i{/if};', '        {if $j}', '            k: l;', '        {/if}', '    }', '{/if}']);
      });

      it('has {ldelim} and {rdelim} as braces', () => {
        const kept = '{if $a}\nb  {ldelim}\n{else}\nc{ldelim}\n{/if}\nd:e\n{rdelim}';
        check(`${mark}<style>${kept}f{g:h}</style>`, `${mark}<style>\n    ${kept}\n\n    f {\n        g: h\n    }\n</style>`);
        style('a{ldelim}b:{$c}{rdelim}\nd {ldelim}e:f;{rdelim}', ['a {ldelim}', '    b: {$c}', '{rdelim}', '', 'd {ldelim}', '    e: f;', '{rdelim}']);
      });

      it('has no {rdelim} as a brace right after a `{`, which would be one tag', () => {
        style('a{ {rdelim}\nb{c:d}', ['a {', '    {rdelim}', '    b {', '        c: d', '    }']);
      });

      it('keeps the source if a tag is in several pieces', () => {
        check(`${mark}<style>a{b:c}/* {$d|e:"*/"} */</style>`, `${mark}<style>a{b:c}/* {$d|e:"*/"} */</style>`);
      });

      it('keeps the source if the page has Smarty, but the options for CSS do not', () => {
        const kept = `${mark}<style>a{b:{$c}}</style>`;
        check(kept, kept, { css: { templating: ['php'] } });
      });

      it('goes by the options for CSS', () => {
        check('<style>a{b:{$c}}</style>', '<style>\n    a {\n        b: {$c}\n    }\n</style>', { css: { templating: ['smarty'] } });
      });
    });

    it('keeps {php}, which is not HTML', () => {
      check('<div>{php}\n if ($a) {\n  echo "<p>";\n }{/php}</div>', '<div>{php}\n if ($a) {\n  echo "<p>";\n }{/php}</div>');
    });

    it('turns Django and Handlebars off, but not ERB and PHP', () => {
      check(`${mark}{{ a  b }} {% if c %}\nd\n{% endif %}`, `${mark}{{ a  b }} {% if c %}\nd\n{% endif %}`);
      check(`${mark}<?php if ($a) { ?><p>b</p><?php } ?><% if c %><p>d</p><% end %>`, `${mark}<?php if ($a) { ?>\n    <p>b</p>\n<?php } ?><% if c %>\n    <p>d</p>\n<% end %>`);
    });

    it('needs a whole section, unless the options name it', () => {
      const source = '{if $a  eq "b"}\n<p>c</p>';
      check(source, '{if $a eq "b"}\n<p>c</p>');
      check(source, '{if $a eq "b"}\n<p>c</p>', { templating: 'auto' });
      check(source, source, { templating: ['smarty'] });
      check(source, source, { html: { templating: 'smarty, erb' } });
      check('{if $a}\n<p>b</p>\n{/if}', '{if $a}\n<p>b</p>\n{/if}', { templating: ['php'] });
    });

    it('is off if the options name it with Django or Handlebars', () => {
      check('{if $a}\n<p>b</p>\n{/if}{% if c %}<p>d</p>{% endif %}', '{if $a}\n<p>b</p>\n{/if}{% if c %}\n    <p>d</p>\n{% endif %}', { templating: ['smarty', 'django'] });
      check('{if $a}\n<p>b</p>\n{/if}{{#if c}}<p>d</p>{{/if}}', '{if $a}\n<p>b</p>\n{/if}{{#if c}}\n    <p>d</p>\n{{/if}}', { templating: ['smarty', 'handlebars'] });
    });

    it('is not damaged if it has other delimiters', () => {
      for (const source of ['<div>\n    <{if $a}>b<{/if}>c <{* e *}>\n</div>', '<b <{if $a}> class="b<{$c}>" id=<{d}> <{/if}>>e</b>', '<p>{{if $a}}b{{/if}}</p>', '<p>[{if $a}]b[{/if}]</p>', '<p>{ if $a }b{ /if }</p>']) {
        check(source, source);
        check(source, source, { templating: ['smarty'] });
      }
      check('<div><{$a}> b</div>', '<div><{$a}> b</div>');
    });
  });

  describe('Angular', () => {
    it('has blocks that indent what is in them', () => {
      check('<ul>@for (a of b; track a.id) {<li>{{ a.c }}</li>} @empty {<li>none</li>}</ul>',
        '<ul>\n    @for (a of b; track a.id) {\n        <li>{{ a.c }}</li>\n    } @empty {\n        <li>none</li>\n    }\n</ul>');
      check('@switch (a) {\n@case (1) {\n<p>b</p>\n}\n@default {\n<p>c</p>\n}\n}',
        '@switch (a) {\n    @case (1) {\n        <p>b</p>\n    }\n    @default {\n        <p>c</p>\n    }\n}');
      check('@if (a) {\n<p>b</p>\nc}', '@if (a) {\n    <p>b</p>\n    c}');
      check('<p>a@if (b) {c} @else if (d) {e}.</p>', '<p>a@if (b) {c} @else if (d) {e}.</p>');
    });

    it('has no values in scripts, so those can end in what looks like one', () => {
      check('<script>a("{{ b }}</script>"}}</script>', '<script>\n    a("{{ b }}\n</script>\n"}}</script>', { templating: ['angular'] });
    });

    it('has blocks that can be empty', () => {
      check('@if (a) {\n} @else {\n<p>b</p>\n}', '@if (a) {\n} @else {\n    <p>b</p>\n}');
      check('@if (a) {\n}\n<!-- c -->\n@else {\n<p>b</p>\n}', '@if (a) {\n}\n<!-- c -->\n@else {\n    <p>b</p>\n}');
    });

    it('keeps the lines between a block and the next', () => {
      check('@if (a) {\n<p>b</p>\n}\n\n@else {\n<p>d</p>\n}\n<p>e</p>', '@if (a) {\n    <p>b</p>\n}\n\n@else {\n    <p>d</p>\n}\n<p>e</p>');
    });

    it('lines up a comment between two blocks with them', () => {
      for (const [start, next] of [
          ['@if (a) {', '@else {'],
          ['@if (a) {', '@else if (b) {'],
          ['@for (a of b; track a) {', '@empty {'],
          ['@defer {', '@placeholder {']
        ]) {
        const middle = `}\n\n<!-- c -->\n<!-- d -->\n${next}`;
        check(`<div>${start}<p>b</p>${middle}<p>f</p>}</div>`,
          `<div>\n${start}\n    <p>b</p>\n${middle}\n    <p>f</p>\n}\n`.replace(/\n(?=.)/g, '\n    ') + '</div>');
      }
      check('@switch (a) {\n@case (1) {<p>b</p>}\n<!-- c -->\n@default {<p>d</p>}\n}',
        '@switch (a) {\n    @case (1) {\n        <p>b</p>\n    }\n    <!-- c -->\n    @default {\n        <p>d</p>\n    }\n}');
      check('<p>a @if (b) {c}\n<!-- d -->\n@else {e}</p>', '<p>\n    a @if (b) {c}\n    <!-- d -->\n    @else {e}\n</p>');
      check('<p>a @if (b) {c} <!-- d --> @else {e}</p>', '<p>a @if (b) {c} <!-- d --> @else {e}</p>');
    });

    it('indents a comment in a block', () => {
      check('@if (a) {\n<p>b</p>\n<!-- c -->\n} @else {\n<!-- d -->\n<p>e</p>\n}', '@if (a) {\n    <p>b</p>\n    <!-- c -->\n} @else {\n    <!-- d -->\n    <p>e</p>\n}');
    });

    it('has values, messages and @let as one token', () => {
      check('@if (a) {\n@let b = { c: 1,  d: "  " };\n{{ {e: {f:  "}}"} } }}\n{g, plural,  =1 {one}\n other {{{ g }}}}\n}',
        '@if (a) {\n    @let b = { c: 1,  d: "  " };\n    {{ {e: {f:  "}}"} } }}\n    {g, plural,  =1 {one}\n other {{{ g }}}}\n}');
    });

    it('has text with an @ or a brace', () => {
      check('@if (a) {<p>b@c.d {e @ f  {</p>}  }', '@if (a) {\n    <p>b@c.d {e @ f {</p>\n}\n}');
    });

    it('needs a whole block, unless the options name it', () => {
      check('@if (a  && b) {\n<p>c</p>', '@if (a && b) {\n<p>c</p>');
      check('@if (a  && b) {\n<p>c</p>', '@if (a  && b) {\n<p>c</p>', { templating: ['angular'] });
      check('a }  @else {', 'a } @else {', { templating: ['angular'] });
      check('@if (a) {\n<p>c</p>\n}', '@if (a) {\n<p>c</p>\n}', { templating: ['php'] });
      check('@model A\n@if (a) {\n<p>c</p>\n}', '@model A\n@if (a) {\n<p>c</p>\n}');
    });

    it('can be with other languages', () => {
      check('@if (a) {<% if b %><p>c</p><% end %>}', '@if (a) {<% if b %>\n    <p>c</p>\n<% end %>}');
      check('@if (a) {\n{{#if b}}\n<p>c</p>\n{{else}}\n{{ d }}\n{{/if}}\n}', '@if (a) {\n    {{#if b}}\n        <p>c</p>\n    {{else}}\n        {{ d }}\n    {{/if}}\n}');
      check('{if $a}@if (b) {<p>c</p>}{/if}', '{if $a}@if (b) {\n    <p>c</p>\n}{/if}', { templating: ['angular', 'smarty'] });
    });

    it('is off in scripts and styles', () => {
      check('@if (a) {b}<script>/* @if (c) { */ d( );</script>', '@if (a) {b}\n<script>\n    /* @if (c) { */ d();\n</script>');
      check('<script>a( );</script>', '<script>\n    a();\n</script>', { templating: ['angular'] });
      check('<style>a{b:c}</style>', '<style>\n    a {\n        b: c\n    }\n</style>', { templating: ['angular'] });
    });
  });

  describe('optional wrappers', () => {
    const languages = {
      django: ['{% if a %}', '{% endif %}'],
      handlebars: ['{{#if a}}', '{{/if}}']
    };
    for (const [language, [start, end]] of Object.entries(languages)) {
      const flat = `<main>\n${start}<div class="w">${end}\n<p>one</p>\n<p>two</p>\n${start}</div>${end}\n<p>after</p>\n</main>`;

      it(`indent their content in ${language}, and line up their edges`, () => {
        check(flat, `<main>\n    ${start}<div class="w">${end}\n        <p>one</p>\n        <p>two</p>\n    ${start}</div>${end}\n    <p>after</p>\n</main>`);
      });

      it(`do not indent it in ${language} if the option is off`, () => {
        check(flat, `<main>\n    ${start}<div class="w">${end}\n    <p>one</p>\n    <p>two</p>\n    ${start}</div>${end}\n    <p>after</p>\n</main>`, { indent_optional_wrappers: false });
      });
    }

    it('keep edges that have a line for each tag', () => {
      check('{% if a %}\n<div>\n{% endif %}\n<p>x</p>\n{% if a %}\n</div>\n{% endif %}\n<p>y</p>',
        '{% if a %}\n    <div>\n{% endif %}\n    <p>x</p>\n{% if a %}\n    </div>\n{% endif %}\n<p>y</p>');
    });

    it('can be inline elements', () => {
      check('<h1>\n{% if a %}<a href="{{ b }}">{% endif %}\n{{ c }}\n{% if a %}</a>{% endif %}\n</h1>',
        '<h1>\n    {% if a %}<a href="{{ b }}">{% endif %}\n        {{ c }}\n    {% if a %}</a>{% endif %}\n</h1>');
      check('<p>x {% if a %}<b>{% endif %}c{% if a %}</b>{% endif %}, d</p>', '<p>x {% if a %}<b>{% endif %}c{% if a %}</b>{% endif %}, d</p>');
      check('<p>{% if a %}<b>{% endif %} c {% if a %}</b>{% endif %}</p>', '<p>{% if a %}<b>{% endif %} c {% if a %}</b>{% endif %}</p>');
    });

    it('have their content on its own lines if it has block elements, or is too long', () => {
      check('{% if a %}<div>{% endif %}<p>x</p>{% if a %}</div>{% endif %}', '{% if a %}<div>{% endif %}\n    <p>x</p>\n{% if a %}</div>{% endif %}');
      check('{% if a %}<div>{% endif %}x{% if a %}</div>{% endif %}', '{% if a %}<div>{% endif %}x{% if a %}</div>{% endif %}');
      check('{% if a %}<div>{% endif %} some words that are too long {% if a %}</div>{% endif %}',
        '{% if a %}<div>{% endif %}\n    some words that are too long\n{% if a %}</div>{% endif %}', { wrap_line_length: 42 });
    });

    it('can hold others of the same element, and have different conditions', () => {
      check('{% for a in b %}\n{% if c %}<div>{% endif %}\n<div>x</div>\n{% if d %}<div>{% endif %}\ny\n{% if d %}</div>{% endif %}\n{% if e %}</div>{% endif %}\n{% endfor %}',
        '{% for a in b %}\n    {% if c %}<div>{% endif %}\n        <div>x</div>\n        {% if d %}<div>{% endif %}\n            y\n        {% if d %}</div>{% endif %}\n    {% if e %}</div>{% endif %}\n{% endfor %}');
    });

    // Without the wrapper, a new space would show, and so would a lost one.
    it('get no space where there was none, and lose none, even if they are block elements', () => {
      check('<p>x{% if a %}<div>{% endif %}y{% if a %}</div>{% endif %}z</p>', '<p>x{% if a %}<div>{% endif %}y{% if a %}</div>{% endif %}z</p>');
      check('<p>x{% if a %}<div>{% endif %} y {% if a %}</div>{% endif %}z</p>', '<p>x{% if a %}<div>{% endif %} y {% if a %}</div>{% endif %}z</p>');
      check('{% for a in b %}{% if a %}<div>{% endif %}<p>x</p>y{% if a %}</div>{% endif %}{% endfor %}',
        '{% for a in b %}{% if a %}<div>{% endif %}\n    <p>x</p>\n    y{% if a %}</div>{% endif %}{% endfor %}');
    });

    it('can be empty', () => {
      check('{% if a %}<div>{% endif %}{% if a %}</div>{% endif %}', '{% if a %}<div>{% endif %}{% if a %}</div>{% endif %}');
    });

    it('are not made from closing tags, or elements that end themselves or stay as they are', () => {
      check('{% if a %}</b>{% endif %}\nx\n{% if a %}</b>{% endif %}', '{% if a %}</b>{% endif %}\nx\n{% if a %}</b>{% endif %}');
      check('{% if a %}<b/>{% endif %}\nx\n{% if a %}</b>{% endif %}', '{% if a %}<b />{% endif %}\nx\n{% if a %}</b>{% endif %}');
      check('{% if a %}<b>{% endif %}\nx\n{% if a %}</b>{% endif %}', '{% if a %}<b>{% endif %}\nx\n{% if a %}</b>{% endif %}', { unformatted: ['b'] });
    });

    it('need both edges, in the same element', () => {
      check('{% if a %}<div>{% endif %}\nx\n</div>', '{% if a %}\n<div>\n    {% endif %}\n    x\n</div>');
      check('<ul>\n{% if a %}<div>{% endif %}\nx\n</ul>\n{% if a %}</div>{% endif %}', '<ul>\n    {% if a %}\n    <div>\n        {% endif %}\n        x\n</ul>\n{% if a %}</div>{% endif %}');
    });
  });

  describe('sections where every branch opens an element', () => {
    const start = '{% if a %}<div class="w">{% else %}<div>{% endif %}';

    it('start one element, which a closing tag ends', () => {
      check(`<section>\n${start}\ntext\n</div>\n<p>after</p>\n</section>`, `<section>\n    ${start}\n        text\n    </div>\n    <p>after</p>\n</section>`);
      check(`<section>${start}<p>x</p></div><p>after</p></section>`, `<section>\n    ${start}\n        <p>x</p>\n    </div>\n    <p>after</p>\n</section>`);
      check('{{#if a}}<div class="w">{{else}}<div>{{/if}}\n<p>x</p>\n</div>\n<p>y</p>', '{{#if a}}<div class="w">{{else}}<div>{{/if}}\n    <p>x</p>\n</div>\n<p>y</p>');
    });

    it('can have a line for each tag, more branches, and other elements', () => {
      check('{% if a %}\n<div class="w">\n{% elif b %}\n<div class="v">\n{% else %}\n<h2>t</h2>\n<div>\n{% endif %}\n<p>x</p>\n</div>\n<p>y</p>',
        '{% if a %}\n    <div class="w">\n{% elif b %}\n    <div class="v">\n{% else %}\n    <h2>t</h2>\n    <div>\n{% endif %}\n    <p>x</p>\n</div>\n<p>y</p>');
      check('{% if a %}{% if b %}<div b>{% else %}<div c>{% endif %}{% else %}<div>{% endif %}\n<p>x</p>\n</div>\ny',
        '{% if a %}{% if b %}<div b>{% else %}<div c>{% endif %}{% else %}<div>{% endif %}\n    <p>x</p>\n</div>\ny');
    });

    it('can open different elements, if a section closes them', () => {
      check('<ul>\n{% if a %}<a href="b">{% else %}<span>{% endif %}\nc\n{% if a %}</a>{% else %}</span>{% endif %}\n</ul>',
        '<ul>\n    {% if a %}<a href="b">{% else %}<span>{% endif %}\n        c\n    {% if a %}</a>{% else %}</span>{% endif %}\n</ul>');
      check('<p>x {% if a %}<b>{% else %}<i>{% endif %}c{% if a %}</b>{% else %}</i>{% endif %}, d</p>', '<p>x {% if a %}<b>{% else %}<i>{% endif %}c{% if a %}</b>{% else %}</i>{% endif %}, d</p>');
    });

    it('can close an element that starts outside', () => {
      check('<div>\n<p>x</p>\n{% if a %}\n<p>y</p>\n</div>\n{% else %}\n</div>\n{% endif %}\n<p>z</p>',
        '<div>\n    <p>x</p>\n{% if a %}\n    <p>y</p>\n    </div>\n{% else %}\n    </div>\n{% endif %}\n<p>z</p>');
    });

    it('can be inside each other', () => {
      check(`${start}\n<div>\n${start}\nx\n</div>\n</div>\n</div>\n<p>y</p>`, `${start}\n    <div>\n        ${start}\n            x\n        </div>\n    </div>\n</div>\n<p>y</p>`);
    });

    it('treat whitespace as in one element', () => {
      check(`${start} x </div>`, `${start}x</div>`);
      check(`a${start}some words that are too long</div>b`, `a\n${start}\n    some words that are too long\n</div>\nb`, { wrap_line_length: 60 });
      check('a{% if a %}<b>{% else %}<b c>{% endif %} x </b>d', 'a{% if a %}<b>{% else %}<b c>{% endif %} x </b>d');
    });

    it('keep a space that shows beside other content in a branch', () => {
      check('<div>x {% if a %}y</div>{% else %}</div>{% endif %}z', '<div>x {% if a %}y</div>{% else %}</div>{% endif %}\nz');
      check('<div>x {% if a %}</div>{% else %}</div>{% endif %}', '<div>x{% if a %}</div>{% else %}</div>{% endif %}');
      check('x{% if a %}y<div>{% else %}<div>{% endif %} z</div>', 'x{% if a %}y<div>{% else %}<div>{% endif %}z</div>');
      check('{% if a %}<div>y{% else %}<div>{% endif %} z</div>', '{% if a %}<div>y{% else %}<div>{% endif %} z</div>');
      check('<div>x{% if a %}</div>{% else %}</div>y{% endif %}z', '<div>x{% if a %}</div>{% else %}</div>y{% endif %}z');
    });

    it('can wrap beside the tag of a block element in a branch, but not of an inline one', () => {
      check('<div>x{% if a %}</div>{% else %}words</div>{% endif %}', '<div>\n    x{% if a %}</div>{% else %}words\n    </div>\n{% endif %}', { wrap_line_length: 32 });
      check('<b>x{% if a %}</b>{% else %}words</b>{% endif %}', '<b>x{% if a %}</b>{% else %}words</b>{% endif %}', { wrap_line_length: 32 });
    });

    it('are found past elements that are not HTML inside', () => {
      check('{% if a %}<style>{{ b }}</b><div></style><div>{% else %}<div>{% endif %}<p>x</p></div>',
        '{% if a %}\n    <style>{{ b }}</b><div></style>\n    <div>\n{% else %}\n    <div>\n{% endif %}\n    <p>x</p>\n</div>');
    });

    it('indent their content whatever indent_optional_wrappers says', () => {
      check(`${start}<p>x</p></div>`, `${start}\n    <p>x</p>\n</div>`, { indent_optional_wrappers: false });
    });

    it('do not change others: branches that do not open the same number, and ends that do not fit', () => {
      for (const source of [
          '{% if a %}<b>{% else %}<b><i>{% endif %}x</b>',
          '{% if a %}<b>{% else %}<i>{% endif %}x</b>',
          '{% if a %}<b>{% else %}c{% endif %}x</b>',
          '{% if a %}<b>{% else %}<b c>{% endif %}x{% if a %}</b>{% endif %}',
          '<b>{% if a %}<i>{% else %}<i c>{% endif %}x</b></i>',
          '<b>{% if a %}<i>{% endif %}{% if b %}</b>{% endif %}{% if a %}</i>{% endif %}',
        ]) {
        check(source, source);
      }
    });
  });

  describe('sections with tags of several elements', () => {
    const pair = '{% if a %}<div><section>{% endif %}';

    it('indent the content once, and line up their edges', () => {
      check(`${pair}<p>x</p>{% if a %}</section></div>{% endif %}<p>y</p>`, `${pair}\n    <p>x</p>\n{% if a %}</section></div>{% endif %}\n<p>y</p>`);
      check('{{#if a}}\n<div>\n<section>\n{{else}}\n<article>\n{{/if}}\n<p>x</p>\n{{#if a}}\n</section>\n</div>\n{{else}}\n</article>\n{{/if}}\n<p>y</p>',
        '{{#if a}}\n    <div>\n    <section>\n{{else}}\n    <article>\n{{/if}}\n    <p>x</p>\n{{#if a}}\n    </section>\n    </div>\n{{else}}\n    </article>\n{{/if}}\n<p>y</p>');
    });

    it('get no space between the tags of block elements', () => {
      check('{% if a %}<div> <p>{% endif %}x{% if a %}</p> </div>{% endif %}', '{% if a %}<div><p>{% endif %}x{% if a %}</p></div>{% endif %}');
      check('{% if a %}<b> <i>{% endif %}x{% if a %}</i> </b>{% endif %}', '{% if a %}<b> <i>{% endif %}x{% if a %}</i> </b>{% endif %}');
    });

    it('can have an end for each element', () => {
      check('{% if a %}<div a><section>{% else %}<div><section>{% endif %}<p>x</p></section><p>y</p></div><p>z</p>',
        '{% if a %}<div a><section>{% else %}<div><section>{% endif %}\n    <p>x</p>\n</section>\n    <p>y</p>\n</div>\n<p>z</p>');
    });

    it('can have sections of their own for each element', () => {
      const first = '{% if a %}<b>{% endif %}';
      const second = '{% if b %}<i>{% endif %}';
      check(`{% if c %}\n${first}\n${second}\n{% endif %}\nx\n{% if c %}\n{% if b %}</i>{% endif %}\n{% if a %}</b>{% endif %}\n{% endif %}\n<p>y</p>`,
        `{% if c %}\n    ${first}\n    ${second}\n{% endif %}\n    x\n{% if c %}\n    {% if b %}</i>{% endif %}\n    {% if a %}</b>{% endif %}\n{% endif %}\n<p>y</p>`);
    });

    it('can end one element and start the next', () => {
      check('<div>\n{% if a %}\n</div>\n<div>\n{% endif %}\n</div>', '<div>\n{% if a %}\n    </div>\n    <div>\n{% endif %}\n</div>');
      check('<div>{% if a %}</div><section>{% else %}</div><section b>{% endif %}<p>y</p></section>z',
        '<div>{% if a %}</div><section>{% else %}</div><section b>{% endif %}\n    <p>y</p>\n</section>\nz');
      check('<p>a <b>c{% if a %}</b><i>{% else %}</b><u>{% endif %}d{% if a %}</i>{% else %}</u>{% endif %} e</p>',
        '<p>a <b>c{% if a %}</b><i>{% else %}</b><u>{% endif %}d{% if a %}</i>{% else %}</u>{% endif %} e</p>');
    });

    it('can do that in a loop', () => {
      const split = '{% if a %}</ul><ul>{% endif %}';
      check(`<ul>{% for b in c %}<li>x</li>${split} {% endfor %}</ul><p>y</p>`, `<ul>\n{% for b in c %}\n    <li>x</li>\n    ${split}\n{% endfor %}\n</ul>\n<p>y</p>`);
    });

    it('can end elements that start apart', () => {
      check('<ul>\n<li>x\n{% if a %}</li></ul>{% else %}</li></ul>{% endif %}\n<p>y</p>', '<ul>\n    <li>x\n{% if a %}</li></ul>{% else %}</li></ul>{% endif %}\n<p>y</p>');
      check('<ul>\n{% if a %}<li b>{% else %}<li>{% endif %}\nx\n{% if a %}</li></ul>{% else %}</li></ul>{% endif %}\n<p>y</p>',
        '<ul>\n    {% if a %}<li b>{% else %}<li>{% endif %}\n        x\n{% if a %}</li></ul>{% else %}</li></ul>{% endif %}\n<p>y</p>');
    });

    it('keep what comes after them if an element in a branch has no end', () => {
      check('<span>{{#if a}}</span><span><a>{{#if b}}<a>{{/if}}</a>{{/if}}</span>c',
        '<span>{{#if a}}</span><span><a>{{#if b}}<a>{{/if}}</a>{{/if}}</span>c');
    });
  });

  describe('attributes', () => {
    const force = more => Object.assign({ wrap_attributes: 'force' }, more);
    const expand = more => Object.assign({ wrap_attributes: 'force-expand-multiline' }, more);

    it('wrap if the tag is too long', () => {
      check('<div aa="1" bb="2" cc="3">x</div>', '<div aa="1" bb="2"\n    cc="3">x</div>', { wrap_line_length: 20 });
    });

    it('have a line each with force, except for the first', () => {
      check('<div a="1" b="2" c><p>x</p></div>', '<div a="1"\n    b="2"\n    c>\n    <p>x</p>\n</div>', force());
      check('<input a="1" b="2"/>', '<input a="1"\n    b="2" />', force());
      check('<div a="1">x</div><br>', '<div a="1">x</div>\n<br>', force());
    });

    it('all have a line each with force-expand-multiline, and so does the end of the tag', () => {
      check('<div a="1" b="2"><p>x</p></div>', '<div\n    a="1"\n    b="2"\n>\n    <p>x</p>\n</div>', expand());
      check('<input a="1" b="2"/>', '<input\n    a="1"\n    b="2"\n/>', expand());
      check('<div a="1">x</div><br>', '<div a="1">x</div>\n<br>', expand());
    });

    it('are only forced to wrap if there are enough of them', () => {
      check('<b a="1" b="2" c="3">x</b> <i a="1" b="2">y</i>', '<b a="1"\n    b="2"\n    c="3">x</b> <i a="1" b="2">y</i>', force({ wrap_attributes_min_attrs: 3 }));
      check('<div a="1">x</div>', '<div\n    a="1"\n>x</div>', expand({ wrap_attributes_min_attrs: 1 }));
      // Fewer still wrap if the tag is too long, and then the end of the tag does too.
      check('<div aa="1" bb="2" cc="3">x</div>', '<div aa="1" bb="2"\n    cc="3"\n>x</div>', expand({ wrap_attributes_min_attrs: 4, wrap_line_length: 20 }));
    });

    it('have their own indent', () => {
      check('<div a="1" b="2"><p>x</p></div>', '<div a="1"\n        b="2">\n    <p>x</p>\n</div>', force({ wrap_attributes_indent_size: 8 }));
    });

    it('keep their lines with preserve', () => {
      const preserve = more => Object.assign({ wrap_attributes: 'preserve' }, more);
      const source = '<div\n    a="1"\n\n    b="2" c="3"\n>x</div>';
      check(source, source, preserve());
      check(source, '<div\n    a="1"\n    b="2" c="3"\n>x</div>', preserve({ preserve_newlines: false }));
      check(source, '<div a="1" b="2" c="3">x</div>');
    });

    it('wrap in the tag of preformatted text, but not of an unformatted element', () => {
      check('<pre a="1" b="2">x\n  y</pre>', '<pre a="1"\n    b="2">x\n  y</pre>', force());
      check('<pre a="1" b="2"></pre>', '<pre a="1"\n    b="2"></pre>', force());
      check('<pre a="1" b="2">x\n  y</pre>', '<pre a="1" b="2">x\n  y</pre>', force({ unformatted: ['pre'] }));
    });

    it('may start with "="', () => {
      check('<a =b c="d">x</a>', '<a =b c="d">x</a>');
      check('<div = b>x</div>', '<div =b>x</div>');
    });

    it('do not wrap in templating tags, or in a doctype', () => {
      check('<!DOCTYPE html PUBLIC "a" "b">', '<!DOCTYPE html PUBLIC "a" "b">', expand());
      check('{{#if a b c}}\n<p>x</p>\n{{/if}}', '{{#if a b c}}\n    <p>x</p>\n{{/if}}', expand());
    });

    describe('that are aligned', () => {
      const align = (mode, more) => Object.assign({ wrap_attributes: mode }, more);
      const all = ['force-aligned', 'aligned-multiple', 'preserve-aligned'];

      it('line up with the first one', () => {
        check('<div a="1" b="2" c><p>x</p></div>', '<div a="1"\n     b="2"\n     c>\n    <p>x</p>\n</div>', align('force-aligned'));
        check('<div><input a="1" b="2"/></div>', '<div><input a="1"\n            b="2" /></div>', align('force-aligned'));
        check('<div><p>Read <a b="1" c="2">d</a>.</p></div>', '<div>\n    <p>Read <a b="1"\n               c="2">d</a>.</p>\n</div>', align('force-aligned'));
      });

      it('wrap if the tag is too long', () => {
        for (const mode of all.slice(1)) {
          check('<div aa="1" bb="2" cc="3">x</div>', '<div aa="1" bb="2"\n     cc="3">x</div>', align(mode, { wrap_line_length: 20 }));
          check('<div aa="1" bb="2" cc="3">x</div>', '<div aa="1" bb="2" cc="3">x</div>', align(mode));
        }
      });

      it('leave the first one with its tag, since a wrap there would not make room', () => {
        for (const mode of all) {
          check('<p>some text <a href="/docs">x</a></p>', '<p>\n    some text\n    <a href="/docs">x</a>\n</p>', align(mode, { wrap_line_length: 24 }));
        }
      });

      it('keep their lines with preserve-aligned', () => {
        check('<div\n  a="1"\n\n  b="2" c="3"\n>x</div>', '<div\n     a="1"\n\n     b="2" c="3"\n>x</div>', align('preserve-aligned'));
      });

      it('are only forced to wrap if there are enough of them', () => {
        check('<b a="1" b="2">x</b>', '<b a="1" b="2">x</b>', align('force-aligned', { wrap_attributes_min_attrs: 3 }));
      });

      it('do not use the indent of attributes, and use spaces after the tabs', () => {
        check('<div a="1" b="2">x</div>', '<div a="1"\n     b="2">x</div>', align('force-aligned', { wrap_attributes_indent_size: 8 }));
        check('<div><p a="1" b="2">x</p></div>', '<div>\n\t<p a="1"\n\t   b="2">x</p>\n</div>', align('force-aligned', { indent_with_tabs: true }));
      });
    });
  });

  describe('tags and text', () => {
    it('never get a space where there was none', () => {
      check('<p>one<b>two</b>three <i> four </i>.</p>', '<p>one<b>two</b>three <i> four </i>.</p>');
      check('<p>one<b>two</b>three</p>', '<p>\n    one<b>two</b>three\n</p>', { wrap_line_length: 10 });
    });

    it('wrap where there was one', () => {
      check('<div>some words that are too long</div>', '<div>\n    some words that\n    are too long\n</div>', { wrap_line_length: 20 });
    });

    it('fill the lines that they have once the text is on its own lines', () => {
      check('<div><p>Read <a href="/docs" class="link">the docs</a> first. With some other text the ends up causing a wrap?</p></div>',
        '<div>\n    <p>\n        Read <a\n            href="/docs"\n            class="link"\n        >the docs</a> first. With some other text the ends\n        up causing a wrap?\n    </p>\n</div>', { wrap_line_length: 60, wrap_attributes: 'force-expand-multiline' });
      check('<p>some <b>words that are</b> long</p>', '<p>\n    some <b>words that are</b> long\n</p>', { wrap_line_length: 35 });
    });

    it('keep attributes, empty elements and blank lines', () => {
      check('<ul><li>one</li><li>two <a href="#"  id=x>y</a>.</li></ul>\n\n<input type="text" disabled><br/>',
        '<ul>\n    <li>one</li>\n    <li>two <a href="#" id=x>y</a>.</li>\n</ul>\n\n<input type="text" disabled><br />');
    });

    it('keep line breaks, and as many blank lines as the options allow', () => {
      check('one\n<b>two</b>\nthree', 'one\n<b>two</b>\nthree');
      check('a\n\n\n\n<b>c</b>', 'a\n\n<b>c</b>', { max_preserve_newlines: 2 });
      check('a\n\n\n\n<b>c</b>', 'a\n<b>c</b>', { max_preserve_newlines: 1 });
    });

    it('are on more lines if an inline element in them is', () => {
      check('<p>a <b>one <div>x</div> two</b> c</p>',
        '<p>\n    a <b>one\n        <div>x</div>\n        two</b> c\n</p>');
    });

    it('end an element that closes itself', () => {
      check('<p a="b"/>c', '<p a="b" />\nc');
    });

    it('survive missing and stray closing tags', () => {
      check('<div><b>a</div>', '<div><b>a</div>');
      check('a</b> c<div', 'a</b> c\n<div');
    });

    it('leave preformatted text alone', () => {
      check('<div><pre>\n a\n   b </pre></div>', '<div>\n    <pre>\n a\n   b </pre>\n</div>');
      check('<p>a<textarea>b</textarea>d</p>', '<p>a<textarea>b</textarea>d</p>');
    });
  });
});
