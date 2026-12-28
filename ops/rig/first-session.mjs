/* #1472 WHAT IS A BRAND-NEW PLAYER TOLD, AND WHEN? The first session measured as a PATH rather than as a cohort.

   116 of 128 real players were last active on the day they joined and none has been active since 11 Dec. That is the biggest signal in
   the product, and it is not an arrival problem. Before changing anything for it, this measures the thing a fix would change: what the
   game puts on screen in a new player's first two minutes, and whether anything in it gives them a reason to come back.

   WHY A PROBE AND NOT A COHORT: the population that could answer it from data is 8 players with funnel rows and 120 with none. A probe
   measures the product as it is served tonight, on a marked rig account, which is the only measurement available before a fix.

   WHAT IT DOES, in the order a person does it: joins through the join screen, looks at the screen for 10 s without touching anything,
   walks forward for 2 s, then stands still. Every 5 s for two minutes it reads the four instruction surfaces a player can actually see -
   the mission pill (#first-goal), the daily line (#daily-line), the next-thing card (#next-thing) and the move hint (#move-hint) - plus
   the toasts, the score, and whether the player has moved or collected anything. It records every session-goal and next-thing POST, so
   "did the client say offered" is read from the wire.

   IT ASSERTS THE INSTRUMENT, and can fail on it: the session must reach play, at least 20 samples must land, and there must be one
   frame per sample.

   THE FIRST VERSION OF THIS PROBE WAS BLIND AND REPORTED A SILENT GAME. It read four named ids (#first-goal, #daily-line, #next-thing,
   #move-hint) and reported "nothing visible" for the first 72 seconds of a fresh session. The frames it captured showed a landmark chip
   reading "Stamp · 2 m" on screen from the FIRST frame - the instruction was there and the probe was naming the wrong elements. That is
   the same error world-fail.mjs made and fixed one layer out, and the fix is the same: walk the document and keep every element whose
   own text node names an instruction, rather than listing the ids someone remembered. The four ids are still reported, but the
   timeline's answer comes from the walk, and the frames are what catch the next version of this mistake.

   WHAT IT MEASURES, after review (29 Dec): not whether a screen MENTIONS coming back, which is a proxy, but whether there is an OPEN
   LOOP at each sample - something the player can actually DO that advances something and is not already finished. So every sample also
   lists the visible, enabled controls on screen (id, label, box), whether a pickup is within reach, and whether the card's own button is
   live. A screen can promise tomorrow and still give nobody anything to do; the control list is what separates those.

   AND IT TIMES THE FIRST MEANINGFUL ACTION, not just its presence: the first second at which a visible enabled control exists at all, and
   the first second a control that ADVANCES the session does (the card's Go button, a reachable pickup). If the first thing a new player
   can do arrives at ninety seconds, the session is over before it starts whatever is drawn on the screen.

   AND IT CAPTURES THE FRAME at every sample, because a list of surfaces is a claim and a picture is an artifact. PNGs land in
   /tmp/fs-<tag>/t<second>.png, one per sample, so the second the product goes quiet can be looked at rather than argued about.

   IT DOES NOT JUDGE THE RESULT. It reports the timeline and a summary. What counts as "nothing to come back for" is a judgement to make
   from the timeline and the frames, not to build into the probe.

   Runs on a marked rig account and changes nothing a player sees. */

import { spawn } from 'node:child_process';
import { markHeaders } from './lib/mark.mjs';
import { str } from '../../safe-read.js';

const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const TAG = 'fs' + Date.now().toString(36).slice(-5);
const PORT = 9300 + Math.floor(Math.random() * 400);
const SECONDS = Number(process.env.RIG_FS_SECONDS || 180); /* #1472c 180 s so the stop moment (last move + 30 s) is inside the window */
const STEP = 5;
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
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); const j = await r.json(); if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl; } catch {}
    await sleep(250);
  }
  throw new Error('chrome did not open a debugging port');
}

const ws = new WebSocket(await wsUrl());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0;
const pending = new Map();
const netLog = [];
const exceptions = [];
ws.onmessage = (m) => {
  let msg; try { msg = JSON.parse(m.data); } catch { return; }
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === 'Network.requestWillBeSent' && /\/api\//.test(msg.params.request.url)) {
    const u = msg.params.request.url.replace(BASE, '');
    if (/session-goal|next-thing|goal/i.test(u)) netLog.push('-> ' + msg.params.request.method + ' ' + u + ' ' + String(msg.params.request.postData || '').slice(0, 120));
  }
  if (msg.method === 'Runtime.exceptionThrown') exceptions.push(String((msg.params.exceptionDetails && msg.params.exceptionDetails.text) || '').slice(0, 140));
};
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++seq;
  pending.set(id, (msg) => (msg.error ? rej(new Error(method + ': ' + msg.error.message)) : res(msg.result)));
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);

