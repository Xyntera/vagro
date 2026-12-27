/* WHAT DOES A PLAYER SEE WHEN THE JOIN ITSELF FAILS? (#1462 follow-up)

   The world failing is handled with a banner and a retry. The join is the one that can leave a player on a card, so this fails
   the join at the transport from before the first navigation, presses Play the way a player does, and records what happens:
   whether the world starts anyway (the source has an offline fallback - `apiDown`, a local account, +15 points), whether anything
   on screen tells the player their progress is not being saved, whether the join is retried, and whether it succeeds once the
   interception is lifted.

   IT ASSERTS, AND IT CAN FAIL. The interception must have caught the join; the page must reach a state it can be read in; the
   player must be told something rather than left guessing; and a join request must exist after the lift. Setting RIG_JOIN_PATTERN
   to a pattern that matches nothing makes the first of those fail on purpose, which is how the red path was checked.

   Runs on a marked rig account against production and changes nothing a player sees. */

import { spawn } from 'node:child_process';
import { markHeaders } from './lib/mark.mjs';
import { str } from '../../safe-read.js'; /* the guarded error reader the whole tree uses */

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

/* fail every /api/join from here on, and count what was asked for */
let paused = 0, failedOk = 0;
const failErr = [], loadFailed = [], exceptions = [];
const base = ws.onmessage;
ws.onmessage = (m) => {
  let msg; try { msg = JSON.parse(m.data); } catch { return base(m); }
  if (msg.method === 'Fetch.requestPaused') {
    paused++;
    /* the outcome of the fail is recorded, not assumed: a failRequest that silently did nothing would leave the fetch pending and
       the probe would report a defect the probe caused */
    send('Fetch.failRequest', { requestId: msg.params.requestId, errorReason: 'Failed' }, sessionId)
      .then(() => { failedOk++; }).catch((e) => { failErr.push(str(e, 'message').slice(0, 60)); });
    return;
  }
  if (msg.method === 'Network.loadingFailed') { loadFailed.push((msg.params.errorText || '') + ' ' + (msg.params.type || '')); }
  if (msg.method === 'Runtime.exceptionThrown') { exceptions.push(String((msg.params.exceptionDetails && msg.params.exceptionDetails.text) || '').slice(0, 120)); }
  base(m);
};
const pattern = process.env.RIG_JOIN_PATTERN || '*/api/join';
const problems = [];
const check = (ok, msg) => { if (!ok) problems.push(msg); console.log((ok ? 'CHECK ok   ' : 'CHECK FAIL ') + msg); };
await S('Fetch.enable', { patterns: [{ urlPattern: pattern, requestStage: 'Request' }] });

await S('Page.navigate', { url: BASE + '/play?capture' });
await sleep(14000);
const pressed = await evaluate(`(() => { const box = document.getElementById('ob-adult'); if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
  const join = document.getElementById('ob-join'); if (!join) return 'no #ob-join'; const r = join.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), disabled: join.disabled }); })()`);
console.log('PRESS ' + pressed);
if (pressed && pressed.startsWith('{')) {
  const b = JSON.parse(pressed);
  for (const type of ['mousePressed', 'mouseReleased']) { await S('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(120); }
}
/* SAMPLE THE CARD OVER TIME, because "disabled" at one instant cannot tell a 12-second stall from a permanently dead button */
for (const t of [3, 6, 9, 12, 18, 24, 30]) {
  await sleep(t === 3 ? 3000 : 3000);
  const s = await evaluate(`JSON.stringify({ stage: (window.__game && window.__game.state) ? window.__game.state.stage : null,
    btn: (() => { const b = document.getElementById('ob-join'); return b ? !!b.disabled : null; })(),
    canvasStage: /VAGRO . X Layer/.test(document.body.innerText || '') })`);
  console.log('T+' + t + 's ' + s);
}
const state = await evaluate(`JSON.stringify({ body: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 240), canvas: !!document.querySelector('canvas'),
  toast: (document.querySelector('#toasts') || {}).innerText || '', netBanner: (() => { const b = document.getElementById('net-banner'); return b ? { hidden: !!b.hidden, text: (b.innerText || '').slice(0, 80) } : null; })(),
  worldBanner: (() => { const b = document.getElementById('world-connection'); return b ? { hidden: !!b.hidden } : null; })(),
  cardStillUp: /I confirm I am 18|Walk into the world/i.test(document.body.innerText || ''),
  stage: (window.__game && window.__game.state) ? window.__game.state.stage : null,
  apiDown: (window.__game && window.__game.state) ? !!window.__game.state.apiDown : null,
  joinBtn: (() => { const b = document.getElementById('ob-join'); return b ? { disabled: !!b.disabled, hidden: !!b.closest('[hidden]') } : null; })(),
  earlyErr: window.__earlyErr || null })`);
console.log('AFTER FAILED JOIN ' + state);
{ const j = (() => { try { return JSON.parse(state); } catch { return {}; } })();
  check(typeof state === 'string', 'the page could still be read after the failed join');
  check(paused >= 1, 'the interception caught the join (paused ' + paused + ', pattern ' + pattern + ')');
  /* THE FIELD THAT CAUGHT THE BUG. A failRequest that errors leaves the request paused, the fetch pending and the probe measuring
     its own hang - which is exactly what happened once and was reported as a dead button on the site. */
  check(failedOk >= 1 && failErr.length === 0, 'the join was actually failed, not left hanging (failRequest ok=' + failedOk + ' err=' + JSON.stringify(failErr) + ')');
  check(j.cardStillUp === true || j.canvas === true, 'the player is either still on the card or in the world, not on a dead screen');
  /* the banner's text exists in the DOM even when the banner is hidden, so only its visible state counts - reading the text alone
     made this check pass on a page that told the player nothing */
  const bannerText = (j.netBanner && j.netBanner.hidden === false) ? j.netBanner.text : '';
  const told = /not saved|offline|connection|try again|could not|failed/i.test((j.body || '') + ' ' + (j.toast || '') + ' ' + bannerText);
  check(told, 'the player is told something about the failed join rather than left guessing'); }

console.log('JOIN REQUESTS paused=' + paused + ' failRequest_ok=' + failedOk + ' failRequest_err=' + JSON.stringify(failErr));
console.log('LOAD FAILED ' + JSON.stringify(loadFailed.slice(0, 4)));
console.log('PAGE EXCEPTIONS ' + JSON.stringify(exceptions.slice(0, 4)));
await S('Fetch.disable');
await sleep(12000);
const after = await evaluate(`JSON.stringify({ body: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 200), canvas: !!document.querySelector('canvas'),
  joins: (performance.getEntriesByType('resource') || []).filter((r) => /api\\/join/.test(r.name)).length })`);
console.log('AFTER LIFT ' + after);
{ const j = (() => { try { return JSON.parse(after); } catch { return {}; } })();
  check(typeof j.joins === 'number' && j.joins >= 1, 'a join request exists after the lift: ' + j.joins); }
if (problems.length) { console.log('PROBE FAILED ' + problems.length + ': ' + problems.join(' | ')); process.exit(1); }
console.log('DONE tag=' + TAG);
process.exit(0);
