// Handlebars, Django, ERB and PHP tags in the CSS trial.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { beautify } = createRequire(import.meta.url)('../../src/css/layout_beautifier.js');
const format = (source: string, options = {}): string => beautify(source, { templating: ['django', 'handlebars'], ...options });
// Formatting the result again must not change it.
const check = (source: string, expected: string, options = {}) => {
  assert.equal(format(source, options), expected);
  assert.equal(format(expected, options), expected);
};
const stays = (source: string, options = {}) => check(source, source, options);

test('values are part of the CSS around them', () => {
  check('a { color: {{ color }}; width: calc({{ w }}px + 1px) }', 'a {\n    color: {{ color }};\n    width: calc({{ w }}px + 1px)\n}');
  check('.b-{{ name }},.c{{d}}{ {{ prop }}:red;e-{{f}}:{{g}}%}', '.b-{{ name }},\n.c{{d}} {\n    {{ prop }}: red;\n    e-{{f}}: {{g}}%\n}');
  check('a{b:c,{{ d }}}', 'a {\n    b: c, {{ d }}\n}');
  check('.a#{$b}{{ c }}{d:@{e}{{ f }}}', '.a#{$b}{{ c }} {\n    d: @{e}{{ f }}\n}');
  check('#{{ id }} a{color:#{{{hex}}};--b:{% url "x;y" %}}', '#{{ id }} a {\n    color: #{{{hex}}};\n    --b: {% url "x;y" %}\n}');
});

test('strings and urls can hold tags with quotes and brackets', () => {
  check('a{b:"{{ f("c,d") }}";e:url({% static "f(1).png" %});g:url("{% static "h,i.png" %}")}',
    'a {\n    b: "{{ f("c,d") }}";\n    e: url({% static "f(1).png" %});\n    g: url("{% static "h,i.png" %}")\n}');
  check('a{b:"{c";d:url( x{y )}', 'a {\n    b: "{c";\n    d: url(x{y)\n}');
  // The time to find that the last quote is missing must not double with each tag.
  const tags = '"{{x' + '}}{{x'.repeat(40);
  check(`a{b:${tags}\nd:e}`, `a {\n    b: ${tags}\n        d:e\n}`);
  check('a{b:"{{ c }}\nd:e}', format('a{b:"{{ c }}\nd:e}'));
});

test('a string ends with its line, even in a tag', () => {
  check('a{b:"{% c\n%} d;e:f}', 'a {\n    b: "{% c\n        %\n}\n\nd;\ne: f\n}');
});

test('plain CSS comes out as with templating off', () => {
  const end = '\n/* {{ a }} {# b #} {% c %} <% d %> <? e ?> */\n{{ a }}{# b #}{% c %}<% d %><? e ?>'; // so that each tag has an end
  for (const source of [
    'a{b:"{{";c:"}}"}', "a{b:'{%';c:'%}'}", 'a{b:"{#";c:"#}"}', 'a{b:"<%";c:"%>"}', 'a::after{b:"<?"}c::before{b:"?>"}', 'a{b:"{{","}}";c:"{{ " , "}}"}',
    'a{b:"{{" c(d) "}}"}', 'a[b="{{"],c[d="}}"]{}',
    'a{{b:c}}', 'a{{ b : c}}', 'a{b:c}}d{e:f}', '@media x{a{b:c}}@media y{d{e:f}}',
    'a{#b{}}', 'a{#b{c:d}}#e{f:g}', 'a{#b .c,#d:hover{e:f}}', 'a{#-b{}#\\31 c{}}', 'a{#b{c:#ddd}}', '@media x{#a,#b{c:d}}',
    'a{%b{c:50%}}', 'a{%b{width:1%}%c{d:e}}', '@keyframes a{0%{b:c}50%{b:d}}',
    'a{#{$b}:c}', 'a{#{$b}-#{$c}:d}', '.a#{$b}{c:#{$d}}', 'a{@{b}:c;d:~"@{e}"}', '#{a}{b:c}', 'a{b:#{{ c }',
    '@media (a<50%){b{}}', '<!--a{}-->',
  ]) {
    const plain = format(source, { templating: ['none'] });
    const all = { templating: ['django', 'erb', 'handlebars', 'php'] };
    check(source, plain, all);
    assert.ok(format(source + end, all).startsWith(plain), source);
  }
});

