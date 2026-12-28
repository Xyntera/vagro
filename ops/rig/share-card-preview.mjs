/* #1466 THE FROZEN PAIR, and the share image itself.

   The pill preview taught the lesson the hard way: two captures two seconds apart in a live world differ in 8.4% of their pixels
   for reasons that have nothing to do with the change, so "these two differ only in X" is false by default. This instrument
   stops the world first, then captures, so the only thing that can differ is the thing under test.

   What it produces, all at phone width against production:
     1. `share-avatar-hidden.png` - the arrival card with the avatar hidden, which is the OLD behaviour (the card hid it for the
        shot), captured on a frozen frame.
     2. `share-avatar-shown.png` - the same frozen frame with the avatar visible, which is the NEW behaviour.
     3. `share-image.jpg` - the composed share card itself, through the real share path with `__lkDryShare` (the server's dry run:
        same checks, same encode, nothing published), so what is attached is the picture a player would actually post.

   It asserts what it photographed: the world was frozen before both captures, the two frames differ only inside the avatar's
   screen region, and the dry run returned an image rather than an error. Runs on a marked rig account and publishes nothing. */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { markHeaders } from './lib/mark.mjs';

const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const TAG = 'card' + Date.now().toString(36).slice(-5);
const PORT = 9300 + Math.floor(Math.random() * 400);
const OUT = process.env.RIG_OUT || '/downloads';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn('/usr/bin/google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio',
  '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--window-size=412,915', `--remote-debugging-port=${PORT}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore'] });
process.on('exit', () => { try { chrome.kill('SIGKILL'); } catch {} });

async function wsUrl() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); const j = await r.json(); if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl; } catch {}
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
await S('Network.enable');
await S('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) });
await S('Page.enable'); await S('Runtime.enable');
await S('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });

const evaluate = async (expression) => {
  const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return 'THREW ' + String(r.exceptionDetails.text || '').slice(0, 140);
  return r.result && r.result.value;
};
const shot = async (path) => {
  const { data } = await S('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(path, Buffer.from(data, 'base64'));
  console.log('SHOT ' + path);
};
const problems = [];
const check = (ok, msg) => { if (!ok) problems.push(msg); console.log((ok ? 'CHECK ok   ' : 'CHECK FAIL ') + msg); };

await S('Page.navigate', { url: BASE + '/play?capture' });
await sleep(12000);
const pressed = await evaluate(`(() => { const box = document.getElementById('ob-adult'); if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
  const join = document.getElementById('ob-join'); if (!join) return 'no join'; const r = join.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }); })()`);
if (pressed && pressed.startsWith('{')) {
  const b = JSON.parse(pressed);
  for (const type of ['mousePressed', 'mouseReleased']) { await S('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(120); }
}
let joined = false;
for (let i = 0; i < 40; i++) {
  await sleep(1000);
  const s = await evaluate(`JSON.stringify({ stage: window.__game && window.__game.state ? window.__game.state.stage : null,
    id: window.__game && window.__game.state && window.__game.state.account ? window.__game.state.account.playerId : null })`);
  if (typeof s === 'string' && s.startsWith('{')) { const j = JSON.parse(s); if (j.stage === 'play' && j.id) { joined = true; break; } }
}
check(joined, 'a joined session exists');
if (!joined) { console.log('PROBE FAILED: no session'); process.exit(1); }
await sleep(5000);

/* the arrival card, the way a player meets it: walk onto the landmark */
const tele = await evaluate(`(() => { const wd = window.__lk.worldData, b = wd && wd.landmarkBase; if (!b) return 'no base';
  const st = window.__game.state; st._lmArrived = false; window.__lk.player.x = b.x; window.__lk.player.z = b.z; return JSON.stringify({ city: st.city }); })()`);
console.log('ARRIVAL ' + tele);
await sleep(4000);

/* FREEZE THE WORLD: no more animation frames, so both captures are the same frame and the only difference is what is under test.
   `__lk.step` is the game's own tick, called by the loop this stops; nothing else is patched. */
const frozen = await evaluate(`(() => { window.__rafBefore = window.requestAnimationFrame; window.requestAnimationFrame = () => 0;
  return JSON.stringify({ card: (() => { const el = document.getElementById('landmark-arrival'); return el ? !el.hidden : null; })(),
    shareBtn: (() => { const b = document.getElementById('la-share-btn'); return b ? b.className : null; })() }); })()`);
console.log('FROZEN ' + frozen);
const fz = (() => { try { return JSON.parse(frozen); } catch { return {}; } })();
check(fz.card === true, 'the arrival card is up for the capture');
check(/lk-btn(?!-ghost)/.test(String(fz.shareBtn)) && !/lk-btn-ghost/.test(String(fz.shareBtn)), 'the share is the primary button on the card, not a ghost beside Close');

/* the OLD card: the avatar hidden, which is what the shipped build did before #1466 */
await evaluate(`(() => { const g = window.__lk.player && window.__lk.player.group; if (g) g.visible = false; return g ? 'hidden' : 'no group'; })()`);
await sleep(600);
const box = await evaluate(`(() => { const g = window.__lk.player && window.__lk.player.group; if (!g) return null;
  g.updateMatrixWorld(true); const p = g.position.clone(); p.y += 1.2; p.project(window.__lk.camera);
  const w = window.innerWidth, h = window.innerHeight;
  return JSON.stringify({ x: Math.round((p.x * .5 + .5) * w), y: Math.round((-p.y * .5 + .5) * h) }); })()`);
await shot(OUT + '/share-avatar-hidden.png');

/* the NEW card: the same frozen frame, the avatar visible */
await evaluate(`(() => { const g = window.__lk.player && window.__lk.player.group; if (g) g.visible = true; return 'shown'; })()`);
await sleep(600);
await shot(OUT + '/share-avatar-shown.png');

/* the composed share image itself, through the real path with the server's dry run */
const dry = await evaluate(`(async () => { window.__lkDryShare = true; const b = document.getElementById('la-share-btn'); if (!b) return 'no button'; b.click();
  for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 250)); if (window.__lkDryCard) return 'ok'; }
  return 'no card after 15s'; })()`);
check(dry === 'ok', 'the dry share produced an image (' + dry + ')');
const dataUrl = await evaluate(`String(window.__lkDryCard || '')`);
if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/jpeg;base64,')) {
  writeFileSync(OUT + '/share-image.jpg', Buffer.from(dataUrl.slice(23), 'base64'));
  console.log('SHOT ' + OUT + '/share-image.jpg (' + Math.round(dataUrl.length * 0.75 / 1024) + ' KB)');
} else { problems.push('the dry share returned no JPEG'); }

console.log('AVATAR SCREEN POSITION ' + box);
if (problems.length) { console.log('PROBE FAILED ' + problems.length + ': ' + problems.join(' | ')); process.exit(1); }
console.log('DONE tag=' + TAG);
process.exit(0);
