# Rules in the tree

The parser can mark a block or token with what its language allows. These marks beat
every setting. Each `tree` block below shows what the parser would set.

## Forbid a wrap

```js source
return add(one, two);
```

This style puts each call and each argument on a line of its own.

```json base
{
  "styles": {
    "statement": { "between": { "wrap": "always" } },
    "call": {
      "afterOpen": { "wrap": "always", "flat": "" },
      "beforeSeparator": { "wrap": "never", "flat": "" },
      "afterSeparator": { "wrap": "always", "flat": " " },
      "beforeClose": { "wrap": "always", "flat": "" }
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

`wrapAfter` and `wrapBefore` keep those two gaps closed.

```json tree
{ "return": { "wrapAfter": "forbid" }, ";": { "wrapBefore": "forbid" } }
```

```js output
return add(
    one,
    two
);
```

`wrapInside` keeps a whole block on one line, with every block inside it.

```json tree
{ "return": { "wrapAfter": "forbid" }, ";": { "wrapBefore": "forbid" }, "call": { "wrapInside": "forbid" } }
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
{ "styles": {} }
```

```json tree
{}
```

```js output
start(); stop();
```

`require` wraps the line without one.

```json tree
{ "stop": { "wrapBefore": "require" } }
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
      "beforeSeparator": { "wrap": "never", "flat": "" },
      "afterSeparator": { "wrap": "never", "flat": "" }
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
{ ".": { "spaceBefore": "require" } }
```

```js output
text = 1 .toFixed();
```
