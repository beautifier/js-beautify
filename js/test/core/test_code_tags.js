/*jshint mocha:true, node:true, esversion: 11 */
'use strict';

const assert = require('assert');
const { InputScanner } = require('../../src/core/inputscanner');
const { read_erb, read_php } = require('../../src/core/code_tags');

// What an ERB or PHP tag does. The odd ones are from public templates.
describe('code tags', () => {
  const check = (read, text, ...steps) => {
    const result = read(new InputScanner(text + ' after'));
    assert.strictEqual(result.text, text);
    assert.deepStrictEqual(result.steps, steps, text);
  };

  describe('of ERB', () => {
    const erb = check.bind(null, read_erb);

    it('open a section', () => {
      erb('<% if a %>', 'open');
      erb('<%- unless a -%>', 'open');
      erb('<% while a do %>', 'open');
      erb('<% case a %>', 'open');
      erb('<%= form_for a, class: "do" do |f| %>', 'open');
      erb('<% list.each { |a| %>', 'open');
      erb('<% x = 1; if x %>', 'open');
      erb('<% while a do b.each do |c| %>', 'open', 'open');
      erb('<% list.each do |a|\nif a %>', 'open', 'open');
      erb('<% until a\n b do %>', 'open', 'open');
    });

    it('close and continue one', () => {
      erb('<% end %>', 'close');
      erb('<% end if a %>', 'close');
      erb('<% end # if a %>', 'close');
      erb('<% end end %>', 'close', 'close');
      erb('<% else %>', 'else');
      erb('<% elsif a %>', 'middle');
      erb('<% when 1 %>', 'middle');
      erb('<% end\nelse %>', 'close', 'else');
      erb('<% else b end %>', 'close');
      erb('<% }) %>', 'close');
    });

    it('do neither if they are complete', () => {
      erb('<%= a if b %>');
      erb('<%# if a %>');
      erb('<% return unless a %>');
      erb('<% a = b rescue c %>');
      erb('<%= if a\n1\nelse\n2\nend %>');
      erb('<%= f(a: if b then c else d end) %>');
      erb('<%= f if: 1, end: 2, do: :end %>');
      erb('<%= a.end + a.class + @if + :do %>');
      erb('<%= a.map { |b| b } %>');
      erb('<%= a =~ /do {/ ? 1 / 2 : 3 %>');
    });

    it('can have words in strings', () => {
      erb('<%= "end" + \'} else {\' + `do` %>');
      erb('<%= "a\\"end #{b["c"].map { |d| "}" }} end" %>');
      erb('<%= %r{([a-z]{1})end} + %q((a) end) + %w[if do end] + %w(end) + %{<a href="#{b[:c]}">end</a>} %>');
      erb('<%= "#{if a then {b: "}"} end}" + "\\\\#{"\\#{"}" %>');
      erb('<%= f <<-A, b do %>', 'open');
      erb('<%= f <<~A, b\n  if it\'s\n  A\n if c %>', 'open');
    });

    it('can have braces, as in EJS', () => {
      erb('<% if (a) { %>', 'open');
      erb('<% } else { %>', 'else');
      erb('<% } else if (a(b)) { %>', 'close', 'open');
      erb('<% for (var i = 0; i < 1; i++) { %>', 'open');
      erb('<% list.forEach(function(a) { %>', 'open');
      erb('<% }); %>', 'close');
      erb('<% // don\'t } if (a) {\n} %>', 'close');
    });
  });

  describe('of PHP', () => {
    const php = check.bind(null, read_php);

    it('open a section', () => {
      php('<?php if ($a): ?>', 'open');
      php('<?php if ($a) { ?>', 'open');
      php('<?foreach (a($b) as $c) : d(); ?>', 'open');
      php('<?php IF ($a): foreach ($b as $c): ?>', 'open', 'open');
      php('<?php switch ($a): case 1: ?>', 'open');
      php('<?php add(function() { ?>', 'open');
      php('<?php if ($a) { b(); } else { ?>', 'open');
      php('<?php if ($a) b(); while ($c): ?>', 'open');
    });

    it('close and continue one', () => {
      php('<?php endif ?>', 'close');
      php('<?php }); ?>', 'close');
      php('<?php endforeach; endif; ?>', 'close', 'close');
      php('<?php else: ?>', 'else');
      php('<?php else if ($a): ?>', 'middle');
      php('<?php } else { ?>', 'else');
      php('<?php } elseif ($a) { ?>', 'close', 'open');
      php('<?php endwhile; else: ?>', 'close', 'else');
      php('<?php endwhile; else: a(); endif; ?>', 'close', 'close');
      php('<?php } else { a(); } ?>', 'close');
      php('<?php break; case A::B: ?>', 'middle');
      php('<?php default: ?>', 'else');
    });

    it('do neither if they are complete', () => {
      php('<?= $a ?>');
      php('<?php if ($a) { b(); } ?>');
      php('<?php if ($a) echo $b ? 1 : 2; ?>');
      php('<?php if ($a): b(); else: c(); endif ?>');
      php('<?php endpoint(); $a->endif(); $endif = a::endif; ?>');
      php('<?php $a = match($b) { 1 => 2, default => 3 }; ?>');
      php('<?php // } ?>');
      php('<?php # } ?>');
      php('<?php #[A] /* ?> } */ ?>');
    });

    it('can have words and ends of tags in strings', () => {
      php('<?php a("?>\\"}", \'{?>\'); ?>');
      php('<?php echo <<<"A"\n{ ?> it\'s\n  A; if ($b): ?>', 'open');
    });
  });

  it('end at the end of the file without one of their own', () => {
    const read = (reader, text) => {
      const result = reader(new InputScanner(text));
      assert.strictEqual(result.text, text);
      return result.steps;
    };
    assert.deepStrictEqual(read(read_php, '<?php endif; a("'), ['close']);
    assert.deepStrictEqual(read(read_php, '<?php a(<<<A\n{ ?> b'), []);
    assert.deepStrictEqual(read(read_erb, '<% end; a("#{'), ['close']);
  });

  it('can print a value, or hold only comments', () => {
    const kind = (read, text) => {
      const { prints, has_code } = read(new InputScanner(text));
      return `${prints ? 'prints' : ''} ${has_code ? 'code' : ''}`;
    };
    ['<?= $a ?>', '<?php echo $a ?>', '<?PHP print($a) ?>'].forEach(text => assert.strictEqual(kind(read_php, text), 'prints code'));
    ['<%= a %>', '<%-= a %>'].forEach(text => assert.strictEqual(kind(read_erb, text), 'prints code'));
    ['<?php a() ?>', '<?php echoes() ?>'].forEach(text => assert.strictEqual(kind(read_php, text), ' code'));
    assert.strictEqual(kind(read_erb, '<% a\n%>'), ' code');
    ['<?php /* a */ // b ?>', '<?php ?>'].forEach(text => assert.strictEqual(kind(read_php, text), ' '));
    ['<%# a %>', '<%\n# a\n%>'].forEach(text => assert.strictEqual(kind(read_erb, text), ' '));
  });

  it('are not read elsewhere', () => {
    ['<%% a %>', '<a', 'a <% b %>'].forEach(text => assert.strictEqual(read_erb(new InputScanner(text)), null));
    ['<?xml a?>', '<a', '< ?php'].forEach(text => assert.strictEqual(read_php(new InputScanner(text)), null));
  });

  it('take linear time', function() {
    this.timeout(5000);
    ['"#{', '"', '%(', '/', '<<A ', '<<A\n', '#{a}', '\\"', '{ ', 'if ('].forEach(part => read_erb(new InputScanner('<% ' + part.repeat(1e5))));
    ['"', '\'', '/*', '<<<A\n', '<<<A ', '// ', 'if (', 'case ', '{'].forEach(part => read_php(new InputScanner('<?php ' + part.repeat(1e5))));
  });
});
