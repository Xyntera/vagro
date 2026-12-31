/* #1542 A REFUSAL HAS NO PATH TO A DECORATIVE TOAST.

   #1540 made refuse() ignore its decoration argument, which closed the class at one place. The reader's point was that an unused
   parameter is an invitation: the day someone "restores its meaning" as a tidy-up, every call site still passing `true` becomes
   decorative again - including the one that answers a tap from an open panel, which is the incident this started from. Thirty-six
   sites still passed it, and #1550 removed the parameter as well, so there is no third slot left to restore.

   So this is a structural pin rather than a fence around a sentence. Three properties, each of which fails while the class is open
   and none of which a comment can satisfy:
     1. refuse()'s body draws a must-see toast and has no way to draw a decorative one;
     2. the literal 'refusal' is passed to pushToast in exactly one place, inside refuse() - the other callers that route a kind
        (cancelTaxi, loseParkedClaim) go through refuse() too;
     3. refuse() takes two parameters and no call passes it a third.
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
  /* #1585 the sentence is capitalised where it is known to be prose, so the argument is spoken(text); the property - always
     visible, never decorative - is unchanged, which is what this pin is for. */
  assert.match(body, /pushToast\(spoken\(text\), key, false, 'refusal'\)/, 'the refusal is always visible');
  assert.ok(!/\btrue\b/.test(body), 'and nothing in its body can make it decorative');
});

test('the refusal kind is handed to pushToast in one place only', () => {
  const withKind = calls('pushToast').filter((c) => c.args.some((a) => a === "'refusal'"));
  assert.equal(withKind.length, 1, 'exactly one pushToast call passes the refusal kind');
  assert.ok(withKind[0].at >= at && withKind[0].at < at + body.length, 'and it is inside refuse()');
});

test('refuse takes two parameters and nothing passes a third', () => {
  /* #1550 the definition used to be carved out of this scan, because it had three parameters "by design" and the third was
     ignored. The carve-out is gone with the parameter: the definition is now held to the same two-argument shape as every call,
     so a third parameter cannot reappear without failing here, and a call that passes one cannot either. */
  assert.match(code, /function refuse\(text, key\) \{/, 'the signature names exactly the two things it uses');
  const three = calls('refuse').filter((c) => c.args.length > 2).map((c) => c.args.join(' | ').slice(0, 120));
  assert.deepEqual(three, [], 'no call passes refuse() a third argument, the definition included');
});
