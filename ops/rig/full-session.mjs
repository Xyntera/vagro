/* CARRY A SESSION TO ITS NATURAL END: five pickups, then read what the game offers next.

   WHY THIS EXISTS. Every claim about the fourth minute, the next-goal card and the traveler rests on reading the code, because no
   driver has ever carried a session past four of five pickups. `collectgate.mjs` was written to do it and cannot run - it imports
   puppeteer-core, which is not installed in this sandbox - so the path it was written for has never been driven. This is the same
   loop on the CDP plumbing the newer rigs use, and it stops only when the goal is finished or the walk genuinely fails.

   WHAT IS REAL: the join is the join screen (checkbox, then a trusted pointer tap on the join button), the walk holds the W key
   through the game's own update loop with the aim written to cam.yaw - the field the drag handler writes - and pickups are taken by
   the game's own proximity code. WHAT IS A SHORTCUT: nothing about the city entry; the player spawns where a player spawns.

   WHERE IT STANDS, measured on three runs against production on 30 Dec 2026, stated here rather than discovered by the next
   reader:
     - It joins, and the join is real (marker, checkbox, trusted tap).
     - The world is NOT populated at spawn: `window.__lk.pickups` is empty and the session reads `movedEver:false`. Three seconds
       of held W brings fifteen pickups into the array. A probe that looks for a pickup before walking reports "no pickup", which
       is a fact about the probe.
     - The offer POST is confirmed from the wire on this path: `{"field":"offered","goal":"collect"}`.
     - IT DOES NOT YET COLLECT, AND THE GATE SAYS WHY. The snapshot now reads the five conditions app.js:5750 tests before it
       collects. On a fresh rig session: `_pickupsReady` true, nothing paused, nothing held, online true, player 0.2 m from a live
       pickup - and `_pingAckGen = -1` against `_cityGen = 1`. That single mismatch skips every pickup. `_pingAckGen` is set from
       the ping reply, and the reply only acks when the city generation it was SENT under is still current (app.js:3929 captures
       `g`, 3997 compares it), so the first ping of a session can never ack; a later one must. Whether the later one is being
       skipped by an early return, or never sent, is the next question and it is answerable from the same snapshot.
     - IT DOES NOT YET COLLECT. The walk reaches a live pickup and stands on it - 0.11 m, held W, sixty seconds - and the collect
       count stays 0. The mission step at that moment is `Stamp the spire` and `stamped:false`, and `collectgate.mjs` (the driver
       this replaces, un-runnable here) stamped before it collected. So the next step is the landmark, not the pickup: stamp first,
       then collect, then the traveler that this run found 11 m away. Until that is driven, "four of five pickups" is a claim
       about a driver nobody could run, and this file is the honest floor under it.

   WHAT IT PRINTS, so a run can be judged rather than admired: seconds to the fifth pickup, every session-goal POST body that left
   the page, the pill and card text after the goal closed, and the conditions missionStep() tests for the traveler step. A run that
   cannot finish says which pickup it was on and how far it got, because "4 of 5" with no position is not a measurement. */
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { markHeaders } from './lib/mark.mjs';

const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const TAG = 'fs' + Date.now().toString(36).slice(-5);
const PORT = 9300 + Math.floor(Math.random() * 500);
const BUDGET_S = Number(process.env.BUDGET_S || 420);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CHROME = '/usr/bin/google-chrome';
const ARGS = [
  '--headless=new', '--no-sandbox', `--user-data-dir=/tmp/rig-chrome-${TAG || 'sr'}`, '--disable-dev-shm-usage', '--mute-audio',
  '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--window-size=412,915', `--remote-debugging-port=${PORT}`, 'about:blank',
];

const chrome = spawn(CHROME, ARGS, { stdio: ['ignore', 'ignore', 'ignore'] });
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
let seq = 0;
const pending = new Map();
const posts = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === 'Network.requestWillBeSent' && msg.params.request.postData && /\/api\//.test(msg.params.request.url)) {
    const u = msg.params.request.url.replace(BASE, '');
    if (/session-goal|\/ping$/.test(u)) posts.push(msg.params.request.method + ' ' + u.replace(/\/players\/[^/]+/, '/players/ME') + ' ' + String(msg.params.request.postData).slice(0, 200));
  }
};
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

await S('Page.navigate', { url: BASE + '/play' });
await sleep(9000);

/* JOIN THE WAY A THUMB DOES: the checkbox, then a trusted pointer tap. A programmatic click writes card_tap_ms without a tap
   source, which would make this rig report a defect it caused. */
const box = await evaluate(`(() => { const b = document.getElementById('ob-adult'); if (b) { b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); }
  const j = document.getElementById('ob-join'); if (!j) return null; const r = j.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), text: (j.textContent || '').trim(), disabled: !!j.disabled }); })()`);
