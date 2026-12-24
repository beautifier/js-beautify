# Boundary rules

`wrap` says when a newline is printed at a boundary. `space` says whether a space is printed
at that boundary when it is not wrapped.

## Rules for the boundary after a comma

```js source
total = add(first, second, third, fourth);
```

```json base
{
  "width": 30,
  "styles": {
    "call": {
      "space": {
        "afterSeparator": "always"
      }
    }
  }
}
```

`never` keeps the line whole, although it is too long.

```json settings
{
  "styles": {
    "call": {
      "wrap": {
        "afterSeparator": "never"
      }
    }
  }
}
```

```js output
total = add(first, second, third, fourth);
```

`fill` wraps one boundary at a time, and only where a line is too long.

```json settings
{
  "styles": {
    "call": {
      "wrap": {
        "afterSeparator": "fill"
      }
    }
  }
}
```

```js output
total = add(first, second,
    third, fourth);
```

`group` wraps all of a block's `group` boundaries, or none of them.

```json settings
{
  "styles": {
    "call": {
      "wrap": {
        "afterSeparator": "group"
      }
    }
  }
}
```

```js output
total = add(first,
    second,
    third,
    fourth);
```

With room for the whole line, `group` wraps none of them.

```json settings
{
  "width": 80,
  "styles": {
    "call": {
      "wrap": {
        "afterSeparator": "group"
      }
    }
  }
}
```

```js output
total = add(first, second, third, fourth);
```

`always` wraps even with that room.

```json settings
{
  "width": 80,
  "styles": {
    "call": {
      "wrap": {
        "afterSeparator": "always"
      }
    }
  }
}
```

```js output
total = add(first,
    second,
    third,
    fourth);
```

## `ifWrapped`: follow the other boundaries

```js source
add(one, two); add(first, second, third, fourth);
```

The commas use `fill`. The rule under test is the one before `)`.

```json base
{
  "width": 30,
  "styles": {
    "root": {
      "wrap": {
        "between": "always"
      }
    },
    "call": {
      "wrap": {
        "afterSeparator": "fill"
      },
      "space": {
        "afterSeparator": "always"
      }
    }
  }
}
```

```json settings
{
  "styles": {
    "call": {
      "wrap": {
        "beforeClose": "never"
      }
    }
  }
}
```

```js output
add(one, two);
add(first, second, third,
    fourth);
```

With `ifWrapped`, `)` gets its own line only in the call that wrapped.

```json settings
{
  "styles": {
    "call": {
      "wrap": {
        "beforeClose": "ifWrapped"
      }
    }
  }
}
```

```js output
add(one, two);
add(first, second, third,
    fourth
);
```

`alsoIfWrapped` adds the same condition to another rule. Once one comma wraps,
all of them do.

```json settings
{
  "styles": {
    "call": {
      "wrap": {
        "beforeClose": "never"
      },
      "alsoIfWrapped": {
        "afterSeparator": true
      }
    }
  }
}
```

```js output
add(one, two);
add(first,
    second,
    third,
    fourth);
```

## `ifMultiline`: follow wraps further inside

```js source
x = {sum: add(first, second, third)};
```

The call has to wrap. The rules under test are those next to the braces.

```json base
{
  "width": 30,
  "styles": {
    "object": {},
    "call": {
      "wrap": {
        "afterSeparator": "fill"
      },
      "space": {
        "afterSeparator": "always"
      }
    }
  }
}
```

`ifWrapped` looks only at the boundaries that the object owns. None of them wrapped.

```json settings
{
  "styles": {
    "object": {
      "wrap": {
        "afterOpen": "ifWrapped",
        "beforeClose": "ifWrapped"
      }
    }
  }
}
```

```js output
x = {sum: add(first, second,
    third)};
```

`ifMultiline` counts the wrap in the call too.

```json settings
{
  "styles": {
    "object": {
      "wrap": {
        "afterOpen": "ifMultiline",
        "beforeClose": "ifMultiline"
      }
    }
  }
}
```

```js output
x = {
    sum: add(first, second,
        third)
};
```

## `space`: the boundary when it does not wrap

```js source
return add(one, two);
```

```json base
{
  "styles": {}
}
```

A kind of block with no style prints with the spacing that the parser gave its tokens.
This parser asks for a space before almost everything.

```json settings
{}
```

```js output
return add( one , two );
```

A style has no space where it does not ask for one.

```json settings
{
  "styles": {
    "call": {
      "space": {
        "afterSeparator": "always"
      }
    }
  }
}
```

```js output
return add(one, two);
```

Spaces inside the brackets, like js-beautify's `space_in_paren`:

```json settings
{
  "styles": {
    "call": {
      "space": {
        "afterOpen": "always",
        "afterSeparator": "always",
        "beforeClose": "always"
      }
    }
  }
}
```

```js output
return add( one, two );
```

`fromToken` goes back to the parser's spacing for one boundary. A `statement` needs
that: `return` has a space after it, and `;` has none before it.

```json settings
{
  "styles": {
    "call": {
      "space": {
        "afterSeparator": "always"
      }
    },
    "statement": {
      "space": {
        "between": "fromToken"
      }
    }
  }
}
```

```js output
return add(one, two);
```
