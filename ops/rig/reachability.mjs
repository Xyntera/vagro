/* WHAT CAN EACH CITY ACTUALLY FINISH? The daily goals ask for five things: collect five items, stamp a landmark, visit two
   cities, ride 400 m on a vehicle, chat with a second player. `goalOffered` only ever tested the chat precondition, so three of
   the other four were assumed rather than measured. #833 tested the stamp. This rig measures the rest per city, from the built
   world rather than from the city data:
     - vehicles: `__lk.parked` after buildParked() ran, which is the thing a ride needs (PARK_KINDS spots can all fail to find
       clear ground, and the function `continue`s on failure - a city with zero parked vehicles cannot start the route goal)
     - pickups: live pickups at load, the thing the collect goal needs
     - landmark: `worldData.landmarkBase` presence and the walkable gap from the player, the thing the stamp goal needs
     - exits: the transit beacon the city goal needs to leave
   WHAT IS A SHORTCUT: the city is entered with __lk.loadCity, not by riding a crossing, and nothing is walked. A vehicle counted
   here is a vehicle that exists; whether a player can steer it 400 m is the route rig's question, not this one.

   HOW TO RUN IT (rigs resolve puppeteer-core from the sandbox rig directory, not from the repo):
     sed -e "s#from './lib/mark.mjs'#from '/home/sandbox/lw-fresh/ops/rig/lib/mark.mjs'#" \
         -e "s#from '../../safe-read.js'#from '/home/sandbox/lw-fresh/safe-read.js'#" \
         ops/rig/reachability.mjs > /home/sandbox/rig/reach.mjs
     cd /home/sandbox/rig && ONLY=mumbai,london node reach.mjs     # ONLY=<ids> for a chunk, omit for all 41

   THE RUN THIS PRODUCED IS COMMITTED beside it: ops/rig/reachability-run-2026-12-23.json. The header numbers are that file's.
   THE NUMBERS (23 Dec, 40 cities + the hub, two runs):
     vehicles per city: 11 in 29 cities, 10 in 7, 9 in 2 (toronto, madrid), 5 in 1 (mumbai), zero nowhere
     pickups: 40 alive in all 39 real cities; 15 in elysiumhub (the hub's fallback ring, #259)
     landmark base: present in all 40, the two label-only districts included
   The first run reported the hub at zero. That was this rig reading the pickups array 1.2 s after the load, before the hub's
   slots had spawned - the settle loop below is the fix, and the direction of that error is the one to remember: a rig that reads
   early lies in the direction of "nothing there". */
import { markHeaders } from './lib/mark.mjs';
import { describe } from '../../safe-read.js';
const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const TAG = 'rc' + Date.now().toString(36).slice(-5);
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--hide-scrollbars', '--mute-audio',
  '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'];

export function judge(out) {
  const v = [];
  const add = (n, ok, d) => v.push({ name: n, verdict: ok === null ? 'UNKNOWN' : ok ? 'PASS' : 'FAIL', detail: d });
  const rows = ((out && out.cities) || []).filter(r => !r.skipped);
  add('every city was measured', rows.length >= 39, rows.length + ' cities');
  const noVeh = rows.filter(r => !(r.parked >= 1)).map(r => r.id);
  add('every city has at least one vehicle for the route goal', rows.length && noVeh.length === 0, noVeh.length ? 'none in: ' + noVeh.join(',') : 'all ' + rows.length);
  /* A CAPPED SETTLE IS UNKNOWN, NOT A MEASUREMENT. The loop stops when the pickups count stops moving, but 8 s is a ceiling, and
     a city still spawning when the ceiling lands gets measured with whatever it had - which can pass. A row that hit the cap says
     nothing about the city; it says something about the rig. */
  /* POSITIVE CONTROL, before any verdict: did the instrument work? The settle loop is only a measurement if it stopped because
     the pickups count stopped moving. Three of tonight's findings were this rig reporting its own blindness - the hub read at
     1.2 s, a fixed sleep mistaken for a settle - so the control runs first and a run where nothing settled by condition reports
     UNKNOWN rather than a verdict about cities. */
  const settledByCondition = rows.filter(r => (r.settleMs || 0) < 8000 && (r.alivePickups || 0) > 0);
  add('the instrument could see: the pickups count settled on the condition, not the cap',
    rows.length === 0 ? null : (settledByCondition.length > 0 ? true : null),
    settledByCondition.length + ' of ' + rows.length + ' rows settled below the cap; worst ' + Math.max(0, ...rows.map(r => r.settleMs || 0)) + ' ms');
  const capped = rows.filter(r => (r.settleMs || 0) >= 8000).map(r => r.id);
  const settled = rows.filter(r => !capped.includes(r.id));
  const fewPick = settled.filter(r => !(r.alivePickups >= 5)).map(r => r.id + '=' + r.alivePickups);
  add('every city has five live pickups for the collect goal', capped.length ? null : (rows.length && fewPick.length === 0),
    capped.length ? 'settle cap hit in: ' + capped.join(',') + ' - not measured' : (fewPick.length ? fewPick.join(',') : 'all ' + rows.length + ', worst settle ' + Math.max(0, ...rows.map(r => r.settleMs || 0)) + ' ms'));
  const noLm = rows.filter(r => !r.landmarkBase).map(r => r.id);
  add('every city has a landmark base (the stamp goal)', rows.length && noLm.length === 0, noLm.length ? 'none in: ' + noLm.join(',') : 'all ' + rows.length);
  return v;
}

