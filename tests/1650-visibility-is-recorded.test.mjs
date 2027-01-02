/* A SESSION THAT WENT QUIET HAS THREE POSSIBLE REASONS AND THE ROWS COULD NOT TELL THEM APART.
   superwince's session has 73 seconds with no position rows and then reappears 104 m away; Explorer2965 stops dead at the end of
   a long walk. A backgrounded tab, a ride and a bounce all look identical without page visibility, which is why every
   session-length number carried that doubt.

   WHAT THIS PINS: the three facts are cumulative and can only go up (GREATEST, so a late ping cannot walk them back), they are
   bounded like every other counter, both ping branches carry them (a player in transit is still a player who can background the
   tab), and the client only counts a return that followed a hide - a visible event with no hide before it adds nothing. The
   end-to-end proof is a rig run against the deployed build whose session row is read back from the database. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');

test('the client counts a return only after a hide', () => {
  assert.match(app, /if \(document\.visibilityState === 'hidden'\) \{ if \(!_vis\.since\) _vis\.since = now; \}/, 'a hide starts the clock once');
  assert.match(app, /else if \(_vis\.since\) \{ _vis\.ms \+= Math\.max\(0, now - _vis\.since\); _vis\.n\+\+; _vis\.since = 0; _vis\.back = now; \}/,
    'a return adds the elapsed time, counts once, and records when - and only when a hide came first');
});

test('both ping branches carry the three facts', () => {
  assert.equal((app.match(/vis: \{ n: _vis\.n, ms: _vis\.ms, back: _vis\.back \|\| null \}/g) || []).length, 2,
    'the transit branch and the walking branch both send it: a player in transit can background the tab too');
});

test('the server keeps them cumulative, bounded, and cannot be walked back', () => {
  assert.match(server, /hidden_count int not null default 0, ADD COLUMN IF NOT EXISTS hidden_ms int not null default 0, ADD COLUMN IF NOT EXISTS hidden_back_at timestamptz/,
    'the three columns exist with defaults, so every session already has an answer');
  assert.match(server, /async sessionVisibility\(playerId, sid, v\)/, 'and there is one writer for them');
  const i = server.indexOf('async sessionVisibility(playerId, sid, v)');
  const body = server.slice(i, server.indexOf('async markSessionGoal(', i));
  assert.match(body, /Math\.max\(0, Math\.min\(cap, Math\.round\(Number\(x\) \|\| 0\)\)\)/, 'bounded like every other counter');
  assert.equal((body.match(/GREATEST\(/g) || []).length, 3, 'all three are GREATEST: a stale ping must never lower them');
  assert.match(server, /if \(body\.vis && typeof body\.vis === 'object'\)/, 'the ping handler writes it');
  /* #1652 THE PIN PROTECTED THE COMMENT, NOT THE CODE: move the call out of the try, or delete the catch text, and the old
     assertion either stayed green or went red for the wrong reason. The property is that a throw from the writer cannot fail the
     ping - so the call goes through the counted writer, is not awaited on the ping path, and the store is asked whether it has
     the method before calling it. */
  assert.match(server, /funnelWrite\(store\.sessionVisibility\(player\.id, sid, body\.vis\), 'sessions\.visibility'\)/,
    'the write is handed to the counted writer, which turns a rejection into a health number instead of a failed ping');
  assert.ok(!/await store\.sessionVisibility\(/.test(server), 'and it is not awaited on the ping path');
  assert.match(server, /if \(typeof store\.sessionVisibility !== 'function'\) console\.log\('\[vis\]/, 'a store without the method says so out loud');
  /* #1663 THE STUB WAS THE LIE. #1188 added `async sessionVisibility() { return { rowCount: 0 }; }` to the dev store - a plausible
     constant that writes nothing, in the one store a route test can measure, and against this harness's own rule that an
     unimplemented method throws rather than answering. The dev store records the facts now, and tests/1663 proves the write and the
     read meet in both stores. What this asserts is only that the constant is gone: a method that returns a fixed rowCount without
     touching the data cannot come back. */
  assert.ok(!/async sessionVisibility\(\) \{ return \{ rowCount: 0 \}; \}/.test(server), 'and the in-memory store records the facts instead of answering with a constant');
  assert.match(server, /const all = \(data\.visibility \|\| \(data\.visibility = \{\}\)\);/, 'it keeps them in memory, keyed like the row');
});
