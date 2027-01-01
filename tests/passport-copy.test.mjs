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

/* #1613 THE LINE HAS THREE TRUTHS NOW, AND THE PIN ASSERTS ALL THREE RATHER THAN ONE STRING. The old case required the
   no-passport sentence to appear verbatim, which was true while the sentence was a constant - and a constant is exactly what
   told a wallet holding passport NFT #3 to "mint one on-chain". The rule is that each state reads differently, so the case
   checks each state's words: no passport, a passport with its number, and the moment before the chain module has answered. */
test('the passport says what is true in each state: kept with the explorer, minted, or still checking', () => {
  assert.match(app, /Stamps are kept with this explorer\. /, 'the count line still says where the stamps live');
  assert.match(app, /'Mint one on-chain to keep them across devices\.'/, 'the no-passport state still offers the mint');
  assert.match(app, /'Passport NFT #' \+ w\.nftId \+ ' keeps them across devices\.'/, 'and a wallet that holds one is told its number, not told to mint again');
  assert.match(app, /'Checking this wallet for an on-chain passport\.\.\.'/, 'and before the module answers it says it is checking rather than inviting a mint');
  assert.ok(html.includes('Add your email in the menu to get the explorer itself back on another phone.'), 'the email route is still named');
});
