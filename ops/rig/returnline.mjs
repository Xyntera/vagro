/* DOES ANYTHING RECOGNISE A PLAYER WHO COMES BACK?

   Two sessions on one account, which is the smallest thing that can answer it:
     session 1  a fresh marked account joins, walks to the hub's spire, stamps for the first time.
     session 2  the same account, same stored login, a page reload later. Nothing is stamped in this session.
   WHAT IS READ: `state._remember` and its `shownAt` (the object the "Day N. The spire remembers you." line is drawn from), the
   daily label and count, `state._returning`, `state._streakN`, and every toast that appears.

   THE DISTINCTION THIS RIG EXISTS TO KEEP: a line that renders is the mechanism working. It is NOT a player who came back - a rig
   is not a person deciding to return, and no number here is evidence that anyone did. The judge can only say whether the surface
   that would greet a returning player is armed and drawn; whether people return is a different instrument.

   WHAT IS A SHORTCUT: the city is entered by loading /play with a stored account, not by riding a crossing; the walk is a held W
   key through the game's own updatePlayer with cam.yaw written the way the drag handler writes it. */
import fs from 'node:fs';
import { markHeaders } from './lib/mark.mjs';
import { describe } from '../../safe-read.js';
const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const CITY = process.env.CITY || 'elysiumhub';
const TAG = 'rl' + Date.now().toString(36).slice(-5);
const ACCOUNT_FILE = process.env.RL_ACCOUNT || '/home/sandbox/rig/returnline-account.json';
const RESUME = process.argv.includes('--resume');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--hide-scrollbars', '--mute-audio',
  '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'];

export function judge(out) {
  const v = [];
  const add = (n, ok, d) => v.push({ name: n, verdict: ok === null ? 'UNKNOWN' : ok ? 'PASS' : 'FAIL', detail: d });
  const s1 = out.session1 || {}, s2 = out.session2 || {};
  /* POSITIVE CONTROL FIRST: in resume mode the server has to have answered the returning question at all. `null` means the
     session was never written (an anonymous read), which is the rig being blind, not the player being absent. */
  if (out.resume) {
    const srv = s2.server || {};
    add('the instrument could see: the server answered whether this session is a return',
      typeof srv.returnedBefore === 'boolean' ? true : null,
      'returnedBefore=' + JSON.stringify(srv.returnedBefore) + ' visit.returned=' + JSON.stringify(srv.visitReturned) + ' status=' + srv.status + (srv.error ? ' error=' + srv.error : ''));
  }
  add('the first session stamped', s1.stamped === true, 'stamped=' + s1.stamped + ' after ' + (s1.walkSecs) + 's');
  add('the first stamp armed the line', s1.armed === true, 'armed=' + s1.armed);
  add('the line rendered in the session that earned it', s1.rendered === true, 'label="' + (s1.lineText || '') + '"');
  /* session 2 is a measurement, not a pass/fail: the honest output is what a returning session sees */
  /* the same-run second session is one minute old, and the server only calls a session returning after 30 minutes - so this
     verdict is UNKNOWN unless the rig came back through --resume after a real gap. */
  add('a returning session is recognised by something', out.resume ? (s2.recognised === null ? null : s2.recognised) : null,
    (out.resume ? '' : 'same-run second session: younger than the 30-minute gate, so not a return. ') + (s2.recognisedDetail || 'no recognition surface observed'));
  return v;
}

const puppeteer = (await import('puppeteer-core')).default;
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ARGS });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await p.setExtraHTTPHeaders({ ...markHeaders('full'), 'x-vagro-session': TAG });
const out = { tag: TAG, city: CITY, session1: {}, session2: {} };

