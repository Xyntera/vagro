/* #1389 a card that could not be made says why.

   `shareCard()` ended in a bare `catch { refuse('Could not make the card'); }`. api() throws on every non-2xx, so the four
   refusals the route actually sends - 401 "sign in to your explorer first", 400 "unknown city", 400 "expected a JPEG under
   300 KB", 403 "test accounts do not publish cards" - all reached the player as that one line. Same shape as the postcard
   send (#1383) and the same rule: a 4xx speaks the server's sentence, anything else keeps the generic line, because "api 500"
   is not a sentence for a player.

   Fails on eca6b87, where the catch discards the error. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const code = app.replace(/\/\*[\s\S]*?\*\//g, '');

const body = (src, needle) => {
  const at = src.indexOf(needle);
  assert.ok(at > 0, 'found: ' + needle);
  const open = src.indexOf('{', at);
  let depth = 0, i = open;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (!depth) break; }
  }
  return src.slice(open, i + 1);
};

/* the card's own refusal goes through the one rule */
const card = body(code, 'async function shareCard()');
const call = card.indexOf("await api('/share'");
const rule = card.indexOf("refuse(refusalText(e, 'Could not make the card')");
assert.ok(call > 0, 'the card calls the share route');
assert.ok(rule > call, 'and its catch speaks the server words (the rule lives in refusalText since #1386)');
assert.match(card, /catch \(e\) \{ refuse\(refusalText\(e, 'Could not make the card'\), 'card', true\)/, 'as a refusal, with its own toast key');
assert.ok(!/catch \{ refuse\('Could not make the card'\); \}/.test(code), 'the discarding catch is gone');

/* the sentences it will now show are sentences, not bare codes */
const route = body(server, "if (req.method === 'POST' && url.pathname === '/api/share')");
const refusals = [...route.matchAll(/send\(res, (4\d\d), \{ error: '([^']*)' \}\)/g)].map(m => [m[1], m[2]]);
assert.ok(refusals.length >= 4, 'the route refuses with a sentence at least four times, found ' + refusals.length);
for (const [status, text] of refusals) {
  assert.ok(text.length > 8, status + ' carries a sentence: ' + text);
  assert.ok(!/^api \d+$/.test(text), status + ' is not a bare code: ' + text);
}

console.log('1389 the card: a 4xx says why the card could not be made, the generic line only for a failure');
