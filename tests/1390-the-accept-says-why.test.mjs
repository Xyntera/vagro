/* #1390 a driver whose accept was refused is told why, and hears it.

   The Accept button in the taxi chip caught every failure as `pushToast('That ride is gone.', 'taxi', true)`. The route has
   three different 409 answers - "that request is gone", "you need to be driving a taxi in the same city", "finish your
   current pickup first" - so two of the three told the driver the wrong thing about a ride that was still there, and the
   third is the one they can act on.

   It was also a bare pushToast, which since #1347/#1352 carries no refusal note: the toast is keyed 'taxi' with no kind, so
   a driver whose accept was refused heard nothing. A refusal goes through refuse(), which is the line the note follows.

   Fails on a47f1de, where it is one bare pushToast with one sentence. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const code = app.replace(/\/\*[\s\S]*?\*\//g, '');

/* the accept listener inside the driver's chip */
const at = code.indexOf("await stApi({ op: 'accept'");
assert.ok(at > 0, 'the accept call exists');
const arrow = code.lastIndexOf('async () =>', at);
const open = code.indexOf('{', arrow);
let depth = 0, i = open;
for (; i < code.length; i++) {
  if (code[i] === '{') depth++;
  else if (code[i] === '}') { depth--; if (!depth) break; }
}
const accept = code.slice(open, i + 1);

assert.match(accept, /catch \(e\) \{/, 'the accept catches the error it was given');
/* #1540 a refusal answers a tap, so the helper no longer takes a decoration flag; the property this line guards - the route's own
   words, through refuse() so the note follows - is unchanged. */
assert.match(accept, /refuse\(refusalText\(e, 'That ride is gone\.'\), 'taxi'\)/, 'a 4xx says the server words, and it is a refusal so the note follows');
assert.ok(!/pushToast\('That ride is gone\.'/.test(code), 'the bare pushToast is gone');

/* the answers it will now show are the route's own, and there is more than one */
const route = (() => {
  const start = server.indexOf("if (action === 'taxi')");
  const o = server.indexOf('{', start);
  let d = 0, j = o;
  for (; j < server.length; j++) {
    if (server[j] === '{') d++;
    else if (server[j] === '}') { d--; if (!d) break; }
  }
  return server.slice(o, j + 1);
})();
const answers = [...route.matchAll(/send\(res, 409, \{ error: '([^']+)' \}\)/g)].map(m => m[1]);
assert.ok(answers.length >= 3, 'the accept route answers a refusal in more than one way, found ' + answers.length);
for (const a of answers) assert.ok(a.length > 8 && !/^api \d+$/.test(a), 'each answer is a sentence: ' + a);
assert.ok(answers.some(a => /taxi in the same city/.test(a)), 'including the one that says the driver is not driving a taxi there');
assert.ok(answers.some(a => /current pickup/.test(a)), 'and the one that says they are already carrying someone');

console.log('1390 the driver: an accept that was refused says which refusal it was, and is heard');
