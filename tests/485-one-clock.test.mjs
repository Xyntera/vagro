/* One ruler for every duration the funnel stores.

   Main, 3:00am: "The note is about the CLOCK SOURCE, not the zero point. state._sessionT0 = Date.now() and the marks derived
   from it are wall-clock deltas, which move if the device clock is adjusted or resynced; the load sample is performance.now()
   and ev.timeStamp, which are monotonic and do not. So two families of milliseconds live in one table with nothing recording
   which family a stored number came from, and a query that compares across them - or that treats a negative delta as
   impossible - is comparing two rulers."

   The fix is the second option main offered: normalise, so every duration is on the monotonic clock. The tap clock, the
   first-touch marks derived from it, the load sample and the tap mark are all on the page's performance timeline now, and
   Date.now() is left to timestamps that are dates. The server keeps refusing a negative duration, and that refusal is the
   backstop this file pins. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');

/* assertions about code read the code, not the comments that explain it: the comment beside this fix names Date.now() on
   purpose, and a test that trips over its own explanation is a test of the prose. */
const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const appCode = strip(app);
const fnAt = (name) => { const i = app.indexOf('function ' + name + '('); assert.ok(i > 0, name + ' exists'); return i; };
const body = (name) => { const i = fnAt(name); const j = app.indexOf('\n}', i); assert.ok(j > i, name + ' has a body'); return strip(app.slice(i, j)); };

/* 1. the tap clock and the marks derived from it are the monotonic clock */
const touch = body('touch');
assert.match(touch, /state\[key\] = performance\.now\(\) - state\._sessionT0;/, 'a first-touch mark is a monotonic delta');
assert.ok(!/Date\.now\(\)/.test(touch), 'and it is not a wall-clock delta');
assert.match(app, /state\._sessionT0 = performance\.now\(\);/, 't0 is stamped on the monotonic clock');
assert.ok(!/state\._sessionT0 = Date\.now\(\)/.test(appCode), 'the wall clock no longer starts the funnel clock');
assert.ok(!/Date\.now\(\) - state\._sessionT0/.test(appCode), 'nothing measures a duration against the wall clock any more');

/* 2. the load sample and the tap mark are already on that same ruler, and they still are */
assert.match(app, /state\._cityLoadMark = \{ id, t0: performance\.now\(\), tPlay: 0, gen, tTap: state\._tapT \|\| null/, 'the load mark starts on the performance timeline');
assert.match(app, /mark\.tPlay = performance\.now\(\);/, 'and ends on it');
assert.match(app, /const own = ev && typeof ev\.timeStamp === 'number' && ev\.timeStamp > 0 \? ev\.timeStamp : null;/, 'the tap mark is the event timeStamp, which shares that timeline');
assert.match(app, /ms: Math\.round\(mark\.tPlay - mark\.t0\), tapMs: mark\.tTap \? Math\.round\(mark\.tPlay - mark\.tTap\) : null/, 'both stored load durations are differences of two monotonic readings');

/* 3. the numbers the funnel sends are the ones above, not a fresh wall-clock reading */
const first = body('firstTouches');
assert.ok(!/Date\.now\(\)/.test(first), 'the ping carries the marks and no wall-clock reading');
assert.match(first, /out\.firstMoveMs = state\._firstMoveMs;/, 'the move mark is the one touch() wrote');

/* 4. the server's backstop: a negative duration is refused rather than stored, and a load sample cannot be negative */
assert.match(server, /const n = Math\.round\(Number\(val\)\);\n      if \(!Number\.isFinite\(n\) \|\| n < 0\) return;/, 'a negative first-touch duration never reaches the row');
assert.match(server, /Math\.max\(0, Math\.min\(600000, Math\.round\(Number\(v\)\)\)\)/, 'and a load sample is clamped into range on the way in');

/* 5. the rule is written down where a reader of the numbers will meet it */
assert.match(doc, /## One ruler for durations/, 'ops/FUNNEL.md names the rule');
assert.match(doc, /monotonic/, 'and says which clock the durations are on');
assert.match(doc, /A wall-clock difference is not a duration/i, 'and that a wall-clock difference is not a duration');
assert.match(doc, /negative/, 'and what a negative duration would mean');
console.log('one clock: ok');
