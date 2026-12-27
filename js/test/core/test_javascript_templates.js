/*jshint mocha:true, node:true, esversion: 11 */
'use strict';

const assert = require('assert');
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

    it('can end without a semicolon if it is clear that they do', () => {
      check('{% if a %}if (b) {}{% endif %} c();', '{% if a %}\n    if (b) {}\n{% endif %}\nc();');
      check('{% if a %}b(){% endif %} var c;', '{% if a %}\n    b()\n{% endif %}\nvar c;');
      check('{% if a %}b(){% endif %}{# c #}\nd()', '{% if a %}\n    b()\n{% endif %}{# c #}\nd()');
      check('{% if a %}{% for b in c %}d(){% endfor %}{% endif %}\ne()', '{% if a %}\n    {% for b in c %}\n        d()\n    {% endfor %}\n{% endif %}\ne()');
      check('break\n{% if a %}b();{% endif %}\nc++\n{% if a %}b();{% endif %}\nd', 'break\n{% if a %}\n    b();\n{% endif %}\nc++\n{% if a %}\n    b();\n{% endif %}\nd');
      stays('var\n    {% if a %}b{% endif %};\nf()\n{% if b %}c{% endif %}d()');
    });

    it('are part of the statement before them if they go on with it', () => {
      check('a\n{% if b %}\n+ 1\n{% endif %}\n&& d', 'a\n    {% if b %}\n    + 1\n    {% endif %}\n    && d');
      check('a\n{% if b %}\n(c)\n{% endif %}\nd', 'a\n    {% if b %}\n    (c)\n    {% endif %}\nd');
      check('a;\n{% if b %}\n(c)\n{% endif %}\nd', 'a;\n{% if b %}\n    (c)\n{% endif %}\nd');
      check('if (a) {}\n{% if b %}\n(c)\n{% endif %}\nd', 'if (a) {}\n{% if b %}\n    (c)\n{% endif %}\nd');
    });

    it('can follow brackets that do not match', () => {
      check(')\n{% if a %}\nb();\n{% endif %}', ')\n{% if a %}\n    b();\n{% endif %}');
      check('`${ ) } `;\n{% if a %}\nb();\n{% endif %}', '`${ ) } `;\n{% if a %}\n    b();\n{% endif %}');
      check('{ (\n}\n{% if a %}\nb();\n{% endif %}', beautify('{ (\n}\n', django) + '\n{% if a %}\n    b();\n{% endif %}');
    });

    it('can be the body of a clause', () => {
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
      const inside = '{\n    {% if a %}\n        b: 1\n    {% endif %}\n}';
      for (const start of ['x = ', 'export default ', 'f(']) {
        check(`${start}{ {% if a %}b: 1{% endif %} }`, start + inside);
      }
      check('f(x => { {% if a %}b(); c(){% endif %} });', 'f(x => {\n    {% if a %}\n        b();\n        c()\n    {% endif %}\n});');
      check('{ "a": 1, {% if b %}"c": 2,{% endif %} "d": 3 }', '{\n    "a": 1,\n    {% if b %}\n        "c": 2,\n    {% endif %}\n    "d": 3\n}');
    });

    it('indent the items of an array', () => {
      check('var list = [\n{% for i in items %}\n{ id: {{ i.id }} },\n{% endfor %}\n];', 'var list = [\n    {% for i in items %}\n        {\n            id: {{ i.id }}\n        },\n    {% endfor %}\n];');
      check('var a = [\n{% for b in c %}\n"{{ b }}",\n{% endfor %}\n"d"\n];', 'var a = [\n    {% for b in c %}\n        "{{ b }}",\n    {% endfor %}\n    "d"\n];');
    });

    it('stay on their line if the source has them there', () => {
      stays('x = [{% for a in b %}{{ a }}, {% endfor %}1];');
      stays('f(a, {% if b %} b, {% endif %} c);');
      stays('x = [{{#each a}}"{{this}}", {{/each}}];', handlebars);
    });

    it('have a comma of their own', () => {
      const comma = '{% if not forloop.last %},{% endif %}';
      check(`x = [\n{% for a in b %}\n{ c: {{ a }} }${comma}\n{% endfor %}\n];`, `x = [\n    {% for a in b %}\n        {\n            c: {{ a }}\n        }${comma}\n    {% endfor %}\n];`);
      check(`x = {\n{% for a in b %}\n"{{ a }}": 1${comma}\n{% endfor %}\n};`, `x = {\n    {% for a in b %}\n        "{{ a }}": 1${comma}\n    {% endfor %}\n};`);
      stays('x = [{{#each a}}{{b}}{{#unless @last}},{{/unless}}{{/each}}];', handlebars);
    });
  });

  describe('sections in an expression', () => {
    it('keep the spaces of the source', () => {
      stays('var x = {% if a %}1{% else %}-2{% endif %};');
      stays('var x = a{% if b %}_c{% endif %}d;');
      stays('{% if a %}b{% else %}c{% endif %}.d();');
      stays('return {{#if a}}{{b}}{{else}}null{{/if}};', handlebars);
      stays('x = {{#if a}} 1 {{else}} 2 {{/if}};', handlebars);
      check('x={% if a %}{b:1}{% else %}/c/{% endif %};', 'x = {% if a %}{\n    b: 1\n}{% else %}/c/{% endif %};');
    });

    it('can hold other sections', () => {
      stays('x = {% if a %}[{% for b in c %}{{ b }},{% endfor %}]{% endif %};');
      stays('x = {% if a %}{% if b %}1{% else %}2{% endif %}{% else %}/b( c/{% endif %} / 2;');
      stays('x = {% if a %}{% for b in c %}1{% endfor %}{% else %}/b( c/{% endif %};');
      stays('x = {% if a %}1{% for b in c %}\n    + {{ b }}\n    {% endfor %}{% endif %};');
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

  it('are not looked for in strings, comments and regular expressions, or if their language is off', () => {
    stays('a = "{% if b %}c";\n// {% endif %}\nd = /{% if %}/;\ne = `{% if f %}  g ${ {% h %} }`;');
    stays('a = `${b{% raw %}}}{% endraw %}`;\nc();');
    stays('`${ f({% if a %}1,{% endif %}  {a: {% if b %}c;{% endif %}}) }`;\nd();');
    assert.strictEqual(beautify('{% if a %}\nb;\n{% endif %}', { templating: ['django'] }), '{% if a %}\n    b;\n{% endif %}');
    check('x = {{#if a}}b{{/if}}', beautify('x = {{#if a}}b{{/if}}', { templating: ['erb'] }), { templating: ['erb'] });
  });

  it('do not hide where a regular expression can start', () => {
    stays('{% if a %}\n    /b( c/.test(d);\n{% endif %}\nx = {% if a %}1{% else %}/b( c/{% endif %};\ny = a {% if b %} / 2{% endif %} / 3;');
  });
});
