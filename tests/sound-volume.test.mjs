/* #198 volume: the preference, the gain it maps to, and the wiring that makes one setting reach every world sound.
   These read the real files, so a later edit that drops the output gain or forgets the reset key fails here. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { volGain, volLabel, VOL_STEPS, VOL_DEFAULT, VOL_LABELS } from '../public/sound-volume.js';
import { PREF_NAMES, RESET_KEYS, PREF_PREFIX } from '../public/reset-prefs.js';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* the default is Full, so nobody's game gets quieter because a setting appeared */
assert.equal(VOL_DEFAULT, '1');
assert.equal(volGain(VOL_DEFAULT), 1);
assert.equal(volLabel(VOL_DEFAULT), 'Full');

/* three steps, quiet to full, every one of them a usable level */
assert.deepEqual(VOL_STEPS, ['0.3', '0.6', '1']);
for (const s of VOL_STEPS) {
  const g = volGain(s);
  assert.ok(g > 0 && g <= 1, `${s} maps to a level inside (0, 1]`);
  assert.equal(volLabel(s), VOL_LABELS[s]);
}

/* a broken or missing preference is Full, never silence, and nothing can ask for more than full */
assert.equal(volGain(undefined), 1);
assert.equal(volGain(null), 1);
assert.equal(volGain(''), 1);
assert.equal(volGain('loud'), 1);
assert.equal(volGain('4'), 1);
assert.equal(volGain('-2'), 0);
assert.equal(volGain(0.6), 0.6);

/* Reset local settings must clear it: a settings row the Reset button leaves behind is a lie */
assert.ok(PREF_NAMES.includes('vol'), 'vol is a reset key');
assert.ok(RESET_KEYS.includes(PREF_PREFIX + 'vol'));

/* the row draws exactly the three steps, in order */
const buttons = [...html.matchAll(/data-vol="([^"]+)"/g)].map(m => m[1]);
assert.deepEqual(buttons, VOL_STEPS);

/* the wiring: the bus feeds an output gain, and only that gain touches the real destination.
   If the override ran first, out.connect would feed the bus and the setting would do nothing. */
const iOut = app.indexOf('bus.connect(out); out.connect(AC.destination)');
const iOverride = app.indexOf("Object.defineProperty(AC, 'destination', { value: bus");
assert.ok(iOut > -1, 'the output gain is wired');
assert.ok(iOverride > iOut, 'the output gain connects to the real destination before the bus override');
assert.ok(app.includes('AC._out = out'), 'the output gain is reachable for later changes');
assert.ok(app.includes('out.gain.value = volGain(prefGet(\'vol\', VOL_DEFAULT))'), 'the stored level is applied when the context is built');
assert.ok(app.includes('function applyVol()'), 'a level change can be applied to a live context');
assert.ok(/\[data-vol\]'\)\.forEach\(b => b\.onclick = \(\) => \{ prefSet\('vol'/.test(app), 'the row saves the choice');
assert.ok(/\[data-vol\]'\)\.forEach\(b => \{ const on = b\.dataset\.vol === v/.test(app), 'the row shows the saved choice');
console.log('sound volume: ok');
