/* WHAT THE FRAME LOOP ALLOCATES, MEASURED IN THE PAGE (#1462 follow-up)

   `loop` in public/app.js declares `camPointBlocked` and `camGuard` inside its own body, so both function objects are created every
   frame. This file measures that two ways and prints both, so the claim is checkable by running it:

   1. A microbenchmark in this process (same V8 Chrome ships): the declarations alone, and the full declared-inside-and-called
      shape against the same two functions hoisted. Printed as ns per iteration, which is ns per frame, because a frame runs the
      body once.
   2. CDP heap sampling of the live page for ten seconds of play, aggregated by function, plus the frame count. This says what
      share of the page's allocation is attributable to anything in the frame loop.

   KNOWN LIMIT OF THE WALKER THIS MEASURES: a regex in statement position after `)` - `if (x) /}/.test(y)` - still reads as
   division and truncates the body, because division after `)` is the common case and no keyword list closes that. No such pattern
   exists in public/app.js or server.js today, so it is precautionary. Recorded rather than fixed: a heuristic that grows until it
   is wrong in a new way is worse than a documented limit.

   IT PRINTS THE ACTUAL RENDERER. The rig renders through swiftshader, a software rasteriser, so the per-frame figures below are
   the software renderer's and not a phone's; the RENDERER line reads that from the page rather than asserting it here. That
   inflates the per-frame total, which makes the declarations look SMALLER as a share, not larger - the microbenchmark is the
   load-bearing number for the allocation itself.

   Runs on a marked rig account against production and changes nothing.

   Usage: node ops/rig/run.mjs ops/rig/alloc-profile.mjs */

import { spawn } from 'node:child_process';
import { markHeaders } from './lib/mark.mjs';

const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const TAG = 'funnel' + Date.now().toString(36).slice(-5);
const PORT = 9300 + Math.floor(Math.random() * 400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = '/usr/bin/google-chrome';

const args = [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio',
  '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--window-size=412,915', `--remote-debugging-port=${PORT}`, 'about:blank',
];

const chrome = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'ignore'] });
process.on('exit', () => { try { chrome.kill('SIGKILL'); } catch {} });

async function wsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      const j = await r.json();
      if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error('chrome did not open a debugging port');
}

const ws = new WebSocket(await wsUrl());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0;
const pending = new Map();
const netLog = [];
const consoleLog = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === 'Network.responseReceived' && /\/api\//.test(msg.params.response.url)) {
    netLog.push(msg.params.response.status + ' ' + msg.params.response.url.replace(BASE, ''));
  }
  if (msg.method === 'Network.requestWillBeSent' && /\/api\/(join|session|funnel)/.test(msg.params.request.url)) {
    netLog.push('-> ' + msg.params.request.method + ' ' + msg.params.request.url.replace(BASE, ''));
  }
  /* THE BODY, NOT JUST THE URL. A session-goal POST that returns 200 and leaves its column empty cannot be explained from the
     response: the field it named and the session id it carried are both in the request. Same for the ping, which is where the
     load sample rides. */
  if (msg.method === 'Network.requestWillBeSent' && msg.params.request.postData && /\/api\//.test(msg.params.request.url)) {
    const u = msg.params.request.url.replace(BASE, '');
    if (/session-goal|\/ping$/.test(u)) netLog.push('-> ' + msg.params.request.method + ' ' + u + ' ' + String(msg.params.request.postData).slice(0, 240));
  }
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    consoleLog.push(msg.params.type + ': ' + msg.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 200));
  }
  if (msg.method === 'Log.entryAdded') consoleLog.push(msg.params.entry.level + ': ' + String(msg.params.entry.text).slice(0, 200));
};
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++seq;
  pending.set(id, (msg) => (msg.error ? rej(new Error(method + ': ' + msg.error.message)) : res(msg.result)));
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);

/* MARK BEFORE THE FIRST NAVIGATION: an unmarked headless join is a failure, not a default. */
const headers = markHeaders(TAG);
await S('Network.enable');
await S('Network.setExtraHTTPHeaders', { headers });
await S('Page.enable');
await S('Runtime.enable');
await S('Log.enable');

const evaluate = async (expression) => {
  const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return r.result && r.result.value;
};

await S('Page.navigate', { url: BASE + '/play' });
await sleep(9000); /* the world builds and the join lands */

