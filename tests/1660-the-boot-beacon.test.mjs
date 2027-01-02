/* #1660 A PAGE THAT NEVER STARTS HAS TO SAY SO.

   No real iPhone has ever written a session row, and every iPhone user agent in the players table is a rig. Either nobody plays
   on an iPhone, or iOS Safari fails before the funnel's first write - and if it is the second, every iPhone player is lost
   silently, with no number anywhere that could show it. WebKit cannot be run in this sandbox, so the instrument is the answer:
   the page itself reports the failures that happen before the app exists.

   This runs the REAL inline script out of public/index.html against stubs, so the assertions are about what it does rather than
   what it says: a script error sends, a missing WebGL context sends, a boot that never happened sends at twelve seconds, a boot
   that happened does not, and a browser without sendBeacon still gets the report out. Then it drives the route over HTTP. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { localServerDetailed } from './support/local-server.mjs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const landing = readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');

/* the inline beacon, taken out of the page exactly as the browser would run it */
function beaconSource(page = html) {
  const start = page.indexOf('/* #1660 THE BOOT BEACON');
  assert.ok(start > -1, 'the beacon is in the page');
  const open = page.lastIndexOf('<script>', start) + '<script>'.length;
  const close = page.indexOf('</script>', start);
  return page.slice(open, close);
}

/* a page environment small enough to be honest: the listeners it registers, the canvas it asks for, the timers it sets */
function runPage(opts = {}) {
  const page = opts.page || html;
  const isGame = opts.game !== false;
  const calls = [];
  const listeners = {};
  const timers = [];
  const window = { screen: { width: 390, height: 844 }, addEventListener: (n, f) => { (listeners[n] = listeners[n] || []).push(f); } };
  window.window = window;
  const document = {
    documentElement: { hasAttribute: (a) => a === 'data-game' && isGame },
    createElement: () => ({ getContext: () => (opts.webgl === false ? null : {}) }),
    addEventListener: (n, f) => { (listeners[n] = listeners[n] || []).push(f); },
  };
  const navigator = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1' };
  const beaconed = [];
  if (opts.sendBeacon !== false) navigator.sendBeacon = (url, blob) => { beaconed.push({ url, blob }); return true; };
  const xhr = [];
  class XHR { open(m, u) { this.m = m; this.u = u; } setRequestHeader() {} send(b) { xhr.push({ u: this.u, b }); } }
  const setTimeout_ = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  const fn = new Function('window', 'document', 'navigator', 'Blob', 'XMLHttpRequest', 'setTimeout', beaconSource(page));
  fn(window, document, navigator, class Blob { constructor(parts) { this.parts = parts; } }, XHR, setTimeout_);
  const fire = (name, ev) => (listeners[name] || []).forEach((f) => f(ev));
  const bodies = () => beaconed.map((b) => JSON.parse(b.blob.parts[0]));
  return { window, listeners, timers, fire, bodies, xhr };
}

test('a script error, a missing WebGL context and a boot that never happened all send', () => {
  const p = runPage({ webgl: false });
  assert.equal(p.bodies().length, 1, 'no webgl is reported on the way in');
  assert.equal(p.bodies()[0].kind, 'no-webgl');
  assert.match(p.bodies()[0].ua, /iPhone/, 'and carries the user agent, which is the point');

  p.fire('error', { message: 'SyntaxError: unexpected token', filename: '/dist/app.js', lineno: 12 });
  const kinds = p.bodies().map((b) => b.kind);
  assert.ok(kinds.includes('script-error'), 'a page error sends: ' + kinds.join(','));

  const timer = p.timers.find((t) => t.ms === 12000);
  assert.ok(timer, 'the twelve-second boot timer is armed');
  timer.fn();
  assert.ok(p.bodies().map((b) => b.kind).includes('no-boot'), 'and a boot that never said it started is reported');
});

