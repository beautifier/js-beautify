# Layout examples

Each page formats the same source with different settings. The engine writes every
output, and a test checks them.

| Page | Compares |
|------|----------|
| [Width and wrap order](width-and-wrap-order.md) | line widths, `outermost` and `lastFit`, wrapping after `=` |
| [Boundary rules](boundary-rules.md) | `wrap`, `wrapFollows` and `space` |
| [Separators and closers](separators-and-closers.md) | comma last and first, operators, method chains, where `)` goes |
| [Indents](indents.md) | `nested`, `shared`, `merged`, `alwaysIndent`, `indentWrapped` |
| [Columns](columns.md) | `columns`, `alignTo` and `maxPadding` |
| [Newlines from the source](newlines.md) | `preserveNewlines`, `maxBlankLines`, `blankLines` |
| [Comments](comments.md) | what settings do, and do not do, to comments |
| [Rules in the tree](tree-rules.md) | `forbid` and `require`, which beat settings, and `avoid` and `prefer`, which do not |
| [js-beautify options](js-beautify-options.md) | the same ideas through js-beautify's own options |

[The design notes](../../../js/src/layout/README.md) explain the terms. [index.ts](../../../js/src/layout/index.ts) lists every setting.

## Settings for boundaries

- A **boundary** is the place between two tokens.
- A **wrap point** is a boundary where a wrap is allowed. A wrap can occur nowhere else.
- A boundary that does not wrap has a space or nothing.
- A block **owns** the boundaries between its children, not those before and after it.

Five properties decide what goes at a boundary:

| Property | Values | Default | Compared in |
|----------|--------|---------|-------------|
| `wrap` | `never`, `ifTooLong`, `ifNothingElse`, `always` | `never` | [Boundary rules](boundary-rules.md) |
| `wrapFollows` | `nothing`, `group`, `block`, `branch` | `nothing` | [Boundary rules](boundary-rules.md) |
| `space` | `never`, `always`, `fromToken` | `fromToken` | [Boundary rules](boundary-rules.md) |
| `preserveNewlines` | `never`, `always`, `ifWrapped` | `never` | [Newlines from the source](newlines.md) |
| `indentWrapped` | `always`, `never`, `ifIndented` | `always` | [Indents](indents.md) |

Each property names the boundaries it applies to:

```json
{
  "call": {
    "wrap": {
      "afterOpen": "ifTooLong",
      "afterSeparator": "ifTooLong"
    },
    "wrapFollows": {
      "afterOpen": "group",
      "afterSeparator": "group",
      "beforeClose": "group"
    },
    "space": {
      "afterSeparator": "always"
    }
  }
}
```

## How to read an example

- **Source** comes once, followed by the settings that all its variants share.
- **Each variant** shows only the settings it changes. They merge into the shared ones.
- **Settings left out** are `width` 80, `indent` 4, `maxBlankLines` 1 and
  `wrapOrder` `outermost`. A boundary that a style does not name
  never wraps, and has a space only if the token after it asks for one.

The sources are JavaScript-like. A small test parser turns them into these blocks:
`call`, `object`, `array`, `binary` (operators), `chain` (dots), `statement` and
`root`.

## How to change an example

1. Edit the page. Leave the output as it is, or empty. The update formats the settings.
2. Run `make js`, so that the engine and js-beautify are built.
3. Run `UPDATE_EXAMPLES=1 node --test js/test/layout/examples.test.ts`.
4. Read the changes before you commit them.

`make js` fails if an output does not match its settings, or if settings are not
formatted with one property on a line.

The second word after the backticks says what a block is:

| Word | Block |
|------|-------|
| `source` | the code to format; starts a new example |
| `base` | settings that all variants share |
| `settings` | what this variant changes |
| `tree` | properties to set in the tree, by kind of block or text of token |
| `options` | js-beautify options, used in place of layout settings |
| `output` | the result, which the update writes |
