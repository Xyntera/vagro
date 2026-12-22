/* HOW LONG UNTIL THE TRAVELER STEP, and does it ever appear?

   WHY: missionStep() puts collect before the traveler, gated on the client's own collect count (GOALS: 'Collect 5 items', 5).
   The full loop rig jumps straight to the traveler by calling loadCity and walking, which skips the gate. This one walks the gate
   the way a first session does: arrive, stamp the landmark, collect five items, then read what the pill tells the player.

   WHAT IT MEASURES: seconds from "in play" to the fifth pickup, and the pill text after it. A rig does not get bored, does not
   misread a chevron and does not put the phone down; those three are the caveat on every number here.

   WHAT IS REAL: the walk uses a held W key through the game's own updatePlayer with the aim written to cam.yaw (the field the drag
   handler writes), pickups are collected by the game's own proximity code, and the goal counter is the game's own bumpGoal.
   WHAT IS A SHORTCUT: the city is entered with __lk.loadCity instead of by riding a crossing. */
import fs from 'node:fs';
import { markHeaders } from './lib/mark.mjs';
import { describe } from '../../safe-read.js'; /* a rig that reads an error directly is the same defect the server rule forbids */
const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const CITY = process.env.CITY || 'mumbai';
const TAG = 'cg' + Date.now().toString(36).slice(-5);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--hide-scrollbars', '--mute-audio',
  '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'];
/* REPLAY MODE: node ops/rig/collectgate.mjs --replay <log> re-judges a recorded run with the judge as it is now. A fix verified
   only by a passing judge is verified by the thing that was just wrong, so the recorded pre-fix measurements have to be able to
   come out red through the same code path that now says green. */
{
  const at = process.argv.indexOf('--replay');
  if (at !== -1) {
    const raw = fs.readFileSync(process.argv[at + 1], 'utf8');
    const from = raw.indexOf('{'), to = raw.lastIndexOf('}');
    const recorded = JSON.parse(raw.slice(from, to + 1));
    const verdicts = judge(recorded);
    for (const v of verdicts) console.log(v.verdict + '  ' + v.name + '  [' + v.detail + ']');
    const failed = verdicts.filter(v => v.verdict !== 'PASS');
    console.log('REPLAY ' + (failed.length ? 'RED (' + failed.length + ' not PASS)' : 'GREEN'));
    process.exit(failed.length ? 1 : 0);
  }
}
/* The judge, as a function of the measurement, so a recorded run can be re-judged. That is what makes the red half of the
 evidence reproducible: a pre-fix run's measurements go through the current judge and must come out red. */
