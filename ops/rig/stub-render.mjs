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
const FRIEND_REQUEST = { ok: true, status: 'requested', name: 'Nadia', handle: 'nadia' };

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

const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--enable-unsafe-swiftshader',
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
  if (/\/api\/players\/[^/]+\/ping/.test(url)) { pings++; return S('Fetch.fulfillRequest', body(PING)); }
  if (/\/friend-request$/.test(url)) return S('Fetch.fulfillRequest', body(FRIEND_REQUEST));
  return S('Fetch.continueRequest', { requestId: p.requestId });
}

await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
const TAG = 'sr' + Date.now().toString(36).slice(-5);
await S('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) });
await S('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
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
if (!SURFACES.length || SURFACES.includes('goals')) {
  await evaluate('document.getElementById("btn-goals")?.click()');
  await sleep(1200);
  const rows = await evaluate('document.querySelectorAll("#goal-list .gl-item").length');
  const sub = await evaluate('document.getElementById("goals-sub")?.textContent || ""');
  if (!rows) { console.error('stub-render: the goals panel drew no rows'); process.exit(3); }
  results.push({ surface: 'goals', file: await shoot('goals'), rows, sub: sub.slice(0, 200) });
}
if (!SURFACES.length || SURFACES.includes('starred')) {
  await evaluate('document.getElementById("btn-goals")?.click()');
  await evaluate('document.getElementById("btn-voice")?.click()');
  await sleep(2500);
  const box = await evaluate('(document.getElementById("friends-box")||{}).innerText || ""');
  if (!box.trim()) { console.error('stub-render: the Starred panel drew nothing: ' + JSON.stringify(box)); process.exit(3); }
  results.push({ surface: 'starred', file: await shoot('starred'), text: box.slice(0, 300) });
}

console.log(JSON.stringify(results, null, 1));
console.log('stubbed pings answered: ' + pings);
try { ws.close(); } catch {}
process.exit(0);
