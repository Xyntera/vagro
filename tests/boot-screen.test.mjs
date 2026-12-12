/* #256 the loading screen exists because a slow phone showed an empty dark screen for six seconds. Three things must
   stay true: it appears without JavaScript, it never flashes on a fast connection, and it can never get stuck. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the markup: wordmark, one line, a bar, one retry button, all inside the page itself */
assert.ok(/<div id="boot" role="status" aria-live="polite">/.test(html), 'the boot screen is in the HTML');
assert.ok(/class="boot-word">VAGRO</.test(html), 'it carries the wordmark');
assert.ok(/id="boot-line">Loading the world</.test(html), 'one line of text');
assert.ok(/id="boot-fill"/.test(html), 'a progress bar');
assert.ok(/id="boot-retry"[^>]*hidden[^>]*>Try again</.test(html), 'a retry button that starts hidden');

/* it must paint before the bundle: the markup and its script both come before the module that boots the game */
const iBoot = html.indexOf('id="boot"');
/* #256 the bundle is added by the inline script after two painted frames, never in the markup: measured, its execution
   blocked the first paint, which is what left the screen blank. */
assert.ok(!/<script type="module" src="\/dist\/app\.js">/.test(html), 'the bundle is not in the markup where it would block the first paint');
assert.ok(/mod\.src='\/dist\/app\.js'/.test(html), 'the inline script adds the bundle after two painted frames');
assert.ok(/var small = \(navigator\.deviceMemory && navigator\.deviceMemory <= 4\)/.test(html), 'a small device is detected by the signals Chrome exposes');
assert.ok(/var holdMs = small \? 900 : 0;/.test(html), 'only a small device holds the bundle');
assert.ok(/setTimeout\(function\(\)\{ afterFirstPaint\(function\(\)\{/.test(html), 'the hold wraps the paint wait');
assert.ok(/new PerformanceObserver\(function\(list\)\{ if\(list\.getEntries\(\)\.length\) go\(\); \}\)/.test(html), 'the paint entry is the signal');
assert.ok(/setTimeout\(go, 1500\)/.test(html), 'and there is a fallback if the browser never reports a paint');

/* appearing needs no JavaScript: the reveal is a CSS animation with a delay, so a fast connection never sees a flash */
assert.ok(/#boot \{[^}]*opacity: 1; animation: boot-in \.2s linear \.35s both/.test(css), 'the reveal is a delayed animation over a visible base');
assert.ok(/@keyframes boot-in \{ from \{ opacity: 0; \} to \{ opacity: 1; \} \}/.test(css), 'the reveal keyframe fades in from invisible');
assert.ok(/#boot \{[^}]*background: #07090b/.test(css), 'it is the game dark, not a white page');
assert.ok(/#boot \.boot-bar i \{[^}]*background: #ff8a2a/.test(css), 'the bar is the game orange');
assert.ok(/#boot button \{[^}]*min-height: 44px/.test(css), 'the retry tap is at least 44px');

/* new CSS stays before the first #41 marker, like every other rule */
const iCss = css.indexOf('#boot {');
assert.ok(iCss > -1 && iCss < css.indexOf('/* #41 '), 'the boot rules come before the first #41 marker');

/* never stuck: the inline script finishes on the real first interactive moment and has a failure path */
assert.ok(/mod\.addEventListener\('load', function\(\)\{ pct\(80\); \}\)/.test(html), 'the bundle loading alone does not close the screen');
assert.ok(/vis\(document\.getElementById\('intro'\)\)/.test(html), 'the screen closes when the intro card is really on screen');
assert.ok(/vis\(obEl\)/.test(html), 'or the join card');

/* #279 the page reveals the real join card before the bundle runs. Four things must hold, and each one is a way this
   can fail that the world code cannot: the card is the same DOM (so typing survives), a tap before ready is remembered
   and replayed, a double tap cannot fire two joins, and a bundle that never arrives drops back to the failure screen. */
assert.ok(/playEl\.hidden=false; obEl\.hidden=false;/.test(html), 'the card is revealed, not rebuilt');
assert.ok(/savedAccount=!!\(acc && acc\.playerId\);/.test(html), 'a stored account with no playerId is a new player, the same test the module makes');
assert.ok(/window\.__bootCardReady=function\(\)\{/.test(html), 'the app can tell the page the card is up, instead of the page polling for it');
assert.ok(/try \{ if \(window\.__bootCardReady\) window\.__bootCardReady\(\); \} catch \{\}/.test(app), 'and the app calls it the moment the stage is set');
assert.ok(/handOver\(\);\n    \/\* #281 close in this call/.test(html), 'the hook closes in the same call, without waiting for frames');
assert.ok(!/createElement\('input'\)/.test(html), 'no second name field is created, so a typed name cannot be lost');
assert.ok(/pendingJoin=true; joinBtn\.disabled=true; joinBtn\.textContent='Starting\.\.\.';/.test(html), 'the first tap locks the button and says it is starting');
assert.ok(/if \(replaying \|\| cardReady\(\) \|\| pendingJoin\) return;/.test(html), 'a second tap does nothing');
assert.ok(/if \(!cardReady\(\)\) return;/.test(html), 'the remembered tap waits until the module has published itself');
assert.ok(/replaying=true;/.test(html), 'the replay is marked so the capture listener lets it through');
assert.ok(/function abortCard\(\)/.test(html), 'there is a way out of the early card');
assert.ok(/clearTimeout\(slow\); clearTimeout\(fail\); abortCard\(\);/.test(html), 'a failed bundle drops the early card');
assert.ok(/if \(typeof abortCard === 'function'\) abortCard\(\);/.test(html), 'and so does the 25 s give-up');
assert.ok(/#root\.boot-early \{ position: relative; z-index: 95; \}/.test(css), 'the card sits over the loading backdrop, not on an empty screen');
assert.ok(/#root\.boot-early #play > :not\(#onboard\), #root\.boot-early #toasts \{ visibility: hidden; \}/.test(css), 'everything behind the card stays hidden until the module takes over, not just the stage and the HUD');
assert.ok(/st==='play'/.test(html), 'or when the world is playing');
assert.ok(/mod\.addEventListener\('error', function\(\)\{ clearTimeout\(slow\); clearTimeout\(fail\);/.test(html), 'a failed bundle clears the still-loading and give-up timers, so the message cannot flip back');
assert.ok(/if\(boot && boot\.isConnected\) boot\.remove\(\)/.test(html), 'the screen removes itself');
assert.ok(/boot\.classList\.add\('is-done'\)/.test(html), 'it closes itself');
assert.ok(/if\(line\) line\.textContent='The world did not load\.'; if\(retry\) retry\.hidden=false;/.test(html), 'a failed load says so and offers the button');
assert.ok(/if\(retry\) retry\.onclick=function\(\)\{ location\.reload\(\); \}/.test(html), 'the retry reloads');
assert.ok(/setTimeout\(function\(\)\{ if\(!done && line\) line\.textContent='Still loading/.test(html), 'a slow load says it is slow instead of freezing');

console.log('boot screen: ok');
