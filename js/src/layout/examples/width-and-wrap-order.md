# Width and wrap order

A line that is longer than `width` wraps, if it has a wrap point: a gap that may wrap.
`wrapOrder` sets the order in which wrap points are used.

## Width

```js source
total = add(one, multiply(two, three, four), five);
```

Every comma may wrap, and so may the inside of each bracket. If one wraps in a
call, they all do.

```json base
{
  "styles": {
    "call": {
      "afterOpen": { "wrap": "group", "flat": "" },
      "beforeSeparator": { "wrap": "never", "flat": "" },
      "afterSeparator": { "wrap": "group", "flat": " " },
      "beforeClose": { "wrap": "group", "flat": "" }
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

At 40, the outer call wraps. The inner one fits on a line, so it stays whole.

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

At 20, the inner call wraps too.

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

Here only the commas may wrap, one at a time.

```json base
{
  "width": 35,
  "styles": {
    "call": {
      "afterOpen": { "wrap": "never", "flat": "" },
      "beforeSeparator": { "wrap": "never", "flat": "" },
      "afterSeparator": { "wrap": "fill", "flat": " " },
      "beforeClose": { "wrap": "never", "flat": "" }
    }
  }
}
```

`outermost` wraps the outer call before the inner one, so `multiply(...)` stays in
one piece.

```json settings
{ "wrapOrder": "outermost" }
```

```js output
total = add(one,
    multiply(two, three, four),
    five);
```

`lastFit` wraps at the last gap that fits on the line, whichever call it is in. It
fills lines better, and splits `multiply(...)`. js-beautify works this way.

```json settings
{ "wrapOrder": "lastFit" }
```

```js output
total = add(one, multiply(two,
    three, four), five);
```

## Wrapping after `=`

```js source
total = add(first, second, third, fourth);
```

The gap after `=` is further out than those in the call.

```json base
{
  "width": 30,
  "styles": {
    "statement": {
      "beforeSeparator": { "wrap": "never" },
      "afterSeparator": { "wrap": "fill" }
    },
    "call": {
      "afterOpen": { "wrap": "group", "flat": "" },
      "beforeSeparator": { "wrap": "never", "flat": "" },
      "afterSeparator": { "wrap": "group", "flat": " " },
      "beforeClose": { "wrap": "group", "flat": "" }
    }
  }
}
```

The tree marks `=` as a separator, which gives it rules of its own.

```json tree
{ "=": { "role": "separator" } }
```

`outermost` wraps after `=` first. The call is still too long, so it wraps as well.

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
own. The call wraps, and the line after `=` stays.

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
