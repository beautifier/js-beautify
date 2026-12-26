# Width and wrap order

A line that is longer than `width` wraps, if it has a wrap point: a boundary where
a wrap is allowed. `wrapOrder` sets the order in which wrap points are used.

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
      "wrap": {
        "afterOpen": "ifTooLong",
        "afterSeparator": "ifTooLong",
        "beforeClose": "ifTooLong"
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
}
```

At 60 columns, everything fits.

```json settings
{
  "width": 60
}
```

```js output
total = add(one, multiply(two, three, four), five);
```

At 40, the outer call wraps. The inner one fits on a line, so it stays whole.

```json settings
{
  "width": 40
}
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
{
  "width": 20
}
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
      "wrap": {
        "afterSeparator": "ifTooLong"
      },
      "space": {
        "afterSeparator": "always"
      }
    }
  }
}
```

`outermost` wraps the outer call before the inner one, so `multiply(...)` stays in
one piece.

```json settings
{
  "wrapOrder": "outermost"
}
```

```js output
total = add(one,
    multiply(two, three, four),
    five);
```

`lastFit` wraps at the last boundary that fits on the line, whichever call it is in. It
fills lines better, and splits `multiply(...)`. js-beautify works this way.

```json settings
{
  "wrapOrder": "lastFit"
}
```

```js output
total = add(one, multiply(two,
    three, four), five);
```

## Wrapping after `=`

```js source
total = add(first, second, third, fourth);
```

The boundary after `=` is further out than those in the call.

```json base
{
  "width": 30,
  "styles": {
    "statement": {
      "wrap": {
        "afterSeparator": "ifTooLong"
      },
      "space": {
        "beforeSeparator": "always",
        "afterSeparator": "always"
      }
    },
    "call": {
      "wrap": {
        "afterOpen": "ifTooLong",
        "afterSeparator": "ifTooLong",
        "beforeClose": "ifTooLong"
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
}
```

The tree marks `=` as a separator, which gives it rules of its own.

```json tree
{
  "=": {
    "role": "separator"
  }
}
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

`onlyIfNextFits` skips a boundary if the code after it would not fit on a line of its
own. The call wraps, and the line after `=` stays.

```json settings
{
  "styles": {
    "statement": {
      "onlyIfNextFits": {
        "afterSeparator": true
      }
    }
  }
}
```

```js output
total = add(
    first,
    second,
    third,
    fourth
);
```

## Wrapping as a last resort

```js source
rows = [{ x: 1, y: 2 }, { x: 3, y: 4 }];
```

These objects stay on one line, unless something in them wraps.

```json base
{
  "width": 28,
  "styles": {
    "array": {
      "wrap": {
        "afterSeparator": "ifTooLong"
      },
      "space": {
        "afterSeparator": "always"
      }
    },
    "object": {
      "wrap": {
        "afterOpen": "ifNothingElse",
        "afterSeparator": "never",
        "beforeClose": "never"
      },
      "wrapFollows": {
        "afterOpen": "branch",
        "afterSeparator": "branch",
        "beforeClose": "branch"
      },
      "space": {
        "afterOpen": "always",
        "afterSeparator": "always",
        "beforeClose": "always"
      }
    }
  }
}
```

`ifNothingElse` wraps a boundary only if a line is too long and has nothing else to wrap.
Here the array can wrap, so the objects stay whole.

```json settings
{}
```

```js output
rows = [{ x: 1, y: 2 },
    { x: 3, y: 4 }];
```

At 16, wrapping the array is not enough.

```json settings
{
  "width": 16
}
```

```js output
rows = [{
        x: 1,
        y: 2
    },
    {
        x: 3,
        y: 4
    }];
```
