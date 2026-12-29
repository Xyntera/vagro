/* WHAT DOES THE PLAYER SEE WHEN A COLLECT IS REFUSED AND THE RESYNC THAT FOLLOWS CANNOT RUN?

   Two things are measured together because they are one moment: the collect is refused by the server (a real status, a real
   sentence), and the resync that is supposed to put the counter back on the server's number cannot reach the server either.
   The collect path adds the pickup's points to the score BEFORE the POST (`setPoints(state.points + p.type.points)`), and the
   only thing that takes them back is `await resyncPoints()` in the catch. If that resync fails, the question is what the
   player is looking at: a number the server does not have, or the server's number.

   WHAT IT MEASURES, on a marked rig account against production:
     - the collect is refused with the status this run asks for (409 by default: a real refusal with a real sentence), and the
       fulfil is recorded rather than assumed
     - every resync during the window fails at the transport
     - the score on screen at the end of the window against the server's own number
     - whether anything on screen explains the refusal, and whether the pickup comes back
     - whether anything corrects the score on its own once the network returns

   IT ASSERTS, AND IT CAN FAIL. RIG_COLLECT_PATTERN set to a pattern that matches nothing is the red path: the collect is real,
   it pays, and the same judge must find no defect. RIG_COLLECT_STATUS=429 runs the same judge on the rate-limit refusal.

   Runs on a marked rig account and changes nothing a player sees. */

import { spawn } from 'node:child_process';
import { markHeaders } from './lib/mark.mjs';
import { str } from '../../safe-read.js';

const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const CITY = process.env.RIG_CITY || 'mumbai';
const STATUS = Number(process.env.RIG_COLLECT_STATUS || 409); /* 0 = let everything through: the control run, where the same judge must find no defect */
/* #1470 the resync that follows a refusal is a SEPARATE thing to fail. RIG_RESYNC_FAIL=0 lets it through, which is the run that
   measures the refusal on its own: the score corrects itself and the question left is whether the player was told and whether the
   gem came back. Left at 1, every resync fails, which is the #1393 run this file was built for. */
/* #1474a THE HOLD IS SPELLED OUT HERE ON PURPOSE, AND IT MUST STAY SPELLED OUT. `COLLECT_RESTORE_MS_LABEL` (3000, below) and the
   `2900` tolerance in the gap check are copies of `COLLECT_RESTORE_MS` and of nothing else in public/app.js. They are duplicated
   deliberately and must NEVER be imported from app.js: a check that reads its threshold from the code it is judging measures its own
   arithmetic and cannot go red, which turns a guard into decoration. Changing the hold in app.js means changing both numbers here in
   the same commit. The one direction that fails quietly: raising the hold above 3000 leaves this file's ceiling too high, so the count
   check goes loose instead of red - the gap check still catches a hold that stops holding, but nothing catches a hold that got longer
   than this file believes. If you raise it, raise these.
*/
const RESYNC_FAIL = process.env.RIG_RESYNC_FAIL !== '0';
/* #1473 A COLLECT THAT PAYS AND LOSES ITS ANSWER (#924). The two modes above fail the REQUEST, so the server never writes. This one
   fails the RESPONSE: the request reaches the server, the payout is written, and the reply is dropped on the way back. That is the
   only way to produce the case the client cannot tell apart from being offline - and the case where "Not saved" may be a lie. */
const FAIL_MODE = process.env.RIG_COLLECT_FAIL || 'request'; /* 'request' (a status, request stage) | 'response' (server paid, reply lost) | 'drop' (server never saw it, no status) */
const TAG = 'cf' + Date.now().toString(36).slice(-5);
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
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); const j = await r.json(); if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl; } catch {}
    await sleep(250);
  }
  throw new Error('chrome did not open a debugging port');
}