test('tags that look like CSS are still tags', () => {
  const all = { templating: ['django', 'erb', 'handlebars', 'php'] };
  check('a{b:{{ c|default:"d;e" }};f:{{ G::h() }};i:{{ j ? "k" : "l" }}}', 'a {\n    b: {{ c|default:"d;e" }};\n    f: {{ G::h() }};\n    i: {{ j ? "k" : "l" }}\n}', all);
  check('a{ {#b:c#} }', 'a {\n    {#b:c#}\n}', { templating: ['django'] });
  check('{%if a%}b{}{%endif%}{# {c} #}\n{%- set d = {e: 1} -%}', '{%if a%}\n    b {}\n{%endif%}{# {c} #}\n{%- set d = {e: 1} -%}', all);
  check('a{b:"{% c \'d\' %}";e:url(\'{% f \'./g.h\' %}\');i:"<?= $j["k"] ?>, l"}', 'a {\n    b: "{% c \'d\' %}";\n    e: url(\'{% f \'./g.h\' %}\');\n    i: "<?= $j["k"] ?>, l"\n}', all);
});

test('a Django comment on one line can hold rules', () => {
  const source = '{#old{color:red}#}\n{#a, .b:hover { c:d } #}\na {\n    {#e{f:"g"}#}\n    h: i\n}';
  check(source, source, { templating: ['django', 'erb', 'handlebars', 'php'] });
  check('a{#b{c:d}}{# e #}', 'a {\n    #b {\n        c: d\n    }\n}{# e #}');
});

test('sections around declarations indent them', () => {
  check('.a { color: red; {{#if big}} width: 10px; {{else}} width: 5px; {{/if}} margin: 0 }',
    '.a {\n    color: red;\n    {{#if big}}\n        width: 10px;\n    {{else}}\n        width: 5px;\n    {{/if}}\n    margin: 0\n}');
  check('a{b:c;{% if d %}e:f{% else %}e:g{% endif %}}', 'a {\n    b: c;\n    {% if d %}\n        e: f\n    {% else %}\n        e: g\n    {% endif %}\n}');
  check('a{\n{% for b in c %}{% if d %}\n\n/* e */\nf:g;{% endif %}{% endfor %}\n\nh:i}', 'a {\n    {% for b in c %}\n        {% if d %}\n\n            /* e */\n            f: g;\n        {% endif %}\n    {% endfor %}\n\n    h: i\n}');
  check('{% if a %}\n{% endif %}\n$b:c;', '{% if a %}\n{% endif %}\n$b: c;');
});

test('empty branches have tags that line up with the others', () => {
  check('{% if a %}{% else %}b{c:d}{% endif %}', '{% if a %}\n{% else %}\n    b {\n        c: d\n    }\n{% endif %}');
  check('a{ {{#if b}}{{else if c}}\n\n{{else}}d:e;{{/if}} }', 'a {\n    {{#if b}}\n    {{else if c}}\n\n    {{else}}\n        d: e;\n    {{/if}}\n}');
});

test('sections around rules indent them, and are apart like rules', () => {
  check('{% if dark %}\nbody{color:white}\np{color:red}\n{% else %}\n@media print{a{b:c}}\n{% endif %}\n.b{color:red}',
    '{% if dark %}\n    body {\n        color: white\n    }\n\n    p {\n        color: red\n    }\n{% else %}\n    @media print {\n        a {\n            b: c\n        }\n    }\n{% endif %}\n\n.b {\n    color: red\n}');
  check('@import "a";{% if b %}{% if c %}d{}{% endif %}{% endif %}@import "e";', '@import "a";\n\n{% if b %}\n    {% if c %}\n        d {}\n    {% endif %}\n{% endif %}\n\n@import "e";');
  check('{% if a %}\nb{}\n{% endif %}\nc{}', '{% if a %}\n    b {}\n{% endif %}\nc {}', { newline_between_rules: false });
});

