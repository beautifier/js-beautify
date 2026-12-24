# Rules in the tree

The parser can mark a block or token with what its language allows. These marks beat
every setting. Each `tree` block below shows what the parser would set.

## Forbid a break

```js source
return add(one, two);
```

This style puts each call and each argument on a line of its own.

```json base
{
  "styles": {
    "statement": { "between": { "break": "always" } },
    "call": {
      "afterOpen": { "break": "always", "flat": "" },
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "always", "flat": " " },
      "beforeClose": { "break": "always", "flat": "" }
    }
  }
}
```

With nothing marked, the style breaks after `return`. JavaScript would end the
statement there. It also breaks before `;`.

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

`breakAfter` and `breakBefore` keep those two gaps closed.

```json tree
{ "return": { "breakAfter": "forbid" }, ";": { "breakBefore": "forbid" } }
```

```js output
return add(
    one,
    two
);
```

`breakInside` keeps a whole block on one line, with every block inside it.

```json tree
{ "return": { "breakAfter": "forbid" }, ";": { "breakBefore": "forbid" }, "call": { "breakInside": "forbid" } }
```

```js output
return add(one, two);
```

## Require a break

```js source
start(); stop();
```

No style asks for a break here.

```json base
{ "styles": {} }
```

```json tree
{}
```

```js output
start(); stop();
```

`require` breaks the line without one.

```json tree
{ "stop": { "breakBefore": "require" } }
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
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "never", "flat": "" }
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
