#!/usr/bin/env node
/* #1700 THE PIN AUDIT: find the assertions that quote the code instead of asking about the property.

   Written after one pin certified a broken expression for three weeks. tests/1424y asserted `(req.body && req.body.visit) || null`
   - the code as it was written - so the defect it should have caught was the thing it required, and any honest fix would have
   failed the gate. Two other pins that day failed an honest change for the same reason. The class, not the instance: an assertion
   whose expected value is an expression copied out of the source, rather than a state that is set up and a property that is asked.

   What this does, in one pass over tests/*.mjs:
     - finds assert.match / assert.doesNotMatch / assert.ok(x.includes(...)) / assert.ok(/re/.test(x)) assertions;
     - marks the ones whose pattern or literal is code-shaped (brackets, arrows, placeholders, operators, camelCase, long literals);
     - ranks them by what they protect, because a pin on a consent field, a visit id, a money path or a visibility rule matters
       more than a pin on a header order;
     - reports the counts so the debt is a number, and `--json` for a machine read.

   What it does NOT do: decide whether a candidate can actually fail. That needs a mutation, and a mutation needs a human choice
   of what "wrong" means for that line. The checked ones are recorded in ops/pin-audit-checked.json with the mutation that was
   run against them, so the next reader can see which findings are proven and which are only suspected.

   Usage: node ops/pin-audit.mjs [--top N] [--json] [--file tests/foo.mjs]
*/
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const testsDir = join(root, 'tests');

const args = process.argv.slice(2);
const top = (() => { const i = args.indexOf('--top'); return i >= 0 ? Number(args[i + 1]) || 25 : 25; })();
const json = args.includes('--json');
const only = (() => { const i = args.indexOf('--file'); return i >= 0 ? args[i + 1] : null; })();

