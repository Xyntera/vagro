/* WHAT DOES A PLAYER SEE WHEN THE STAMP ITSELF FAILS?

   The collect path has a failure branch (#1382/#1391): the item goes back, the pause holds, and the player is told "Not saved".
   The stamp path does not. `claimStamp` ends in `catch { /* offline: the stamp still counts in the passport *\/ }` - a comment,
   not a behaviour - and the passport it names is session-only (`state._passport[city]`, set by showArrival, never persisted),
   while the thing that persists the stamp is the POST this catch swallows.

   WHAT THIS MEASURES, on a marked rig account against production:
     - the stamp POST is failed at the transport (Fetch.failRequest), and the fail is recorded, not assumed
     - whether anything on screen tells the player the stamp did not save
     - what the card claims about the passport while the server has no row
     - whether the client retries the stamp on its own
     - what the server itself says afterwards (GET /players/:id -> player.stamped), which is the authority

   IT ASSERTS, AND IT CAN FAIL. Three rig-integrity checks (the interception caught the stamp, the failRequest actually failed,
   the arrival happened) exit non-zero when they break; RIG_STAMP_PATTERN set to a pattern that matches nothing is the red path.
   The defect checks are the measurement: before a fix they print DEFECT CONFIRMED, after it NO DEFECT. Same judge both ways.

   Runs on a marked rig account and changes nothing a player sees. */

import { spawn } from 'node:child_process';
import { markHeaders } from './lib/mark.mjs';
import { str } from '../../safe-read.js'; /* the guarded error reader the whole tree uses */