const enter = async () => {
  await p.goto(BASE + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction('window.__lk', { timeout: 90000 });
  await sleep(3000);
  await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el && /Continue|Play/i.test((el.textContent || '').trim())) el.click(); });
  await p.waitForFunction('window.__lk && window.__lk.state && window.__lk.state.account && window.__lk.state.stage === "play"', { timeout: 90000 });
  await sleep(2500);
};
const lineSample = () => p.evaluate(() => {
  const dl = document.getElementById('daily-line');
  const label = ((document.getElementById('daily-label') || {}).textContent || '').trim();
  const count = ((document.getElementById('daily-count') || {}).textContent || '').trim();
  const rem = window.__lk.state && window.__lk.state._remember;
  return { hidden: dl ? !!dl.hidden : null, armed: !!rem, drawn: !!(rem && rem.shownAt), label: label.slice(0, 70), count: count.slice(0, 40),
    stamped: !!(window.__lk.state && window.__lk.state._passport && window.__lk.state._passport[window.__lk.state.city]) };
});
const toasts = () => p.evaluate(() => Array.from(document.querySelectorAll('.lk-toast, [id^="toast"]')).map(e => (e.textContent || '').trim()).filter(Boolean).slice(0, 8));

/* ---------------- session 1 (skipped in --resume) ---------------- */
if (RESUME) {
  const acc = JSON.parse(fs.readFileSync(ACCOUNT_FILE, 'utf8'));
  out.player = acc.playerId; out.resumedFrom = acc; out.resume = true;
  await p.goto(BASE + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction('window.__lk', { timeout: 90000 });
  await p.evaluate((a) => { localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: a.playerId, token: a.token, name: a.name, district: a.district, look: a.look })); }, acc);

  const s2r = [];
  await enter();
  /* POSITIVE CONTROL: an unanswered read (`returnedBefore: null`) is not "this player never came back" - it is a session the
     server was never told about, which is what an unauthenticated resume produces. Read the same endpoint the client reads, with
     the account's own Bearer token, and record what the server actually answered. Without this the rig reports the rig. */
  try {
    out.session2.server = await p.evaluate(async () => {
      const st = window.__lk.state, a = st.account;
      const r = await fetch('/api/players/' + a.playerId, { headers: { Authorization: 'Bearer ' + a.token, 'x-vagro-session': window.__RIG_TAG || '' } });
      const d = await r.json();
      return { status: r.status, returnedBefore: d && d.returnedBefore, visitReturned: d && d.visit && d.visit.returned,
        stampsEver: d && d.player && d.player.stampsEver, joinedAt: d && d.player && d.player.joinedAt };
    });
  } catch (e) { out.session2.server = { error: describe(e).slice(0, 120) }; }
  /* the account must be the authenticated one: without its Bearer token the read is anonymous, no session row is written, and
     `returnedBefore` answers null - which reads exactly like "this player never came back" */
  await p.waitForFunction('window.__lk.state.account && window.__lk.state.account.token', { timeout: 60000 });
  /* 75 SAMPLES, NOT 14. The greeting retires after the session's first minute (#1424h), so a 14 s window cannot see the retire
     at all - it can only repeat the code's claim. This samples past the mark and records the frame the pill clears. */
  for (let i = 0; i < 75; i++) {
    /* THE RETURNING GREETING IS NOT THE DAILY LINE. `fgWelcome()` (#217) writes "welcome back, and how many goals are left" into
       the FIRST-GOAL pill and retires after the session's first minute, so a rig that only samples #daily-line reports "nothing
       recognised the player" while the greeting is on the other element. Both surfaces are read here. */
    s2r.push(await p.evaluate(() => ({ returning: window.__lk.state._returning === true, streak: window.__lk.state._streakN || null,
      remember: !!window.__lk.state._remember, stampsEver: window.__lk.state._stampsEver || null,
      label: ((document.getElementById('daily-label') || {}).textContent || '').trim().slice(0, 70),
      dlHidden: (document.getElementById('daily-line') || {}).hidden === true,
      pill: ((document.getElementById('first-goal-label') || {}).textContent || '').trim().slice(0, 90),
      pillHidden: (document.getElementById('first-goal') || {}).hidden === true,
      /* the greeting's own state beside its text: if `done` is set and the label still reads "Welcome back", the state retired
         and the label was never repainted, which is a different finding from the greeting never retiring */
      welcomeDone: !!window.__lk.state._fgWelcomeDone, bootAt: window.__lk.state._fgBootAt || null,
      sinceBootMs: window.__lk.state._fgBootAt ? Date.now() - window.__lk.state._fgBootAt : null })));
    await sleep(1000);
  }
  out.session2.samples = s2r; out.session2.toasts = await toasts();
  out.session2.returning = s2r.some(x => x.returning);
  out.session2.streakSeen = [...new Set(s2r.map(x => x.streak).filter(v => v !== null))].slice(0, 4);
  out.session2.labelsSeen = [...new Set(s2r.map(x => x.label).filter(Boolean))].slice(0, 6);
  out.session2.pillsSeen = [...new Set(s2r.map(x => x.pill).filter(Boolean))].slice(0, 6);
  /* the retire, as a frame rather than a claim: the first sample index where the greeting was up and the next one where it is not */
  {
    const at = s2r.findIndex(x => /welcome back/i.test(x.pill));
    const gone = at >= 0 ? s2r.findIndex((x, i) => i > at && !/welcome back/i.test(x.pill)) : -1;
    out.session2.greetingRetire = at < 0 ? { seen: false }
      : { seen: true, firstAtSec: at, clearedAtSec: gone, heldSec: gone < 0 ? null : gone - at };
  }
  const welc = out.session2.toasts.some(t => /welcome back|again|remember/i.test(t));
  out.session2.recognised = out.session2.returning || welc ? true : null;
  out.session2.recognisedDetail = out.session2.returning ? '_returning=true after a real gap (account older than 30 min)'
    : 'still not recognised: labels=' + JSON.stringify(out.session2.labelsSeen) + ' toasts=' + JSON.stringify(out.session2.toasts).slice(0, 120);
  out.session1 = { skipped: 'resume mode' };
  console.log(JSON.stringify(out));
  for (const v of judge(out)) console.log(v.verdict + '  ' + v.name + '  [' + v.detail + ']');
  await b.close(); process.exit(0);
}
await p.goto(BASE + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
const j = await p.evaluate(async (name) => {
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, district: 'none', adult: true, look: {}, tz: 330 }) });
  const d = await r.json(); if (!r.ok) return { ok: false, d };
  localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
  localStorage.removeItem('lk.lastCity'); localStorage.removeItem('vagro.goals');
  return { ok: true, id: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look };
}, 'Ret' + TAG.slice(-3));
if (!j.ok) { console.log(JSON.stringify({ error: 'join refused', j })); await b.close(); process.exit(1); }
out.player = j.id;
/* THE ACCOUNT HAS TO OUTLIVE THE RUN. The server only calls a session returning after 30 minutes (`returnedBefore`), so the
   second half of this question cannot be answered inside one run: the rig writes the login down and `--resume` comes back as
   the same player later. Without this the only "returning" session a run can produce is one minute old, which the server is
   right to refuse to call a return. */
