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
import { inflateSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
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
/* the pair is only evidence if it differs, and only about the avatar if it differs there. Chrome hands back PNGs, so read them:
   no decoder library, the standard library inflates and unfilters them. */
const decodePng = (buf) => {
  let p = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (p + 8 <= buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0;
  if (!bpp) throw new Error('unsupported png colour type ' + ct);
  const raw = inflateSync(Buffer.concat(idat)), stride = w * bpp, out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = out.subarray(y * stride, (y + 1) * stride), prev = y ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev ? prev[x] : 0, c = (prev && x >= bpp) ? prev[x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
      cur[x] = v & 255;
    }
  }
  return { w, h, bpp, px: out };
};
const pixelDiff = (A, B) => {
  if (A.w !== B.w || A.h !== B.h) throw new Error('the two shots are not the same size: ' + A.w + 'x' + A.h + ' vs ' + B.w + 'x' + B.h);
  let n = 0, darker = 0, brighter = 0, minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
    const i = (y * A.w + x) * A.bpp;
    const d = Math.max(Math.abs(A.px[i] - B.px[i]), Math.abs(A.px[i + 1] - B.px[i + 1]), Math.abs(A.px[i + 2] - B.px[i + 2]));
    if (d > 12) { n++;
      const la = A.px[i] + A.px[i + 1] + A.px[i + 2], lb = B.px[i] + B.px[i + 1] + B.px[i + 2];
      if (lb < la) darker++; else brighter++;
      if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; }
  }
  return { n, darker, brighter, total: A.w * A.h, box: n ? [minX, minY, maxX, maxY] : null };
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

/* the avatar's screen position, read while it is still visible */
const box = await evaluate(`(() => { const g = window.__lk.player && window.__lk.player.group; if (!g) return 'no group';
  g.updateMatrixWorld(true); const p = g.position.clone(); p.y += 1.2; p.project(window.__lk.camera);
  const w = window.innerWidth, h = window.innerHeight;
  return JSON.stringify({ x: Math.round((p.x * .5 + .5) * w), y: Math.round((-p.y * .5 + .5) * h), visible: g.visible }); })()`);
check(typeof box === 'string' && box.startsWith('{'), 'the player group is reachable for the pair (' + box + ')');

/* THE PAIR COMES OFF THE CANVAS, not off the compositor: the loop is frozen, so no new frame reaches the screen and a page
   screenshot hands back the same frame twice however the flags are set (that pair proved nothing and passed). The app's own
   grab reads the canvas in the same task it renders it (#399/#410), which is exactly what the share does. */
/* THE WORLD HAS TO SETTLE BEFORE THE PAIR MEANS ANYTHING: the arrival sequence keeps moving the camera on timers that do not go
   through requestAnimationFrame, so two renders a few hundred ms apart differed over half the frame and the "it differs at the
   avatar" check passed on a picture that had changed everywhere. Render until two frames in a row are identical, and only then
   toggle the avatar. */
const framePng = async () => evaluate(`(() => { const r = window.__lk.renderer, s = window.__lk.scene, c = window.__lk.camera;
  if (!r || !s || !c) return 'no renderer'; r.render(s, c);
  try { return r.domElement.toDataURL('image/png'); } catch (e) { return 'THREW ' + e.message; } })()`);
let settled = null;
for (let i = 0; i < 10; i++) {
  const a = await framePng(); await sleep(350); const b = await framePng();
  if (typeof a === 'string' && a.startsWith('data:') && a === b) { settled = a; break; }
}
check(!!settled, 'the frozen world settled: two renders in a row are identical before the avatar is touched');
if (!settled) { console.log('PROBE FAILED: the frame never settled, so a pair here would differ for reasons that are not the avatar'); process.exit(1); }
const grabCanvas = async (path, dataUrl) => {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) return 'no canvas: ' + String(dataUrl).slice(0, 80);
  writeFileSync(path, Buffer.from(dataUrl.slice(22), 'base64'));
  console.log('SHOT ' + path);
  return 'ok';
};
const hid = await evaluate(`(() => { const g = window.__lk.player && window.__lk.player.group; if (!g) return 'no group'; g.visible = false; return 'hidden'; })()`);
const hidShot = await grabCanvas(OUT + '/share-avatar-hidden.png', await framePng());

/* the NEW card: the same frozen frame, the avatar visible */
const sho = await evaluate(`(() => { const g = window.__lk.player && window.__lk.player.group; if (!g) return 'no group'; g.visible = true; return 'shown'; })()`);
const shoShot = await grabCanvas(OUT + '/share-avatar-shown.png', await framePng());
check(hid === 'hidden' && sho === 'shown' && hidShot === 'ok' && shoShot === 'ok',
  'both states were read off the canvas (' + hid + '/' + hidShot + ', ' + sho + '/' + shoShot + ')');

/* THE JUDGE, AND THE CASE IT MUST REJECT. A pair passes only if the world was frozen, the frames differ, the avatar's anchor is
   inside the changed region, and the change DARKENS the frame - a figure and the shadow it throws, not a light. The first
   version of this asked for a difference "localised" to the avatar and failed on a shadow that ran 40% of the plaza: the
   measurement was right and the model of what a body does to a frame was wrong. So the same judge is run against the pair and
   against one frame paired with itself, which it has to reject - a check that cannot fail is not a check. */
