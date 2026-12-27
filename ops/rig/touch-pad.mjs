/* DOES THE PAD WORK ON TOUCH? (#1462 follow-up)

   Every probe so far has moved the player with a keyboard, which a phone does not have. This joins the way a player does and then
   drags a finger on the left of the stage - the gesture the canvas label tells a touchscreen player to use - and reads back whether
   the game registered movement: the ping bodies carry x, z, moving and movedEver, so a changed position and moving:true is the
   game answering a touch, not a keyboard.

   A keyboard move runs afterwards as a control, so a null result can be told apart from "this rig cannot move at all".

   IT ASSERTS, AND IT CAN FAIL. Each drag must move the player more than 0.35 m - that is the source's own quantum: `_nudgeX` is
   only rewritten once the player has moved past 0.35 m, so a drag that does not clear it reads zero no matter how well the pad
   works. A null read fails too. Either failure exits non-zero, because a probe that prints a number and exits 0 cannot tell anyone
   its instrument broke. `RIG_TOUCH_PX` shortens the drag so the failure path can be run on purpose.

   LIMIT: this is a synthesised touch through CDP, not a finger on real hardware. It proves the touch path handles the gesture; it
   does not prove anything about real touch timing or a real digitiser.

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

await S('Page.navigate', { url: BASE + '/play?capture' });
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
await S('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5, configuration: 'mobile' });

const pingBodies = () => netLog.filter((l) => /\/ping \{/.test(l)).map((l) => l.slice(l.indexOf('{')));
const posOf = (b) => { try { const j = JSON.parse(b); return { x: j.x, z: j.z, moving: j.moving, movedEver: j.movedEver }; } catch { return null; } };

console.log('PINGS BEFORE ' + JSON.stringify(pingBodies().slice(-2).map(posOf)));

/* A FINGER ON THE LEFT OF THE STAGE, AT TWO DRAG LENGTHS, READING THE GAME'S OWN POSITION. Ping bodies arrive every ~3 s, so
   the previous version could not bracket a 1.5 s drag - it read nulls and blurred two drags together. `?capture` exposes
   `window.__game.state`, so the position is read directly and each drag is timed on its own. */
const keys = await evaluate('JSON.stringify(Object.keys((window.__game && window.__game.state) || {}).filter((k) => /pos|x$|z$|px|pz|moved/i.test(k)))');
console.log('STATE KEYS ' + keys);
/* `state` carries no player object, but it carries `_nudgeX`/`_nudgeZ`: the position the idle clock last recorded, refreshed
   whenever the player has moved more than 0.35 m. That is a 0.35 m-quantised position, which is coarse for a single frame and
   perfectly good for metres travelled over a second and a half. */
const pos = async () => {
  const j = await evaluate(`(() => { const st = (window.__game && window.__game.state) || null; if (!st) return null;
    return (typeof st._nudgeX === 'number') ? JSON.stringify({ x: st._nudgeX, z: st._nudgeZ }) : null; })()`);
  return j ? JSON.parse(j) : null;
};
const drag = async (label, px) => {
  const x = 110, y = 700;
  const a = await pos();
  const t0 = Date.now();
  await S('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  for (let i = 1; i <= 10; i++) { await S('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - Math.round(px * i / 10), id: 1 }] }); await sleep(60); }
  await sleep(1500);
  const b = await pos();
  const dt = (Date.now() - t0) / 1000;
  await S('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(1500);
  const d = (a && b) ? Math.hypot(b.x - a.x, b.z - a.z) : null;
  console.log('DRAG ' + label + ' px=' + px + ' ' + JSON.stringify(a) + ' -> ' + JSON.stringify(b) + ' moved ' + (d == null ? 'n/a' : d.toFixed(2)) + ' m in ' + dt.toFixed(1) + ' s = ' + (d == null ? 'n/a' : (d / dt).toFixed(2)) + ' m/s');
  check(a != null && b != null, label + ': the position was readable at both ends');
  check(d != null && d > 0.35, label + ': the drag moved the player past the 0.35 m quantum (moved ' + (d == null ? 'n/a' : d.toFixed(2)) + ' m)');
  return d;
};

const px = Number(process.env.RIG_TOUCH_PX || 0) || 100;
const problems = [];
const check = (ok, msg) => { if (!ok) problems.push(msg); console.log((ok ? 'CHECK ok   ' : 'CHECK FAIL ') + msg); };
await drag('short', px);
await drag('long', px * 3);

/* control: the same player, keyboard, so "did not move" cannot be the rig - AND IT ASSERTS, because a control that only proves keys
   were pressed is not a control. Same 0.35 m quantum as the drags. */
const kA = await pos();
const key = process.env.RIG_KEY || 'w'; /* a knob so the control's own failure can be run on purpose */
await S('Input.dispatchKeyEvent', { type: 'keyDown', key, code: 'Key' + key.toUpperCase(), windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), text: key });
await sleep(2000);
await S('Input.dispatchKeyEvent', { type: 'keyUp', key, code: 'Key' + key.toUpperCase(), windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) });
await sleep(1500);
const kB = await pos();
{ const kd = (kA && kB) ? Math.hypot(kB.x - kA.x, kB.z - kA.z) : null;
  console.log('KEYBOARD ' + JSON.stringify(kA) + ' -> ' + JSON.stringify(kB) + ' moved ' + (kd == null ? 'n/a' : kd.toFixed(2)) + ' m');
  check(kd != null && kd > 0.35, 'the keyboard control (' + key + ') moved the player too (' + (kd == null ? 'n/a' : kd.toFixed(2)) + ' m), so a still player cannot be the rig'); }
console.log('ALL PINGS ' + JSON.stringify(pingBodies().map(posOf)));
try { ws.close(); } catch {}
try { chrome.kill('SIGKILL'); } catch {}
if (problems.length) { console.log('PROBE FAILED ' + problems.length + ': ' + problems.join(' | ')); process.exit(1); }
console.log('DONE tag=' + TAG);
process.exit(0);
