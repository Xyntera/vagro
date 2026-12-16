/* "The world is where you left it." is a claim, and a saved id is not proof of it.

   Measured on the live build: a saved account id that the server no longer knows still showed the returning card, and the
   Continue tap then started a brand-new explorer - the world was not where they left it, it was gone. The resume path
   already knows the difference (a 404 on the player read mints a new explorer), so the card waits for that same answer:
   /players/<saved id> returning that same player. A 404, an error or the timeout leaves the new-player card alone.
   */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

const ANCHOR = '/* #587 the returning card is a claim';
/* the block this change replaced, so the assertions fail on the claim itself rather than on a missing comment */
const OLD_ANCHOR = 'const saved = loadAccount()?.playerId;';
function block() {
  let i = app.indexOf(ANCHOR);
  if (i < 0) i = app.indexOf(OLD_ANCHOR);
  assert.ok(i > 0, 'the returning-card gate exists');
  let j = app.indexOf('})(); }', i);
  if (j < 0) j = app.indexOf('if (saved) {', i) + 900; /* the old shape is one plain if block */
  assert.ok(j > i, 'the gate is one block');
  return app.slice(i, j);
}

test('the returning copy is set only after the saved player answers as that same player', () => {
  const b = block();
  const readAt = b.indexOf("fetch('/api/players/' + encodeURIComponent(acc.playerId)");
  const claimAt = b.indexOf("head.textContent = 'The world is where you left\\u00a0it.'");
  assert.ok(readAt > 0, 'the gate reads the saved player');
  assert.ok(claimAt > readAt, 'the claim comes after the read, never before it');
  assert.match(b, /resumable = !!\(j && j\.player && j\.player\.id === acc\.playerId\)/, 'the answer has to be that same player, not any 200');
  assert.match(b, /if \(!resumable\) return;/, 'and a failed read leaves the card as the new-player card');
});

test('the read is bounded, so a slow server cannot hold the first screen open', () => {
  const b = block();
  assert.match(b, /AbortController/, 'the read can be aborted');
  assert.match(b, /setTimeout\(\(\) => \{ try \{ ctl\.abort\(\); \} catch \(e\) \{\} \}, 1500\)/, 'with a 1.5 s bound');
  assert.match(b, /catch \(e\) \{ resumable = false; \}/, 'and an aborted or failed read counts as not resumable');
});

test('the card swap itself is unchanged, so a proven player sees exactly what they saw before', () => {
  const b = block();
  assert.match(b, /if \(sub\) sub\.hidden = true;/, 'the subtitle still goes');
  assert.match(b, /const form = \$\('ob-form'\); if \(form\) form\.hidden = true;/, 'the name form still goes');
  assert.match(b, /\$\('ob-join'\)\.textContent = 'Continue adventure';/, 'and the button still says Continue adventure');
});

test('nothing sets that copy anywhere else, including for a player with no save at all', () => {
  const i = app.indexOf(ANCHOR);
  assert.ok(!/head\.textContent = 'The world is where you left/.test(app.slice(0, i)), 'no earlier line sets the copy');
  const after = app.slice(app.indexOf('})(); }', i));
  assert.ok(!/head\.textContent = 'The world is where you left/.test(after), 'and no later line sets it either');
  assert.ok(!/const saved = loadAccount\(\)\?\.playerId;\s*\n\s*if \(saved\) \{/.test(app), 'the old saved-id gate is gone: it claimed without proof');
});
