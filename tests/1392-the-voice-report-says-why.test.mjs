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

/* and the sweep, by wrapper rather than by name - and it fails when it finds nothing.

   The first version of this sweep filtered lines for `catch { (refuse|pushToast)(`, which is a bare catch with no parameter.
   No wrapper site has that shape any more: every one is `catch (e) { ... }`. Run against main it matched zero lines and passed
   on emptiness - a guarantee nobody should trust, and the failure this file exists to stop, one level up. It now brace-matches
   each wrapper call's enclosing catch, reads whatever form the catch takes, and asserts a floor on how many sites it found, so
   an empty sweep is red rather than green. */
const bodyAt = (src, at) => {
  const open = src.indexOf('{', at);
  let depth = 0, i = open;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (!depth) break; }
  }
  return src.slice(open, i + 1);
};

const sites = [];
for (const w of ['stApi(', 'vApi(', 'dmApi(']) {
  let i = code.indexOf(w);
  while (i !== -1) {
    if (!/function\s*$/.test(code.slice(Math.max(0, i - 24), i))) sites.push({ w, i }); /* the definition is not a call site */
    i = code.indexOf(w, i + 1);
  }
}
assert.ok(sites.length >= 3, 'the sweep sees the wrapper call sites, found ' + sites.length);

const refusing = [];
for (const s of sites) {
  const c = code.indexOf('catch', s.i);
  if (c === -1) continue;
  const cb = bodyAt(code, c);
  if (!/\b(refuse|pushToast)\s*\(/.test(cb)) continue; /* a probe or a cleanup: nothing is said to the player */
  refusing.push({ w: s.w, cb });
}
assert.ok(refusing.length >= 3, 'the sweep found the refusing wrapper sites, found ' + refusing.length);
for (const r of refusing) {
  assert.match(r.cb, /refusalText\(/, r.w + ' site refuses without the server words: ' + r.cb.slice(0, 140));
}

console.log('1392 the voice report: a 4xx says why, and the sweep is by wrapper rather than by name');
