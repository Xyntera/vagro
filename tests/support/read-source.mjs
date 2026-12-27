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

/* THE WALK SKIPS STRINGS AND COMMENTS (#1462ae follow-up). A raw brace count is right for code and wrong for text: a `}` inside
   a string, a template literal or a comment closes the block early and the body comes back as a slice that ends somewhere inside
   the function. A truncated body still contains a prefix a `match` can satisfy, so the failure is a FALSE PASS - the exact shape
   this helper exists to prevent.

   The walk therefore reads the source the way a lexer does: line comments, block comments, quoted strings, template literals
   (including `${ ... }`, which is code again and may nest), and regex literals, told apart from division by what precedes the
   slash. The body still starts at the first `{` at or after `at` and ends at the brace that closes it.

   Checked against every function in public/app.js (402) and server.js (45): this walk and the old raw one return the same body
   for all 447 sites on today's tree, so the hardening changes nothing that exists and only changes what a future string would
   have broken. `tests/read-source-walker.test.mjs` pins the property with fixtures and pins both files. */
const REGEX_AFTER = new Set(['(', '=', ',', ':', ';', '[', '!', '&', '|', '?', '{', '}', '+', '-', '*', '%', '<', '>', '^', '~']);

/* after the opening quote at `i`, the index just past the closing one; `${ ... }` inside a template is code again */
function skipString(src, i) {
  const q = src[i];
  i++;
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') { i += 2; continue; }
    if (q === '`' && c === '$' && src[i + 1] === '{') { i = skipBraced(src, i + 2); continue; }
    if (c === q) return i + 1;
    i++;
  }
  return i;
}

/* from just inside a `{`, the index just past its matching `}` - strings and comments respected, so this can recurse into a
   template literal's expression without losing the count */
function skipBraced(src, i) {
  let depth = 1;
  while (i < src.length) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); i = e === -1 ? src.length : e + 1; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e === -1 ? src.length : e + 2; continue; }
    if (c === "'" || c === '"' || c === '`') { i = skipString(src, i); continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (!depth) return i + 1; }
    i++;
  }
  return i;
}

/* a regex literal's `/` can only start one where an operand is expected; after an identifier, a number, `)` or `]` a slash is
   division, and the walk must not swallow code looking for a closing slash that is not there */
function skipRegex(src, i) {
  let j = i + 1, inClass = false;
  while (j < src.length) {
    const c = src[j];
    if (c === '\\') { j += 2; continue; }
    if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    else if (c === '/' && !inClass) { j++; break; }
    else if (c === '\n') break;
    j++;
  }
  while (j < src.length && /[a-z]/i.test(src[j])) j++;
  return j;
}

/* the body of the block that starts at the first `{` at or after `at`, brace-matched, strings and comments skipped */
export function bodyAt(src, at, what = 'block') {
  const open = src.indexOf('{', at);
  assert.ok(open !== -1, 'no opening brace after ' + what);
  let depth = 0, i = open, prev = '';
  while (i < src.length) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); i = e === -1 ? src.length : e + 1; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e === -1 ? src.length : e + 2; continue; }
    if (c === "'" || c === '"' || c === '`') { i = skipString(src, i); prev = 'x'; continue; }
    if (c === '/' && (prev === '' || REGEX_AFTER.has(prev))) { i = skipRegex(src, i); prev = 'x'; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (!depth) return src.slice(open, i + 1); }
    if (!/\s/.test(c)) prev = c;
    i++;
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
