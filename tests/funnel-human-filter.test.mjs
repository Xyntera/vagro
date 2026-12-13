/* #323 every funnel number we quoted tonight was mostly our own rig traffic, and the three "unmarked" arrivals in 24 hours
   were two QA accounts and one curl probe. The funnel doc now defines the human filter in one place and states the
   baseline, so a later reader cannot quote a rig as a player. This test fails on the build that shipped: the doc had no
   filter beyond test_marker and no baseline. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = readFileSync(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');

assert.ok(doc.includes('## Human filter (read this before any number)'), 'the filter has its own section');
assert.ok(doc.includes("AND p.name NOT ILIKE '% QA'"), 'QA accounts are excluded by name');
assert.ok(doc.includes("coalesce(p.ua,'') NOT ILIKE '%curl/%'"), 'scripted probes are excluded by user agent');
assert.ok(doc.includes("coalesce(p.ua,'') NOT ILIKE '%HeadlessChrome%'"), 'headless browsers are excluded');
assert.ok(doc.includes('**no human arrived**'), 'and the doc states the honest baseline rather than leaving it to memory');
assert.ok(doc.includes('**0 sessions, 0 arrivals, in the two hours and in the 24 hours'), 'the baseline is the human-filtered number, not the unfiltered one');
assert.ok(doc.includes('test_marker IS NULL` is not the same as "a person"'), 'the section says why the marker alone is not enough');
console.log('funnel human filter: ok');