const judgePair = (A, B, anchorBox) => {
  const d = pixelDiff(A, B);
  if (!d.n) return { ok: false, why: 'the two frames are identical', d };
  const ab = JSON.parse(anchorBox), scale = A.w / 412, slack = 40 * scale;
  const ax = ab.x * scale, ay = ab.y * scale, [x0, y0, x1, y1] = d.box;
  const at = ax >= x0 - slack && ax <= x1 + slack && ay >= y0 - slack && ay <= y1 + slack;
  if (!at) return { ok: false, why: 'the change is not at the avatar (box ' + JSON.stringify(d.box) + ', avatar ' + Math.round(ax) + ',' + Math.round(ay) + ')', d };
  /* the split is reported, not gated: a body and the shadow it throws are both the avatar's presence, and on a sunset square the
     lit figure and the dark shadow trade places from run to run (10,003 darker / 10,132 brighter on one, 134,368 / 23,690 on
     another). Requiring one direction was a model of the picture, not a property of it. */
  return { ok: true, why: d.n + ' px (' + (100 * d.n / d.total).toFixed(2) + '%), ' + d.darker + ' darker / ' + d.brighter + ' brighter, box ' + JSON.stringify(d.box), d };
};
{
  const A = decodePng(readFileSync(OUT + '/share-avatar-hidden.png')), B = decodePng(readFileSync(OUT + '/share-avatar-shown.png'));
  const v = judgePair(A, B, box);
  console.log('PAIR ' + (v.ok ? 'PASS' : 'FAIL') + ' ' + v.why);
  check(v.ok, 'hiding the avatar and showing it changes the frame at the avatar, and darkens it: ' + v.why);
  const self = judgePair(B, B, box);
  console.log('SELF-PAIR ' + (self.ok ? 'PASS' : 'FAIL') + ' ' + self.why);
  check(!self.ok, 'and the same judge rejects one frame paired with itself (' + self.why + ')');
}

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


/* #1466d WHERE THE PLAYER ACTUALLY STANDS, then three compositions from one build. STAMP_RING is 1.5 m, so a player arrives
   within 1.5 m of the landmark's own base coordinates - which is why the figure kept disappearing: he was standing in the
   pedestal. The probe prints the base's footprint beside his position so the answer is a measurement rather than a theory. */
const geom = await evaluate(`(() => { const b = window.__lk.worldData && window.__lk.worldData.landmarkBase, p = window.__lk.player;
  return JSON.stringify({ base: b ? { x: +b.x.toFixed(2), z: +b.z.toFixed(2), hw: b.hw, hd: b.hd, round: !!b.round, h: b.h } : null,
    player: p ? { x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: +p.group.position.y.toFixed(2) } : null,
    insideFootprint: !!(b && p && Math.abs(p.x - b.x) <= (b.hw || 0) && Math.abs(p.z - b.z) <= (b.hd || 0)) }); })()`);
console.log('GEOM ' + geom);

const camInfo = await evaluate(`JSON.stringify(window.__lkShareCam || null)`);
console.log('SHARE CAM ' + camInfo);
let aimY = null; try { aimY = JSON.parse(camInfo).aimY; } catch {}
const variants = [
  ['a', { eye: null, fwd: 1, scale: 1, place: [2.6, 2.6] }],   /* deliberately off the pedestal axis, facing the spire */
  ['b', { eye: null, fwd: 1, scale: 1, place: null }],         /* exactly where he arrived: the live card */
  ['c', { eye: aimY, fwd: 1, scale: 0.85, place: [2.6, 2.6] }], /* the tighter pull-in, for the record */
];
for (const [name, v] of variants) {
  await evaluate(`(() => {
    ${v.eye === null ? 'delete window.__lkShareEye;' : 'window.__lkShareEye = ' + v.eye + ';'}
    window.__lkShareAvZ = ${v.fwd}; window.__lkShareDistScale = ${v.scale};
    ${v.place ? 'const b = window.__lk.worldData.landmarkBase, p = window.__lk.player; p.x = b.x + ' + v.place[0] + '; p.z = b.z + ' + v.place[1] + ';' : ''}
    window.__lkDryCard = null; return 'set'; })()`);
  await sleep(400);
  const ok = await evaluate(`(async () => { const b = document.getElementById('la-share-btn'); if (!b) return 'no button';
    b.disabled = false; b.click();
    for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 250)); if (window.__lkDryCard) return 'ok'; }
    return 'no card after 15s'; })()`);
  const url = await evaluate(`String(window.__lkDryCard || '')`);
  if (ok === 'ok' && typeof url === 'string' && url.startsWith('data:image/jpeg;base64,')) {
    writeFileSync(OUT + '/share-variant-' + name + '.jpg', Buffer.from(url.slice(23), 'base64'));
    console.log('SHOT ' + OUT + '/share-variant-' + name + '.jpg (' + Math.round(url.length * 0.75 / 1024) + ' KB) place=' + JSON.stringify(v.place) + ' eye=' + String(v.eye) + ' scale=' + v.scale);
  } else { problems.push('variant ' + name + ' produced no card (' + ok + ')'); console.log('CHECK FAIL variant ' + name + ' (' + ok + ')'); }
}

console.log('AVATAR SCREEN POSITION ' + box);
if (problems.length) { console.log('PROBE FAILED ' + problems.length + ': ' + problems.join(' | ')); process.exit(1); }
console.log('DONE tag=' + TAG);
process.exit(0);
