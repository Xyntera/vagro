/* #1542 A REFUSAL HAS NO PATH TO A DECORATIVE TOAST.

   #1540 made refuse() ignore its decoration argument, which closes the class at one place. The reader's point is that an unused
   parameter is an invitation: the day someone "restores its meaning" as a tidy-up, every call site still passing `true` becomes
   decorative again - including the one that answers a tap from an open panel, which is the incident this started from. Thirty-six
   sites still passed it.

   So this is a structural pin rather than a fence around a sentence. Three properties, each of which fails while the class is open
   and none of which a comment can satisfy:
     1. refuse()'s body draws a must-see toast and has no way to draw a decorative one;
     2. the literal 'refusal' is passed to pushToast in exactly one place, inside refuse() - the other callers that route a kind
        (cancelTaxi, loseParkedClaim) go through refuse() too;
     3. no call site passes refuse() a third argument.
   Argument counting is done with a quote- and paren-aware walk, because a sentence containing a comma is not a third argument and a
   regex that thinks it is would pass on the bug it is meant to catch. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raw = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');   /* comments quote the old shapes on purpose */

/* every call of `name(` with its top-level arguments, walking strings and nesting */
function calls(name) {
  const out = [];
  const head = name + '(';
  for (let i = code.indexOf(head); i >= 0; i = code.indexOf(head, i + 1)) {
    let j = i + head.length, depth = 1, quote = null, arg = '', args = [];
    for (; j < code.length && depth > 0; j++) {
      const c = code[j];
      if (quote) { if (c === '\\') { arg += c + code[++j]; continue; } if (c === quote) quote = null; arg += c; continue; }
      if (c === '"' || c === "'" || c === '`') { quote = c; arg += c; continue; }
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') { depth--; if (depth === 0) { args.push(arg.trim()); break; } }
      if (c === ',' && depth === 1) { args.push(arg.trim()); arg = ''; continue; }
      arg += c;
    }
    out.push({ at: i, args: args.filter((a) => a !== '') });
  }
  return out;
}

const at = code.indexOf('function refuse(');
const body = code.slice(at, code.indexOf('\nfunction ', at + 10));

test('refuse draws a must-see toast and cannot draw a decorative one', () => {
  assert.match(body, /pushToast\(text, key, false, 'refusal'\)/, 'the refusal is always visible');
  assert.ok(!/\btrue\b/.test(body), 'and nothing in its body can make it decorative');
});

test('the refusal kind is handed to pushToast in one place only', () => {
  const withKind = calls('pushToast').filter((c) => c.args.some((a) => a === "'refusal'"));
  assert.equal(withKind.length, 1, 'exactly one pushToast call passes the refusal kind');
  assert.ok(withKind[0].at >= at && withKind[0].at < at + body.length, 'and it is inside refuse()');
});

test('no call site passes the ignored argument', () => {
  /* the definition is not a call: `function refuse(text, key, _deco)` has three parameters by design and is the one place the
     third is allowed to exist */
  const three = calls('refuse').filter((c) => !/function\s*$/.test(code.slice(Math.max(0, c.at - 12), c.at)))
    .filter((c) => c.args.length > 2).map((c) => c.args.join(' | ').slice(0, 120));
  assert.deepEqual(three, [], 'every refuse() call passes a sentence and a key, nothing else');
});
