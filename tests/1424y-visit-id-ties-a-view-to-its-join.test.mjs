/* #1424y one id per page load, so the largest drop in the funnel can be counted at all.

   A card view was a row in join_views and a join was a row in funnel_sessions, in different units, with nothing between them. So the
   one number that describes the biggest drop - how many people reach the join card and leave without pressing Play - could not be
   computed by anyone, and the todo has carried that gap for days. The id lives in sessionStorage (a reload is a new visit), rides the
   card view in the query string and the join in its body, and is stored on both rows. Fails on c87fb450, where neither row carries it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* the client makes exactly one id per page load and keeps it for the visit */
assert.match(html, /sessionStorage\.getItem\('lk\.visit'\)/, 'the visit id is read from sessionStorage, so a reload starts a new visit');
assert.match(html, /sessionStorage\.setItem\('lk\.visit', visit\)/, 'and minted once if it is not there');
assert.match(html, /fetch\('\/api\/join-view' \+ \(visit \? '\?v=' \+ encodeURIComponent\(visit\) : ''\)/, 'the card view carries it in the query string');

/* and the join carries the same id, so the two rows can be joined */
assert.match(app, /visit: \(\(\) => \{ try \{ return sessionStorage\.getItem\('lk\.visit'\) \|\| ''; \} catch \(e\) \{ return ''; \} \}\)\(\)/, 'the join body carries the same id');

/* the server stores it on both rows and reads it from both requests */
assert.match(server, /ALTER TABLE join_views ADD COLUMN IF NOT EXISTS visit_id text/, 'join_views has a visit id');
assert.match(server, /ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS visit_id text/, 'and so does the session row');
/* #1693 the property, not the column list: the view writes the visit id wherever else it writes. A pin on the exact list broke
   when a column was added, which is a pin that fails an honest change. */
assert.match(server, /INSERT INTO join_views \([^)]*visit_id[^)]*\)/, 'the card view writes it');
assert.match(server, /INSERT INTO funnel_sessions \(session_id, player_id, city, previous_session_exists, visit_id\)/, 'and so does the join');
assert.match(server, /url\.searchParams\.get\('v'\)/, 'the card-view route reads it from the query string');
/* #1699 THE PIN THAT LOCKED THE BUG IN. This line used to match `(req.body && req.body.visit) || null` - the expression as it
   was written, which was the defect: the join handler parses its own body and never sets req.body, so that read null on every
   join ever made. A pin on the expression someone wrote fails an honest fix and passes a broken one. It now asks the property:
   the id the request carried reaches the row, and nothing reads it off a body the handler does not set. */
assert.match(server, /funnelInsert\(player\.id, SID_OF\(req\), player\.city \|\| null, \(body && body\.visit\) \|\| null\)/,
  'the join passes the visit id it parsed from the request body');
assert.ok(!/req\.body && req\.body\.visit/.test(server), 'and nothing reads the visit id off req.body, which this handler never sets');
assert.match(server, /CREATE INDEX IF NOT EXISTS funnel_sessions_visit ON funnel_sessions \(visit_id\)/, 'indexed, because the join-rate query is the whole point');

console.log('visit id: one per page load, on the card view and on its join');