const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const CITY = process.env.RIG_CITY || 'mumbai';
const TAG = 'stamp' + Date.now().toString(36).slice(-5);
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
const stampRequests = [];
const exceptions = [];
ws.onmessage = (m) => {
  let msg; try { msg = JSON.parse(m.data); } catch { return; }
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === 'Network.requestWillBeSent' && /\/api\//.test(msg.params.request.url)) {
    const u = msg.params.request.url.replace(BASE, '');
    netLog.push('-> ' + msg.params.request.method + ' ' + u);
    if (/\/stamp$/.test(u)) stampRequests.push(msg.params.request.method + ' ' + u + ' ' + String(msg.params.request.postData || '').slice(0, 120));
  }
  if (msg.method === 'Network.responseReceived' && /\/api\//.test(msg.params.response.url)) {
    netLog.push(msg.params.response.status + ' ' + msg.params.response.url.replace(BASE, ''));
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

const headers = markHeaders(TAG); /* throws rather than joining unmarked */
await S('Network.enable');
await S('Network.setExtraHTTPHeaders', { headers });
await S('Page.enable');
await S('Runtime.enable');
await S('Log.enable');

const evaluate = async (expression) => {
  const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return 'THREW ' + String(r.exceptionDetails.text || '').slice(0, 120);
  return r.result && r.result.value;
};

/* the fail hook, installed on the same socket: every paused stamp request is failed, and the OUTCOME of the fail is recorded.
   A failRequest that silently did nothing leaves the fetch pending and the probe measures its own hang - the mistake that once
   produced a "dead Play button" report.
   RIG_STAMP_FAIL_COUNT=N fails only the first N stamp requests and lets the rest through: that is the recovery run, and it is the
   half that proves a retry lands. Left unset, every attempt fails, which is the loss run. */
const failLimit = Number(process.env.RIG_STAMP_FAIL_COUNT || '') || Infinity;
const recovering = Number.isFinite(failLimit); /* the recovery run: fail the first N, let the rest through */
let failsLeft = failLimit;
let paused = 0, failedOk = 0, continued = 0;
const failErr = [];
const baseHandler = ws.onmessage;
ws.onmessage = (m) => {
  let msg; try { msg = JSON.parse(m.data); } catch { return baseHandler(m); }
  if (msg.method === 'Fetch.requestPaused') {
    paused++;
    if (failsLeft > 0) {
      failsLeft--;
      send('Fetch.failRequest', { requestId: msg.params.requestId, errorReason: 'Failed' }, sessionId)
        .then(() => { failedOk++; }).catch((e) => { failErr.push(str(e, 'message').slice(0, 60)); });
    } else {
      send('Fetch.continueRequest', { requestId: msg.params.requestId }, sessionId)
        .then(() => { continued++; }).catch((e) => { failErr.push('continue ' + str(e, 'message').slice(0, 50)); });
    }
    return;
  }
  baseHandler(m);
};

const pattern = process.env.RIG_STAMP_PATTERN || '*/api/players/*/stamp';
const problems = [];
const check = (ok, msg) => { if (!ok) problems.push(msg); console.log((ok ? 'CHECK ok   ' : 'CHECK FAIL ') + msg); };

await S('Page.navigate', { url: BASE + '/play?capture' });
await sleep(12000);
const pressed = await evaluate(`(() => { const box = document.getElementById('ob-adult'); if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
  const join = document.getElementById('ob-join'); if (!join) return 'no #ob-join'; const r = join.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), disabled: join.disabled }); })()`);
console.log('PRESS ' + pressed);
if (pressed && pressed.startsWith('{')) {
  const b = JSON.parse(pressed);
  for (const type of ['mousePressed', 'mouseReleased']) { await S('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(120); }
}
/* wait for a real joined session: the account must have a player id, or nothing here is being saved at all */
let session = null;
for (let i = 0; i < 45; i++) {
  await sleep(1000);
  const s = await evaluate(`JSON.stringify({ stage: window.__game && window.__game.state ? window.__game.state.stage : null,
    id: window.__game && window.__game.state && window.__game.state.account ? window.__game.state.account.playerId : null,
    lk: !!window.__lk, city: window.__game && window.__game.state ? window.__game.state.city : null })`);
  if (typeof s === 'string' && s.startsWith('{')) { const j = JSON.parse(s); if (j.stage === 'play' && j.id && j.lk) { session = j; break; } }
}
check(!!session, 'a joined session with a player id and the rig surface (__lk) exists: ' + JSON.stringify(session));
if (!session) { console.log('PROBE FAILED: no session to measure'); process.exit(1); }
const playerId = session.id;

/* a city with a landmark: the hub is the spawn, but the stamp card is what is under test */
await evaluate(`window.__lk.loadCity(${JSON.stringify(CITY)})`);
await sleep(10000);

/* intercept BEFORE the arrival, so the stamp this arrival makes is the one that fails */
await S('Fetch.enable', { patterns: [{ urlPattern: pattern, requestStage: 'Request' }] });

const tele = await evaluate(`(() => { const wd = window.__lk.worldData, b = wd && wd.landmarkBase; if (!b) return 'no landmarkBase';
  const st = window.__lk.state; st._lmArrived = false; window.__lk.player.x = b.x; window.__lk.player.z = b.z;
  return JSON.stringify({ base: { x: b.x, z: b.z, r: b.r == null ? null : b.r }, city: st.city,
    passportBefore: !!(st._passport && st._passport[st.city]) }); })()`);
console.log('TELEPORT ' + tele);

/* sample across the card's life (it closes itself at 8 s), so a message that shows late is not missed and one that shows early
   is not mistaken for the steady state */
const snaps = [];
for (let i = 0; i < 14; i++) {
  await sleep(1000);
  const s = await evaluate(`(() => { const st = window.__game.state;
    const card = document.getElementById('landmark-arrival'), aw = document.getElementById('la-award'), pl = document.getElementById('la-passport');
    const nb = document.getElementById('net-banner');
    return JSON.stringify({ t: ${i + 1}, city: st.city, passport: !!(st._passport && st._passport[st.city]),
      card: card ? { hidden: !!card.hidden, text: (card.innerText || '').replace(/\\s+/g, ' ').slice(0, 260) } : null,
      award: aw ? { hidden: !!aw.hidden, text: (aw.textContent || '').trim().slice(0, 80) } : null,
      passportLine: pl ? { hidden: !!pl.hidden, text: (pl.textContent || '').trim().slice(0, 120) } : null,
      toast: (document.querySelector('#toasts') || {}).innerText || '',
      banner: nb ? { hidden: !!nb.hidden, text: (nb.innerText || '').slice(0, 80) } : null,
      apiDown: !!st.apiDown, points: st.points, stampsEver: st._stampsEver }); })()`);
  if (typeof s === 'string' && s.startsWith('{')) snaps.push(JSON.parse(s));
}
const last = snaps[snaps.length - 1] || {};
const cardText = snaps.map((s) => (s.card && !s.card.hidden ? s.card.text : '')).filter(Boolean).join(' | ');
const toastText = snaps.map((s) => s.toast || '').join(' | ');
const bannerText = snaps.map((s) => (s.banner && s.banner.hidden === false ? s.banner.text : '')).filter(Boolean).join(' | ');
const passportClaim = snaps.some((s) => s.passportLine && s.passportLine.hidden === false && /In your passport/i.test(s.passportLine.text));
const told = /not saved|offline|try again|could not|couldn't|failed|no connection|reconnecting/i.test(cardText + ' ' + toastText + ' ' + bannerText);
const awardShown = snaps.some((s) => s.award && s.award.hidden === false && s.award.text);

/* the server's own answer, with the session's own token: the authority on whether the stamp exists */
const server = await evaluate(`(async () => { const acc = window.__game.state.account;
  try { const r = await fetch('/api/players/' + acc.playerId, { headers: { Authorization: 'Bearer ' + acc.token } });
    const j = await r.json(); const p = (j && j.player) || {};
    return JSON.stringify({ status: r.status, stamped: p.stamped || null, stampsEver: p.stampsEver == null ? null : p.stampsEver, points: p.points == null ? null : p.points });
  } catch (e) { return 'THREW ' + String(e && e.message).slice(0, 80); } })()`);
const srv = (() => { try { return JSON.parse(server); } catch { return {}; } })();
const serverHasStamp = !!(srv.stamped && srv.stamped.indexOf(CITY) >= 0);

await S('Fetch.disable');
/* does anything retry it once the network is back? a client that queues the stamp and lands it on reconnect is a recovery;
   one that does not is a stamp the player loses without ever being told. Eight seconds is several ping cycles and one online
   event's worth of room, and the count is read from the network log, not from a flag the page could set without a request. */
const reqsBeforeLift = stampRequests.length;
await sleep(8000);
const afterLift = await evaluate(`JSON.stringify({ passport: !!(window.__game.state._passport && window.__game.state._passport[window.__game.state.city]),
  apiDown: !!window.__game.state.apiDown })`);
const reqsAfterLift = stampRequests.length;

console.log('SNAP-LAST ' + JSON.stringify(last));
console.log('CARD TEXT ' + JSON.stringify(cardText.slice(0, 300)));
console.log('TOASTS ' + JSON.stringify(toastText.slice(0, 200)));
console.log('BANNER ' + JSON.stringify(bannerText.slice(0, 120)));
console.log('STAMP REQUESTS ' + JSON.stringify(stampRequests));
console.log('SERVER ' + server);
console.log('AFTER LIFT ' + afterLift + ' stamp_requests_before=' + reqsBeforeLift + ' after=' + reqsAfterLift);
console.log('EXCEPTIONS ' + JSON.stringify(exceptions.slice(0, 3)));

check(paused >= 1, 'the interception caught the stamp POST (paused ' + paused + ', pattern ' + pattern + ')');
check(failedOk >= 1 && failErr.length === 0, 'the stamp POST was actually failed, not left hanging (failRequest ok=' + failedOk + ' err=' + JSON.stringify(failErr) + ')');
if (recovering) check(continued >= 1, 'the recovery run let a later attempt through (continued ' + continued + ')');
check(!!(last.passport), 'the arrival happened: the session passport carries ' + CITY + ' (passport=' + last.passport + ')');

const defect = [];
if (!told) defect.push('the player was never told the stamp did not save (card/toast/banner said nothing)');
if (passportClaim && !told) defect.push('the card claims "In your passport" while the server has no stamp row and nothing said otherwise');
if (!recovering && reqsAfterLift <= 1) defect.push('no retry: ' + reqsAfterLift + ' stamp request(s) for the whole run (' + reqsBeforeLift + ' before the lift, ' + reqsAfterLift + ' after 8 s of a working network), nothing queued for the reconnect');
/* in the loss run the server having no stamp is the honest end state of a network that never came back - what is judged there is
   that the player was told, that a retry was attempted, and that nothing was paid. The stamp's absence is reported, not scored. */
if (!recovering && serverHasStamp) defect.push('the server holds a stamp the probe never let through (stamped=' + JSON.stringify(srv.stamped) + ')');
if (recovering && !serverHasStamp) defect.push('the recovery did not land: a later attempt was let through and the server still has no stamp for ' + CITY);
if (recovering && !awardShown) defect.push('the retry paid but nothing showed it: no award line and no toast for the points');
if (!recovering && awardShown) defect.push('an award line was shown for a stamp the server never took: ' + JSON.stringify(awardShown));

console.log('RESULT ' + JSON.stringify({ playerId, city: CITY, mode: recovering ? 'recovery(fail ' + failLimit + ')' : 'loss', paused, failedOk, continued, told, passportClaim, stampRequests: stampRequests.length, serverHasStamp, awardShown: awardShown || null, points: last.points }));
if (problems.length) { console.log('PROBE FAILED ' + problems.length + ': ' + problems.join(' | ')); process.exit(1); }
console.log(defect.length ? 'DEFECT CONFIRMED: ' + defect.join(' | ')
  : recovering ? 'NO DEFECT: the player was told, the retry landed, and the server holds the stamp'
  : 'NO DEFECT: the player was told, ' + stampRequests.length + ' attempts were made, nothing was paid, and the server holds no stamp (' + CITY + ') because the probe never let one through');
console.log('DONE tag=' + TAG + ' player=' + playerId);
process.exit(0);
