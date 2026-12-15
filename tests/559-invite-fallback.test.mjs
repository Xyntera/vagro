/* #559 an invite link is a thing you send someone, not a thing that only works if they are free right now. The code still
   expires in ten minutes (it is the teleport), but the link carries the inviter's player id, so an expired code lands the
   stranger in the city their friend was in instead of showing them a refusal. This pins the behaviour and the copy. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('an expired invite falls back to the inviter\'s city, and to the hub, never to a refusal', () => {
  assert.match(app, /async function inviteFallback\(\)/, 'the fallback exists');
  assert.match(app, /Their invite has expired, but here is where they were\./, 'the one line a stranger reads when the code is gone');
  assert.match(app, /That invite has expired\. You are in the hub\./, 'and the line when the inviter cannot be placed');
  assert.match(app, /if \(!ok\) \{ const pn = \$\(\'invite-panel\'\); if \(pn\) pn\.hidden = true; await inviteFallback\(\); \}/, 'an expired code goes to the fallback, not to the error panel');
});

test('the share text does not tell the player the link itself expires', () => {
  assert.ok(!app.includes('This invite lasts 10 minutes'), 'the ten-minute claim is back in the share text');
  assert.match(app, /text: 'Join me in Vagro\.', url: _inviteLink/, 'the share text is the ask, not the expiry');
});