/* THE TOKEN IS THE POINT. The server writes a session row only on an authenticated read of /players/<id> (`server.js:1901`,
   "a returning player's login is a page load too"), so a resumed session that cannot send its Bearer token writes no row,
   `sessionReturned` answers null, and `returnedBefore` is null - which reads exactly like "this player never came back". The
   first version of this rig stored no token (the join handler returned only an id), so the resume it ran was anonymous and its
   null was the rig's, not the game's. */
try { fs.writeFileSync(ACCOUNT_FILE, JSON.stringify({ playerId: j.id, token: j.token, name: j.name, district: j.district, look: j.look, joinedAt: new Date().toISOString() })); } catch (e) {}
await enter();

const lm = await p.evaluate(() => {
  const w = window.__lk.world || {}, me = window.__lk.player;
  const lb = w.landmarkBase;
  return lb ? { x: lb.x, z: lb.z, hw: lb.hw, hd: lb.hd, round: !!lb.round, px: me ? +me.x.toFixed(1) : null, pz: me ? +me.z.toFixed(1) : null } : null;
});
out.session1.landmark = lm;
const gapOf = (s, lb) => {
  if (!s || !lb) return null; const dx = Math.abs(s.x - lb.x), dz = Math.abs(s.z - lb.z);
  return lb.round ? Math.max(0, Math.hypot(dx, dz) - (lb.hw + lb.hd) / 2) : Math.max(0, Math.max(dx - lb.hw, dz - lb.hd));
};
const t0 = Date.now();
await p.keyboard.down('w');
let arrived = false, best = 1e9;
while (Date.now() - t0 < 60000) {
  const s = await p.evaluate(() => ({ x: window.__lk.player.x, z: window.__lk.player.z,
    stamped: !!(window.__lk.state._passport && window.__lk.state._passport[window.__lk.state.city]) }));
  const g = gapOf(s, lm);
  await p.evaluate((t) => { const me = window.__lk.player; const aim = Math.atan2(t.x - me.x, t.z - me.z); if (window.__lk.cam) window.__lk.cam.yaw = aim; me.dir = aim; }, lm);
  if (g < best) best = g;
  if (s.stamped) { arrived = true; break; }
  if (g <= 1.2) { arrived = true; }
  await sleep(250);
}
await p.keyboard.up('w');
await sleep(1500);
out.session1.walkSecs = +((Date.now() - t0) / 1000).toFixed(1);
out.session1.bestGap = +best.toFixed(2);
out.session1.arrived = arrived;
/* sample the line across the window the return line can own: up to 10 s of waiting plus its 12 s */
const samples = [];
for (let i = 0; i < 16; i++) { samples.push(await lineSample()); await sleep(1000); }
out.session1.samples = samples;
out.session1.stamped = samples.some(s => s.stamped);
out.session1.armed = samples.some(s => s.armed);
out.session1.rendered = samples.some(s => s.drawn && /remembers/i.test(s.label));
out.session1.lineText = (samples.find(s => /remembers/i.test(s.label)) || {}).label || '';
out.session1.labelsSeen = [...new Set(samples.map(s => s.label).filter(Boolean))].slice(0, 6);
out.session1.countsSeen = [...new Set(samples.map(s => s.count).filter(Boolean))].slice(0, 6);

