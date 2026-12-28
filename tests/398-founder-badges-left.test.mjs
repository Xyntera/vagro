/* #398 the landing page advertised 595 numbered founder badges left when 580 could still be taken. Two different questions
   were being answered by one number: claimed is how many people hold a number (a count of rows), badges left is how many
   numbers are still available (1000 minus the highest issued, because numbers are issued as max+1). Fifteen numbers are
   missing from the run, so the count and the max disagree and the page over-promised. The per-player number stays the
   player's own - someone holding #420 must see #420 - so the fix is a second figure, not a recount. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const landing = readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');

/* the public season payload carries both figures */
assert.ok(/founders: \{ claimed: .*highest: .*cap: FOUNDER_CAP \}/.test(server), 'the season payload carries claimed and highest');
assert.ok(/async founderHighest\(\) \{ const r = await pool\.query\('SELECT coalesce\(max\(founder_no\),0\)::int/.test(server), 'the postgres store can report the highest issued number');
assert.ok(/async founderHighest\(\) \{ return Object\.values\(data\.players\)\.reduce/.test(server), 'and so can the file store');

/* claimed is still a count of people */
assert.ok(/founders: \{ claimed: Math\.min\(FOUNDER_CAP, await store\.founderIssued\(\)\)/.test(server), 'claimed is still the count of issued rows');

/* badges left is computed from the highest, and the "founders so far" figures stay the count */
assert.ok(/var c = d\.founders\.claimed, cap = d\.founders\.cap, hi = Math\.min\(cap, d\.founders\.highest \|\| c\)/.test(landing), 'the page reads both figures');
assert.ok(/\(cap - hi\) \+ ' numbered founder badges left\.'/.test(landing), 'badges left comes from the highest number issued');
assert.ok(!/\(cap - c\) \+ ' numbered founder badges left\.'/.test(landing), 'and no longer from the count');
assert.ok(/founders-n'\)\.textContent = c \+ ' \/ ' \+ cap/.test(landing), 'the "so far" figure is still the count of people');

/* #1471 THE SENTENCE, NOT ONLY THE CODE. Both comments in server.js described `highest` as the numbers still available, which is
   the inverse of what it is: highest 416 means 416 taken, so 584 remain. The code and the page were right the whole time, so
   nothing failed - which is exactly how a comment that reads backwards survives. This pins the direction of the sentence, because
   the next reader's first act is to trust it. */
assert.ok(!/highest[^.\n]{0,90}can still be taken/i.test(server), 'no comment describes highest as the numbers still available');
assert.ok(/highest` is how many numbers are TAKEN/.test(server), 'the store comment says highest is the numbers taken');

/* the per-player number is untouched: it is their own number, not a rank */
assert.ok(/founder: fm\.get\(p\.id\) \|\| null/.test(server), 'the leaderboard still shows each player their own number');
