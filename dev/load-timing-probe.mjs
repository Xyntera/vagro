/* Where the loading wait goes. NOT a feature: a measurement.
   Run: node dev/load-timing-probe.mjs [--city newyork] [--runs 2] [--throttle 4] [--net slow3g|none]
   Cold navigation to the first frame the player can move, split at real timestamps:
     wire      navigationStart -> the last script's responseEnd   (every byte of code has arrived)
     parse+exec+boot  last script responseEnd -> the first screen is visible. #518: the first screen is the JOIN CARD, and
                      it is drawn by script, so this boundary is where the card's own work shows up
     card+tap  first screen visible -> the tap                     (a scripted tap here, a person reading the card on a phone)
     build     city load start -> playable                         (the game's own city-load clock)
     firstframe playable -> the first frame drawn after it
   Same profile as dev/frame-budget.mjs (CPU throttled, 393x873 at DPR 2.75, software GPU) plus a network throttle, and every
   run starts from a fresh browser profile so the cache is genuinely cold. --runs 1 --warm reuses the profile for a warm-cache
   comparison.

   WHAT THIS IS NOT: software GPU, desktop Chrome, and a scripted tap where a person would be reading the card. The bytes and
   the phase boundaries are real; the human think time is not in here. */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pp;
for (const dir of [process.env.PUPPETEER_DIR, '/tmp/rec', process.cwd()].filter(Boolean)) {
  try { pp = createRequire(dir + '/x.js')('puppeteer-core'); break; } catch (e) {}
}
if (!pp) { console.error('puppeteer-core not found. npm i --no-save puppeteer-core, or set PUPPETEER_DIR.'); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const CITY = arg('--city') || 'newyork';
const RUNS = +(arg('--runs') || 2);
const THROTTLE = +(arg('--throttle') || 4);
const NET = arg('--net') || 'slow3g';
const WARM = process.argv.includes('--warm');
const NETWORKS = { none: null, slow3g: { latency: 150, down: 1.6 * 1024 * 1024 / 8, up: 750 * 1024 / 8 }, fast3g: { latency: 60, down: 4 * 1024 * 1024 / 8, up: 1.5 * 1024 * 1024 / 8 } };
const PORT = 5700 + Math.floor(Math.random() * 200);
const sp = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT), DATA_FILE: '/tmp/load-timing-' + PORT + '.json' }, stdio: 'ignore' });
let b;
const done = code => { try { sp.kill(); } catch {} process.exit(code); };
const profile = '/tmp/loadt-' + Date.now();
const runOnce = async (index) => {
  const browser = await pp.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new',
    userDataDir: WARM ? profile : profile + '-' + index,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
  try {
    const p = await browser.newPage();
    await p.setViewport({ width: 393, height: 873, deviceScaleFactor: 2.75, isMobile: true, hasTouch: true });
    const cdp = await p.createCDPSession();
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
    if (!WARM) await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    const net = NETWORKS[NET];
    if (net) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: net.latency, downloadThroughput: net.down, uploadThroughput: net.up });
    /* in-page marks: when the first screen actually became visible, and when the tap happened. A rig-side poll would add its
       own latency to the phase it is measuring, which is exactly the mistake to avoid here. */
    await p.evaluateOnNewDocument(() => {
      window.__tIntro = null; window.__tTap = null; window.__probeErr = null;
      /* #518 the first screen is the join card: #intro and #intro-skip are gone from the build, so a probe waiting for them
         timed out and then threw on a null click. Second, and this is the bug the 2026-12-13 correction already describes
         and the file still had: at document-start `document.documentElement` does not exist yet, so observing it threw and
         every line after it - the interval included - never ran, which is why the in-page mark has always read null. The
         observer now attaches to `document`, which does exist, and any throw is recorded rather than swallowed. */
      const vis = el => { if (!el || el.hidden) return false; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const look = () => { try { const el = document.getElementById('ob-join'); if (vis(el) && window.__tIntro === null) window.__tIntro = performance.now(); } catch (e) { window.__probeErr = String(e).slice(0, 120); } };
      try { new MutationObserver(look).observe(document, { subtree: true, attributes: true, attributeFilter: ['hidden'] }); } catch (e) { window.__probeErr = 'observer: ' + String(e).slice(0, 100); }
      const iv = setInterval(() => { look(); if (window.__tIntro !== null) clearInterval(iv); }, 20);
    });
    await p.goto('http://localhost:' + PORT + '/play?ref=loadt', { waitUntil: 'domcontentloaded' });
    /* wait for the first screen, then tap through the same path a player takes */
    /* the card is the first screen, so the tap is the join button on it. FAIL LOUDLY: a card that never appears is a broken
       run, not a slow one, and ninety seconds of waiting then a null click is how this probe stayed quietly wrong. */
    let cardUp = false;
    for (let i = 0; i < 150; i++) { await sleep(100); if (await p.evaluate(() => window.__tIntro !== null)) { cardUp = true; break; } }
    if (!cardUp) {
      const why = await p.evaluate(() => ({ err: window.__probeErr, hasLk: !!window.__lk, stage: window.__lk && window.__lk.state && window.__lk.state.stage,
        hasJoin: !!document.getElementById('ob-join'), hidden: (document.getElementById('ob-join') || {}).hidden,
        age: Math.round(performance.now()) }));
      console.error('FAIL the join card never became visible in 15 s: ' + JSON.stringify(why));
      await browser.close(); done(3);
    }
    await p.evaluate(() => { const c = document.getElementById('ob-adult'); if (c) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }
      const n = document.getElementById('ob-name'); if (n) { n.value = 'LoadProbe'; n.dispatchEvent(new Event('input', { bubbles: true })); }
      window.__tTap = performance.now();
      const j = document.getElementById('ob-join'); if (j) j.click(); });
    /* the first frame after the player can move */
    /* "the player can move" is stage play AND no city load in flight: since #362 the build can start behind the card, and a
       stage that flips to play before the city is ready is not a movable frame. */
    for (let i = 0; i < 900; i++) { await sleep(50); if (await p.evaluate(() => !!(window.__lk && window.__lk.state && window.__lk.state.stage === 'play' && !window.__lk.state._cityBusy))) break; }
    /* the callback's own timestamp is the frame's START, which can precede the moment the city became playable, so the first
       frame is timed with performance.now() INSIDE the callback. The old version compared a frame-start timestamp with a
       performance.now() mark and produced a negative gap that was silently clamped to zero. */
    const firstFrame = await p.evaluate(() => new Promise(res => requestAnimationFrame(() => res(performance.now()))));
    const data = await p.evaluate(() => {
      const n = performance.getEntriesByType('navigation')[0] || {};
      const res = performance.getEntriesByType('resource') || [];
      const scripts = res.filter(r => /\.js(\?|$)/.test(r.name));
      const lastScript = scripts.reduce((m, r) => Math.max(m, r.responseEnd || 0), 0);
      const bytes = res.reduce((s, r) => s + (r.encodedBodySize || 0), 0);
      const transferred = res.reduce((s, r) => s + (r.transferSize || 0), 0);
      const top = res.map(r => ({ n: r.name.replace(/^https?:\/\/[^/]+/, ''), kb: +((r.encodedBodySize || 0) / 1024).toFixed(1) })).sort((a, b) => b.kb - a.kb).slice(0, 4);
      const mk = window.__lk.state._cityLoadMark || null;
      return { navStart: 0, htmlEnd: n.responseEnd || 0, lastScript, domInteractive: n.domInteractive || 0, loadEnd: n.loadEventEnd || 0,
        tIntro: window.__tIntro, tTap: window.__tTap,
        cityStart: mk ? mk.t0 : null, playable: mk ? mk.tPlay : null, bytes, transferred, scriptCount: scripts.length, top,
        fps: null };
    });
    /* FAIL LOUDLY. An earlier run of this probe reported the city build as 0 and moved seven seconds into the first-frame
       bucket, because the game's play clock came back as zero on that build. A table built on that would have been plausible
       and wrong, so the run is now rejected instead of printed. */
    const bad = [];
    if (!(data.playable > 0)) bad.push('the game never recorded a play clock (tPlay = ' + data.playable + ')');
    if (!(data.cityStart > 0)) bad.push('the game never recorded a city-load start (t0 = ' + data.cityStart + ')');
    if (data.playable > 0 && data.cityStart > 0 && data.playable < data.cityStart) bad.push('play clock is before the city-load start');
    if (data.playable > 0 && firstFrame < data.playable) bad.push('the first frame is timestamped before the city was playable');
    if (data.lastScript <= 0) bad.push('no script responseEnd was recorded');
    if (bad.length) throw new Error('INVALID RUN - ' + bad.join('; ') + '. Raw marks: ' + JSON.stringify({ lastScript: data.lastScript, cityStart: data.cityStart, playable: data.playable, firstFrame }));
    return { ...data, firstFrame };
  } finally { await browser.close(); }
};
try {
  await sleep(2500);
  const rows = [];
  for (let i = 0; i < RUNS; i++) { const r = await runOnce(i); rows.push(r); console.error('run ' + (i + 1) + ' ' + JSON.stringify(r).slice(0, 240)); }
  const pct = (part, total) => total > 0 ? Math.round(100 * part / total) : 0;
  const md = ['# Where the loading wait goes - ' + CITY + (WARM ? ' (warm cache)' : ' (cold cache)'), '',
    'Headless Chrome, CPU ' + THROTTLE + 'x, network ' + NET + ', 393x873 at DPR 2.75, software GPU, fresh browser profile per run.', '',
    'Boundaries are real timestamps, all taken in the page: last script responseEnd (every byte of code has arrived), the join card becoming visible (MutationObserver on `document`, not on documentElement), the tap, the city-load start and playable (the game\'s own clock), and the first frame after playable.', '',
    'The join card is drawn by script, so it cannot be visible before the last script arrives: the parse+exec column now carries the card\'s own work rather than reading 0.', '',
    '| run | total ms | wire | parse+exec+boot | card+tap | tap->build | city build | first frame |', '| --- | --- | --- | --- | --- | --- | --- | --- |'];
  for (const [i, r] of rows.entries()) {
    const wire = r.lastScript, parse = Math.max(0, (r.tIntro || r.domInteractive) - r.lastScript),
      card = Math.max(0, (r.tTap || 0) - (r.tIntro || r.domInteractive)),
      tapToBuild = Math.max(0, (r.cityStart || 0) - (r.tTap || 0)),
      build = Math.max(0, (r.playable || 0) - (r.cityStart || 0)), frame = Math.max(0, r.firstFrame - (r.playable || 0));
    const tot = wire + parse + card + tapToBuild + build + frame;
    md.push(`| ${i + 1} | ${Math.round(tot)} | ${Math.round(wire)} (${pct(wire, tot)}%) | ${Math.round(parse)} (${pct(parse, tot)}%) | ${Math.round(card)} (${pct(card, tot)}%) | ${Math.round(tapToBuild)} | ${Math.round(build)} (${pct(build, tot)}%) | ${Math.round(frame)} (${pct(frame, tot)}%) |`);
  }
  md.push('', 'Bytes of code and assets: ' + rows.map(r => (r.bytes / 1024).toFixed(0) + ' KB (' + r.scriptCount + ' scripts)').join(', ') + '.',
    'Largest resources: ' + (rows[0] ? rows[0].top.map(t => t.n + ' ' + t.kb + ' KB').join(', ') : '') + '.');
  console.log(md.join('\n'));
  done(0);
} catch (e) { console.error('FAIL ' + (e && e.stack || e)); done(1); }
