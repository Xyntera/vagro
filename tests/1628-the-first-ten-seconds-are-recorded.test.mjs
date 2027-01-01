/* #1628 WHAT THE SCREEN SAID AND WHAT THE FINGER DID, IN THE FIRST TEN SECONDS.

   Huu joined on a real phone, rendered at 60fps for forty-five seconds, never moved, never took a pickup a few steps away, and
   was never offered a goal. The rows could not tell that apart from "the hint never drew" or "he pushed the pad and nothing
   happened", because movement is recorded and input is not. Three stories, one shape in the data.

   The rule these pins hold: the probe arms at the first playable frame, it records the hint twice (at playable and at ten
   seconds) and the pointer counts, it sends once, and it stops. A probe that keeps running is a cost on every frame; a probe
   that never arms records nothing on the sessions that matter, which are the ones that never move. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the session row has somewhere to put the six facts', () => {
  const alter = server.match(/ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS hint_at_play[^`]*/);
  assert.ok(alter, 'the columns are added to funnel_sessions');
  for (const col of ['hint_at_play', 'hint_at_10s', 'pointer_downs', 'pointer_moves', 'pad_touches', 'tap_source']) {
    assert.ok(alter[0].includes(col), 'the migration adds ' + col);
  }
  /* ordering: the columns cannot be added before the table exists, which is the bug that kept the server from booting once */
  assert.ok(server.indexOf('CREATE TABLE IF NOT EXISTS funnel_sessions') < server.indexOf('ADD COLUMN IF NOT EXISTS hint_at_play'), 'the ALTER comes after the CREATE');
});

test('the probe arms at the first playable frame, not at load', () => {
  /* the line that marks the first playable frame, read as a line: the arm call has to be in that same breath, because a probe
     armed at load samples a screen that has not drawn its hint yet and reports "no hint" for everyone */
  const lines = app.split('\n');
  const plays = lines.filter(l => l.includes("touch('_firstPlayMs')"));
  assert.equal(plays.length, 1, 'there is one first-playable mark');
  const at = lines.findIndex(l => l.includes("touch('_firstPlayMs')"));
  const next = lines[at] + '\n' + (lines[at + 1] || '');
  assert.match(next, /armFirstTouchProbe\(\)/, 'the probe arms on the first playable frame, not at page load');
  /* and it is not armed anywhere else: one call site, in the play path */
  assert.equal((app.match(/armFirstTouchProbe\(\);/g) || []).length, 1, "there is exactly one arm call");
});

test('it records the hint twice, counts input, sends once and stops', () => {
  const body = bodyOf(app, 'function armFirstTouchProbe()');
  assert.ok(/hintAtPlay/.test(body) && /hintAt10s/.test(body), 'the hint is sampled at playable and at ten seconds');
  assert.ok(/pointerdown/.test(body) && /pointermove/.test(body), 'pointer events are counted');
  assert.ok(/padTouches: c\.pad/.test(body), 'and the pad has its own count');
  assert.ok(/tapSource/.test(body), 'the input path rides with the sample');
  assert.ok(/if \(state\._ftpArmed\) return;/.test(body), 'it arms once per session');
  assert.ok(/removeEventListener/.test(body), 'and it stops after the sample, so it costs nothing for the rest of the page');
  assert.ok(/}, 10000\);/.test(body), 'the sample lands ten seconds after the playable frame');
});

test('the writer clamps and keeps the first value per column', () => {
  const fn = server.slice(server.indexOf('async firstTouchProbe('), server.indexOf('async loadMark('));
  assert.ok(/Math\.max\(0, Math\.min\(cap/.test(fn), 'counters are clamped');
  assert.ok((fn.match(/COALESCE\(/g) || []).length >= 6, 'every column keeps its first value: ' + (fn.match(/COALESCE\(/g) || []).length);
  assert.ok(/\['input', 'input-late', 'synthetic', 'boot-replay'\]/.test(fn), 'the tap source is the same four-value vocabulary the load sample uses');
});
