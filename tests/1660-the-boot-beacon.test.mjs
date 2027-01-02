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
