# Newlines from the source

By default the engine ignores the source's newlines. A gap with `preserve` breaks
where the source did.

## Newlines between items

```js source
colors = [red, green,
blue];
```

```json base
{
  "styles": {
    "array": {
      "afterOpen": { "break": "group", "flat": "" },
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "fill", "flat": " " },
      "beforeClose": { "break": "group", "flat": "" }
    }
  }
}
```

Without `preserve`, the array fits on one line, so it goes there.

```json settings
{}
```

```js output
colors = [red, green, blue];
```

With it, the newline before `blue` stays.

```json settings
{ "styles": { "array": { "afterSeparator": { "preserve": true } } } }
```

```js output
colors = [red, green,
    blue];
```

If the commas use `group`, one newline in the source breaks every gap in the group.
An array is then on one line only if the source had it on one.

```json settings
{ "styles": { "array": { "afterSeparator": { "break": "group", "preserve": true } } } }
```

```js output
colors = [
    red,
    green,
    blue
];
```

## A closer on its own line

```js source
add(one
);
add(first, second, third, fourth
);
```

```json base
{
  "width": 25,
  "styles": {
    "root": { "between": { "break": "always" } },
    "call": {
      "afterOpen": { "break": "never", "flat": "" },
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "fill", "flat": " " },
      "beforeClose": { "break": "never", "flat": "" }
    }
  }
}
```

`preserve: true` keeps both newlines before `)`.

```json settings
{ "styles": { "call": { "beforeClose": { "preserve": true } } } }
```

```js output
add(one
);
add(first, second, third,
    fourth
);
```

`preserve: "ifBroken"` keeps one only if the call breaks somewhere else too.

```json settings
{ "styles": { "call": { "beforeClose": { "preserve": "ifBroken" } } } }
```

```js output
add(one);
add(first, second, third,
    fourth
);
```

## Blank lines between statements

```js source
first();



second();
third();
```

```json base
{
  "styles": {
    "root": { "between": { "break": "always", "preserve": true } }
  }
}
```

`maxBlankLines` limits how many blank lines `preserve` keeps in a row.

```json settings
{ "maxBlankLines": 2 }
```

```js output
first();


second();
third();
```

```json settings
{ "maxBlankLines": 0 }
```

```js output
first();
second();
third();
```

## Blank lines that the source does not have

```css source
a{color:red}b{color:blue}
```

This example uses the CSS trial's parser. It makes a `rule` for each rule, with a
`block` inside.

```json base
{
  "styles": {
    "rule": { "after": { "break": "always" } },
    "block": {
      "before": { "break": "never", "flat": " " },
      "afterOpen": { "break": "always" },
      "beforeClose": { "break": "always" }
    },
    "declaration": {
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "never", "flat": " " }
    }
  }
}
```

```json settings
{}
```

```css output
a {
    color: red
}
b {
    color: blue
}
```

`blankLines` is the least number of blank lines at a gap that breaks.

```json settings
{ "styles": { "rule": { "after": { "blankLines": 1 } } } }
```

```css output
a {
    color: red
}

b {
    color: blue
}
```
