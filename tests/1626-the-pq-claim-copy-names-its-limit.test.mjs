/* #1626 THE POST-QUANTUM COPY HAS TO NAME ITS OWN LIMIT.

   The panel said the key is "never sent to the server" and "kept only in this browser". Both true, and together they invite a
   reader to hear something stronger: the secret key lives in this site's localStorage, so it is exactly as safe as the origin.
   Anyone who can run script on the page can read it. That is the right place to keep it - there is nowhere better in a browser -
   but we are claiming a security property in front of judges, and the claim that survives is the one that states its limit.

   This drives the rule: the copy must (a) say the key is not sent to the server, (b) say where it IS kept - this site's browser
   storage - and (c) tell the reader what that means for them. A future edit that trims the third part for length fails here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../public/elysium.js', import.meta.url), 'utf8');
const at = js.indexOf("note.textContent = 'Claim badge '");
assert.ok(at > 0, 'the panel copy is written in one place');
/* the statement runs to the closing quote-semicolon, not to the end of the line: an earlier version of this file sliced to the
   next newline and picked up the comment above it, so a mutation that deleted the clause still passed. */
const line = js.slice(at, js.indexOf("';", at) + 2);

test('the copy says the key is not sent to the server', () => {
  assert.match(line, /never sent to the server/, 'the strong half of the claim stays');
});

test('and says where it is kept, in the same breath', () => {
  assert.match(line, /browser storage/, 'it names the place: this site\'s browser storage');
  assert.match(line, /as private as the site itself/, 'and what that means');
  assert.match(line, /do not keep one here/, 'and what to do about it');
});

test('the mechanism is unchanged: the key never leaves the page', () => {
  const claim = js.slice(js.indexOf('async function pqClaim()'), js.indexOf('function playerName()'));
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(claim), 'the claim path sends no key anywhere: ' + claim.slice(0, 120));
  assert.match(js, /localStorage\.setItem\(PQ_STORE/, 'the key is stored in this site\'s localStorage, which is what the copy says');
});
