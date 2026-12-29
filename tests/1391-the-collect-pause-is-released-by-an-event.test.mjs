/* #1391 the offline collect pause ends on an event, not on a clock.

   #1384 put a three-second hold in the offline guard. The guard only covers navigator.onLine false; the case it cannot cover is
   onLine true with the server unreachable (DNS failure, connection refused, a reset), which is a recurring state on a host that
   sleeps. There the failure branch restores the gem and a timed hold expired three seconds later into another collect: +15 on
   the counter, praise, chime, the goal advanced, then restored and resynced against a server still not answering, so the
   optimistic points never dropped. At thirty seconds that was one every half minute; at three it was 300 a minute, and the
   goal could complete inside one offline spell. It also meant the refusal repeated every three seconds under a toast that
   lives 3400 ms, so the toast never cleared.

   The pause is now a flag released by two events the app already has - the online event and any successful request - so it
   cannot expire into a loop and there is exactly one refusal per offline spell. The travel hold at the city load stays a
   timer on purpose: it is a UX pause of 1.5 s at a spawn point, not a network state.

   Fails on a47f1de, where both sites set a three-second timestamp. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const code = app.replace(/\/\*[\s\S]*?\*\//g, '');

const body = (needle) => {
  const at = code.indexOf(needle);
  assert.ok(at > 0, 'found: ' + needle);
  const open = code.indexOf('{', at);
  let depth = 0, i = open;
  for (; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') { depth--; if (!depth) break; }
  }
  return code.slice(open, i + 1);
};

/* 1. the guard sets the pause before it refuses, and refuses once */
const guard = code.slice(code.indexOf("navigator.onLine === false) {"));
const guardBody = guard.slice(0, guard.indexOf('return;'));
assert.match(guardBody, /state\._collectPaused = true;/, 'the offline guard pauses the collect loop');
assert.ok(guardBody.indexOf('state._collectPaused = true;') < guardBody.indexOf('refuse('), 'before it refuses, so the frame loop cannot call back in');
assert.ok(!/Date\.now\(\) \+ 3000/.test(code), 'no three-second hold is left anywhere');

/* 2. the failure branch (server unreachable with onLine true) pauses too, and not by a clock. Read the block around its own
   refusal, so the anchor is the line the player sees rather than a nearby assignment. */
const said = code.lastIndexOf("'Not saved - you are offline. Try again when you are back.'"); /* the failure branch's copy: the guard says it too, earlier */
assert.ok(said > 0, 'the collect failure says its sentence');
/* #1476 the anchor was `said` - the index of the offline sentence - and the sentence moved out of the failure branch into the guard
   that never sends, so an 800-character window before it pointed at the top of onCollect instead of at the failure. Find the branch
   by its own marker and stop at the resync, which is what the claim is about. */
const failAt = code.indexOf('else if (!st) {');
assert.ok(failAt > 0, 'the no-status failure branch is still there');
const failure = code.slice(failAt, code.indexOf('await resyncPoints()', failAt));
assert.match(failure, /state\._collectPaused = true;/, 'a failed collect pauses the loop');
assert.ok(failure.indexOf('_collectPaused = true') < failure.indexOf('state.apiDown = true'), 'the pause is set with the failure, before the resync');

/* 3. the loop consults the pause */
assert.match(code, /if \(state\._collectRecovery \|\| state\._collectPaused \|\|/, 'the render loop skips a paused collect');

/* 4. two releases, both events */
const online = code.slice(code.indexOf("addEventListener('online'"));
assert.match(online.slice(0, 400), /state\._collectPaused = false;/, 'the online event releases the pause');
const api = body('async function api(');
const clear = api.indexOf('state._collectPaused = false;');
assert.ok(clear > 0, 'a successful request releases the pause');
assert.ok(clear > api.indexOf('if (!res.ok)'), 'only after the response was ok');
assert.ok(clear < api.indexOf('return res.json()'), 'before the caller sees the result');

/* 5. and nothing else releases it: the flag is written in exactly those three places plus its default */
const writes = [...code.matchAll(/state\._collectPaused = (true|false)/g)].map(m => m[1]);
assert.equal(writes.length, 4, 'two pauses and two releases, found ' + writes.length + ': ' + writes.join(','));

console.log('1391 the collect pause: set before the refusal, released by the online event or a successful request, never by a clock');
