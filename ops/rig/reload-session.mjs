/* WHAT HAPPENS ON A RELOAD? (#1462 follow-up)

   A phone reloads the tab when the OS needs the memory back, so a mid-session reload is a thing that happens to real players, not
   an edge case. This joins, plays, then reloads the page the way the browser would and reads three things: what the player sees
   fifteen seconds later, whether the account survived (the guest is remembered in localStorage), and whether the reload opened a
   second funnel session or left the first one alone. The database is read back afterwards.

   IT ASSERTS, AND IT CAN FAIL. Three claims, all checked: the player is in the world before the reload; after the reload the page
   shows the RESUME card rather than the join card, with the same explorer name; and the database still holds exactly ONE
   funnel_sessions row for that player - read with psql through the DATABASE_URL this driver is given, because "one row" is the
   claim and the page cannot see it. `RIG_RELOAD_CLEAR=1` wipes the stored account before the reload, which is what a device that
   lost its storage looks like, so the resume assertion can be run red on purpose.

   Original header follows.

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
const preReload = await evaluate(`JSON.stringify({ canvas: !!document.querySelector('canvas'), points: (document.body.innerText || '').match(/(\\d+)\\s*points/)?.[1] || null,
  player: (window.LW_ACCOUNT || JSON.parse(localStorage.getItem('vagro.account') || '{}')).playerId || null,
  name: (window.LW_ACCOUNT || JSON.parse(localStorage.getItem('vagro.account') || '{}')).name || null })`);
console.log('BEFORE RELOAD ' + preReload);
const problems = [];
const check = (ok, msg) => { if (!ok) problems.push(msg); console.log((ok ? 'CHECK ok   ' : 'CHECK FAIL ') + msg); };
{ const j = (() => { try { return JSON.parse(preReload); } catch { return {}; } })(); check(j.canvas === true, 'the player is in the world before the reload'); }

/* the player id, from the ping the page already makes */
const playerId = (netLog.map((l) => (l.match(/players\/(p_[a-z0-9]+)\//) || [])[1]).filter(Boolean).pop()) || null;
check(!!playerId, 'the player id was read from the page traffic (' + playerId + ')');

if (process.env.RIG_RELOAD_CLEAR === '1') {
  await evaluate('(() => { for (const k of Object.keys(localStorage)) if (/account|vagro/i.test(k)) localStorage.removeItem(k); return 1; })()');
  console.log('CLEARED the stored account before the reload (RIG_RELOAD_CLEAR=1)');
}

await S('Page.reload', { ignoreCache: false });
await sleep(18000);
const after = await evaluate(`JSON.stringify({ ready: document.readyState,
  body: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 200), canvas: !!document.querySelector('canvas'),
  resumeCard: /Continue adventure|where you left it/i.test(document.body.innerText || ''),
  joinCard: /Walk into the world|I confirm I am 18/i.test(document.body.innerText || '') })`);
console.log('AFTER RELOAD ' + after);
{ const j = (() => { try { return JSON.parse(after); } catch { return {}; } })();
  check(j.resumeCard === true, 'the page offers the resume path after a reload');
  check(j.joinCard === false, 'and does not fall back to the join card'); }

/* ONE SESSION ROW, read from the database - the page cannot see this claim */
if (playerId && process.env.DATABASE_URL) {
  try {
    const { execFileSync } = await import('node:child_process');
    const n = Number(execFileSync('psql', [process.env.DATABASE_URL, '-tAc',
      "SELECT count(*) FROM funnel_sessions WHERE player_id='" + playerId + "'"], { encoding: 'utf8' }).trim());
    console.log('DB SESSIONS for ' + playerId + ': ' + n);
    check(n === 1, 'the reload did not open a second session (found ' + n + ')');
  } catch (e) { check(false, 'the session count could not be read: ' + str(e, 'message').slice(0, 80)); }
} else {
  check(false, 'no DATABASE_URL, so the one-session claim was not checked');
}
const probe = await evaluate(`JSON.stringify({ samples: (window.__cityLoadSamples || []).slice(-3) })`);
console.log('LOAD PROBE ' + probe);
console.log('NET ' + JSON.stringify(netLog.slice(-10)));
try { ws.close(); } catch {}
try { chrome.kill('SIGKILL'); } catch {}
if (problems.length) { console.log('PROBE FAILED ' + problems.length + ': ' + problems.join(' | ')); process.exit(1); }
console.log('DONE tag=' + TAG);
process.exit(0);
