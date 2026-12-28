/* #1466d a name that only exists inside the try cannot be used after the catch.

   #930 moved the avatar for the share shot and restored it after the frame block, but declared `av1` and `avRest` inside the
   try. The restore threw a ReferenceError outside the catch, `shareCard()` died after rendering the frame, and the share
   button was dead on the live build with 869 tests green - because not one of them executes `shareCard()`.

   This is the class rather than the instance: every declaration inside the guarded frame block, checked against every
   reference after the catch that follows it. The same checker is run against a fixture that must be caught, so a rule that
   stops finding anything goes red instead of passing for the wrong reason. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, bodyAt } from './support/read-source.mjs';

/* the end index of the block at an index: the shared reader returns the block, and its position gives the end. A private brace
   walk here would be the thing #1400 exists to stop, and the ratchet said so on the first gate run of this file. */
const blockEnd = (src, from) => {
  const block = bodyAt(src, from);
  const at = src.indexOf(block, from);
  assert.ok(at >= 0, 'the block at ' + from + ' is where it was read');
  return at + block.length - 1;
};

/* names declared inside the guarded block that holds `marker`, and read after its catch. Not the first try in the function:
   shareCard opens with a try around the whole share, so "the first try" was the wrong block and the check passed on the
   broken tree - the checker has to be pointed at the block it means. */
const leaked = (body, marker) => {
  let tryAt = -1;
  for (let at = body.indexOf('try {'); at >= 0; at = body.indexOf('try {', at + 1)) {
    const e = blockEnd(body, at);
    /* the INNERMOST try that holds the marker: shareCard wraps the whole share in a try too, and that one's block contains
       everything, so taking the first match picked the outer block and looked past the very restore that broke. */
    if (body.slice(at, e).includes(marker)) tryAt = at;
  }
  if (tryAt < 0) return [];
  const tryEnd = blockEnd(body, tryAt);
  const catchAt = body.indexOf('catch', tryEnd);
  if (catchAt < 0) return [];
  const catchEnd = blockEnd(body, catchAt);
  /* comments are stripped: a comment that names a variable is not a read of it, and the first version flagged `dist` from the
     words "cam.dist" in a comment. A name declared AGAIN after the catch is a different binding (a loop variable `c` inside the
     try and the canvas `c` after it), so a redeclaration clears the flag. */
  const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const inside = strip(body.slice(tryAt, tryEnd + 1));
  const after = strip(body.slice(catchEnd + 1));
  /* every declarator on the line, not just the first: `const W = 1200, H = 630, c = ...` declares three names, and reading only
     the first left `c` looking like the try's loop variable. */
  const declared = (t) => {
    const out = new Set();
    for (const m of t.matchAll(/\b(?:const|let|var)\s+([^;\n]*)/g)) {
      for (const part of m[1].split(',')) { const id = part.trim().match(/^([A-Za-z_$][\w$]*)/); if (id) out.add(id[1]); }
    }
    return out;
  };
  const names = declared(inside), redeclared = declared(after);
  return [...names].filter(n => !redeclared.has(n) && new RegExp('\\b' + n + '\\b').test(after));
};

/* the fixture must be caught: a const in the try, used after the catch */
const fixture = `function f() { let a = null; try { const b = 1; a = b; } catch { a = null; } if (a) b = 2; return a; }`;
assert.deepEqual(leaked(fixture, 'a = b'), ['b'], 'the checker catches a name declared in the try and used after the catch');

/* and must not fire on the same function with the declaration moved out */
const fixed = `function f() { let a = null, b = null; try { b = 1; a = b; } catch { a = null; } if (a) b = 2; return a; }`;
assert.deepEqual(leaked(fixed, 'a = b'), [], 'and it does not fire when the name is declared outside the try');

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const share = bodyOf(app, 'async function shareCard(');
assert.ok(share.includes('R.render(S, cam2)'), 'shareCard still renders its own frame');
assert.deepEqual(leaked(share, 'R.render(S, cam2)'), [], 'shareCard reads nothing after the catch that only exists inside the try');

console.log('1466d share: the frame block declares everything its restore reads');