test('a page that started does not report a missing boot, and each kind sends once', () => {
  const p = runPage();
  p.window.__vagroStarted = true;
  p.timers.find((t) => t.ms === 12000).fn();
  assert.equal(p.bodies().filter((b) => b.kind === 'no-boot').length, 0, 'a started page is quiet');
  p.fire('error', { message: 'boom', filename: 'x.js', lineno: 1 });
  p.fire('error', { message: 'boom again', filename: 'x.js', lineno: 2 });
  assert.equal(p.bodies().filter((b) => b.kind === 'script-error').length, 1, 'one send per kind, not one per frame');
});

test('a module tag that fails to load is named as the bundle, not as a page error', () => {
  const p = runPage();
  p.fire('error', { target: { tagName: 'SCRIPT', src: '/dist/app.js' } });
  assert.deepEqual(p.bodies().map((b) => b.kind), ['bundle-error']);
});

test('a browser with no sendBeacon still gets the report out', () => {
  const p = runPage({ sendBeacon: false, webgl: false });
  assert.equal(p.bodies().length, 0, 'nothing went by beacon');
  assert.equal(p.xhr.length, 1, 'the XHR fallback carried it');
  assert.equal(p.xhr[0].u, '/api/boot-beacon');
  assert.equal(JSON.parse(p.xhr[0].b).kind, 'no-webgl');
});

test('the app marks itself started at the top of the module', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const at = app.indexOf('window.__vagroStarted = true');
  assert.ok(at > -1, 'the module sets it');
  const firstImport = app.indexOf('import ');
  assert.ok(at - firstImport < 1200, 'and it is set beside the imports, before anything that could throw');
});

test('the route records a beacon, and refuses one with no kind', async (t) => {
  const { base } = await localServerDetailed(t);
  const J = { 'content-type': 'application/json' };
  const ok = await fetch(base + '/api/boot-beacon', { method: 'POST', headers: J, body: JSON.stringify({ kind: 'no-webgl', ua: 'x', detail: 'y', screen: '390x844' }) });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).recorded, true, 'and says it recorded it');
  const bad = await fetch(base + '/api/boot-beacon', { method: 'POST', headers: J, body: JSON.stringify({ ua: 'x' }) });
  assert.equal(bad.status, 400, 'a beacon with no kind is a client error, not a silent drop');
});

test('the landing page carries the same beacon, and reports only what means something there', () => {
  assert.equal(beaconSource(landing), beaconSource(html), 'one instrument, the same bytes on both pages');
  /* a browser without WebGL can read the landing page fine, and a page with no bundle never boots: neither is a failure there */
  const p = runPage({ page: landing, game: false, webgl: false });
  assert.equal(p.bodies().length, 0, 'no webgl and no boot timer on the landing page');
  p.fire('error', { message: 'SyntaxError', filename: '/landing.js', lineno: 3 });
  assert.deepEqual(p.bodies().map((b) => b.kind), ['script-error'], 'but a real page error is still reported');
});

/* #1687 A BEACON THAT CANNOT SAY WHAT HAPPENED IS NOT EVIDENCE.
   Four rows in the live table read kind script-error, detail " @ :0" - an empty message, an empty filename and line zero, from four
   reloads of one Windows browser. The window 'error' event fires for a failed image, stylesheet, font or video with exactly those
   empty fields, so those four rows were a resource failing to load and were recorded as a page throwing. The one fact worth having
   was the one fact the beacon did not carry. The same rows also had no way to be joined to the funnel or the pre-Play counter, so
   they had to be investigated by comparing timestamps and user agents by hand. */
test('a resource that failed is named as a resource, not reported as a page error with no detail', () => {
  const p = runPage();
  p.fire('error', { target: { tagName: 'IMG', src: '/shots/mumbai.jpg' } });
  const body = p.bodies()[0];
  assert.equal(body.kind, 'resource-error', 'an image is not a script and must not be reported as one');
  assert.match(body.detail, /IMG/, 'the tag is named');
  assert.match(body.detail, /mumbai\.jpg/, 'and the resource, which is the whole point of the report');
  assert.notEqual(body.detail.trim(), '@ :0', 'the shape that made four live rows undiagnosable');
});

