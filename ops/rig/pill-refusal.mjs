/* #1486 WHAT THE PILL READS AFTER A REFUSAL, ON AN ACCOUNT THAT HAS SOMETHING TO LOSE.

   The first two probes could not answer this. A streak-0 account renders the pill hidden, and the repaint only runs `if (sp &&
   !sp.hidden)`, so there was no state to read after a refusal on a new account - a small mercy, but not the case that matters. The
   case that matters is a player who has a streak, whose day is still OPEN, and whose next collect the server refuses: the pill must
   not light for it, and `kept_days` must stay empty.

   HOW THE STATE IS BUILT, and why it is honest:
   - A goal is finished through a route that pays: one chat message the room accepted (chat is a goal of 1). That is a real award,
     so the day is kept and the streak is 1 - no fixture involved in getting there.
   - The OPEN state is then a fixture on a RIG account: its `last_day` is put back to yesterday and its `kept_days` row is deleted, so
     the next ping answers "today is today, the last day that counted was yesterday". That is exactly the state of a returning player
     on a new day, which is the state this receipt is about.
   - Then a collect is refused (409) and the pill is read from the live page: the dot must stay dark and no row may appear.

   Run: node ops/rig/pill-refusal.mjs   (prints PASS/FAIL per assertion, exits non-zero on a FAIL) */
