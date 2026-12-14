/* A late tap is its own source, and every consumer of the source knows the new name.

   Todo (input-late funnel source): "today the accepted set is input, synthetic and boot-replay and a late tap is still recorded as
   input, so the funnel cannot tell them apart." Main, 12:35am: "when the late label ships, update the live-session watch so it
   counts late separately ... a new bucket the watch does not count is invisible, which is the same shape as every bug today - a
   consumer reading a value from before the change."

   Three consumers read the source: the client that writes it, the client that decides whether a sample is usable, and the server
   that decides whether to store it. This asserts all three know the name, so the label cannot ship into a funnel that drops it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* #476 main, 1:19am: nothing asserted that the stamp input-late depends on exists, so deleting it would leave the suite green while
   input-late became unproducible. It is set after the prebuild resolves, which is when the world is on screen. */
assert.match(app, /try \{ window\.__revealAt = Math\.round\(performance\.now\(\)\); \} catch \(e\) \{\}/,
  'the reveal stamp that input-late reads is still set');
/* #477 the same trap as test 400: a missing await gives indexOf -1, which is less than any stamp index, so the ordering was
   satisfied by deleting the await. Assert it exists first. */
assert.ok(app.indexOf('await _prebuild.p') >= 0, 'the prebuild await is still in app.js');
assert.ok(app.indexOf('await _prebuild.p') < app.indexOf('window.__revealAt = Math.round'),
  'and the stamp is set after the prebuild resolves, not before it');

/* the client labels it: a trusted tap whose timestamp is after the reveal */
assert.match(app, /const late = !synthetic && own !== null && revealed && own > window\.__revealAt;/,
  'a trusted tap that lands after the reveal is late');
assert.match(app, /late \? 'input-late' : 'input'/, 'and it is labelled, not folded into input');

/* the client keeps the sample */
assert.match(app, /next\.tapSource === 'input-late'/, 'the client treats input-late as a usable sample');

/* the server stores it */
assert.match(server, /\['input', 'input-late', 'synthetic', 'boot-replay'\]\.includes\(src\)/, 'the server accepts input-late');

/* and the older three are still there, so nothing was replaced by accident */
for (const src of ['input', 'synthetic', 'boot-replay']) assert.ok(server.includes("'" + src + "'"), 'the server still accepts ' + src);
