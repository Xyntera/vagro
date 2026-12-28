/* #1462s THE CARD'S MARKS HAVE TO LAND, and this is the probe that says whether they did.

   The client has sent `next_thing_seen`, `next_thing_tapped` and `next_thing_go_failed` since #1462 and the route accepted only
   `offered`/`changed`/`reached`/`greeted`, so every one of them answered 400 and the client swallowed it. The card's own
   measurement - was it seen, did its button run - has never recorded a row.

   This drives the real route with the real field names on a marked rig account and fails on anything but 200. It joins over
   plain fetch rather than a browser because the route is the thing under test: a browser would add a page, a card and a clock
   between the probe and the answer.

   WHAT IT DOES NOT PROVE: that the client sends these names at a moment a player would. That is `tests/1462as`, which reads the
   client's call sites against the route's allow-list. */
import { markHeaders } from './lib/mark.mjs';

const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const TAG = 'cm' + Date.now().toString(36).slice(-6);
const problems = [];
const check = (ok, msg) => { if (!ok) problems.push(msg); console.log((ok ? 'CHECK ok   ' : 'CHECK FAIL ') + msg); };

const headers = { 'Content-Type': 'application/json', ...markHeaders('cardmark'), 'x-vagro-session': TAG };
const join = await fetch(BASE + '/api/join', { method: 'POST', headers, body: JSON.stringify({ name: 'CardMark' + TAG.slice(-4), district: 'none', adult: true, look: {}, tz: 330 }) });
const joined = await join.json().catch(() => null);
check(join.ok && joined && joined.player && joined.player.id && joined.token, 'a marked rig account joined (' + join.status + ')');
if (!join.ok || !joined || !joined.player) { console.log('PROBE FAILED 1: no account to write a mark on'); process.exit(1); }

const post = async (field, goal) => {
  const r = await fetch(BASE + '/api/players/' + encodeURIComponent(joined.player.id) + '/session-goal', {
    method: 'POST',
    headers: { ...headers, authorization: 'Bearer ' + joined.token },
    body: JSON.stringify({ field, goal }),
  });
  const body = await r.text();
  return { status: r.status, body: body.slice(0, 120) };
};

/* the day's own vocabulary, as a control: this one worked before the change and must still work after it */
const offered = await post('offered', 'collect');
check(offered.status === 200, 'the day-goal mark still lands (' + offered.status + ' ' + offered.body + ')');

for (const [field, goal] of [['next_thing_seen', 'collect'], ['next_thing_tapped', 'collect'], ['next_thing_go_failed', 'stamp']]) {
  const r = await post(field, goal);
  check(r.status === 200, field + ' is recorded rather than refused (' + r.status + ' ' + r.body + ')');
}

/* and a field nobody accepts must still be refused, so this probe cannot pass on a route that accepts everything */
const bogus = await post('next_thing_made_up', 'collect');
check(bogus.status === 400, 'an unknown field is still refused (' + bogus.status + ')');

console.log('ACCOUNT ' + joined.player.id);
if (problems.length) { console.log('PROBE FAILED ' + problems.length + ': ' + problems.join(' | ')); process.exit(1); }
console.log('DONE tag=' + TAG);
