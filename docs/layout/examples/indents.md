# Indents

Blocks add indents, lines do not. A block adds its indent if a boundary
that it owns wrapped.

## Blocks that open on the same line

```js source
setup({name: first}, callback);
```

Both the call and the object wrap.

```json base
{
  "styles": {
    "call": {
      "wrap": {
        "afterSeparator": "always"
      }
    },
    "object": {
      "wrap": {
        "afterOpen": "always",
        "beforeClose": "always"
      }
    }
  }
}
```

`nested`, the default, adds one indent for each block.

```json settings
{
  "styles": {
    "object": {
      "indentMode": "nested"
    }
  }
}
```

```js output
setup({
        name: first
    },
    callback);
```

`shared` gives blocks that open on the same line one indent between them.

```json settings
{
  "styles": {
    "object": {
      "indentMode": "shared"
    }
  }
}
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

The call has no wrapped boundary here, so it adds no indent.

```json base
{
  "styles": {
    "call": {},
    "object": {
      "wrap": {
        "afterOpen": "always",
        "beforeClose": "always"
      }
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
{
  "styles": {
    "call": {
      "alwaysIndent": true
    }
  }
}
```

```js output
check({
        name: first
    });
```

## Lines below the first item

```js source
total = add(first, second, {name: third});
```

With `aligned`, lines start below what follows the opening token, wherever that is.
Blocks inside add their own indent to that.

```json settings
{
  "styles": {
    "call": {
      "indentMode": "aligned",
      "wrap": {
        "afterSeparator": "always"
      }
    },
    "object": {
      "wrap": {
        "afterOpen": "always",
        "beforeClose": "always"
      }
    }
  }
}
```

```js output
total = add(first,
            second,
            {
                name: third
            });
```

A closing token lines up with the start of the line that the block opens on, as in the
other modes. For HTML, `wrap_attributes: force-aligned` lines up the attributes of a tag like
this.

## Operators inside brackets

```js source
check(first && second);
```

```json base
{
  "styles": {
    "call": {
      "wrap": {
        "afterOpen": "always",
        "beforeClose": "always"
      }
    },
    "binary": {
      "wrap": {
        "afterSeparator": "always"
      },
      "space": {
        "beforeSeparator": "always"
      }
    }
  }
}
```

`nested` indents `second` below `first`.

```json settings
{
  "styles": {
    "binary": {
      "indentMode": "nested"
    }
  }
}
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
{
  "styles": {
    "binary": {
      "indentMode": "merged"
    }
  }
}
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

`before` is the boundary in front of the object.

```json base
{
  "styles": {
    "object": {
      "wrap": {
        "before": "always",
        "afterOpen": "always",
        "beforeClose": "always"
      }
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

With `indentWrapped` `never`, the line starts where the statement does. This is js-beautify's
`expand` brace style.

```json settings
{
  "styles": {
    "object": {
      "indentWrapped": {
        "before": "never"
      }
    }
  }
}
```

```js output
list =
{
    a: 1
};
```