const puppeteer = (await import('puppeteer-core')).default;
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ARGS });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await p.setExtraHTTPHeaders({ ...markHeaders('full'), 'x-vagro-session': TAG });
await p.goto(BASE + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
const j = await p.evaluate(async (name) => {
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, district: 'none', adult: true, look: {}, tz: 330 }) });
  const d = await r.json(); if (!r.ok) return { ok: false, d };
  localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
  localStorage.removeItem('lk.lastCity'); localStorage.removeItem('vagro.goals');
  return { ok: true, id: d.player.id };
}, 'Reach' + TAG.slice(-3));
if (!j.ok) { console.log(JSON.stringify({ error: 'join refused', j })); await b.close(); process.exit(1); }
await p.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
await sleep(3500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el && /Continue|Play/i.test((el.textContent || '').trim())) el.click(); });
await p.waitForFunction('window.__lk && window.__lk.state && window.__lk.state.account', { timeout: 90000 });
const ids = await p.evaluate(async () => { const r = await fetch('/api/cities'); const d = await r.json(); return d.cities.map(c => c.id); });
const list = (ONLY || ids).filter(id => id !== 'kerala'); /* kerala is retired: it has no landmark base and the queue is not offered there */
console.log('cities: ' + list.length + '  ' + list.join(','));

