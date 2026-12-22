#!/usr/bin/env node
/* A number in a sentence must be a number an output block already produced.

   WHY. ops/INCIDENTS.md was corrected seven times, and every round was the same defect: a sentence describing what the mechanism
   does, written from memory of what it does, disagreeing with the mechanism. Prose cannot be regenerated, so the fix was
   structural - each claim is a query, its pasted output, and at most one sentence - and this is the part that keeps it that way
   without a person re-reading the file.

   WHAT COUNTS AS SOURCING. Only an OUTPUT block: a fenced block that is not a ```sql query. A number inside the SQL text of a
   query does not source anything, or a hardcoded literal in a query would satisfy a prose number with no output behind it.

   WHAT IS SKIPPED, and why each one is not a claim: issue and PR numbers (`#808`), `file.js:123` references, headings, and full
   ISO timestamps with an offset. Everything else must appear in an output block above it.

   Usage: node ops/check-prose-numbers.mjs ops/INCIDENTS.md [more.md ...]
   Exit 0 when every prose number is sourced, 1 with one line per unsourced number otherwise. */
import { readFileSync } from 'node:fs';

const NUMBER = /\b\d[\d,]*(?:\.\d+)?%?/g;

const stripNonClaims = (line) => line
  .replace(/`[^`]*`/g, '')                       /* code spans are names, not claims */
  .replace(/#\d+/g, '')                          /* issue and PR numbers */
  .replace(/\b[\w./-]+\.(?:js|mjs|json|md|sh):\d+/g, '') /* file:line references */
  .replace(/\b\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})/g, '') /* timestamps are values, not figures */
  .replace(/^\s*#{1,6}\s.*$/, '');               /* headings */

export function check(text) {
  const problems = [];
  const sourced = new Set();
  let fence = null;
  text.split('\n').forEach((line, i) => {
    const at = i + 1;
    if (line.startsWith('```')) {
      if (fence === null) { fence = line.slice(3).trim(); return; }
      fence = null;
      return;
    }
    if (fence !== null) {
      /* a sql block is the query, not the evidence. only output blocks source a number. */
      if (fence === 'sql') return;
      for (const m of line.match(NUMBER) || []) sourced.add(m.replace(/[,%]/g, ''));
      return;
    }
    for (const m of stripNonClaims(line).match(NUMBER) || []) {
      const n = m.replace(/[,%]/g, '');
      if (!sourced.has(n)) problems.push({ line: at, number: m, text: line.trim().slice(0, 100) });
    }
  });
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error('usage: node ops/check-prose-numbers.mjs <file.md> ...'); process.exit(2); }
  let bad = 0;
  for (const f of files) {
    for (const p of check(readFileSync(f, 'utf8'))) {
      bad++;
      console.error(`${f}:${p.line}: ${p.number} has no output block above it - ${p.text}`);
    }
  }
  if (bad) { console.error(`${bad} unsourced number(s)`); process.exit(1); }
  console.log(`prose numbers: every figure in ${files.join(', ')} is the output of a block above it`);
}
