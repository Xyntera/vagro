/* #343 the funnel had two clocks and they disagreed: players.progress.<step> is when the server first RECEIVED the news (up to
   a ping late) and funnel_sessions.first_*_ms is the client's milliseconds from the tap. Measured on the two real sessions of
   2026-12-13: move and stamp agree within 0.4 s, Dinkan's first pickup disagrees by 20.3 s (7.4 s receipt, 28.2 s client).
   The client's number is now copied into progress under its own key, so one clock is available everywhere.
   This test fails on the shipped build: the ping writes the funnel table only. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');

assert.ok(server.includes('async markProgressClock(id, key, ms)'), 'there is one writer for the client clock');
for (const [k, key] of [['firstMoveMs', 'firstMoveMs'], ['firstCollectMs', 'firstCollectMs'], ['firstStampMs', 'firstStampMs']]) {
  assert.ok(server.includes(`await store.markProgressClock(player.id, '${key}', body.first.${k});`), 'the ping copies ' + k + ' into progress');
}
/* first touch only, same guard as the receipt clock */
/* #486 the first-touch invariant is unchanged; what changed is the value written, which is now refused when it is negative
   rather than rounded to itself, so the assertion pins the guard and the statement instead of the old expression. */
assert.ok(server.includes("WHERE id=$1 AND NOT (progress ? $2)\", [id, key, n]"),
  'the client clock is first-touch only, like every other progress key');
assert.ok(/const n = Math\.round\(Number\(ms\)\);\s*\n\s*if \(!Number\.isFinite\(n\) \|\| n < 0\) return;/.test(server),
  'and a negative duration is refused rather than written');
/* the in-memory store answers the same call, so the tests that use it still exercise the path */
assert.ok(server.includes('async markProgressClock(id, key, ms) { const n = Math.round(Number(ms)); if (!Number.isFinite(n) || n < 0) return;'), 'the memory store implements it too, with the same refusal');
/* and the doc says which clock to use */
assert.ok(doc.includes('**Use the client clock for every "when".**'), 'FUNNEL.md names the honest clock');
assert.ok(doc.includes('no larger disagreement anywhere in those rows'), 'and records that the two clocks agree within one ping');
assert.ok(!/disagree by 20\.3 s/.test(doc), 'the arithmetic-error claim is gone from the doc');
console.log('funnel one clock: ok');