const gap = (r) => {
  const lb = r.landmarkBase; if (!lb) return null;
  const dx = Math.abs(r.x - lb.x), dz = Math.abs(r.z - lb.z);
  if (lb.round) return +Math.max(0, Math.hypot(dx, dz) - (lb.hw + lb.hd) / 2).toFixed(1);
  return +Math.max(0, Math.max(dx - lb.hw, dz - lb.hd)).toFixed(1);
};
const out = { tag: TAG, cities: [] };
async function revive() {
  /* a city that crashes the renderer (newyork did, on a 2 GB box with 41 loads in one page) leaves every later frame detached,
     and a rig that keeps reading a detached frame reports the crash as "no vehicles in nine cities". Reload and re-enter. */
  try { await p.goto(BASE + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 }); } catch (e) {}
  await p.waitForFunction('window.__lk && window.__lk.state && window.__lk.state.account', { timeout: 90000 });
  await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el && /Continue|Play/i.test((el.textContent || '').trim())) el.click(); });
  await sleep(2500);
}
for (const id of list) {
  try {
    await p.evaluate((c) => window.__lk.loadCity(c), id);
    await p.waitForFunction((c) => window.__lk.state.city === c && window.__lk.world && window.__lk.world.landmarkBase !== undefined, { timeout: 60000 }, id);
    /* SETTLE ON THE PICKUPS, DO NOT GUESS AT THEM. #1428: this rig read the pickups array 1.2 s after the load, and reported the
       hub at zero while a fresh account standing in the hub had fifteen - the slots spawn as their cooldowns expire, and a city
       loaded 40th in a row has not spawned them yet at 1.2 s. Poll until the count stops moving (or 8 s), and record how long
       that took, so a number can never again be a measurement of the rig's own patience. */
    const t0 = Date.now(); let last = -1, stable = 0, seen = 0;
    while (Date.now() - t0 < 8000) {
      const n = await p.evaluate(() => (window.__lk.pickups || []).filter(q => q.alive).length);
      if (n === last) { stable += 1; if (stable >= 3 && n > 0) break; } else { last = n; stable = 0; }
      seen = n; await sleep(500);
    }
    const settleMs = Date.now() - t0;
    const s = await p.evaluate(() => {
      const w = window.__lk.world, me = window.__lk.player, st = window.__lk.state;
      const pk = window.__lk.parked || [];
      return { id: st.city, parked: pk.length, kinds: [...new Set(pk.map(q => q.kind))].sort(),
        alivePickups: (window.__lk.pickups || []).filter(q => q.alive).length,
        landmarkBase: w.landmarkBase ? { x: w.landmarkBase.x, z: w.landmarkBase.z, hw: w.landmarkBase.hw, hd: w.landmarkBase.hd, round: !!w.landmarkBase.round } : null,
        stage: st.stage,
        x: me ? +me.x.toFixed(1) : null, z: me ? +me.z.toFixed(1) : null,
        step: (() => { try { return window.__lk.missionStep(); } catch (e) { return 'threw'; } })() };
    });
    s.gapToLandmark = s.landmarkBase ? gap(s) : null;
    s.settleMs = settleMs; s.pickupsFirstSeen = seen;
    out.cities.push(s);
    console.log(JSON.stringify(s));
  } catch (e) {
    const first = describe(e).slice(0, 100);
    try {
      await revive();
      await p.evaluate((c) => window.__lk.loadCity(c), id);
      await p.waitForFunction((c) => window.__lk.state.city === c && window.__lk.world && window.__lk.world.landmarkBase !== undefined, { timeout: 60000 }, id);
      /* THE RETRY PATH HAS TO RECORD ITS SETTLE TOO. It ran the same condition loop and then built `s2` with no `settleMs`, so the
         control read `(undefined || 0) < 8000` as "settled by condition" - true by absence - and a retried city that actually hit
         the cap would have its low count blamed on the city. A control with a path around it is worse than no control. */
      const t1 = Date.now(); let l2 = -1, st2 = 0, firstSeen2 = 0;
      while (Date.now() - t1 < 8000) { const n = await p.evaluate(() => (window.__lk.pickups || []).filter(q => q.alive).length); if (n === l2) { st2 += 1; if (st2 >= 3 && n > 0) break; } else { l2 = n; st2 = 0; } firstSeen2 = n; await sleep(500); }
      const settleMs2 = Date.now() - t1;
      const s2 = await p.evaluate(() => { const w = window.__lk.world, me = window.__lk.player, st = window.__lk.state, pk = window.__lk.parked || [];
        return { id: st.city, parked: pk.length, kinds: [...new Set(pk.map(q => q.kind))].sort(), alivePickups: (window.__lk.pickups || []).filter(q => q.alive).length,
          landmarkBase: w.landmarkBase ? { x: w.landmarkBase.x, z: w.landmarkBase.z, hw: w.landmarkBase.hw, hd: w.landmarkBase.hd, round: !!w.landmarkBase.round } : null,
          stage: st.stage, x: me ? +me.x.toFixed(1) : null, z: me ? +me.z.toFixed(1) : null, step: (() => { try { return window.__lk.missionStep(); } catch (e) { return 'threw'; } })(), recovered: first };
      });
      s2.gapToLandmark = s2.landmarkBase ? gap(s2) : null;
      s2.settleMs = settleMs2; s2.pickupsFirstSeen = firstSeen2;
      out.cities.push(s2); console.log(JSON.stringify(s2));
    } catch (e2) {
      out.cities.push({ id, error: first + ' / ' + describe(e2).slice(0, 100) });
      console.log(JSON.stringify({ id, error: first + ' / ' + describe(e2).slice(0, 100) }));
      try { await revive(); } catch (e3) { console.log(JSON.stringify({ id, error: 'revive failed' })); }
    }
  }
}
console.log(JSON.stringify(out));
for (const v of judge(out)) console.log(v.verdict + '  ' + v.name + '  [' + v.detail + ']');
const failed = judge(out).filter(v => v.verdict !== 'PASS');
console.log('REACH ' + (failed.length ? 'RED (' + failed.length + ' not PASS)' : 'GREEN'));
await b.close();
process.exit(failed.length ? 1 : 0);
