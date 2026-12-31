/* #1530 THE STUB-RENDER HARNESS: SEE A SURFACE NOBODY CAN REACH WITH A REAL ACCOUNT.

   The visual debt on this repo is self-inflicted in one specific way. A panel that draws the server's answer can only be seen on a
   screen with a player, and a player means a row in the two numbers the owner reads - so the panel that was built to end a
   divergence has been shipped twice without anyone looking at it. The constraint is on HOW, not on whether.

   HOW: the real client, from the real server, on a throwaway dev store, with the reply the client acts on REPLACED by a fixture at
   the network layer (CDP Fetch.fulfillRequest). Nothing is joined on production, no account exists, no bearer is minted, and the
   page is the page players load - same bundle, same CSS, same DOM. What changes is only the answer.

   WHAT IT IS FOR: any surface that renders a reply. A fixture per state, a click, a screenshot. The screenshot is the artifact a
   merge can link, which is what turns "unproven" into "seen".

   Run:  node ops/rig/stub-render.mjs goals starred
         writes /tmp/stub-goals.png and /tmp/stub-starred.png, and prints the paths.
   Exit code is non-zero when a surface it was asked for did not render, so a caller cannot mistake a blank page for a green run. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
/* #1477g A DRIVER THAT JOINS WITHOUT A MARKER IS A FAILURE, NOT A DEFAULT. This one joins a throwaway dev store, so no production
   account exists to mark - but the rule is written for the file, not for today's base URL: the day someone points this at another
   base, the marker has to already be on the wire. It costs one header set and it keeps the check meaningful. */
import { markHeaders } from './lib/mark.mjs';

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const SURFACES = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const SPORT = 9400 + Math.floor(Math.random() * 200);
const DPORT = 9700 + Math.floor(Math.random() * 200);
const DATA = '/tmp/stub-render-' + process.pid + '.json';

/* THE FIXTURES. Each one is the whole reply body for the surface it drives, in the shape the server really sends, so the client
   cannot tell the difference between this and a real answer. A state that cannot be reached on a real account goes here: a solo
   city, a day with two goals done and two open, a friend who is only Requested. */
const PING = {
  exploringTogether: 1,            /* one explorer: the panel must say nobody else is here rather than hide the chat row */
  positionAccepted: true,
  streak: 2, keptDay: null, today: '2026-12-30',
  goals: {
    day: '2026-12-30',
    done: false,
    rows: [
      { key: 'collect', label: 'Collect 5 items', need: 5, n: 3, done: false },
      { key: 'stamp', label: 'Stamp a landmark', need: 1, n: 1, done: true },
      { key: 'chat', label: 'Say hello in chat', need: 1, n: 0, done: false },
      { key: 'route', label: 'Travel 400 m on a vehicle', need: 400, n: 120, done: false },
    ],
  },
};
/* the star's three answers, keyed by the name in the request body: a request sent, a relationship that already exists, and a refusal -
   the third is the one a player sees when something goes wrong, and nobody has ever looked at it */
/* #1533 THE STATES NO ACCOUNT CAN REACH. A day at zero, a day finished, and the moment the day changes under a client that is
   already drawing yesterday - the three the panel is most likely to be wrong about, and the three nobody can produce by playing. */
const PING_EMPTY = Object.assign({}, PING, { goals: { day: '2026-12-30', done: false, rows: [
  { key: 'collect', label: 'Collect 5 items', need: 5, n: 0, done: false },
  { key: 'stamp', label: 'Stamp a landmark', need: 1, n: 0, done: false },
  { key: 'chat', label: 'Say hello in chat', need: 1, n: 0, done: false },
  { key: 'route', label: 'Travel 400 m on a vehicle', need: 400, n: 0, done: false },
] } });
const PING_DONE = Object.assign({}, PING, { goals: { day: '2026-12-30', done: true, rows: [
  { key: 'collect', label: 'Collect 5 items', need: 5, n: 5, done: true },
  { key: 'stamp', label: 'Stamp a landmark', need: 1, n: 1, done: true },
  { key: 'chat', label: 'Say hello in chat', need: 1, n: 1, done: true },
  { key: 'route', label: 'Travel 400 m on a vehicle', need: 400, n: 400, done: true },
] } });
const PING_PART = Object.assign({}, PING, { goals: { day: '2026-12-30', done: false, rows: [
  { key: 'collect', label: 'Collect 5 items', need: 5, n: 2, done: false },
  { key: 'stamp', label: 'Stamp a landmark', need: 1, n: 0, done: false },
  { key: 'chat', label: 'Say hello in chat', need: 1, n: 0, done: false },
  { key: 'route', label: 'Travel 400 m on a vehicle', need: 400, n: 150, done: false },
] } });
/* the rollover: the same client, first answering for the 30th with work done, then for the 31st with a fresh day */
const PING_ROLL_A = PING_DONE;
const PING_ROLL_B = Object.assign({}, PING_EMPTY, { goals: Object.assign({}, PING_EMPTY.goals, { day: '2026-12-31' }), today: '2026-12-31', streak: 3, keptDay: '2026-12-30' });

/* one fixture per run: the surfaces below each want a different reply, and a run boots one page */
let ACTIVE = PING, ROLL_STAGE = null, REFUSE_CHAT = false; /* null = a fixed fixture; 0 = the day before the turn, 1 = the day after */

const FRIEND_ANSWERS = {
  Nadia: { code: 200, body: { ok: true, status: 'requested', name: 'Nadia' } },
  Ravi: { code: 200, body: { ok: true, status: 'friends', name: 'Ravi' } },
  Sam: { code: 500, body: { error: 'the server could not save that' } },
};

