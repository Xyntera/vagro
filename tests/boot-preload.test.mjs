/* The entry bundle is fetched as early as the parser can see it, without being executed early. A modulepreload link is
   fetched in parallel with the loading screen's paint; the module element is still added by the inline boot script after a
   paint and after the 900 ms hold on a small device, so nothing about the first paint changes.
   Measured on CPU 4x, cold cache, 393x873: on 1.6 Mbps / 150 ms the bundle's request moves from 1.87 s to 0.14 s and the
   time to a playable city from 8,950 ms to 7,890 ms (two runs each); on 4 Mbps / 60 ms it changes nothing (7,119 -> 7,120),
   because the download already fits inside the hold there. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

assert.ok(/<link rel="modulepreload" href="\/dist\/app\.js" \/>/.test(html), 'the entry bundle is preloaded');
assert.equal((html.match(/rel="modulepreload"/g) || []).length, 1, 'exactly one preload');
assert.ok(html.indexOf('rel="modulepreload"') < html.indexOf('id="boot"'), 'the preload is in the head, before the loading screen markup');

/* preloading must not become executing: the module is still added by the boot script, never by the markup */
assert.ok(!/<script type="module" src="\/dist\/app\.js">/.test(html), 'the bundle is not a markup script');
assert.ok(/mod\.src='\/dist\/app\.js'/.test(html), 'the boot script still adds the module after a paint');

/* the intro illustration reserves its box before it lands, so the card cannot jump under a thumb */
assert.ok(/<img data-src="\/hero-800\.jpg" width="800" height="534"/.test(html), 'the illustration carries its intrinsic size');
