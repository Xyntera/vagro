/* A stranger who arrives from a share card has to be attributable to the card, the way an invite link is.

   #545 measured first: the card landing page unfurled correctly but sent the visitor to /play?city=...&at=... with no
   identity at all, so a card arrival was indistinguishable from someone typing the address. The landing page now carries the
   sharer in ref and the card in card, the join sends both, and join-referrer ranks a card with an invite - a deliberate act
   by the person who shared it, above the accidental Referer header - writing `card:<id>` into the same column an invite
   writes `ref:<code>` into, so one funnel query reads both and the prefix says which door they came through.

   Also pinned here: the page no longer carries a meta refresh. A crawler that follows one lands on /play and unfurls the
   game's generic tags instead of the card, which is the whole reason the page exists. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const req = createRequire(import.meta.url);
const { referrerOf } = req('../join-referrer.js');
const server = readFileSync(fileURLToPath(new URL('../server.js', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

/* 1. precedence: an invite is a deliberate act, a card is the same kind of act, the Referer header is an accident */
assert.equal(referrerOf({}, { invite: 'FRIEND1', card: 'CARD9' }, '/play'), 'ref:FRIEND1', 'an invite still outranks a card');
assert.equal(referrerOf({ referer: 'https://news.example/x' }, { card: 'CARD9' }, '/play'), 'card:CARD9', 'a card outranks an accidental Referer');
assert.equal(referrerOf({}, { card: 'CARD9' }, '/play'), 'card:CARD9', 'and is recorded on its own');
assert.equal(referrerOf({ referer: 'https://news.example/x' }, {}, '/play'), 'https://news.example/x', 'a bare Referer still records as itself');
assert.equal(referrerOf({}, {}, '/play'), 'none', 'and absence is still a fact');

/* 2. the landing page hands both through, and has no meta refresh */
assert.match(server, /'&ref=' \+ encodeURIComponent\(card\.player_id\)/, 'the destination carries the sharer');
assert.match(server, /'&card=' \+ encodeURIComponent\(card\.id\)/, 'and the card id');
assert.ok(!server.includes('http-equiv="refresh"'), 'the card page does not redirect a crawler away from its own tags');

/* 3. the client captures the card and sends it with the join, on both join paths */
assert.match(app, /sessionStorage\.setItem\('vagro_card'/, 'the card id survives a reload between landing and joining');
assert.equal((app.match(/card: _cardRef \|\| ''/g) || []).length, 2, 'both join paths send it');
console.log('541 card attribution: precedence holds, the page carries ref+card, no meta refresh, both joins send the card');
