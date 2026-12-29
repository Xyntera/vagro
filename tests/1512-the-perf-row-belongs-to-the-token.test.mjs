import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const appRaw = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
/* comments are stripped first: the fix's own comment quotes the dead reference to explain it, and a grep that cannot tell code
   from the note about the code would fail on its own explanation. */
const app = appRaw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* #1512 These are WIRING assertions, not behaviour: they pin the two lines that make a perf row attributable, because both were
   wrong in a way no reader could see - the client read a property nothing sets, and the route recorded the id a body typed. The
   behaviour is proven by playing once after the deploy and reading the row's player_id. */

test('#1512 the client sends the id it actually holds, with the token that proves it', () => {
  assert.ok(!/state\.player\b/.test(app), 'state.player is never assigned in app.js, so reading it is a null by construction');
  assert.match(app, /playerId: \(state\.account && state\.account\.playerId\) \|\| null/);
  assert.match(app, /headers\.authorization = 'Bearer ' \+ state\.account\.token/);
  const start = app.indexOf('function perfReport(why)');
  const perfFn = app.slice(start, app.indexOf('function perfTick(', start));
  assert.ok(start > 0 && perfFn.length > 200, 'perfReport not found');
  assert.ok(!/sendBeacon/.test(perfFn), 'sendBeacon cannot carry the bearer header, so a beacon report can never be attributed');
  assert.match(perfFn, /keepalive: true/, 'the report must still survive the pagehide it is sent on');
});

test('#1512 the server attributes a perf row only to a player the token proves', () => {
  /* the route is bounded by the NEXT route, not by a guessed length: #1400 bans a fixed window, and a window that is right today
     silently starts reading the route below it the day this one grows. */
  const i = server.indexOf("url.pathname === '/api/perf'");
  assert.ok(i > 0, 'perf route not found');
  const nextRoute = server.indexOf("\n  if (req.method === ", i);
  assert.ok(nextRoute > i, 'the route after the perf route was not found, so the route cannot be bounded');
  const route = server.slice(i, nextRoute);
  assert.match(route, /store\.playerByToken\(req\.headers\.authorization\)/, 'the route must resolve the owner from the bearer token');
  assert.ok(!/body\.playerId/.test(route), 'the body id must not be consulted at all');
  assert.match(route, /playerId: authedId/, 'the row must carry the verified id, not the body id');
  assert.ok(route.indexOf('playerByToken') < route.indexOf('playerId: authedId'), 'the lookup must come before the attribution');
  assert.ok(!/playerId: who \|\| null/.test(route), 'the body id must never reach the row on its own');
});
