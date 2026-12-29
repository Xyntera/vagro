/* #1517 An invite used to switch the city on the client alone: `inviteTeleport` called `loadCity` with no server call, so the
   viewer landed in their friend's city and the next ping was refused - the same defect #1007 fixed on the travel panel, on the
   path a new player arrives through. The expired-link fallback did the same thing for a friend who was no longer there.
   Now an invite books the trip everybody else takes, and an expired link tells you where they were without moving you. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const appRaw = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
/* comments are stripped first: the fix's own comments name `loadCity` to explain what was wrong, and a check that cannot tell
   code from the note about the code fails on its own explanation. */
const app = appRaw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
/* the function is bounded by the next top-level function, not by a guessed length: #1400 bans a fixed window, and a window that is
   right today silently starts reading the function below it the day this one grows. */
const body = (name) => { const i = app.indexOf('async function ' + name + '('); assert.ok(i > 0, name + ' not found'); const rest = app.slice(i + 10); const m = rest.search(/\n(async )?function /); return m > 0 ? app.slice(i, i + 10 + m) : app.slice(i); }; /* to the end of the file, not a guessed length */

test('#1517 accepting an invite books a journey and follows the server', () => {
  const t = body('inviteTeleport');
  assert.match(t, /beginJourney\(r\.city/, 'the invite books the trip rather than switching the city locally');
  assert.ok(t.indexOf('beginJourney') < t.indexOf('loadCity'), 'the city is loaded only after the server accepted the arrival');
  assert.match(t, /const loaded = await loadCity\(r\.city\)/, 'and then the client follows the server, as the travel panel does');
});

test('#1517 an expired link says where they were and does not move you', () => {
  const f = body('inviteFallback');
  assert.ok(!/loadCity/.test(f), 'an expired invite must not switch the city on the client');
  assert.match(f, /They were last in/, 'the sentence that was always true is the whole promise');
});
