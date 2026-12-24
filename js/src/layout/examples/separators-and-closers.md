# Separators and closers

A separator has a gap on each side. The side that wraps decides whether it ends a
line or starts one. Commas, operators and dots all work the same way.

## Commas

```js source
point = {x: 1, y: 2};
```

```json base
{
  "styles": {
    "object": {
      "afterOpen": { "wrap": "always" },
      "beforeSeparator": { "wrap": "never", "flat": "" },
      "afterSeparator": { "wrap": "always" },
      "beforeClose": { "wrap": "always" }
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
{ "styles": { "object": { "beforeSeparator": { "wrap": "always" }, "afterSeparator": { "wrap": "never", "flat": " " } } } }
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
{ "styles": { "object": { "beforeClose": { "wrap": "never", "flat": " " } } } }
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
      "beforeSeparator": { "wrap": "never" },
      "afterSeparator": { "wrap": "never" }
    }
  }
}
```

`+` is further out in the tree than `*`, so the line breaks there. After the operator:

```json settings
{ "styles": { "binary": { "afterSeparator": { "wrap": "fill" } } } }
```

```js output
price = amount * rate +
    shipping * weight;
```

Before the operator:

```json settings
{ "styles": { "binary": { "beforeSeparator": { "wrap": "fill" } } } }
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
    "root": { "between": { "wrap": "always" } },
    "chain": {
      "beforeSeparator": { "wrap": "always", "flat": "" },
      "afterSeparator": { "wrap": "never", "flat": "" }
    },
    "call": {
      "afterOpen": { "wrap": "never", "flat": "" },
      "beforeClose": { "wrap": "never", "flat": "" }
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

`fill` wraps a chain only where the line is too long:

```json settings
{ "styles": { "chain": { "beforeSeparator": { "wrap": "fill" } } } }
```

```js output
console.log(message);
names = items.filter(a)
    .map(b).join(c);
```
