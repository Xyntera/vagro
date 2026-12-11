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
console.log('counts: ' + cities.length + ' cities, ' + places.length + ' places (landing updated in ' + hit + ' spots)');
