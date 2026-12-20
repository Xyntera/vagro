/* #557 the passport used to tell players their stamps reset on refresh. They do not: the stamp is stored per player on the
   server, the returning page sends its stored token, and /api/players/<id> answers with the stamped list (measured 4:47pm,
   stamped:["paris"] with the token and no browser). This pins the copy to what happens, so the false sentence cannot come back. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const both = app + html;

test('the passport never claims a stamp is lost on refresh or close', () => {
  assert.ok(!/(stamps?|landmark stamps?)[^.]{0,80}reset when you refresh/i.test(both), 'a reset-on-refresh claim about stamps is back in the copy');
  assert.ok(!/stamps? (are|is) (only|just) (kept )?for (this|the) session/i.test(both), 'the copy calls stamps session-only');
});

/* #1403 the property is not the old wording, it is that the line names a route a name-only explorer can actually take: the
   join card takes a name and an email is optional, so "the email you used here" pointed at nothing for most first-timers. */
test('the panel says what moves the explorer itself, not only the stamp', () => {
  assert.match(app, /Add your email in the menu to get the explorer itself back on another phone\./, 'the wallet does not bring the explorer back; the email does, and the line has to say where to add it');
  assert.ok(!/the same email you used here/.test(app + html), 'the passport is back to telling a name-only explorer about an email they never gave');
});

test('the panel says travelers reset, because they are the one thing that does', () => {
  assert.match(app, /Travelers met reset when you refresh\./, 'the traveler count is not left looking persistent');
});

test('the passport says what is true: kept with the explorer, mint to keep across devices', () => {
  const line = 'Stamps are kept with this explorer. Mint one on X Layer to keep them across devices. Add your email in the menu to get the explorer itself back on another phone.';
  assert.ok(app.includes(line), 'the passport count line lost the true sentence');
  assert.ok(html.includes(line), 'the passport opening line lost the true sentence');
});
