# Templating tags in the layout engine

A design, tested with throwaway prototypes. Three parts of [the plan](#plan) are built, in
the HTML trial only, for Handlebars and Django: sections that nest,
[optional wrappers](#optional-wrappers), and sections with one tag of an element in every
branch. Nothing else is.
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
| kept | `{% verbatim %}...{% endverbatim %}`, `{literal}...{/literal}` | one token, up to its closing tag |
| open, middle, close | `{% if %}`, `{% else %}`, `{% endif %}` | tokens that can form a section |
| alone | `{% include %}`, `{% load %}`, `<?php f(); ?>` | a token |

A comment tag is not a `Comment` in the engine's sense. Those get a space on each side,
which would change HTML text.

How an adapter tells them apart:

| Language | Opens | Middle | Closes |
|----------|-------|--------|--------|
| Handlebars | `{{#x`, `{{^x` | `{{else`, `{{^}}` | `{{/x` |
| Django, Jinja | any `{% x %}` that has an `{% endx %}` | a list: `else`, `elif`, `empty`, `plural` | `{% endx %}` |
| Smarty | any `{x}` that has a `{/x}` | a list | `{/x}` |
| ERB | `if`, `each do \|i\|`, a final `{` | `else`, `elsif`, `when`, `} else {` | `end`, `}` |
| PHP | `if (...):`, a final `{` | `else:`, `} else {` | `endif;`, `}` |
| Angular | `@if (...) {` | `} @else {` | `}` |

**Unknown tags need no list.** An opening tag without a partner stands alone. So
`{% cache %}...{% endcache %}` indents and `{% widget %}` does not, whatever they mean.
Only middle tags need a list. An unlisted one is laid out like the content around it.

Find partners over the whole file, before grouping. The first prototype looked only among
siblings, and paired the first `{{#if}}` of an optional wrapper with the last `{{/if}}`.

The ERB and PHP rules are regular expressions over the code, and will misread some of it.
The result is then a wrong indent, not changed text.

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

The HTML trial builds frames with one body: each branch of an edge has one tag of the
element, or none. Two edges fit if they have the same names in the same order, so `<a>` or
`<span>` can start an element that `</a>` or `</span>` ends. If every branch has the same tag,
the section fits a plain tag too. Where a tag may end an element or not, the elements it may
end, and those inside them, get no frame. The body also ends with an empty token, which
lines up the last edge with the first.

**JavaScript and CSS** do not get frames. A section stays ordinary tokens if its two tags
are in different blocks, as today. If a section has several branches, and one of them has
unmatched brackets, keep the source from there to where the brackets match again.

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
| J11 | `"a" + {% if b %} "b" + {% endif %} "c"` | poor | the same |
| C1, C2, C3 | CSS values, declarations, rules | **breaks the file** | right |
| C4 | `@media {` and `}` in different sections | **breaks the file** | valid, crossed |
| C5 | a section inside a selector list | **breaks the file** | valid, ugly |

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

The prototypes use a small HTML reader of their own, the real JavaScript tokenizer and
parser with a few changes, and the trial CSS adapter with placeholders.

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

**Not covered**, and laid out as before: a wrapper with two elements in one section, or with
its end tag outside a section.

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

Not worked out: PHP drops a newline straight after `?>`, so a wrap there can differ from
a space. I expect it to matter only in inline text.

## What changes where

**The engine: nothing.** `indentWrapped: 'never'`, `separators`, `wrappedBubbles`,
`forbid` and empty tokens were enough.

**Two helpers beside `nodes.js`.** `js/src/layout/frames.js` finds the frames in a list of
tags, for any language with elements. `js/src/layout/sections.js`, about 75 lines, knows
`open`, `middle` and `close`, and no language: `pair_tags(tags)` finds partners, and
`group_sections(children, make_section)` folds siblings into blocks.

**One tag reader, `js/src/core/template_tags.js`.** Given the text of a tag, it returns the
kind and name. Finding where a tag ends is still up to each tokenizer: the HTML trial does it in
`js/src/html/layout_tokenizer.js`, which leaves the tokenizer of the current beautifier as
it is. When JavaScript needs tags too, move that part into `js/src/core`, so that
every tokenizer on the stack asks it first, except inside strings.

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
| **Placeholders**: swap tags for names, parse, swap back | Worked for CSS, which has no other way in yet. Each position needs a name that is valid there, such as `@T1;` or `T1`. It says nothing about crossing: Prettier's Jinja plugin works like this and fails on H2, H3's Django form and H4. |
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
2. **Frames in HTML,** with random tests for lost text and changed whitespace. Optional
   wrappers of one element, and branches that each open or close one, are built. Still to do:
   several elements in one section, and sections that close one element and open the next.
3. **JavaScript:** statements, properties and items; then kept source. Fix the runs that
   were not stable first.
4. **CSS:** tags in the tokenizer, not placeholders.
5. **ERB, PHP, Smarty, Angular,** and the options. For ERB and PHP, first measure on real
   templates how often the rules misread a tag.

## Decisions

Made:

| Question | Decision |
|----------|----------|
| Indent sections by default? | Yes, for each language where that is reliable. Handlebars and Django pair their tags by name, and are. ERB and PHP have to show it first. |
| After an optional wrapper, does the content indent (H3)? | Yes, in every language, with a setting to turn it off. Built. |
| What does the first step cover? | Only sections that nest, in the HTML trial. |

Open:

| Question | Proposal |
|----------|----------|
| Is H4 good enough, with the loop at the row's indent? | Yes. Anything better needs special cases. |
| Keep the source when JavaScript branches have unmatched brackets? | Yes. Today the rest of the file goes wrong. |
| Give JavaScript and CSS frames too? | No. |
| Does the helper go in the layout folder? | Yes, and step 1 put it there. It knows no language, and other adapters need it. |
| Are tags on in scripts and styles of a page by default? | Yes, with the page's `templating`. |
| Keep the content of `blocktranslate` as it is? | Yes, along with `verbatim`, `raw` and `comment`. Step 1 does. |

## Not tested

Smarty; a script or style with tags inside a page, in one tree; Handlebars raw blocks
(`{{{{raw}}}}`); real templates for anything but Django and Jinja; width limits in
JavaScript; speed. Reading each tag once should cost little, but that is a guess.
