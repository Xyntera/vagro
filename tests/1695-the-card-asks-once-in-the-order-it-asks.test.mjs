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
