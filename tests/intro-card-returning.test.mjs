/* #351, moved to the one-card flow by #383. #351 said a returning player must not be pitched the new-player paragraph:
   "A little world. A bigger adventure. Discover places around the world. Find a story, try a new look, or take a ride. No
   account needed." - shown to someone who has an account, on their second day. The intro card that carried that rule is
   gone; the same branch now decides what the join panel is. The claim is unchanged: a saved account gets one line about
   themselves, no form, one button, and a new player reads the card exactly as it is marked up.
   This test fails on the shipped two-card build, where the panel is the same for everyone. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* the change itself: there is one card, and it is the join panel, not the intro screen */
assert.ok(!html.includes('id="intro"'), 'the intro card is gone from the markup');
assert.ok(html.includes('id="onboard"'), 'and the join panel is the card');
/* the branch is inside the join setup, and it is keyed on a saved account the server still answers for: #587 replaced the
   bare saved-id test, because a stale id showed the returning line and then started a fresh explorer */
assert.ok(app.includes('{ const acc = loadAccount();'), 'the panel is decided by whether an account is saved');
assert.ok(app.includes("fetch('/api/players/' + encodeURIComponent(acc.playerId)"), 'and by the server answering for that same player');
/* a saved account gets one line, and it is about them */
assert.ok(app.includes("if (head) head.textContent = 'The world is where you left\\u00a0it.';"),
  'a returning player gets one line instead of the pitch');
assert.ok(app.includes('if (sub) sub.hidden = true;'), 'and the pitch line is hidden');
/* the form, the sign-in row and the disabled button are the new-player card, so a returning player loses all three */
assert.ok(app.includes("const form = $('ob-form'); if (form) form.hidden = true;"), 'the name box and country picker are gone for a returning player');
assert.ok(app.includes("const auth = $('ob-auth'); if (auth) auth.hidden = true;"), 'and so is the sign-in row');
assert.ok(app.includes("$('ob-join').textContent = 'Continue adventure';"), 'one button, and it says continue rather than play');
assert.ok(app.includes("$('ob-join').disabled = false;"), 'the button is live without a name or an 18+ tick');
/* a new player is untouched: the card as marked up, with the promise line still under the button */
assert.ok(html.includes('<h1 class="lk-h1">Walk into the world.</h1>'), 'the words a new player reads are unchanged in the markup');
assert.ok(html.includes('<p class="lk-sub">Thirty-seven cities. No account. This browser remembers you.</p>'),
  'including the line under the head');
/* #1401 the words changed because the old ones were not true - the first gem is behind the spawn in two of three measured
   cities. What this line owns is that a new player still gets a promise line under the button. */
assert.ok(html.includes('<p class="lk-note" id="ob-promise">Your first gem is close by - turn around if you cannot see it.</p>'),
  'and the gem promise line stays, with copy the world can keep');
/* the card is cosmetic: a failure in the copy cannot touch the load */
assert.ok(app.includes('/* the card is cosmetic: the load never depends on this */'), 'and a failure in the copy cannot touch the load');
/* the break is after "you", not after "left": a phone at 390px wraps the line, and "it." alone on the second line reads as a widow */
assert.ok(app.includes('The world is where you left\\u00a0it.'), 'a non-breaking space keeps "left it." together');
/* the card's own swap has no timer around it. #587 added one timer in this block, and it bounds the player READ (1.5 s,
   aborted on timeout) rather than the card: the copy is applied in the same turn the read answers, and a read that does not
   answer leaves the new-player card alone. */
assert.ok(!/(setTimeout|setInterval)\([\s\S]{0,80}ob-join/.test(app), 'no timer was added around the card itself');
assert.ok(app.includes('}, 1500)'), 'the one timer in the block bounds the read');
/* #383 the label the app sets must survive the boot script's hand-over. handOver() used to restore the button's markup
   label whenever it differed from the one captured at boot, which silently put "Play" back over "Continue adventure"
   for a returning player - the source still read correctly, and only the screen was wrong. It may undo its own
   placeholder and nothing else. */
assert.ok(html.includes("joinBtn.textContent === 'Starting...'") && html.includes('joinBtn.textContent=joinText'),
  'the boot hand-over only undoes its own Starting placeholder, never a label the app set');
assert.ok(!/joinBtn\.textContent !== joinText/.test(html), 'and never on a difference alone');
console.log('join card for a returning player: ok');
