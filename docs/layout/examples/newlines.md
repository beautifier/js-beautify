# Newlines from the source

By default the engine ignores the source's newlines. A boundary with
`preserveNewlines` wraps where the source did.

## Newlines between items

```js source
colors = [red, green,
blue];
```

```json base
{
  "styles": {
    "array": {
      "wrap": {
        "afterOpen": "ifTooLong",
        "afterSeparator": "ifTooLong",
        "beforeClose": "ifTooLong"
      },
      "wrapFollows": {
        "afterOpen": "group",
        "beforeClose": "group"
      },
      "space": {
        "afterSeparator": "always"
      }
    }
  }
}
```

Without `preserveNewlines`, the array fits on one line, so it goes there.

```json settings
{}
```

```js output
colors = [red, green, blue];
```

With it, the newline before `blue` stays.

```json settings
{
  "styles": {
    "array": {
      "preserveNewlines": {
        "afterSeparator": "always"
      }
    }
  }
}
```

```js output
colors = [red, green,
    blue];
```

If the commas follow the `group`, one newline in the source wraps every boundary in the group.
An array is then on one line only if the source had it on one.

```json settings
{
  "styles": {
    "array": {
      "wrap": {
        "afterSeparator": "ifTooLong"
      },
      "wrapFollows": {
        "afterSeparator": "group"
      },
      "preserveNewlines": {
        "afterSeparator": "always"
      }
    }
  }
}
```

```js output
colors = [
    red,
    green,
    blue
];
```

## A closer on its own line

```js source
add(one
);
add(first, second, third, fourth
);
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

`always` keeps both newlines before `)`.

```json settings
{
  "styles": {
    "call": {
      "preserveNewlines": {
        "beforeClose": "always"
      }
    }
  }
}
```

```js output
add(one
);
add(first, second, third,
    fourth
);
```

`ifWrapped` keeps one only if the call wraps somewhere else too.

```json settings
{
  "styles": {
    "call": {
      "preserveNewlines": {
        "beforeClose": "ifWrapped"
      }
    }
  }
}
```

```js output
add(one);
add(first, second, third,
    fourth
);
```

## Blank lines between statements

```js source
first();



second();
third();
```

```json base
{
  "styles": {
    "root": {
      "wrap": {
        "between": "always"
      },
      "preserveNewlines": {
        "between": "always"
      }
    }
  }
}
```

`maxBlankLines` limits how many blank lines `preserveNewlines` keeps in a row.

```json settings
{
  "maxBlankLines": 2
}
```

```js output
first();


second();
third();
```

```json settings
{
  "maxBlankLines": 0
}
```

```js output
first();
second();
third();
```

## Blank lines that the source does not have

```css source
a{color:red}b{color:blue}
```

This example uses the CSS trial's parser. It makes a `css.rule` for each rule, with a
`css.block` inside.

```json base
{
  "styles": {
    "css.rule": {
      "wrap": {
        "after": "always"
      }
    },
    "css.block": {
      "wrap": {
        "afterOpen": "always",
        "beforeClose": "always"
      },
      "space": {
        "before": "always"
      }
    },
    "css.declaration": {
      "space": {
        "afterSeparator": "always"
      }
    }
  }
}
```

```json settings
{}
```

```css output
a {
    color: red
}
b {
    color: blue
}
```

`blankLines` is the least number of blank lines at a boundary that wraps.

```json settings
{
  "styles": {
    "css.rule": {
      "blankLines": {
        "after": 1
      }
    }
  }
}
```

```css output
a {
    color: red
}

b {
    color: blue
}
```
