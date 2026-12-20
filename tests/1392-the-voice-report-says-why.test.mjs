/* #1392 the voice report says what the server said.

   #1386 gave every refusal that follows an api() call one rule, and its test listed the call sites by name. The voice report
   at 7812 calls `vApi('/report')`, and vApi is api() with a path prefix (7403), so it throws with a status and a message
   exactly like api() does - and the site still refused with the flat "Could not send report", dropping a 4xx's sentence. The
   list was of names, and the bug was in the one that had no name.

   The rule, in the same shape: a 4xx speaks the route's words, anything else keeps the generic line. This test reads the site
   through the wrapper it calls, so the next wrapper site is found by looking for the wrapper.

   Fails on 4935406, where the catch is bare. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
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

/* vApi is api() with a prefix: that is why its errors carry a status at all */
assert.match(code, /const vApi = \(p, body\) => api\(/, 'vApi is a thin wrapper over api()');

/* the voice report speaks what the wrapper threw */
const at = code.indexOf("vApi('/report'");
assert.ok(at > 0, 'the voice report calls the wrapper');
const listener = (() => {
  const start = code.lastIndexOf('onclick', at);
  const open = code.indexOf('{', code.indexOf('async', start));
  let depth = 0, i = open;
  for (; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') { depth--; if (!depth) break; }
  }
  return code.slice(open, i + 1);
})();
assert.match(listener, /catch \(e\) \{/, 'the report catches the error it was given');
assert.match(listener, /refuse\(refusalText\(e, 'Could not send report'\), 'voice', true\)/, 'a 4xx says the server words, and it is a refusal so the note follows');
assert.ok(!/catch \{ refuse\('Could not send report'\); \}/.test(code), 'the bare catch is gone');

/* and the sweep, by wrapper rather than by name. One site is knowingly flat and named here rather than skipped quietly: the
   driver's Accept (#1390), which is written and tested but not shipped yet. When it lands, delete this exclusion - the sweep
   must not go on tolerating a flat refusal once the reason for it is gone. */
const PARKED = /op: 'accept', rider: o\.rider/;
for (const wrapper of ['stApi(', 'vApi(', 'dmApi(']) {
  const lines = code.split('\n').filter(l => l.includes(wrapper) && /catch \{ (refuse|pushToast)\('/.test(l));
  for (const l of lines) {
    if (PARKED.test(l)) continue;
    assert.ok(/refusalText/.test(l), wrapper + ' site still refuses flat: ' + l.trim().slice(0, 160));
  }
}

console.log('1392 the voice report: a 4xx says why, and the sweep is by wrapper rather than by name');
