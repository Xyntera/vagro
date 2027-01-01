/* #94 the founder card is drawn at 680x314 and the passport panel shows it about 305px wide, so the art is judged at half
   scale. The old drawing was made at full size: the ring noise read as dirt and "37 cities, one world" landed near 9px.
   The redraw keeps the identity - same gradient, glow, border, eyebrow, Founder #N, name, rule, the two bottom lines - and
   changes only what does not survive the size: bigger type, and one object (a ringed V) where the noise was. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const card = readFileSync(new URL('../public/founder-card.js', import.meta.url), 'utf8');

/* the identity is untouched */
assert.ok(/bg.addColorStop\(0, '#12100e'\); bg.addColorStop\(1, '#050608'\)/.test(card), 'the dark gradient is the same');
assert.ok(/rgba\(255,122,26,\.55\)/.test(card), 'the orange glow is the same');
assert.ok(/VAGRO  \/  EXPLORER PASSPORT/.test(card), 'the eyebrow is the same words');
assert.ok(/'Founder #' \+ number/.test(card), 'the number is still the card');
assert.ok(/ctx.fillText\(name,/.test(card), 'the name is still there');
assert.ok(/CITY_COUNT \+ ' cities, one world'/.test(card), 'the city line is still there, and draws the constant rather than a typed 37');

/* the mark: a ringed V, not ring noise */
assert.ok(/ctx.fillText\('V', cx, cy \+ 3\)/.test(card), 'the seal draws a V');
assert.ok(/ctx\.arc\(cx, cy, R, 0, Math\.PI \* 2\)/.test(card), 'inside a ring');
assert.ok(!/for \(let r = 60; r < 420; r \+= 44\)/.test(card), 'the concentric ring noise is gone');

/* sized for the size it is seen */
assert.ok(/bold 28px sans-serif';\n  ctx\.fillText\('VAGRO/.test(card), 'the eyebrow is 28px for a ~305px panel');
assert.ok(/bold 74px sans-serif';\n  ctx\.fillText\('Founder #'/.test(card), 'the number is 74px');
assert.ok(/600 36px sans-serif/.test(card), 'the name is semibold 36px');
/* #1658 the small line's SIZE is what this asserts - 28px, which lands near 12px in a ~305px panel - so it reads the font and the
   draw separately instead of pinning them adjacent. Adjacency made a comment between the two lines a red suite, and the typed 37
   it also carried is now the constant. */
assert.ok(/'28px sans-serif'/.test(card), 'the small line is 28px, which lands near 12px on screen');
assert.ok(/ctx\.fillText\(CITY_COUNT \+ ' cities, one world', 44, 289\)/.test(card), 'and the cities line is drawn at its place on the card');
