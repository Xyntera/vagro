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

/* #1613 THE LINE HAS THREE TRUTHS, AND THE PIN DRIVES THE DECISION RATHER THAN READING THE WORDS.

   The first version of this case asserted that three sentences appeared in public/app.js. The second reader inverted the logic -
   the minted branch computed its sentence and returned the mint sentence anyway - and the case stayed green: it proved the words
   were in the file, not that the card would say them. So the decision now lives in public/passport-copy.js and this case calls it
   with each state the chain module can be in. Inverting the module goes red here; that is the property being pinned. */
import { passportKeepLine } from '../public/passport-copy.js';

test('the keep-line follows the chain module through all three states', () => {
  assert.equal(passportKeepLine(null), 'Checking this wallet for an on-chain passport...',
    'before the module answers, the card says it is checking rather than inviting a mint it cannot know is available');
  assert.equal(passportKeepLine({ nftId: 3 }), 'Passport NFT #3 keeps them across devices.',
    'a wallet that holds a passport is told its number, not told to mint again');
  assert.equal(passportKeepLine({ nftId: 0 }), 'Mint one on-chain to keep them across devices.',
    'a wallet with no passport is offered the mint');
  assert.equal(passportKeepLine({}), 'Mint one on-chain to keep them across devices.',
    'and a collection object with no number is the same case, not a third one');
  assert.ok(app.includes('Stamps are kept with this explorer. '), 'the count line still says where the stamps live');
  assert.ok(html.includes('Add your email in the menu to get the explorer itself back on another phone.'), 'the email route is still named');
  assert.match(app, /passportKeep\(w\)/, 'and app.js asks the module rather than computing its own copy of the rule');
});

