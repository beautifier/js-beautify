# Columns in the layout engine

A design. Step 1 of [the plan](#plan) is built: values in JavaScript objects and in the CSS
trial. I wrote the examples here by hand. [Others](examples/columns.md) come from the engine.
[The layout notes](../../js/src/layout/README.md) explain boundary, wrap and block.

A column lines up part of several lines. Each of those lines is a *row*:

```js
var options = {
    host:    'localhost',
    port:    8080,
    retries: 3
};
```

This is not `indentMode: aligned`, which starts the lines of a block at one place, set by
the block's first item. Here the widest row sets the place, so every row has to be known first.

## Recommendation

**A block defines columns by name, and boundaries inside it align to them. Add the padding
after all wraps are decided. Off by default.**

- Rows are neighbors, each on one line of its own. A blank line, a comment line or a
  row of several lines ends the run.
- A row much wider than the narrowest one is left out. The others still line up.
- Padding never makes a line too long. A row that would be too long is left out.
- A third choice beside on and off, `ifAligned`, could align only runs that the source
  aligned. Not planned.

## What people asked for

| Issue | Wants |
|-------|-------|
| [#365](https://github.com/beautifier/js-beautify/issues/365) | values in objects |
| [#603](https://github.com/beautifier/js-beautify/issues/603) | `=` in assignments |
| [#1345](https://github.com/beautifier/js-beautify/issues/1345) | comments at the ends of lines |
| [#2275](https://github.com/beautifier/js-beautify/issues/2275) | CSS custom properties, `=` in HTML attributes, JavaScript variables |
| [#396](https://github.com/beautifier/js-beautify/issues/396) | *keep* the alignment that is there |

#396 has the most votes of these, and is the only one about keeping. An attempt at #365,
[#1209](https://github.com/beautifier/js-beautify/pull/1209), stopped partway. Its author
did not want objects aligned when their values are long functions.

## What other tools do

| Tool | Aligns | Default | What ends a run | A row that is too wide |
|------|--------|---------|-----------------|------------------------|
| gofmt | values, fields, comments | always, no option | blank line, value of several lines | in a literal, starts a new run if its key is 2.5 times the geometric mean of those before it, or 1/2.5 of it. Not if this key and the last are both 40 wide or less |
| Terraform | `=`, then comments | always, no option | any line without the `=` or comment | no limit |
| perltidy | `=`, `=>`, commas, comments and more | on | blank line | not checked |
| scalafmt | set by presets | `case` arrows and little else | blank line; `align.multiline` covers long statements | not aligned if a line would pass the width, unless `align.allowOverflow` |
| clang-format | assignments, declarations, macros, comments, arrays of structs | a choice for each | blank or comment line, unless told to go on | starts a new run if a line would pass the width |
| rustfmt | struct fields, enum values | off, unstable | blank line | no row in the run is aligned, if widest less narrowest is over the threshold |
| Uncrustify | about anything, each by itself | off | a number of lines, the *span* | a *threshold* for each |
| PHP-CS-Fixer | each operator by itself | off | depends on the choice | not checked |
| ESLint Stylistic | the `:` or the value | off | a line between, or a value of several lines | no limit |
| zig fmt | arrays, as tables | when the source wraps them as rows | | |
| Prettier | Markdown tables only | | | |
| Black, dprint | I found nothing | | | |

What I take from them:

- **All agree on neighbors**, and the ones I checked end a run at a blank line. That gives
  people a way to split a run by hand.
- **Tools for one language, with one style, leave it on.** Tools with options mostly leave
  it off. js-beautify has options.
- **The common complaint is the diff.** One new long name changes the lines around it.
  Scalafmt recommends `none` for that reason, and
  [Go has had](https://golang.org/issue/22852) [requests](https://golang.org/issue/17705)
  about it.
- **Prettier refuses to keep alignment** because
  [it does not depend on how the source was laid out](https://github.com/prettier/prettier/issues/10068).
  js-beautify does: it keeps newlines by default.
- **ESLint can permit alignment without asking for it**, with `mode: minimum`. Scalafmt's
  `align.loose` aligns only where the source has extra spaces or was aligned. `ifAligned`
  below is the same idea.

## Options

### Which rows share a column

The value of `run` takes several lines. The rows around it:

```js
// 1. The whole block           // 2. Neighbors, long row in     // 3. Neighbors, long row out
{                               {                                {
    id:      1,                     id:  1,                          id: 1,
    run:     function() {           run: function() {                run: function() {
        go();                           go();                            go();
    },                              },                               },
    a:       2,                     a:       2,                      a:       2,
    timeout: 3                      timeout: 3                       timeout: 3
}                               }                                }
```

**Proposal: 3.** Option 1 joins rows that may be hundreds of lines apart, the problem in
#1209. Option 2 is what ESLint does. Option 3 is gofmt's, and is simpler here: padding a
row of several lines could move its other lines too.

### What to do with a wide row

```js
// 1. No limit                             // 2. Align nothing
{                                          {
    a:                          1,             a: 1,
    port:                       2,             port: 2,
    aVeryLongNameForThisOption: 3,             aVeryLongNameForThisOption: 3,
    host:                       4,             host: 4,
    b:                          5              b: 5
}                                          }

// 3. Start a new run                      // 4. Leave it out
{                                          {
    a:    1,                                   a:    1,
    port: 2,                                   port: 2,
    aVeryLongNameForThisOption: 3,             aVeryLongNameForThisOption: 3,
    host: 4,                                   host: 4,
    b:    5                                    b:    5
}                                          }
```

Options 3 and 4 look the same here. They differ when the rows on each side have different widths:

```js
// 3. Start a new run                      // 4. Leave it out
{                                          {
    a: 1,                                      a:       1,
    b: 2,                                      b:       2,
    aVeryLongNameForThisOption: 3,             aVeryLongNameForThisOption: 3,
    timeout: 4,                                timeout: 4,
    host:    5                                 host:    5
}                                          }
```

**Proposal: 4, with a limit of 16** on the padding of the narrowest row. The run stays one table.

I expected a limit to make diffs smaller too. It hardly does. I took runs of neighboring
rows from the JavaScript in `node_modules`, and counted how many *other* rows change their
padding when one row is added:

| | Runs | 95% of runs have widths within | 1: no limit | 2: nothing | 3: new run | 4: leave out |
|--|------|------|------|------|------|------|
| Values in objects | 3,421 | 16 | 0.62 | 0.57 | 0.65 | 0.61 |
| Assignments | 11,395 | 14 | 0.58 | 0.57 | 0.60 | 0.57 |
| Comments | 133 | 48 | 0.59 | 0.44 | 0.47 | 0.48 |

The last four columns are averages, at a limit of 16. At that limit, option 4 leaves out
1.8% of the rows of values, 1.3% of assignments and 14% of comments. So the limit is about looks, and
only leaving alignment off avoids the diffs.

The sample is library code, much of it probably formatted by tools that do not align: only 6
runs of values were lined up in the source. It says how wide names are. It does not
say how many people want this. The rows were found with regular expressions. The CSS there
has 59 runs, too few to use.

### When to add the padding

Padding takes width, so it can cause a wrap. A wrap can end a run, which changes the padding.

| Choice | Result |
|--------|--------|
| **After the wraps** | No circle: wraps never depend on padding. A row that would pass the width is left out. |
| While fitting | Wraps know about the padding, but each one can change the rows before it. The engine would have to go back and measure again. |

**Proposal: after.** clang-format does it in this order. The second choice wraps a value just to
keep a column, and nobody asked for that. At width 30:

```js
{
    id:      1,
    timeout: 2,
    name: 'a string of text'
}
```

### What to line up

| | Example | |
|--|---------|--|
| the value | `a:   1` | the usual form for `:` in JavaScript and CSS |
| the separator | `a   = 1` | the usual form for `=`; some want it for `:` |
| the comment | `a = 1;   // one` | after any other column |
| each item, as a table | `[1,  20]` over `[10, 2]` | arrays of arrays |

One rule covers the first three: pad a boundary up to a column. The value pads the boundary after the `:`, and
the separator the one before it. A table needs a column for each position, which is a step of its own.

### Keeping what is there

#396 could mean two things:

| | Meaning | |
|--|--------|--|
| **Keep the spaces** | print the source's spaces as they are | Fails once a name changes: the row is off, and stays off. |
| **`ifAligned`** | align a run only if the source did | Repairs a row that is off. Other code gets no padding. |

```js
// Source: `timeout` was just added        // ifAligned
{                                          {
    id:   1,                                   id:      1,
    name: 2,                                   name:    2,
    timeout: 3                                 timeout: 3
}                                          }

{                                          {
    a: 1,                                      a: 1,
    port: 2                                    port: 2
}                                          }
```

A run counts as aligned if two rows with different widths reach the same column in the source. Our own
output passes that test, so formatting again changes nothing.

**Proposal: `ifAligned`,** if we ever add this.

## In the settings

The object defines the column. The `:` of each property aligns what follows it:

```json
{
  "styles": {
    "object": {
      "columns": {
        "value": {
          "maxPadding": 16
        }
      }
    },
    "property": {
      "separators": {
        "colon": {
          "alignTo": {
            "after": "value"
          }
        }
      }
    }
  }
}
```

- `columns`: on a block. Its names are up to the language.
- `alignTo`: for a boundary, like `wrap` and `space`. It names a column of the nearest block
  around it that has one of that name. So an object inside an object has its own columns, and a
  boundary can be any depth inside a row.

`alignTo` with a name that no block defines does nothing.

Not planned (see [the plan](#plan)):

- `align` on a column: `always` or `ifAligned`.
- `trailingComments` on a block: the column for comments at the ends of its lines. A comment is
  not a boundary, so `alignTo` cannot name it.

For `=`, the block that holds the statements defines the column, and the `assign` separator
has `"alignTo": { "before": "assign" }`. In CSS, the rule defines it for its declarations.

## What changes where

**The engine:**

- A step between fitting and printing. For each block with columns, it finds the runs, works out the
  padding, and puts it in the boundaries. Columns go from left to right, so comments come last.
- A boundary that never wraps is not kept today: its space joins the text before it. One
  with `alignTo` has to be kept.
- Checks for the new settings.

**Tokenizers and parsers:** `ifAligned` would need the number of spaces before a token in the
source. Tokens only have newlines now. The JavaScript parser has to mark the `:` of a
property as a separator. `=` is one already.

**Tabs:** the padding is always spaces, also when the indent is tabs.

**Wide characters:** the engine counts the length of the text, so names in Chinese or with emoji
will not line up on screen. perltidy has an option for that. I would leave it out.

## Plan

1. **Values in JavaScript objects and CSS rules,** `always` only, with the limit and the width. Built.
   CSS is only in the trial, since js-beautify does not use the engine for CSS.

The rest is **not planned**. js-beautify has none of it today, and few people have asked. These
stay here as ideas:

- **`ifAligned`,** which needs the spaces from the source.
- **Comments at the ends of lines.**
- **`=` in assignments.** The groups are less clear: does `var a = 1` line up with `b.c = 2`?
- **Tables.**

In js-beautify, `align_columns: "values"` turns step 1 on. It is off by default.

Tests as for the earlier steps: random trees for lost text and for changes on a second
run, and the sample files with columns off, which must not change.

## Decisions

Step 1 follows the proposals below. The other proposals are not planned.

| Question | Proposal |
|----------|----------|
| What goes first? | Values in objects and CSS. `ifAligned` was next, now not planned. |
| A row far wider than the others? | Leave it out, and align the rest. |
| How far is too far? | 16 for values. To be tried on more code for comments. |
| Does a value of several lines line up with the rows before it? | No, it ends the run. |
| May padding cause a wrap? | No. |
| Does a comment line end a run? | Yes. clang-format has an option for it. |
| Keep the source's spaces, or align again if it was aligned? | Align again. |
| Default for js-beautify? | Off. |

## Sources

I read these as text and ran none of them. Where the table says "not checked", I did not look.

- [gofmt `nodes.go`](https://github.com/golang/go/blob/master/src/go/printer/nodes.go) and
  [`tabwriter`](https://github.com/golang/go/blob/master/src/text/tabwriter/tabwriter.go)
- [Terraform `format.go`](https://github.com/hashicorp/hcl/blob/main/hclwrite/format.go)
- [perltidy manual](https://github.com/perltidy/perltidy)
- [scalafmt configuration](https://scalameta.org/scalafmt/docs/configuration.html)
- [clang-format options](https://clang.llvm.org/docs/ClangFormatStyleOptions.html) and its
  `WhitespaceManager.cpp`
- [rustfmt configuration](https://github.com/rust-lang/rustfmt/blob/master/Configurations.md) and
  its `vertical.rs`
- [Uncrustify](https://github.com/uncrustify/uncrustify), its default configuration
- [PHP-CS-Fixer `binary_operator_spaces`](https://github.com/PHP-CS-Fixer/PHP-CS-Fixer/blob/master/doc/rules/operator/binary_operator_spaces.rst)
- [ESLint Stylistic `key-spacing`](https://eslint.style/rules/key-spacing)
- [Steering Zig Fmt](https://matklad.github.io/2026/05/08/steering-zig-fmt.html)
- [Prettier `rationale.md`](https://prettier.io/docs/rationale), [Black's style](https://black.readthedocs.io/en/stable/the_black_code_style/current_style.html) and part of dprint's source