export function judge(out) {
const pill = (o) => (o && o.label) || '';
const verdicts = [];
const add = (name, ok, detail) => verdicts.push({ name, verdict: ok === null ? 'UNKNOWN' : ok ? 'PASS' : 'FAIL', detail });
add('the stamp happened', out.afterStamp && out.afterStamp.stamped === true,
  out.afterStamp ? 'stamped=' + out.afterStamp.stamped + ' after ' + (out.stampWalk && out.stampWalk.secs) + 's' : 'no snapshot');
/* the label has to name the step, not just be visible: the first version of this judge passed a visible pill reading
   "Stamp the landmark" after the stamp had already been taken, which is the same defect one level up - a check that could not see
   the thing it was checking. */
const LABEL_FOR = { stamp: /stamp/i, trail: /trail|walk|next city/i, collect: /collect|item/i, traveler: /travel|find|hunt/i };
const names = (step, p) => !!(p && p.hidden === false && LABEL_FOR[step] && LABEL_FOR[step].test(pill(p)));
/* the step comes from the page, not from a re-derivation. `collect` is the one step the pill stands down for on purpose (#337,
   the daily line carries it), so it is judged as hidden-and-named-by-the-line rather than as a missing pill. */
{
  const p1 = out.pillAfterStamp || {};
  /* a recording made before missionStep was exposed has no step; fall back to the queue the same run recorded, and say so */
const q1 = out.queue || {};
const step = p1.step != null ? p1.step : (q1.trailPending ? 'trail' : !q1.collectDone ? 'collect' : (q1.travPresent && !q1.travFound && !q1.travGivenUp ? 'traveler' : 'none'));
  /* a null step means the queue is empty, and the pill is then allowed to carry the next-city prompt (#214) - the queue has
     nothing to point at, so any pill is a legitimate one. Anything else has to name its step. */
  add('after the stamp the pill shows what the queue says',
    step === 'unexposed' ? null : step === null ? (p1.hidden === true || !!p1.label) : step === 'collect' ? p1.hidden === true : names(step, p1),
    'step=' + step + ' pill=' + JSON.stringify(p1));
}
add('five items were collected', out.queue ? out.queue.collectDone === true : null,
  out.queue ? 'collect=' + out.queue.collect + '/5 at ' + out.fifthAtSecs + 's' : 'no queue read');
/* a traveler already found is a finished mission, not a run that failed to reach it: the rig walks over it on the way to items */
add('the run reached the traveler step', out.queue && out.queue.travFound ? true : out.travelerStepNext === true,
  'travelerStepNext=' + out.travelerStepNext + ' travFound=' + (out.queue && out.queue.travFound) + ' queue=' + JSON.stringify(out.queue));
{
  const p2 = out.pillAfterCollect || {};
  /* the return-line window: if the line took the slot, the count slot must be carrying the mission, not blank */
  {
    const w = out.returnLineWindow;
    /* a verdict needs enough samples to mean anything: one 0.5 s sample with an empty count would pass a one-second threshold and
       call a blank window clean. Three samples is the floor, and below it the answer is UNKNOWN. */
    /* ONLY THE COLLECT STEP IS JUDGED. The #823 fix fills the count slot while the queue is on collect; in the traveler, trail or
       stamp steps the slot is deliberately empty and the pill carries the step instead, so an empty slot there is correct behaviour.
       A window with no collect samples is UNKNOWN rather than a pass or a fail. */
    const collectSamples = w ? (w.collectSamples || 0) : 0;
    add('the return line never leaves the count slot blank while the queue is on collect',
      !w || collectSamples < 3 ? null : w.collectLongestBlankSecs <= 1,
      w ? `return-line samples=${w.returnLineSamples} by step=${JSON.stringify(w.byStep)} collect=${collectSamples} blank=${w.collectBlankSamples} longest blank=${w.collectLongestBlankSecs}s` : 'no window measured');
  }
  add('after the fifth item the pill shows what the queue says',
    p2.step === 'unexposed' ? null : p2.step === null ? (p2.hidden === true || !!p2.label) : p2.step === 'collect' ? p2.hidden === true : names(p2.step, p2),
    'step=' + p2.step + ' pill=' + JSON.stringify(p2));
}
return verdicts;
}

/* the browser is imported where it is used, so a replay of a recorded run needs no browser and no dependency */
const out = { runs: [] };
const puppeteer = (await import('puppeteer-core')).default;
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ARGS });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
await p.setExtraHTTPHeaders({ ...markHeaders('full'), 'x-vagro-session': TAG });
const join = async (nm) => p.evaluate(async (name) => {
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, district: 'none', adult: true, look: {}, tz: 330 }) });
  const d = await r.json(); if (!r.ok) return { ok: false, d };
  localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
  localStorage.removeItem('lk.lastCity'); localStorage.removeItem('vagro.goals');
  return { ok: true, id: d.player.id };
}, nm);

await p.goto(BASE + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
const j = await join('Gate' + TAG.slice(-3));
if (!j.ok) { console.log(JSON.stringify({ error: 'join refused', j })); await b.close(); process.exit(1); }
await p.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
await sleep(3500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el && /Continue|Play/i.test((el.textContent || '').trim())) el.click(); });
await p.waitForFunction('window.__lk && window.__lk.state && window.__lk.state.account', { timeout: 90000 });
await p.evaluate((c) => window.__lk.loadCity(c), CITY);
await sleep(9000);
await p.evaluate(() => { window.__rigKey = { w: false }; addEventListener('keydown', e => { if (e.key === 'w' || e.key === 'W') window.__rigKey.w = true; }); addEventListener('keyup', e => { if (e.key === 'w' || e.key === 'W') window.__rigKey.w = false; }); });

/* the pill is #first-goal with its own label; the earlier selector found the goals panel button instead and reported 'Goals' */
/* the step the page itself says it is on. Re-deriving it from localStorage was the flaw: the two can disagree, and when they did
   this rig could not tell which branch hid the pill. */
