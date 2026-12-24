# Separators and closers

A separator has a gap on each side. The side that breaks decides whether it ends a
line or starts one. Commas, operators and dots all work the same way.

## Commas

```js source
point = {x: 1, y: 2};
```

```json base
{
  "styles": {
    "object": {
      "afterOpen": { "break": "always" },
      "beforeSeparator": { "break": "never", "flat": "" },
      "afterSeparator": { "break": "always" },
      "beforeClose": { "break": "always" }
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
{ "styles": { "object": { "beforeSeparator": { "break": "always" }, "afterSeparator": { "break": "never", "flat": " " } } } }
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
{ "styles": { "object": { "beforeClose": { "break": "never", "flat": " " } } } }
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
      "beforeSeparator": { "break": "never" },
      "afterSeparator": { "break": "never" }
    }
  }
}
```

`+` is further out in the tree than `*`, so the line breaks there. After the operator:

```json settings
{ "styles": { "binary": { "afterSeparator": { "break": "fill" } } } }
```

```js output
price = amount * rate +
    shipping * weight;
```

Before the operator:

```json settings
{ "styles": { "binary": { "beforeSeparator": { "break": "fill" } } } }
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
    "root": { "between": { "break": "always" } },
    "chain": {
      "beforeSeparator": { "break": "always", "flat": "" },
      "afterSeparator": { "break": "never", "flat": "" }
    },
    "call": {
      "afterOpen": { "break": "never", "flat": "" },
      "beforeClose": { "break": "never", "flat": "" }
    }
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

`minSeparators` leaves chains with fewer dots whole:

```json settings
{ "styles": { "chain": { "minSeparators": 2 } } }
```

```js output
console.log(message);
names = items
    .filter(a)
    .map(b)
    .join(c);
```

`fill` breaks a chain only where the line is too long:

```json settings
{ "styles": { "chain": { "beforeSeparator": { "break": "fill" } } } }
```

```js output
console.log(message);
names = items.filter(a)
    .map(b).join(c);
```
