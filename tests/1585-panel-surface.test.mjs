/* #1585 SURFACE 3, THE SIDE PANELS, in X Layer's language. Pinned as properties of the stylesheet, not as a picture: a flat
   near-black sheet with a hairline and no shadow or blur, headings at weight 500, secondary text muted, the one primary action at
   600, and the geometry untouched so nothing a thumb has learned moves.
   MEASURED on a local build with the travel panel open, 390 and 1440: background rgb(18,18,18), border rgba(255,255,255,.22),
   box-shadow none, heading weight 500 at -0.27px tracking, side radius 26px on desktop and 0 on the phone's full-width sheet. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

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
/* #1585 the box was on the BUTTON inside the row, not the row: the LI was already transparent. Both are flat now, and the fill
   comes back only on hover and press. */
assert.match(css, /\.lk-panel \.lk-city-list>\*\{background:transparent!important;border:0!important;border-radius:0!important/, 'the row itself carries no fill and no edge');
assert.match(css, /\.lk-panel \.lk-city-list \.lk-city,\.lk-panel \.lk-city-list button\{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important\}/, 'and neither does the button inside it, which is where the box actually was');
assert.match(css, /\.lk-panel \.lk-city-list \.lk-city:hover,\.lk-panel \.lk-city-list \.lk-city:active\{background:#212121!important/, 'the fill answers the thumb, on hover and press');
assert.match(css, /\.lk-city-list strong \.lk-city-time\{color:#fff!important;font-weight:600!important\}/, 'the time leads by weight, not by orange');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.match(app, /\(liveStats\?' · ' \+ \(c\.online \|\| 0\) \+ ' online' \+ \(\(c\.points \|\| 0\) > 0 \? ' · ' \+ Number\(c\.points\)\.toLocaleString\('en-US'\) \+ ' pts' : ''\)/, 'the points clause appears only when it is non-zero, and says the number alone');
assert.ok(!/\+ ' pts earned by everyone here'/.test(app), 'the six-word points sentence is gone from the row');

console.log('1585 panel surface: ok');

/* #1585 THE PASSPORT'S OWN RULES, on the same principle: no box inside a bordered sheet, and the orange narrowed to the eyebrow,
   the ring arc, the count and the one action - three orange trail titles is not a hierarchy. The title leads by weight instead.
   The city line is wired from the same state the panel draws from, so it cannot disagree with the rows below it. */
assert.match(css, /#trail-list article\{display:grid;grid-template-columns:84px 1fr;gap:14px;align-items:center;padding:12px 4px;margin:6px 0;border:0;border-radius:0;background:transparent\}/,
  'trail rows are flat bands, the same treatment as the travel rows');
assert.match(css, /#panel-passport #trail-list strong,#trail-list \.trail-txt strong\{color:#fff!important;font-weight:600!important\}/,
  'the trail title is white at 600, so the orange stays with the ring and the count');
assert.match(html, /<p class="pp-where" id="pp-where">Earned in <b id="pp-city">/, 'the passport carries the city it was earned in');
assert.match(app, /const pc = \$\('pp-city'\); if \(pc\) pc\.textContent = placeName\(state\.city\)/, 'and it is wired from the same state the rows use');
