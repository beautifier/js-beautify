# Columns

A block defines a column, and boundaries inside it align to it. Rows get spaces to match
the widest one.

## Values in an object

```js source
{a: 1, port: 2, retries: 3, nested: {x: 4, yz: 5}, b: 6, cde: 7};
```

```json base
{
  "styles": {
    "object": {
      "wrap": {
        "afterOpen": "always",
        "afterSeparator": "always",
        "beforeClose": "always"
      },
      "columns": {
        "value": {}
      }
    }
  }
}
```

In this parser, a name and its value are an `item`, with `:` as a separator. `after` lines
up the values. `nested` takes several lines, so it gets no padding, and a new column starts
below it.

```json settings
{
  "styles": {
    "item": {
      "separators": {
        "colon": {
          "alignTo": {
            "after": "value"
          }
        }
      }
    }
  }
}
```

```js output
{
    a:       1,
    port:    2,
    retries: 3,
    nested: {
        x:  4,
        yz: 5
    },
    b:   6,
    cde: 7
};
```

`before` lines up the separators.

```json settings
{
  "styles": {
    "item": {
      "separators": {
        "colon": {
          "alignTo": {
            "before": "value"
          }
        }
      }
    }
  }
}
```

```js output
{
    a      : 1,
    port   : 2,
    retries: 3,
    nested: {
        x : 4,
        yz: 5
    },
    b  : 6,
    cde: 7
};
```

## A row that is far wider

```js source
{a: 1, port: 2, aVeryLongNameForThisOption: 3, retries: 4};
```

```json base
{
  "styles": {
    "object": {
      "wrap": {
        "afterOpen": "always",
        "afterSeparator": "always",
        "beforeClose": "always"
      }
    },
    "item": {
      "separators": {
        "colon": {
          "alignTo": {
            "after": "value"
          }
        }
      }
    }
  }
}
```

Without `maxPadding`, there is no limit.

```json settings
{
  "styles": {
    "object": {
      "columns": {
        "value": {}
      }
    }
  }
}
```

```js output
{
    a:                          1,
    port:                       2,
    aVeryLongNameForThisOption: 3,
    retries:                    4
};
```

With it, the long row is left out, and the others still line up.

```json settings
{
  "styles": {
    "object": {
      "columns": {
        "value": {
          "maxPadding": 16
        }
      }
    }
  }
}
```

```js output
{
    a:       1,
    port:    2,
    aVeryLongNameForThisOption: 3,
    retries: 4
};
```
