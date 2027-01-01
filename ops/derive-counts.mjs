#!/usr/bin/env node
/* #360 one source for the place counts, and since #1658 that source is public/city-count.js - the file that NAMES what is not a
   city. This script used to re-derive the number from the CITIES list with a field-length heuristic, which is how it came to say
   37 while CITY_COUNT said 40: two definitions, both passing their own tests. It now takes CITY_COUNT and CROSS-CHECKS it against
   the list, so a disagreement fails here instead of living quietly in two files.

   AND IT HAS TO FAIL LOUDLY. Between the join-card copy change ("No account." became "No account needed.") and #1658 this script
   exited 1 on every run because its regex still expected the old sentence, and ops/deploy/deploy-pr.sh called it as
   `|| echo "WARN: place counts not derived"`, so nothing reconciled those surfaces for weeks. A reconciler whose failure is a
   warning is not a reconciler. The deploy now stops on it. */
import fs from 'node:fs';
import { CITY_COUNT, NOT_A_CITY } from '../public/city-count.js';

const root = new URL('..', import.meta.url).pathname;
const die = (msg) => { console.error('counts: ' + msg); process.exit(1); };

/* the cross-check: the server's own list, minus the region, minus the names city-count.js excludes */
const src = fs.readFileSync(root + 'server.js', 'utf8');
const start = src.indexOf('const CITIES = [');
if (start < 0) die('CITIES not found in server.js');
const seg = src.slice(start, src.indexOf('\n];', start));
const entries = [...seg.matchAll(/\[([^\]\n]+)\]/g)].map(m => [...m[1].matchAll(/'([^']*)'/g)].map(x => x[1])).filter(e => e.length >= 4);
const places = entries.filter(e => e[0] !== 'kerala');
const fromList = places.filter(e => !NOT_A_CITY.includes(e[0]));
if (fromList.length !== CITY_COUNT) {
  die('CITY_COUNT is ' + CITY_COUNT + ' but server.js CITIES has ' + fromList.length + ' cities (41 entries minus kerala minus ' + NOT_A_CITY.join(', ') + ')');
}

/* the landing page: four spots, each of which must match */
const landingPath = root + 'public/landing.html';
let html = fs.readFileSync(landingPath, 'utf8');
const swaps = [
  [/(world of )\d+( cities)/, '$1' + CITY_COUNT + '$2'],
  [/(Walk )\d+( cities)/, '$1' + CITY_COUNT + '$2'],
  [/(Wander )\d+( cities)/, '$1' + CITY_COUNT + '$2'],
  [/(<b>)\d+(<\/b><span>cities<\/span>)/, '$1' + CITY_COUNT + '$2'],
];
let hit = 0;
for (const [re, rep] of swaps) { if (re.test(html)) { html = html.replace(re, rep); hit++; } }
if (hit !== swaps.length) die('only ' + hit + ' of ' + swaps.length + ' landing spots matched, nothing written');
fs.writeFileSync(landingPath, html);

/* the join card states it in words, and the sentence after the number is COPY: match the number and the word "cities", not the
   rest of the sentence. The old pattern pinned "No account. This browser remembers you." and died the day that sentence changed. */
const words = (n) => {
  const ones = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
  const tens = ['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
  if (n < 20) return ones[n];
  const t = Math.floor(n / 10), r = n % 10;
  return tens[t] + (r ? '-' + ones[r] : '');
};
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
const joinPath = root + 'public/index.html';
let join = fs.readFileSync(joinPath, 'utf8');
const joinRe = /(<p class="lk-sub">)[A-Za-z-]+( cities\.)/;
if (!joinRe.test(join)) die('the join card line did not match, nothing written');
join = join.replace(joinRe, '$1' + cap(words(CITY_COUNT)) + '$2');
fs.writeFileSync(joinPath, join);

/* the founder card DRAWS the constant, so there is nothing here to write - only something to check. If it goes back to a typed
   number, the card can drift while every page around it is derived, and the card is what a stranger sees first. */
const cardPath = root + 'public/founder-card.js';
const card = fs.readFileSync(cardPath, 'utf8');
if (!/import\s*\{\s*CITY_COUNT\s*\}\s*from\s*'\/city-count\.js'/.test(card)) die('the founder card no longer imports CITY_COUNT');
if (!/CITY_COUNT \+ ' cities, one world'/.test(card)) die('the founder card no longer draws CITY_COUNT');
if (/'(\d+) cities, one world'/.test(card)) die('the founder card carries a typed city count again');

/* the docs page a judge opens from the repo */
const docsPath = root + 'public/docs-site/index.html';
let docs = fs.readFileSync(docsPath, 'utf8');
const docsSwaps = [
  [/(You explore )\d+( cities)/, '$1' + CITY_COUNT + '$2'],
  [/(<li>)\d+( cities across the world)/, '$1' + CITY_COUNT + '$2'],
];
let docsHit = 0;
for (const [re, rep] of docsSwaps) { if (re.test(docs)) { docs = docs.replace(re, rep); docsHit++; } }
if (docsHit !== docsSwaps.length) die('only ' + docsHit + ' of ' + docsSwaps.length + ' docs spots matched, nothing written');
fs.writeFileSync(docsPath, docs);

/* and the app manifest description */
const manPath = root + 'public/manifest.webmanifest';
let man = fs.readFileSync(manPath, 'utf8');
const manRe = /("description":\s*"[^"]*?of )\d+( cities)/;
if (!manRe.test(man)) die('the app manifest description did not match, nothing written');
man = man.replace(manRe, '$1' + CITY_COUNT + '$2');
fs.writeFileSync(manPath, man);

console.log('counts: ' + CITY_COUNT + ' cities (' + places.length + ' places, ' + NOT_A_CITY.length + ' of them not cities: ' + NOT_A_CITY.join(', ') + '); landing ' + hit + ' spots, join card, docs, manifest derived, founder card checked');
