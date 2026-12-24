# Width and break order

A line that is longer than `width` has to break. `breakOrder` picks the gap.

## Width

```js source
total = add(one, multiply(two, three, four), five);
```

Every comma may break, and so may the inside of each bracket. If one breaks in a
call, they all do.

```json base
{
  "styles": {
    "call": {
      "afterOpen": { "break": "group", "flat": "" },
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "group", "flat": " " },
      "beforeClose": { "break": "group", "flat": "" }
    }
  }
}
```

At 60 columns, everything fits.

```json settings
{ "width": 60 }
```

```js output
total = add(one, multiply(two, three, four), five);
```

At 40, the outer call breaks. The inner one fits on a line, so it stays whole.

```json settings
{ "width": 40 }
```

```js output
total = add(
    one,
    multiply(two, three, four),
    five
);
```

At 20, the inner call breaks too.

```json settings
{ "width": 20 }
```

```js output
total = add(
    one,
    multiply(
        two,
        three,
        four
    ),
    five
);
```

## Outermost or last fit

```js source
total = add(one, multiply(two, three, four), five);
```

Here only the commas may break, one at a time.

```json base
{
  "width": 35,
  "styles": {
    "call": {
      "afterOpen": { "break": "never", "flat": "" },
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "fill", "flat": " " },
      "beforeClose": { "break": "never", "flat": "" }
    }
  }
}
```

`outermost` breaks the outer call before the inner one, so `multiply(...)` stays in
one piece.

```json settings
{ "breakOrder": "outermost" }
```

```js output
total = add(one,
    multiply(two, three, four),
    five);
```

`lastFit` breaks at the last gap that fits on the line, whichever call it is in. It
fills lines better, and splits `multiply(...)`. js-beautify works this way.

```json settings
{ "breakOrder": "lastFit" }
```

```js output
total = add(one, multiply(two,
    three, four), five);
```

## Breaking after `=`

```js source
total = add(first, second, third, fourth);
```

The gap after `=` is further out than those in the call.

```json base
{
  "width": 30,
  "styles": {
    "statement": {
      "beforeSeparator": { "break": "never" },
      "afterSeparator": { "break": "fill" }
    },
    "call": {
      "afterOpen": { "break": "group", "flat": "" },
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "group", "flat": " " },
      "beforeClose": { "break": "group", "flat": "" }
    }
  }
}
```

The tree marks `=` as a separator, which gives it rules of its own.

```json tree
{ "=": { "role": "separator" } }
```

`outermost` breaks after `=` first. The call is still too long, so it breaks as well.

```json settings
{}
```

```js output
total =
    add(
        first,
        second,
        third,
        fourth
    );
```

`onlyIfNextFits` skips a gap if the code after it would not fit on a line of its
own. The call breaks, and the line after `=` stays.

```json settings
{ "styles": { "statement": { "afterSeparator": { "onlyIfNextFits": true } } } }
```

```js output
total = add(
    first,
    second,
    third,
    fourth
);
```
