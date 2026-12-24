# Indents

Blocks add indents, lines do not. A block adds its indent if one of its own gaps
broke.

## Blocks that open on the same line

```js source
setup({name: first}, callback);
```

Both the call and the object break.

```json base
{
  "styles": {
    "call": {
      "afterOpen": { "break": "never", "flat": "" },
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "always" },
      "beforeClose": { "break": "never", "flat": "" }
    },
    "object": {
      "afterOpen": { "break": "always" },
      "beforeClose": { "break": "always" }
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

`callback` is indented in both. It belongs to the call, which broke.

## A block that does not break

```js source
check({name: first});
```

The call has no broken gap here, so it adds no indent.

```json base
{
  "styles": {
    "call": {
      "afterOpen": { "break": "never", "flat": "" },
      "beforeClose": { "break": "never", "flat": "" }
    },
    "object": {
      "afterOpen": { "break": "always" },
      "beforeClose": { "break": "always" }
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
      "afterOpen": { "break": "always" },
      "beforeClose": { "break": "always" }
    },
    "binary": {
      "beforeSeparator": { "break": "never" },
      "afterSeparator": { "break": "always" }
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

`merged` adds an indent only if the block around it has not broken. The call has, so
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

## A break without an indent

```js source
list = {a: 1};
```

`before` is the gap in front of the object.

```json base
{
  "styles": {
    "object": {
      "before": { "break": "always" },
      "afterOpen": { "break": "always" },
      "beforeClose": { "break": "always" }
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
