/* #334 after the chain the daily-line slot went dead: measured on the live domain, 150 s across two sessions, the game said one
   sentence ("Visit another city") and then nothing. The last real arrival is the only sentence that proves another person exists,
   and it lived 3.4 s in a toast. It now takes the dead slot, tappable, opening travel.
   Two honesty rules are pinned here: the row must pass the same human filter the funnel uses, and no human arrival means an
   empty slot rather than a rig name. This test fails on the shipped build: there is no arrival line and no filter. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* the server excludes our own probes, not just the rig marker */
assert.ok(server.includes("p.name NOT ILIKE '% QA' AND coalesce(p.ua,'') NOT ILIKE '%curl/%' AND coalesce(p.ua,'') NOT ILIKE '%HeadlessChrome%'"),
  'the arrival a player is shown passes the human filter from FUNNEL.md');
assert.ok(server.includes('async recentArrival(city, excludeId)'), 'and the filter is on the query the traveler card reads');
/* the client keeps the line and renders it in the slot that goes dead */
assert.ok(app.includes("state._lastArrival = { name: r.name, country: r.country || null, at: Date.now() - (Number(r.agoMin) || 0) * 60000, city: state.city };"),
  'the arrival the traveler named is kept, with the city it belongs to');
assert.ok(app.includes("if (!la || !la.name || la.city !== state.city) {"), 'and only shows in that city');
assert.ok(app.includes("+ ' was here ' + when;"), 'the words say who and when');
assert.ok(app.includes("if (el.dataset.travel !== '1') el.dataset.travel = '1';"), 'the slot is marked as an offer to go');
assert.ok(app.includes("if (dl.dataset.travel === '1') { const b = document.getElementById('btn-travel'); if (b) b.click(); else setPanel('travel'); return; }"),
  'and its tap opens travel, which is what the words promised');
/* nobody human means nothing on screen */
assert.ok(app.includes("if (!pick) { if (!renderLastArrival()) el.hidden = true; return; }"),
  'no human arrival leaves the slot empty rather than naming a rig');
assert.ok(app.includes("if (ms !== 'collect') { if (!renderLastArrival()) el.hidden = true; return; }"),
  'the line also fills the slot while the pill carries the trail step, which is the state after the chain');
console.log('last arrival line: ok');
