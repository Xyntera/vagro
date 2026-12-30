/* #1530 WHAT THE STUB-RENDER HARNESS SHOWED, PINNED SO IT CANNOT COME BACK.

   ops/rig/stub-render.mjs renders a surface from a fixture reply with no account and no row, and the first pass found two things
   that no test could see:

   1. The goals panel printed the server's `2026-12-30` raw, and at phone width it broke after the second hyphen - "2026-12-" on one
      line, "30" on the next - which reads as a typo rather than a date.
   2. The Starred head was styled as `lk-sub`, the same grey and the same size as the sentence under it, so the block read as one
      paragraph and a player had no way to see where their list began.

   Both are copy and class decisions, so they are pinned here rather than in a frame: the frame is the evidence that they were
   wrong, and this is what keeps them fixed. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* 1. the day is written the way a player parses it, and has no hyphen to break at */
assert.match(app, /function dayLabel\(d\)/, 'the panel formats the server day');
assert.match(app, /Counted on the server for ' \+ dayLabel\(srv\.day\)/, 'and uses it in the sentence');
assert.ok(!/Counted on the server for ' \+ srv\.day/.test(app), 'the raw ISO day is not printed');
assert.match(app, /const MONTHS = \['Jan'/, 'the formatter names the month');

/* 2. the Starred head is a section label, not another sentence - #1531 moved it into the people sheet, so the assertion follows it */
assert.match(app, /className = 'lk-eyebrow'; sh\.textContent = 'Starred'/, 'the Starred head is drawn as a section label');
assert.ok(!/className = 'lk-sub'; head\.textContent = 'Starred'/.test(app), 'and not as body copy');

/* 3. the harness itself exists, and refuses to capture a stale bundle */
const harness = readFileSync(new URL('../ops/rig/stub-render.mjs', import.meta.url), 'utf8');
assert.match(harness, /the bundle is STALE/, 'the harness refuses to capture a bundle older than the source');
assert.match(harness, /Fetch\.fulfillRequest/, 'and answers the reply from a fixture rather than the server');
assert.match(harness, /ob-join/, 'it starts a session the way a player does, on the local store');

console.log('1530 the two things the screen showed: the day is words, the Starred head is a label, and the harness will not lie');
