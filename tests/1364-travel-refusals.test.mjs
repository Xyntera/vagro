/* #1364 three travel answers that said nothing: there is no safe place to land, no taxi stops here, player taxis are not
   switched on. Each is the answer to a tap that did not happen, and each was a bare toast while the same kind of answer
   elsewhere already speaks.

   The property is the toast kind from #1352: an answer that refuses carries it. Fails on 1363. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

for (const text of ['No safe place to land here (pool, water or buildings). Hovering.',
                    'No taxi stops here yet.',
                    'Player taxis are not switched on yet.']) {
  const found = [...app.matchAll(new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))];
  assert.ok(found.length > 0, 'line still exists: ' + text);
  for (const m of found) {
    const before = app.slice(Math.max(0, m.index - 20), m.index);
    assert.ok(/refuse\(/.test(before), 'refuses through the one helper: ' + text);
  }
}
