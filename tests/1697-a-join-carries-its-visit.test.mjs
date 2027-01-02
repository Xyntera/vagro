/* #1698 THE JOIN THAT NEVER SAID WHICH CARD VIEW IT CAME FROM.

   #1424y put one id per page load in sessionStorage, sent it on the card-view beacon (?v=<id>), and made the server write it to
   funnel_sessions.visit_id on a join. The recovery join sends it. The card's own join did not - so every join a real player
   makes wrote visit_id null, and the largest drop in the funnel (how many people reach the card and leave without pressing Play)
   was still uncomputable, three weeks after the id was added to make it computable.

   Measured on production before this change: 176 distinct card views since 1 Jan, 183 funnel rows, 0 with a visit id.

   This pins the property, not the expression: the payload the card's join posts carries the stored visit id, and the server
   writes what it is given rather than inventing one. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('the card join posts the visit id the card view wrote', () => {
  const join = bodyOf(app, 'async function join(name, districtId) {');
  assert.ok(join.length > 200, 'the join function is still where this reads it');
  assert.match(join, /sessionStorage\.getItem\('lk\.visit'\)/, 'the join reads the id the card view stored');
  assert.match(join, /JSON\.stringify\(\{ visit: visitId,/, 'and it is in the body the join posts, not only in a variable');
  /* #1700 THE MUTATION THIS PIN MISSED. `return ('' && sessionStorage.getItem('lk.visit')) || ''` keeps both quoted fragments
     and sends nothing: the pin was green with the id neutralised. A value built through a short-circuit can be zeroed without
     touching the text a quote-shaped pin looks at. */
  assert.ok(!/(['"]{2}|0|false)\s*&&/.test(join), 'the visit id is not built with a short-circuit that can zero it');
});

test('the id the card view writes is the id the join reads', () => {
  /* one storage key, one name: the beacon and the join are useless to each other if they disagree */
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /sessionStorage\.setItem\('lk\.visit', visit\)/, 'the card view mints and stores lk.visit');
  assert.match(html, /fetch\('\/api\/join-view' \+ \(visit \? '\?v=' \+ encodeURIComponent\(visit\) : ''\)/, 'and sends that same id on the view');
});

test('the server writes the visit id it is given, and null when it is given none', () => {
  /* #1699 the join handler parses its own body into `body` and never sets req.body, so reading req.body here returned null on
     every join ever made - the second half of the same broken tie. The property is that the row gets the id the request carried. */
  assert.match(server, /funnelInsert\(player\.id, SID_OF\(req\), player\.city \|\| null, \(body && body\.visit\) \|\| null\)/,
    'a join carries the parsed body visit id into the row, and a missing one is null rather than a made-up id');
  assert.ok(!/req\.body && req\.body\.visit/.test(server), 'and nothing reads the visit id off req.body, which this handler never sets');
  const ins = bodyOf(server, 'async funnelInsert(playerId, sid, city, visit) {');
  assert.match(ins, /visit_id/, 'the insert names the column');
  assert.match(ins, /\$4|visit \|\| null/, 'and it writes the value it was given');
});