const before = await evaluate(`JSON.stringify({
  buttons: Array.from(document.querySelectorAll('button, [role=button], a')).map(e => (e.textContent || '').trim()).filter(Boolean).slice(0, 12),
  bodyStart: (document.body.innerText || '').slice(0, 200),
})`);
console.log('AFTER LOAD ' + before);

/* the landing card offers one way in; press the thing that says Go, the way a thumb would */
const pressed = await evaluate(`(() => {
  const box = document.getElementById('ob-adult');
  if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
  const join = document.getElementById('ob-join');
  if (!join) return 'no #ob-join';
  const r = join.getBoundingClientRect();
  return JSON.stringify({ tag: join.tagName, disabled: join.disabled, text: (join.textContent || '').trim(),
    x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) });
})()`);
console.log('PRESS ' + pressed);
/* A REAL POINTER TAP, not element.click(): the load sample's tap source is written from a trusted pointer event, and a
   programmatic click measures card_tap_ms without setting it - which would make this rig report a defect it caused. */
if (pressed && pressed.startsWith('{')) {
  const b = JSON.parse(pressed);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await S('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 });
    await sleep(70);
  }
}
await sleep(9000); /* the join lands after the world builds */

const joined = await evaluate(`JSON.stringify({
  body: (document.body.innerText || '').slice(0, 160),
  canvas: !!document.querySelector('canvas'),
  url: location.href,
})`);
console.log('AFTER JOIN ' + joined);

const snap = async (label) => {
  const j = await evaluate(`JSON.stringify({
    pill: (() => { const p = document.getElementById('first-goal'); if (!p) return null; const cs = getComputedStyle(p);
      return { text: (p.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 44), hidden: p.hidden, display: cs.display,
        visibility: cs.visibility, done: p.classList.contains('is-done') }; })(),
    line: (() => { const l = document.getElementById('daily-line'); if (!l) return null; const cs = getComputedStyle(l);
      const lab = document.getElementById('daily-label');
      return { text: lab ? (lab.textContent || '').slice(0, 44) : null, hidden: l.hidden, display: cs.display,
        visibility: cs.visibility }; })(),
    card: (() => { const c = document.getElementById('next-thing'); if (!c) return null; const cs = getComputedStyle(c);
      const ln = document.getElementById('next-thing-line');
      return { text: ln ? (ln.textContent || '').slice(0, 40) : null, hidden: c.hidden, display: cs.display, visibility: cs.visibility }; })(),
    hint: (() => { const h = document.getElementById('move-hint'); if (!h) return null; const cs = getComputedStyle(h);
      return { text: (h.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 44), hidden: h.hidden, display: cs.display, visibility: cs.visibility }; })(),
    readable: (document.body.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 130),
    goalPosts: ${JSON.stringify(0)},
  })`);
  console.log('SLOT ' + label + ' ' + j);
};

