/* WHAT THE FRAME LOOP ALLOCATES, MEASURED IN THE PAGE (#1462 follow-up)

   `loop` declares `camPointBlocked` and `camGuard` inside its own body, so both function objects are created every frame. A
   microbenchmark says that is nanoseconds; a microbenchmark is not the page. This samples the live heap for ten seconds of play
   through CDP's heap sampler and prints the allocation attributed to each function, with the share taken by the frame loop and by
   the two declarations inside it. Also counts frames, so the per-frame figure is real rather than assumed.

   Original header follows.

   WHICH NODE DRAWS THE FIRST INSTRUCTION? (#1462ae follow-up)

   A fresh session's visible text carries "Stamp · N m" while the four surfaces a previous probe mapped - the move hint, the
   mission pill (#first-goal), the daily line (#daily-line) and the next-thing card (#next-thing) - all read hidden. So the
   instruction is drawn by something else, or one of those reads hidden while a descendant is visible.

   This walks every element in the document, keeps the ones whose OWN text node mentions the instruction, and prints for each:
   the tag, id and class, its own hidden/display/visibility, its box, and the chain of ancestors with ids. That names the
   element instead of guessing at it.

   Does not change anything. Reads the page.

   Original header follows.

   DOES A FIRST-SESSION PLAYER EVER SEE THE DAILY GOAL LINE? (#1462ae follow-up)

   `goal_offered` is null on a fresh arrival because the mission pill owns the HUD slot and the daily-line render returns before
   the write that logs an offered goal. That explains the column. This answers the product question underneath it: is the pill a
   replacement for the daily line across the whole first session, or does the line ever appear?

   It joins the way a player does, then samples the two surfaces every 3 s for 36 s: the pill's text, whether it is hidden and
   whether it reads done; the daily line's text, its hidden attribute and its computed display and visibility (the CSS hides the
   line whenever the pill is up). Every session-goal POST body is captured too, so "did the client ever say offered" is read from
   the wire rather than inferred from a column.

   Does not answer whether this is right or wrong. It answers whether it happens.

   Original driver header follows.

   Does the funnel record a player who actually plays?

   The question this answers, and nothing else: a fresh account opens /play, taps the first-move card, and moves. What lands in
   `funnel_sessions` for that account? Every sample column the recorder is supposed to write is read back and printed, so an empty
   column is a fact about the instrument rather than a guess.

   Not a retention measurement. A rig is not a person; this says whether the surface that would record a person's first minute is
   armed, which is the thing every retention number after it depends on.

   CDP over node's built-in WebSocket: no puppeteer in this sandbox, and a driver that needs an uninstalled package is a driver
   that does not run. The account is marked with the rig key before the first navigation, per ops/rig/lib/cdp.mjs. */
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

/* count frames for ten seconds of play, and sample the heap for the same stretch */
await evaluate('window.__f=0; window.__fr=0; (function tick(){ window.__f++; requestAnimationFrame(tick); })();');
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
  const size = (node.selfSize || 0);
  if (size) { byFn.set(name, (byFn.get(name) || 0) + size); total += size; }
  for (const c of node.children || []) walk(c);
})(prof.profile.head);
const top = [...byFn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
const INTERVAL = 64;
console.log('FRAMES ' + frames + ' over 10 s (' + (frames / 10).toFixed(1) + ' fps)');
console.log('TOTAL sampled allocation ' + total + ' bytes');
for (const [n, v] of top) console.log('ALLOC ' + String(v).padStart(9) + ' B  ' + (100 * v / total).toFixed(2) + '%  n~' + Math.round(v / INTERVAL) + '  ' + n);
console.log('PERFRAME ' + JSON.stringify([...byFn.entries()].map(([n, v]) => [n, Math.round(v / INTERVAL / (frames || 1))]).filter(([, per]) => per >= 1).sort((a, b) => b[1] - a[1]).slice(0, 12)));
const loopLine = [...byFn.entries()].filter(([n]) => /\bloop\b/.test(n));
console.log('LOOP-SITE ' + JSON.stringify(loopLine));
try { ws.close(); } catch {}
try { chrome.kill('SIGKILL'); } catch {}
console.log('DONE tag=' + TAG);
process.exit(0);
