/* #315 at 390px the "Open the Launchpad" station button and the walk card both sat in the place label's band, so the place
   name was clipped behind a CTA. The fix moves the LABEL, not the button and not the card: while either is on screen the
   label steps above them. This test fails on the build that shipped, where the label had no rule of its own. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

/* the label is lifted for both things that can cover it, not just the one that was reported */
assert.ok(css.includes('body:has(#hub-act:not([hidden])) .lk-district-tag'), 'the label gives way to the station button');
assert.ok(css.includes('body:has(#move-hint:not([hidden])) .lk-district-tag'), 'and to the walk card, which covers the same band');
/* it moves above them: the walk card's top is about 289px from the bottom, so 300 clears it */
assert.ok(/body:has\(#move-hint:not\(\[hidden\]\)\) \.lk-district-tag,\s*body:has\(#hub-act:not\(\[hidden\]\)\) \.lk-district-tag \{ bottom: calc\(env\(safe-area-inset-bottom, 0px\) \+ 300px\) !important; \}/.test(css), 'the label steps above the card band on a phone');
assert.ok(/@media \(max-width: 640px\) \{\s*body:has\(#move-hint/.test(css), 'and only on the screens where they collide');
/* neither the button nor the card moves */
assert.ok(css.includes("#hub-act{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 190px);"), 'the station button keeps its own slot');
assert.ok(!/body:has\(#(hub-act|move-hint)[^{]*\{[^}]*\b(hub-act|move-hint)\b[^{]*bottom/.test(css), 'nothing in the new rule repositions the button or the card');
console.log('station label: ok');
