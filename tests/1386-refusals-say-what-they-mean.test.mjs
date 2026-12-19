/* #1386 one rule for what a refusal says, and no dead branches pretending to be one.

   After #1376 and #1383 the 4xx-says-the-server's-words rule was applied at three call sites by hand and missed at three more:
   the taxi call, the voice join (whose message is built in a variable, which is why no scan saw it) and the email save. And
   api()'s fallback message when the body carries no error is literally "api 422", so a non-JSON 4xx would have put a raw
   status in a player's toast.

   refusalText(e, fallback) is that rule in one place: a 4xx with a real sentence says it, anything else - a 5xx, a network
   failure, or an "api NNN" placeholder - says the caller's fallback. This test holds the helper's behaviour and that every
   refusal which follows an api() call goes through it. Fails on ff9eb0d. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function refusalText(');
assert.ok(at > 0, 'the helper exists');
const open = app.indexOf('{', at);
let depth = 0, i = open;
for (; i < app.length; i++) {
  if (app[i] === '{') depth++;
  else if (app[i] === '}') { depth--; if (!depth) break; }
}
const src = app.slice(at, i + 1);
const refusalText = new Function(src + '\nreturn refusalText;')();

/* a 4xx with a sentence: the server's words */
assert.equal(refusalText({ status: 429, message: 'a few postcards an hour is plenty' }, 'fallback'), 'a few postcards an hour is plenty');
assert.equal(refusalText({ status: 422, message: 'keep it friendly' }, 'fallback'), 'keep it friendly');
/* api()'s placeholder is not a sentence */
assert.equal(refusalText({ status: 422, message: 'api 422' }, 'fallback'), 'fallback');
/* a failure is not a refusal, and has nothing to say */
assert.equal(refusalText({ status: 500, message: 'database is down' }, 'fallback'), 'fallback');
assert.equal(refusalText(new Error('Failed to fetch'), 'fallback'), 'fallback');
assert.equal(refusalText(null, 'fallback'), 'fallback');
assert.equal(refusalText({ status: 400, message: '' }, 'fallback'), 'fallback');

/* every api() refusal site uses it, and no site keeps the hand-rolled test */
const code = app.replace(/\/\*[\s\S]*?\*\//g, '');
for (const site of [
  "refuse(refusalText(e, 'Could not post that'), 'postcard', true)",
  "refuse(refusalText(e, 'Could not report that'), 'report', true)",
  "refuse(refusalText(e, 'Could not call a driver. Move a little and try again.'), 'taxi', true)",
  "refuse(refusalText(e, 'Could not save the email, try the Email button in the menu'), 'email', true)",
]) assert.ok(code.includes(site), 'the site uses the rule: ' + site);
assert.ok(/refusalText\(e, 'Voice service unavailable/.test(code), 'the voice join uses it too');
assert.ok(!/e\.status >= 400 && e\.status < 500 && e\.message \?/.test(code), 'the hand-rolled test is gone from the file');

/* the dead branches #1383 left behind: api() throws, so a 200 with ok:false never happens at these two */
assert.ok(!/else refuse\(\(r && r\.error\) \|\| 'Could not post that'/.test(code), 'the dead postcard else-branch is gone');
assert.ok(!/else refuse\('Could not report that'/.test(code), 'and the dead report one');

console.log('1386 refusals: one rule, six call sites, no dead branches, no raw api status on screen');
