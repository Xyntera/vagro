/* #1424j the pre-Play event: how many people reached the join card and left without pressing Play.

   funnel_sessions cannot hold this. player_id is NOT NULL there and a player who never pressed Play has no player row, so the
   largest drop in the funnel - card seen, Play not pressed - had no record at all: every number the funnel can produce starts
   after Play.

   THE CHANGE: one row per page load that displayed the card. The client fires it from revealCard(), the single function that
   knows the card reached a screen; the server stores it in join_views with the user agent, the referrer, a hashed address and a
   rig flag, so a rig or QA client is recorded rather than refused and the filter lives in the data.

   WHAT THIS TEST CANNOT SEE: it reads the source. That a real browser reaches the route, and that a bounced player's row
   lands, is a rig reading - load the page, do not join, and read the newest row. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('the client fires the event from the one place that knows the card is on screen', () => {
  const at = html.indexOf('function revealCard(');
  assert.ok(at > 0, 'revealCard is where this test reads it');
  const block = html.slice(at, html.indexOf('obEl.hidden=false', at) + 20); /* bounded by the next anchor, never a guessed length */
  assert.match(block, /fetch\('\/api\/join-view'[^,]*,\s*\{ method: 'POST', keepalive: true \}\)/, 'one fire-and-forget post, keepalive so a bounce still sends it');
  assert.ok(block.indexOf('/api/join-view') < block.indexOf('obEl.hidden=false'), 'and it fires as the card is revealed, not before');
});

test('the server has a door for it, and a table that can hold a player with no player row', () => {
  assert.match(server, /url\.pathname === '\/api\/join-view'/, 'the route exists');
  assert.match(server, /CREATE TABLE IF NOT EXISTS join_views/, 'and a table of its own, because funnel_sessions needs a player');
  assert.match(server, /join_views \(id bigserial primary key, at timestamptz not null default now\(\), ua text, referrer text, rig boolean not null default false, ip_hash text\)/, 'with the rig flag in the data rather than in a query someone has to remember');
});

test('a rig is recorded, not refused, and the write is rate limited', () => {
  assert.match(server, /markerFor\(req\.headers\['x-vagro-test'\], vUa, req\.headers\['x-vagro-rig-key'\], process\.env\.VAGRO_RIG_KEY\)\.isTest/, 'the same rig proof the join uses');
  assert.match(server, /recordJoinView\(vUa, req\.headers\.referer \|\| '', vMarked, clientIp\(req\), /, 'recorded with the flag rather than dropped');
  assert.match(server, /bucket\(joinViewMap, clientIp\(req\), Date\.now\(\), 20, 120\)/, 'and per-address limited, so it cannot be used to write rows in bulk');
});
