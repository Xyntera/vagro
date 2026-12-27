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

/* THE WALK SKIPS STRINGS AND COMMENTS, AND READS THE SLASH BY TOKEN (#1462ae follow-up).

   A raw brace count is right for code and wrong for text: a `}` inside a string, a template literal or a comment closes the block
   early and the body comes back as a slice that ends inside the function. A truncated body still contains a prefix a `match` can
   satisfy, so the failure is a FALSE PASS - the exact shape this helper exists to prevent.

   The walk reads the source the way a lexer does: line comments, block comments, quoted strings, template literals (including
   `${ ... }`, which is code again and may nest), and regex literals. Whether a slash opens a regex is decided by the previous
   TOKEN, not the previous character. A slash is a regex after any of these fourteen keywords - `return`, `typeof`, `case`,
   `delete`, `void`, `yield`, `await`, `in`, `of`, `instanceof`, `new`, `do`, `else`, `throw` - after a punctuator that cannot end
   an expression, or at the start of the file. The list is exported as REGEX_KEYWORDS and `tests/read-source-walker.test.mjs`
   loops over it, so a keyword added here without a fixture fails the suite instead of passing quietly.

   KNOWN LIMIT, RECORDED RATHER THAN FIXED: a slash in statement position after `)` - `if (x) /}/.test(y)` - still reads as
   division and truncates the body, because division after `)` is the common case and no keyword list closes that. No such pattern
   exists in public/app.js or server.js today, so it is precautionary. A heuristic grown until it is wrong in a new way is worse
   than a limit written down.

   Checked against every function in public/app.js (402) and server.js (45): this walk and the old raw one return the same body
   for all 447 sites on today's tree, so the rule changes nothing that exists and only changes what a future regex would break. */
export const REGEX_KEYWORDS = new Set(['return', 'typeof', 'case', 'delete', 'void', 'yield', 'await', 'in', 'of', 'instanceof', 'new', 'do', 'else', 'throw']);
const REGEX_PUNCT = new Set(['(', ',', '=', ':', ';', '[', '!', '&', '|', '?', '{', '}', '+', '-', '*', '%', '<', '>', '^', '~']);
const startsRegex = (tok) => tok === '' || REGEX_PUNCT.has(tok) || REGEX_KEYWORDS.has(tok);

/* after the opening quote at `i`, the index just past the closing one; `${ ... }` inside a template is code again */
function skipString(src, i) {
  const q = src[i];
  i++;
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') { i += 2; continue; }
    if (q === '`' && c === '$' && src[i + 1] === '{') { const j = scan(src, i + 2, 1); i = j === -1 ? src.length : j; continue; }
    if (c === q) return i + 1;
    i++;
  }
  return i;
}

/* a regex literal's own `/` can only start one where an operand is expected; see startsRegex */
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

/* the core: walk code from `i` until the brace that takes `depth` to zero, and return the index just past it */
function scan(src, i, depth) {
  let prev = '';
  while (i < src.length) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); i = e === -1 ? src.length : e + 1; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e === -1 ? src.length : e + 2; continue; }
    if (c === "'" || c === '"' || c === '`') { i = skipString(src, i); prev = 'x'; continue; }
    if (c === '/' && startsRegex(prev)) { i = skipRegex(src, i); prev = 'x'; continue; }
    if (c === '{') { depth++; prev = '{'; i++; continue; }
    if (c === '}') { depth--; if (!depth) return i + 1; prev = '}'; i++; continue; }
    if (/[A-Za-z_$]/.test(c)) { let j = i; while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++; prev = src.slice(i, j); i = j; continue; }
    if (/[0-9]/.test(c)) { let j = i; while (j < src.length && /[0-9a-fx._]/i.test(src[j])) j++; prev = '0'; i = j; continue; }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return -1;
}

/* the body of the block that starts at the first `{` at or after `at`, brace-matched, strings and comments skipped */
export function bodyAt(src, at, what = 'block') {
  const open = src.indexOf('{', at);
  assert.ok(open !== -1, 'no opening brace after ' + what);
  const end = scan(src, open, 0);
  assert.ok(end !== -1, 'unterminated block: ' + what);
  return src.slice(open, end);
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