/* what a pin protects, in order of how much a silent pass costs. The first match wins. */
const DOMAINS = [
  ['css', /!important|^[.#][\w.#:\[\]()>*, -]*\{|^@media/],
  ['consent', /\b(adult|consent|terms|18 or older|ob-adult)\b/i],
  ['money', /\b(pay|payment|price|charge|amount|fee|tip|refund|credit|wallet|order|stripe|invoice)\b/i],
  ['identity', /visit|lk\.visit|player_id|token|auth|session_id/i],
  ['visibility', /visible|hidden|display|opacity|aria-|44px|target/i],
  ['exclusion', /rig|flag|test_marker|marker|suspect|automation/i],
  ['measurement', /hint|pointer|pad_touch|frame_|load_ms|first_move|collect|stamp|funnel/i],
];
const domainOf = (text) => (DOMAINS.find(([, re]) => re.test(text)) || ['other'])[0];
const WEIGHT = { consent: 5, money: 5, identity: 4, visibility: 3, exclusion: 3, measurement: 2, other: 1, css: 0 };

/* code-shaped: the pattern is quoting something someone wrote, not describing a property */
const CODE_SHAPED = /[(){}]|=>|\$\d|\|\||&&|===|!==|\bconst\b|\breturn\b/;
const CAMEL = /\b[a-z]+[A-Z][A-Za-z]*\b/;
const isCopy = (pat) => CODE_SHAPED.test(pat) || CAMEL.test(pat) || pat.length > 60;

function assertionsIn(src) {
  const out = [];
  const lines = src.split('\n');
  const push = (i, kind, pat) => { if (pat) out.push({ line: i + 1, kind, pat: pat.replace(/\\/g, '\\') }); };
  lines.forEach((line, i) => {
    let m;
    const reMatch = /assert\.(match|doesNotMatch)\(\s*[^,]+,\s*\/(.+?)\/[gimsuy]*\s*[,)]/g;
    while ((m = reMatch.exec(line))) push(i, m[1], m[2]);
    const reIncludes = /\.includes\(\s*(['"])(.+?)\1\s*\)/g;
    while ((m = reIncludes.exec(line))) push(i, 'includes', m[2]);
    const reTest = /assert\.ok\(\s*\/(.+?)\/[gimsuy]*\.test\(/g;
    while ((m = reTest.exec(line))) push(i, 'test', m[1]);
  });
  return out;
}

const files = only ? [only] : readdirSync(testsDir).filter(f => f.endsWith('.mjs')).map(f => join('tests', f));
const all = [];
for (const rel of files) {
  let src;
  try { src = readFileSync(join(root, rel), 'utf8'); } catch { continue; }
  for (const a of assertionsIn(src)) {
    const domain = domainOf(a.pat + ' ' + rel);
    all.push({ file: rel, ...a, domain, weight: WEIGHT[domain], copy: isCopy(a.pat) });
  }
}
const copy = all.filter(a => a.copy);
const ranked = copy
  .map(a => ({ ...a, score: a.weight * 10 + Math.min(9, Math.floor(a.pat.length / 20)) }))
  .sort((x, y) => y.score - x.score);

/* #1705 THE TOOL COUNTED ITS OWN ENVELOPE. Object.keys(checked).length read the record's five top-level keys - what, ran_at,
   how, entries, debt - and printed "5 checked" against a file holding nine mutations, and the per-row lookup could never resolve,
   so no row could ever show RED or GREEN. The same defect this tool exists to find, one level up. */
let checked = {};
try {
  const record = JSON.parse(readFileSync(join(root, 'ops/pin-audit-checked.json'), 'utf8'));
  checked = (record && record.entries) || {};
} catch { checked = {}; }

/* a test file can carry several proven mutations; the row shows the best of them */
function provenFor(file) {
  const hits = Object.values(checked).filter(e => e && e.test === file);
  return hits.length ? hits : null;
}

if (json) {
  console.log(JSON.stringify({
    files: files.length,
    assertions: all.length,
    copy_shaped: copy.length,
    property_shaped: all.length - copy.length,
    by_domain: copy.reduce((a, x) => (a[x.domain] = (a[x.domain] || 0) + 1, a), {}),
    checked: Object.keys(checked).length,
    top: ranked.slice(0, top).map(x => ({ file: x.file, line: x.line, kind: x.kind, domain: x.domain, score: x.score, checked: Boolean(provenFor(x.file)), pat: x.pat.slice(0, 160) })),
  }, null, 2));
} else {
  console.log(`pin audit: ${all.length} assertions in ${files.length} test files`);
  console.log(`  property-shaped (nothing to do): ${all.length - copy.length}`);
  console.log(`  copy-shaped (quote the code, may pass a bug): ${copy.length}`);
  console.log('  by domain: ' + Object.entries(copy.reduce((a, x) => (a[x.domain] = (a[x.domain] || 0) + 1, a), {})).map(([k, v]) => `${k} ${v}`).join(', '));
  console.log(`  mutation-checked so far: ${Object.keys(checked).length} of ${copy.length}`);
  console.log(`\n  top ${Math.min(top, ranked.length)} by what they protect:`);
  for (const x of ranked.slice(0, top)) {
    /* #1711 THE MARK WAS INVERTED AND COULD NOT RESOLVE. It read `checked[file:line].red`, and no entry in the record has a `red`
   field - the record stores `after: 'RED'` - so a row that matched would have printed "GREEN!" for a mutation that went red. Six
   of the nine keys carry no line number at all, so the join only ever worked for three and only until those lines moved. The
   record is keyed by what it proves: the test file, and the mutation. */
const proven = provenFor(x.file);
const mark = proven ? (proven.some(e => String(e.after || '').toUpperCase().startsWith('RED')) ? ' RED ' : ' GREEN!') : '     ';
    console.log(`  ${mark}${String(x.score).padStart(3)} ${x.domain.padEnd(11)} ${x.file}:${x.line}  ${x.kind.padEnd(8)} ${x.pat.slice(0, 110)}`);
  }
}
