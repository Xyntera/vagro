/* #1585 SURFACE 2, THE JOIN CARD, in X Layer's language. Pinned as PROPERTIES of the built stylesheet and the markup, not as a
   picture: the card is a flat near-black surface with a hairline and no shadow, the display line is weight 500, the one primary
   action is 600 (same voice, louder - Main's distinction: emphasis by weight within the family, not by switching typefaces), the
   orange is the only accent, and the footer clears the bottom safe area.
   MEASURED on a local build at 390 and 1440: card rgb(18,18,18), border rgba(255,255,255,.22), radius 20px, shadow none, h1 500 at
   30px with -0.3px tracking, Play rgb(255,122,31) at weight 600. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

assert.match(css, /\.lk-panel\.lk-onboard\{background:#121212!important;border:1px solid rgba\(255,255,255,\.22\)!important;border-radius:20px!important;box-shadow:none!important/,
  'the card is flat, hairline-bordered and shadowless');
assert.match(css, /\.lk-onboard \.lk-h1\{font-weight:500;letter-spacing:-\.01em;line-height:1\.1\}/, 'the display line is weight 500');
assert.match(css, /\.lk-onboard \.lk-btn-primary\{[^}]*font-weight:600!important/, 'the primary action is 600, not 500 and not 800');
assert.match(css, /\.lk-onboard\{padding-bottom:calc\(22px \+ env\(safe-area-inset-bottom, 0px\)\)!important\}/,
  'the card clears the bottom safe area, so the footer is not under a home indicator');
/* the one accent: orange appears on the eyebrow, the primary button and the credits link, and nowhere else in this surface */
/* #1585 the slice stops at the NEXT surface's block: the panels surface was added below this one and carries its own orange, so a
   slice running to the #41 marker would count another surface's rules as this one's. */
const surface = css.slice(css.indexOf('JOIN SCREEN IN X LAYER'), css.indexOf('PANELS IN X LAYER'));
/* rules, not occurrences: the primary button declares the same orange twice (fill and border), which is one element */
const orangeRules = surface.split('\n').filter(l => l.includes('#ff7a1f'));
assert.equal(orangeRules.length, 3, 'the orange is the eyebrow, the primary button and the credits link, and nothing else: ' + orangeRules.map(l => l.split('{')[0].trim()).join(' | '));
assert.match(html, /Art credits<\/a>: the models and art this world is made of\./, 'the footer line uses a colon, not a hyphen doing a colon\'s job');

console.log('1585 join surface: ok');
