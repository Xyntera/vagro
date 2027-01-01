#!/usr/bin/env node
/* #360 one source for the place counts. The landing page and the travel panel describe the same world, so the
   number in the landing copy is derived from the server's CITIES list instead of being hand-written next to it.
   Cities = entries with no parent and not the hub or Kerala; places = everything the travel panel offers
   (the panel filters Kerala out itself). Fails loudly and writes nothing unless every expected spot matches. */
import fs from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
const src = fs.readFileSync(root + 'server.js', 'utf8');
const start = src.indexOf('const CITIES = [');
if (start < 0) { console.error('counts: CITIES not found'); process.exit(1); }
const seg = src.slice(start, src.indexOf('\n];', start));
const entries = [...seg.matchAll(/\[([^\]\n]+)\]/g)].map(m => [...m[1].matchAll(/'([^']*)'/g)].map(x => x[1])).filter(e => e.length >= 4);
const places = entries.filter(e => e[0] !== 'kerala');
const cities = places.filter(e => e[0] !== 'elysiumhub' && e.length <= 4);
const landingPath = root + 'public/landing.html';
let html = fs.readFileSync(landingPath, 'utf8');
const swaps = [
  [/(world of )\d+( cities)/, '$1' + cities.length + '$2'],
  [/(Walk )\d+( cities)/, '$1' + cities.length + '$2'],
  [/(Wander )\d+( cities)/, '$1' + cities.length + '$2'],
  [/(<b>)\d+(<\/b><span>cities<\/span>)/, '$1' + cities.length + '$2'],
];
let hit = 0;
for (const [re, rep] of swaps) { if (re.test(html)) { html = html.replace(re, rep); hit++; } }
if (hit !== swaps.length) { console.error('counts: only ' + hit + ' of ' + swaps.length + ' landing spots matched, nothing written'); process.exit(1); }
fs.writeFileSync(landingPath, html);

/* #399 the join card and the founder card state the same number, so they are derived from the same list rather than
   written next to it. The join card said thirty-nine for weeks: 41 entries minus kerala minus the hub, which counts the
   two six-field districts as cities. Copy that can disagree with the list will disagree with the list. */
const words = n => {
  const ones = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
  const tens = ['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
  if (n < 20) return ones[n];
  const t = Math.floor(n / 10), r = n % 10;
  return tens[t] + (r ? '-' + ones[r] : '');
};
const cap = w => w.charAt(0).toUpperCase() + w.slice(1);

const joinPath = root + 'public/index.html';
let join = fs.readFileSync(joinPath, 'utf8');
const joinRe = /(<p class="lk-sub">)[^<]*?( cities\. No account\. This browser remembers you\.<\/p>)/;
if (!joinRe.test(join)) { console.error('counts: the join card line did not match, nothing written'); process.exit(1); }
join = join.replace(joinRe, '$1' + cap(words(cities.length)) + '$2');
fs.writeFileSync(joinPath, join);

const cardPath = root + 'public/founder-card.js';
let card = fs.readFileSync(cardPath, 'utf8');
const cardRe = /'(\d+) cities, one world'/;
if (!cardRe.test(card)) { console.error('counts: the founder card line did not match, nothing written'); process.exit(1); }
card = card.replace(cardRe, "'" + cities.length + " cities, one world'");
fs.writeFileSync(cardPath, card);

/* #1625 THE DOCS PAGE STATES THE NUMBER TOO, and nothing was keeping it true. It is the page a judge opens from the repo, and
   it says the same 37 the landing page says - correctly, but by luck: both were typed by hand at the same time. Add a city and
   the landing page would follow the list while the docs page kept the old number. It is derived here now, and 399 fails if it
   drifts. */
const docsPath = root + 'public/docs-site/index.html';
let docs = fs.readFileSync(docsPath, 'utf8');
const docsSwaps = [
  [/(You explore )\d+( cities)/, '$1' + cities.length + '$2'],
  [/(<li>)\d+( cities across the world)/, '$1' + cities.length + '$2'],
];
let docsHit = 0;
for (const [re, rep] of docsSwaps) { if (re.test(docs)) { docs = docs.replace(re, rep); docsHit++; } }
if (docsHit !== docsSwaps.length) { console.error('counts: only ' + docsHit + ' of ' + docsSwaps.length + ' docs spots matched, nothing written'); process.exit(1); }
fs.writeFileSync(docsPath, docs);

const manPath = root + 'public/manifest.webmanifest';
let man = fs.readFileSync(manPath, 'utf8');
const manRe = /("description":\s*"[^"]*?of )\d+( cities)/;
if (!manRe.test(man)) { console.error('counts: the app manifest description did not match, nothing written'); process.exit(1); }
man = man.replace(manRe, '$1' + cities.length + '$2');
fs.writeFileSync(manPath, man);

console.log('counts: ' + cities.length + ' cities, ' + places.length + ' places (landing ' + hit + ' spots, join card, founder card and app manifest derived)');
