/* #337 the arrival line and the traveler toast said the same sentence, stacked, for 3.4 s: measured in the live frame from
   Delhi, "Dinkan was here 27 min ago" in the slot with "Last arrival: Dinkan · here 27 min ago · +20 points" under it. One of
   them has to say it, and the line is the one that lasts. The toast keeps its job only where the line cannot show - the goal
   pill owns the screen there. This test fails on the shipped build: the toast fires unconditionally. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the slot is asked first, by measuring it, before the toast is allowed to speak */
assert.ok(app.includes("try { syncDailyLine(); const dl0 = $('daily-line'); carried = !!(dl0 && dl0.getBoundingClientRect().width > 0 && / was here /.test(dl0.textContent || '')); } catch (e) {}"),
  'the toast asks whether the line actually took the slot, by width and by its words');
assert.ok(app.includes("if (!carried) { if (Number(r.awarded) > 0) pushToast('Last arrival: '"),
  'and only speaks when the line did not');
/* the line itself must still be set before that check, or the check always answers no */
const setIdx = app.indexOf('state._lastArrival = { name: r.name');
const checkIdx = app.indexOf('let carried = false;');
assert.ok(setIdx > 0 && checkIdx > setIdx, 'the arrival is stored before the slot is asked to carry it');
console.log('arrival said once: ok');
