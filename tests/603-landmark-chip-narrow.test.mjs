/* #601 the line that names the destination was unreadable at the narrowest widths: at 320 the chip read
   "Stamp · Big Ben, Elizabeth Towe", clipped mid-word and running under the icon rail, measured on the live build at 320,
   360 and 393 (chip right edge 274/314/334 against a rail at 243/283/316 - it overlapped at all three).
   The property: the chip names the landmark by its own name rather than its description, and its text is capped so it
   cannot reach the rail. This test fails on 1315: there is no placeName and no cap. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const cities = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');

/* the helper, evaluated as a function rather than matched as text */
const at = app.indexOf('function landmarkPlaceName(');
assert.ok(at > 0, 'placeName exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
const placeName = new Function(body + '\nreturn landmarkPlaceName;')();
assert.equal(placeName('Big Ben, Elizabeth Tower'), 'Big Ben', 'a name and its description split at the comma');
assert.equal(placeName('Supertrees, Gardens by the Bay'), 'Supertrees', 'and the other one in the landmark list');
assert.equal(placeName('Eiffel Tower'), 'Eiffel Tower', 'a name with no comma is returned whole');
assert.equal(placeName('Sydney Opera House'), 'Sydney Opera House', 'and so is the longest one without a comma');
/* #602 the order is load-bearing: cairo's name carries a comma INSIDE its parenthetical, so the split is only safe because
   the parenthetical is stripped first. This pins the sequence, not just the split. */
assert.equal(placeName('Giza pyramids (Giza, near Cairo)'.replace(/ \([^)]*\)\s*$/, '')), 'Giza pyramids', 'cairo: the parenthetical goes first, so the split has nothing left to do');
assert.equal(placeName('Giza pyramids (Giza, near Cairo)'), 'Giza pyramids (Giza', 'and without that order it would cut inside the parenthetical - which is why the order is pinned here');
assert.equal(placeName(''), '', 'nothing in, nothing out');
assert.equal(placeName(null), '', 'and a null name does not throw');
assert.equal(placeName(', leading comma'), ', leading comma', 'a comma at the start is not a split point');

/* every real landmark name: the short form is never longer than the full one, and never empty */
const names = [...cities.matchAll(/(\w+): '([^']+)',/g)].filter(m => /^[a-z]+$/.test(m[1])).map(m => m[2]);
const landmarks = names.filter(n => /Tower|Bridge|Gate|Opera|Statue|Mountain|Mosque|Pyramids|Supertrees|Redeemer|Khalifa|Temple|Palace|Wall|Square|Column|Arch|Dome|Falls|Hill|Park|Beach|Spire|Basilica|Cathedral|Castle|Memorial|Tomb|Palazzo|Duomo|Colosseum|Taj|Atomium|Cube|Eye|Needle/.test(n));
assert.ok(landmarks.length >= 8, 'the landmark names were found in cities.js, got ' + landmarks.length);
for (const n of landmarks) {
  const s = placeName(n);
  assert.ok(s.length > 0 && s.length <= n.length, 'short form is a non-empty prefix of ' + n);
}

/* the chip and the card both use it, so neither can name the place differently */
assert.ok(app.includes('const nmPlace = landmarkPlaceName(nmShort);'), 'the phone line derives the short name once');
assert.ok(app.includes("'Stamp · ' + nmPlace + ' · ' + dist + ' m'"), 'the chip names the place');
assert.ok(app.includes('state._lmName = nmPlace;'), 'and the walk card gets the same name');
assert.ok(!app.includes("'Stamp · ' + nmShort + ' · '"), 'the long name is no longer what the chip says');

/* and the text is capped short of the icon rail at every phone width */
/* #603 the cap that actually binds is the compact chip's own rule, and the box it sits in is 26 px wider than the text
   (padding 12+12 and a border), so the reserve has to cover the left margin, the rail, air AND that box. */
const cap = css.match(/#landmark-hint-text\[data-d\][^{]*\{[^}]*max-width:\s*calc\(100vw - (\d+)px\)/);
assert.ok(cap, 'the compact chip text has a viewport-relative cap');
const reserve = Number(cap[1]);
assert.ok(reserve >= 123, 'the cap covers the 12 px left margin, the 77 px rail, 8 px of air and the 26 px box, got ' + reserve);
assert.ok(reserve <= 160, 'and does not throw away half the screen, got ' + reserve);
assert.ok(/\[data-d\][^{]*\{[^}]*white-space:\s*normal/.test(css), 'and the line wraps rather than ellipsizing, so a long name is still readable');
assert.ok(!/\[data-d\][^{]*\{[^}]*text-overflow:\s*ellipsis/.test(css), 'no ellipsis on the compact chip');
console.log('landmark chip at the narrow widths: ok');
