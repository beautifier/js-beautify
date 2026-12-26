# js-beautify options

With `layout_engine: true`, js-beautify turns its options into layout settings. The
option is experimental. These examples use the whole JavaScript formatter: its
tokenizer, its parser and this engine.
[layout_beautifier.js](../../../js/src/javascript/layout_beautifier.js) has the settings.

## Columns

```js source
server = {host: 'localhost', port: 8080, retries: 3};
```

`align_columns` is off by default. It does nothing without `layout_engine`.

```json options
{
  "layout_engine": true,
  "align_columns": "values"
}
```

```js output
server = {
    host:    'localhost',
    port:    8080,
    retries: 3
};
```

## Width and method chains

```js source
names = items.filter(isOpen).map(toName).join(separator);
```

`wrap_line_length` is the `width`. js-beautify uses `lastFit` and `ifTooLong`.

```json options
{
  "layout_engine": true,
  "wrap_line_length": 40
}
```

```js output
names = items.filter(isOpen).map(toName)
    .join(separator);
```

`break_chained_methods` starts a line at every dot after the first call.

```json options
{
  "layout_engine": true,
  "break_chained_methods": true
}
```

```js output
names = items.filter(isOpen)
    .map(toName)
    .join(separator);
```

## Braces

```js source
if (ready) { start(); } else { wait(); }
```

`brace_style` changes what goes at the boundaries before `{` and after `}`.

```json options
{
  "layout_engine": true,
  "brace_style": "collapse"
}
```

```js output
if (ready) {
    start();
} else {
    wait();
}
```

```json options
{
  "layout_engine": true,
  "brace_style": "end-expand"
}
```

```js output
if (ready) {
    start();
}
else {
    wait();
}
```

```json options
{
  "layout_engine": true,
  "brace_style": "expand"
}
```

```js output
if (ready)
{
    start();
}
else
{
    wait();
}
```

`preserve-inline` keeps a block on one line if the source had it on one.

```json options
{
  "layout_engine": true,
  "brace_style": "collapse,preserve-inline"
}
```

```js output
if (ready) { start(); } else { wait(); }
```

## Commas

```js source
var one = 1, two = 2;
```

```json options
{
  "layout_engine": true,
  "comma_first": false
}
```

```js output
var one = 1,
    two = 2;
```

```json options
{
  "layout_engine": true,
  "comma_first": true
}
```

```js output
var one = 1
    , two = 2;
```

## Operators

```js source
price = amount * rate +
    shipping;
```

`operator_position` moves the source's newline to the side of the operator that may
wrap.

```json options
{
  "layout_engine": true,
  "operator_position": "before-newline"
}
```

```js output
price = amount * rate +
    shipping;
```

```json options
{
  "layout_engine": true,
  "operator_position": "after-newline"
}
```

```js output
price = amount * rate
    + shipping;
```

`preserve_newlines: false` drops it.

```json options
{
  "layout_engine": true,
  "preserve_newlines": false
}
```

```js output
price = amount * rate + shipping;
```

## Compared with the current engine

```js source
switch (a) {
case 1:
    b();
    break;
// two
case 2:
    c();
}
```

The current engine indents a comment before `case` with the code above it.

```json options
{
  "layout_engine": false
}
```

```js output
switch (a) {
    case 1:
        b();
        break;
        // two
    case 2:
        c();
}
```

The layout engine lines it up with the `case` it describes, if the code above cannot
run on into that `case`.

```json options
{
  "layout_engine": true
}
```

```js output
switch (a) {
    case 1:
        b();
        break;
    // two
    case 2:
        c();
}
```
