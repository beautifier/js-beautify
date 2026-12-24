# Rules in the tree

The parser can mark a block or token with what its language allows. These marks beat
every setting, except `avoid` and `prefer`, which a setting can override. Each `tree`
block below shows what the parser would set.

## Forbid a wrap

```js source
return add(one, two);
```

This style puts each call and each argument on a line of its own.

```json base
{
  "styles": {
    "statement": {
      "wrap": {
        "between": "always"
      },
      "space": {
        "between": "fromToken"
      }
    },
    "call": {
      "wrap": {
        "afterOpen": "always",
        "afterSeparator": "always",
        "beforeClose": "always"
      },
      "space": {
        "afterSeparator": "always"
      }
    }
  }
}
```

With nothing marked, the style wraps after `return`. JavaScript would end the
statement there. It also wraps before `;`.

```json tree
{}
```

```js output
return
    add(
        one,
        two
    )
    ;
```

`wrapAfter` and `wrapBefore` forbid a wrap at those two boundaries.

```json tree
{
  "return": {
    "wrapAfter": "forbid"
  },
  ";": {
    "wrapBefore": "forbid"
  }
}
```

```js output
return add(
    one,
    two
);
```

`wrapInside` keeps a whole block on one line, with every block inside it.

```json tree
{
  "return": {
    "wrapAfter": "forbid"
  },
  ";": {
    "wrapBefore": "forbid"
  },
  "call": {
    "wrapInside": "forbid"
  }
}
```

```js output
return add(one, two);
```

## Require a wrap

```js source
start(); stop();
```

No style asks for a wrap here.

```json base
{
  "styles": {}
}
```

```json tree
{}
```

```js output
start(); stop();
```

`require` wraps the line without one.

```json tree
{
  "stop": {
    "wrapBefore": "require"
  }
}
```

```js output
start();
stop();
```

## Require a space

```js source
text = 1.toFixed();
```

```json base
{
  "styles": {
    "chain": {
      "space": {
        "beforeSeparator": "never",
        "afterSeparator": "never"
      }
    }
  }
}
```

The style removes the space before a dot. In JavaScript, `1.` would then read as a
number.

```json tree
{}
```

```js output
text = 1.toFixed();
```

```json tree
{
  ".": {
    "spaceBefore": "require"
  }
}
```

```js output
text = 1 .toFixed();
```

## Prefer or avoid a space

```js source
return add(one);
```

`fromToken` leaves the spacing to the parser. A `statement` uses it here, and a `call`
does not.

```json base
{
  "styles": {
    "statement": {
      "space": {
        "between": "fromToken"
      }
    },
    "call": {
      "space": {
        "afterOpen": "never"
      }
    }
  }
}
```

The test parser marks `add` and `one` with `prefer`, and `;` with `avoid`. The style of
the call overrides the mark on `one`.

```json tree
{}
```

```js output
return add(one);
```

With the marks of the statement swapped, its spaces move.

```json tree
{
  "add": {
    "spaceBefore": "avoid"
  },
  ";": {
    "spaceBefore": "prefer"
  }
}
```

```js output
returnadd(one) ;
```
