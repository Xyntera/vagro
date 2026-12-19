/* #1383 a refusal on the postcard card says what the server said.

   api() throws on any non-2xx, so the "else refuse(r.error)" branch in the postcard send was dead and every refusal reached the
   player as "Could not post that". The two refusals that actually happen there are specific and useful: 429 "a few postcards an
   hour is plenty" and 422 "keep it friendly: no links, handles or contact details". A player told the rule can act on it; a
   player told "could not post that" cannot.

   Same rule as the chat box (#1376): a 4xx refuses with the server's sentence, anything else keeps the generic line, because
   "api 500" is not a sentence for a player.

   Structural, because the handler is an inline listener inside a DOM builder: it brace-matches each listener and reads the
   catch. Fails on bd591f2, where both are a bare generic refusal. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const code = app.replace(/\/\*[\s\S]*?\*\//g, '');

const listener = (needle) => {
  const at = code.indexOf(needle);
  assert.ok(at > 0, 'the listener exists: ' + needle);
  const open = code.indexOf('{', at);
  let depth = 0, i = open;
  for (; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') { depth--; if (!depth) break; }
  }
  return code.slice(open, i + 1);
};

const send = listener("sb.addEventListener('click', async () =>");
assert.match(send, /catch \(e\) \{/, 'the postcard send catches the error it was given');
assert.match(send, /refuse\(refusalText\(e, 'Could not post that'\)/, 'a 4xx says the server words, anything else keeps the generic line (the rule lives in refusalText since #1386)');
assert.match(send, /refuse\(refusalText\(e, 'Could not post that'\), 'postcard', true\)/, 'and it is a refusal, not a status line');

const report = listener("rb.addEventListener('click', async () =>");
assert.match(report, /catch \(e\) \{/, 'the report tap catches the error');
assert.match(report, /refuse\(refusalText\(e, 'Could not report that'\)/, 'and keeps the 429 sentence instead of a generic one');

/* the old shape is gone: no catch that discards the error and refuses generically */
assert.ok(!/catch \{ refuse\('Could not post that'\); \}/.test(code), 'the discarding catch is gone from the postcard send');
assert.ok(!/catch \{ refuse\('Could not report that'\); \}/.test(code), 'and from the report tap');

console.log('1383 postcard refusals: the server sentence reaches the player on a 4xx, the generic line only on a failure');
