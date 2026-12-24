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
      "beforeSeparator": { "wrap": "never", "flat": "" },
      "afterSeparator": { "flat": " " },
      "afterOpen": { "flat": "" },
      "beforeClose": { "flat": "" }
    }
  }
}
```

With every gap wrapped, `// wide` stays at the end of its line and `/* tall */` stays
before `h`.

```json settings
{ "styles": { "object": { "afterOpen": { "wrap": "always" }, "afterSeparator": { "wrap": "always" }, "beforeClose": { "wrap": "always" } } } }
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
{ "styles": { "object": { "afterOpen": { "wrap": "never" }, "afterSeparator": { "wrap": "never" }, "beforeClose": { "wrap": "never" } } } }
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
    "root": { "between": { "wrap": "always" } },
    "call": {
      "afterOpen": { "wrap": "never", "flat": "" },
      "beforeSeparator": { "wrap": "never", "flat": "" },
      "afterSeparator": { "wrap": "fill", "flat": " " },
      "beforeClose": { "wrap": "never", "flat": "" }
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
