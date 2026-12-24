# Indents

Blocks add indents, lines do not. A block adds its indent if one of its own gaps
wrapped.

## Blocks that open on the same line

```js source
setup({name: first}, callback);
```

Both the call and the object wrap.

```json base
{
  "styles": {
    "call": {
      "afterOpen": { "wrap": "never", "flat": "" },
      "beforeSeparator": { "wrap": "never", "flat": "" },
      "afterSeparator": { "wrap": "always" },
      "beforeClose": { "wrap": "never", "flat": "" }
    },
    "object": {
      "afterOpen": { "wrap": "always" },
      "beforeClose": { "wrap": "always" }
    }
  }
}
```

`nested`, the default, adds one indent for each block.

```json settings
{ "styles": { "object": { "indentMode": "nested" } } }
```

```js output
setup({
        name: first
    },
    callback);
```

`shared` gives blocks that open on the same line one indent between them.

```json settings
{ "styles": { "object": { "indentMode": "shared" } } }
```

```js output
setup({
    name: first
},
    callback);
```

`callback` is indented in both. It belongs to the call, which wrapped.

## A block that does not wrap

```js source
check({name: first});
```

The call has no wrapped gap here, so it adds no indent.

```json base
{
  "styles": {
    "call": {
      "afterOpen": { "wrap": "never", "flat": "" },
      "beforeClose": { "wrap": "never", "flat": "" }
    },
    "object": {
      "afterOpen": { "wrap": "always" },
      "beforeClose": { "wrap": "always" }
    }
  }
}
```

```json settings
{}
```

```js output
check({
    name: first
});
```

`alwaysIndent` makes the call add its indent all the same. js-beautify does this in
`if (...)`, to set the condition apart from the body.

```json settings
{ "styles": { "call": { "alwaysIndent": true } } }
```

```js output
check({
        name: first
    });
```

## Operators inside brackets

```js source
check(first && second);
```

```json base
{
  "styles": {
    "call": {
      "afterOpen": { "wrap": "always" },
      "beforeClose": { "wrap": "always" }
    },
    "binary": {
      "beforeSeparator": { "wrap": "never" },
      "afterSeparator": { "wrap": "always" }
    }
  }
}
```

`nested` indents `second` below `first`.

```json settings
{ "styles": { "binary": { "indentMode": "nested" } } }
```

```js output
check(
    first &&
        second
);
```

`merged` adds an indent only if the block around it has not wrapped. The call has, so
the operands line up.

```json settings
{ "styles": { "binary": { "indentMode": "merged" } } }
```

```js output
check(
    first &&
    second
);
```

## A wrap without an indent

```js source
list = {a: 1};
```

`before` is the gap in front of the object.

```json base
{
  "styles": {
    "object": {
      "before": { "wrap": "always" },
      "afterOpen": { "wrap": "always" },
      "beforeClose": { "wrap": "always" }
    }
  }
}
```

```json settings
{}
```

```js output
list =
    {
        a: 1
    };
```

With `indent: false`, the line starts where the statement does. This is js-beautify's
`expand` brace style.

```json settings
{ "styles": { "object": { "before": { "indent": false } } } }
```

```js output
list =
{
    a: 1
};
```
