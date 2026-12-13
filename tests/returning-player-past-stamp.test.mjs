/* #349 a returning player was told to walk to a spire they had already stamped, and a re-stamp pays nothing (#380). Measured on the
   live domain: session 1 stamped Elysium Hub, session 2 resumed the same account and the chip read "Stamp · Elysium Spire · 9 m"
   with the mission step still 'stamp'. The passport was session-only, so the client could not know. The login payload now carries
   the stamped cities and the client seeds the session passport from it.
   This test fails on the shipped build: the payload has the count only. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

assert.ok(server.includes('async stampedCities(playerId) { const r = await pool.query(\'SELECT city FROM stamps WHERE player_id=$1\', [playerId]); return r.rows.map(x => x.city); }'),
  'the store can name the stamped cities');
assert.ok(server.includes('let stamped = []; try { stamped = await store.stampedCities(player.id); } catch { /* the list never blocks a login */ }'),
  'the login reads them and never fails on them');
assert.ok(server.includes('Object.assign(publicPlayer(player), { stampsEver, stamped })'), 'the payload carries them');
/* the client seeds the session passport, without overwriting a city it already has */
assert.ok(app.includes('function seedPassport(p) { try { if (p && Array.isArray(p.stamped)) { state._passport = state._passport || {}; for (const c of p.stamped) if (c && !state._passport[c]) state._passport[c] = 1; } }'),
  'the client seeds the passport from the payload, in one helper');
assert.equal((app.match(/seedPassport\(r\.player\);/g) || []).length, 4, 'and every login path calls it: rejoin, join, email verify, email sign-in');
assert.ok(app.includes('seedPassport(me.player); /* #349 the resumed session never calls /join'),
  'the resumed session seeds it from the read it actually makes: a returning profile made no join request at all');
/* and the mission step reads that passport, which is the whole point */
assert.ok(app.includes("if (!(state._passport && state._passport[state.city])) return 'stamp';"),
  'the stamp step is skipped for a city the passport already has');
/* the dev store answers the call */
assert.ok(server.includes('async stampedCities() { return []; }'), 'the json-file dev store answers it');
console.log('returning player past stamp: ok');