if (box) {
  const b = JSON.parse(box);
  for (const type of ['mousePressed', 'mouseReleased']) { await S('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(80); }
}
for (let i = 0; i < 60; i++) { if (await evaluate('!!(window.__lk && window.__lk.state && window.__lk.state.account)')) break; await sleep(500); }
const t0 = Date.now();
await evaluate('window.__T0 = ' + t0 + ';'); /* the page needs the same clock the samples are stamped with */

const snap = () => evaluate(`(() => {
  const st = window.__lk.state, me = window.__lk.player, ps = (window.__lk.pickups || []).filter(q => q.alive);
  let best = null, bd = null;
  for (const q of ps) { const d = Math.hypot(q.x - me.x, q.z - me.z); if (bd === null || d < bd) { bd = d; best = q; } }
  let collect = 0; try { const g = JSON.parse(localStorage.getItem('vagro.goals') || '{}'); collect = (g.n && g.n.collect) || 0; } catch {}
  const pill = document.getElementById('first-goal'), card = document.getElementById('next-thing'), line = document.getElementById('daily-line');
  const vis = (el) => { if (!el) return null; const cs = getComputedStyle(el); return { text: (el.innerText || '').trim().slice(0, 60), shown: !el.hidden && cs.display !== 'none' }; };
  /* THE COLLECT GATE'S OWN CONDITIONS, read rather than guessed. The proximity test is dx*dx+dz*dz < 4.6 (a 2.1 m radius) and it is
     skipped when any of these holds: a recovery, a pause, the pickups not yet ready, the ping ack from a different city generation,
     or a hold. A rig that stands on a pickup and reports "not collected" without naming which of the five was true has not measured
     the game, it has measured its own ignorance. */
  const gate = { busy: !!st._cityBusy, recovery: !!st._collectRecovery, paused: !!st._collectPaused, ready: !!st._pickupsReady,
    pingGen: st._pingAckGen, cityGen: st._cityGen, held: Date.now() < (st._collectHoldUntil || 0), online: navigator.onLine };
  return JSON.stringify({ t: +((Date.now() - (window.__T0 || 0)) / 1000).toFixed(1), gate, x: +me.x.toFixed(2), z: +me.z.toFixed(2), alive: ps.length, collect,
    near: best ? { x: +best.x.toFixed(2), z: +best.z.toFixed(2), d: +bd.toFixed(2) } : null, pill: vis(pill), card: vis(card), line: vis(line) });
})()`).then(JSON.parse);

/* #1578 BEFORE ANY MOVEMENT: is the collect gate open at spawn, and is there anything in reach to collect if it were?
   The gate needs _pingAckGen === _cityGen and the ping is movement-driven, so a fresh session is expected to read a closed gate
   with no way to open it except walking. This sample is what makes that a measurement rather than a reading of the code - and the
   alive count is the other half: a gate that is closed matters only if something was there to collect. */
/* THE CAVEAT TRAVELS WITH THE NUMBER. One spawn in one city is that spawn's geometry, not the game's: the margin between the
   nearest pickup and the 2.14 m collect radius is what decides whether a closed gate can cost a pickup, and it is a property of
   where the world puts things near the spawn point. A reader of a future log must not have to remember that from a report. */
{ const sp = await snap(); sp.caveat = 'one spawn in one city: the margin to the collect radius is this spawn geometry, not the game'; console.log('SPAWN ' + JSON.stringify(sp)); }

/* THE WALK. The aim goes where the drag handler writes it and W is held; the loop re-aims every 250 ms because a target that is
   reached on the way to another is the common case in a city with a dozen pickups. The direction convention is CALIBRATED on the
   first target rather than assumed: if the first 600 ms of walking increases the distance, the yaw is off by half a turn. */
let flip = false, calibrated = false;
const key = async (type) => S('Input.dispatchKeyEvent', { type, key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 });

/* THE WORLD IS NOT POPULATED UNTIL THE PLAYER MOVES. Measured: at spawn `window.__lk.pickups` is empty and the session reads
   `movedEver:false`; a rig that looks for a pickup before walking finds none and reports "no pickup", which is a fact about the
   probe rather than about the game. Three seconds of held W is enough for the streamed world to arrive, and it is what a player
   does in the first second anyway. */
await key('keyDown');
await sleep(3000);
await key('keyUp');
await sleep(600);
const marks = [];
const timeline = []; /* #1565 what the pill, the line and the card said, in order, with timings */
for (let n = 0; n < 12; n++) {
  const s = await snap();
  timeline.push(s);
  if (s.collect >= 5) break;
  if (!s.near) { marks.push({ noPickup: true, at: s }); break; }
  if ((Date.now() - t0) / 1000 > BUDGET_S) { marks.push({ budgetOut: true, at: s }); break; }
  const target = s.near, before = s.collect, started = Date.now();
  await key('keyDown');
  let got = false, last = s, dist0 = target.d;
  let tick = 0;
  while (Date.now() - started < 60000) {
    const cur = await snap();
    last = cur;
    /* #1565 sample the three surfaces while the walk is happening, every ~3 s: the question is what the player is told DURING
       the trail window, and a sample taken only between targets cannot see it. */
    if (tick++ % 12 === 0) timeline.push(cur);
    if (cur.collect > before) { got = true; break; }
    if (cur.near && cur.near.d > 6) { /* overshot: re-read and try the next one */ }
    const t = cur.near;
    if (!t) break;
    /* AIM THROUGH THE PICKUP, NOT AT IT. Measured: a player held at 0.24 m from a live pickup for 60 s collected nothing, because
       walking AT a point means stopping on it - the loop's own arrival is what starves the game's pickup test of the movement it
       reads. Aiming 4 m past the target walks the player through the pickup, which is what a person does. */
    const tx = t.x + (t.x - cur.x) * (4 / Math.max(0.5, Math.hypot(t.x - cur.x, t.z - cur.z)));
    const tz = t.z + (t.z - cur.z) * (4 / Math.max(0.5, Math.hypot(t.x - cur.x, t.z - cur.z)));
    let yaw = Math.atan2(tx - cur.x, tz - cur.z);
    if (flip) yaw += Math.PI;
    await evaluate('window.__lk.cam.yaw = ' + JSON.stringify(yaw));
    if (!calibrated) {
      await sleep(600);
      const probe = await snap();
      if (probe.near && t.d !== null && probe.near.d > t.d + 0.5) { flip = true; calibrated = true; continue; }
      calibrated = true;
    }
    await sleep(250);
  }
  await key('keyUp');
  await sleep(150);
  marks.push({ target, got, secs: +((Date.now() - started) / 1000).toFixed(1), from: dist0, to: last.near ? last.near.d : null, collect: last.collect });
  if (!got) break;
}

const after = await snap();
const queue = await evaluate(`(() => {
  const st = window.__lk.state;
  let collect = 0; try { collect = (JSON.parse(localStorage.getItem('vagro.goals') || '{}').n || {}).collect || 0; } catch {}
  return JSON.stringify({ stamped: !!(st._passport && st._passport[st.city]), trailPending: !!(st._trailLine && st._trailCity === st.city),
    collect, collectDone: collect >= 5, travPresent: !!st._trav,
    travFound: !!(st._travFound && st._travFound[st.city]),
    dToTrav: st._trav ? +Math.hypot(st._trav.x - window.__lk.player.x, st._trav.z - window.__lk.player.z).toFixed(1) : null });
})()`).then(JSON.parse);

const out = {
  tag: TAG, city: await evaluate('window.__lk.state.city'),
  fifthAtSecs: after.collect >= 5 ? +((Date.now() - t0) / 1000).toFixed(1) : null,
  collect: after.collect, marks, after, queue, timeline,
  offeredCollect: posts.some(p => /"field":"offered","goal":"collect"/.test(p)),
  reachedCollect: posts.some(p => /"field":"reached","goal":"collect"/.test(p)),
  posts: posts.slice(-6),
  verdict: after.collect >= 5 ? 'FIVE' : 'STOPPED',
};
/* #1578 THE SAME QUESTION AT A CITY CHANGE, which is the other moment the gate closes: loadCityBody sets _pingAckGen back to -1.
   Sampled before any movement in the new city, then after one step, so the pair says whether arriving somewhere leaves a pickup in
   reach behind a closed gate. */
try {
  /* #1578c THE TOKEN IS ASKED FOR BEFORE THE MOVE, because that is the order a player does it in: ask to travel, then travel, then
     the arrival ping carries the token. Asking after the client has already changed city is asking to leave a place you are no
     longer in, and the server answers, correctly, "stay a minute where you are before you leave". */
  /* THE COOLDOWN IS ABOUT STANDING STILL, not about elapsed time: the rig has been walking for a minute and is still told to stay
     a minute where it is. So it stands still first, then asks. */
  await sleep(70000);
  const tokenRes = await evaluate(`(async () => {
    const a = JSON.parse(localStorage.getItem('lk.account.v1') || '{}');
    if (!a.token || !a.playerId) return JSON.stringify({ error: 'no account in the page' });
    const r = await fetch('/api/travel', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + a.token }, body: JSON.stringify({ playerId: a.playerId, to: 'mumbai' }) });
    let j = {}; try { j = await r.json(); } catch (e) {}
    return JSON.stringify({ status: r.status, token: j.token || null, body: JSON.stringify(j).slice(0, 140) });
  })()`);
  console.log('TRAVEL-TOKEN ' + tokenRes);
  const travelToken = (JSON.parse(tokenRes) || {}).token;
  await evaluate("(() => { try { window.__lk.loadCity('mumbai'); } catch (e) { return 'err'; } return 1; })()");
  await sleep(6000);
  { const a = await snap(); a.caveat = 'a city change, before any movement in it'; console.log('ARRIVE ' + JSON.stringify(a)); }
  await key('keyDown'); await sleep(1200); await key('keyUp'); await sleep(1500);
  { const b = await snap(); b.caveat = 'the same city, after one step'; console.log('ARRIVE-STEP ' + JSON.stringify(b)); }
  /* HOW LONG THE GATE STAYS SHUT. The ping is rate-limited (PING_RL_WIN 10 s) and the ack only lands on a ping that carries the
     city it was sent from, so a player who arrives and immediately stands on a pickup may be waiting for the next ping window. This
     sample is the same gate read six seconds later, so the answer is a duration rather than a guess. */
  /* #1578b AND WHY THE ACK NEVER LANDS. The gate reads -1 against a fresh city generation twelve seconds after a step, so either
     no ping is being sent or the ping is being refused. This sends one by hand from the page and prints the status and the body:
     a refusal names its reason, and a 200 that still leaves the gate shut points at the ack's own guard instead. */
  /* #1578c THE HONEST ARRIVAL. loadCity teleports the player between spawns, and acceptPosition refuses a jump - correctly. A
     player does not teleport: they ask the server for a journey and the ping that carries its token is the one the server accepts.
     So the rig does the same, with the server's own token, and nothing about the jump check or the ack is loosened. */
  { const arrived = await evaluate(`(async () => {
      const a = JSON.parse(localStorage.getItem('lk.account.v1') || '{}');
      if (!a.token || !a.playerId) return JSON.stringify({ error: 'no account in the page' });
      const city = window.__lk.state.city;
      const tk = ${JSON.stringify(travelToken || '')};
      if (!tk) return JSON.stringify({ error: 'no travel token was issued before the move' });
      const r = await fetch('/api/players/' + a.playerId + '/ping', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + a.token }, body: JSON.stringify({ x: window.__lk.player.x, z: window.__lk.player.z, city, travel: tk, tz: -new Date().getTimezoneOffset() }) });
      let body = ''; try { body = JSON.stringify(await r.json()).slice(0, 160); } catch (e) { body = 'no json'; }
      return JSON.stringify({ status: r.status, body });
    })()`);
    console.log('TRAVEL-PING ' + arrived); }
  await sleep(1500);
  { const d = await snap(); d.caveat = 'after an arrival ping carrying the server travel token'; console.log('ARRIVE-ACKED ' + JSON.stringify(d)); }
  { const probe = await evaluate(`(async () => {
      const a = JSON.parse(localStorage.getItem('lk.account.v1') || '{}');
      if (!a.token || !a.playerId) return JSON.stringify({ error: 'no account in the page' });
      const r = await fetch('/api/players/' + a.playerId + '/ping', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + a.token }, body: JSON.stringify({ x: window.__lk.player.x, z: window.__lk.player.z, city: window.__lk.state.city, tz: -new Date().getTimezoneOffset() }) });
      let body = ''; try { body = JSON.stringify(await r.json()).slice(0, 200); } catch (e) { body = 'no json'; }
      return JSON.stringify({ status: r.status, body });
    })()`);
    console.log('PING-PROBE ' + probe); }
  await sleep(2000);
  { const c = await snap(); c.caveat = 'after a hand-sent ping'; console.log('ARRIVE-AFTER-PING ' + JSON.stringify(c)); }
  await sleep(12000);
  { const c = await snap(); c.caveat = 'the same city, twelve seconds after the step'; console.log('ARRIVE-LATER ' + JSON.stringify(c)); }
} catch (e) { console.log('ARRIVE error ' + String(e).slice(0, 120)); } /* #1424zh no direct error-property read: String(e) carries the message */

console.log(JSON.stringify(out, null, 1));
const dir = '/downloads/rig';
try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(dir + '/full-session-' + TAG + '.json', JSON.stringify(out, null, 1)); } catch {}
try { const shot = await S('Page.captureScreenshot', { format: 'png' }); if (shot && shot.data) fs.writeFileSync(dir + '/full-session-' + TAG + '.png', Buffer.from(shot.data, 'base64')); } catch {}
process.exit(after.collect >= 5 ? 0 : 9);
