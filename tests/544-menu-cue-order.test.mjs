/* The menu is the loudest control in the game and it was playing two tones at once on open.

   #548 measured: setMobileMenu(open) fired sfxPanel(open) and then, on open, called setPanel('none'), which fires its own close
   tone. The direction-blind debounce used to drop the second call; the per-direction debounce shipped in #543 let it through,
   because the direction differs. So one tap on the menu made two oscillators at the same instant and the last one said "closed".

   The fix is order plus quiet: the programmatic reset is silent, and the menu's own tone fires after it, so a gesture ends on
   the tone it means. Pinned here so neither half can quietly revert. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const bodyOf = (needle) => {
  const at = src.indexOf(needle);
  assert.ok(at > 0, needle + ' exists');
  const next = src.slice(at + needle.length).search(/^\s{2}\};?$/m);
  return src.slice(at, next < 0 ? at + 2000 : at + needle.length + next);
};

const menu = bodyOf('const setMobileMenu = open => {');
const reset = menu.indexOf("setPanel('none', true)");
const cue = menu.indexOf('sfxPanel(open)');
assert.ok(reset > 0, 'the menu still resets the open panel on open');
assert.ok(cue > reset, 'the menu tone fires after the reset, so the gesture ends on the tone it means');
assert.equal((menu.match(/sfxPanel\(/g) || []).length, 1, 'and the menu fires exactly one tone per gesture');

assert.match(src, /function setPanel\(p, quiet\)/, 'setPanel takes a quiet flag for a programmatic reset');
assert.match(src, /if \(!quiet\) \{ try \{ sfxPanel\(state\.panel !== 'none'\); \} catch \(e\) \{\} \}/, 'and stays silent when it is set');
console.log('544 menu cue: one tone per gesture, fired after the silent reset');
