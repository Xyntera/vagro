/* WHY A FRESH SESSION NEVER ACKS ITS CITY, and where the first 163 seconds go before the goal line draws.

   TWO QUESTIONS, ONE INSTRUMENT, because they may be one bug. `_pingAckGen` starts at -1 for a logged-in session (app.js:7384)
   and is set only when a ping reply's generation still matches the city generation (app.js:3929 captures `g`, 3997 compares it),
   and the collect loop skips every pickup while `_pingAckGen !== _cityGen` (app.js:5750). On the one real session that has the
   beat, session start to the goal line drawn is 163 s against a 21 s first collect, so the line may be waiting on the same flag.

   WHAT IT DOES: hooks fetch and XHR before the page's own scripts run, records every `/ping` request body and reply body, joins
   the way a player does, then samples the state flags every 2 s for a minute and prints both. It answers "what did the server
   say" and "what did the client do with it" rather than inferring either from a column.

   WHAT IT DOES NOT DO: it does not decide whether the behaviour is wrong. It reports the reply fields that the ack condition
   tests - the generation, the city, `positionAccepted`, `positionSuppressed` - so the next reader can see which one failed.

   MEASURED, two runs on 30 Dec 2026 against production, and this is what it found:

     - EVERY ping reply on a fresh session is `{"positionAccepted":false,"at":null,...}` - from the first ping to the last, and
       still `false` after the player has walked (`movedEver:true` in the request body).
     - `_pingAckGen` therefore never leaves -1 while `_cityGen` is 1, for the whole session. The client's handler enters the
       refused-position branch, finds `at` null, and returns before the line that acks the city generation (app.js:3984-3997).
     - The consequence is the gate at app.js:5750: `_pingAckGen !== _cityGen` skips every pickup. `_pickupsReady` is true,
       nothing is paused or held, and the player can stand on a live pickup - it will never be taken, and nothing tells them.

   SO THE FOUR-OF-FIVE FIGURE THE OLD DRIVER REPORTED WAS VERY LIKELY THE INSTRUMENT, not a rig limit: a session whose position
   the server refuses cannot collect anything at all. Whether real sessions hit the same branch is the next question and it is
   answerable from this data - the real population collects at a 21 s median, so their positions are accepted, which means the
   branch bites only the sessions whose position is refused and they are silent about it.

   NOT FIXED HERE, deliberately: making the ack independent of the position refusal is a behaviour change on the hot path and
   needs its own evidence and its own test. This driver is that evidence. */
import { spawn } from 'node:child_process';
import { markHeaders } from './lib/mark.mjs';

const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const TAG = 'ack' + Date.now().toString(36).slice(-5);
const PORT = 9300 + Math.floor(Math.random() * 400);
const SECONDS = Number(process.env.WATCH_S || 60);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = '/usr/bin/google-chrome';
const args = ['--headless=new', '--no-sandbox', `--user-data-dir=/tmp/rig-chrome-${TAG || 'sr'}`, '--disable-dev-shm-usage', '--mute-audio',
  '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--window-size=412,915', `--remote-debugging-port=${PORT}`, 'about:blank'];

const chrome = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'ignore'] });
process.on('exit', () => { try { chrome.kill('SIGKILL'); } catch {} });

async function wsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const j = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
      if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error('chrome did not open a debugging port');
}
const ws = new WebSocket(await wsUrl());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
ws.onmessage = (m) => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++seq;
  pending.set(id, (msg) => (msg.error ? rej(new Error(method + ': ' + msg.error.message)) : res(msg.result)));
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);
const evaluate = async (expression) => {
  const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('page threw: ' + (r.exceptionDetails.text || ''));
  return r.result && r.result.value;
};

await S('Network.enable');
await S('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) });
await S('Page.enable');
await S('Runtime.enable');

/* BEFORE THE PAGE'S OWN SCRIPTS: keep the last few ping exchanges, request and reply, so the ack condition can be read from what
   the server actually said rather than from what the client stored. */
await S('Page.addScriptToEvaluateOnNewDocument', {
  source: `(() => {
    window.__pings = [];
    const keep = (u, req, res) => {
      try { if (!/\\/ping$/.test(u)) return; window.__pings.push({ at: Math.round(performance.now()), req: req ? String(req).slice(0, 300) : null, res: res ? String(res).slice(0, 600) : null }); if (window.__pings.length > 6) window.__pings.shift(); } catch (e) {}
    };
    const f = window.fetch;
    window.fetch = async function (input, init) {
      const u = typeof input === 'string' ? input : (input && input.url) || '';
      const body = init && init.body ? String(init.body) : null;
      const r = await f.apply(this, arguments);
      try { const c = r.clone(); c.text().then((t) => keep(u, body, t)).catch(() => {}); } catch (e) {}
      return r;
    };
    const xo = XMLHttpRequest.prototype.open, xs = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) { this.__u = u; return xo.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function (b) {
      this.addEventListener('load', () => keep(this.__u || '', b, this.responseText));
      return xs.apply(this, arguments);
    };
  })();`,
});

await S('Page.navigate', { url: BASE + '/play' });
await sleep(9000);
const box = await evaluate(`(() => { const b = document.getElementById('ob-adult'); if (b) { b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); }
  const j = document.getElementById('ob-join'); if (!j) return null; const r = j.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }); })()`);
if (box) {
  const b = JSON.parse(box);
  for (const type of ['mousePressed', 'mouseReleased']) { await S('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(80); }
}
for (let i = 0; i < 60; i++) { if (await evaluate('!!(window.__lk && window.__lk.state && window.__lk.state.account)')) break; await sleep(500); }
const t0 = Date.now();

const sample = () => evaluate(`(() => {
  const st = window.__lk.state;
  let goals = {}; try { goals = JSON.parse(localStorage.getItem('vagro.goals') || '{}'); } catch {}
  const line = document.getElementById('daily-line');
  return JSON.stringify({
    t: Math.round((${Date.now()} - ${t0}) / 100) / 10,
    pingAckGen: st._pingAckGen, cityGen: st._cityGen, city: st.city, ready: !!st._pickupsReady,
    suppressed: !!st._positionSuppressed, snaps: st._positionSnaps || 0,
    goalDay: goals.day || null, collect: (goals.n && goals.n.collect) || 0,
    lineText: line ? (line.innerText || '').trim().slice(0, 40) : null,
    lineShown: line ? !line.hidden && getComputedStyle(line).display !== 'none' : null,
    pings: (window.__pings || []).length,
  });
})()`).then(JSON.parse);

/* MOVE, THEN WATCH. The first ping of a session carries `moving:false, movedEver:false` and the server answers
   `positionAccepted:false, at:null`, which the client's handler treats as a snap it cannot perform and returns before the ack.
   So the question is whether a session that walks ever gets accepted - RIG_MOVE=1 holds W for three seconds first. */
if (process.env.RIG_MOVE) {
  await S('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 });
  await sleep(3000);
  await S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 });
  await sleep(600);
}
const rows = [];
for (let s = 0; s <= SECONDS; s += 2) {
  if (s) await sleep(2000);
  try { rows.push(await sample()); } catch { /* a sample that threw is a gap, not a zero */ }
}
const pings = await evaluate('JSON.stringify(window.__pings || [])').then(JSON.parse).catch(() => []);
console.log(JSON.stringify({ tag: TAG, samples: rows, pings }, null, 1));
const first = rows.find((r) => r.pingAckGen === r.cityGen);
console.log('ACK REACHED: ' + (first ? 'yes at ' + first.t + 's' : 'NO - _pingAckGen never equalled _cityGen in ' + SECONDS + 's'));
process.exit(0);
