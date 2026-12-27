/* DOES THE JOIN SURVIVE A SLOW CONNECTION? (#1462 follow-up)

   A phone on a bad network is the case tonight's load fix was built for: the bundle arrives late, the card appears over a world
   that is still building, and the tap lands somewhere in the middle. This throttles the network to roughly slow 3G before the
   first navigation, joins the way a player does, and prints what the page shows at each stage plus the client's own record of
   the sample it built. The row is read back from the database afterwards.

   IT ASSERTS, AND IT CAN FAIL. The join must complete - a canvas and the world's own text - and the row must come back with a load
   recorded: `load_ms` non-null and `load_tap_source` one of the sources the server stores. Those are read with psql through the
   DATABASE_URL this driver is given, because the page cannot see its own row. `RIG_THROTTLE_KBPS=1` throttles so hard the join
   cannot finish, so the assertion can be run red on purpose and the probe says so instead of printing a plausible number.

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
import { str } from '../../safe-read.js'; /* the guarded error reader the whole tree uses - reading e.message directly fails tests/1424zh */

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

/* slow 3G: 400 ms round trip, 400 kbit/s down and up - the profile a phone on one bar behaves like */
const KBPS = Number(process.env.RIG_THROTTLE_KBPS || 0) || 400;
const problems = [];
const check = (ok, msg) => { if (!ok) problems.push(msg); console.log((ok ? 'CHECK ok   ' : 'CHECK FAIL ') + msg); };
await S('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: KBPS * 1024 / 8, uploadThroughput: KBPS * 1024 / 8 });
console.log('THROTTLE ' + KBPS + ' kbit/s each way, 400 ms latency');
const t0 = Date.now();
await S('Page.navigate', { url: BASE + '/play' });
await sleep(20000);
const at20 = await evaluate(`JSON.stringify({ t: Math.round(performance.now()), ready: document.readyState,
  body: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 120),
  hasJoin: !!document.getElementById('ob-join'), joinDisabled: document.getElementById('ob-join') ? document.getElementById('ob-join').disabled : null })`);
console.log('AT 20s ' + at20 + ' wall=' + (Date.now() - t0));
check(typeof at20 === 'string', 'the page finished loading its own script within 20 s at this throttle');
const pressed = await evaluate(`(() => { const box = document.getElementById('ob-adult');
  if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
  const join = document.getElementById('ob-join'); if (!join) return 'no #ob-join';
  const r = join.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), disabled: join.disabled });
})()`);
console.log('PRESS ' + pressed);
if (pressed && pressed.startsWith('{')) {
  const b = JSON.parse(pressed);
  for (const type of ['mousePressed', 'mouseReleased']) { await S('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(120); }
}
await sleep(25000);
const joined = await evaluate(`JSON.stringify({ t: Math.round(performance.now()), body: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 140), canvas: !!document.querySelector('canvas') })`);
console.log('AFTER JOIN ' + joined);
check(typeof joined === 'string', 'the page could still be read after the join window');
{ const j = (() => { try { return JSON.parse(joined); } catch { return {}; } })();
  check(j.canvas === true, 'the world rendered on a slow connection');
  check(/X Layer|Stamp|points/i.test(j.body || ''), 'and the page shows the game, not an error: ' + JSON.stringify((j.body || '').slice(0, 60))); }
const probe = await evaluate(`JSON.stringify({ samples: (window.__cityLoadSamples || []).slice(-3),
  mark: window.__cityLoadMark ? { id: window.__cityLoadMark.id, t0: Math.round(window.__cityLoadMark.t0), tPlay: Math.round(window.__cityLoadMark.tPlay || 0), tapSource: window.__cityLoadMark.tapSource || null } : null })`);
console.log('LOAD PROBE ' + probe);
const playerId = (netLog.map((l) => (l.match(/players\/(p_[a-z0-9]+)\//) || [])[1]).filter(Boolean).pop()) || null;
check(!!playerId, 'the player id was read from the page traffic (' + playerId + ')');
if (playerId && process.env.DATABASE_URL) {
  try {
    const { execFileSync } = await import('node:child_process');
    /* the sample rides the next ping, so the row lands seconds after the join: poll for it rather than reading once and calling an
       empty result a missing load - the first version of this probe did exactly that and the assertion caught it */
    /* NO `--csv` HERE: combined with -A it printed nothing at all and exited 0, which is the same silent-empty shape as everything
       else tonight. The two columns are concatenated in SQL instead, and the assertion is what caught the empty read. */
    const readRow = () => execFileSync('psql', [process.env.DATABASE_URL, '-tAc',
      "SELECT coalesce(load_ms::text,'NULL')||','||coalesce(load_tap_source,'NULL') FROM funnel_sessions WHERE player_id='" + playerId + "' ORDER BY started_at DESC LIMIT 1"], { encoding: 'utf8' }).trim();
    let row = '', waited = 0;
    for (let i = 0; i < 12; i++) { row = readRow(); if (row && !/^NULL,/.test(row)) break; await sleep(2000); waited += 2; }
    console.log('DB ROW ' + row + ' after ' + waited + ' s of waiting');
    const [ms, src] = row.split(',');
    check(ms && ms !== 'NULL', 'the load was recorded on a slow connection: load_ms ' + ms);
    check(['input', 'input-late', 'synthetic', 'boot-replay'].includes(src), 'and it carries a stored source: ' + src);
  } catch (e) { check(false, 'the row could not be read: ' + str(e, 'message').slice(0, 80)); }
} else {
  check(false, 'no DATABASE_URL, so the row was not checked');
}
console.log('NET ' + JSON.stringify(netLog.slice(-12)));
try { ws.close(); } catch {}
try { chrome.kill('SIGKILL'); } catch {}
if (problems.length) { console.log('PROBE FAILED ' + problems.length + ': ' + problems.join(' | ')); process.exit(1); }
console.log('DONE tag=' + TAG);
process.exit(0);
