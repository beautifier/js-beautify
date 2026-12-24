/*jshint mocha:true, node:true, esversion: 6 */
'use strict';

const assert = require('assert');
const { beautify } = require('../../src/html/layout_beautifier');

// A trial of HTML and JavaScript in one tree. See html/layout_parser.js.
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
    });

    it('stay as they are if empty,or not JavaScript', () => {
      check('<div><script></script><script src="a.js"></script></div>', '<div>\n    <script></script>\n    <script src="a.js"></script>\n</div>');
      check('<script type="text/template"><p>\n  x</p></script>', '<script type="text/template"><p>\n  x</p></script>');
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

    it('keep templating tags, without indenting them', () => {
      check('<p>a{{#if b}}c{{/if}}d</p>', '<p>a{{#if b}}c{{/if}}d</p>');
      check('{{#if b}}<div>c</div>{{/if}}', '{{#if b}}\n<div>c</div>\n{{/if}}');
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
