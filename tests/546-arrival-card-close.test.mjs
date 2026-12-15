/* The arrival card had no visible way out, measured rather than assumed.

   A fresh identity landing from a share card (/play?city=paris&at=eiffel) met a postcard card at the bottom of the screen with
   a Report button and nothing that said close. Escape did nothing, a tap on empty screen did nothing, and the card sat there
   for 9.2 s before hiding itself. A player who cannot see how to close something assumes the game is stuck.

   Also pinned here: the goal bar no longer ends on "not a route". A first-timer reads that as an error or a warning; it is
   developer language for "straight line", so the bar now says how far away the thing is and nothing else. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../public/index.html', import.meta.url)), 'utf8');
const css = readFileSync(fileURLToPath(new URL('../public/style.css', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const map = readFileSync(fileURLToPath(new URL('../public/localmap.js', import.meta.url)), 'utf8');

/* 1. the card carries a close button, inside the card */
const cardLine = html.split('\n').find(l => l.includes('id="landmark-arrival"')) || '';
assert.ok(cardLine.includes('id="la-close"'), 'the close button is inside the arrival card markup');

/* 2. it is a thumb target that can actually be tapped, in a card that is pointer-events:none by default */
assert.match(css, /#la-close \{ pointer-events: auto; margin-top: 10px; margin-bottom: env\(safe-area-inset-bottom, 0px\); min-height: 44px; \}/, 'the close button is tappable, 44px tall, and clear of the home indicator (#560)');

/* 3. it closes the card, through the same function everything else uses */
assert.match(app, /\$\('la-close'\)/, 'the close button is wired');
assert.match(app, /\$\('la-close'\)[^\n]*hideArrival\(\)/, 'and it calls hideArrival on the same line');

/* 4. the goal bar says how far, not what it is not */
assert.ok(!/'\sdirect\s\u00b7\snot a route'/.test(map), 'the marker no longer says "direct · not a route"');
assert.match(map, /' away'/, 'it says how far away the thing is');
console.log('546 arrival card: close button present, tappable, wired to hideArrival; goal bar says away');