test('comments at the end of a branch are apart from a rule before them', () => {
  check('{% if a %}b{}/* c */{% else %}d{}\n// e\n{% endif %}/* f */', '{% if a %}\n    b {}\n\n    /* c */\n{% else %}\n    d {}\n\n    // e\n{% endif %}\n\n/* f */');
  check('a{ {% if b %}c:d;/* e */{% endif %}/* f */}', 'a {\n    {% if b %}\n        c: d;\n        /* e */\n    {% endif %}\n    /* f */\n}');
  stays('@media a {\n    {% if b %}\n        c {}\n    {% endif %} // d\n}');
});

test('sections in a value or selector keep the spaces of the source', () => {
  check('a{color:{% if a %}red{% else %}blue{% endif %};margin:0{% if b %} !important{% endif %};}', 'a {\n    color: {% if a %}red{% else %}blue{% endif %};\n    margin: 0{% if b %} !important{% endif %};\n}');
  check('{% for c in cs %}.x{{ c }}, {% endfor %} .y{top:0}', '{% for c in cs %}.x{{ c }}, {% endfor %} .y {\n    top: 0\n}');
  check('{% for c in cs %}\n.x{{ c }}{% if not forloop.last %},{% endif %}\n{% endfor %}{top:0}', '{% for c in cs %}\n.x{{ c }}{% if not forloop.last %},{% endif %}\n{% endfor %} {\n    top: 0\n}');
  check('a{b:c {% if d %}!important{% endif %}}', 'a {\n    b: c {% if d %}!important{% endif %}\n}');
  check('a{% if b %}:hover{% endif %} .c{}', 'a{% if b %}:hover{% endif %} .c {}');
  check('a{ {% if b %}color{% else %}background{% endif %}:red}', 'a {\n    {% if b %}color{% else %}background{% endif %}: red\n}');
  check('a{b:f(1,{% if c %}2,{% endif %} 3)}', 'a {\n    b: f(1, {% if c %}2, {% endif %} 3)\n}');
});

test('sections beside `#` or in parentheses', () => {
  check('a{ {{#if b}}c:#{{#if d}}e{{else}}f{{/if}};{{/if}} }', 'a {\n    {{#if b}}\n        c: #{{#if d}}e{{else}}f{{/if}};\n    {{/if}}\n}');
  check('.a({% if b %}@c{% endif %}){d:e}', '.a({% if b %}@c{% endif %}) {\n    d: e\n}');
});

test('tags without a section have a line of their own, or stay beside code', () => {
  check('{% load x %}\n{% include "y.css" %}\na{ {% include "z" %}\nb:c; {# d #}\n{{ mixin }}\ne:f\n{{! g }}\n}', '{% load x %}\n{% include "y.css" %}\na {\n    {% include "z" %}\n    b: c; {# d #}\n    {{ mixin }}\n    e: f\n    {{! g }}\n}');
  check('{% if a %}{{! b }}{% include "c" %}{% else %}{% include "d" %}{% endif %}{# e #}\nf:g', '{% if a %}\n    {{! b }}{% include "c" %}\n{% else %}\n    {% include "d" %}\n{% endif %}{# e #}\nf: g');
  check('{{ a }}/* b */c{} {% d %}{% if e %}\n.f{\n{% else %}\n.g{\n{% endif %}\n}', '{{ a }}\n/* b */\nc {} {% d %}\n\n{% if e %}\n.f{\n{% else %}\n.g{\n{% endif %}\n}');
  check(')){% if a %}b{}{% endif %}@{{ c }} d;', format(')){% if a %}b{}{% endif %}@{{ c }} d;'));
  check('{{ styles }}\n.a{}', '{{ styles }}\n.a {}');
  check('{{ a }}b{c:d}', '{{ a }}b {\n    c: d\n}');
  check('a{}\n{{ b }}c{d:e}', 'a {}\n\n{{ b }}c {\n    d: e\n}');
  check('a{b(c;{{ d }}\n);e:f}', 'a {\n    b(c; {{ d }});\n    e: f\n}');
  check('{{ sel }}\n{b:c}', '{{ sel }} {\n    b: c\n}');
});