const ws = new WebSocket(await wsUrl());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0;
const pending = new Map();
const collectRequests = [];
const resyncRequests = [];
const exceptions = [];
ws.onmessage = (m) => {
  let msg; try { msg = JSON.parse(m.data); } catch { return; }
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === 'Network.requestWillBeSent') {
    const u = msg.params.request.url.replace(BASE, '');
    if (/\/collect$/.test(u)) collectRequests.push(msg.params.request.method + ' ' + u);
    if (/\/api\/players\/[^/?]+$/.test(u) && msg.params.request.method === 'GET') resyncRequests.push(msg.params.request.method + ' ' + u);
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

/* the two behaviours, both recorded: a refused collect is answered with the status and the sentence the server would send, and
   every resync is failed at the transport. `refused` and `resyncFailed` are the proof this run did what it claims. */
let paused = 0, refused = 0, resyncFailed = 0, resyncPassed = 0;
/* #1474 WHEN EACH ATTEMPT HAPPENED, because the window's length is a claim like any other. The sampling loop below waits 1000 ms
   per sample AND makes a CDP round trip per sample, so "12 samples" is not 12 s of wall clock - it is 12 s plus twelve round trips.
   The hold arithmetic (COLLECT_RESTORE_MS 3000 over a 12 s window gives 5) was compared against a count taken over a window nobody
   had measured, and read as two attempts getting past the hold. Record the offsets and measure the window instead. */
const attemptTimes = [];
let T0 = 0;
const hookErr = [];
let armed = true;
const baseHandler = ws.onmessage;
ws.onmessage = (m) => {
  let msg; try { msg = JSON.parse(m.data); } catch { return baseHandler(m); }
  if (msg.method === 'Fetch.requestPaused') {
    paused++;
    const url = msg.params.request.url;
    const isCollect = /\/collect$/.test(url);
    if (FAIL_MODE === 'response') {
      /* every pause here is the collect's RESPONSE: the server has already answered, and the reply is what gets dropped */
      if (isCollect) {
        send('Fetch.failRequest', { requestId: msg.params.requestId, errorReason: 'Failed' }, sessionId)
          .then(() => { refused++; attemptTimes.push(Date.now() - T0); }).catch((e) => hookErr.push('fail-response ' + str(e, 'message').slice(0, 40)));
      } else {
        /* #1473a THE RESYNC STILL PASSES IN THIS MODE, SO THE COUNTER HAS TO SEE IT. The request-stage branch below counts a
           player read as resyncPassed; this branch continued every non-collect request without counting it, so a run where the
           resyncs were landing perfectly reported CHECK FAIL "the resync that follows the refusal was let through (0)" - a
           failure of the instrument read as a failure of the product. Same pattern as the branch below, so the two agree. */
        const isPlayerReadR = /\/api\/players\/[^/?]+$/.test(url) && msg.params.request.method === 'GET';
        /* #1475 RIG_RESYNC_FAIL HAS TO REACH THIS BRANCH TOO. The case nobody had measured is a dropped reply followed by a FAILED
           resync - the only case where the client genuinely does not know the outcome - and this branch used to continue every
           non-collect request, so RIG_RESYNC_FAIL=1 was silently ignored in response mode and that case could not be produced. */
        if (isPlayerReadR && RESYNC_FAIL) {
          send('Fetch.failRequest', { requestId: msg.params.requestId, errorReason: 'Failed' }, sessionId)
            .then(() => { resyncFailed++; }).catch((e) => hookErr.push('fail-resync-response ' + str(e, 'message').slice(0, 40)));
        } else {
          send('Fetch.continueRequest', { requestId: msg.params.requestId }, sessionId)
            .then(() => { if (isPlayerReadR) resyncPassed++; }).catch((e) => hookErr.push('continue-response ' + str(e, 'message').slice(0, 40)));
        }
      }
      return;
    }
    /* ONLY the collect and the player read are touched: a pattern wide enough to catch the ping would make the whole session
       offline and the score comparison would be measuring the wrong failure */
    const isPlayerRead = /\/api\/players\/[^/?]+$/.test(url) && msg.params.request.method === 'GET';
    if (!armed || !(isCollect || isPlayerRead)) { send('Fetch.continueRequest', { requestId: msg.params.requestId }, sessionId).catch((e) => hookErr.push('continue ' + str(e, 'message').slice(0, 40))); return; }
    if (isCollect && STATUS === 0) { send('Fetch.continueRequest', { requestId: msg.params.requestId }, sessionId).catch((e) => hookErr.push('continue ' + str(e, 'message').slice(0, 40))); return; }
    if (isCollect && FAIL_MODE === 'drop') {
      /* #1476b THE OTHER HALF OF "COULD NOT CONFIRM": A COLLECT THE SERVER NEVER SAW. In response mode the server answers and the
         reply is lost, so the server PAID and the client cannot tell. This mode fails the request at the transport, so the server
         never paid and the client still has no status - which is the only shape that reaches the "did not go through" sentence with
         a resync that succeeds. Same client branch, opposite truth, and until this existed only the paid side had a frame. */
      send('Fetch.failRequest', { requestId: msg.params.requestId, errorReason: 'Failed' }, sessionId)
        .then(() => { refused++; attemptTimes.push(Date.now() - T0); }).catch((e) => hookErr.push('fail-drop ' + str(e, 'message').slice(0, 40)));
    } else if (isCollect) {
      const body = Buffer.from(JSON.stringify({ error: STATUS === 429 ? 'collecting too fast' : 'someone got there first' })).toString('base64');
      send('Fetch.fulfillRequest', { requestId: msg.params.requestId, responseCode: STATUS, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body }, sessionId)
        .then(() => { refused++; attemptTimes.push(Date.now() - T0); }).catch((e) => hookErr.push('fulfil ' + str(e, 'message').slice(0, 40)));
    } else if (RESYNC_FAIL) {
      send('Fetch.failRequest', { requestId: msg.params.requestId, errorReason: 'Failed' }, sessionId)
        .then(() => { resyncFailed++; }).catch((e) => hookErr.push('fail ' + str(e, 'message').slice(0, 40)));
    } else {
      send('Fetch.continueRequest', { requestId: msg.params.requestId }, sessionId)
        .then(() => { resyncPassed++; }).catch((e) => hookErr.push('continue ' + str(e, 'message').slice(0, 40)));
    }
    return;
  }
  baseHandler(m);
};

const pattern = process.env.RIG_COLLECT_PATTERN || '*/api/players/*';
const problems = [];
const check = (ok, msg) => { if (!ok) problems.push(msg); console.log((ok ? 'CHECK ok   ' : 'CHECK FAIL ') + msg); };

await S('Page.navigate', { url: BASE + '/play?capture' });
await sleep(12000);
const pressed = await evaluate(`(() => { const box = document.getElementById('ob-adult'); if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
  const join = document.getElementById('ob-join'); if (!join) return 'no #ob-join'; const r = join.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }); })()`);
if (pressed && pressed.startsWith('{')) {
  const b = JSON.parse(pressed);
  for (const type of ['mousePressed', 'mouseReleased']) { await S('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(120); }
}
let session = null;
for (let i = 0; i < 45; i++) {
  await sleep(1000);
  const s = await evaluate(`JSON.stringify({ stage: window.__game && window.__game.state ? window.__game.state.stage : null,
    id: window.__game && window.__game.state && window.__game.state.account ? window.__game.state.account.playerId : null, lk: !!window.__lk })`);
  if (typeof s === 'string' && s.startsWith('{')) { const j = JSON.parse(s); if (j.stage === 'play' && j.id && j.lk) { session = j; break; } }
}
check(!!session, 'a joined session with a player id exists: ' + JSON.stringify(session));
if (!session) { console.log('PROBE FAILED: no session'); process.exit(1); }
const playerId = session.id;

await evaluate(`window.__lk.loadCity(${JSON.stringify(CITY)})`);
await sleep(11000);
/* the score the server holds before anything is collected, so the comparison later is against a number, not an assumption */
const before = await evaluate(`(async () => { const acc = window.__game.state.account;
  try { const r = await fetch('/api/players/' + acc.playerId, { headers: { Authorization: 'Bearer ' + acc.token } }); const j = await r.json();
    return JSON.stringify({ status: r.status, points: j && j.player ? j.player.points : null, screen: window.__game.state.points }); } catch (e) { return 'THREW ' + String(e && e.message).slice(0, 60); } })()`);
console.log('BEFORE ' + before);

T0 = Date.now();
await S('Fetch.enable', { patterns: [{ urlPattern: pattern, requestStage: FAIL_MODE === 'response' ? 'Response' : 'Request' }] });

/* stand on a real pickup: the collect fires from the game's own proximity code, not from a call to onCollect */
const tele = await evaluate(`(() => { const me = window.__lk.player, ps = (window.__lk.pickups || []).filter(q => q.alive && q.slot !== null);
  if (!ps.length) return 'no live pickups';
  const near = ps.map(q => ({ q, d: Math.hypot(q.x - me.x, q.z - me.z) })).sort((a, b) => a.d - b.d)[0];
  me.x = near.q.x; me.z = near.q.z;
  return JSON.stringify({ pickup: { x: +near.q.x.toFixed(1), z: +near.q.z.toFixed(1), d: +near.d.toFixed(1), slot: near.q.slot, item: near.q.type && near.q.type.name, points: near.q.type && near.q.type.points }, city: window.__game.state.city }); })()`);
console.log('TELEPORT ' + tele);
const pickupSlot = (() => { try { return JSON.parse(tele).pickup.slot; } catch { return null; } })();

const snaps = [];
for (let i = 0; i < 12; i++) {
  await sleep(1000);
  const s = await evaluate(`(() => { const st = window.__game.state;
    const panel = document.getElementById('collect-recovery');
    return JSON.stringify({ t: ${i + 1}, screen: st.points, apiDown: !!st.apiDown, paused: !!st._collectPaused,
      panel: panel ? { hidden: !!panel.hidden, text: (panel.innerText || '').replace(/\\s+/g, ' ').slice(0, 160) } : null,
      toast: (document.querySelector('#toasts') || {}).innerText || '',
      banner: (() => { const b = document.getElementById('net-banner'); return b && !b.hidden ? (b.innerText || '') : ''; })(),
      back: (window.__lk.pickups || []).filter(q => q.alive && q.slot === ${JSON.stringify(pickupSlot)}).length,
      alive: (window.__lk.pickups || []).filter(q => q.alive).length }); })()`);
  if (typeof s === 'string' && s.startsWith('{')) snaps.push(JSON.parse(s));
}
const last = snaps[snaps.length - 1] || {};
const screenPoints = snaps.map((s) => s.screen);
const toastText = snaps.map((s) => s.toast || '').join(' | ');
const panelText = snaps.map((s) => (s.panel && !s.panel.hidden ? s.panel.text : '')).filter(Boolean).join(' | ');
const bannerText = snaps.map((s) => s.banner || '').filter(Boolean).join(' | ');
const told = /not saved|offline|too fast|try again|could not|couldn't|paused|someone got there first|refused|slow down|didn't save|did not save/i.test(toastText + ' ' + panelText + ' ' + bannerText);
/* #1470 did the gem come back? The server never consumed the slot on a refusal, so the item is still in the world it is serving -
   the only question is whether this client put it back on screen. */
const gemBack = snaps.some((s) => s.back >= 1);

/* #1470c THE SCORE COMPARISON HAS TO BE LIKE WITH LIKE. The server's number was read only after the lift, so a gem that was restored
   and then collected FOR REAL once the interception came down showed up as a server number higher than the screen ever was during the
   window - the probe reporting its own lift as a defect. Read the server at the end of the window as well, before the lift, and judge
   the window against that; the post-lift read keeps its own job, which is whether anything corrects the score on its own. */
const atEndRaw = await evaluate(`(async () => { const acc = window.__game.state.account;
  try { const r = await fetch('/api/players/' + acc.playerId, { headers: { Authorization: 'Bearer ' + acc.token } }); const j = await r.json();
    return JSON.stringify({ status: r.status, serverPoints: j && j.player ? j.player.points : null, screenPoints: window.__game.state.points }); } catch (e) { return 'THREW ' + String(e && e.message).slice(0, 60); } })()`);
console.log('AT WINDOW END ' + atEndRaw);
/* the network comes back: does anything put the score on the server's number without a reload? */
armed = false;
const resyncBefore = resyncRequests.length;
await sleep(10000);
const after = await evaluate(`(async () => { const acc = window.__game.state.account;
  try { const r = await fetch('/api/players/' + acc.playerId, { headers: { Authorization: 'Bearer ' + acc.token } }); const j = await r.json();
    return JSON.stringify({ status: r.status, serverPoints: j && j.player ? j.player.points : null, screenPoints: window.__game.state.points }); } catch (e) { return 'THREW ' + String(e && e.message).slice(0, 60); } })()`);
await S('Fetch.disable');

console.log('SNAP-LAST ' + JSON.stringify(last));
console.log('SCREEN POINTS OVER TIME ' + JSON.stringify(screenPoints));
console.log('TOASTS ' + JSON.stringify(toastText.slice(0, 220)));
console.log('PANEL ' + JSON.stringify(panelText.slice(0, 220)));
console.log('BANNER ' + JSON.stringify(bannerText.slice(0, 160)));
console.log('GEM BACK ' + JSON.stringify({ slot: pickupSlot, back: snaps.map((s) => s.back) }));
console.log('COLLECT REQUESTS ' + JSON.stringify(collectRequests));
{ const COLLECT_RESTORE_MS_LABEL = 3000; /* mirrors COLLECT_RESTORE_MS in public/app.js - the hold this file is measuring */
  const win = Date.now() - T0;
  const gaps = attemptTimes.map((t, i) => i ? t - attemptTimes[i - 1] : t);
  console.log('ATTEMPT TIMES ms=' + JSON.stringify(attemptTimes));
  console.log('ATTEMPT GAPS ms=' + JSON.stringify(gaps));
  console.log('WINDOW MS ' + win + ' (samples 12, so the label \'12 s\' was the sample count, not the clock)');
  const ceil = Math.floor(win / COLLECT_RESTORE_MS_LABEL) + 1;
  console.log('HOLD CEILING ' + ceil + ' = floor(' + win + ' / ' + COLLECT_RESTORE_MS_LABEL + ') + 1'); }
console.log('RESYNCS ' + resyncRequests.length + ' (before lift ' + resyncBefore + ')');
console.log('AFTER LIFT ' + after);
console.log('EXCEPTIONS ' + JSON.stringify(exceptions.slice(0, 3)));

const passthrough = STATUS === 0 && FAIL_MODE !== 'response';
check(paused >= 1, 'the interception caught the collect (paused ' + paused + ', pattern ' + pattern + ')');
check(hookErr.length === 0, 'every interception was answered rather than left hanging (err=' + JSON.stringify(hookErr) + ')');
if (!passthrough) {
  /* #1476b THE LABEL SAYS WHAT HAPPENED, NOT WHAT THE DEFAULT MODE DOES. In 'drop' the collect was failed at the transport and the
     server never saw it; the old line printed "the collect was answered with 409", which is the request-stage sentence and was false
     of the run it was printed on. */
  check(refused >= 1, FAIL_MODE === 'response' ? 'the collect\'s RESPONSE was dropped after the server answered (dropped ' + refused + ')'
    : FAIL_MODE === 'drop' ? 'the collect was failed at the transport, so the server never saw it (dropped ' + refused + ')'
    : 'the collect was answered with ' + STATUS + ' (refused ' + refused + ')');
  /* #1470a THE COUNT THAT MADE THE DELAY NECESSARY, as a check rather than a note: a restored gem the frame loop can collect again
     immediately turns one refused collect into one per frame (45 in 12 s on the build that restored it at once). A fix that puts the
     gem back without a hold goes red here, which is the whole point of measuring the attempts and not only the outcome. */
  /* #1474 THE COUNT IS CHECKED AGAINST A MEASURED WINDOW, AND THE HOLD IS CHECKED AS A MECHANISM. This line said "in the 12 s
     window" because the loop takes 12 samples; the clock says the loop is 22.2 s (each sample sleeps 1000 ms and then makes a CDP
     round trip), so 7 attempts read against a ceiling of 5 computed for 12 s looked like two attempts getting past a 3000 ms hold.
     They were not: the measured gaps are 3076-3463 ms, so nothing got past it, and 7 is inside floor(22199/3000)+1 = 8. The count
     is now judged against the window the run actually had, and the gap check pins the mechanism itself, so a hold that stops
     holding goes red on the next run instead of leaving a count that is merely close to a limit nobody can explain. */
  { const win = T0 ? Date.now() - T0 : 0;
    const gaps = attemptTimes.map((t, i) => i ? t - attemptTimes[i - 1] : t);
    const minGap = gaps.length > 1 ? Math.min.apply(null, gaps.slice(1)) : null;
    check(attemptTimes.length <= Math.floor(win / 3000) + 1, 'attempts per refused collect stayed within what the hold allows: ' + attemptTimes.length + ' in ' + win + ' ms measured (ceiling ' + (Math.floor(win / 3000) + 1) + ' for a 3000 ms hold)');
    if (attemptTimes.length > 1) check(minGap >= 2900, 'no attempt got past the hold: smallest gap ' + minGap + ' ms against a 3000 ms hold');
  }
  if (RESYNC_FAIL) check(resyncFailed >= 1, 'the resync that follows the refusal was failed at the transport (' + resyncFailed + ')');
  else check(resyncPassed >= 1, 'the resync that follows the refusal was let through (' + resyncPassed + ')');
}

const a = (() => { try { return JSON.parse(after); } catch { return {}; } })();
const w = (() => { try { return JSON.parse(atEndRaw); } catch { return {}; } })();
const peak = Math.max(...screenPoints.filter((n) => typeof n === 'number'), 0);
const endScreen = typeof last.screen === 'number' ? last.screen : null;
const serverPoints = a.serverPoints;
const defect = [];
const beforePoints = (() => { try { return JSON.parse(before).points; } catch { return null; } })();
if (passthrough) {
  /* the control: a real collect. The judge must find nothing wrong here, or it is measuring its own instrument. */
  if (!(serverPoints > beforePoints)) defect.push('control run: the collect did not pay (' + beforePoints + ' -> ' + serverPoints + ')');
} else {
  const serverAtWindowEnd = w.serverPoints == null ? null : w.serverPoints;
  /* #1476c THE MODE'S OWN NAME, ASSERTED RATHER THAN DESCRIBED. `drop` is only worth anything because the server never acts, and
     that rests on one character in `requestStage: FAIL_MODE === 'response' ? 'Response' : 'Request'`. If it regressed to 'Response'
     the run would look identical to the client - no status, gem restored, the same sentence - while the server had PAID, and the
     judge would only notice sideways, as a score mismatch with the wrong reason attached. The server total is the proof, so assert
     it: unchanged from BEFORE is the only reading that makes "the server never saw it" true. */
  if (FAIL_MODE === 'drop') {
    const unchanged = serverAtWindowEnd != null && beforePoints != null && serverAtWindowEnd === beforePoints;
    check(unchanged, 'the server never saw the collect: its total is unchanged at ' + beforePoints + ' (window end ' + serverAtWindowEnd + ')');
    if (!unchanged) defect.push('drop mode should fail the request before the server acts, but the server total moved ' + beforePoints + ' -> ' + serverAtWindowEnd + ': the reply was withheld after a payment, not the request stopped');
  }
  if (serverAtWindowEnd != null && endScreen != null && endScreen !== serverAtWindowEnd) defect.push('the score on screen was ' + endScreen + ' while the server held ' + serverAtWindowEnd + ' at the end of the window');
  if (!told) defect.push('nothing on screen explained the refusal (toasts, the recovery panel and the net banner were empty of any sentence about it)');
  if (!RESYNC_FAIL && !gemBack) defect.push('the gem was never put back: the slot is still live on the server and this client removed it from the world for the session (slot ' + pickupSlot + ')');
  if (serverPoints != null && typeof a.screenPoints === 'number' && a.screenPoints !== serverPoints) defect.push('and 10 s after the network came back the screen still read ' + a.screenPoints + ' against the server\'s ' + serverPoints + ' (no correction without a reload)');
}

console.log('RESULT ' + JSON.stringify({ playerId, city: CITY, status: STATUS, resyncFail: RESYNC_FAIL, paused, refused, resyncFailed, resyncPassed, peak, endScreen, serverAtWindowEnd: w.serverPoints == null ? null : w.serverPoints, serverPointsAfterLift: serverPoints, told, gemBack, afterLiftScreen: a.screenPoints }));
if (problems.length) { console.log('PROBE FAILED ' + problems.length + ': ' + problems.join(' | ')); process.exit(1); }
console.log(defect.length ? 'DEFECT CONFIRMED: ' + defect.join(' | ')
  : passthrough ? 'NO DEFECT: control run, a real collect paid and the score is the server\'s'
  : RESYNC_FAIL ? 'NO DEFECT: the player was told, and the score ended on the server\'s number'
  : 'NO DEFECT: the player was told and the gem came back');
console.log('DONE tag=' + TAG + ' player=' + playerId);
process.exit(0);
