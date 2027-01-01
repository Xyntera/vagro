/* #398 the landing page advertised 595 numbered founder badges left when 580 could still be taken. [SUPERSEDED IN PART BY #1495:
   the reasoning below rested on "numbers are issued as max+1", and #1495 made the allocation lowest-free, so the run now has holes BY
   DESIGN and `highest` over-states what is taken. The page said 576 left when 864 were free. Badges left now comes from the server as
   `left` = cap - held, where held is every row holding a number. This file keeps the half that is still true - claimed is people, the
   number a player holds never moves - and pins the new reading.
   Two different questions
   were being answered by one number: claimed is how many people hold a number (a count of rows), badges left is how many
   numbers are still available (1000 minus the highest issued, because numbers are issued as max+1). Fifteen numbers are
   missing from the run, so the count and the max disagree and the page over-promised. The per-player number stays the
   player's own - someone holding #420 must see #420 - so the fix is a second figure, not a recount. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const landing = readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');

/* the public season payload carries both figures */
assert.ok(/founders: \{ claimed: .*held, left: Math\.max\(0, FOUNDER_CAP - held\), highest: .*cap: FOUNDER_CAP \}/.test(server), 'the season payload carries claimed, held, left and highest');
assert.ok(/async founderHighest\(\) \{ const r = await pool\.query\('SELECT coalesce\(max\(founder_no\),0\)::int/.test(server), 'the postgres store can report the highest issued number');
assert.ok(/async founderHighest\(\) \{ return Object\.values\(data\.players\)\.reduce/.test(server), 'and so can the file store');

/* claimed is still a count of people */
assert.ok(/founders: \{ claimed: Math\.min\(FOUNDER_CAP, await store\.founderIssued\(\)\)/.test(server), 'claimed is still the count of issued rows');

/* #1495 badges left comes from the server, because the run has holes by design and only the count of rows holding a number knows
   how many are actually available */
/* #1602 THE RULE, NOT THE LINE. These assertions used to match the source text of the fallback expression. On 1 Jan a correct
   guard (#1598) renamed the local that expression mentioned and this file went RED - a pin that fails a correct change is as
   broken as one that passes a broken one, and worse in practice because it teaches whoever is fixing code to route around the
   test. The page's own loader is run here against two records instead, and the sentence it renders is what gets asserted. */
const loaderStart = landing.lastIndexOf('function load()', landing.indexOf("fetch('/api/season')"));
const loaderAfter = landing.indexOf('load(); setInterval(load, 60000);', loaderStart);
assert.ok(loaderStart > 0 && loaderAfter > loaderStart, 'the season loader is still in the page');
const loaderSrc = landing.slice(loaderStart, loaderAfter);

function renderSeason(record) {
  const els = {};
  const el = id => (els[id] = els[id] || { id, textContent: '', innerHTML: '', style: {}, hidden: false });
  const document = { getElementById: el, body: { classList: { add() { }, remove() { }, toggle() { } } } };
  const fetch = async () => ({ json: async () => record });
  const clock = { sync() { } };
  const esc = s => String(s);
  // eslint-disable-next-line no-new-func
  const load = new Function('document', 'fetch', 'clock', 'esc', loaderSrc + '; return load;')(document, fetch, clock, esc);
  load();
  return new Promise(r => setTimeout(() => r(els), 25));
}

const base = { top: [], drop: { cityName: 'Moscow', reward: 100, endsAt: Date.now() + 3600e3, claimed: 0 } };
const withLeft = await renderSeason({ ...base, founders: { claimed: 124, held: 132, left: 868, highest: 424, cap: 1000 } });
assert.equal(withLeft['season-founders'].textContent, '868 numbered founder badges left.',
  "the page shows the server's figure, not cap minus highest (which would be 576)");
assert.equal(withLeft['founders-n'].textContent, '124 / 1000', 'the "so far" figure is still the count of people');

const noLeft = await renderSeason({ ...base, founders: { claimed: 124, held: 132, highest: 424, cap: 1000 } });
assert.equal(noLeft['season-founders'].textContent, '576 numbered founder badges left.',
  'without a server figure the page falls back to cap minus highest');
assert.ok(/async founderHeld\(\) \{ const r = await pool\.query\('SELECT count\(\*\)::int AS n FROM players WHERE founder_no IS NOT NULL'\)/.test(server), 'held counts every row holding a number, marked or not');

/* #1471 THE SENTENCE, NOT ONLY THE CODE. Both comments in server.js described `highest` as the numbers still available, which is
   the inverse of what it is: highest 416 means 416 taken, so 584 remain. The code and the page were right the whole time, so
   nothing failed - which is exactly how a comment that reads backwards survives. This pins the direction of the sentence, because
   the next reader's first act is to trust it. */
assert.ok(!/highest[^.\n]{0,90}can still be taken/i.test(server), 'no comment describes highest as the numbers still available');
/* #1495 the sentence moved with the rule: highest is a high-water mark, and the comment must not present it as the capacity answer */
assert.ok(/`highest` is the highest number issued, kept as a high-water mark and NOT as the answer/.test(server), 'the store comment says what highest is now');

/* the per-player number is untouched: it is their own number, not a rank */
assert.ok(/founder: fm\.get\(p\.id\) \|\| null/.test(server), 'the leaderboard still shows each player their own number');