const pillText = () => p.evaluate(() => {
  const el = document.getElementById('first-goal-label'); const box = document.getElementById('first-goal');
  let step = 'unexposed';
  try { step = window.__lk && window.__lk.missionStep ? window.__lk.missionStep() : 'unexposed'; } catch (e) { step = 'threw'; }
  return { label: el ? (el.textContent || '').trim().slice(0, 60) : null, hidden: box ? !!box.hidden : null, step };
});
const snap = () => p.evaluate(() => {
  const st = window.__lk.state, me = window.__lk.player;
  const g = (() => { try { return JSON.parse(localStorage.getItem('vagro.goals') || '{}'); } catch (e) { return {}; } })();
  const alive = window.__lk.pickups.filter(q => q.alive);
  const near = alive.map(q => ({ q, d: Math.hypot(q.x - me.x, q.z - me.z) })).sort((a, b) => a.d - b.d)[0] || null;
  return { x: +me.x.toFixed(1), z: +me.z.toFixed(1), collected: st._collected || 0, goalCollect: (g.n && g.n.collect) || 0,
    stamped: !!(st._passport && st._passport[st.city]), alive: alive.length,
    nearest: near ? { x: near.q.x, z: near.q.z, d: +near.d.toFixed(2) } : null };
});

/* one walk: hold W, aim at (tx,tz), follow a wall if the distance stops improving */
async function walkTo(tx, tz, budgetMs, onTick) {
  await p.keyboard.down('w');

const t0 = Date.now(); let best = Infinity, stall = 0, tangent = 0, sign = 1, tangentUntil = 0, last = null;
  while (Date.now() - t0 < budgetMs) {
    let s;
    try {
      s = await p.evaluate((t) => {
      const me = window.__lk.player, dx = t.tx - me.x, dz = t.tz - me.z, d = Math.hypot(dx, dz);
      const aim = Math.atan2(dx, dz) + (t.tangent ? t.tangent * Math.PI / 2 : 0);
      if (window.__lk.cam) window.__lk.cam.yaw = aim;
      me.dir = aim;
      const st = window.__lk.state, g = (() => { try { return JSON.parse(localStorage.getItem('vagro.goals') || '{}'); } catch (e) { return {}; } })();
      return { d: +d.toFixed(2), x: +me.x.toFixed(1), z: +me.z.toFixed(1), collected: st._collected || 0,
        goalCollect: (g.n && g.n.collect) || 0, stamped: !!(st._passport && st[ 'city'] && st._passport[st.city]) };
      }, { tx, tz, tangent });
    } catch (e) {
      /* a detached frame means the page navigated mid-walk (a reload or a reconnect). That is a rig failure, not a game finding:
         record it and stop this walk rather than crashing the run, so the other numbers still come out. */
      await p.keyboard.up('w').catch(() => {});
      return { done: false, s: last, error: describe(e).slice(0, 120) };
    }
    last = s;
    if (onTick) { const stop = onTick(s); if (stop) { await p.keyboard.up('w'); return { done: true, s }; } }
    if (s.d < best - 0.05) { best = s.d; stall = 0; if (tangent) tangent = 0; } else stall++;
    if (tangent && Date.now() > tangentUntil) tangent = 0;
    if (!tangent && stall >= 8) { tangent = sign; tangentUntil = Date.now() + 1500; stall = 0; if (best === s.d) sign = -sign; }
    await sleep(250);
  }
  await p.keyboard.up('w');
  return { done: false, s: last };
}

const t0 = Date.now();
const start = await snap();
out.start = start;

/* the stamp first, the way a first session is told to: the landmark is the nav selection after a load */
/* THE LANDMARK. navSelection was null on a fresh load, so the rig walks to the spire the city is built around: (0, -26) is the
   centre every landmark placement in this world is measured from (the full-loop rig reads the traveler's distance from it too).
   If the world ever exposes the landmark itself, that is the better source; this is the one that exists today. */