test('sections that cross blocks are not indented', () => {
  check('{% if m %}\n@media print {\n{% endif %}\na { color: red }\n{% if m %}\n}\n{% endif %}\nb { color: blue }',
    '{% if m %}\n@media print {\n    {% endif %}\n    a {\n        color: red\n    }\n    {% if m %}\n}\n{% endif %}\nb {\n    color: blue\n}');
});

test('the source stays if each branch opens a block, up to where that closes', () => {
  const source = '{% if a %}\n.b  {\n{% else %}\n  .c {\n{% endif %}\nd:e; /* f */\n}';
  check(`${source}\ng{h:i}`, `${source}\n\ng {\n    h: i\n}`);
  const kept = '{% if a %}b{ {% else %}c{ {% endif %} }';
  check(`${kept}\n{% if d %}\ne{}\n{% endif %}`, `${kept}\n\n{% if d %}\n    e {}\n{% endif %}`);
  check(`d:e${kept}f{g:h}`, `d: e\n\n${kept}\n\nf {\n    g: h\n}`);
  // They never close, so the rest is laid out.
  assert.match(format('{% if a %}b{ {% else %}c{ {% endif %} d:e'), /d: e/);
});

test('kept source can be in parentheses', () => {
  check('a{b(  c,{% if d %}e{ {% else %}f{ {% endif %} g:h },i);j:k}', 'a {\n    b(c, {% if d %}e{ {% else %}f{ {% endif %} g:h }, i);\n    j: k\n}');
});

test('values line up in sections too', () => {
  check('a{b:c;{% if d %}ef:g;h:i;{% endif %}jkl:m;n:o}', 'a {\n    b: c;\n    {% if d %}\n        ef: g;\n        h:  i;\n    {% endif %}\n    jkl: m;\n    n:   o\n}', { align_columns: 'values' });
});

test('tags are ordinary CSS if their language is off', () => {
  assert.equal(format('a{#{$b}:c}', { templating: ['handlebars'] }), 'a {\n    #{$b}: c\n}');
  assert.equal(format('a{b:c}', { templating: ['none'] }), 'a {\n    b: c\n}');
});

test('ERB and PHP tags are like the others', () => {
  const code = { templating: ['erb', 'php'] };
  check('a{color:<?= $c ?>;<?php if ($a): ?>b:<%= d %>px;<?php else: ?>b:#<?php echo $e; ?>;<?php endif; ?>}',
    'a {\n    color: <?= $c ?>;\n    <?php if ($a): ?>\n        b: <%= d %>px;\n    <?php else: ?>\n        b: #<?php echo $e; ?>;\n    <?php endif; ?>\n}', code);
  check('<% a.each do |b| %>\n.c-<%= b %>{d:url(<%= e("f)") %>);g:"<?= h("i") ?>"}\n<% end %>', '<% a.each do |b| %>\n    .c-<%= b %> {\n        d: url(<%= e("f)") %>);\n        g: "<?= h("i") ?>"\n    }\n<% end %>', code);
  check('<?php foreach ($a as $b): ?>c:d;<?php if ($b): ?>e:f;<?php endif; endforeach; ?>g:h', '<?php foreach ($a as $b): ?>\n    c: d;\n    <?php if ($b): ?>\n        e: f;\n<?php endif; endforeach; ?>\ng: h', code);
  // The last tag ends the inner section, and continues one that has no end.
  check('a{<?php if ($a): ?>b:c;<?php if ($d): ?>e:f;<?php endif; else: ?>g:h}', 'a {\n    <?php if ($a): ?>b: c;\n    <?php if ($d): ?>\n        e: f;\n    <?php endif; else: ?>\n    g: h\n}', code);
  check('<?php /* a */ ?>\nb{c:d}\n<?php include "e.css"; ?>\n<?xml ?>{}', format('<?php /* a */ ?>\nb{c:d}\n<?php include "e.css"; ?>\n<?xml ?>{}', code), code);
  check('a{b:c <% if d %>!important<% end %>}\n<?php } ?>', 'a {\n    b: c <% if d %>!important<% end %>\n}\n<?php } ?>', code);
});
