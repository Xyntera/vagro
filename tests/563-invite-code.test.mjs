/* #563 `ref:` means one thing: an invite code, six characters of A-Z0-9, which is what the invite link carries in ?invite=.
   Before this, the client sent the inviter's player id in the invite slot, so every real invite row read ref:p_<id> and a
   funnel could not tell a code from a player id. Anything else a client tags with goes under tag:. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { referrerOf } = require('../join-referrer.js');

test('an invite code is recorded, in upper case, and nothing else is', () => {
  assert.equal(referrerOf({}, { invite: '8wqjhc' }, '/join'), 'ref:8WQJHC');
  assert.equal(referrerOf({}, { invite: 'p_932a3d0367f56b5a75' }, '/join'), 'none', 'a player id is not an invite');
  assert.equal(referrerOf({}, { invite: 'toolongcode' }, '/join'), 'none', 'a seven-character word is not an invite');
});

test('a client tag is visibly a tag, not an invite', () => {
  assert.equal(referrerOf({}, { ref: 'insta-post' }, '/join'), 'tag:insta-post');
  assert.equal(referrerOf({}, {}, '/join?ref=insta-post'), 'tag:insta-post');
  assert.equal(referrerOf({}, {}, '/join?ref=8WQJHC'), 'ref:8WQJHC');
});

test('the client sends the code from ?invite=, not the player id from ?ref=', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /qs\.get\('invite'\)/, 'the code is read from the invite parameter');
  assert.ok(!/invite: _inviteRef/.test(app), 'the ref slot is no longer sent as an invite');
  assert.match(app, /invite: _inviteLinkCode \|\| ''/, 'the join sends the link code');
});

test('a card link clears the sticky invite code, so a failed card cannot credit someone else', () => {
  /* the code slot is sticky for the tab, and a card that fails the gate falls through to the invite - so the card branch has
     to clear it in the same step it clears the ref slot */
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const i = app.indexOf("if (cv) { _cardRef = cv; _inviteRef = '';");
  assert.ok(i > 0, 'the card branch exists');
  const branch = app.slice(i, i + 900);
  assert.match(branch, /_inviteLinkCode = ''/, 'the code is cleared with the ref slot');
  assert.match(branch, /sessionStorage\.removeItem\('vagro_invitecode'\)/, 'and the stored copy goes with it');
});
