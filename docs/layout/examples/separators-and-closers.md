# Separators and closers

A separator has a boundary on each side. The side that wraps decides whether it ends a
line or starts one. Commas, operators and dots all work the same way.

## Commas

```js source
point = {x: 1, y: 2};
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
    }
  }
}
```

Comma last:

```json settings
{}
```

```js output
point = {
    x: 1,
    y: 2
};
```

Comma first:

```json settings
{
  "styles": {
    "object": {
      "wrap": {
        "beforeSeparator": "always",
        "afterSeparator": "never"
      },
      "space": {
        "afterSeparator": "always"
      }
    }
  }
}
```

```js output
point = {
    x: 1
    , y: 2
};
```

## Closers

The same source, with the comma last and `}` at the end of the last line:

```json settings
{
  "styles": {
    "object": {
      "wrap": {
        "beforeClose": "never"
      },
      "space": {
        "beforeClose": "always"
      }
    }
  }
}
```

```js output
point = {
    x: 1,
    y: 2 };
```

## Operators

```js source
price = amount * rate + shipping * weight;
```

```json base
{
  "width": 30,
  "styles": {
    "binary": {
      "space": {
        "beforeSeparator": "always",
        "afterSeparator": "always"
      }
    }
  }
}
```

`+` is further out in the tree than `*`, so the line breaks there. After the operator:

```json settings
{
  "styles": {
    "binary": {
      "wrap": {
        "afterSeparator": "ifTooLong"
      }
    }
  }
}
```

```js output
price = amount * rate +
    shipping * weight;
```

Before the operator:

```json settings
{
  "styles": {
    "binary": {
      "wrap": {
        "beforeSeparator": "ifTooLong"
      }
    }
  }
}
```

```js output
price = amount * rate
    + shipping * weight;
```

## Method chains

```js source
console.log(message); names = items.filter(a).map(b).join(c);
```

```json base
{
  "width": 25,
  "styles": {
    "root": {
      "wrap": {
        "between": "always"
      }
    },
    "chain": {
      "wrap": {
        "beforeSeparator": "always"
      }
    },
    "call": {}
  }
}
```

Every dot starts a line, even in a chain of one:

```json settings
{}
```

```js output
console
    .log(message);
names = items
    .filter(a)
    .map(b)
    .join(c);
```

`minItems` only wraps chains with fewer items if they are too long:

```json settings
{
  "styles": {
    "chain": {
      "minItems": 3
    }
  }
}
```

```js output
console.log(message);
names = items
    .filter(a)
    .map(b)
    .join(c);
```

`ifTooLong` wraps a chain only where the line is too long:

```json settings
{
  "styles": {
    "chain": {
      "wrap": {
        "beforeSeparator": "ifTooLong"
      }
    }
  }
}
```

```js output
console.log(message);
names = items.filter(a)
    .map(b).join(c);
```
