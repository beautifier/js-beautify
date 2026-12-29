# Layout engine

Decides line breaks, indentation and spacing for source code in any language. A
language supplies a tree of blocks and tokens; the user supplies settings.

    file -> tokenizer -> parser -> [ layout(tree, settings) ] -> text

It is experimental. JavaScript uses it with the undocumented `layout_engine`
option, from the API, a config file or the options for a page with scripts. The command
line has no flag for it yet. `../html/layout_beautifier.js` is a trial for HTML, and
`../css/layout_beautifier.js` is one for CSS. Nothing in this
folder depends on a language, or on the rest of js-beautify.

- `index.ts` is the engine. The build compiles it to `index.js`, which git
  ignores: run `make js` after changing it.
- `nodes.js` makes blocks and tokens for the parsers.
- `nesting.js` lets a parser read code of any depth without running out of stack.
- `sections.js` pairs templating tags, such as `{{#if a}}` and `{{/if}}`, and makes blocks of
  them. See [the design](../../../docs/layout/templating-design.md).
- `section_tokens.js` finds those sections in a list of tokens, before a parser reads it.
- `frames.js` finds the elements that have such a section for a start or an end.
- [examples](../../../docs/layout/examples/README.md) compares the output of different settings.
- The tests are in `js/test/layout`: `node --test js/test/layout/*.test.ts`.

## Core idea: three kinds of input, kept separate

js-beautify's token handlers mix these together:

| Kind       | Example                                    | Supplied by     |
|------------|--------------------------------------------|-----------------|
| Facts      | "this is a list with items and separators" | language adapter |
| Constraints| "no newline after `return`"                | language adapter |
| Style      | "wrap after `{`, indent 2"                | user settings   |

js-beautify's own JavaScript parser does not keep to this yet. It still reads eight
options, such as `brace_style`, so a tree made for one set of options may not suit
another.

## Model: blocks, boundaries and wrap points

Fully wrapped, `add(one, multiply(two, three, four), five);` is:

    add(
      one
      ,
      multiply(
        two
        ,
        three
        ,
        four
      )
      ,
      five
    );

The tree has one recursive type: a block holds blocks and tokens. There are no line
objects. What a line-based printer calls a line is a block (or part of one) whose
`isMultiline` is false. Lists, binary expressions and method chains are all blocks;
the last two just have no opener or closer.

A **boundary** is the place between two tokens. A **wrap point** is a boundary where a
wrap is allowed. A **wrap** puts a newline at a wrap point, and can occur nowhere else.
A boundary that does not wrap has a space or nothing.

The tree can forbid or require a wrap. Where it does neither, the settings decide. A
`//` comment makes a wrap point after itself, whatever the tree and the settings say.

A block **owns** the boundaries between its children. The boundaries before and after
the block belong to its parent. A block with nothing in it is left out.

The tree is for what the language needs, and it always beats the settings. If the tree
both requires and forbids the same wrap, that is a mistake in the parser, and an error:
either choice could change what the code means.

**Tree properties** (from the language adapter; beat style, except for two values of `spaceBefore`)

- Token or block `wrapBefore` / `wrapAfter`: `allow`, `forbid`, or `require`
- Block `wrapInside`: `allow` or `forbid`; `forbid` covers nested blocks
- Token or comment `sourceIndent`: if it starts a line, that line keeps exactly this
  indentation from the source, for code that is lined up by hand
- Token `spaceBefore`: `avoid` (the default), `prefer`, or `require`. The first two are
  wishes, which a style can override; `require` is not
- Comment `spaceBefore`: `require`, for a space even straight after an opener
- Token `role`: `open`, `separator`, or `close`; decides which boundary rule applies

**Settings**

For the whole tree:

- `width`: `Infinity` for no limit
- `wrapOrder`: `outermost`, or `lastFit` (js-beautify's order)
  - In `outermost`, a boundary past the width limit is only chosen over an earlier one
    if its block contains the earlier one's block.
- `indent`: the columns that a block adds, unless its kind has its own
- `indentText`: replaces the spaces of each indent, for tabs
- `baseIndent`: goes before every line that is not blank, and counts toward the width
- `maxBlankLines`
- `indentBlankLines`: write the block's indent on blank lines too
- `styles`: the settings of each kind of block

For a kind of block, besides its boundaries:

- `indent`
- `indentMode`: `nested`, `shared`, `merged` or `aligned`
- `alwaysIndent`: add the indent even if none of the block's own boundaries wrap.
  js-beautify does this inside `if (...)`, to set that code apart from the body
- `minItems`: with fewer items, `always` acts as `ifTooLong` at the boundaries that the
  block owns. The items are what is between its separators, or each child if it has none
- `columns`: by name, for `alignTo` at boundaries in this block or inside it. `maxPadding`
  limits the spaces that a row can get: see [Columns](#columns)
- `beforeOverrides`, `wrappedBubbles` and `separators`: see below

A setting with an unknown name or value is an error, which names it:
`Unknown setting: styles.call.wrap.afterOpener`. Kinds of block and of separator are the
language's own, so the engine cannot check those names.

Boundary settings are grouped by property. Each names the boundaries it applies to:

```js
call: {
  wrap: {
    afterOpen: 'ifTooLong',
    afterSeparator: 'ifTooLong',
  },
  wrapFollows: {
    afterOpen: 'group',
    afterSeparator: 'group',
    beforeClose: 'group',
  },
  space: {
    afterSeparator: 'always',
  },
}
```

The boundaries are `afterOpen`, `beforeSeparator`, `afterSeparator`, `beforeClose`,
`between` (neighbours with no separator, such as statements), `empty`, `before` and
`after`.

**Words.** Five properties take words:

| Property | Values | Default |
|----------|--------|---------|
| `wrap` | `never`, `ifTooLong`, `ifNothingElse`, `always` | `never` |
| `wrapFollows` | `nothing`, `group`, `block`, `branch` | `nothing` |
| `space` | `never`, `always`, `fromToken` | `fromToken` |
| `preserveNewlines` | `never`, `always`, `ifWrapped` | `never` |
| `indentWrapped` | `always`, `never`, `ifIndented` | `always` |

`countsAsWrap` (default `true`) and `onlyIfNextFits` (default `false`) are `true` or
`false`. `blankLines` is a number. `alignTo` is the name of a column.

A boundary that a property leaves out has the default, and so does everything in a block
kind with no style at all.

**`wrap`** says when the boundary wraps by itself:

| Value           | Wraps when                                                  |
|-----------------|-------------------------------------------------------------|
| `never`         | never                                                       |
| `ifTooLong`     | a line is too long, and this is the best place to wrap it   |
| `ifNothingElse` | a line is too long, and has nothing else to wrap            |
| `always`        | always                                                      |

**`wrapFollows`** says what else makes it wrap, by having a wrap in it:

| Value     | Follows                                                      |
|-----------|--------------------------------------------------------------|
| `nothing` | nothing                                                      |
| `group`   | the block's other boundaries that have `group`               |
| `block`   | every boundary that the block owns                           |
| `branch`  | the same, and every boundary in the blocks inside it         |

A boundary uses both. The `)` of a call often has `wrap` `never`, so that it is never the
place to wrap a long line, and `wrapFollows` `block`, so that it gets its own line once
the call wraps. `ifNothingElse` is for blocks that should stay on one line if they can.

**`space`** says whether a boundary that does not wrap prints a space. With `fromToken`,
the `spaceBefore` of the token after the boundary decides: `prefer` prints a space and
`avoid` does not. So the parser says what is usual, as in `return -a`, and the settings
only name what the user wants to be different. `require`
beats every style, for a space that the code needs, as in `1 .toFixed()`.

**`preserveNewlines`** also wraps the boundary where the source did, and keeps blank
lines up to `maxBlankLines`. If one boundary in a `group` wraps for any reason, including
this one, the others wrap too. So `group` with `preserveNewlines` means "one line, unless
the source was not". `ifWrapped` keeps the source's newline only if
another boundary in the block wraps, as for a `)` on its own line.

**`indentWrapped`** says whether a boundary that wraps indents. With `ifIndented` it
adds no indent, but follows one that another wrap in the block adds, such as `{` on its
own line. It does indent if there are comments at the boundary.

**`countsAsWrap`** `false` is for that same `{`. It has its own line in any case, which
does not mean that the block had to wrap. So boundaries that follow the `block` or the
`group` ignore that wrap, and so does `wrappedBubbles`. Those that follow the `branch` do
not. The wrap does count if there are comments at the boundary.

`before` and `after` are the boundaries around a block. If any property names one, that
block decides about the boundary, in place of the parent's `between`. With
`beforeOverrides`, `before` applies even if the parent has another rule for the
boundary, unless that rule is `always`: the boundary wraps in any case, so it keeps the
parent's other settings, such as its indent.

`separators` has rules for some kinds of separator, on the sides `before` and
`after`. They replace the block's `beforeSeparator` and `afterSeparator` entirely.

With `wrappedBubbles`, a block that is wrapped makes its parent count as wrapped
too. That goes on further out only if the parent has it as well.

`empty` is the boundary inside a block that holds nothing, such as `()`.

`blankLines` is the least number of blank lines at a boundary that wraps, such as one
between CSS rules. Where a block is the last one before a separator or closing token, its
`after` puts them before the comments there, if those have their own line.

`onlyIfNextFits` is for boundaries like the one after `=`: when a line is too long, skip
this boundary if what follows would not fit on a line of its own either, unless there
is nothing else to wrap. Without it, `outermost` moves a long call to the line
after `=` and then has to wrap the call as well.

**Comments** are attached to the token that follows them, and sit at the boundary
before it.

- A comment alone on its line keeps its own line, unless the tree forbids it.
- Otherwise it stays with its neighbour: `a, // about a` or `/* about b */ b`.
- `toEndOfLine` comments always get a newline after them, even over `forbid`.
  Trailing ones do not count toward the width.

**Unrecognized text** is a token with any text in it, including newlines. It is
written out unchanged.

The types are in [index.ts](index.ts).

## Where js-beautify's special cases go

| js-beautify                                 | Here                             |
|---------------------------------------------|----------------------------------|
| `print_newline`                             | `always`                         |
| `set_wrap_point`                            | `ifTooLong`                      |
| `allow_wrap_or_preserved_newline`           | `ifTooLong` + `preserveNewlines` |
| `multiline_frame` before `]`                | `wrapFollows: block`             |
| `brace_preserve_inline` lookahead           | `ifNothingElse` + `wrapFollows: branch`, on a kind for braces that were on one line |
| `operator_position`                         | `beforeSeparator` / `afterSeparator` |
| `comma_first` (pops the printed comma)      | `beforeSeparator` / `afterSeparator` |
| `remove_redundant_indentation` (after the fact) | a block adds its indent only if one of its own boundaries wrapped |
| `newline_restricted_tokens`                 | `wrapBefore: 'forbid'` on the token after it |
| `raw` output, unknown tokens                | a token with any text in it      |

The JavaScript adapter uses all of these, and js-beautify's own tests cover them. In the
HTML trial, `wrap_attributes: force` is `always`, `wrap_attributes_min_attrs` is
`minItems`, and the `aligned` values are `indentMode: aligned`.

With `brace_preserve_inline`, braces with more text than fits in the width are ordinary
braces from the start. If others do not stay on one line after all, the adapter changes
them to ordinary braces in the same tree, and lays that out again.

## Performance

`js/test/node-layout-engine-compare.js time` times both JavaScript engines on the
benchmark files. After a wrap, `fit` only measures again from the line where the
owning block starts, and stops once later boundaries cannot change the choice. So time
grows with file size, not with file size times the number of wraps.

Once settings are applied, most boundaries can never wrap. The engine joins the text
across those, and keeps a record (`Boundary`) only for the rest: about 44% of boundaries in js-beautify's
benchmark files at width 80, and 8-13% with no width limit. A boundary is joined if the tree forbids a
wrap, or `wrap` is `never` (or there is no width limit) and `wrapFollows` is `nothing`,
nothing such as `require` or `preserveNewlines` forces one, and there are no comments and no `alignTo`. This depends on the
settings, so joined text cannot be reused with different ones.

Ideas for later:

- **Reuse work between edits.** Lay out only the statements that changed, for
  format-on-save and range formatting.
- **Reuse the tree across settings**, for a live preview of style options.
- **Smaller blocks.** Building the tree and collecting its garbage is now the largest
  cost, and grows on large files.

Blocks remember their indent until a wrap changes one. The engine fits the lines again
if a wrap that it chose would count as the source's own the next time, which keeps
repeated formatting stable. It skips that if it could not change anything.

Nesting has no limit of its own in the engine or the JavaScript parser. The HTML trial's
parser runs out of stack at about 1,300 elements, and the CSS trial's at about 2,500 blocks or
1,300 parentheses. That is with Node 26.15. It depends on the version of Node and the size of
its stack, and changes with the code of the parsers.

Tokenizing stays outside the engine.

## A trial for CSS

`js/src/css/layout_beautifier.js` lays out CSS, with some Less and Sass, using the
same engine. The HTML trial uses it for the styles of a page, and its tests use it alone.
It matches js-beautify on most of the generated CSS cases; `js/test/layout/css.test.ts`
lists what it misses. `layout_tokenizer.js` beside it reads the tokens, `layout_tags.js`
finds where templating tags stand, and `layout_parser.js` makes the tree. Its kinds of block
start with `css.`, so they cannot clash with those of a script in the same page.
CSS needed three additions to the engine, none of them about CSS: `blankLines`, the
`after` style, and keeping blank lines around a comment that is alone in a block.
CSS cases do not wrap long lines, so they test newlines, blank lines, comments and
indents, but not fitting.

## Compared with other engines

Checked against each project's docs or source in December 2026.

| Engine        | Input                              | Where style lives        | Which boundary wraps first |
|---------------|------------------------------------|--------------------------|---------------------|
| Prettier      | `Doc` commands (`group`, `fill`)   | code that builds the doc | outermost group     |
| dprint-core   | print items, signals, conditions   | code that builds the items | last possible newline |
| Topiary       | tree-sitter tree + query file      | the query file           | none; follows the input |
| clang-format  | C-family and similar source        | settings                 | lowest penalty      |
| this one      | tree of blocks and tokens          | settings                 | a setting           |

## Decided

- Match a chosen subset of js-beautify's wrapping tests, not its exact output.
- TypeScript, no runtime dependencies.
- Wrap order is a setting, not fixed in the engine.
- Blocks own indent. A line's indent is the sum of its enclosing blocks' indents;
  a block that never wraps adds nothing. Lines store no indent of their own.
- Tokens and blocks carry properties saying how they may be laid out.

## Columns

`columns` on a block defines columns by name. `alignTo` at a boundary lines up what follows
it with the same place in the lines above and below:

```js
{
    host:    'localhost',
    port:    8080,
    retries: 3
}
```

- The column is that of the nearest block around the boundary that has one of that name.
- A **row** is a line that starts in that block and holds one boundary for the column. If it
  goes on to another line, it is not a row.
- A **run** is rows on lines next to each other. The widest row in a run sets the place.
- A row is left out if it is wider than the narrowest by more than `maxPadding`, or if the
  padding would make it too long.

Padding is added after all wraps are decided, so it cannot cause one. `indentMode: aligned` is
something else: there, the first item of a block sets where its lines start.

JavaScript objects use this with `align_columns: values`, and so does the CSS trial. The
option does nothing without `layout_engine`. [The design](../../../docs/layout/columns-design.md)
compares the choices. It also has ideas that are not planned: `ifAligned`, comments at the
ends of lines, `=` and tables.

## Several languages in one file

Being tried in the HTML and JavaScript parsers, outside this engine, which only
sees blocks and tokens, so a script is a block inside the tree for the page, and
the whole file is laid out once.

**One stack of languages.** Each entry is a tokenizer and its parser together. A
tokenizer can depend on what its parser knows, such as whether a `/` starts a
regular expression, so two separate stacks would have to be kept in step.

    html  (tokenizer + parser)
      javascript  (tokenizer + parser)      <script> ... </script>
        template string                     `... ${ ... } ...`

**Who ends the inner language** varies:

- **The outer one**, as with `<script>`: `</script>` ends it, even in the middle
  of a string. The outer tokenizer finds the end first, so the inner language can
  run on that part of the text alone.
- **The inner one**, as with `${`: only reading the code finds the matching `}`.
  These need one shared position in the source, and a parser that asks for one
  token at a time.

The JavaScript parser does the second kind for template strings. The parser
tells the tokenizer what it knows before the next token is read: `{} / 2` in a
`${ }` is a division, because the parser knows that `{}` is an object there. The
code in a `${ }` is part of the tree, but prints as it was. Its
blocks have kinds of their own, with no style, so later a setting can lay them
out.

Comments left over at the end of the inner language go to the next token of the
outer one, like any other comments.

**Templating languages do not nest**, so they are not entries in the stack:

    {% if wide %}<div class="wide">{% else %}<div>{% endif %}
      text
    </div>

Their tags have to be allowed between any two tokens of the other languages, and
inside one, as in `class="a {{b}}"`. [The design](../../../docs/layout/templating-design.md)
makes a tag a token, and a section that nests a block. The JavaScript parser and the
trials for HTML and CSS do that for Handlebars, Django, ERB and PHP. The HTML trial does it for
Smarty too, also in scripts and styles, and for Angular. ERB, PHP and Angular tags are
paired by count. The HTML trial also does it for sections that cross
elements, as above, if it is clear which elements each section starts and ends.

**Needed in this engine later:** settings for each language where they are now
shared by the whole tree (`width`, `maxBlankLines`, `wrapOrder`).

## To review later

Choices in the HTML trial that differ from js-beautify. They stay for now.

**Text that wraps goes on its own lines.** js-beautify keeps the start and end of the text
next to the tags. This changes the output for many pages. With `wrap_attributes: force`:

```html
<!-- js-beautify -->
<p>Read <a href="/docs"
        class="link">the docs</a> first. With some
    other text</p>

<!-- the trial -->
<p>
    Read <a href="/docs"
        class="link">the docs</a> first. With some
    other text
</p>
```

**Attributes that wrap are one level in from the line their tag is on**, if nothing else in
the text wraps. js-beautify adds a level for the `<p>` too:

```html
<!-- js-beautify -->
<p>Read <a href="/docs"
        class="link">the docs</a> first.</p>

<!-- the trial -->
<p>Read <a href="/docs"
    class="link">the docs</a> first.</p>
```

**Aligned attributes line up wherever the tag is.** js-beautify counts from the start of
the line, so they only line up if the tag starts it. With `wrap_attributes: force-aligned`:

```html
<!-- js-beautify -->
<p>Read <a href="/docs"
       class="link">the docs</a> first.</p>

<!-- the trial -->
<p>Read <a href="/docs"
           class="link">the docs</a> first.</p>
```

The first attribute also stays with its tag if the line is too long, since a line of its own
would start at the same column. js-beautify wraps it.

## Not built yet

- A flag for `layout_engine` on the command line
- Settings for each language in one tree (above)
- Templating sections that cross elements, if it is not clear which ones each starts and
  ends. [The design](../../../docs/layout/templating-design.md#where-it-does-badly) has examples.
