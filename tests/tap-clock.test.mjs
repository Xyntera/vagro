/* #368 the returning player's wait is tap -> playable, and the tap has to be the player's own moment, not the moment the
   handler got to run. The build is one synchronous task, so a tap that arrives during it is queued and its handler fires
   late; timing from the handler would report a fast load on exactly the session that felt dead. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* the helper reads the event's own timestamp and never the handler's clock */
/* phase two changed the load entry point to loadCity(id, opts); the anchor has to follow it or indexOf returns -1 and the
   slice silently becomes the whole file, which is how this test caught the change */
assert.ok(app.includes('function loadCity(id, opts)'), 'the load entry point keeps the options argument');
const helper = app.slice(app.indexOf('function noteTap(ev)'), app.indexOf('function loadCity(id, opts)'));
assert.ok(helper.includes('ev.timeStamp'), 'the tap time comes from the event');
/* #1424zb performance.now is allowed inside the frame measure that follows the tap (it times the wait after the event, from the
   event's own clock); what must never happen is the TAP TIME itself coming from the handler. Pin that property rather than the
   absence of the call, which was only ever a proxy for it. */
assert.ok(!/state\._tapT\s*=[^;]*performance\.now/.test(helper), 'the handler clock is never substituted for the tap');
assert.ok(/state\._tapT = synthetic && boot \? boot : own/.test(helper), 'a replayed tap keeps the real tap time');
assert.ok(helper.includes('boot-replay'), 'a replayed tap is labelled rather than passed off as an input');

/* both taps that lead to play record it */
/* #383 one card: there is one tap that leads to play now, and it must note its own time. The intro card's tap is gone,
   so the count is the invariant: exactly one handler starts with noteTap, and it is the join button. A second tap
   reappearing on the way to play fails here rather than quietly reporting a shorter wait. */
assert.ok(!app.includes("$('intro-skip').onclick"), 'the intro card tap is gone');
const noteTapHandlers = [...app.matchAll(/\.onclick = (?:async )?\(ev\) => \{\n\s+noteTap\(ev\);/g)].map(m => m[0]);
assert.equal(noteTapHandlers.length, 1, 'exactly one tap leads to play, and it notes its own time');
assert.ok(/\$\('ob-join'\)\.onclick = async \(ev\) => \{\n\s+noteTap\(ev\);/.test(app), 'the join tap notes its own time');

/* the city-load mark carries it, and the sample reports tap -> playable next to the build time */
assert.ok(/state\._cityLoadMark = \{ id, t0: performance\.now\(\), tPlay: 0, gen, tTap: state\._tapT \|\| null, tapSource: state\._tapSource \|\| null \};/.test(app), 'the mark carries the tap');
assert.ok(/tapMs: mark\.tTap \? Math\.round\(mark\.tPlay - mark\.tTap\) : null/.test(app), 'the sample carries tap -> playable');
assert.ok(/tapMs: mark\.tTap \?/.test(app) && /: null \}\)/.test(app), 'and writes null rather than a number when there is no tap');
assert.ok(/state\._tapT = null; state\._tapSource = null;/.test(app), 'the tap belongs to one city load, not to every later one');

/* the boot script keeps the player's real tap for the replay that happens after the bundle arrives */
assert.ok(/window\.__bootTapAt = ev\.timeStamp/.test(html), 'the inline script records the early tap');
