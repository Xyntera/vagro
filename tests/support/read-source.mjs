/* Reading a function out of a source file, once.

   Three times tonight a test read `app.slice(at, at + 2600)` - a guess at how long a function is - and each time an honest
   change to that function broke the guess instead of the property. Two of them false-passed (a block cut before its target,
   which no assertion can see) and one false-failed (a block cut past it, which the gate caught loudly). The window size is not
   the point: a test that reads a function should read the function.

   Use bodyOf/bodyAt instead. They brace-match from the first `{`, so the body is the body however long it grows, and a needle
   that is not there throws rather than returning a window of nothing.

   And a sweep - any loop over a set of source sites - must assert a floor on what it found. An empty sweep is the one result
   that cannot be trusted: it passes for the same reason a green suite passes when the suite did not run. `canary` is here so
   the floor is one line at the call site rather than a habit. */
import assert from 'node:assert/strict';

/* the body of the block that starts at the first `{` at or after `at`, brace-matched, comments included */
export function bodyAt(src, at, what = 'block') {
  const open = src.indexOf('{', at);
  assert.ok(open !== -1, 'no opening brace after ' + what);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (!depth) return src.slice(open, i + 1); }
  }
  assert.fail('unterminated block: ' + what);
}

/* the same, found by a needle the caller knows is unique */
export function bodyOf(src, needle) {
  const at = src.indexOf(needle);
  assert.ok(at !== -1, 'found: ' + needle);
  return bodyAt(src, at, needle);
}

/* a floor on what a sweep found, so an empty sweep is red rather than green */
export function canary(found, atLeast, what) {
  assert.ok(found >= atLeast, what + ': expected at least ' + atLeast + ', found ' + found);
  return found;
}