/* ---------------- session 2: the same account, a reload later, nothing stamped ---------------- */
const s1Player = await p.evaluate(() => ({ id: window.__lk.state.account.playerId, streak: window.__lk.state._streakN || null }));
out.session1.playerFromPage = s1Player;
await p.evaluate(() => { window.__toastLog = []; const push = window.pushToast; });
await enter();
const s2 = [];
for (let i = 0; i < 14; i++) {
  const st = await p.evaluate(() => ({ returning: window.__lk.state._returning === true, streak: window.__lk.state._streakN || null,
    remember: !!window.__lk.state._remember, stampsEver: window.__lk.state._stampsEver || null,
    label: ((document.getElementById('daily-label') || {}).textContent || '').trim().slice(0, 70),
    dlHidden: (document.getElementById('daily-line') || {}).hidden === true }));
  s2.push(st); await sleep(1000);
}
out.session2.samples = s2;
out.session2.toasts = await toasts();
out.session2.returning = s2.some(x => x.returning);
out.session2.streakSeen = [...new Set(s2.map(x => x.streak).filter(v => v !== null))].slice(0, 4);
out.session2.labelsSeen = [...new Set(s2.map(x => x.label).filter(Boolean))].slice(0, 6);
out.session2.remember = s2.some(x => x.remember);
const welcomed = out.session2.toasts.some(t => /welcome back|again|remember/i.test(t));
out.session2.recognised = out.session2.returning || welcomed ? true : null;
out.session2.recognisedDetail = out.session2.returning ? '_returning=true (the client knew this account had been here before)'
  : welcomed ? 'a welcome-back line was shown: ' + JSON.stringify(out.session2.toasts).slice(0, 160)
  : 'nothing in the returning session referred to the earlier one: _returning=' + JSON.stringify(s2.map(x => x.returning).slice(0, 3)) +
    ', labels=' + JSON.stringify(out.session2.labelsSeen) + ', toasts=' + JSON.stringify(out.session2.toasts).slice(0, 120);

console.log(JSON.stringify(out));
for (const v of judge(out)) console.log(v.verdict + '  ' + v.name + '  [' + v.detail + ']');
await b.close();
