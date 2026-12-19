/* #1376 the chat box answers a refusal the way every other refusal is answered.

   A player types a line and the server says no. For a 429 that was a status line and nothing else: the quietest "no" in the
   game, on the one action the daily goal asks for. The standard settled on tonight is that a refusal the player asked for is
   heard, with the same cue as the rest, and this is that class.

   The test runs the real submit handler, extracted by brace matching, against stubs: a 429 and a 422 must refuse with their
   own words, and a 500 - a failure, not a refusal - must not. It fails on #1375, where every status took the same path. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf("$('chat-form').onsubmit = async ev =>");
assert.ok(at > 0, 'the chat submit handler exists');
const open = app.indexOf('{', at);
let depth = 0, i = open;
for (; i < app.length; i++) {
  if (app[i] === '{') depth++;
  else if (app[i] === '}') { depth--; if (!depth) break; }
}
const src = app.slice(at, i + 1) + ';';

const run = async (err) => {
  const nodes = new Map();
  const $ = (id) => {
    if (!nodes.has(id)) nodes.set(id, { value: id === 'chat-input' ? 'hello there' : '', disabled: false, hidden: false });
    return nodes.get(id);
  };
  const seen = { refused: [], status: [], appended: [], goals: 0, steps: 0, sfx: 0 };
  const api = async () => { if (err) throw err; return { message: { id: 1, body: 'hello there' } }; };
  /* #1386 the 4xx rule lives in refusalText now, so the harness passes the real one rather than a stand-in */
  const rAt = app.indexOf('function refusalText(');
  const rOpen = app.indexOf('{', rAt);
  let rd = 0, ri = rOpen;
  for (; ri < app.length; ri++) { if (app[ri] === '{') rd++; else if (app[ri] === '}') { rd--; if (!rd) break; } }
  const refusalText = new Function(app.slice(rAt, ri + 1) + '\nreturn refusalText;')();
  const fn = new Function('$', 'api', 'state', 'chatStatus', 'refuse', 'bumpGoal', 'markStep', 'sfxSend', 'chatAppend', 'chatRoomKey', 'refusalText', src);
  fn($, api, { account: { playerId: 'p_self000000' } },
    (t, bad) => seen.status.push([t, !!bad]),
    (t, key, deco) => seen.refused.push([t, key, deco]),
    () => { seen.goals++; }, () => { seen.steps++; }, () => { seen.sfx++; },
    (m) => seen.appended.push(m), () => 'mumbai', refusalText);
  await $('chat-form').onsubmit({ preventDefault() {} });
  return seen;
};

/* a 429 is the server refusing this message for rate: it refuses, in the words the player already knew */
const slow = await run(Object.assign(new Error('api 429'), { status: 429 }));
assert.equal(slow.refused.length, 1, 'a 429 is a refusal');
assert.equal(slow.refused[0][0], 'Slow down a little.', 'with the line the player already read');
assert.equal(slow.refused[0][1], 'chat', 'under the chat kind, so it sounds like the other refusals');
assert.equal(slow.status.length, 0, 'and not also a status line: one answer, not two');
assert.equal(slow.goals, 0, 'the goal does not advance on a refused message');
assert.equal(slow.appended.length, 0, 'and nothing is appended as if it had been sent');

/* an unsafe message is the same class, in the server's own words */
const unsafe = await run(Object.assign(new Error('keep it friendly: no bad words, links or phone numbers'), { status: 422 }));
assert.equal(unsafe.refused.length, 1, 'a 422 is a refusal too');
assert.match(unsafe.refused[0][0], /keep it friendly/, 'and it keeps the server words rather than replacing them');
assert.equal(unsafe.goals, 0, 'the goal does not advance');

/* a failure is not a refusal: the server did not say no, it did not answer */
const broke = await run(Object.assign(new Error('api 500'), { status: 500 }));
assert.equal(broke.refused.length, 0, 'a 500 is not a refusal');
assert.equal(broke.status.length, 1, 'it keeps the status line');
assert.equal(broke.goals, 0, 'and the goal does not advance either');

/* the accepted path is untouched: it appends, clears, counts and sounds */
const ok = await run(null);
assert.equal(ok.refused.length, 0, 'an accepted message is not refused');
assert.equal(ok.goals, 1, 'the goal advances once');
assert.equal(ok.steps, 1, 'the arrival step is marked');
assert.equal(ok.sfx, 1, 'the send cue plays');
assert.equal(ok.appended.length, 1, 'and the line appears in the room');

console.log('1376 chat refusal: 429 and 422 refuse, 500 does not, the accepted path is unchanged');