const lm = await p.evaluate(() => {
  const n = window.__lk.navSelection; if (n && typeof n.x === 'number') return { x: n.x, z: n.z, name: n.name, from: 'navSelection' };
  const wd = window.__lk.worldData || {};
  if (wd.landmark && typeof wd.landmark.x === 'number') return { x: wd.landmark.x, z: wd.landmark.z, name: wd.landmark.name || null, from: 'worldData' };
  return { x: 0, z: -26, name: 'spire centre', from: 'constant' };
});
out.landmark = lm;
{
  const r = await walkTo(lm.x, lm.z, 70000, (s) => s.stamped);
  out.stampWalk = { done: r.done, s: r.s, secs: +((Date.now() - t0) / 1000).toFixed(1) };
}
out.afterStamp = await snap();
/* read the steady state, not the instant: the pill repaints on a 700 ms tick, so a read taken the moment the walk ends measures
   the frame before the repaint and reports a lag that is the rig's, not the game's */
await sleep(1200);
out.pillAfterStamp = await pillText();

/* THE RETURN-LINE WINDOW. After the stamp the daily line can hand its label to the "X was here" sentence and keep it for up to ten
   seconds of waiting plus its twelve, and before the fix the count slot beside it was blank for that whole stretch - the one part
   of a first session with no instruction on screen. Sample the line across that window and record how long it is blank. */
/* Ownership comes from the page's own flag, not from a sentence: a copy change ("was here" -> "visited") would make a string
   filter match nothing, and a judge that stops measuring without failing is worse than no judge. `state._remember` is the object
   the return line is drawn from. */
const lineSample = () => p.evaluate(() => {
  const dl = document.getElementById('daily-line');
  const label = (document.getElementById('daily-label') || {}).textContent || '';
  const count = (document.getElementById('daily-count') || {}).textContent || '';
  /* OWNERSHIP IS `shownAt`, NOT `_remember`. `_remember` is set the moment the first stamp lands and stays set while the line
     WAITS for the slot - so filtering on it counted the collect line as the return line for the whole window and measured the wrong
     surface. `shownAt` is stamped by the branch that actually draws the line, and only then. */
  let step = null;
  try { step = window.__lk && window.__lk.missionStep ? window.__lk.missionStep() : null; } catch (e) { step = null; }
  const rem = window.__lk && window.__lk.state && window.__lk.state._remember;
  const remember = !!(rem && rem.shownAt);
  return { hidden: dl ? !!dl.hidden : null, remember, step, label: label.trim().slice(0, 60), count: count.trim().slice(0, 30) };
});
const window0 = Date.now();
const samples = [];
let last = window0;
while (Date.now() - window0 < 22000) {
  const s1 = await lineSample();
  const now = Date.now();
  /* the gap is measured, not assumed: the real period is the evaluate round-trip plus the sleep, so `index * 500 ms` runs short on
     a slow page and biases every duration toward PASS */
  samples.push({ t: +((now - window0) / 1000).toFixed(1), dtMs: now - last, ...s1 });
  last = now;
  await sleep(500);
}
const returnLine = samples.filter(x => x.remember);
let run = 0, worst = 0, worstMs = 0;
for (const x of returnLine) {
  if (!x.count) { run++; worstMs += x.dtMs || 0; if (run > worst) { worst = run; worstMs = x.dtMs || 0; } else if (run > 1) worstMs += 0; }
  else run = 0;
}
/* the longest stretch with no text in the count slot, in measured milliseconds */
let blankMs = 0, acc = 0;
for (const x of returnLine) { if (!x.count) { acc += x.dtMs || 0; if (acc > blankMs) blankMs = acc; } else acc = 0; }
out.returnLineWindow = {
  samples: samples.length, returnLineSamples: returnLine.length,
  firstAt: returnLine.length ? returnLine[0].t : null, lastAt: returnLine.length ? returnLine[returnLine.length - 1].t : null,
  blankSamples: returnLine.filter(x => !x.count).length,
  longestBlankSecs: +(blankMs / 1000).toFixed(1),
  /* the same numbers restricted to the samples where the queue was on collect, which is the only step the count slot is filled on */
  collectSamples: returnLine.filter(x => x.step === 'collect').length,
  collectBlankSamples: returnLine.filter(x => x.step === 'collect' && !x.count).length,
  /* a non-collect sample ENDS a blank run rather than being skipped: skipping it would join two collect stretches across a traveler
     interval and over-count a blank that never happened continuously */
  collectLongestBlankSecs: (() => {
    let worst = 0, acc = 0;
    for (const x of returnLine) {
      if (x.step !== 'collect') { acc = 0; continue; }
      if (!x.count) { acc += x.dtMs || 0; if (acc > worst) worst = acc; } else acc = 0;
    }
    return +(worst / 1000).toFixed(1);
  })(),
  /* which steps the excluded samples were on, so "and on what step" has an answer rather than only "how many" */
  byStep: returnLine.reduce((a, x) => { const k = x.step || 'none'; a[k] = (a[k] || 0) + 1; return a; }, {}),
  medianPeriodMs: samples.length ? samples.map(x => x.dtMs).sort((a, b) => a - b)[Math.floor(samples.length / 2)] : null,
  sample: returnLine.slice(0, 3),
};

