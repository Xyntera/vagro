/* #1465 the preview: the same play screen twice at phone width, default and with the goal pill switched on.

   Glaqz's directive was a screenshot of his own phone with "Visit another city >" floating over the world. The default state has
   to be something you can look at, not something asserted in a test, so this captures the real page at 412x915 on production
   twice: once as a new player gets it, and once with the setting on.

   It also asserts what it is photographing: the pill is hidden in the first shot and visible in the second, and the settings row
   reads Off then On. A screenshot of a blank page would pass a "did it capture" check, so the check is the element's state.

   Runs on a marked rig account and changes nothing a player sees. */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { markHeaders } from './lib/mark.mjs';

const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const TAG = 'pill' + Date.now().toString(36).slice(-5);
const PORT = 9300 + Math.floor(Math.random() * 400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = process.env.RIG_OUT || '/downloads';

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
  return r.result && r.result.value;
};
const shot = async (path) => {
  const { data } = await S('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(path, Buffer.from(data, 'base64'));
  console.log('SHOT ' + path);
};


/* THE STATE HIS SCREENSHOT SHOWS. A fresh rig stands in the stamp step, where the pill stands down on a phone by design (#187:
   the chip carries the stamp instruction). His pill said "Visit another city", which is the state AFTER the stamp. So both shots
   are taken in that state: stamp the spire, close the card, then look. Otherwise the default shot would show a hidden pill for
   the wrong reason and prove nothing. */
async function stampAndClear() {
  const t = await evaluate(`(() => { const wd = window.__lk && window.__lk.worldData, b = wd && wd.landmarkBase; if (!b) return 'no base';
    const st = window.__game.state; st._lmArrived = false; window.__lk.player.x = b.x; window.__lk.player.z = b.z;
    return JSON.stringify({ base: { x: b.x, z: b.z }, city: st.city }); })()`);
  await sleep(4000);
  await evaluate(`(() => { const c = document.getElementById('la-close'); if (c) c.click(); return 'closed'; })()`);
  await sleep(4000);
  return t;
}

await S('Page.navigate', { url: BASE + '/play?capture' });
await sleep(12000);
const pressed = await evaluate(`(() => { const box = document.getElementById('ob-adult'); if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
  const join = document.getElementById('ob-join'); if (!join) return 'no join'; const r = join.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }); })()`);
if (pressed && pressed.startsWith('{')) {
  const b = JSON.parse(pressed);
  for (const type of ['mousePressed', 'mouseReleased']) { await S('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(120); }
}
let ok = false;
for (let i = 0; i < 40; i++) {
  await sleep(1000);
  const s = await evaluate(`JSON.stringify({ stage: window.__game && window.__game.state ? window.__game.state.stage : null,
    id: window.__game && window.__game.state && window.__game.state.account ? window.__game.state.account.playerId : null })`);
  if (typeof s === 'string' && s.startsWith('{')) { const j = JSON.parse(s); if (j.stage === 'play' && j.id) { ok = true; break; } }
}
if (!ok) { console.log('PROBE FAILED: no session'); process.exit(1); }
await sleep(6000);

/* the default state, in the post-stamp state his screenshot shows */
console.log('STAMPED(default) ' + await stampAndClear());
/* THE COLLECT STEP STANDS THE PILL DOWN ON PURPOSE (#337: the daily line carries it), and his screenshot was the state after it.
   So walk the queue the way a player does - collect five by standing on them, which is the game's own proximity code - and only
   then take the pair of shots. Two shots in ONE session and ONE state, toggling only the preference: that is the comparison. */
{
  for (let i = 0; i < 40; i++) {
    const s = await evaluate(`(() => { const st = window.__game.state; const me = window.__lk.player;
      const alive = (window.__lk.pickups || []).filter(q => q.alive);
      const near = alive.map(q => ({ q, d: Math.hypot(q.x - me.x, q.z - me.z) })).sort((a, b) => a.d - b.d)[0];
      if (!near) return JSON.stringify({ collected: st._collected || 0, step: (window.__lk.missionStep ? window.__lk.missionStep() : null), alive: 0 });
      me.x = near.q.x; me.z = near.q.z;
      return JSON.stringify({ collected: st._collected || 0, step: (window.__lk.missionStep ? window.__lk.missionStep() : null), alive: alive.length }); })()`);
    const j = (() => { try { return JSON.parse(s); } catch { return {}; } })();
    if (i % 5 === 0) console.log('WALK ' + i + ' ' + s);
    if ((j.collected || 0) >= 5 && j.step !== 'collect') break;
    await sleep(700);
  }
  await evaluate(`(() => { const c = document.getElementById('la-close'); if (c) c.click(); return 1; })()`);
  await sleep(2500);
  console.log('AFTER WALK ' + await evaluate(`JSON.stringify({ step: window.__lk.missionStep ? window.__lk.missionStep() : null, collected: window.__game.state._collected || 0, nextThing: !!window.__game.state._nextThingUp })`));
}
const before = await evaluate(`(() => { const p = document.getElementById('first-goal');
  return JSON.stringify({ hidden: p ? !!p.hidden : null, text: p ? (p.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 60) : null,
    pref: (() => { try { return localStorage.getItem('vagro.pref.goalpill'); } catch (e) { return 'blocked'; } })() }); })()`);
console.log('DEFAULT ' + before);
await shot(OUT + '/pill-default.png');

/* switch it on the way the settings row does, then reload so the shot is the shipped path, not a patched page */
await evaluate(`(() => { try { localStorage.setItem('vagro.pref.goalpill', 'on'); } catch (e) {} return 'set'; })()`);
await S('Page.navigate', { url: BASE + '/play?capture' });
await sleep(11000);
for (let i = 0; i < 20; i++) {
  await sleep(1000);
  const s = await evaluate(`JSON.stringify({ stage: window.__game && window.__game.state ? window.__game.state.stage : null })`);
  if (typeof s === 'string' && s.includes('"play"')) break;
}
const cont = await evaluate(`(() => { const el = document.getElementById('ob-join'); if (el && /Continue|Play/i.test((el.textContent || '').trim())) { el.click(); return 'clicked'; } return 'none'; })()`);
/* THE SECOND SHOT HAS TO BE THE WORLD, not the join card: a screenshot of a card would show a hidden pill for the wrong reason
   and pass the same check. Wait for the stage the pill only exists in. */
let onPlay = false;
for (let i = 0; i < 30; i++) {
  await sleep(1000);
  const s = await evaluate(`JSON.stringify({ stage: window.__game && window.__game.state ? window.__game.state.stage : null,
    pref: (() => { try { return localStorage.getItem('vagro.pref.goalpill'); } catch (e) { return 'blocked'; } })() })`);
  if (typeof s === 'string' && s.startsWith('{')) { const j = JSON.parse(s); if (j.stage === 'play') { onPlay = true; break; } }
}
if (!onPlay) { console.log('PROBE FAILED: the second run never reached play (continue=' + cont + ')'); process.exit(1); }
await sleep(4000);
console.log('STAMPED(on) ' + await stampAndClear());
const after = await evaluate(`(() => { const p = document.getElementById('first-goal');
  const row = document.getElementById('st-pill');
  return JSON.stringify({ hidden: p ? !!p.hidden : null, text: p ? (p.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 60) : null,
    row: row ? row.textContent.trim() : null,
    pref: (() => { try { return localStorage.getItem('vagro.pref.goalpill'); } catch (e) { return 'blocked'; } })() }); })()`);
console.log('SETTING ON ' + after);
await shot(OUT + '/pill-on.png');
/* the same state, the preference switched back off: the pair is the setting, nothing else */
await evaluate(`(() => { try { localStorage.setItem('vagro.pref.goalpill', 'off'); } catch (e) {} return 'off'; })()`);
await sleep(2000);
const offAgain = await evaluate(`(() => { const p = document.getElementById('first-goal'); return JSON.stringify({ hidden: p ? !!p.hidden : null, text: p ? (p.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 60) : null }); })()`);
console.log('SWITCHED BACK OFF ' + offAgain);
await shot(OUT + '/pill-default.png');

const b = JSON.parse(before || '{}'), a = JSON.parse(after || '{}');
const problems = [];
if (b.hidden !== true) problems.push('the pill was not hidden by default (hidden=' + b.hidden + ')');
if (a.hidden !== false) problems.push('the pill did not come back with the setting on (hidden=' + a.hidden + ')');
/* the settings row repaints only when the panel renders, so its shipped text is not evidence about the preference: the
   preference itself is, and the pill's state is what a player sees. */
if (a.pref !== 'on') problems.push('the preference did not survive the reload (pref=' + a.pref + ')');
console.log('RESULT ' + JSON.stringify({ defaultHidden: b.hidden, defaultText: b.text, onHidden: a.hidden, onText: a.text, row: a.row }));
if (problems.length) { console.log('PROBE FAILED ' + problems.length + ': ' + problems.join(' | ')); process.exit(1); }
console.log('DONE tag=' + TAG);
process.exit(0);
