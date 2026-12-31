/* #1417 The returning card promised a first gem to a player who has been here before.

   Measured on the live build at 390 px: joined a marked account, stood still three seconds, reloaded. The card that came
   back was the returning card - "SEASON 1 · FREE TO PLAY", "The world is where you left it.", "Continue adventure" - and
   under the button, unchanged, "Your first gem is close by - turn around if you cannot see it." It is a first-session
   instruction, and it sat outside #ob-form, so hiding the form (#587's branch) left it standing.

   The card now hides it with the form. The hint is not lost for a player who never collected: the goal slot carries the
   collect step for whoever has not done it today (#217, #1405), and that surface knows what the player has already done,
   which this card does not.

   WHAT THIS TEST CANNOT SEE: it reads the returning branch and asserts it hides the promise. It cannot see the card render -
   that needs a reload with a saved account, which is a rig, not a unit test - and it cannot prove the goal slot really does
   carry the collect step for every player who has not collected one; that is #1405's property, tested there. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const html = readFileSync(fileURLToPath(new URL('../public/index.html', import.meta.url)), 'utf8');

test('the promise still exists and is still outside the form the branch hides', () => {
  const at = html.indexOf('id="ob-promise"');
  assert.ok(at > 0, 'the gem promise is still in the join panel');
  /* #ob-form is a div, not a form: the first </div> after it closes it, and the promise comes after that */
  const formOpen = html.lastIndexOf('id="ob-form"', at), formClose = html.indexOf('</div>', formOpen);
  assert.ok(formClose > 0 && at > formClose, 'it sits outside #ob-form, which is why hiding the form never hid it');
});

test('the returning branch hides the gem promise', () => {
  const at = app.indexOf("head.textContent = 'The world is where you left");
  assert.ok(at > 0, 'the returning card branch exists');
  const branch = app.slice(at, at + 1600);
  assert.match(branch, /\$\('ob-promise'\)/, 'the branch reaches the promise element');
  assert.match(branch, /promise\.hidden = true/, 'and hides it');
  assert.match(branch, /\$\('ob-join'\)\.textContent = 'Continue adventure'/, 'in the same branch that relabels the button');
});

test('the new-player card keeps it', () => {
  /* the promise is written in the markup and nothing else removes it, so a first-timer still sees it */
  const removals = (app.match(/ob-promise/g) || []).length;
  assert.equal(removals, 1, 'exactly one place in the client touches the promise');
  /* #1583g THE SENTENCE MOVED WITH THE LOCATOR. The gem promise told a player to turn around to find a gem, which is the arrow in
     words, and he asked for the arrow gone twice. The property this test owns is that a first-timer still gets a promise line at all
     and that only one place in the client touches it, so it asserts the promise is present rather than pinning the old words. */
  assert.ok(/id="ob-promise">[^<]+</.test(html), 'a first-timer still reads a promise under the button');
});
