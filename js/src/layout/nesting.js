/*jshint esversion: 11, node: true */

// Code can nest deeper than JavaScript's stack allows. So a function that would call
// itself, directly or through others, is a generator here: `yield f()` runs f and
// gives its result, but without using the stack. In a chain of such calls, every
// function has to be a generator, and every call needs its `yield`. Making a generator
// takes time, so f can also be a function that returns its result at once if nothing
// is nested in the code it reads, and a generator otherwise.

'use strict';

function is_generator(value) {
  return !!value && typeof value.next === 'function';
}

// Runs a generator, and those it yields. Returns its result.
function run_nested(generator) {
  const waiting = [];
  let result;
  for (;;) {
    const { done, value } = generator.next(result);
    if (!done && is_generator(value)) {
      waiting.push(generator);
      generator = value;
      result = undefined;
      continue;
    }
    result = value;
    if (done) {
      if (!waiting.length) {
        return result;
      }
      generator = waiting.pop();
    }
  }
}

module.exports = { run_nested };
