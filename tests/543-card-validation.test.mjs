/* A card id is public by design - it is in the card's own image URL and in its page HTML - so an unvalidated one lets anyone
   who has seen a card attribute a join to it. Measured before the fix: POST /join {"card":"anything-forged"} wrote
   card:anything-forged into players.referrer and arrivals.referrer for a card id that does not exist, which makes a card's
   arrival count indistinguishable from a real one in the funnel we are about to judge growth by.

   Three things pinned here: the server rejects a card that is not the shape we mint and drops one with no share_cards row; the
   landing page no longer carries the sharer; and the most recent link a player clicked is the one that counts, so an invite
   opened after a card in the same tab is not beaten by the older card. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const req = createRequire(import.meta.url);
const { referrerOf } = req('../join-referrer.js');
const server = readFileSync(fileURLToPath(new URL('../server.js', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

/* 1. the gate sits in the join handler, before the referrer is computed */
const joinAt = server.indexOf("url.pathname === '/api/join'");
assert.ok(joinAt > 0, 'the join handler is where the test thinks it is');
const refAt = server.indexOf('const referrer = referrerOf(req.headers, body, req.url)');
assert.ok(refAt > joinAt, 'the referrer is computed in the join handler');
const gate = server.slice(joinAt, refAt);
assert.match(gate, /\/\^\[A-Za-z0-9_-\]\{1,32\}\$\/\.test\(cid\)/, 'the card must match the shape we mint');
assert.match(gate, /await store\.getShareCard\(cid\)/, 'and a share_cards row must exist for it');
assert.match(gate, /body\.card = ''/, 'a rejected card is dropped, never a reason to refuse the join');

/* 2. a dropped card falls through to whatever else said where they came from */
assert.equal(referrerOf({}, { card: '' }, '/play'), 'none', 'an empty card is not an attribution');
assert.equal(referrerOf({}, { card: '', invite: 'FRIEND1' }, '/play'), 'ref:FRIEND1', 'and the invite still records');
assert.equal(referrerOf({ referer: 'https://news.example/x' }, { card: '' }, '/play'), 'host:news.example', 'and the Referer still records, as its host');

/* 3. the landing page carries the card only */
assert.ok(!server.includes("'&ref=' + encodeURIComponent(card.player_id)"), 'no sharer player id in the destination');

/* 4. the most recent link wins, in both directions, and the stale slot is cleared rather than left to win later */
const cap = app.slice(app.indexOf('function inviteRefCapture()'));
const capBody = cap.slice(0, cap.indexOf('\n}') + 2);
assert.match(capBody, /if \(cv\) \{ _cardRef = cv; _inviteRef = '';/, 'a card link clears the invite slot');
assert.match(capBody, /if \(v\) \{ _inviteRef = v; _cardRef = '';/, 'an invite link clears the card slot');
assert.match(capBody, /removeItem\('vagro_invite'\)/, 'and the stale invite is removed from storage, not only from memory');
assert.match(capBody, /removeItem\('vagro_card'\)/, 'and the stale card likewise');
console.log('543 card validation: shape + existence gated before the referrer, no sharer in the link, most recent link wins');