/* now the five items, nearest first, re-read after each pickup */
const marks = [];
for (let i = 0; i < 8; i++) {
  const s = await snap();
  if (s.goalCollect >= 5) break;
  if (!s.nearest) { marks.push({ noPickup: true, at: s }); break; }
  const before = s.goalCollect;
  const r = await walkTo(s.nearest.x, s.nearest.z, 45000, (t) => t.goalCollect > before);
  marks.push({ target: s.nearest, got: r.done, s: r.s, secs: +((Date.now() - t0) / 1000).toFixed(1) });
}
out.collect = marks;
out.fifthAtSecs = marks.find(m => m.s && m.s.goalCollect >= 5) ? +((Date.now() - t0) / 1000).toFixed(1) : null;
out.afterCollect = await snap();
await sleep(1200);
out.pillAfterCollect = await pillText();
/* THE MISSION QUEUE, read as the conditions missionStep() tests rather than by calling it: stamped, trail consumed, collect at the
   goal, a traveler in this city, and whether the traveler has been found. If all of them hold and the pill is hidden, the traveler
   step is available and nothing is pointing at it. */
out.queue = await p.evaluate(() => {
  const st = window.__lk.state;
  const g = (() => { try { return JSON.parse(localStorage.getItem('vagro.goals') || '{}'); } catch (e) { return {}; } })();
  const collect = (g.n && g.n.collect) || 0;
  return {
    stamped: !!(st._passport && st._passport[st.city]),
    trailPending: !!(st._trailLine && st._trailCity === st.city),
    collect, goal: 5,
    collectDone: collect >= 5,
    travPresent: !!st._trav,
    travFound: !!(st._travFound && st._travFound[st.city]),
    travGivenUp: !!(st._travGivenUp && st._travGivenUp === st.city),
    dToTrav: st._trav ? +Math.hypot(st._trav.x - window.__lk.player.x, st._trav.z - window.__lk.player.z).toFixed(1) : null,
  };
});
out.travelerStepNext = !!(out.queue && out.queue.stamped && !out.queue.trailPending && out.queue.collectDone && out.queue.travPresent && !out.queue.travFound && !out.queue.travGivenUp);
out.totalSecs = +((Date.now() - t0) / 1000).toFixed(1);

/* THE JUDGE. Until now this rig printed numbers and nothing said whether a run was good: a run that never stamped, never
   collected, or lost the page mid-walk produced a JSON object that read as a finished measurement. The question that matters is
   not "did it pass" but "what would this run have to see in order to fail", so every verdict below names its expectation, and a
   measurement that did not happen is UNKNOWN, which is a failure of the run rather than a clean result.

   The expectations come from missionStep() in public/app.js: after a stamp the queue is trail (if a trail line is pending in this
   city), then collect until five, then the traveler. The pill must be showing that step. A hidden pill after a stamp, with the
   label still reading "Stamp the landmark", is the defect this rig exists to measure. */
const verdicts = judge(out);
const failed = verdicts.filter(v => v.verdict !== 'PASS').map(v => v.name);
out.verdicts = verdicts;
out.failed = failed;
console.log(JSON.stringify(out, null, 1));
console.log('VERDICTS ' + verdicts.map(v => v.verdict + ' ' + v.name).join(' | '));
await b.close();
/* a run that measured nothing exits non-zero: silence must not read as clean */
process.exit(failed.length ? 1 : 0);
