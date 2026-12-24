# Gap rules

Each gap in a block has a rule, `wrap`, that says when it becomes a newline. `flat`
is the text it has otherwise.

## Rules for the gap after a comma

```js source
total = add(first, second, third, fourth);
```

```json base
{
  "width": 30,
  "styles": {
    "call": {
      "afterOpen": { "wrap": "never", "flat": "" },
      "beforeSeparator": { "wrap": "never", "flat": "" },
      "afterSeparator": { "flat": " " },
      "beforeClose": { "wrap": "never", "flat": "" }
    }
  }
}
```

`never` keeps the line whole, although it is too long.

```json settings
{ "styles": { "call": { "afterSeparator": { "wrap": "never" } } } }
```

```js output
total = add(first, second, third, fourth);
```

`fill` wraps one gap at a time, and only where a line is too long.

```json settings
{ "styles": { "call": { "afterSeparator": { "wrap": "fill" } } } }
```

```js output
total = add(first, second,
    third, fourth);
```

`group` wraps all of a block's `group` gaps, or none of them.

```json settings
{ "styles": { "call": { "afterSeparator": { "wrap": "group" } } } }
```

```js output
total = add(first,
    second,
    third,
    fourth);
```

With room for the whole line, `group` wraps none of them.

```json settings
{ "width": 80, "styles": { "call": { "afterSeparator": { "wrap": "group" } } } }
```

```js output
total = add(first, second, third, fourth);
```

`always` wraps even with that room.

```json settings
{ "width": 80, "styles": { "call": { "afterSeparator": { "wrap": "always" } } } }
```

```js output
total = add(first,
    second,
    third,
    fourth);
```

## `ifWrapped`: follow the other gaps

```js source
add(one, two); add(first, second, third, fourth);
```

The commas use `fill`. The rule under test is the one before `)`.

```json base
{
  "width": 30,
  "styles": {
    "root": { "between": { "wrap": "always" } },
    "call": {
      "afterOpen": { "wrap": "never", "flat": "" },
      "beforeSeparator": { "wrap": "never", "flat": "" },
      "afterSeparator": { "wrap": "fill", "flat": " " },
      "beforeClose": { "flat": "" }
    }
  }
}
```

```json settings
{ "styles": { "call": { "beforeClose": { "wrap": "never" } } } }
```

```js output
add(one, two);
add(first, second, third,
    fourth);
```

With `ifWrapped`, `)` gets its own line only in the call that wrapped.

```json settings
{ "styles": { "call": { "beforeClose": { "wrap": "ifWrapped" } } } }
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
{ "styles": { "call": { "beforeClose": { "wrap": "never" }, "afterSeparator": { "alsoIfWrapped": true } } } }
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
    "object": {
      "afterOpen": { "flat": "" },
      "beforeClose": { "flat": "" }
    },
    "call": {
      "afterOpen": { "wrap": "never", "flat": "" },
      "beforeSeparator": { "wrap": "never", "flat": "" },
      "afterSeparator": { "wrap": "fill", "flat": " " },
      "beforeClose": { "wrap": "never", "flat": "" }
    }
  }
}
```

`ifWrapped` looks only at the object's own gaps. None of them wrapped.

```json settings
{ "styles": { "object": { "afterOpen": { "wrap": "ifWrapped" }, "beforeClose": { "wrap": "ifWrapped" } } } }
```

```js output
x = {sum: add(first, second,
    third)};
```

`ifMultiline` counts the wrap in the call too.

```json settings
{ "styles": { "object": { "afterOpen": { "wrap": "ifMultiline" }, "beforeClose": { "wrap": "ifMultiline" } } } }
```

```js output
x = {
    sum: add(first, second,
        third)
};
```
