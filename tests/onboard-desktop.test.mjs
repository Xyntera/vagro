/* #384 the join card sat flush to the bottom edge of a desktop viewport: measured at 1440x900 on the live card, the
   panel's bottom edge was at exactly 900 - the viewport bottom - with the overlay's padding at 0. Its content was not
   clipped (scrollHeight 546 = clientHeight 546), so nothing was broken by a scroll; the card was simply pinned to the
   edge, which reads as a bottom sheet on a phone and as a card falling off the page on a laptop.
   This test fails on the build that shipped, where the overlay's inline style carries padding:0 and no breakpoint can
   move it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* the overlay's padding has to be a variable: an inline padding wins over every stylesheet rule, so a breakpoint
   could not lift the card without this */
assert.ok(/id="onboard"[^>]*padding:0 var\(--ob-px,0px\) var\(--ob-pb,0px\)/.test(html),
  'the overlay padding is a variable, so a breakpoint can move it');
/* the phone keeps the flush bottom sheet on purpose */
assert.ok(/#onboard\.lk-overlay \{ --ob-pb: 0px; --ob-px: 0px; \}/.test(css), 'the phone keeps a flush bottom sheet');
/* the wide layout lifts the card off the bottom edge */
assert.ok(/@media \(min-width: 900px\) \{\s*#onboard\.lk-overlay \{ --ob-pb: 28px; --ob-px: 24px; \}/.test(css),
  'the wide layout lifts the card off the bottom edge');
assert.ok(/#onboard \.lk-onboard \{ max-height: calc\(100vh - 60px\); max-height: calc\(100dvh - 60px\); \}/.test(css),
  'and caps its height so the margin it gained cannot push content off the bottom');
/* a short window has its own guard, so the card scrolls instead of running past the edge */
assert.ok(/@media \(max-height: 660px\)/.test(css) && /#onboard \.lk-onboard \{ max-height: calc\(100vh - 28px\)/.test(css),
  'a short window scrolls the card instead of clipping it');
console.log('join card on a wide viewport: ok');