/* 1. THE MICROBENCHMARK. Two shapes of the same work, and the declarations on their own with nothing called. */
{
  const N = 2000000;
  const worldData = { colliders: [{ x: 0, z: 0, hw: 2, hd: 2, h: 3 }, { x: 5, z: 5, r: 1.5, h: 2 }] };
  function loopInside(i) {
    function blocked(x, y, z) {
      const cs = worldData && worldData.colliders; if (!cs) return false;
      for (const c of cs) { if (c.off) continue; const top = typeof c.h === 'number' ? c.h : 1e9; if (y > top) continue;
        if (c.hw !== undefined) { if (Math.abs(x - c.x) < c.hw + .7 && Math.abs(z - c.z) < c.hd + .7) return true; }
        else if (typeof c.r === 'number' && Math.hypot(x - c.x, z - c.z) < c.r + .7) return true; }
      return false;
    }
    function guard(x, z) { return blocked(x, 1.6, z) ? 1 : 2; }
    return guard(i & 7, i & 3);
  }
  function blockedH(x, y, z) {
    const cs = worldData && worldData.colliders; if (!cs) return false;
    for (const c of cs) { if (c.off) continue; const top = typeof c.h === 'number' ? c.h : 1e9; if (y > top) continue;
      if (c.hw !== undefined) { if (Math.abs(x - c.x) < c.hw + .7 && Math.abs(z - c.z) < c.hd + .7) return true; }
      else if (typeof c.r === 'number' && Math.hypot(x - c.x, z - c.z) < c.r + .7) return true; }
    return false;
  }
  function guardH(x, z) { return blockedH(x, 1.6, z) ? 1 : 2; }
  function loopHoisted(i) { return guardH(i & 7, i & 3); }
  function loopDeclareOnly() { function blocked() {} function guard() {} return 1; }
  const time = (f) => { const t = process.hrtime.bigint(); let s = 0; for (let i = 0; i < N; i++) s += f(i); return { ms: Number(process.hrtime.bigint() - t) / 1e6, s }; };
  const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const stat = (a) => { const m = median(a), lo = Math.min(...a), hi = Math.max(...a);
    const mean = a.reduce((x, y) => x + y, 0) / a.length;
    const sd = Math.sqrt(a.reduce((x, y) => x + (y - mean) * (y - mean), 0) / a.length);
    return { m, lo, hi, sd }; };
  /* THE SPREAD IS PRINTED BECAUSE THE ABSOLUTE NUMBERS MOVE BETWEEN RUNS. Two runs of this file printed 3.2 and 6.3 ns for the
     same case: the noise is wider than the gap being argued, so a bare ns figure invites a reader to compare across runs when the
     only thing that repeats is the RATIO. The ratio is printed for that reason, with its own spread. */
  const out = {};
  for (const [name, f] of [['declared inside + called', loopInside], ['hoisted + called', loopHoisted], ['declared inside, not called', loopDeclareOnly]]) {
    for (let w = 0; w < 3; w++) time(f);
    const runs = []; for (let r = 0; r < 7; r++) runs.push(time(f).ms * 1e6 / N);
    const st = stat(runs); out[name] = st;
    console.log('BENCH ' + name.padEnd(30) + ' median ' + st.m.toFixed(1) + ' ns/iter  min ' + st.lo.toFixed(1) + '  max ' + st.hi.toFixed(1) + '  sd ' + st.sd.toFixed(1) + '  (7 runs, ' + N + ' iterations each)');
  }
  const ratios = [];
  for (let r = 0; r < 7; r++) { const a = time(loopInside).ms, b = time(loopHoisted).ms; ratios.push(a / b); }
  const rt = stat(ratios);
  console.log('BENCH ratio inside/hoisted      median ' + rt.m.toFixed(2) + '  min ' + rt.lo.toFixed(2) + '  max ' + rt.hi.toFixed(2) + '  sd ' + rt.sd.toFixed(2) + '  (>1 means declaring inside costs more; the ratio is the number that repeats across runs)');
}

/* 2. THE PAGE. Frames and allocation over ten seconds of play, and the renderer that produced them. */
await evaluate('window.__f=0; (function tick(){ window.__f++; requestAnimationFrame(tick); })();');
const renderer = await evaluate(`(() => { try { const c = document.createElement('canvas');
  const gl = c.getContext('webgl') || c.getContext('experimental-webgl'); if (!gl) return 'no webgl';
  const d = gl.getExtension('WEBGL_debug_renderer_info');
  return d ? String(gl.getParameter(d.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER)); } catch (e) { return 'unreadable'; } })()`);
console.log('RENDERER ' + renderer + (String(renderer).toLowerCase().includes('swiftshader') ? ' - software, not a phone' : ''));
await S('HeapProfiler.enable');
await S('HeapProfiler.startSampling', { samplingInterval: 64 });
await S('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, text: 'w' });
await sleep(10000);
await S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 });
const prof = await S('HeapProfiler.stopSampling');
const frames = await evaluate('window.__f');
const byFn = new Map();
let total = 0;
(function walk(node) {
  const cf = node.callFrame || {};
  const name = (cf.functionName || '(anonymous)') + (cf.url ? ' @' + String(cf.url).split('/').pop() : '');
  const size = node.selfSize || 0;
  if (size) { byFn.set(name, (byFn.get(name) || 0) + size); total += size; }
  for (const c of node.children || []) walk(c);
})(prof.profile.head);
const INTERVAL = 64;
console.log('FRAMES ' + frames + ' over 10 s (' + (frames / 10).toFixed(1) + ' fps)');
console.log('TOTAL ' + total + ' B sampled, ' + Math.round(total / (frames || 1)) + ' B per frame');
for (const [n, v] of [...byFn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)) {
  console.log('ALLOC ' + String(v).padStart(9) + ' B  ' + (100 * v / total).toFixed(2) + '%  n~' + Math.round(v / INTERVAL) + '  ' + n);
}
try { ws.close(); } catch {}
try { chrome.kill('SIGKILL'); } catch {}
console.log('DONE tag=' + TAG);
process.exit(0);
