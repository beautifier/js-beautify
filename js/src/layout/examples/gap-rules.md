# Gap rules

Each gap in a block has a rule, `break`, that says when it becomes a newline. `flat`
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
      "afterOpen": { "break": "never", "flat": "" },
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "flat": " " },
      "beforeClose": { "break": "never", "flat": "" }
    }
  }
}
```

`never` keeps the line whole, although it is too long.

```json settings
{ "styles": { "call": { "afterSeparator": { "break": "never" } } } }
```

```js output
total = add(first, second, third, fourth);
```

`fill` breaks one gap at a time, and only where a line is too long.

```json settings
{ "styles": { "call": { "afterSeparator": { "break": "fill" } } } }
```

```js output
total = add(first, second,
    third, fourth);
```

`group` breaks all of a block's `group` gaps, or none of them.

```json settings
{ "styles": { "call": { "afterSeparator": { "break": "group" } } } }
```

```js output
total = add(first,
    second,
    third,
    fourth);
```

With room for the whole line, `group` breaks none of them.

```json settings
{ "width": 80, "styles": { "call": { "afterSeparator": { "break": "group" } } } }
```

```js output
total = add(first, second, third, fourth);
```

`always` breaks even with that room.

```json settings
{ "width": 80, "styles": { "call": { "afterSeparator": { "break": "always" } } } }
```

```js output
total = add(first,
    second,
    third,
    fourth);
```

## `ifBroken`: follow the other gaps

```js source
add(one, two); add(first, second, third, fourth);
```

The commas use `fill`. The rule under test is the one before `)`.

```json base
{
  "width": 30,
  "styles": {
    "root": { "between": { "break": "always" } },
    "call": {
      "afterOpen": { "break": "never", "flat": "" },
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "fill", "flat": " " },
      "beforeClose": { "flat": "" }
    }
  }
}
```

```json settings
{ "styles": { "call": { "beforeClose": { "break": "never" } } } }
```

```js output
add(one, two);
add(first, second, third,
    fourth);
```

With `ifBroken`, `)` gets its own line only in the call that broke.

```json settings
{ "styles": { "call": { "beforeClose": { "break": "ifBroken" } } } }
```

```js output
add(one, two);
add(first, second, third,
    fourth
);
```

`alsoIfBroken` adds the same condition to another rule. Once one comma breaks,
all of them do.

```json settings
{ "styles": { "call": { "beforeClose": { "break": "never" }, "afterSeparator": { "alsoIfBroken": true } } } }
```

```js output
add(one, two);
add(first,
    second,
    third,
    fourth);
```

## `ifMultiline`: follow breaks further inside

```js source
x = {sum: add(first, second, third)};
```

The call has to break. The rules under test are those next to the braces.

```json base
{
  "width": 30,
  "styles": {
    "object": {
      "afterOpen": { "flat": "" },
      "beforeClose": { "flat": "" }
    },
    "call": {
      "afterOpen": { "break": "never", "flat": "" },
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "fill", "flat": " " },
      "beforeClose": { "break": "never", "flat": "" }
    }
  }
}
```

`ifBroken` looks only at the object's own gaps. None of them broke.

```json settings
{ "styles": { "object": { "afterOpen": { "break": "ifBroken" }, "beforeClose": { "break": "ifBroken" } } } }
```

```js output
x = {sum: add(first, second,
    third)};
```

`ifMultiline` counts the break in the call too.

```json settings
{ "styles": { "object": { "afterOpen": { "break": "ifMultiline" }, "beforeClose": { "break": "ifMultiline" } } } }
```

```js output
x = {
    sum: add(first, second,
        third)
};
```
