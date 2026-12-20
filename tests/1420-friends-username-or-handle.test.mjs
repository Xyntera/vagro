/* #1420 The friends sheet asked for a username and the server took a handle.

   Measured on the live build at 390 px, marked account, first session: menu, Friends. The empty state says "No friends yet.
   Type a username above to add someone.", the input's placeholder says "Username", and typing a name that does not exist
   returns the server's own line, "no player has that name or handle" - lowercase, no full stop, and naming a thing the sheet
   never mentioned. The route (server.js 1866) looks the handle up FIRST and only falls back to the name, so a handle is the
   more reliable of the two, and the screen was steering players away from it.

   Two messages in that route also said different things about the same absence: one said no player had that name or handle,
   and the next, which runs when a player WAS found and their record will not load, said no player had that username. The
   second was simply untrue in the case it fires.

   This change: the sheet offers both ("Username or @handle", in the placeholder, the aria-label and the empty state), the
   not-found message becomes a sentence with the next step in it, and the load-failure message stops claiming nobody exists.

   WHAT THIS TEST CANNOT SEE: it reads the strings and the route's order of lookups. It cannot prove the message reaches a
   screen (the rig did that, and the frame is attached) and it cannot prove a handle lookup succeeds - that needs a second
   account with a handle set, which is a rig job, not a unit test. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const server = readFileSync(fileURLToPath(new URL('../server.js', import.meta.url)), 'utf8');

test('the sheet offers the handle it accepts', () => {
  assert.match(app, /placeholder="Username or @handle"/, 'the input says what it takes');
  assert.match(app, /aria-label="Friend username or handle"/, 'and so does its accessible name');
  assert.match(app, /Type a username or @handle above to add someone\./, 'the empty state says the same');
});

test('the route looks a handle up before a name, which is why the sheet offers it', () => {
  const at = server.indexOf("if (action === 'friend-request')");
  assert.ok(at > 0, 'the friend-request branch exists');
  const body = server.slice(at, server.indexOf("if (action === 'friend-accept')", at));
  const handle = body.indexOf('byHandle'), name = body.indexOf('findByName');
  assert.ok(handle > 0 && name > 0, 'both lookups are in the route');
  assert.ok(handle < name, 'the handle is tried first');
});

test('no friends message is a lowercase fragment, and the load failure does not deny the player exists', () => {
  const at = server.indexOf("if (action === 'friend-request')");
  const body = server.slice(at, server.indexOf("if (action === 'friend-accept')", at));
  const msgs = [...body.matchAll(/error: '([^']+)'/g)].map(m => m[1]).filter(t => /player|name|handle/i.test(t));
  assert.ok(msgs.length >= 2, 'the sweep found the messages it is about');
  for (const m of msgs) assert.match(m, /^[A-Z]/, 'a sentence starts with a capital: ' + m);
  assert.doesNotMatch(body, /no player has that username/, 'the load failure no longer claims the player does not exist');
  assert.match(body, /That player could not be loaded\. Try again\./, 'and says what happened instead');
});
