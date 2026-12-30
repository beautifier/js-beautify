# Comments

A comment stays beside the code it was next to. Settings move the code, and the
comment goes with it.

## Comments beside items

```js source
size = {w: 1, // wide
/* tall */ h: 2};
```

```json base
{
  "styles": {
    "object": {
      "space": {
        "afterSeparator": "always"
      }
    }
  }
}
```

With every boundary wrapped, `// wide` stays at the end of its line and `/* tall */`
stays before `h`.

```json settings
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

```js output
size = {
    w: 1, // wide
    /* tall */ h: 2
};
```

With `never`, one newline remains. Without it, the rest of the line would become part
of the `//` comment.

```json settings
{
  "styles": {
    "object": {
      "wrap": {
        "afterOpen": "never",
        "afterSeparator": "never",
        "beforeClose": "never"
      }
    }
  }
}
```

```js output
size = {w: 1, // wide
    /* tall */ h: 2};
```

## Comments and the width

```js source
add(one, two); // the sum
add(one, two /* the sum */);
```

Both lines are longer than the limit. A `//` comment at the end of a line does not
count, so only the second call wraps.

```json base
{
  "width": 20,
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
{}
```

```js output
add(one, two); // the sum
add(one,
    two /* the sum */);
```
