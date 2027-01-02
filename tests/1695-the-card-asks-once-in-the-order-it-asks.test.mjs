/* #1695 THE JOIN CARD'S ORDER AND ITS ONE JOB.

   Read on 2 Jan with the card on screen. Two things were plainly wrong on inspection and neither needed a rate to see:

   1. The optional country picker was the second element on the card, above the consent line and the name box - a bordered
      control that opens a settings panel, ahead of the two controls the Play button is waiting for. The card's job is one
      decision; the optional thing belongs after the required ones.
   2. The card stated "no sign-in needed" three times: the sub line, the divider above Wallet/Email, and a closing note that
      repeated both. The closing note's only unique fact was what voice does with the microphone, so that is what it keeps.

   This pins the order and the single statement, not the sentences: the required controls come before the optional one inside
   #ob-form (so the returning-player branch, which hides #ob-form, still hides the picker), and the closing note still carries
   the microphone fact it is the only place for. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const form = html.slice(html.indexOf('<div id="ob-form">'), html.indexOf('<p class="lk-join-note"'));

test('the name box and the consent line come before the optional picker, inside the form', () => {
  assert.ok(form.length > 200, 'the form block is still where this reads it');
  const name = form.indexOf('id="ob-name"');
  const consent = form.indexOf('id="ob-adult"');
  const picker = form.indexOf('id="ob-district"');
  assert.ok(name > 0 && consent > 0 && picker > 0, 'all three controls are inside #ob-form, which is what a returning player hides');
  assert.ok(name < picker && consent < picker, 'the optional country picker is after both controls Play waits for');
  assert.ok(name < consent, 'the name comes before the consent line: the field you type in, then the box you tick');
});

test('the card says it needs no sign-in once, and still says what voice does', () => {
  assert.equal(html.match(/No account needed/g).length, 1, 'the promise is made once');
  const notes = [...html.matchAll(/<p class="lk-note">([^<]*)<\/p>/g)].map(m => m[1]).join(' ');
  assert.ok(!/signing in is only for/i.test(notes), 'the closing note no longer repeats what the divider above the buttons says');
  assert.ok(/microphone off/.test(notes), 'and it keeps the one fact only it carried: voice starts with the mic off');
});

test('the card asks for a tick it can honour, and says what the game is', () => {
  /* #1696 the consent line asked a stranger to agree to "the terms of this demo" and the site serves no terms page: /terms is
     not a route and the only page of that kind is /credits, which is art credits. A consent sentence that points at a document
     nobody can read is a false promise, and the fix is to stop making it, not to write a legal page for someone else's product. */
  assert.ok(!/agree to the terms/i.test(html), 'the card no longer claims agreement to a document the site does not serve');
  assert.match(html, /I confirm I am 18 or older\./, 'and keeps the confirmation it can actually record');
  /* the card named no activity: the only concrete nouns were Art credits, Wallet and Email. One line, the game's own words. */
  const act = html.slice(html.indexOf('id="ob-activity"'), html.indexOf('</p>', html.indexOf('id="ob-activity"')));
  assert.ok(/stamp landmarks/i.test(act) && /pick things up/i.test(act) && /travel between cities/i.test(act),
    'the activity line names the three things a player does, in the words the game already uses');
  assert.ok(!/[!]/.test(act), 'and it is not a trailer');
  /* a returning player gets the one line about their own world, not the pitch */
  assert.match(app, /const activity = \$\('ob-activity'\); if \(activity\) activity\.hidden = true;/,
    'the returning branch hides the activity line, the same way it hides the promise under the button');
  /* #1700 THE MUTATION THIS PIN MISSED. Appending `activity.hidden = false;` after the line left the quote intact and put the
     pitch back on a returning player's card. What matters is the last write in that branch, not that the line exists. */
  assert.ok(!/ob-activity'\)[^\n]*hidden = false/.test(app), 'and nothing in that branch puts it back');
});
