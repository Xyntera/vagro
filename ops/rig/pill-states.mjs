/* #1477b THE TWO STATES OF THE STREAK PILL, CAPTURED AT PHONE SIZE.

   The pill cannot say "a day counts when you finish a goal in it" without being a nag, so it says it with its own shape: filled while
   today is kept, hollow while it is still open. That is a visual decision, and a visual decision is reviewed as pixels rather than as a
   description - the same rule the goal pill was held to.

   The CSS below is injected because the rule is not deployed when this runs; everything else is the real page, the real element, the
   real type and the real header at 412x915. Two frames: the kept state and the open one, cropped to the pill and to the header, plus
   the header alone at full width so the pill can be seen next to the points pill it sits beside.

   Run: node ops/rig/pill-states.mjs   (writes /tmp/pill-*.png) */
import { spawn } from 'node:child_process';
/* #1477g THE MARK, because this rig joined production unmarked and put eight accounts into the real population. lib/mark.mjs says
   it in its own header: a CDP driver is a rig, and a page driven over the protocol sends no headers unless it is told to. This one
   navigated and joined with none, so its rows carried no `test_marker` and the returning-watch counted them as players. */
import { markHeaders } from './lib/mark.mjs';
const BASE = process.env.RIG_BASE || 'https://www.vagro.xyz';
const PORT = 9300 + Math.floor(Math.random() * 400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = '/usr/bin/google-chrome';
const args = ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--window-size=412,915', `--remote-debugging-port=${PORT}`, 'about:blank'];
const chrome = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'ignore'] });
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
const TAG = 'ps' + Date.now().toString(36).slice(-5);
await S('Network.enable');
await S('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) });
await S('Page.enable'); await S('Runtime.enable');
await S('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
await S('Page.navigate', { url: BASE + '/play?capture' });
await sleep(12000);
const evaluate = async (expression) => { const r = await S('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); return r && r.result ? r.result.value : null; };
const joined = await evaluate(`(() => { const box = document.getElementById('ob-adult'); if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
  const join = document.getElementById('ob-join'); if (!join) return 'no join'; join.click(); return 'clicked'; })()`);
for (let i = 0; i < 30; i++) { await sleep(1000); const st = await evaluate(`(window.__game && window.__game.state && window.__game.state.stage) || null`); if (st === 'play') break; }
await sleep(1500);
/* NOTHING IS INJECTED ANY MORE. The rule is deployed, so this reads and captures the live page: a state that only exists once a
   stylesheet is injected is the defect this rig was written after, and the acceptance is a computed value from the served page. */
const show = await evaluate(`(() => { const p = document.getElementById('streak-pill'); if (!p) return 'no pill';
  p.hidden = false; p.textContent = '3 day streak'; p.classList.remove('lk-pill-open');
  return JSON.stringify(p.getBoundingClientRect()); })()`);
console.log('PILL ' + show);
console.log('KEPT ' + await evaluate(`(() => { const p = document.getElementById('streak-pill'); const cs = getComputedStyle(p); const b = getComputedStyle(p, '::before');
  return JSON.stringify({ bg: cs.backgroundColor, color: cs.color, border: cs.borderTopColor, dot: b.backgroundColor, dotW: b.width, cls: p.className }); })()`));
console.log('SHEET ' + await evaluate(`(() => { const ss = [...document.styleSheets].pop(); try { return JSON.stringify({ n: ss.cssRules.length, last: ss.cssRules[ss.cssRules.length-1] && ss.cssRules[ss.cssRules.length-1].cssText }); } catch (e) { return 'THREW ' + e.message; } })()`));
console.log('BEFORE ' + await evaluate(`(() => { const p = document.getElementById('streak-pill'); const cs = getComputedStyle(p, '::before');
  return JSON.stringify({ content: cs.content, width: cs.width, height: cs.height, bg: cs.backgroundColor, display: cs.display, tag: p.tagName, cls: p.className, parent: p.parentElement && p.parentElement.className }); })()`));
const rect = JSON.parse(show);
const shot = async (name, clip) => { const r = await S('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
  const fs = await import('node:fs'); fs.writeFileSync('/tmp/pill-' + name + '.png', Buffer.from(r.data, 'base64')); console.log('WROTE /tmp/pill-' + name + '.png'); };
const pad = 10;
const pillClip = { x: Math.max(0, rect.x - pad), y: Math.max(0, rect.y - pad), width: rect.width + pad * 2, height: rect.height + pad * 2, scale: 4 };
const headerClip = { x: 0, y: 0, width: 412, height: Math.min(915, rect.y + rect.height + 40), scale: 2 };
await shot('kept-pill', pillClip); await shot('kept-header', headerClip);
await evaluate(`document.getElementById('streak-pill').classList.add('lk-pill-open')`);
await sleep(300);
console.log('OPEN ' + await evaluate(`(() => { const p = document.getElementById('streak-pill'); const cs = getComputedStyle(p); const b = getComputedStyle(p, '::before');
  return JSON.stringify({ bg: cs.backgroundColor, color: cs.color, border: cs.borderTopColor, dot: b.backgroundColor, dotW: b.width, cls: p.className }); })()`));
await shot('open-pill', pillClip); await shot('open-header', headerClip);
console.log('DONE');
process.exit(0);
