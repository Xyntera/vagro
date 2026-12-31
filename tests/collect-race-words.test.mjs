/* #331/#332 a collect that lost a race (409) made the gem disappear with no words while the optimistic toast had already
   congratulated the player. The first fix replaced the 'collect' slot unconditionally, which on a walk with a pickup every
   few hundred ms meant the correction landed on a DIFFERENT pickup's praise: measured at 150 ms polling, the Spark praise at
   1534 ms, the correction at 1661 ms, the next pickup at 1979 ms. Main's rule: replace its own line or say nothing.
   This test fails on the build that shipped #331 (unconditional replace) and on the build before it (no words at all). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the words this pickup put in the slot are kept per pickup, not per session */
assert.ok(app.includes("const praiseText = pending ? null : ('+' + p.type.points + ' points · ' + itemLabel(p.type));"),
  'each pickup remembers the exact line it pushed');
assert.ok(app.includes("pushToast(praiseText, 'collect');"), 'and pushes exactly that line');
/* the correction reads the slot and only speaks when its own line is still there */
assert.ok(app.includes("const tel = p.slot == null ? null : document.querySelector('#toasts .lk-toast[data-key=\"collect\"]');"),
  'the optimistic line is stamped with the pickup it belongs to');
assert.ok(app.includes("if (tel) tel.dataset.slot = String(p.slot); }"), 'the stamp is the slot id, not the words');
assert.ok(app.includes("const tslot = p.slot == null ? null : document.querySelector('#toasts .lk-toast[data-key=\"collect\"]');"),
  'the 409 looks at what is actually in the slot');
/* #1424ze the collect's 409 is no longer only a lost race: the position gate answers 409 too, so the sentence must be the server's
   when it carries one and the race sentence only as the fallback. Pin that, not the literal. */
assert.ok(/const words = \(e && e\.data && typeof e\.data\.error === 'string' && e\.data\.error\.trim\(\)\) \? e\.data\.error : 'Someone got there first';/.test(app), 'the server speaks first and the race sentence is the fallback');
/* #1583q THE PIN ASSERTED A STRING THAT ENDED IN "}" , so adding a branch after it turned the suite red for a change that made the
   behaviour more correct. It now asserts the behaviour: the sentence is spoken on every refused slot collect, the line that did not
   carry this pickup's stamp is removed rather than left standing as praise for a collect that never paid, and the server's own
   words still win. Measured with ops/rig/refusal-probe.mjs: a 409 left the previous collect's "+5 points" on screen while this
   pickup's points were reversed. */
assert.ok(/if \(tslot && tslot\.dataset\.slot === String\(p\.slot\)\) refuse\(words, 'collect'\);/.test(app), 'the sentence is spoken when this pickup owns the line');
assert.ok(/else \{ if \(tslot\) \{ try \{ tslot\.remove\(\); \} catch \(e2\) \{\} \} refuse\(words, 'collect'\); \}/.test(app), 'and a line belonging to another pickup is removed, not left as praise for a collect that never paid');
assert.ok(!/tslot\.dataset\.slot === String\(p\.slot\)\) refuse\(words, 'collect'\); \} \/\*/.test(app), 'the refusal is no longer conditional-only');
assert.ok(!/tslot\.textContent === praiseText/.test(app), 'the word comparison is gone: two identical pickups push identical words');
assert.ok(!/if \(p\.slot !== null && st === 409\) \{ removePickup\(p\); syncPickups\(\); refuse\('Someone got there first'/.test(app),
  'the unconditional replace from #331 is gone');
/* the score still corrects whether or not the sentence is spoken */
assert.ok(app.includes('await resyncPoints(); // drop the optimistic points the server did not accept'),
  'the resync still follows every collect failure, so the unawarded points are dropped either way');
console.log('collect race words: ok');
