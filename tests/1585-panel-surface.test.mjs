/* #1585 SURFACE 3, THE SIDE PANELS, in X Layer's language. Pinned as properties of the stylesheet, not as a picture: a flat
   near-black sheet with a hairline and no shadow or blur, headings at weight 500, secondary text muted, the one primary action at
   600, and the geometry untouched so nothing a thumb has learned moves.
   MEASURED on a local build with the travel panel open, 390 and 1440: background rgb(18,18,18), border rgba(255,255,255,.22),
   box-shadow none, heading weight 500 at -0.27px tracking, side radius 26px on desktop and 0 on the phone's full-width sheet. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

assert.match(css, /\.lk-panel\{background:#121212!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;border:1px solid rgba\(255,255,255,\.22\)!important;box-shadow:none!important;color:#f2f2f2\}/,
  'the sheet is flat, hairline-bordered, and carries no shadow or blur');
assert.match(css, /\.lk-panel \.lk-h1,\.lk-panel \.lk-h1-sm\{font-weight:500!important;letter-spacing:-\.01em!important;color:#fff\}/,
  'panel headings are weight 500, not 800');
assert.match(css, /\.lk-panel \.lk-sub,\.lk-panel \.lk-note,\.lk-panel \.lk-label\{color:#b8b8b8\}/, 'secondary text is muted');
assert.match(css, /\.lk-panel \.lk-btn-primary\{[^}]*font-weight:600!important/, 'the one primary action is 600 - same voice, louder');
/* the geometry is untouched: the side sheet keeps its own shape */
assert.match(css, /\.lk-panel\.lk-side\{border-radius:26px 0 0 26px!important/, 'the side sheet keeps its one rounded edge');

/* #1585 the row: no border inside a bordered surface, the time white at 600 rather than orange, and the points clause only when it
   is non-zero. Forty orange times in one scroll is volume, not emphasis; six words spent on a zero is filler. */
assert.match(css, /\.lk-panel \.lk-city-list>\*\{background:#212121!important;border:0!important;border-radius:14px!important/, 'rows are flat bands with no border of their own');
assert.match(css, /\.lk-city-list strong \.lk-city-time\{color:#fff!important;font-weight:600!important\}/, 'the time leads by weight, not by orange');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.match(app, /\(liveStats\?' · ' \+ \(c\.online \|\| 0\) \+ ' online' \+ \(\(c\.points \|\| 0\) > 0 \? ' · ' \+ Number\(c\.points\)\.toLocaleString\('en-US'\) \+ ' pts' : ''\)/, 'the points clause appears only when it is non-zero, and says the number alone');
assert.ok(!/\+ ' pts earned by everyone here'/.test(app), 'the six-word points sentence is gone from the row');

console.log('1585 panel surface: ok');
