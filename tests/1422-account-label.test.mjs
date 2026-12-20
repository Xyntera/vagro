/* #1422 The menu row was labelled "Email" and it does not open mail.

   Read on the live build at 390 in the menu's You section: Chat, Email, Invite, Voice, Profile, Sit, Ride. The button opens
   #panel-account, whose eyebrow says ACCOUNT and whose title says "Save your explorer" - it saves the explorer to an email
   address, it does not open a mailbox. "Email" among Chat and Invite reads as an action on mail, which is the one thing the
   row does not do.

   The visible label is now "Account", the word the panel itself uses. The accessible name is unchanged and still says what
   it does - "Save your explorer with email" - so a screen reader hears the purpose and a sighted player sees where the row
   leads. The two are deliberately different: the label names the destination, the name explains it.

   WHAT THIS TEST CANNOT SEE: it reads the markup. It cannot see the menu, which is the frame, and it cannot know whether
   "Account" is clearer than "Email" to a player who has never saved anything - that is a judgement call, and it is recorded
   here as one rather than as a measurement. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../public/index.html', import.meta.url)), 'utf8');

test('the account row is labelled with the word its panel uses', () => {
  const m = html.match(/<button[^>]*id="btn-account"[^>]*>([^<]*)<\/button>/);
  assert.ok(m, 'the account button exists');
  assert.equal(m[1].trim(), 'Account', 'the visible label is the panel word, not the mechanism');
  /* read to the panel's own closing tag, not a guessed window: 1400 flags slice(at, at + N) for a reason */
  const at = html.indexOf('id="panel-account"');
  const panel = html.slice(at, html.indexOf('</aside>', at));
  assert.match(panel, /ACCOUNT/, 'and the panel still calls itself ACCOUNT');
  assert.match(panel, /Save your explorer/, 'with the same purpose line');
});

test('the accessible name still says what the row does', () => {
  const m = html.match(/<button[^>]*id="btn-account"[^>]*>/);
  assert.match(m[0], /aria-label="Save your explorer with email"/, 'a screen reader hears the purpose, not just the destination');
  assert.match(m[0], /title="Save your explorer with email"/, 'and the pointer tooltip agrees');
});

test('no other control in the menu is called Account', () => {
  const count = (html.match(/>Account</g) || []).length;
  assert.equal(count, 1, 'one Account row, so the label is not ambiguous inside the menu');
});
