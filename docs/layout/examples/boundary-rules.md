# Boundary rules

`wrap` says when a boundary wraps by itself. `wrapFollows` says which other wraps make it
wrap too. `space` says whether it has a space when it does not wrap.

## `wrap`: the boundary after a comma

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

`ifTooLong` wraps one boundary at a time, and only where a line is too long.

```json settings
{
  "styles": {
    "call": {
      "wrap": {
        "afterSeparator": "ifTooLong"
      }
    }
  }
}
```

```js output
total = add(first, second,
    third, fourth);
```

With `wrapFollows` `group`, all of the block's boundaries in the group wrap, or none of them.

```json settings
{
  "styles": {
    "call": {
      "wrap": {
        "afterSeparator": "ifTooLong"
      },
      "wrapFollows": {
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

With room for the whole line, none of them wrap.

```json settings
{
  "width": 80,
  "styles": {
    "call": {
      "wrap": {
        "afterSeparator": "ifTooLong"
      },
      "wrapFollows": {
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

## `block`: follow the other boundaries

```js source
add(one, two); add(first, second, third, fourth);
```

The commas use `ifTooLong`. The setting under test is the one before `)`.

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
        "afterSeparator": "ifTooLong"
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

With `wrapFollows` `block`, `)` gets its own line only in the call that wrapped.

```json settings
{
  "styles": {
    "call": {
      "wrapFollows": {
        "beforeClose": "block"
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

The commas can follow the block too. Once one of them wraps, all of them do.

```json settings
{
  "styles": {
    "call": {
      "wrapFollows": {
        "afterSeparator": "block"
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

## `branch`: follow wraps further inside

```js source
x = {sum: add(first, second, third)};
```

The call has to wrap. The settings under test are those next to the braces.

```json base
{
  "width": 30,
  "styles": {
    "object": {},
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

`block` looks only at the boundaries that the object owns. None of them wrapped.

```json settings
{
  "styles": {
    "object": {
      "wrapFollows": {
        "afterOpen": "block",
        "beforeClose": "block"
      }
    }
  }
}
```

```js output
x = {sum: add(first, second,
    third)};
```

`branch` counts the wrap in the call too.

```json settings
{
  "styles": {
    "object": {
      "wrapFollows": {
        "afterOpen": "branch",
        "beforeClose": "branch"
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

The default is `fromToken`: the parser says for each token whether it wants a space
before it. Here `add` and `two` do, and `one` does not.

```json settings
{}
```

```js output
return add(one, two);
```

`always` and `never` override the token. This adds spaces inside the brackets, like
js-beautify's `space_in_paren`:

```json settings
{
  "styles": {
    "call": {
      "space": {
        "afterOpen": "always",
        "beforeClose": "always"
      }
    }
  }
}
```

```js output
return add( one, two );
```

And this leaves out the one after the comma:

```json settings
{
  "styles": {
    "call": {
      "space": {
        "afterSeparator": "never"
      }
    }
  }
}
```

```js output
return add(one,two);
```
