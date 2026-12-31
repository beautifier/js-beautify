/*jshint mocha:true, node:true, esversion: 11 */
'use strict';

const assert = require('assert');
const vm = require('vm');
const { beautify } = require('../../src/javascript/layout_beautifier');

// Handlebars and Django tags in JavaScript, in the layout engine only.
describe('templating tags in JavaScript', function() {
  const django = { templating: ['django'] };
  const handlebars = { templating: ['handlebars'] };

  // Formatting the result again must not change it.
  const check = (source, expected, options = django) => {
    assert.strictEqual(beautify(source, options), expected);
    assert.strictEqual(beautify(expected, options), expected);
  };
  const stays = (source, options) => check(source, source, options);
  // Fails if it takes too long, rather than never ending.
  const in_time = run => vm.runInNewContext('run()', { run }, { timeout: 5000 });

  describe('sections around statements', () => {
    it('indent them', () => {
      check('function f() {\na();\n{{#if b}}\nb(); c();\n{{else}}\nd();\n{{/if}}\ne();\n}',
        'function f() {\n    a();\n    {{#if b}}\n        b();\n        c();\n    {{else}}\n        d();\n    {{/if}}\n    e();\n}', handlebars);
      check('{% for a in b %}{% if a %}\nx({{ a }});\n{% endif %}{% endfor %}', '{% for a in b %}\n    {% if a %}\n        x({{ a }});\n    {% endif %}\n{% endfor %}');
    });

    it('get a line for each tag', () => {
      check('{{#if a}} b(); {{/if}} c();', '{{#if a}}\n    b();\n{{/if}}\nc();', handlebars);
      check('{% if a %}b(){% else %}c(){% endif %}\nd()', '{% if a %}\n    b()\n{% else %}\n    c()\n{% endif %}\nd()');
    });

    it('do not need semicolons', () => {
      check('{{#if a}}\nb()\n{{else if c}}\nd()\n{{/if}}\ne()', '{{#if a}}\n    b()\n{{else if c}}\n    d()\n{{/if}}\ne()', handlebars);
      check('a\n{% if b %}\nc = 1\n{% endif %}\nd', 'a\n{% if b %}\n    c = 1\n{% endif %}\nd');
    });

    it('can be empty, and keep blank lines and comments', () => {
      check('{% if a %}\n{% endif %}', '{% if a %}\n{% endif %}');
      check('a;\n\n{% if a %}\n// b\nc; // d\n\n/* e */\n{% endif %}\n\nf;', 'a;\n\n{% if a %}\n    // b\n    c; // d\n\n    /* e */\n{% endif %}\n\nf;');
    });

    it('can have empty branches, whose tags line up with the others', () => {
      check('{% if a %}{% else %}b();{% endif %}', '{% if a %}\n{% else %}\n    b();\n{% endif %}');
      check('{{#if a}}\n{{else if b}}\n\n{{else if c}}{{else}}\nd();\n{{/if}}', '{{#if a}}\n{{else if b}}\n\n{{else if c}}\n{{else}}\n    d();\n{{/if}}', handlebars);
      check('{% if a %}\n\n{% else %}{% endif %}\nb();', '{% if a %}\n\n{% else %}\n{% endif %}\nb();');
      check('{% if a %}{% if b %}{% else %}{% endif %}{% else %}c();{% endif %}', '{% if a %}\n    {% if b %}\n    {% else %}\n    {% endif %}\n{% else %}\n    c();\n{% endif %}');
    });

    it('can be in any block, and around functions, classes and cases', () => {
      check('{% if a %}\nfunction b() {}\n{% endif %}\nfunction c() {}', '{% if a %}\n    function b() {}\n{% endif %}\n\nfunction c() {}');
      check('class A {\n{% if a %}\nb() {}\nc = 1;\n{% endif %}\n}', 'class A {\n    {% if a %}\n        b() {}\n        c = 1;\n    {% endif %}\n}');
      check('switch (a) {\n{% for b in c %}\ncase {{ b }}:\nd();\nbreak;\n{% endfor %}\ndefault:\n{% if e %}\nf();\n{% endif %}\n}',
        'switch (a) {\n    {% for b in c %}\n        case {{ b }}:\n            d();\n            break;\n    {% endfor %}\n    default:\n        {% if e %}\n            f();\n        {% endif %}\n}');
      check('switch (a) {\ncase 1:\nb();\n{% if c %}\ncase 2:\nd();\n{% endif %}\n}', 'switch (a) {\n    case 1:\n        b();\n    {% if c %}\n        case 2:\n            d();\n    {% endif %}\n}');
    });

    it('can hold only the label of a case', () => {
      check('switch (a) {\n{% if b %}case 1:{% else %}case c ? 2 : 3:{% endif %} d();\ncase 4: {% if e %}f();{% endif %} default: {% if e %}f();{% endif %} g();\n}',
        'switch (a) {\n    {% if b %}\n        case 1:\n    {% else %}\n        case c ? 2 : 3:\n    {% endif %}\n    d();\n    case 4:\n        {% if e %}\n            f();\n        {% endif %}\n    default:\n        {% if e %}\n            f();\n        {% endif %}\n        g();\n}');
      check('switch (a) {\ncase 1: { {% if b %}c: 2, {% endif %} }\n}', 'switch (a) {\n    case 1: {\n        {% if b %}\n            c: 2,\n        {% endif %}\n    }\n}');
      stays('x = a ? {% if b %}1 :{% endif %} 2;');
    });

    it('can hold a label that is not one of a case', () => {
      check('switch (a) {\ncase 1:\n{% if a %}if (b) {} c:{% endif %} d();\n}', 'switch (a) {\n    case 1:\n        {% if a %}if (b) {}\n        c:{% endif %} d();\n}');
      check('{% if a %}if (b) {} c:{% endif %} d();', '{% if a %}if (b) {}\nc:{% endif %} d();');
    });

    it('hold statements in the braces after a label', () => {
      check('l: {\n{% if c %}\nif (a) b();\nbreak l;\n{% endif %}\n}', 'l: {\n    {% if c %}\n        if (a) b();\n        break l;\n    {% endif %}\n}');
      check('l: m: { {{#if c}} d(); n: { {{#if e}}if (a) b();{{/if}} } {{/if}} }',
        'l: m: {\n    {{#if c}}\n        d();\n        n: {\n            {{#if e}}\n                if (a) b();\n            {{/if}}\n        }\n    {{/if}}\n}', handlebars);
      check('switch (a ? b : c) {\ncase d:\nl: { {% if c %}if (a) b();{% endif %} }\n}',
        'switch (a ? b : c) {\n    case d:\n        l: {\n            {% if c %}\n                if (a) b();\n            {% endif %}\n        }\n}');
      check(': { {% if c %}d;{% endif %} }', ': {\n    {% if c %}\n        d;\n    {% endif %}\n}'); // with no name
    });

    it('can end without a semicolon if it is clear that they do', () => {
      check('try {\nif (a) {} {% if b %}c();{% endif %}\n} finally {}', 'try {\n    if (a) {}\n    {% if b %}\n        c();\n    {% endif %}\n} finally {}');
      stays('{% if a %}b(){% endif %} new C();');
      check('{% if a %}if (b) {}{% endif %} c();', '{% if a %}\n    if (b) {}\n{% endif %}\nc();');
      check('{% if a %}b(){% endif %} var c;', '{% if a %}\n    b()\n{% endif %}\nvar c;');
      check('{% if a %}b(){% endif %}{# c #}\nd()', '{% if a %}\n    b()\n{% endif %}{# c #}\nd()');
      check('{% if a %}{% for b in c %}d(){% endfor %}{% endif %}\ne()', '{% if a %}\n    {% for b in c %}\n        d()\n    {% endfor %}\n{% endif %}\ne()');
      check('break\n{% if a %}b();{% endif %}\nc++\n{% if a %}b();{% endif %}\nd', 'break\n{% if a %}\n    b();\n{% endif %}\nc++\n{% if a %}\n    b();\n{% endif %}\nd');
      stays('var\n    {% if a %}b{% endif %};\nf()\n{% if b %}c{% endif %}d()');
    });

    it('are part of the statement before them if they go on with it', () => {
      check('a\n{% if b %}\n!c && d()\n{% endif %}', 'a\n{% if b %}\n    !c && d()\n{% endif %}');
      check('a = b\n{% if c %}\n= d\n{% endif %};', 'a = b\n    {% if c %} = d\n    {% endif %};');
      check('a = b +\n{% if c %}\nd\n{% else %}\ne\n{% endif %};', 'a = b +\n    {% if c %}\n    d\n    {% else %}\n    e\n    {% endif %};');
      check('a\n{% if b %}\n+ 1\n{% endif %}\n&& d', 'a\n    {% if b %}\n    + 1\n    {% endif %}\n    && d');
      check('a\n{% if b %}\n(c)\n{% endif %}\nd', 'a\n    {% if b %}\n    (c)\n    {% endif %}\nd');
      check('a;\n{% if b %}\n(c)\n{% endif %}\nd', 'a;\n{% if b %}\n    (c)\n{% endif %}\nd');
      check('if (a) {}\n{% if b %}\n(c)\n{% endif %}\nd', 'if (a) {}\n{% if b %}\n    (c)\n{% endif %}\nd');
    });

    it('can follow brackets that do not match', () => {
      stays('x = [`${ ) }`, {% if a %}b, c,{% endif %} d];');
      check('x = [a, { b: ( }, {% if c %}d,{% endif %} e];', 'x = [a, {\n    b: (\n}, {% if c %}d,{% endif %} e];');
      check(')\n{% if a %}\nb();\n{% endif %}', ')\n{% if a %}\n    b();\n{% endif %}');
      check('`${ ) } `;\n{% if a %}\nb();\n{% endif %}', '`${ ) } `;\n{% if a %}\n    b();\n{% endif %}');
      check('{ (\n}\n{% if a %}\nb();\n{% endif %}', beautify('{ (\n}\n', django) + '\n{% if a %}\n    b();\n{% endif %}');
    });

    it('can be the body of a clause', () => {
      check('if (a) b();\nelse {% if c %}d();{% endif %}\ne();', 'if (a) b();\nelse\n    {% if c %}\n        d();\n    {% endif %}\ne();');
      check('if (a)\n{% if b %}\nc();\n{% else %}\nd();\n{% endif %}\ne();', 'if (a)\n    {% if b %}\n        c();\n    {% else %}\n        d();\n    {% endif %}\ne();');
    });
  });

  describe('sections around properties and items', () => {
    it('indent properties', () => {
      check('var o = {\na: 1,\n{% if b %}\nb: 2, c: {},\n{% endif %}\nd: 3\n};', 'var o = {\n    a: 1,\n    {% if b %}\n        b: 2,\n        c: {},\n    {% endif %}\n    d: 3\n};');
      check('f({\n{% if a %}\nb: 2\n{% else %}\nc: 3\n{% endif %}\n})', 'f({\n    {% if a %}\n        b: 2\n    {% else %}\n        c: 3\n    {% endif %}\n})');
      check('x = {\n{% if a %}b: 1{% else %}b: 2{% endif %},\nc: 3\n}', 'x = {\n    {% if a %}\n        b: 1\n    {% else %}\n        b: 2\n    {% endif %},\n    c: 3\n}');
    });

    it('are in an object if the braces are a value', () => {
      check('return {\n[a]: b,\n{% if c %}d, e,{% endif %}\n};', 'return {\n    [a]: b,\n    {% if c %}\n        d,\n        e,\n    {% endif %}\n};');
      const inside = '{\n    {% if a %}\n        b: 1\n    {% endif %}\n}';
      for (const start of ['x = ', 'export default ', 'f(']) {
        check(`${start}{ {% if a %}b: 1{% endif %} }`, start + inside);
      }
      check('f(x => { {% if a %}b(); c(){% endif %} });', 'f(x => {\n    {% if a %}\n        b();\n        c()\n    {% endif %}\n});');
      check('{ "a": 1, {% if b %}"c": 2,{% endif %} "d": 3 }', '{\n    "a": 1,\n    {% if b %}\n        "c": 2,\n    {% endif %}\n    "d": 3\n}');
    });

    it('are in an object if the braces are after a name in an object, or after a `?`', () => {
      // In an object, `if` is the name of a method.
      const object = '{\n    {% if c %}\n        if() {}\n    {% endif %}\n}';
      const inner = object.replace(/\n/g, '\n    ');
      stays(`x = a ? ${object} : ${object};`);
      stays(`a ? b + c : ${object};`);
      stays(`l: x = ${object};`);
      stays(`l: f({\n    m: ${inner}\n});`);
      stays(`x = {\n    m: ${inner},\n    default: ${inner}\n};`);
    });

    it('indent the items of an array', () => {
      check('var list = [\n{% for i in items %}\n{ id: {{ i.id }} },\n{% endfor %}\n];', 'var list = [\n    {% for i in items %}\n        {\n            id: {{ i.id }}\n        },\n    {% endfor %}\n];');
      check('var a = [\n{% for b in c %}\n"{{ b }}",\n{% endfor %}\n"d"\n];', 'var a = [\n    {% for b in c %}\n        "{{ b }}",\n    {% endfor %}\n    "d"\n];');
    });

    it('stay on their line if the source has them there', () => {
      stays('x = [{% if a %}b{% endif %} + c];');
      stays('x = [{% for a in b %}{{ a }}, {% endfor %}1];');
      stays('f(a, {% if b %} b, {% endif %} c);');
      stays('x = [{{#each a}}"{{this}}", {{/each}}];', handlebars);
    });

    it('can hold a section at the start of a branch', () => {
      check('f({% if a %}\n{% if b %}\nc\n{% endif %}\n{% else %}\nd\n{% endif %}, e)', 'f({% if a %}\n    {% if b %}\n        c\n    {% endif %}\n{% else %}\n    d\n{% endif %}, e)');
    });

    it('can be part of the name of a property', () => {
      check('x = {\na: 1,\n{% if b %}c{% endif %}_d: 2\n}', 'x = {\n    a: 1,\n    {% if b %}c{% endif %}_d: 2\n}');
      check('x = {\na: 1\n{% if b %}c{% else %}d{% endif %}: 2\n}', 'x = {\n    a: 1\n    {% if b %}c{% else %}d{% endif %}: 2\n}');
    });

    it('can have empty branches', () => {
      check('x = { {% if a %}{% elif b %}{% else %}c: 1,{% endif %} d: 2 };', 'x = {\n    {% if a %}\n    {% elif b %}\n    {% else %}\n        c: 1,\n    {% endif %}\n    d: 2\n};');
      check('x = [\n{% if a %}\n{% else %}\nb,\n{% endif %}\nc];', 'x = [\n    {% if a %}\n    {% else %}\n        b,\n    {% endif %}\n    c\n];');
      check('f({% if a %}\n{% else %}\nb\n{% endif %});', 'f({% if a %}\n{% else %}\n    b\n{% endif %});');
      stays('x = [{% if a %}{% else %}b,{% endif %} {% if c %} {% else %} d,{% endif %} e];');
    });

    it('have a comma of their own', () => {
      const comma = '{% if not forloop.last %},{% endif %}';
      check(`x = [\n{% for a in b %}\n{ c: {{ a }} }${comma}\n{% endfor %}\n];`, `x = [\n    {% for a in b %}\n        {\n            c: {{ a }}\n        }${comma}\n    {% endfor %}\n];`);
      check(`x = {\n{% for a in b %}\n"{{ a }}": 1${comma}\n{% endfor %}\n};`, `x = {\n    {% for a in b %}\n        "{{ a }}": 1${comma}\n    {% endfor %}\n};`);
      stays('x = [{{#each a}}{{b}}{{#unless @last}},{{/unless}}{{/each}}];', handlebars);
      const other_branch = '{% if forloop.last %}{% else %},{% endif %}';
      check(`x = [\n{% for a in b %}\n{ c: {{ a }} }${other_branch}\n{% endfor %}\n];`, `x = [\n    {% for a in b %}\n        {\n            c: {{ a }}\n        }${other_branch}\n    {% endfor %}\n];`);
    });
  });

  describe('sections in an expression', () => {
    it('keep the spaces of the source', () => {
      stays('var x = {% if a %}1{% else %}-2{% endif %};');
      stays('var x = a{% if b %}_c{% endif %}d;');
      stays('{% if a %}b{% else %}c{% endif %}.d();');
      stays('return {{#if a}}{{b}}{{else}}null{{/if}};', handlebars);
      stays('x = {{#if a}} 1 {{else}} 2 {{/if}};', handlebars);
      stays('a = b{% if c %}d{% endif %}\ne');
      check('x={% if a %}{b:1}{% else %}/c/{% endif %};', 'x = {% if a %}{\n    b: 1\n}{% else %}/c/{% endif %};');
    });

    it('can hold other sections', () => {
      stays('x = {% if a %}[{% for b in c %}{{ b }},{% endfor %}]{% endif %};');
      stays('x = {% if a %}{% if b %}1{% else %}2{% endif %}{% else %}/b( c/{% endif %} / 2;');
      stays('x = {% if a %}{% for b in c %}1{% endfor %}{% else %}/b( c/{% endif %};');
      stays('x = {% if a %}1{% for b in c %}\n    + {{ b }}\n    {% endfor %}{% endif %};');
    });

    it('can have a `/` after them, which divides if there is a value before it', () => {
      check('a{% if b %}_c{% endif %}/2/d;\ne/f/g;', 'a{% if b %}_c{% endif %} / 2 / d;\ne / f / g;');
      check('x={% url "a" %}/b/c;', 'x = {% url "a" %} / b / c;');
      stays('x = {% if a %}1{% for b in c %} + {{ b }}{% endfor %}{% else %}/b( c/{% endif %};');
      check('x = a{% if b %}1{% for c in d %}2{% endfor %}{% else %}/2/e{% endif %};', 'x = a{% if b %}1{% for c in d %}2{% endfor %}{% else %} / 2 / e{% endif %};');
      stays('{% else %}\n/a/.b(c);');
    });

    it('keep newlines beside tags', () => {
      check('x =\n{% if a %}\n1\n{% else %}\n2\n{% endif %};\ny;', 'x =\n    {% if a %}\n    1\n    {% else %}\n    2\n    {% endif %};\ny;');
      check('a()\n{% if b %}\n.c()\n{% endif %}\n.d();', 'a()\n    {% if b %}\n    .c()\n    {% endif %}\n    .d();');
    });
  });

  describe('tags without a section', () => {
    it('are values, or have a line of their own', () => {
      check('var u={% url "a" %};\nf({% url "b" %},c)', 'var u = {% url "a" %};\nf({% url "b" %}, c)');
      check('function f() {\n{% include "a.js" %}\nb();\n{% include "c.js" %}\n}', 'function f() {\n    {% include "a.js" %}\n    b();\n    {% include "c.js" %}\n}');
      check('x = {\na: 1,\n{% include "b.js" %}\n}', 'x = {\n    a: 1,\n    {% include "b.js" %}\n}');
      stays('f([\n    {% include "a.json" %}\n]);\ng(1, {# b #} 2);');
    });

    it('can be comments, and those stay beside code', () => {
      check('a(); {# b #}\n{# c #}\nd();', 'a(); {# b #}\n{# c #}\nd();');
      check('{{! a }}\nb();\n{{!-- c }} --}}\nd();', '{{! a }}\nb();\n{{!-- c }} --}}\nd();', handlebars);
    });

    it('stay beside a value, or the section after them', () => {
      check('{% include "a.js" %} {% if b %}\nc();\n{% endif %}', '{% include "a.js" %} {% if b %}\n    c();\n{% endif %}');
      stays('{% include "a.js" %}\nb{% if c %}d{% endif %} = 1;');
      check('a(); {# b #}{% if c %}(d());{% endif %}', 'a(); {# b #}\n{% if c %}\n    (d());\n{% endif %}');
      stays('{% if a %}{# b #}\n    c{% endif %}.d();');
      stays('a(); {# b #} {% include "c.js" %}');
    });

    it('do not end the statement before them if the code after them goes on with it', () => {
      stays('a\n    {# b #}, c;');
      check('a\n{# b #}\n? c : d;', 'a\n    {# b #}\n    ? c : d;');
      stays('a()\n    {# b #};');
    });

    it('do not change the braces around them, or others', () => {
      check('f(function() {\n{# a #}\nb, c;\n})', 'f(function() {\n    {# a #}\n    b,\n    c;\n})');
      check('f(a => {\n{# b #}\nif (c) d();\nelse e();\n})', 'f(a => {\n    {# b #}\n    if (c) d();\n    else e();\n})');
      check('a: {\nif (b) c();\nelse d();\n}\n{# e #}', 'a: {\n    if (b) c();\n    else d();\n}\n{# e #}');
    });

    it('get the line endings of the output', () => {
      assert.strictEqual(beautify('{# a\r\nb #}\r\n{% x\r\n %}\r\nc{{ d\r\n}};', { ...django, eol: '\n' }), '{# a\nb #}\n{% x\n %}\nc{{ d\n}};');
    });

    it('can keep the text up to their end', () => {
      stays('a();\n{% verbatim %}\n b( {{ c }}\n{% endverbatim %}\nd();');
    });
  });

  describe('sections that cross brackets', () => {
    it('are not indented', () => {
      check('{% if a %}\nif (x) {\n{% endif %}\nb();\n{% if a %}\n}\n{% endif %}\nc();', '{% if a %}\nif (x) {\n    {% endif %}\n    b();\n    {% if a %}\n}\n{% endif %}\nc();');
    });

    it('stay as they are if each branch opens some, up to where those close', () => {
      const source = '{% if a %}\nfoo(1, function() {\n{% else %}\n  bar( 2, function() {\n{% endif %}\n b();\n})';
      check(`${source};\nc( );`, `${source};\nc();`);
      const block = '{% if a %}\nif (b) {\n{% else %}\nif (c) {\n{% endif %}\n d( );\n}';
      check(`${block}\ne( );`, `${block}\ne();`);
    });

    it('can follow code that is preserved, and holds only the start of a template string', () => {
      in_time(() => check('[{/* beautify preserve:start */`${/* beautify preserve:end */}`\n{% if a %}){% endif %}',
        '[{\n        /* beautify preserve:start */`${/* beautify preserve:end */\n    }`\n    {% if a %}\n){% endif %}'));
    });

    it('are laid out if a later branch opens some, and those do not close', () => {
      check('{% if a %}b( );{% elif c %}({% else %}d( );{% endif %}\n)', '{% if a %}b();\n{% elif c %}({% else %}d(); {% endif %})');
    });

    it('stay as they are with other sections in them', () => {
      const source = '{% if a %}\nf({ a: 1,\n{% if b %}\nc: 2\n{% endif %}\n{% else %}\ng({\n{% endif %}\nd: (1),\n{% if e %}\n})\n{% else %}\n}, 2)\n{% endif %}';
      check(`${source}\nh( );`, `${source}\nh();`);
    });

    it('do not stay as they are past the end of a section around them', () => {
      check('{% if x %}\n{% if a %}\nf({\n{% else %}\ng({\n{% endif %}\n{% endif %}\nb: 1 })', '{% if x %}\n{% if a %}\nf({\n    {% else %}\n    g({\n        {% endif %}\n        {% endif %}\n        b: 1\n    })');
    });

    it('can cross a section of another language', () => {
      check('{% if a %}\nb();\n{{#if c}}\nd();\n{% endif %}\ne();\n{{/if}}', '{% if a %}\n    b();\n    {{#if c}}\n    d();\n{% endif %}\ne();\n{{/if}}', { templating: ['django', 'handlebars'] });
    });

    it('do not hide what comes after if those never close', () => {
      check('function f() {\n{% if a %}\ng({\n{% else %}\nh({\n{% endif %}\n}\na( );', beautify('function f() {\n{% if a %}\ng({\n{% else %}\nh({\n{% endif %}\n}\na( );', django));
    });
  });

  describe('of ERB and PHP', () => {
    const code = { templating: ['erb', 'php'] };
    const formats = (source, expected) => check(source, expected, code);
    const same = source => formats(source, source);

    it('indent statements, properties and items', () => {
      formats('<?php if ($a): ?>\nb();\n<?php else: ?>\nc();\n<?php endif; ?>\nd();', '<?php if ($a): ?>\n    b();\n<?php else: ?>\n    c();\n<?php endif; ?>\nd();');
      formats('f({\n<% if a %>\nb: 2,\n<% end %>\nc: 3\n})', 'f({\n    <% if a %>\n        b: 2,\n    <% end %>\n    c: 3\n})');
      formats('x = [\n<?php foreach ($a as $b) { ?>\n"<?= $b ?>",\n<?php } ?>\n];', 'x = [\n    <?php foreach ($a as $b) { ?>\n        "<?= $b ?>",\n    <?php } ?>\n];');
      formats('<% a.each do |b| %>\nc(<%= b %>);\n<% end %>', '<% a.each do |b| %>\n    c(<%= b %>);\n<% end %>');
    });

    it('can have empty branches', () => {
      formats('<?php if ($a): ?><?php elseif ($b): ?><?php else: ?>c();<?php endif; ?>', '<?php if ($a): ?>\n<?php elseif ($b): ?>\n<?php else: ?>\n    c();\n<?php endif; ?>');
      formats('<% if a %><% else %>b();<% end %>', '<% if a %>\n<% else %>\n    b();\n<% end %>');
    });

    it('can be made by tags that do several things', () => {
      formats('<?php if ($a): foreach ($a as $b): ?>\nc();\n<?php endforeach; else: ?>\nd();\n<?php endif; ?>', '<?php if ($a): foreach ($a as $b): ?>\n    c();\n<?php endforeach; else: ?>\n    d();\n<?php endif; ?>');
      formats('<?php foreach ($a as $b): ?>\nc();\n<?php if ($b): ?>\nd();\n<?php endif; endforeach; ?>\ne();',
        '<?php foreach ($a as $b): ?>\n    c();\n    <?php if ($b): ?>\n        d();\n<?php endif; endforeach; ?>\ne();');
      formats('x = [\n<% if a %>\n<% if b %>\n1,\n<% else %>\n2,\n<% end; end %>\n3\n];', 'x = [\n    <% if a %>\n        <% if b %>\n            1,\n        <% else %>\n            2,\n    <% end; end %>\n    3\n];');
    });

    it('are values if they print something, and those can be part of a name', () => {
      same('var a = <?= $a ?>,\n    b_<?php echo $b; ?>_c = <%= d %>;');
      same('e<%= f %>.g<?php the_id(); ?>(<?php print($h) ?>);');
      same('x = { <?= $a ?>: 1 };'.replace(/ (?=[<}])/g, '\n    ').replace('\n    }', '\n}'));
      formats('{<?php a(); ?>}', '{<?php a(); ?>\n}');
      same('a = <?php the_id(); ?>;\n<?php include "b.js"; ?>\nc();');
      same('x = <?php echo $a; if ($b): ?>.c<?php endif ?>;');
      check('var{{ a }} = 1;', 'var{{ a }} = 1;');
      same('if<?= $a ?>(b);\n<?= $a ?>if(b);\nc < d;');
    });

    it('can be comments', () => {
      formats('<%# a %>\nb(1, <?php /* c */ ?>2); <?php // d ?>\n\ne();', '<%# a %>\nb(1, <?php /* c */ ?>2); <?php // d ?>\n\ne();');
    });

    it('keep the source in an expression', () => {
      same('x = <?php if ($a): ?>1<?php else: ?>/b( c/<?php endif; ?> / 2;');
      same('a = <% if b %>{}<% end %>;'.replace('{}', '1'));
      same('x = [<?php foreach ($a as $i => $b): ?><?= $b ?><?php if ($i): ?>,<?php endif; ?><?php endforeach; ?>];');
    });

    it('keep the source if each branch opens a bracket', () => {
      const source = '<?php if ($a) { ?>\nf(1, function() {\n<?php } else { ?>\n  g( 2, function() {\n<?php } ?>\n b();\n})';
      formats(`${source};\nc( );`, `${source};\nc();`);
      const inner = '<?php if ($a): ?>\n<?php if ($b): ?>\nf({\n<?php else: ?>\ng({\n<?php endif; endif; ?>\nc: 1\n})';
      assert.strictEqual(beautify(inner, code).replace(/\s/g, ''), inner.replace(/\s/g, ''));
    });

    it('can end inside a branch, at a tag that continues the section around them', () => {
      formats('<?php if ($a): foreach ($b as $c): ?>\nd()\n<?php endforeach; ?>\ne()\n<?php endif; ?>\nf()', '<?php if ($a): foreach ($b as $c): ?>\n    d()\n<?php endforeach; ?>\n    e()\n<?php endif; ?>\nf()');
      formats('<?php if ($a): ?><?php foreach ($b as $c): ?>d()<?php endforeach; else: ?>/e( f/.g()<?php endif; ?>\nh()',
        '<?php if ($a): ?>\n    <?php foreach ($b as $c): ?>\n        d()\n<?php endforeach; else: ?>\n    /e( f/.g()\n<?php endif; ?>\nh()');
      same('x = <?php if ($a): ?><?php foreach ($b as $c): ?>1 + <?php endforeach; ?>2<?php endif; ?>;');
      same('x = <?php if ($a): ?>[<?php if ($b): ?>1, <?php endif; endif; ?>2];');
    });

    it('can end at a tag that continues a section with no end', () => {
      const formats_in_time = (source, expected) => in_time(() => formats(source, expected));
      formats_in_time('x = {\n<?php if ($a): ?>\nb: 1,\n<?php if ($c): ?>\nd: 2,\n<?php endif; else: ?>\ne: 3\n}',
        'x = {\n    <?php if ($a): ?>\n    b: 1,\n    <?php if ($c): ?>\n        d: 2,\n    <?php endif; else: ?>\n    e: 3\n}');
      formats_in_time('f(<% if a %>b, <% if c %>d, <% end; else %>e);', 'f(<% if a %>b, <% if c %>d, <% end; else %>e);');
      formats_in_time('<?php foreach ($a as $b) { ?>\nc();\n<?php if ($b) { ?>\nd();\n<?php } } else { ?>\ne();', '<?php foreach ($a as $b) { ?>\nc();\n<?php if ($b) { ?>\n    d();\n<?php } } else { ?>\ne();');
    });

    it('leave `{{` as code', () => {
      same('{\n    {\n        a();\n    }\n}');
      formats('<?php a(); ?>{{ b(); }}', '<?php a(); ?> {\n    {\n        b();\n    }\n}');
    });

    it('are text in strings and template strings', () => {
      same('a = "<?php if ($b): ?>c";\nd = `<% if e %>  f ${ <?php if ("}") { ?>  }`;\ng();');
      check('a = `${ <?php endif; ?> / 2 }`; b(c / d);', 'a = `${ <?php endif; ?> / 2 }`;\nb(c / d);', code);
      same('<?php if ($a): ?>b();\n`${ <?php endif; ?> }`;');
      same('a = "<?$b = c("/d"); echo $b;?>" + \'<?PHP e(\'f\')?>\' + `<?if (g("`")):?>`;');
      same('a = "<?" + "?" + ">" + \'<?xml a="b"?>\' + "<?import c";\nb( );'.replace('( )', '()'));
    });

    it('are operators if their language is off', () => {
      check('a<b?c:d;', 'a < b ? c : d;', code);
      check('x="<% a("b") %>{{";y="}}"', 'x = "<% a("b") %>{{";\ny = "}}"', { templating: ['erb', 'none'] });
      check('<?php if ($a): ?>\nb();\n<?php endif; ?>', beautify('<?php if ($a): ?>\nb();\n<?php endif; ?>', {}), django);
    });
  });

  it('are not looked for in strings, comments and regular expressions, or if their language is off', () => {
    stays('a = "{% if b %}c";\n// {% endif %}\nd = /{% if %}/;\ne = `{% if f %}  g ${ {% h %} }`;');
    stays('a = `${b{% raw %}}}{% endraw %}`;\nc();');
    stays('`${ f({% if a %}1,{% endif %}  {a: {% if b %}c;{% endif %}}) }`;\nd();');
    assert.strictEqual(beautify('{% if a %}\nb;\n{% endif %}', { templating: ['django'] }), '{% if a %}\n    b;\n{% endif %}');
    check('x = {{#if a}}b{{/if}}', beautify('x = {{#if a}}b{{/if}}', { templating: ['erb'] }), { templating: ['erb'] });
  });

  describe('and code that only looks like them', () => {
    const all = { templating: ['django', 'erb', 'handlebars', 'php'] };
    // The languages make no difference.
    const is_code = source => check(source, beautify(source, {}), all);
    const same = source => check(source, source, all);

    it('is code after a string that is the start of a tag', () => {
      for (const [start, end] of [
          ['{{', '}}'],
          ['{{{', '}}}'],
          ['{%', '%}'],
          ['{#', '#}'],
          ['<%', '%>'],
          ['<%=', '%>'],
          ['<?', '?>'],
          ['<?=', '?>'],
          ['<?php', '?>']
        ]) {
        for (const quote of ['"', "'", '`']) {
          const [a, b] = [start, end].map(text => quote + text + quote);
          is_code(`x=[${a},${b}];y=a==${a}?${b}:${a}+c+${b}`);
          is_code(`x=${a};y={a:${a}}\nfunction f(){return ${b}}`);
          is_code(`x=[\n${a}\n,${b}];f(${a});g(${b});`);
        }
        is_code(`a=/${start}/;b="c";d=/${end}/;// ${start}\ne( ) /* ${end} */`);
      }
    });

    it('is code after a string that ends before the tag does', () => {
      is_code('x="{{ "+a+" }}";y=\'{{#if \'+b+\'}}\';z="<?php echo "+c+"?>"');
      is_code('x=["{{ "," }}"];y=a.split("{{a").join("}}")');
      for (const end of ['a', '$', 'a)', 'a]', 'a}', 'a;', 'a~']) {
        is_code(`x=["{% ${end}","b"];y="%}"`);
      }
      is_code('f("{% if ");g("%}");x={a:"{% if "};y=["{% if "];z="%}"');
      is_code('x=["{% if ",a," %}"];y="{% if "+a+","');
      is_code('x="{% if "===a;y="{{#if ".length;z="<%= b "||c?"{% if ":"}} %} %>"');
      is_code('x=[\n"{% if ",\n"%}"]');
      is_code('x=`{{${a+`}}`}}}`;y=`{{${b}`+`}}`');
    });

    it('is a tag that holds the quotes of the string around it', () => {
      same('a = "<?php echo $a["b"]; ?>" + "{% url "a" %}" + "{{ _("a") }}" + "<%= t(".a") %>";');
      same(`a = '<?php echo implode(',', $a); ?>' + "{{ "a" | b }}" + '<%= a || ' ' %>';`);
      same('a = `<?= b(`c`) ?>  ${ d }`;');
      same('a = "<?php\n if ($a["b"]):\n ?>c";');
    });

    it('is code in two pairs of braces, if that holds a `;`', () => {
      is_code('if(a){{b();}}\nc="}}"');
      is_code('{{ a("}}"); }}');
      is_code('{{ a(`}}`); }}');
      is_code('{{{ a("}}}"); }}}');
      same('a({{ b(";", \';\') }}, {{!-- ; --}} {{! ; }} {{{ "\\";" }}});');
    });

    it('is a tag that holds a `;` where no block can start', () => {
      same('var a = {{ $b["c"]; }},\n    d{{ $e; }} = [{{ $f; }}, {{{ $g; }}}, {{ $h; }}];');
      same('a = 1 + {{ $b; }} + c;\n{{^ d; }};\n{{# e; }};');
      for (const start of ['', 'a;', 'do', 'try', 'if(a){}else', 'if(a)', 'if(a){}', 'b=>', 'c:', '{{ a }}\n']) {
        const format = source => beautify(source, all);
        assert.strictEqual(format(`${start}{{b();}}`), format(`${start}{ {b();}}`));
      }
      is_code('class A{static{{b();}}}');
    });

    it('can start with a private field', () => {
      is_code('class A{#a=1;#b;c(){}}\nd="#}"');
      is_code('class A{#a;b(){return this.#a}}\nd="#}"');
      is_code('class A{#a(){}}\nd="#}"');
      same('a(1, {#b c#} 2);\n{#d#}');
    });

    it('is code if the tag has no end', () => {
      for (const start of ['{{', '{{{', '{%', '{#', '<%', '<?', '<?php']) {
        is_code(`x=${start} a;\nfunction b(){c( )}`);
        is_code(`x="${start} a";\nfunction b(){c( )}`);
      }
    });

    it('is a division after an object', () => {
      is_code('x={a:"{{"}/2;y=1/f( )');
    });
  });

  it('of Smarty are only names, except in the scripts of a page', () => {
    check('{if $a}\nb( {$c},"{$d["e"]}");{/if}', '{if $a}\nb({$c}, "{$d["e"]}");\n{/if}', { templating: ['smarty'] });
  });

  it('do not hide where a regular expression can start', () => {
    stays('{% if a %}\n    /b( c/.test(d);\n{% endif %}\nx = {% if a %}1{% else %}/b( c/{% endif %};\ny = a {% if b %} / 2{% endif %} / 3;');
  });
});