/* the device list the Starred panel draws: rows saved on this device, which are not friend requests */
const DEVICE_FRIENDS = { p_local_1: 'Nadia', p_local_2: 'Ravi' };

const cleanup = () => { try { fs.rmSync(DATA, { force: true }); } catch {} };
process.on('exit', cleanup);

/* #1530 THE BUNDLE IS WHAT THE PAGE LOADS, SO A STALE ONE WOULD CAPTURE THE LAST COMMIT RATHER THAN THE WORKING TREE. Checked before
   anything boots: if any source file under public/ is newer than public/dist/app.js, the capture would be of a bundle nobody built,
   and a screenshot of the old code is worse than no screenshot because it looks like evidence. */
{
  const dist = path.join(ROOT, 'public', 'dist', 'app.js');
  const newest = fs.readdirSync(path.join(ROOT, 'public'), { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.js'))
    .map((e) => fs.statSync(path.join(ROOT, 'public', e.name)).mtimeMs)
    .reduce((a, b) => Math.max(a, b), 0);
  if (!fs.existsSync(dist)) { console.error('stub-render: public/dist/app.js is missing - build the bundle first'); process.exit(2); }
  if (newest > fs.statSync(dist).mtimeMs) { console.error('stub-render: the bundle is STALE (a public/*.js is newer than public/dist/app.js) - build it first, or this captures the previous commit'); process.exit(2); }
}

const srv = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  env: Object.assign({}, process.env, { PORT: String(SPORT), DATA_FILE: DATA, PGSSL: 'false' }),
  stdio: 'ignore',
});
process.on('exit', () => { try { srv.kill('SIGKILL'); } catch {} });
const BASE = 'http://127.0.0.1:' + SPORT;
let up = false;
for (let i = 0; i < 200 && !up; i++) { await sleep(100); up = await fetch(BASE + '/api/health').then((r) => r.ok).catch(() => false); }
if (!up) { console.error('stub-render: the local server did not start'); process.exit(2); }

/* #1564 in THIS file the spawn happens before TAG is declared, so the profile name cannot use it - a unique name from the
   pid and the clock does the same job and cannot be read before it exists. */
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', `--user-data-dir=/tmp/rig-chrome-sr-${process.pid}-${Date.now()}`, '--disable-dev-shm-usage', '--mute-audio', '--enable-unsafe-swiftshader',
  '--use-gl=angle', '--use-angle=swiftshader', '--hide-scrollbars', '--remote-debugging-port=' + DPORT, 'about:blank'], { stdio: 'ignore' });
process.on('exit', () => { try { chrome.kill('SIGKILL'); } catch {} });

let WSURL = null;
for (let i = 0; i < 80 && !WSURL; i++) { try { const j = await (await fetch(`http://127.0.0.1:${DPORT}/json/version`)).json(); WSURL = j.webSocketDebuggerUrl; } catch { await sleep(100); } }
if (!WSURL) { console.error('stub-render: chrome did not expose a debugging socket'); process.exit(2); }

const ws = new WebSocket(WSURL);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
ws.onmessage = (m) => { let msg; try { msg = JSON.parse(m.data); } catch { return; }
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  else if (msg.method === 'Fetch.requestPaused') onPaused(msg.params).catch(() => {}); };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; pending.set(id, (msg) => (msg.error ? rej(new Error(method + ': ' + msg.error.message)) : res(msg.result))); ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params })); });

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);

