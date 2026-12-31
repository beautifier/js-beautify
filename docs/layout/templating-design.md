# Templating tags in the layout engine

A design, tested with throwaway prototypes. [The plan](#plan) is built, for
Handlebars, Django, ERB and PHP. The HTML trial has sections that nest, sections that cross
elements, and a setting for [optional wrappers](#optional-wrappers). It also has
[Smarty](#smarty-as-built), also in scripts and styles, and [Angular](#angular-as-built).
JavaScript has [sections and kept source](#javascript-as-built), and so does
[the CSS trial](#css-as-built).
[The layout notes](../../js/src/layout/README.md) explain boundary, wrap point, wrap and block.

## Recommendation

**Make a templating tag a token. Make a section, such as `{% if %}...{% endif %}`, an
ordinary block when it nests. Change nothing in the engine.**

- The parser of the host language sees a tag as one item that may stand between any two
  others. Inside a string or an attribute value, a tag stays part of the text.
- After the host parser has built a block, a small helper looks at its children. An
  opening tag and its closing tag in the same block, with all between them, become a block.
- A section that crosses host blocks needs more in HTML: the *whole section* becomes the
  start or end of the element. That is still an ordinary tree.
- Where JavaScript is only valid once the tags are resolved, keep that part of the source.

Crossing tags looked as if they needed a second structure over the same tokens. They do
not. The prototypes ran the engine unchanged, crossing sections included.

## Kinds of tag

| Kind | Examples | In the tree |
|------|----------|-------------|
| value | `{{ x }}`, `<%= x %>`, `<?= $x ?>` | a token, or part of one: `b{{ c }}d` |
| comment | `{# x #}`, `{{!-- x --}}` | a token |
| kept | `{% verbatim %}...{% endverbatim %}`, `{php}...{/php}` | one token, up to its closing tag |
| open, middle, close | `{% if %}`, `{% else %}`, `{% endif %}` | tokens that can form a section |
| alone | `{% include %}`, `{% load %}`, `<?php f(); ?>` | a token |

A comment tag is not a `Comment` in the engine's sense. Those get a space on each side,
which would change HTML text.

How an adapter tells them apart:

| Language | Opens | Middle | Closes |
|----------|-------|--------|--------|
| Handlebars | `{{#x`, `{{^x` | `{{else`, `{{^}}` | `{{/x` |
| Django, Jinja | any `{% x %}` that has an `{% endx %}` | a list: `else`, `elif`, `empty`, `plural` | `{% endx %}` |
| Smarty | any `{x}` that has a `{/x}` | a list: `else`, `elseif`, `foreachelse` | `{/x}` |
| ERB | `if`, `each do \|i\|`, `{` | `else`, `elsif`, `when`, `} else {` | `end`, `}` |
| PHP | `if (...):`, `{` | `else:`, `case 1:`, `} else {` | `endif;`, `}` |
| Angular | `@if (...) {` | `} @else {` | `}` |

**Unknown tags need no list.** An opening tag without a partner stands alone. So
`{% cache %}...{% endcache %}` indents and `{% widget %}` does not, whatever they mean.
Only middle tags need a list. An unlisted one is laid out like the content around it.

Find partners over the whole file, before grouping. The first prototype looked only among
siblings, and paired the first `{{#if}}` of an optional wrapper with the last `{{/if}}`.

### ERB and PHP

These tags hold code, so what they do depends on all the words in them. `<?php if ($a) { b(); } ?>`
is complete, and `<%= form_for a do |f| %>` opens a section though it also prints a value.
`js/src/core/code_tags.js` reads the words, skips strings and comments, and lists what a tag
opens, continues and closes that is not over in the tag itself. A misread tag gives a wrong
indent, not changed text.

The first rules were regular expressions over the code. I compared both with a full Ruby or
PHP parse of public templates from GitHub in December 2026, one from each project:

| | Regular expressions | Reading the words |
|--|---------------------|-------------------|
| ERB: misread tags, of 14,536 | 483 (3.3%) | 0 |
| ERB: files with a wrong section, of the 647 that have any | 259 (40%) | 0 |
| PHP: misread tags, of 30,277 | 1,508 (5.0%) | 0 |
| PHP: files with a wrong section, of the 876 that have any | 429 (49%) | 0 |

I corrected the reader with these files. So I then ran it on 616 files from other projects,
of which 366 have sections: it misread no tag, and got every section right. GitHub chose which
results to return, and files that did not parse are left out.

**One tag can do several things**, such as `<?php endwhile; else: ?>`. One in five of the PHP
files with sections has such a tag. Closing tags have no names, so partners go by count.
`StepPairer` in `sections.js` pairs each tag with `add(tag)` as the reader reads it:

- What one tag opens is one section, with one indent. It ends at the tag that closes all of it.
- A tag goes with the outermost section it closes or continues. `endwhile; else:` is a middle
  tag of the `if` around the loop.
- A tag that closes a section and opens another, such as `} else {`, is a middle tag too.
- A section inside may then end without a tag of its own:

```php
<?php foreach ($a as $b): ?>
    <i>c</i>
    <?php if ($b): ?>
        <p>d</p>
<?php endif; endforeach; ?>
```

The ERB rules also cover the braces of `if`, loops and callbacks in EJS, but not its `switch`.

### Smarty, as built

Only the HTML trial has Smarty, in the content of a page and in its
[scripts and styles](#smarty-in-scripts-and-styles-as-built). `js/src/core/smarty_tags.js`
finds the tags of a whole page before the tokenizer starts, since a `{literal}` can start in
one element and end in another.

- A `{` starts a tag if one of these follows it, with no space between: a name, a `/` and a
  name, a `*`, or the start of a value such as `$a`. `{a:1}` and `{"a": 1}` are code.
- The tag ends at its own `}`. Strings, and tags inside the tag, can hold other braces:
  `{if $a == "}"}`, `{link a={$b}}`.
- Tags pair by name. So a block of a plugin needs no list: `{t}` indents its content if there
  is a `{/t}`.
- In `{literal}`, other Smarty tags are text. ERB and PHP tags still count.
- `{literal}` and `{strip}` leave their content level with them. Pages often have one around
  everything.
- `{php}...{/php}` stays as it is. So does a comment.
- In attributes, a tag stays part of the text.

```html
{strip}
<ul>
{foreach $items as $item}
<li>{$item.name|escape:"html"}</li>
{foreachelse}
<li>none</li>
{/foreach}
</ul>
{/strip}
{literal}
<script>if(a){b({c:1});}</script>
{/literal}
```

```html
{strip}
<ul>
    {foreach $items as $item}
        <li>{$item.name|escape:"html"}</li>
    {foreachelse}
        <li>none</li>
    {/foreach}
</ul>
{/strip}
{literal}
<script>
    if (a) {
        b({
            c: 1
        });
    }
</script>
{/literal}
```

**Other delimiters are not supported**, such as `<{if}>`, `[{if}]` and `{{if}}`. `<{/if}>` is
text, and not an element: it came out as `<{ /if}>` before. A script with such tags is still
formatted as code, which can add a space inside them.

### Smarty in scripts and styles, as built

A script or style has Smarty if its page does. `js: { templating: [...] }` and `css: { templating:
[...] }` replace that, as for the [other languages](#scripts-in-a-page-as-built). If they leave
Smarty out in a page that has it, a script or style with Smarty tags keeps its source, since
formatting those as code would damage them. A `.js` or `.css` file does not get Smarty: `{x}`
looks like code, and 2,290 of 5,537 `.js` files from npm hold something like a Smarty tag.

```html
{if $user}<p>{$user.name}</p>{/if}
<script>
var user={$user|json_encode},labels={ldelim}add:"{l s="Add" js=1}"{rdelim};
{foreach $tabs as $tab}
show("tab_{$tab.id}",{$tab.width});
{/foreach}
{literal}
$(function(){load({a:1});});
{/literal}
</script>
```

```html
{if $user}
    <p>{$user.name}</p>
{/if}
<script>
    var user = {$user|json_encode},
        labels = {ldelim}
            add: "{l s="Add" js=1}"
        {rdelim};
    {foreach $tabs as $tab}
        show("tab_{$tab.id}", {$tab.width});
    {/foreach}
    {literal}
    $(function() {
        load({
            a: 1
        });
    });
    {/literal}
</script>
```

```html
{if $wide}<p>wide</p>{/if}
<style>
.menu{color:{$color};
{if $wide}
width:{$width}px;
{/if}
}
{literal}
.icon{background:url("{/literal}{$path}{literal}")}
{/literal}
</style>
```

```html
{if $wide}
    <p>wide</p>
{/if}
<style>
    .menu {
        color: {$color};
        {if $wide}
            width: {$width}px;
        {/if}
    }
    {literal}
    .icon {
        background: url("{/literal}{$path}{literal}")
    }
    {/literal}
</style>
```

- The tags come from the list for the whole page. So a `{literal}` counts wherever it starts
  or ends, and what is code there stays code. No rule looks at quotes: a tag in the list is a
  tag in a string too, with any quotes of its own.
- A tag that prints is a name or part of one: `{$b}`, `a_{$b}_c`, `{func a=b}`.
- Comments, `{assign}`, `{append}`, `{config_load}` and `{$a = 1}` print nothing. They are tags
  on their own.
- `{literal}` and `{strip}` are tags on their own too, and not sections. They often cross the
  brackets of the code, and must not indent.
- `{ldelim}` and `{rdelim}` are the braces that they print. 107 of the 412 sample scripts and
  styles have them. A `{rdelim}` right after a `{` is a tag on its own: `{` and `{rdelim}` with
  nothing between them would be one tag.
- `a{b:c}` is code, and so is `a{b:c(d)}`. Smarty reports an error for both.
- If a tag ends up in more than one token, the script keeps its source. That can happen to a tag
  with a newline in a `//` comment, a tag with a `/` in a regular expression, and `${a}` in a
  template string outside `{literal}`.

**How it works.** `tags_in_code` in `smarty_tags.js` picks the tags of one script from the list
of the page. The tokenizers of JavaScript and CSS take a function that creates their tag reader.
The HTML trial passes one that creates a `TagReader` with those tags. That class is the only
one that has such a list, and it is not in the npm package. By default they create a
`TemplateReader`, which has none, so files come out as before.

### Angular, as built

Only the HTML trial has Angular. `js/src/core/angular_blocks.js` reads its tags, and a
`StepPairer` pairs them.

- `@` and a known name start a block, such as `@if`, `@for`, `@switch`, `@case` or `@defer`.
  Then come `(...)`, if there is a condition, and a `{`. Brackets and strings in the
  condition have to match. `{{` is the start of a value and not of a block.
- A `}` ends the block. With no block open, it is text.
- `} @else {` on one line is one middle tag. `@else if`, `@empty`, `@placeholder`, `@loading`
  and `@error` work the same way. If there are lines or comments between the `}` and the
  `@else {`, those are two middle tags. A comment there is in neither block, so it lines up
  with them.
- `@let a = b;`, `{{ a }}` and messages such as `{count, plural, =1 {one} other {many}}` are
  one token each.
- Any other `@` is text, as in an e-mail address.
- Scripts and styles never have Angular's tags.

```html
<ul>
@for (item of items; track item.id) {
<li>{{ item.name }}</li>
} @empty {
<li>none</li>
}
</ul>
@switch (mode) {
@case ('a') {
<p>{count, plural, =1 {one} other {many}}</p>
}
}
```

```html
<ul>
    @for (item of items; track item.id) {
        <li>{{ item.name }}</li>
    } @empty {
        <li>none</li>
    }
</ul>
@switch (mode) {
    @case ('a') {
        <p>{count, plural, =1 {one} other {many}}</p>
    }
}
```

### Which pages have Smarty or Angular

The tags of Smarty and Angular look like text and code. So `templating: 'auto'` turns them on
only for pages that need them. `js/src/core/page_language.js` looks at the page first:

- A page is Smarty, or Angular, if it has one whole section of that language outside scripts,
  styles and comments. One opening tag is not enough.
- A page with `<{/x`, `[{/x` or `{{/x` has other delimiters, and is not Smarty.
- A page with the C# of Razor around its `@if (a) {`, or with Blade's `@endif`, is not Angular.
- A Smarty page has no Django and no Handlebars: `{{` and `{%` mean other things there. ERB and
  PHP stay on. An Angular page has all of them.

`templating: ['smarty']` and `['angular']` turn them on without that check. A list without them
leaves them off. A list with `smarty` and also `django` or `handlebars` has no Smarty, as in
the current beautifier. If `smarty` is on, `indent_handlebars` does nothing.

The current beautifiers and their defaults do not change.

### How well that works

I compared the rules with Smarty's own compiler and with Angular's, on public templates from
GitHub in December 2026. I corrected the rules with the first set, and then ran them on
files from other projects:

| | First set | Other projects |
|--|-----------|----------------|
| Smarty: misread tags | 1 of 37,746 | 0 of 18,532 |
| Smarty: sections that are right | 7,952 of 7,952 | 3,655 of 3,655 |
| Angular: misread tags | 0 of 14,814 | 2 of 8,194 |
| Angular: sections that are right | 6,065 of 6,065 | 3,267 of 3,268 |

Files that do not compile are left out, and so are those with other delimiters.

The check for `auto` finds 830 of the 847 Smarty files with sections, and 1,142 of the 1,144
Angular files with blocks. The files that it misses have their sections only in scripts,
styles or comments, or have other delimiters. Of 8,256 pages in Handlebars, Django, ERB and PHP, it takes
one for Smarty, which has a `{/if}` of Smarty in it. It takes none of 318 Razor pages. It adds
less than 1% to the time for a page.

## The tree

**A section that nests** is one flat block. The middle tag is a separator, so the existing
settings give it the outer indent:

    section
      {% if a %}       role open
      <p>...</p>
      {% else %}       role separator, kind 'section.middle', indentWrapped: never
      <p>...</p>
      {% endif %}      role close

The same shape works for elements, attributes, statements, properties, array items and
CSS declarations. A section has the settings of the block it is in, plus those for its tags.

**A section that crosses, in HTML.** The prototype printed this tree:

    frame                      indent 0
      section                  {% if a %} <div class="w"> {% else %} <div> {% endif %}
      body                     an empty first token, then the content; this indents
      </div>

A *frame* is an element that has a section for an edge. Edges and bodies take turns, so
`{% if x %}</div><div>{% endif %}` is an edge between two bodies. The empty first token is
there because a block does not indent its own first token. The JavaScript and HTML parsers
already use empty tokens.

How the HTML parser finds frames:

1. Read each branch of a section by itself. Note which elements it closes and leaves open.
2. If no branch closes or leaves open any, the section nests.
3. Otherwise the section is an edge. Use the branch that does the most, so that two
   branches that each open a `<div>` open *one* element. A missing `else` does nothing.
4. An element whose closing tag may be left out, such as `<li>`, ends with its branch.

The HTML trial builds these frames. It is stricter in step 3, and does not need step 4:

- Two edges fit if they have the same names in the same order, so `<a>` or `<span>` can
  start an element that `</a>` or `</span>` ends. If every branch has the same tag, the
  section fits a plain tag too.
- If branches have the same number of tags, each of those is an element with an end of its
  own. If not, as in H15, they count as one.
- A section that starts what it ends, as in H4, may also do nothing.
- Where a tag may end an element or not, the elements it may end, and those inside them, get
  no frame.

A body also ends with an empty token, which lines up the next edge with the first.

**JavaScript and CSS** do not get frames. A section stays ordinary tokens if its two tags
are in different blocks, as today. If a section has several branches, and one of them has
unmatched brackets, keep the source from there to where the brackets match again.

### JavaScript, as built

With `layout_engine` on and the language in `templating`, `js/src/javascript/parser_tags.js`
decides where each tag stands before the parser reads the code:

| Place | Which tags | Layout |
|-------|------------|--------|
| section | each branch holds whole statements, properties or items | a block, with its content indented |
| alone | in no section, or in one that crosses, between statements or properties | a line of its own, or beside code as in the source |
| in an expression | all others | the source's spaces and newlines, and no indent of its own |

- A branch is whole if it ends with a separator, or if what follows the section ends the
  statement, property or item. A newline, a `}` or a word such as `var` ends a statement
  too. So `{% if a %}b(){% endif %} + c` is an expression.
- Sections around the items of a call or an array stay on one line if the source has them
  there. Those around statements and properties never do.
- Code after a tag follows the code before it, and each branch follows what is before its
  section. That is how `/` is a division in `a {% if b %} / 2{% endif %}`, and starts a
  regular expression in `{% else %}/x/`.
- `{% if not forloop.last %},{% endif %}` counts as a comma.
- A Django tag with no `end` tag anywhere in the file, such as `{% url "a" %}`, is a value.
- Tags in strings, template strings and their `${ }`, comments and regular expressions are
  text.

ERB and PHP tags are tokens like the others:

- An output tag, such as `<?= $a ?>`, `<?php echo $a; ?>` or `<%= a %>`, is a name or part
  of one.
- A code tag that opens, continues and closes nothing, such as `<?php the_id(); ?>`, stands
  for code. Right after a name, it is part of that name.
- One tag can close several sections, or close one and open another, such as
  `<?php endforeach; endif; ?>`.
- A section without a closing tag of its own ends inside a branch of the one around it. It
  can be a block too.
- With neither Django nor Handlebars on, `{{` is ordinary code.

For example:

```js
var list = [
<?php foreach ($items as $item): ?>
{id:<?= $item->id ?>,name:"<?= $item->name ?>"},
<?php endforeach; ?>
];
```

```js
var list = [
    <?php foreach ($items as $item): ?>
        {
            id: <?= $item->id ?>,
            name: "<?= $item->name ?>"
        },
    <?php endforeach; ?>
];
```

One limit: if one PHP tag prints and opens a section, a `+` after it loses its space.
`x = <?php echo $a; if ($b): ?> + 1<?php endif ?>;` comes out with `+1`. Only spacing
changes.

Source is only kept if a section has several branches and its brackets match again before
the end of what is around it. If not, its tags stay ordinary tokens.

### Scripts in a page, as built

In the HTML trial, a script has the tags of the page's `templating`: by default those of
Django, ERB, Handlebars and PHP, or those of a
[Smarty page](#smarty-in-scripts-and-styles-as-built). `js: { templating: [...] }` replaces them
for scripts. The current beautifier and JavaScript files keep their defaults.
[Styles](#styles-in-a-page-as-built) work the same way.

```html
<script>
var user=<?= json_encode($user) ?>;
<?php if ($user["admin"]): ?>
show("<?= $user["name"] ?>",['{{','}}']);
<?php endif; ?>
</script>
```

```html
<script>
    var user = <?= json_encode($user) ?>;
    <?php if ($user["admin"]): ?>
        show("<?= $user["name"] ?>", ['{{', '}}']);
    <?php endif; ?>
</script>
```

So a script with no tags must come out as it does with templating off. These rules see to
that. They hold for JavaScript files with `templating` set too:

- A tag has an end. Without one, it is code or text.
- **The quote of a string ends the string, even after the start of a tag, unless a string of
  the tag can start there.** None can start after a name, a closing bracket or a `;`, or before
  a `+`, a `;`, a closing bracket or the end of the line. Right after the start of the tag and
  up to one name, none can start before a comma or an operator either. So `'{{'` and
  `'{% if ' + a` are strings, and `"<?php echo $a["b"]; ?>"` is one string. The same goes for
  the `` ` `` of a template string.
- Where a block can start, `{{ a(); }}` is a block in a block, because it holds a `;`. In
  `x = {{ $a; }}` it is a tag.
- In code, `{#a = 1`, `{#a;` and `{#a(` start with a private field, not with a comment.
- If a script turns out to have no tags in its code, the parser reads it as it does with
  templating off.

Some plain code still looks like a tag, and comes out with the spaces of the source:

- `{{ a() }}`, two blocks with no `;` in them. Templates have many such lines.
- `'{{ a(', b, ') }}'`. It looks like `'<?= implode(',', $a) ?>'`.
- `'{{#if ' / b`: a string, divided.

### CSS, as built

The CSS trial works like JavaScript, with fewer cases. `js/src/css/layout_tags.js` decides
where each tag stands:

- A section is a block if each branch ends with a `;` or a `}`, or if the section is the last
  thing in its block. A newline does not end a declaration.
- A section with rules in it gets blank lines around it, as a rule does.
- A tag in a selector or a value keeps the spaces and newlines of the source. Spaces between
  selectors have a meaning, so none are added or lost there.
- A tag alone on its line, such as `{% include %}` or `{{ styles }}`, stays there.
- Source is kept if each branch opens a block, up to where that block closes.
- `#{{ id }}` is a `#` and a value, not the start of `#{`.
- In strings and unquoted urls, tags are text. They can hold quotes and brackets of their own.

ERB and PHP tags work the same way, in selectors, values, strings and urls. For example:

```css
.menu{color:<%= color %>;
<% if wide %>
width:<%= width %>px;
<% end %>
}
.icon-<%= name %>{background:url("<%= path %>")}
```

```css
.menu {
    color: <%= color %>;
    <% if wide %>
        width: <%= width %>px;
    <% end %>
}

.icon-<%= name %> {
    background: url("<%= path %>")
}
```

### Styles in a page, as built

In the HTML trial, `js/src/css/layout_beautifier.js` lays out a `<style>`, in the tree of the
page. A style has the tags of the page's `templating`, and `css: { templating: [...] }`
replaces them. It has the options of the current CSS beautifier, which stays as it is. The
indent character and the number of blank lines are the page's, as for a script.
Three kinds of style keep their source: one with a `type` that is not CSS, one that starts with
`<!--` or `<![CDATA[`, and one that starts with a Handlebars tag. Scripts do the same.

```html
<style>
.menu{color:<?= $color ?>;
<?php if ($wide): ?>
width:<?= $width ?>px;
<?php endif; ?>
}
.tag::before{content:"{{"}.tag::after{content:"}}"}
</style>
```

```html
<style>
    .menu {
        color: <?= $color ?>;
        <?php if ($wide): ?>
            width: <?= $width ?>px;
        <?php endif; ?>
    }

    .tag::before {
        content: "{{"
    }

    .tag::after {
        content: "}}"
    }
</style>
```

A style with no tags comes out as it does with templating off. These rules see to that:

- A tag has an end. Without one, it is CSS or text. No other `{{` or `{#` starts
  before that end.
- The quote of a string ends the string, by the rules for [scripts](#scripts-in-a-page-as-built).
  `js/src/core/tag_patterns.js` holds them for both languages. In CSS, a comma is the only
  operator that can follow a string.
- `{{a:b}}` has a declaration in it, and is not a tag. `{{ G::h() }}` and `{{ a|b:"c" }}` are tags.
- `{#a{b:c}}` and `{%a{b:c}}` are rules in a block. So a tag that has a name right after its
  `{#` or `{%` has no `{` in it. A comment that ends on the same line is the exception:
  `{#old{color:red}#}`.

In broken CSS, `a{#b}...#}` can be a comment.

## Results

Each input ran through the prototype and through js-beautify at `b72e7e27`, with
`templating` set to the language.

| | Input | Today | This design |
|--|-------|-------|-------------|
| H1 | Django `for` around `if`/`else` | right, but no indent for sections | indented |
| H2 | each branch opens the `<div>` | everything after is one level too deep | right |
| H3 | optional wrapper | Handlebars: tidy, but the content has no indent. Django, ERB, PHP: the content is indented, but the tags of the sections do not line up | right |
| H4 | row split inside a loop | tags and rows mixed | readable; `for` loses an indent |
| H5 | `item{{#if many}}s{{/if}}.` | unchanged | unchanged |
| H6 | the same at width 40 | valid, ugly | the same |
| H7 | tags in a string, around and in attributes | unchanged | unchanged |
| H8 | unknown and lone tags | no indent | `cache` indented, others not |
| H9, H10 | ERB `do`/`end`, PHP `if:` and `{` | no indent | indented |
| H11 | `{% verbatim %}` | content indented | kept |
| H12 | Angular `@if`/`@else` | indented | the same |
| H18 | `<li>` with no closing tag, in a loop | `endfor` inside the `<li>` | right |
| H21 | `<div{% if b %} class="x"{% endif %}>` | adds spaces, and `</div>` too deep | right |
| J1 | `{{ y }}` as a value, in a name, in a string | unchanged | unchanged |
| J2 | `if`/`else` around statements | no indent | indented |
| J3, J8 | sections around properties and array items | no indent | indented |
| J4 | `if (x) {` and `}` in different sections | crossed | the same |
| J5, J9 | each branch opens a brace | rest of the file too deep | source kept, rest right |
| J7 | `x = {% if a %}1{% else %}2{% endif %}` | unchanged | unchanged |
| J11 | `"a" + {% if b %} "b" + {% endif %} "c"` | poor | the lines of the source, indented |
| C1, C2, C3 | CSS values, declarations, rules | **breaks the file** | right |
| C4 | `@media {` and `}` in different sections | **breaks the file** | valid, crossed |
| C5 | a section inside a selector list | **breaks the file** | the spaces of the source |

Real output:

H2, today and then this design:

```html
<section>
    {% if wide %}<div class="wide">{% else %}<div>{% endif %}
            text
        </div>
        <p>after</p>
</section>
```

```html
<section>
    {% if wide %}<div class="wide">{% else %}<div>{% endif %}
        text
    </div>
    <p>after</p>
</section>
```

H3 and H15, where the branches do not match:

```html
{{#if link}}
    <div class="card">
{{/if}}
    <p>text</p>
{{#if link}}
    </div>
{{/if}}
<p>after</p>
```

```html
{% if a %}
    <div>
    <section>
{% else %}
    <article>
{% endif %}
    <p>x</p>
{% if a %}
    </section>
    </div>
{% else %}
    </article>
{% endif %}
<p>after</p>
```

J8 and C2:

```js
var list = [
    {% for i in items %}
        {
            id: {{ i.id }}
        },
    {% endfor %}
];
```

```css
.a {
    color: red;
    {{#if big}}
        width: 10px;
    {{else}}
        width: 5px;
    {{/if}}
    margin: 0
}
```

C1, `a { color: {{ color }}; ...`, today and then this design:

```css
a {
    color: {
            {
            color
        }
    }

    ;
```

```css
a {
    color: {{ color }};
```

### Where it does badly

H4. The loop also crosses the row, so it gets the row's indent and not one more:

```html
<div class="row">
{% for p in products %}
    <p>{{ p }}</p>
    {% if forloop.counter|divisibleby:3 %}
        </div>
        <div class="row">
    {% endif %}
{% endfor %}
</div>
```

An element that a section opens together with another, but that closes by itself:

```html
{% if a %}
    <div>
    <section>
{% endif %}
    <p>x</p>
</section>
    <p>y</p>
</div>
```

H6. Wraps land inside a section in running text, because those are the only spaces:

```html
<p>
    Hello {{#if a}}dear
        {{name}}{{else}}you{{/if}}, you
    have
```

J5. The part that is kept has no indent of ours, though the code after it is right:

```js
{% if a %}
foo(1, function() {
{% else %}
bar(2, function() {
{% endif %}
b();
});
c();
```

J4 and C4 stay as crossed as today. A frame for JavaScript would need a parser that can
hold a block half open, and that is not worth it.

### Wider checks of the prototypes

- **Real HTML:** 646 templates from Django 6.1.4 and Wagtail 8.1.1. None failed, lost
  text, or changed on a second run. At width 60, none gained or lost whitespace between
  inline content. Only 16 have a crossing section.
- **Random HTML:** 20,000 inputs, with no width limit and at width 30; 2,177 had a crossing
  section. No failures of the same four kinds.
- **Random JavaScript:** 10,000 inputs, mostly broken code, each with and without keeping
  the source. No crashes and no lost text, but 138 of the 20,000 runs changed again when
  formatted twice. Without their tags, none did. The one I read had a tag at the end of an
  expression with no `;`.

The JavaScript engine, as built, had one of 60,000 random scripts with tags change again when
formatted twice, for a reason that has nothing to do with tags. It lost no text there or
in 30,000 broken scripts. About 550 of those broken ones changed again, and about 290 of
30,000 broken scripts with no tags.

The CSS trial was checked with 10,000 random stylesheets with tags. All kept their text and
were stable. Each was also rendered with every mix of its conditions, before and after. One
differed, by a space after a `:`, because the script had written a tag that starts a comment.
Of 20,000 broken stylesheets, none lost text and one was not stable, without tags. The 18
styles with tags in the sample pages kept their text and were stable. The current beautifier
adds spaces inside the tags of 16 of those.

ERB and PHP in JavaScript and CSS, as built, were checked too:

- 30,000 comparisons for JavaScript and 30,000 for CSS: random valid code, each in PHP
  colon form, PHP brace form and ERB. All gave the Django result.
- 374 scripts and 35 style blocks from public ERB and PHP templates kept their text and were
  stable. The scripts ran with no wrap and at 80 columns.
- 20,000 random broken scripts and 20,000 broken styles kept their text without a crash.
  645 scripts and 3 styles changed on a second format.
- 20,000 random Django and Handlebars scripts and 2,064 CSS cases gave the same output as
  before ERB and PHP.

The HTML trial was checked with 4,211 ERB and PHP templates, with no width limit and at width
60. All kept their text. Five changed again when formatted twice, for reasons that have nothing
to do with sections; six did before ERB and PHP had sections. 40,000 random pages came out the
same with ERB tags, `if:` and `{` as with Handlebars tags. Of 40,000 more with tags that do
several things, many without a partner, none lost text or changed again.

Tags in the scripts of a page, as built, were checked with default options:

- 633 JavaScript files that hold the start of a tag came out the same with all four languages
  on as with none, in three sets of options. 100 of them did not before the rules above.
- Of 55,280 random valid scripts with such text in strings, comments, regular expressions and
  template strings, 520 came out with other spaces, all in odd code such as `'{{#if ' / b`.
- 6,980 public templates kept their text. 274 changed, all with a tag in a script. Seven were
  not stable, against 11 before.

Styles in a page, as built, were checked too:

- 3,683 CSS, Less and Sass files of public packages, and the 14 in this repository, came out
  the same with all four languages on as with none.
- 50,000 random stylesheets kept their text. Four of 10,000 differed once rendered, all with
  a `{#` that has two meanings. One of 40,000 broken ones was not stable.
- 6,980 public templates kept their text, with no width limit and at width 60. 496 changed:
  483 only in a style, and 13 because a comment at the end of a script now keeps its line.
  Seven were not stable, the same as before.
- Of 518 styles with no tags in those templates, 497 came out as from the current beautifier.

The prototypes use a small HTML reader of their own, the real JavaScript tokenizer and
parser with a few changes, and the trial CSS adapter with placeholders.

Smarty and Angular in the HTML trial, as built, were checked with default options:

- 1,661 `.tpl` files and 3,018 Angular templates kept their text, with no width limit and at
  width 60. Of the 955 pages taken for Smarty, one was not stable, by a comment in its script. 61
  were not before. All 1,143 taken for Angular were stable.
- Those 955 pages kept each Smarty tag as it was. Before, 227 of them did not.
- 6,980 public templates in other languages came out the same, except for the one with Smarty.
- 40,000 random pages with sections came out the same in Smarty and in Angular as in
  Handlebars. 40,000 more for each, with tags that do not match, kept their text and were stable.
- 40,000 random pages with tags of both Smarty and Angular kept their text, and 50 were not
  stable. There, a word after Angular's `{` can turn into a Smarty tag when a newline follows it.

Smarty in scripts and styles was checked with the same pages:

- All kept their text and each Smarty tag as it was, with no width limit and at width 60. No
  page became unstable. No page in another language changed.
- Of the 412 scripts and styles with Smarty tags, 387 changed. Nine more already had the right
  format. Of the 16 others, 13 start with `<!`, as below, two are in an HTML comment, and one
  has a tag in two pieces.
- 12,000 random scripts and 11,603 random styles came out the same as with Django tags. Another
  4,000 and 3,879 at width 40 kept their text and were stable. 518 styles are left out, where
  `{a { }}` counts as a tag.
- 20,000 broken ones kept their text. 1,987 of the 10,000 scripts were not stable, against 1,985
  with Django tags. All styles were.
- 20,000 with `{literal}`, `{strip}`, `{ldelim}` and `{rdelim}` kept their text and tags. Six
  scripts were not stable.
- Nested sections and closing tags without a partner take quadratic time in scripts and styles,
  in every language. In JavaScript, 5,000 nested sections take about a second. Styles run out
  of stack before that.

## Indents

- A section indents its content when it wraps, like any block.
- A crossing section indents the tags inside it, and the element's body indents the rest.
  So content after `{{/if}}` lines up with the `<div>` above it, and that is one
  indent even if the section opens two elements.
- `indent: 0` for sections turns this off. H1 then gives exactly today's output.
  `indent_handlebars: false` can map to it.

## Optional wrappers

An element whose start and end tag are each in a section with a branch that has none. The
content indents, in every language, and the last section lines up with the first:

```html
{% if url %}<a href="{{ url }}">{% endif %}
    {{ title }}
{% if url %}</a>{% endif %}
```

`indent_optional_wrappers: false` leaves out the indent. Only the HTML trial has that
option. The two sections stay on one line, or on three, as in the source.

**Why indent?** The current beautifier does for Django, ERB and PHP, and not for
Handlebars. What people write does not decide it. In a sample of public templates on
GitHub from December 2026, with one wrapper from each project:

| Language | Projects | Content level with the `if` | Indented | Further out |
|----------|----------|-----------------------------|----------|-------------|
| Django, Jinja, Liquid, Twig | 207 | 113 | 86 | 8 |
| PHP | 71 | 37 | 34 | 0 |
| ERB | 57 | 24 | 31 | 2 |
| Handlebars | 28 | 15 | 12 | 1 |
| All | 363 | 189 (52%) | 163 (45%) | 11 (3%) |

The first section was on one line in 314 of them (87%). The searches were for `<div>` and
`<a>` only, and GitHub chose which results to return.

**Whitespace** beside the two sections counts as in text, even for a `<div>`. Without the
wrapper, the page has no block element there to hide a new space. The same goes for other
frames, on a side where a branch has text between the tag and the edge of the section.

**Not covered**, and laid out as before: a wrapper with its end tag outside a section.

## Wraps and spaces

The adapter marks these on tokens, as it does now for inline elements.

| Place | Rule |
|-------|------|
| in a string, attribute value or kept part | no boundary, so nothing can change |
| HTML text, no space in the source | `wrapBefore: 'forbid'`, no space |
| HTML text, space in the source | may wrap |
| beside a block element's tag | may wrap: whitespace there does not show |
| in a start tag | may wrap only where the source has whitespace |
| around a section that holds block elements | always wraps |
| around other HTML sections | wraps where the source did |
| JavaScript and CSS statements, properties, rules | each tag on its own line |
| inside a JavaScript expression | the spaces of the source |

A tag does not pass on what is beside it: in `a{% if b %}<p>` the first boundary may not
wrap. Whitespace also counts in `{% blocktranslate %}`, where it is part of the
translation's key. Step 1 keeps that content as it is. The prototype did not.

PHP drops a newline straight after `?>`. The HTML trial treats it as whitespace, like the
current beautifier, so an indent after it can add a space to inline text.

## What changes where

**The engine: nothing.** `indentWrapped: 'never'`, `separators`, `wrappedBubbles`,
`forbid` and empty tokens were enough.

**Three helpers beside `nodes.js`.** `js/src/layout/section_tokens.js` finds sections in a flat list
of tokens, and where kept source ends, for JavaScript and CSS. `js/src/layout/frames.js` finds the frames in a list of
tags, for any language with elements. `js/src/layout/sections.js` knows
`open`, `middle` and `close`, and no language: `pair_tags(tags)` finds partners by name,
a `StepPairer` finds them by count as each tag goes to `add(tag)`, and
`group_sections(children, make_section)` folds siblings into blocks.

**One tag reader, `js/src/core/template_reader.js`.** It finds where a tag ends, and
`template_tags.js` beside it says what kind of tag that is. For ERB and PHP,
`code_tags.js` does both. `tag_patterns.js` tells tags from strings and code that look like
them, for JavaScript and CSS. `js/src/html/layout_tag_reader.js` adds Smarty and Angular, for
the HTML trial alone: the npm package has JavaScript's part of this, and not those. The tokenizers of HTML,
JavaScript and CSS ask it first, except inside strings. Each language has a
`layout_tokenizer.js`, which leaves the tokenizer of the current beautifier as it is.

**Tokenizers** return a tag as a token, and stop a word at a section tag. Today
`{% if a %}x` is one word in HTML, and `{{#if a}}b` one name in JavaScript.

**Parsers** accept a tag wherever an item may stand: a node, attribute, statement,
property or array item. For recovery, the brackets and elements of the host decide the
tree and the tags never do, except for frames and kept source. In an expression, a tag is
neither operand nor operator. The check for kept source has to read ahead, as
`beautify preserve` does now.

## Alternatives

| Approach | Result |
|----------|--------|
| **Tags are only text** (today) | Simplest and safe. Cannot indent, and H2 is wrong. Still right for values and strings. |
| **Placeholders**: swap tags for names, parse, swap back | Worked for CSS, before its trial could read tags. Each position needs a name that is valid there, such as `@T1;` or `T1`. It says nothing about crossing: Prettier's Jinja plugin works like this and fails on H2, H3's Django form and H4. |
| **Attach tags to a boundary, like comments** | The host parser never sees them, which is good. But no block can form, so there is no indent. In the engine, `item{{#if many}}s{{/if}}.` became `item {{#if many}} s {{/if}} .` |
| **A second structure**: each token also counts the sections around it, and lines add that to their indent | I tried it with one changed line in a copy of the engine. Nested tags came out the same. Crossing ones did not line up, as below. It also breaks the rule that only blocks indent. |
| **Fork the parse for each branch** | Exact, but slow and complex, and the results have to be printed as one. Not tested. |

The second structure on H3:

```html
{{#if link}}
    <div class="card">
    {{/if}}
    <p>text</p>
    {{#if link}}
    </div>
{{/if}}
```

### What other formatters do

I ran the HTML inputs through the first three. The rest is from documentation.

- **Prettier 3.10.3, Handlebars:** reports an error for H3 and for `{{#if}}` around an
  attribute (H7). Its [2.3 notes](https://prettier.io/blog/2021/05/09/2.3.0.html) say so:
  tags that overlap "in a way that can't be represented in a tree" are not formatted.
- **prettier-plugin-jinja-template 2.2.0:** reports an error for H2, H4, H13 and H15. It
  also indented the inside of a `<pre>`. It finds partners by name, as this design does.
- **djLint 1.54.12:** works line by line, with no tree. It formats all of these, and
  indents tags inside a crossing section as this design does. It puts the content after an
  optional wrapper at the outer level: a valid choice, but the element then has no indent.
- **Prettier, Angular control flow:** matches H12. Users report that Angular rejects a
  block that crosses an element, so Angular needs no frames. I did not run its compiler.

## What to match from today

**Match:** Handlebars and Angular indents, `{{else}}` lined up with `{{#if}}`, inline
sections left on their line, newlines kept inside a tag.

**Do not match:** today adds a space in `class="foo"{{/if}}`, and its own tests call that
partial support. Nor today's output for H2 and H21, or where H3 puts the section tags.

**Bugs found today**, apart from this work: with default options, js-beautify breaks
`{{ y }}` inside a `<script>` or `<style>` of an HTML page, into nested braces. A
comment in `core/options.js` says that tags are on there. Setting `templating: ['django']` fixes the script, but not the
style, since the CSS beautifier has no support for tags at all.

## Plan

1. **Sections that nest, in the HTML trial.** Built. The tag reader for Handlebars and Django,
   and the helper. Crossing sections stay as they were. Useful alone: 630 of the 646 real
   templates need nothing more.
2. **Frames in HTML,** with random tests for lost text and changed whitespace. Built.
3. **JavaScript:** statements, properties and items, and kept source. Built.
4. **CSS, in the trial:** tags in the tokenizer, not placeholders. Built.
5. **ERB and PHP, in the HTML trial.** Built.
6. **ERB and PHP, in JavaScript and CSS.** Built.
7. **Smarty and Angular, in the HTML trial.** Built.
8. **Smarty, in the scripts and styles of a page.** Built.

## Decisions

Made:

| Question | Decision |
|----------|----------|
| Indent sections by default? | Yes, for each language where that is reliable. Handlebars and Django pair their tags by name, and are. ERB and PHP are too, by the numbers above. Built. |
| After an optional wrapper, does the content indent (H3)? | Yes, in every language, with a setting to turn it off. Built. |
| What does the first step cover? | Only sections that nest, in the HTML trial. |
| Keep the source when JavaScript branches have unmatched brackets? | Yes. Otherwise the rest of the file goes wrong. Built. |
| Are tags on in the scripts of a page by default? | Yes, with the page's `templating`, unless the `js` options have their own. Built in the HTML trial. |
| Are tags on in the styles of a page by default? | Yes, in the same way, unless the `css` options have their own. Built in the HTML trial. |
| Are Smarty and Angular on by default? | Only in a page with one whole section of that language. If `templating` names them, always. No new options. Built in the HTML trial. |
| Which languages does a Smarty page have? | Smarty, ERB and PHP. Not Django or Handlebars. Built. |
| Do `{literal}` and `{strip}` indent their content? | No. Built. |
| Is Smarty on in scripts and styles? | Only in a page that is Smarty, or whose `templating` names it, unless the `js` or `css` options have their own. Never by default in JavaScript and CSS files. Built. |
| Smarty with other delimiters? | Not supported. It should not be damaged. |
| Angular in scripts and styles? | Never. |

Open:

| Question | Proposal |
|----------|----------|
| Is H4 good enough, with the loop at the row's indent? | Yes. Anything better needs special cases. |
| Give JavaScript and CSS frames too? | No. |
| Does the helper go in the layout folder? | Yes, and step 1 put it there. It knows no language, and other adapters need it. |
| Keep the content of `blocktranslate` as it is? | Yes, along with `verbatim`, `raw` and `comment`. Step 1 does. |

## Not tested

Handlebars raw blocks (`{{{{raw}}}}`).