const headers = markHeaders(TAG);
await S('Network.enable');
await S('Network.setExtraHTTPHeaders', { headers });
await S('Page.enable');
await S('Runtime.enable');
await S('Log.enable');

const evaluate = async (expression) => {
  const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return 'THREW ' + String(r.exceptionDetails.text || '').slice(0, 140);
  return r.result && r.result.value;
};

await S('Page.navigate', { url: BASE + '/play?capture' });
await sleep(12000);
const pressed = await evaluate(`(() => { const box = document.getElementById('ob-adult'); if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
  const join = document.getElementById('ob-join'); if (!join) return 'no #ob-join'; const r = join.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), disabled: join.disabled }); })()`);
if (pressed && pressed.startsWith('{')) {
  const b = JSON.parse(pressed);
  for (const type of ['mousePressed', 'mouseReleased']) { await S('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(120); }
}

/* a joined session or nothing here is being measured */
let session = null;
for (let i = 0; i < 45; i++) {
  await sleep(1000);
  const s = await evaluate(`JSON.stringify({ stage: window.__game && window.__game.state ? window.__game.state.stage : null,
    id: window.__game && window.__game.state && window.__game.state.account ? window.__game.state.account.playerId : null, lk: !!window.__lk })`);
  if (typeof s === 'string' && s.startsWith('{')) { const j = JSON.parse(s); if (j.stage === 'play' && j.id && j.lk) { session = j; break; } }
}
console.log('CHECK ' + (session ? 'ok   ' : 'FAIL ') + 'a fresh session reached play: ' + JSON.stringify(session));
if (!session) { console.log('PROBE FAILED: no session'); process.exit(1); }
const playerId = session.id;

const surface = `JSON.stringify({
  pill: (() => { const p = document.getElementById('first-goal'); if (!p) return null; const cs = getComputedStyle(p);
    return { text: (p.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 46), hidden: !!p.hidden, display: cs.display, visibility: cs.visibility }; })(),
  line: (() => { const l = document.getElementById('daily-line'); if (!l) return null; const cs = getComputedStyle(l);
    const lab = document.getElementById('daily-label');
    return { text: lab ? (lab.textContent || '').slice(0, 46) : null, hidden: !!l.hidden, display: cs.display, visibility: cs.visibility }; })(),
  card: (() => { const c = document.getElementById('next-thing'); if (!c) return null; const cs = getComputedStyle(c);
    const ln = document.getElementById('next-thing-line');
    return { text: ln ? (ln.textContent || '').slice(0, 46) : null, hidden: !!c.hidden, display: cs.display, visibility: cs.visibility }; })(),
  hint: (() => { const h = document.getElementById('move-hint'); if (!h) return null; const cs = getComputedStyle(h);
    return { text: (h.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 46), hidden: !!h.hidden, display: cs.display, visibility: cs.visibility }; })(),
  toast: ((document.querySelector('#toasts') || {}).innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 90),
  body: (document.body.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 200),
  points: window.__game.state.points, collected: window.__game.state._collected || 0,
  moved: !!window.__game.state._mvSeen, stamps: window.__game.state._stampsEver || 0,
  x: +window.__lk.player.x.toFixed(2), z: +window.__lk.player.z.toFixed(2),
  alive: (window.__lk.pickups || []).filter(q => q.alive).length,
  controls: (() => {
    const vis = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      return !el.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && !el.disabled && r.width > 8 && r.height > 8 && r.bottom > 0 && r.top < innerHeight; };
    const out = [];
    for (const el of document.querySelectorAll('button, a[href], [role=button]')) {
      if (!vis(el)) continue;
      const label = ((el.innerText || el.getAttribute('aria-label') || el.id || '') + '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!label) continue;
      out.push((el.id ? '#' + el.id : el.tagName.toLowerCase()) + ' "' + label + '"');
    }
    return out.slice(0, 12);
  })(),
  cardGo: (() => { const g = document.getElementById('next-thing-go'); if (!g) return null; const cs = getComputedStyle(g);
    return { hidden: !!g.hidden, display: cs.display, disabled: !!g.disabled, text: (g.innerText || '').trim().slice(0, 24) }; })(),
  /* #1472a THE SURFACES ARE NOT A LIST, THEY ARE WHATEVER IS DRAWING. The first run of this probe read four ids and reported
     "nothing visible" for the first 72 seconds; the frames it captured showed a landmark chip reading "Stamp · 2 m" on screen from
     the first frame. The instruction was there and the instrument was blind to it - the same mistake world-fail.mjs made and fixed by
     walking the document. So: every element whose OWN text node names an instruction, visible, with its id and class. */
  instructions: (() => {
    const pat = /stamp|next|collect|goal|streak|welcome|find|go to|tap/i;
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      let own = '';
      for (const n of el.childNodes) if (n.nodeType === 3) own += n.nodeValue || '';
      own = own.replace(/\s+/g, ' ').trim();
      if (!own || own.length > 90 || !pat.test(own)) continue;
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      if (el.hidden || cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
      if (r.width < 8 || r.height < 8) continue;
      out.push({ el: (el.id ? '#' + el.id : el.tagName.toLowerCase()) + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').filter(Boolean).slice(0, 2).join('.') : ''), text: own.slice(0, 60) });
    }
    return out.slice(0, 10);
  })(),
  cardSub: (() => { const s = document.getElementById('next-thing-sub'); return s ? (s.textContent || '').trim().slice(0, 60) : null; })(),
  streak: (() => { const p = document.getElementById('streak-pill'); if (!p) return null; const cs = getComputedStyle(p);
    return { text: (p.textContent || '').trim().slice(0, 40), hidden: !!p.hidden, display: cs.display, visibility: cs.visibility }; })(),
  nearPickup: (() => { const me = window.__lk.player; const ps = (window.__lk.pickups || []).filter(q => q.alive);
    let best = null; for (const q of ps) { const d = Math.hypot(q.x - me.x, q.z - me.z); if (best === null || d < best) best = d; } return best === null ? null : +best.toFixed(1); })(),
})`;

const seen = (s) => s && !s.hidden && s.display !== 'none' && s.visibility !== 'hidden' && s.text;

const rows = [];
const fs = await import('node:fs');
const FRAME_DIR = '/tmp/fs-' + TAG;
fs.mkdirSync(FRAME_DIR, { recursive: true });
const snap = async (label) => {
  const raw = await evaluate(surface);
  let j = null; try { j = JSON.parse(raw); } catch { return null; }
  /* the artifact: one frame per sample, so the quiet second can be looked at */
  try { const shot = await S('Page.captureScreenshot', { format: 'png' }); if (shot && shot.data) fs.writeFileSync(FRAME_DIR + '/t' + label + '.png', Buffer.from(shot.data, 'base64')); } catch { /* a missing frame does not void the sample */ }
  const visible = [];
  if (seen(j.pill)) visible.push('pill:"' + j.pill.text + '"');
  if (seen(j.line)) visible.push('line:"' + j.line.text + '"');
  if (seen(j.card)) visible.push('card:"' + j.card.text + '"');
  if (seen(j.hint)) visible.push('hint:"' + j.hint.text + '"');
  const cardUp = !!(j.card && !j.card.hidden && j.card.display !== 'none' && j.card.visibility !== 'hidden');
  const goLive = cardUp && j.cardGo && !j.cardGo.hidden && j.cardGo.display !== 'none' && !j.cardGo.disabled;
  const streakUp = j.streak && !j.streak.hidden && j.streak.display !== 'none' && j.streak.visibility !== 'hidden' && j.streak.text;
  const row = { t: label, visible, instructions: j.instructions || [], controls: j.controls || [], goLive, nearPickup: j.nearPickup, toast: j.toast,
    cardLine: j.card && j.card.text, cardSub: j.cardSub, streak: streakUp ? j.streak.text : null,
    points: j.points, collected: j.collected, moved: j.moved, x: j.x, z: j.z, body: j.body };
  rows.push(row);
  console.log('T' + label + ' ' + (visible.length ? visible.join(' | ') : '(none of the four named surfaces)')
    + ' | drawing=' + (row.instructions.length ? row.instructions.map(i => i.el + ' "' + i.text + '"').join(' ; ') : 'NOTHING')
    + ' | controls=' + (row.controls.length ? row.controls.join(',') : 'none')
    + ' | cardGo=' + (goLive ? 'live' : 'no') + ' nearPickup=' + j.nearPickup
    + (j.toast ? ' [toast: ' + j.toast + ']' : '') + ' pts=' + j.points + ' got=' + j.collected + ' moved=' + j.moved);
  return j;
};

await snap(0);
await sleep(10000);
await snap(10);
/* a person walks forward, then stops: without a move the first-move instruction never triggers and the probe would be measuring a
   statue rather than a first session */
await S('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, text: 'w' });
await sleep(2000);
await S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 });

let last = null;
for (let s = 12; s <= SECONDS; s += STEP) { await sleep(STEP * 1000); last = await snap(s); }

/* #1472c THE STOP MOMENT, and what would be LOST by not coming back. A player stops somewhere; the question this probe exists for is
   what the screen offers at that moment that is worth keeping. Last movement + 30 s is the stop: before that they are still playing,
   after it the session is over for any purpose a return decision cares about. */
let lastMoveAt = null;
for (let i = 1; i < rows.length; i++) {
  const a = rows[i - 1], b = rows[i];
  if (Math.abs(b.x - a.x) > 0.35 || Math.abs(b.z - a.z) > 0.35 || (!a.moved && b.moved)) lastMoveAt = b.t;
}
const stopRow = lastMoveAt == null ? null : (rows.find(r => r.t >= lastMoveAt + 30) || rows[rows.length - 1]);
const visibleCount = rows.filter(r => r.visible.length).length;
const firstVisible = rows.find(r => r.visible.length);
const cardRows = rows.filter(r => r.visible.some(v => v.startsWith('card:')));
const mentionsReturn = rows.some(r => /come back|tomorrow|return|streak|daily/i.test(r.body || ''));
const firstControl = rows.find(r => r.controls.length);
const firstAdvancing = rows.find(r => r.goLive || (r.nearPickup !== null && r.nearPickup <= 6));
const quiet = rows.filter(r => !r.instructions.length).map(r => r.t);
const firstInstruction = rows.find(r => r.instructions.length);
const frames = fs.readdirSync(FRAME_DIR).filter(f => f.endsWith('.png')).length;
console.log('AT THE STOP MOMENT ' + JSON.stringify(stopRow ? {
  stopAt: stopRow.t, lastMoveAt,
  cardLine: stopRow.cardLine || null, cardSub: stopRow.cardSub || null,
  streak: stopRow.streak, points: stopRow.points, collected: stopRow.collected,
  /* #1472c the count is READ from the card's own sub line, and null when the card is not up. The first version fell back to 0, which
     said "no goals open" at a moment when the card had simply not appeared yet - a reading of the instrument reported as a fact about
     the game, which is the mistake this probe has already made once. */
  openGoals: (() => { if (!stopRow.cardLine) return null; const m = /([0-9]+) left today/.exec(stopRow.cardSub || ''); return m ? Number(m[1]) : null; })(),
  cardUp: !!stopRow.cardLine,
  namesTomorrow: /tomorrow/i.test((stopRow.cardLine || '') + ' ' + (stopRow.cardSub || '')),
} : 'no stop moment inside the window'));
console.log('SUMMARY ' + JSON.stringify({
  playerId, samples: rows.length, frames,
  withSomethingVisible: visibleCount,
  firstVisibleAt: firstVisible ? firstVisible.t : null,
  firstInstructionOnScreenAt: firstInstruction ? firstInstruction.t : 'never',
  quietSamplesAt: quiet,
  instructionElementsSeen: [...new Set(rows.flatMap(r => r.instructions.map(i => i.el)))],
  firstControlAt: firstControl ? firstControl.t : 'never',
  firstAdvancingActionAt: firstAdvancing ? firstAdvancing.t : 'never',
  cardVisibleAt: cardRows.length ? cardRows[0].t + 's..' + cardRows[cardRows.length - 1].t + 's (' + cardRows.length + ' samples)' : 'never',
  cardGoLiveAt: rows.filter(r => r.goLive).map(r => r.t),
  anyTextMentionsReturning: mentionsReturn,
  moved: rows.some(r => r.moved), collected: last ? last.collected : null, points: last ? last.points : null,
  goalPosts: netLog,
}));
console.log('EXCEPTIONS ' + JSON.stringify(exceptions.slice(0, 3)));
const problems = [];
if (rows.length < 20) problems.push('only ' + rows.length + ' samples landed; the timeline is the instrument and it did not run');
if (frames < rows.length) problems.push('only ' + frames + ' frames for ' + rows.length + ' samples: the artifact is the evidence and it is incomplete');
console.log(problems.length ? 'PROBE FAILED ' + problems.join(' | ') : 'PROBE OK: ' + rows.length + ' samples, ' + visibleCount + ' with an instruction on screen');
console.log('DONE tag=' + TAG + ' player=' + playerId);
process.exit(problems.length ? 1 : 0);