/* THE ONE SEAM: a reply the client acts on is answered here instead of by the server. Everything else goes to the local store. */
let pings = 0;
async function onPaused(p) {
  const url = p.request.url;
  const body = (obj) => ({ requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: Buffer.from(JSON.stringify(obj)).toString('base64') });
  if (/\/api\/players\/[^/]+\/ping/.test(url)) {
    pings++;
    const answer = ROLL_STAGE === 0 ? PING_ROLL_A : (ROLL_STAGE === 1 ? PING_ROLL_B : ACTIVE);
    return S('Fetch.fulfillRequest', body(answer));
  }
  /* #1540 THE ONE REFUSAL NOBODY COULD SEE. The chat send's 4xx branch drew a DECORATIVE toast, and decorative toasts are hidden while
     any panel is open - and chat is only sent from the chat panel. This answers the send with a 429 so the refusal can be looked at,
     which is the only way to tell a rule that holds from a rule that is written down. */
  if (REFUSE_CHAT && /\/chat(\?|$)/.test(url) && p.request.method === 'POST') {
    return S('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 429, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: Buffer.from(JSON.stringify({ error: 'Too fast. Give it a moment.' })).toString('base64') });
  }
  if (/\/friend-request$/.test(url)) {
    let who = '';
    try { who = (JSON.parse(p.request.postData || '{}').name || '').trim(); } catch {}
    const a = FRIEND_ANSWERS[who] || { code: 200, body: { ok: true, status: 'requested' } };
    return S('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: a.code, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: Buffer.from(JSON.stringify(a.body)).toString('base64') });
  }
  return S('Fetch.continueRequest', { requestId: p.requestId });
}

await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
const TAG = 'sr' + Date.now().toString(36).slice(-5);
await S('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) });
await S('Emulation.setDeviceMetricsOverride', { width: 412, height: Number(process.env.RIG_HEIGHT) || 915, deviceScaleFactor: 2, mobile: true }); /* #1546 the panel has to be checked at the shortest height it is used at, not only the tallest */
await S('Page.addScriptToEvaluateOnNewDocument', { source: 'try{localStorage.setItem("lk.friends",' + JSON.stringify(JSON.stringify(DEVICE_FRIENDS)) + ');}catch(e){}' });
await S('Fetch.enable', { patterns: [{ urlPattern: '*/api/players/*' }, { urlPattern: '*/api/near*' }] });

const evaluate = async (expression) => { const r = await S('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); return r && r.result ? r.result.value : undefined; };
const shoot = async (name) => { const { data } = await S('Page.captureScreenshot', { format: 'png' }); const out = '/tmp/stub-' + name + '.png'; fs.writeFileSync(out, Buffer.from(data, 'base64')); return out; };

await S('Page.navigate', { url: BASE + '/play?capture' });
await sleep(6000);   /* the city loads behind the join card */

/* #1530 THE JOIN CARD IS PART OF THE SURFACE. The client only pings once a session has started, so the harness taps Play the way a
   player does - a name, the 18+ box, then the button - rather than reaching into the app. It joins the LOCAL dev store: a throwaway
   file, no account, nothing that touches production. */
const start = async () => {
  await evaluate(`(() => {
    const n = document.getElementById('ob-name'); if (n) { n.value = 'StubRig'; n.dispatchEvent(new Event('input', { bubbles: true })); }
    const a = document.getElementById('ob-adult'); if (a && !a.checked) { a.checked = true; a.dispatchEvent(new Event('change', { bubbles: true })); }
    return true;
  })()`);
  await sleep(400);
  await evaluate('document.getElementById("ob-join")?.click()');
};
await start();
await sleep(7000);   /* the join lands, the session starts, the stubbed ping answers */

const results = [];
/* #1533 the fixture swaps UNDER THE OPEN PANEL rather than behind a reload: a reload lands back on the join card and never pings,
   which photographs the one window where the panel still draws the device's own numbers. Every capture below waits for a real
   ping REPLY first, so what is on screen is the server's answer and not the fallback. */
const waitPing = async (label) => {
  const before = pings;
  for (let i = 0; i < 90 && pings === before; i++) await sleep(400);
  if (pings === before) { console.error('stub-render: no ping answered while waiting for ' + label); process.exit(3); }
  await sleep(1100);
};
const openGoals = async () => {
  /* the button TOGGLES: clicking it while the panel is already open closes it, and every field below still reads the list the
     last render left in the DOM. The capture then shows the game with the panel shut while the report says four rows. Ask first. */
  const open = await evaluate('!document.getElementById("panel-goals")?.hidden');
  if (!open) { await evaluate('document.getElementById("btn-goals")?.click()'); await sleep(1400); }
  const visible = await evaluate('!document.getElementById("panel-goals")?.hidden');
  if (!visible) { console.error('stub-render: the goals panel is not open, so there is nothing to photograph'); process.exit(3); }
  const rows = await evaluate('document.querySelectorAll("#goal-list .gl-item").length');
  const sub = await evaluate('document.getElementById("goals-sub")?.textContent || ""');
  const cells = await evaluate('[...document.querySelectorAll("#goal-list .gl-item b")].map(b => b.textContent).join(" | ")');
  const done = await evaluate('document.querySelectorAll("#goal-list .gl-item.is-done").length');
  const today = await evaluate('document.querySelectorAll("#goal-list .gl-item.is-today").length');
  const badge = await evaluate('(() => { const b = document.querySelector("#goal-list .gl-item.is-today"); if (!b) return ""; const r = b.getBoundingClientRect(); const c = b.querySelector("b")?.getBoundingClientRect(); const t = b.querySelector("span")?.getBoundingClientRect(); return JSON.stringify({ rowH: Math.round(r.height), labelW: Math.round(t?.width||0), countRight: Math.round(r.right - (c?.right||0)), labelLines: t ? Math.round(t.height / 22) : 0 }); })()');
  return { rows, cells, done, today, badge, sub: sub.slice(0, 260) };
};
for (const name of ['goals', 'empty', 'done', 'rollover', 'marked']) {
  if (!SURFACES.includes(name)) continue;
  if (name === 'empty') ACTIVE = PING_EMPTY;
  if (name === 'done') ACTIVE = PING_DONE;
  if (name === 'rollover') ROLL_STAGE = 0;
  if (name !== 'goals') await waitPing(name);
  if (name === 'marked') ACTIVE = PING_EMPTY;
  const st = await openGoals();
  if (!st.rows) { console.error('stub-render: the goals panel drew no rows for ' + name); process.exit(3); }
  results.push(Object.assign({ surface: name, file: await shoot(name) }, st));
  if (name === 'marked') {
    /* the row that says TODAY, in the two states a fixture cannot reach on its own: an empty day and a part-done day */
    await evaluate('window.__captureGoal && window.__captureGoal("collect")');
    await sleep(700);
    results.push(Object.assign({ surface: 'marked-empty', file: await shoot('marked-empty') }, await openGoals()));
    ACTIVE = PING_PART;
    await waitPing('marked-part');
    await evaluate('window.__captureGoal && window.__captureGoal("collect")');
    await sleep(700);
    results.push(Object.assign({ surface: 'marked-part', file: await shoot('marked-part') }, await openGoals()));
    ACTIVE = PING_DONE;
    await waitPing('marked-done');
    await evaluate('window.__captureGoal && window.__captureGoal("collect")');
    await sleep(900);
    results.push(Object.assign({ surface: 'marked-done', file: await shoot('marked-done') }, await openGoals()));
    continue;
  }
  if (name === 'rollover') {
    /* #1534 DRIVEN: the marker against a day that is FINISHED and about to turn over. #1534 was pinned by regexes over app.js,
       which cannot see a marker that is present in the source and never reached. Here the goal is held on an all-done day and the
       row count is read off the rendered list, then the day rolls under the open panel and it is read again. */
    await evaluate('window.__captureGoal && window.__captureGoal("collect")');
    await sleep(700);
    const markedFinished = await evaluate('document.querySelectorAll("#goal-list .gl-item.is-today").length');
    results.push({ surface: 'rollover-held-finished', marked: markedFinished });
    if (markedFinished) { console.error('stub-render: a finished day marks ' + markedFinished + ' row(s) as TODAY - the marker says what the day is about, and nothing is left to do'); process.exit(6); }
    /* the day turns over with the panel open: the ping now answers for the next day, at zero */
    ROLL_STAGE = 1;
    await waitPing('rollover-after');
    const after = await openGoals();
    const markedAfter = await evaluate('document.querySelectorAll("#goal-list .gl-item.is-today").length');
    results.push(Object.assign({ surface: 'rollover-after', file: await shoot('rollover-after'), markedAfter }, after));
    /* the held goal belonged to the day that ended, so the new day must not inherit a marker from it */
    if (markedAfter) { console.error('stub-render: the new day inherited ' + markedAfter + ' TODAY marker(s) from the day that ended'); process.exit(7); }
  }
}
if (false) {
  await evaluate('document.getElementById("btn-goals")?.click()');
  await sleep(1200);
  const rows = await evaluate('document.querySelectorAll("#goal-list .gl-item").length');
  const sub = await evaluate('document.getElementById("goals-sub")?.textContent || ""');
  if (!rows) { console.error('stub-render: the goals panel drew no rows'); process.exit(3); }
  results.push({ surface: 'goals', file: await shoot('goals'), rows, sub: sub.slice(0, 200) });
}
if (!SURFACES.length || SURFACES.includes('starred')) {
  /* #1530 the people sheet: the server's list above, this device's below. It opens from the menu, which is where a player finds it. */
  await evaluate('document.getElementById("btn-goals")?.click()');
  await evaluate('document.getElementById("btn-menu")?.click()');
  await sleep(600);
  await evaluate('document.getElementById("mmenu-friends")?.click()');
  await sleep(1500);
  const sheet = await evaluate('(document.getElementById("friends-sheet")||{}).innerText || ""');
  if (!/Starred/.test(sheet)) { console.error('stub-render: the Starred section did not render in the people sheet: ' + JSON.stringify(sheet)); process.exit(3); }
  results.push({ surface: 'starred', file: await shoot('starred'), text: sheet.slice(0, 400) });
}

/* #1540 THE FRAME THE RULE NEEDED: the chat panel open, a send answered 429, and the refusal read off the rendered page rather than
   off the source. The harness fails if the toast is absent, display:none, or has no height - the three ways it was hidden before. */
if (SURFACES.includes('chatrefuse')) {
  REFUSE_CHAT = true;
  await evaluate('document.getElementById("btn-chat")?.click()');
  await sleep(900);
  const open = await evaluate('!document.getElementById("panel-chat")?.hidden');
  await evaluate('(() => { const i = document.getElementById("chat-input"); i.value = "hello there"; i.dispatchEvent(new Event("input", { bubbles: true })); return i.value; })()');
  await evaluate('document.getElementById("chat-send")?.click()');
  /* wait for the toast to have SETTLED rather than for a stopwatch: it fades in, and reading it mid-fade reports opacity 0, which
     is indistinguishable from the hidden state this surface exists to catch */
  for (let i = 0; i < 30; i++) {
    await sleep(100);
    const ready = await evaluate('(() => { const t = document.querySelector("#toasts .lk-toast[data-key=chat]"); if (!t) return false; const cs = getComputedStyle(t); return cs.display !== "none" && Number(cs.opacity) > 0.9 && t.getBoundingClientRect().height > 4; })()');
    if (ready) break;
  }
  /* ONE READ, ONE MOMENT. The toast removes itself after 3.4s, so a box check taken after that measures the layout it left behind -
     the first version of this compared a stale toast rect against a restored help paragraph and reported no collision for the wrong
     reason. Everything below comes from a single evaluate. */
  const snap = await evaluate('(() => { const T = [...document.querySelectorAll("#toasts .lk-toast")].map(t => { const b = t.getBoundingClientRect(); return { key: t.dataset.key || "", text: (t.textContent || "").slice(0, 80), deco: t.classList.contains("lk-deco"), display: getComputedStyle(t).display, opacity: getComputedStyle(t).opacity, h: Math.round(b.height), w: Math.round(b.width), box: { x: b.x, y: b.y, w: b.width, h: b.height } }; }); const r = (id) => { const e = document.getElementById(id); if (!e) return null; const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden") return null; const b = e.getBoundingClientRect(); return b.width && b.height ? { id, x: b.x, y: b.y, w: b.width, h: b.height } : null; }; return { toasts: T, need: [r("chat-input"), r("chat-quick"), r("chat-send"), r("chat-scope-note")].filter(Boolean), help: r("chat-help") }; })()');
  const toasts = snap.toasts;
  const status = await evaluate('document.getElementById("chat-status")?.textContent || ""');
  results.push({ surface: 'chatrefuse', file: await shoot('chatrefuse'), panelOpen: open, toasts, status: status.slice(0, 120) });
  /* #1559 THE REFUSAL IS THE CHAT REFUSAL, NOT WHATEVER TOAST IS ON SCREEN. This read "any visible toast", so a welcome line, a tip
     or a district line made seen.length non-zero and the surface passed while the chat refusal was hidden - and the collision check
     took the first visible toast, so a collision could be reported against the wrong box. The app already sets data-key="chat" on it
     (refuse(msg,'chat') -> pushToast(...,'chat',...) -> el.dataset.key = 'chat'), so the surface names the thing it is about. */
  const seen = toasts.filter((t) => t.key === 'chat' && t.display !== 'none' && t.h >= 4 && t.opacity !== '0');
  /* #1546 THE ASSERTION IS THE ABSENCE OF A COLLISION, not the presence of a toast. Three of this panel's boxes are things a player
     needs while a refusal is showing - the field with their words in it, the quick-send chips, the emoji row - and the help paragraph
     is the one that yields. So: no intersection with any of them, at whatever height this run was given. */
  const boxes = { toast: (toasts.find((t) => t.key === 'chat' && t.display !== 'none') || {}).box || null, need: snap.need, help: snap.help };
  const hit = (a, b) => !!a && !!b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const collisions = boxes.need.filter((b) => hit(boxes.toast, b)).map((b) => b.id);
  results.push({ surface: 'chatrefuse-boxes', viewport: (await evaluate('innerWidth + "x" + innerHeight')), collisions, helpHidden: !boxes.help, toast: boxes.toast });
  if (collisions.length) { console.error('stub-render: the refusal overlaps ' + collisions.join(', ') + ' at ' + (await evaluate('innerWidth + "x" + innerHeight'))); process.exit(5); }
  if (!open) { console.error('stub-render: the chat panel did not open, so the refusal was never answered from inside it'); process.exit(3); }
  if (!seen.length) { console.error('stub-render: the chat refusal was not visible (any toast on screen is not the refusal) - toasts=' + JSON.stringify(toasts)); process.exit(4); }
}

if (SURFACES.includes('occlusion')) {
  /* #1570 THE TURNED CAMERA SEES DIFFERENT GEOMETRY, so every city is checked on the bearing a card visitor now lands on.

     The rule: the landmark must be in the visible area above the arrival card AND no near-camera geometry may cover more than
     about a fifth of the frame. Before #1054 the camera faced away from the spawn's surroundings; now it faces the landmark, and
     in Tokyo that put a building slab down the right third of the first frame. This pass asks the same question of every city
     rather than of the one somebody happened to look at.

     Measured in the scene, not in the pixels: for each mesh, its world position, distance from the camera, and the fraction of
     the frame its bounding sphere would cover if it is in front of the camera. A sphere is an over-estimate of a flat wall, which
     is the right direction for a screen - it flags candidates for a frame, and the frame decides. */
  const cities = String(process.env.RIG_CITIES || 'mumbai,tokyo,amsterdam,paris,london,cairo,newyork,delhi,lisbon,elysiumhub').split(',').map(s => s.trim()).filter(Boolean);
  await S('Page.navigate', { url: BASE + '/play?capture&card=' + (process.env.RIG_CARD || 'rigcard') });
  await sleep(9000);
  for (const city of cities) {
    const out = await evaluate(`(async () => {
      const L = window.__lk; if (!L || !L.camera) return JSON.stringify({ city: ${JSON.stringify(city)}, error: 'no world' });
      if (L.state) L.state._cardAimed = false;
      try { L.loadCity(${JSON.stringify(city)}); } catch (e) { return JSON.stringify({ city: ${JSON.stringify(city)}, error: 'load ' + e.message }); }
      await new Promise(r => setTimeout(r, 4500));
      if (!L.state || L.state.city !== ${JSON.stringify(city)}) return JSON.stringify({ city: ${JSON.stringify(city)}, error: 'did not load, at ' + (L.state && L.state.city) });
      try { L.showArrival('Landmark'); } catch (e) {}
      await new Promise(r => setTimeout(r, 500));
      const cam = L.camera, W = innerWidth, H = innerHeight, cp = cam.position;
      /* THE EXTENT, NOT THE SPHERE. A ground or road plane has a city-scale bounding sphere and "covers" the whole frame by that
         measure at any distance, which is why this pass reported 73 objects in new york and 1 in tokyo - a number nobody would
         trust twice. So the box is the real one: its eight corners are taken to world space, projected, and the screen rectangle
         they form is the coverage. Anything whose own diagonal is longer than 25 m is ground, water, sky or a skyline slab and is
         the frame rather than an occluder in it. */
      const f = cam.getWorldDirection(new (cp.constructor)());
      const V = new (cp.constructor)(), box = new (cp.constructor)();
      const proj = (x, y, z) => { V.set(x, y, z).project(cam); return [V.x, V.y, V.z]; };
      const hits = [];
      L.scene.traverse(o => {
        if (!o.isMesh || !o.geometry || o.visible === false) return;
        const e = o.matrixWorld.elements; const x = e[12], y = e[13], z = e[14];
        const dx = x - cp.x, dy = y - cp.y, dz = z - cp.z;
        const d = Math.hypot(dx, dy, dz); if (d > 14 || d < 0.05) return;
        if (dx * f.x + dy * f.y + dz * f.z <= 0) return; /* its centre is behind the camera */
        if (!o.geometry.boundingBox) { try { o.geometry.computeBoundingBox(); } catch (err) {} }
        const bb = o.geometry.boundingBox; if (!bb) return;
        const sx = (bb.max.x - bb.min.x), sy = (bb.max.y - bb.min.y), sz = (bb.max.z - bb.min.z);
        if (Math.hypot(sx, sy, sz) > 25) return; /* ground, water, sky, a skyline slab: the frame itself */
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, anyFront = false;
        for (let i = 0; i < 8; i++) {
          box.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(o.matrixWorld);
          const p = proj(box.x, box.y, box.z);
          if (p[2] < 1) anyFront = true; /* clip z in [-1,1]: inside the far plane */
          const px = (p[0] * 0.5 + 0.5) * W, py = (-p[1] * 0.5 + 0.5) * H;
          x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
        }
        if (!anyFront) return;
        const cw = Math.max(0, Math.min(x1, W) - Math.max(x0, 0)), ch = Math.max(0, Math.min(y1, H) - Math.max(y0, 0));
        const area = (cw * ch) / (W * H);
        if (area < 0.2) return;
        hits.push({ d: +d.toFixed(1), area: +area.toFixed(2), y: +y.toFixed(1), at: [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)], kind: (o.geometry.type || '') + (o.name ? ':' + o.name : '') });
      });
      hits.sort((a, b) => b.area - a.area);
      const card = document.getElementById('landmark-arrival');
      const cr = card && !card.hidden ? card.getBoundingClientRect() : null;
      return JSON.stringify({ city: L.state.city, near: hits.length, worst: hits[0] || null, cardTop: cr ? Math.round(cr.top) : null, W, H });
    })()`);
    console.log('OCC ' + out);
  }
}

if (SURFACES.includes('nearby')) {
  /* WHAT IS ACTUALLY CLOSE TO THE CAMERA, listed rather than judged. The occlusion pass cannot decide whether a thing is an
     occluder from geometry alone: a merged BufferGeometry holds a whole city and a bounding sphere over-states a thin sign, so
     the same object reads as 0.42 one way and 0.10 the other. This lists every mesh within RIG_NEAR metres with its box span and
     its projected screen rectangle, so a person can point at the one that is in the frame. */
  const city = process.env.RIG_CITY || 'tokyo';
  const near = Number(process.env.RIG_NEAR || 10);
  await S('Page.navigate', { url: BASE + '/play?capture&card=' + (process.env.RIG_CARD || 'rigcard') });
  await sleep(9000);
  const out = await evaluate(`(async () => {
    const NEAR = 10;
    const L = window.__lk; if (!L || !L.camera) return JSON.stringify({ error: 'no world' });
    if (L.state) L.state._cardAimed = false;
    if (L.state && L.state.city !== ${JSON.stringify(city)}) { try { L.loadCity(${JSON.stringify(city)}); } catch (e) {} await new Promise(r => setTimeout(r, 5000)); }
    try { L.showArrival('Landmark'); } catch (e) {} await new Promise(r => setTimeout(r, 500));
    const cam = L.camera, W = innerWidth, H = innerHeight, cp = cam.position;
    const V = new (cp.constructor)(), box = new (cp.constructor)();
    const rows = [];
    L.scene.traverse(o => {
      if (!o.isMesh || !o.geometry || o.visible === false) return;
      const e = o.matrixWorld.elements, x = e[12], y = e[13], z = e[14];
      const d = Math.hypot(x - cp.x, y - cp.y, z - cp.z);
      if (d > NEAR) return;
      if (!o.geometry.boundingBox) { try { o.geometry.computeBoundingBox(); } catch (err) {} }
      const bb = o.geometry.boundingBox; if (!bb) return;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let i = 0; i < 8; i++) {
        box.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(o.matrixWorld);
        V.set(box.x, box.y, box.z).project(cam);
        const px = (V.x * 0.5 + 0.5) * W, py = (-V.y * 0.5 + 0.5) * H;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      const cw = Math.max(0, Math.min(x1, W) - Math.max(x0, 0)), ch = Math.max(0, Math.min(y1, H) - Math.max(y0, 0));
      rows.push({ d: +d.toFixed(1), area: +((cw * ch) / (W * H)).toFixed(2), rect: [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)], span: [Math.round(bb.max.x - bb.min.x), Math.round(bb.max.y - bb.min.y), Math.round(bb.max.z - bb.min.z)], kind: (o.geometry.type || '') + (o.name ? ':' + o.name : '') });
    });
    rows.sort((a, b) => b.area - a.area);
    return JSON.stringify({ city: L.state.city, count: rows.length, top: rows.slice(0, 6) });
  })()`);
  console.log('NEARBY ' + out);
  await shoot('nearby-' + city);
}

if (SURFACES.includes('nomove')) {
  /* #1578 CAN A PLAYER COLLECT WITHOUT MOVING? The collect gate at app.js:5794 requires _pingAckGen === _cityGen, and the ack only
     lands on a ping the client sends - and the ping is movement-driven, with no timer behind it. So between a city build and the
     first step the gate is closed by design, which is correct for a session that is about to walk and wrong for one that is not.
     This reads the gate's own inputs at spawn, presses one key, and reads them again: the first snapshot says whether the window is
     open, the second says whether a single step closes it, and the nearest-pickup distance says whether a pickup was ever in reach
     without moving. Numbers only; it asserts nothing. */
  await S('Page.navigate', { url: BASE + '/play?capture' });
  await sleep(6000);
  /* A LOGGED-IN SESSION, because the gate this measures only exists for one: a logged-out player gets _cityGen and is never gated.
     The join is the real route; the account is put where the app keeps it and the page reloaded, which is the same state a join
     through the screen leaves behind, without driving the join screen in a surface that is not about the join. */
  const joined = await evaluate(`(async () => {
    const r = await fetch('/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'NoMove' + (Date.now() % 100000), district: 'none', adult: true, look: {}, tz: -new Date().getTimezoneOffset() }) });
    const j = await r.json();
    if (!j || !j.player || !j.token) return JSON.stringify({ error: 'join failed', status: r.status, body: JSON.stringify(j).slice(0, 200) });
    localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: j.player.id, token: j.token, name: j.player.name, district: j.player.district, look: j.player.look }));
    return JSON.stringify({ ok: true, id: j.player.id });
  })()`);
  console.log('NOMOVE join ' + joined);
  await S('Page.navigate', { url: BASE + '/play?capture' });
  await sleep(9000);
  const read = `(() => {
    const L = window.__lk, st = L.state || {};
    const me = L.player || { x: 0, z: 0 };
    let near = null;
    try { for (const p of (L.pickups || [])) { if (p.taken) continue; const d = Math.hypot(p.x - me.x, p.z - me.z); if (near === null || d < near) near = +d.toFixed(1); } } catch (e) {}
    return JSON.stringify({
      loggedIn: !!(st.account && st.account.token), storedAccount: (() => { try { return !!localStorage.getItem('lk.account.v1'); } catch (e) { return 'err'; } })(),
      ackGen: st._pingAckGen, cityGen: st._cityGen,
      ready: !!st._pickupsReady, recovery: !!st._collectRecovery, paused: !!st._collectPaused,
      holdMs: Math.max(0, Math.round((st._collectHoldUntil || 0) - Date.now())),
      gateOpen: st._pingAckGen === st._cityGen && !!st._pickupsReady && !st._collectRecovery && !st._collectPaused,
      nearestPickupM: near, city: st.city
    });
  })()`;
  const atSpawn = await evaluate(read);
  console.log('NOMOVE spawn ' + atSpawn);
  /* one step: the smallest thing a player can do that sends a ping */
  await evaluate(`(() => { const k = window.__lk.keys; try { k['KeyW'] = true; } catch (e) {} return 1; })()`);
  await sleep(700);
  await evaluate(`(() => { const k = window.__lk.keys; try { k['KeyW'] = false; } catch (e) {} return 1; })()`);
  await sleep(1800);
  const afterStep = await evaluate(read);
  console.log('NOMOVE after-one-step ' + afterStep);
}

if (SURFACES.includes('arrival')) {
  /* #1568 IS THE LANDMARK IN VIEW WHEN A PLAYER LANDS, in a city that is not the hub.

     A share card can be stamped anywhere, and the visitor lands in the city it was stamped in. "Land them facing the landmark"
     is only worth a payload field if the landmark is NOT already in view - so this measures rather than assumes. It projects the
     landmark's base through the live camera (plain matrix arithmetic, no THREE global in this page), compares the result with the
     arrival card's top edge, and reports both. IN VIEW means inside the visible area ABOVE the card, not merely inside the
     frustum: at 640 the card covers the lower half of the screen, so a landmark behind it is not in view.

     Not an assertion. It prints numbers and exits 0 - the decision belongs to whoever reads them. */
  const city = process.env.RIG_CITY || 'mumbai';
  await S('Page.navigate', { url: BASE + '/play?capture&card=' + (process.env.RIG_CARD || 'rigcard') });
  await sleep(9000);
  const probe = await evaluate(`(async () => {
    const L = window.__lk; if (!L || !L.worldData || !L.camera) return JSON.stringify({ error: 'no world' });
    const want = ${JSON.stringify(city)};
    if (L.state) L.state._cardAimed = false; /* the landing being measured is a card landing */
    if (L.state && L.state.city !== want) { try { L.loadCity(want); } catch (e) {} await new Promise(r => setTimeout(r, 5000)); }
    /* the card is what covers the lower half of the frame, so it has to be ON SCREEN for the question to mean anything */
    try { L.showArrival('Landmark'); } catch (e) {} await new Promise(r => setTimeout(r, 600));
    const base = L.worldData.landmarkBase || null;
    const cam = L.camera;
    const W = innerWidth, H = innerHeight;
    const card = document.getElementById('landmark-arrival');
    const cr = card && !card.hidden && card.getBoundingClientRect().height > 4 ? card.getBoundingClientRect() : null;
    const cardTop = cr ? Math.round(cr.top) : null;
    if (!base) return JSON.stringify({ city: L.state && L.state.city, error: 'no landmarkBase', cardTop, W, H });
    /* world -> clip: mvp = P * V, then divide by w */
    const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements;
    const mul = (a, b) => { const o = new Array(16).fill(0); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { let v = 0; for (let k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = v; } return o; };
    const M = mul(P, V);
    const x = base.x, y = (base.y != null ? base.y : 1.2) + 1.5, z = base.z;
    const cx = M[0] * x + M[4] * y + M[8] * z + M[12];
    const cy = M[1] * x + M[5] * y + M[9] * z + M[13];
    const cw = M[3] * x + M[7] * y + M[11] * z + M[15];
    const ndcX = cw ? cx / cw : null, ndcY = cw ? cy / cw : null;
    const px = ndcX == null ? null : Math.round((ndcX * 0.5 + 0.5) * W);
    const py = ndcY == null ? null : Math.round((-ndcY * 0.5 + 0.5) * H);
    const me = L.player, dist = me ? +Math.hypot(base.x - me.x, base.z - me.z).toFixed(1) : null;
    return JSON.stringify({ city: L.state && L.state.city, W, H, cardTop, landmarkScreen: { x: px, y: py }, inFrustum: cw > 0 && Math.abs(ndcX) <= 1 && Math.abs(ndcY) <= 1,
      aboveCard: py != null && cardTop != null ? py < cardTop : null, cardShown: !!cr, spawnToLandmarkM: dist, camYaw: +(L.cam && L.cam.yaw || 0).toFixed(2) });
  })()`);
  const shot = await shoot('arrival-' + city + '-' + process.env.RIG_HEIGHT);
  results.push({ surface: 'arrival', city, shot, probe });
  console.log('ARRIVAL ' + probe + ' shot=' + shot);
}

if (SURFACES.includes('cardline')) {
  /* #1566 THE CARD ARRIVAL LINE, photographed rather than described. A visitor who arrives from a share card is told, in the
     game's own mission line, that someone stamped this place and how long ago. The stamp time arrives in the link, so the
     surface sets the same sessionStorage key the client reads and reloads - the line then draws on its own, from the shipped
     code, with no fixture standing in for it. */
  const stamp = Math.floor(Date.now() / 1000) - 3 * 3600;
  await evaluate('sessionStorage.setItem("vagro_cardstamp","' + stamp + '")');
  await S('Page.reload', {});
  await sleep(8000);
  const line = await evaluate(`(() => {
    const el = document.getElementById('daily-line');
    const lab = document.getElementById('daily-label'), cnt = document.getElementById('daily-count');
    const cs = el ? getComputedStyle(el) : null;
    const b = el ? el.getBoundingClientRect() : null;
    return JSON.stringify({ hidden: !!(el && el.hidden), display: cs ? cs.display : null, visibility: cs ? cs.visibility : null,
      label: (lab && lab.textContent || '').trim(), count: (cnt && cnt.textContent || '').trim(),
      box: b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null,
      colour: cs ? cs.color : null, size: cs ? cs.fontSize : null });
  })()`);
  results.push({ surface: 'cardline', file: await shoot('cardline'), line });
  const L = JSON.parse(line);
  if (L.hidden || L.display === 'none' || L.visibility === 'hidden') { console.error('stub-render: the card arrival line is not on screen: ' + line); process.exit(6); }
  if (!/Someone stamped this place/.test(L.label)) { console.error('stub-render: the line does not say why they are there: ' + line); process.exit(6); }
  if (!/3 h ago/.test(L.count)) { console.error('stub-render: the line does not carry the relative time: ' + line); process.exit(6); }
  if (!L.box || L.box.w < 120 || L.box.h < 14) { console.error('stub-render: the line has no usable box: ' + line); process.exit(6); }
}

if (SURFACES.includes('star')) {
  /* #1530 THE STAR'S THREE STATES, through the capture-only roster hook: it sets what the renderer reads and sends nothing. */
  await evaluate('document.querySelector("#friends-sheet .fr-x")?.click()');   /* the sheet above stays on top otherwise */
  await sleep(300);
  const roster = await evaluate('window.__captureRoster && window.__captureRoster([{id:"p_peer_nadia",name:"Nadia"},{id:"p_peer_ravi",name:"Ravi"},{id:"p_peer_sam",name:"Sam"}])');
  if (!roster) {
    const why = await evaluate('typeof window.__captureRoster + " / " + (window.__captureRosterErr || "no error recorded")');
    console.error('stub-render: the capture-only roster hook did not take: ' + why);
    process.exit(3);
  }
  await evaluate('document.getElementById("btn-voice")?.click()');
  await sleep(1200);
  const stars = await evaluate('document.querySelectorAll("#voice-list .lk-mini").length');
  const clicked = await evaluate(`(() => {
    const rows = [...document.querySelectorAll('#voice-list .lk-vm')];
    let n = 0;
    for (const r of rows) { const b = [...r.querySelectorAll('button')].find(x => /Add friend|Friend|Requested/.test(x.textContent)); if (b) { b.click(); n++; } }
    return n;
  })()`);
  /* #1530 THE FRAME HAS TO BE TAKEN BEFORE THE NEXT RENDER. The roster is repainted by the app's own voice state, and a repaint with
     no session clears it - two seconds of waiting was enough to photograph an empty panel. Shoot while the states are on screen. */
  await sleep(500);
  /* the roster can sit below the panel's fold: bring it into view before the frame, or the screenshot is of the panel's top */
  const visible = await evaluate(`(() => { const l = document.getElementById('voice-list'); if (!l) return 'no-list'; l.scrollIntoView({ block: 'center' }); const r = l.getBoundingClientRect(); const cs = getComputedStyle(l); return JSON.stringify({ h: Math.round(r.height), top: Math.round(r.top), display: cs.display, vis: cs.visibility, kids: l.children.length }); })()`);
  await sleep(300);
  const labels = await evaluate('[...document.querySelectorAll("#voice-list .lk-mini")].map(b => b.textContent).join(" | ")');
  const file = await shoot('star');
  if (!clicked) { console.error('stub-render: no star buttons found in the roster (' + stars + ' mini buttons)'); process.exit(3); }
  const toasts = await evaluate(`(() => [...document.querySelectorAll('#toasts .lk-toast')].map(t => { const r = t.getBoundingClientRect(); const cs = getComputedStyle(t); return { text: t.textContent.slice(0,80), top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height), z: cs.zIndex, opacity: cs.opacity }; }))()`);
  results.push({ surface: 'star', file, clicked, labels, roster, visible, toasts });
}

console.log(JSON.stringify(results, null, 1));
console.log('stubbed pings answered: ' + pings);
try { ws.close(); } catch {}
process.exit(0);
