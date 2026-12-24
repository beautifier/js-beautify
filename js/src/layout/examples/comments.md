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
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "flat": " " },
      "afterOpen": { "flat": "" },
      "beforeClose": { "flat": "" }
    }
  }
}
```

With every gap broken, `// wide` stays at the end of its line and `/* tall */` stays
before `h`.

```json settings
{ "styles": { "object": { "afterOpen": { "break": "always" }, "afterSeparator": { "break": "always" }, "beforeClose": { "break": "always" } } } }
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
{ "styles": { "object": { "afterOpen": { "break": "never" }, "afterSeparator": { "break": "never" }, "beforeClose": { "break": "never" } } } }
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
count, so only the second call breaks.

```json base
{
  "width": 20,
  "styles": {
    "root": { "between": { "break": "always" } },
    "call": {
      "afterOpen": { "break": "never", "flat": "" },
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "fill", "flat": " " },
      "beforeClose": { "break": "never", "flat": "" }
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
