/* A stranger who arrives from a share card has to be attributable to the card, the way an invite link is.

   #545 measured first: the card landing page unfurled correctly but sent the visitor to /play?city=...&at=... with no
   identity at all, so a card arrival was indistinguishable from someone typing the address. The landing page now carries the
   sharer in ref and the card in card, the join sends both, and join-referrer writes `card:<id>` into the same column an
   invite writes `ref:<code>` into, so one funnel query reads both and the prefix says which door they came through.

   The card outranks the invite on purpose: the card page carries both values, and the client stores its ref in the invite
   slot, so an invite-first order made the card branch unreachable. A live rig arrival recorded `ref:p_52c...` that way,
   which is exactly the invite shape this change exists to tell apart.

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

/* 1. precedence: a card is a deliberate act and outranks an invite, because the card page carries both values and the
   client stores its ref in the invite slot; both outrank the Referer header, which is an accident */
assert.equal(referrerOf({}, { invite: 'p_52c757a8b36663bb8f', card: 'CARD9' }, '/play'), 'card:CARD9', 'a card outranks the invite it travels with');
assert.equal(referrerOf({}, { invite: 'FRIEND1' }, '/play'), 'ref:FRIEND1', 'an invite on its own still records as an invite');
assert.equal(referrerOf({ referer: 'https://news.example/x' }, { card: 'CARD9' }, '/play'), 'card:CARD9', 'a card outranks an accidental Referer');
assert.equal(referrerOf({}, { card: 'CARD9' }, '/play'), 'card:CARD9', 'and is recorded on its own');
assert.equal(referrerOf({ referer: 'https://news.example/x' }, {}, '/play'), 'host:news.example', 'a bare Referer records as the site it came from, not the URL');
assert.equal(referrerOf({}, {}, '/play'), 'none', 'and absence is still a fact');

/* 2. the landing page hands the card through, and has no meta refresh. #548 the sharer is no longer passed: share_cards.player_id
   resolves it in one hop, and a player id in the invite slot kept a malformed invite shape reachable. */
assert.ok(!server.includes("'&ref=' + encodeURIComponent(card.player_id)"), 'the destination no longer carries the sharer');
assert.match(server, /'&card=' \+ encodeURIComponent\(card\.id\)/, 'and does carry the card id');
assert.ok(!server.includes('http-equiv="refresh"'), 'the card page does not redirect a crawler away from its own tags');

/* 3. the client captures the card and sends it with the join, on both join paths */
assert.match(app, /sessionStorage\.setItem\('vagro_card'/, 'the card id survives a reload between landing and joining');
assert.equal((app.match(/card: _cardRef \|\| ''/g) || []).length, 2, 'both join paths send it');
console.log('541 card attribution: precedence holds, the page carries ref+card, no meta refresh, both joins send the card');
