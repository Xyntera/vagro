/* #350 two holes in the #349 seeding, both small and both measured from the code rather than the payload:
   (1) nothing re-ran the player read on reconnect, so a returning player who opened the game offline - or whose five resync
       attempts all missed - kept an empty passport and was told to stamp a spire they had already stamped until they opened the
       board or collected. The online handler re-ran pollWorld and ping, and ping carries drop and position flags, not the player.
   (2) the stamped city list went out on the unauthenticated GET /players/:id, next to wallet and walletVerified - which the same
       comment already strips because the leaderboard publishes player ids.
   This test fails on the shipped build: no resync on reconnect, and stamped is not stripped. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

assert.ok(app.includes("pollWorld(); ping(); /* #350 a returning player who opens the game offline"),
  'the reconnect path is where the fix goes');
assert.ok(app.includes('try { resyncPointsRetry(); } catch (e) { /* the next online event or the board will retry */ }'),
  'reconnecting re-runs the player read, which is what seeds the passport');
assert.ok(server.includes('delete pub.wallet; delete pub.walletVerified; delete pub.stamped;'),
  'the stamped list is stripped with the wallet on the unauthenticated read');
/* and it stays on the authenticated read, which is the one that seeds the passport */
assert.ok(server.includes('const pub = Object.assign(publicPlayer(player), { stampsEver, stamped });'),
  'the authenticated response still carries it');
console.log('stamped list: offline seed and anon strip: ok');
