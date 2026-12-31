import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { layout } from '../../src/layout/index.ts';
import type { Settings } from '../../src/layout/index.ts';
import { parse } from './parse.ts';

interface Pinned { source: string; keepIndent?: boolean; settings: Settings; output: string }

// Small cases found by mutation testing: each one catches a mistake in the
// library that no other test does. Much of the source is not valid code, since
// it was shortened automatically. If a change to the output is intended, check
// the new output and update the file.
const cases: Pinned[] = JSON.parse(readFileSync(new URL('pinned.json', import.meta.url), 'utf8'));

for (const { source, keepIndent, settings, output } of cases) {
  test(`pinned: ${JSON.stringify(source)}`, () => {
    assert.equal(layout(parse(source, keepIndent), settings).toString(), output);
  });
}