import { spawn, execFileSync } from 'node:child_process';
import { markHeaders } from './lib/mark.mjs';
const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const PORT = 9300 + Math.floor(Math.random() * 400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TAG = 'pr' + Date.now().toString(36).slice(-5);
const CHROME = '/usr/bin/google-chrome';
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--window-size=412,915', `--remote-debugging-port=${PORT}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore'] });
process.on('exit', () => { try { chrome.kill('SIGKILL'); } catch {} });
async function wsUrl() { for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); const j = await r.json(); if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl; } catch {} await sleep(250); } throw new Error('no debug port'); }
const ws = new WebSocket(await wsUrl());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
ws.onmessage = (m) => { let msg; try { msg = JSON.parse(m.data); } catch { return; } if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; pending.set(id, (msg) => (msg.error ? rej(new Error(method + ': ' + msg.error.message)) : res(msg.result))); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);
await S('Network.enable');
await S('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) });
await S('Page.enable'); await S('Runtime.enable');
await S('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
const ev = async (expr) => { const r = await S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r && r.exceptionDetails) return { __err: r.exceptionDetails.text }; return r && r.result ? r.result.value : null; };
const pill = () => ev(`(() => { const p = document.getElementById('streak-pill'); if (!p) return null; const b = getComputedStyle(p, '::before'); return { hidden: p.hidden, open: p.classList.contains('lk-pill-open'), dot: b.backgroundColor, text: p.textContent }; })()`);
const call = (path, body) => ev(`(async () => { const a = window.__lk.state.account; const r = await fetch('/api/players/' + a.playerId + '${path}', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + a.token }, body: JSON.stringify(${JSON.stringify(body || {})}) }); return { status: r.status, body: await r.json().catch(() => null) }; })()`);
const ping = () => call('/ping', { tz: 330, x: 0, z: 0, city: 'kerala' });
/* THE CLIENT'S OWN PING, because the pill is painted by the client's reply handler and not by a fetch the rig makes. A fetch
   returns the same JSON and teaches the page nothing: the pill only repaints when the app itself processes a reply. */
const clientPing = () => ev(`(async () => { try { await window.__lk.ping(); } catch (e) {} return { streak: window.__lk.state._streakN, kept: window.__lk.state._keptDay, today: window.__lk.state._todayDay }; })()`);
const verdicts = [];
const add = (name, ok, detail) => verdicts.push({ name, ok: !!ok, detail });

await S('Page.navigate', { url: BASE + '/play' });
await sleep(9000);
await ev(`(() => { const b = document.getElementById('ob-adult'); if (b) { b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); } const j = document.getElementById('ob-join'); if (j) j.click(); return 'clicked'; })()`);
for (let i = 0; i < 25; i++) { await sleep(1000); const st = await ev(`(window.__game && window.__game.state && window.__game.state.stage) || null`); if (st === 'play') break; }
await sleep(1500);
const who = await ev(`(() => { const a = window.__lk && window.__lk.state && window.__lk.state.account; return a ? { id: a.playerId } : null; })()`);
if (!who) { console.log('FAIL no account: the join did not complete'); process.exit(1); }

/* 1. a goal the server pays for: one accepted stamp. A stamp is also the client's own unlock for the pill - `showVisit` only shows it
   once `firstCollected()` or `_fgStamp` is true - so the rig does what the client's stamp handler does with `bumpGoal('stamp')` after
   the server accepted it. Without that the pill stays hidden and there is no state to read, which is what the first two probes hit. */
/* THE CITY THE PAGE ACTUALLY SPAWNED IN. The stamp route refuses a city the player is not recorded in ("Walk up to the landmark in
   Kerala to stamp it"), and the spawn city is not always kerala - the first version hard-coded kerala and read as a failed award. */
const spawnCity = await ev(`(() => { try { return window.__lk.state.city; } catch (e) { return null; } })()`);
add('the page knows its city', typeof spawnCity === 'string' && spawnCity.length > 0, 'city=' + spawnCity);
const stamp = await call('/stamp', { city: spawnCity });
add('the stamp was accepted', stamp.status === 200, 'status=' + stamp.status + ' body=' + JSON.stringify(stamp.body));
await ev(`(() => { try { window.__lk.bumpGoal('stamp', null, 1, { quiet: true }); return 'bumped'; } catch (e) { return 'err ' + e.message; } })()`);
const p1 = (await ping()).body;
add('the server kept the day the stamp was paid in', p1.keptDay === p1.today, 'keptDay=' + p1.keptDay + ' today=' + p1.today);
add('and the streak moved to one', Number(p1.streak) === 1, 'streak=' + p1.streak);
const cp1 = await clientPing();
await sleep(1200);
const keptPill = await pill();
add('the client itself heard the streak and the day', Number(cp1.streak) === 1 && cp1.kept === cp1.today, JSON.stringify(cp1));
add('the pill is visible once a day is kept', keptPill && keptPill.hidden === false, JSON.stringify(keptPill));
add('and it reads kept: the dot is lit', keptPill && keptPill.open === false && /rgb\(255, 138, 42\)/.test(keptPill.dot), JSON.stringify(keptPill));

/* 2. the OPEN state: a rig account's last day put back to yesterday, its kept row removed - a returning player on a new day */
const day = p1.today;
const yday = new Date(Date.parse(day + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
execFileSync('bash', ['-lc', `psql "$(cat /tmp/.dburl)" -q -c "UPDATE players SET streak=1, last_day='${yday}' WHERE id='${who.id}'; DELETE FROM kept_days WHERE player_id='${who.id}';"`], { encoding: 'utf8' });
/* THE CLIENT'S OWN MEMORY OF THE LAST KEPT DAY, put back to yesterday: a returning player on a new day holds yesterday's date there
   and today's from the server, which is the state in which the pill must read OPEN. The server only sends `keptDay` when the streak
   changes, so a fixture that moves the row alone cannot move the client's copy - and the client's copy is what the pill reads. */
await ev(`(() => { try { window.__lk.state._keptDay = '${yday}'; return 'set'; } catch (e) { return 'err'; } })()`);
const p2 = (await ping()).body;
/* #1489 `keptDay` is always sent now, so "no day kept" is `keptDay !== today` - the row exists for yesterday, which is what a player
   who kept yesterday should see, and null was only ever a stand-in for "no row". */
add('after the fixture the server answers today with yesterday as the last kept day', p2.today === day && p2.keptDay === yday, 'today=' + p2.today + ' keptDay=' + p2.keptDay);
const cp2 = await clientPing();
/* #1487 THE WINDOW HAS TO EXPIRE. The client's own `bumpGoal('stamp')` lit the pill optimistically for twenty seconds, which is the
   behaviour being kept - so the OPEN reading is taken after that window closes, which is also the check that the expiry repaint
   actually runs with no traffic. */
await sleep(21500);
const openPill = await pill();
add('the optimistic window expires on its own and puts the light out', openPill && openPill.open === true, JSON.stringify(openPill));
add('the client itself heard the new day and put the pill out', cp2.today === day && cp2.kept === yday, JSON.stringify(cp2));
add('the pill reads OPEN before the refusal: the dot is dark', openPill && openPill.open === true, JSON.stringify(openPill));

/* 3. a collect the server refuses */
const r409 = await call('/collect', { slot: 999, city: 'mumbai', x: 0, z: 0, nonce: 'nope' });
add('the collect was refused', r409.status === 409, 'status=' + r409.status);
await clientPing();
await sleep(1500);
const afterPill = await pill();
add('THE PILL IS STILL OPEN AFTER THE REFUSAL: a refused collect does not light it', afterPill && afterPill.open === true, JSON.stringify(afterPill));
const p3 = (await ping()).body;
add('and the server still holds no kept day', p3.keptDay !== p3.today, 'keptDay=' + p3.keptDay + ' today=' + p3.today);
let rows = '';
try { rows = execFileSync('bash', ['-lc', `psql "$(cat /tmp/.dburl)" -t -A -c "SELECT count(*) FROM kept_days WHERE player_id='${who.id}'"`], { encoding: 'utf8' }).trim(); } catch { rows = 'err'; }
add('and kept_days holds no row for the refused day', rows === '0', 'rows=' + rows);

for (const v of verdicts) console.log((v.ok ? 'PASS ' : 'FAIL ') + v.name + '  [' + v.detail + ']');
const failed = verdicts.filter((v) => !v.ok);
console.log('RESULT ' + (failed.length ? 'FAILED (' + failed.length + ')' : 'OK') + ' account=' + who.id + ' tag=' + TAG);
process.exit(failed.length ? 1 : 0);
