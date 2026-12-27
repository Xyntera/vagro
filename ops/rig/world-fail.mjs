/* WHAT DOES A PLAYER SEE WHEN THE WORLD REQUEST FAILS OUTRIGHT? (#1462 follow-up)

   The slow-connection probe covered a world that arrives late. This covers one that never arrives: `/api/world` is intercepted and
   failed at the transport, from before the first navigation, so the join happens with no world to join. It records what the page
   shows while it is failing, whether it retries, and whether it recovers on its own once the interception is lifted - the three
   things that decide whether a player on a bad connection is told something or left looking at a screen that does nothing.

   IT ASSERTS, AND IT CAN FAIL. The interception must have paused at least one request before the lift (otherwise the pattern missed
   the URL and the run proves nothing), and after the lift the world must have loaded more requests than were failed - counted from
   `performance.getEntriesByType('resource')`, which only lists real requests, so a cached world cannot fake the recovery. Either
   failure exits non-zero. `RIG_WORLD_PATTERN` changes the pattern so the no-match failure path can be run on purpose.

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

/* fail every /api/world from here on, and count what was asked for */
let paused = 0, failed = 0;
const base = ws.onmessage;
ws.onmessage = (m) => {
  let msg; try { msg = JSON.parse(m.data); } catch { return base(m); }
  if (msg.method === 'Fetch.requestPaused') {
    paused++;
    const id = msg.params.requestId;
    failed++;
    send('Fetch.failRequest', { requestId: id, errorReason: 'Failed' }, sessionId).catch(() => {});
    return;
  }
  base(m);
};
const pattern = process.env.RIG_WORLD_PATTERN || '*/api/world*';
const problems = [];
const check = (ok, msg) => { if (!ok) problems.push(msg); console.log((ok ? 'CHECK ok   ' : 'CHECK FAIL ') + msg); };
await S('Fetch.enable', { patterns: [{ urlPattern: pattern, requestStage: 'Request' }] });

await S('Page.navigate', { url: BASE + '/play' });
await sleep(16000);
const at16 = await evaluate(`JSON.stringify({ ready: document.readyState, body: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 200),
  canvas: !!document.querySelector('canvas'), join: !!document.getElementById('ob-join'), toast: (document.querySelector('#toasts') || {}).innerText || '' })`);
console.log('FAILING AT 16s ' + at16);
const pressed = await evaluate(`(() => { const box = document.getElementById('ob-adult'); if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
  const join = document.getElementById('ob-join'); if (!join) return 'no #ob-join'; const r = join.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), disabled: join.disabled }); })()`);
console.log('PRESS ' + pressed);
if (pressed && pressed.startsWith('{')) {
  const b = JSON.parse(pressed);
  for (const type of ['mousePressed', 'mouseReleased']) { await S('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(120); }
}
await sleep(16000);
const at32 = await evaluate(`JSON.stringify({ body: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 220), canvas: !!document.querySelector('canvas'),
  toast: (document.querySelector('#toasts') || {}).innerText || '', errors: (window.__earlyErr || null),
  banner: (() => { const b = document.getElementById('world-connection'); return b ? { hidden: !!b.hidden, text: (b.innerText || '').replace(/\\s+/g, ' ').trim() } : null; })() })`);
console.log('FAILING AT 32s ' + at32);
/* THE BANNER IS THE PLAYER-VISIBLE HALF OF THE CLAIM, so it is checked rather than read out of innerText by eye. It is created
   lazily by worldConnectionStatus and hidden unless the snapshot is stale and the stage is play. */
{ const j = JSON.parse(at32);
  check(j.banner && j.banner.hidden === false, 'the player is shown the connection banner while the world request is failing');
  check(!!j.banner && /Nearby players are not updating/.test(j.banner.text), 'and it says what is wrong: ' + JSON.stringify(j.banner ? j.banner.text.slice(0, 60) : null));
  check(!!j.banner && /You can keep exploring/.test(j.banner.text), 'and that they can keep playing'); }
console.log('WORLD REQUESTS paused=' + paused + ' failed=' + failed);
check(paused >= 1, 'the interception caught the world request (paused ' + paused + ', pattern ' + pattern + ')');
/* the baseline is taken IMMEDIATELY before the lift, so the comparison is exact rather than a post-lift total against a pre-lift
   failure count that only happens to be smaller */
const beforeLift = await evaluate(`JSON.stringify({ world: (performance.getEntriesByType('resource') || []).filter((r) => /api\\/world/.test(r.name)).length })`);
console.log('BEFORE LIFT ' + beforeLift);
/* lift the interception: does it recover without a reload? */
await S('Fetch.disable');
await sleep(15000);
const after = await evaluate(`JSON.stringify({ body: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 220), canvas: !!document.querySelector('canvas'),
  worldOk: (performance.getEntriesByType('resource') || []).filter((r) => /api\\/world/.test(r.name)).length,
  banner: (() => { const b = document.getElementById('world-connection'); return b ? { hidden: !!b.hidden } : null; })() })`);
console.log('AFTER LIFT ' + after + ' paused_total=' + paused);
{ const j = JSON.parse(after), b = JSON.parse(beforeLift);
  check(typeof j.worldOk === 'number' && typeof b.world === 'number' && j.worldOk > b.world,
    'the world loaded after the lift: ' + (j.worldOk - (b.world || 0)) + ' new world requests after ' + (b.world || 0) + ' before it');
  check(!j.banner || j.banner.hidden === true, 'the banner clears once the world loads again'); }
console.log('NET ' + JSON.stringify(netLog.slice(-14)));
try { ws.close(); } catch {}
try { chrome.kill('SIGKILL'); } catch {}
if (problems.length) { console.log('PROBE FAILED ' + problems.length + ': ' + problems.join(' | ')); process.exit(1); }
console.log('DONE tag=' + TAG);
process.exit(0);