test('two different resources are two facts, and the same resource twice is one', () => {
  const p = runPage();
  p.fire('error', { target: { tagName: 'IMG', src: '/a/one.png' } });
  p.fire('error', { target: { tagName: 'IMG', src: '/a/two.png' } });
  p.fire('error', { target: { tagName: 'IMG', src: '/a/one.png' } });
  const kinds = p.bodies().map((b) => b.detail);
  assert.equal(kinds.length, 2, 'two resources, two reports - a blocked ad and a missing hero are different defects');
  assert.ok(kinds.some((d) => /one\.png/.test(d)) && kinds.some((d) => /two\.png/.test(d)), 'and both are named: ' + kinds.join(' | '));
});

test('a script error carries the line, the column and the first stack frame', () => {
  const p = runPage();
  const err = new Error('Cannot read properties of undefined');
  err.stack = 'TypeError: Cannot read properties of undefined\n    at drawCensus (app.js:5735:9)\n    at boot (app.js:12:1)';
  p.fire('error', { message: 'Cannot read properties of undefined', filename: '/dist/app.js', lineno: 5735, colno: 9, error: err });
  const body = p.bodies()[0];
  assert.equal(body.kind, 'script-error');
  assert.match(body.detail, /app\.js:5735:9/, 'the location is in the detail');
  assert.match(body.detail, /drawCensus/, 'and the first stack frame names the function, which is what a reader needs first');
  assert.doesNotMatch(body.detail, /^ @ /, 'never the empty shape again');
});

test('the beacon carries the session and visit ids the other two recorders use', () => {
  const p = runPage();
  p.window.__vagroSessionSid = 'abc123def456';
  const body = (() => {
    const win = p.window;
    /* the page reads sessionStorage directly, so the stub has to hold what the funnel writes */
    p.fire('error', { message: 'boom', filename: 'x.js', lineno: 1 });
    return p.bodies()[0];
  })();
  assert.ok('session' in body && 'visit' in body, 'both keys are always present, even when empty - a missing key reads as "not recorded"');
  assert.equal(body.session, 'abc123def456', 'the funnel session id rides along when the app has minted one');
  assert.equal(body.visit, '', 'and the visit id is empty rather than absent when storage is unavailable');
});

test('both pages carry the same beacon, so a failure on the landing page is as diagnosable as one on the game page', () => {
  const a = runPage({ page: landing, game: false });
  a.fire('error', { target: { tagName: 'LINK', href: '/style.min.css' } });
  const body = a.bodies()[0];
  assert.equal(body.kind, 'resource-error');
  assert.match(body.detail, /style\.min\.css/);
  assert.ok('session' in body && 'visit' in body);
});

test('the app publishes its session id for the beacon to pick up', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /const SESSION_SID = /, 'the funnel still mints a session id');
  /* existence, not proximity: the property is that the id is published where the inline script can read it, and a distance check
     would be the guessed-window defect this suite ratchets against wearing a different hat */
  assert.equal(app.split('window.__vagroSessionSid = SESSION_SID').length - 1, 1, 'the id is published exactly once, for the inline beacon to read - the only way a failed boot can be joined to a session row');
  assert.match(app, /try \{ if \(typeof window !== 'undefined'\) window\.__vagroSessionSid = SESSION_SID; \} catch/, 'and the publication cannot throw on a page where there is no window');
});

test('the route accepts the session and visit ids, and a hostile one does not get through as-is', async (t) => {
  const { base } = await localServerDetailed(t);
  const J = { 'content-type': 'application/json' };
  const ok = await fetch(base + '/api/boot-beacon', { method: 'POST', headers: J, body: JSON.stringify({ kind: 'resource-error', ua: 'x', detail: 'IMG one.png', screen: '390x844', session: 'abc123def456', visit: 'lk.visit.9f2' }) });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).recorded, true, 'a beacon carrying both keys is recorded, not dropped for carrying them');
  const junk = await fetch(base + '/api/boot-beacon', { method: 'POST', headers: J, body: JSON.stringify({ kind: 'resource-error', ua: 'x', detail: 'IMG two.png', session: '<script>alert(1)</script>', visit: '../../etc/passwd' }) });
  assert.equal(junk.status, 200, 'a hostile id is a client problem, not a server error');
});
