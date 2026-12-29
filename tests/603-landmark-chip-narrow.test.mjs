/* #601 the line that names the destination was unreadable at the narrowest widths: at 320 the chip read
   "Stamp · Big Ben, Elizabeth Towe", clipped mid-word and running under the icon rail, measured on the live build at 320,
   360 and 393 (chip right edge 274/314/334 against a rail at 243/283/316 - it overlapped at all three).
   The property: any line that names the landmark names it by its own name rather than its description, and the chip's text
   is capped so it cannot reach the rail. #1424k left the name to the card and the distance to the chip; both halves of that
   property still hold, and the cap now binds on the discovery and share lines, which still print words.
   This test fails on 1315: there is no placeName and no cap. */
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
   the parenthetical is stripped first. This pins the sequence, not just the split.
   WHAT ACTUALLY CATCHES A REORDER: the source pin further down on `const nmPlace = landmarkPlaceName(nmShort);` - the two
   cases below strip the parenthetical inside the test itself, so they pass whichever order the app uses. They document the
   property; the source pin is what fails. Do not read this block as the guard. */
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

/* the short name is derived once, and it is the card's line that prints it now: #1424k gave the chip the distance and the
   card the goal, so a long name can only ever reach the card, which wraps */
assert.ok(app.includes('const nmPlace = landmarkPlaceName(nmShort);'), 'the short name is derived once');
/* #1510 THE PHONE CHIP IS GONE, AT HIS ASK, so the string it used to print is gone with it. What #604 was protecting - the unit
   glued to the number - is still true of the lines that DO print (the desktop name line and the mission line), and the phone path
   now hides the element instead of writing a string nobody reads. */
assert.ok(!app.includes("'Stamp · ' + metres(dist)"), 'the phone instruction string is gone with the chip');
assert.ok(/if \(phoneInstr\) \{ const lh0 = \$\('landmark-hint'\); if \(lh0\) lh0\.hidden = true; \}/.test(app), 'and on a phone the chip is hidden rather than written');
assert.ok(!app.includes("'Stamp · ' + nmPlace"), 'and no longer prints the place name, which the card owns');
assert.ok(app.includes('state._lmName = nmPlace;'), 'and the walk card gets that same short name');
assert.ok(!app.includes("'Stamp · ' + nmShort + ' · '"), 'the long name is never what a chip line says');

/* and the text is capped short of the icon rail at every phone width */
/* #603 the cap that actually binds is the compact chip's own rule, and the box it sits in is 26 px wider than the text
   (padding 12+12 and a border), so the reserve has to cover the left margin, the rail, air AND that box. */
/* #604 the reserve is derived from the rail rather than typed: the rail is one custom property, the cap subtracts it, and
   the assertion is rail + 46 (12 px left margin + 8 px air + the 26 px box). A rail that grows either moves the reserve or
   fails this test - which is what the old "between 97 and 140" range could never do. */
const rail = css.match(/--lk-rail:\s*(\d+)px/);
assert.ok(rail, 'the rail width is defined once as a custom property');
const railPx = Number(rail[1]);
assert.ok(railPx >= 60 && railPx <= 100, 'the rail is a real column width, got ' + railPx);
const cap = css.match(/#landmark-hint-text\[data-d\][^{]*\{[^}]*max-width:\s*calc\(100vw - \(12px \+ var\(--lk-rail[^)]*\) \+ 8px \+ 26px\)\)/);
assert.ok(cap, 'the compact chip cap is built from the rail property plus the margin, the air and the box');
assert.ok(!/\[data-d\][^{]*\{[^}]*max-width:\s*calc\(100vw - \d+px\)/.test(css), 'and no longer from a bare number');
/* #605 a pin that cannot fail is worse than no pin: this line asserted (12 + rail + 8 + 26) === rail + 46, true whatever the
   rail is. The two assertions above it do the work, so it is gone. */

/* #605 the compact chip's reader is part of this format: it parses "N m" back out of the line and must accept the
   non-breaking space metres() writes, or the compact styling is silently lost the first time a metres() string reaches it.
   Grep for the format, not the function. */
assert.ok(app.includes('/(\\d+)[\\u00a0 ]m\\b/'), 'the compact chip reader accepts a non-breaking space before the unit');
assert.ok(app.includes("mm[1] + '\\u00a0m'"), 'and rebuilds the distance glued, like the writer does');
assert.ok(/\[data-d\][^{]*\{[^}]*white-space:\s*normal/.test(css), 'and the line wraps rather than ellipsizing, so a long name is still readable');
assert.ok(!/\[data-d\][^{]*\{[^}]*text-overflow:\s*ellipsis/.test(css), 'no ellipsis on the compact chip');
console.log('landmark chip at the narrow widths: ok');
