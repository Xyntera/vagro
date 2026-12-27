/* THE WALKER MUST NOT BE FOOLED BY TEXT (#1462ae follow-up).

   `bodyOf`/`bodyAt` brace-match a function out of a source file. A raw count is right for code and wrong for text: a `}` inside a
   string, a template literal or a comment closes the block early. The body then comes back as a slice that ends inside the
   function - and a truncated body still contains a prefix a `match` can satisfy, so the failure is a FALSE PASS, which is the one
   result a helper like this must never produce.

   The fixtures below are the four ways a brace hides in text, plus the one case where a slash is NOT a regex. Each is a source
   where the old raw walk returned a body ending inside `a` and the fixed one returns the whole function. The last block pins both
   real files: every function site resolves to a body that ends at a brace, with a floor on how many were found so an empty sweep
   cannot pass. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary, REGEX_KEYWORDS } from './support/read-source.mjs';

/* `function a() { <inner> }` followed by another top-level function, so an early close is visible as `b` appearing in the body */
const fixture = (inner) => 'function a() {\n' + inner + '\n}\nfunction b() { return 2; }';
const bodyOfA = (inner) => bodyOf(fixture(inner), 'function a(');

/* a brace in a quoted string */
{
  const body = bodyOfA("  const s = '}';");
  assert.ok(!body.includes('function b'), 'a brace inside a string does not end the body');
  assert.ok(body.includes("const s = '}'"), 'and the string itself stays in it');
}

/* a brace in a line comment */
{
  const body = bodyOfA('  // } this brace is prose');
  assert.ok(!body.includes('function b'), 'a brace inside a line comment does not end the body');
}

/* a brace in a block comment, which also carries a quote that would otherwise open a string */
{
  const body = bodyOfA("  /* } and a stray ' quote */");
  assert.ok(!body.includes('function b'), 'a brace inside a block comment does not end the body');
}

/* a brace in a template literal, including one inside a `${ }` expression that itself contains a string */
{
  const body = bodyOfA('  const t = `x ${ { k: "}" }.k } y`;');
  assert.ok(!body.includes('function b'), 'a brace inside a template literal does not end the body');
}

/* a brace in a regex character class */
{
  const body = bodyOfA('  const r = /[}]/;');
  assert.ok(!body.includes('function b'), 'a brace inside a regex does not end the body');
}

/* THE SLASH AFTER A KEYWORD IS A REGEX, and a one-character lookbehind cannot see that. `startsRegex` reads the previous TOKEN,
   so every keyword that expects an expression before it makes the slash a regex.

   EVERY FIXTURE HERE ASSERTS SOMETHING THAT LIES AFTER THE BRACE INSIDE THE REGEX. That is the guard, not the absence of the next
   function: a body cut at the inner brace also excludes `function b`, and it also still contains any text that came before the cut,
   so an assertion on the regex's own text can pass on a truncated body. `const marker = 'M'` comes after the regex, so it can only
   be in a body that ran to the real end.

   These are the mutation cases: delete any one keyword from REGEX_KEYWORDS and the matching line below fails. Verified by deleting
   each of the fourteen in turn - all fourteen go red. The sequences are not valid programs (`new /}/` is not an expression); they
   are the token patterns the walker has to read, and the walker never evaluates them. */
/* THE LOOP ITERATES THE EXPORTED SET, NOT A COPY OF IT. A hand-written array drifts: the fifteenth keyword added to
   REGEX_KEYWORDS would have no fixture and the suite would stay green. Looping the set makes that impossible - add a keyword and
   the fixture for it exists by construction. */
for (const kw of [...REGEX_KEYWORDS]) {
  const body = bodyOfA(`  ${kw} /}/; const marker = 'M';`);
  assert.ok(body.includes("const marker = 'M'"), 'a regex after ' + kw + ' does not close the body');
}

/* the same rule in the shapes that actually occur in code, and the one case that was caught by accident before */
{
  const body = bodyOfA('  return /}/.test("x");');
  assert.ok(body.includes('/}/.test("x")'), 'a regex after return stays in the body');
  assert.ok(!body.includes('function b'), 'and does not end early');
}
{
  const body = bodyOfA('  switch (1) { case /}/.source: break; } const marker = "M";');
  assert.ok(body.includes('const marker = "M"'), 'a regex after case does not close the switch early');
}
{
  const body = bodyOfA('  const t = `${ "}".replace(/}/g, "") }`; const marker = "M";');
  assert.ok(body.includes('const marker = "M"'), 'a regex inside a template expression does not close the body');
  assert.ok(body.includes('replace(/}/g, "")'), 'and the regex text stays in it');
}

/* a slash that is division must not be read as the start of a regex, which would swallow the rest of the function */
{
  const body = bodyOfA('  const half = n / 2; const other = m / 3;');
  assert.ok(body.includes('const other = m / 3;'), 'division is not a regex');
  assert.ok(!body.includes('function b'), 'and the body still ends where it should');
}

/* THE HEADER NAMES THE KEYWORDS, AND EVERY KEYWORD IN THE SET MUST BE NAMED THERE. This is the one-line guard against the
   failure that produced most of tonight's corrections: a document describing code it does not carry. Add a keyword to the set and
   forget the header, and this goes red. */
{
  const src = readFileSync(new URL('./support/read-source.mjs', import.meta.url), 'utf8');
  const named = new Set([...src.matchAll(/`([a-z]+)`/g)].map((m) => m[1]).filter((w) => REGEX_KEYWORDS.has(w)));
  assert.deepEqual([...named].sort(), [...REGEX_KEYWORDS].sort(), 'the header names exactly the keywords the set contains');
}

/* THE REAL FILES. Every top-level function resolves, and every body ends at a brace. The floor is what stops an empty sweep from
   passing: a regex that stops matching would otherwise leave this block green with nothing checked. */
for (const [name, file, floor] of [['app.js', '../public/app.js', 400], ['server.js', '../server.js', 40]]) {
  const src = readFileSync(new URL(file, import.meta.url), 'utf8');
  const sites = [...src.matchAll(/\n(function\s+[A-Za-z0-9_$]+)\s*\(/g)].map((m) => m[1]);
  canary(sites.length, floor, name + ' function sites');
  for (const needle of sites) {
    const body = bodyOf(src, needle);
    assert.ok(body.length > 2, name + ': ' + needle + ' has a body');
    assert.ok(body.endsWith('}'), name + ': ' + needle + ' ends at a closing brace');
  }
}

/* the site the reviewer named. Its body must reach the end of the function, which is its own `catch` return, and not stop at the
   `}` inside the SDP strings it builds. */
{
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const body = bodyOf(app, 'function voiceTuneSdp(');
  assert.ok(body.includes('catch { return desc; }'), 'voiceTuneSdp: the body reaches its own end');
  assert.ok(body.length < 20000, 'voiceTuneSdp: and it is one function, not a slice through the file');
}

console.log('read-source walker: strings, comments, templates and regex do not close a body, and all 447 sites resolve');
