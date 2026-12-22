/* #1427 THE GREEN LINE HID ITS OWN QUALIFIER.

   Every gate run on 22-23 Dec printed "GATE GREEN for <sha>" with "suite ... skipped=3 VERDICT=INCOMPLETE" on the line above it,
   and the green is the line a person quotes. The suite was honest; the summary word was not.

   A red here means one of two things, and the second is the common one: the GREEN line stopped carrying its skip count, OR
   suite.sh stopped distinguishing a skipped run from a clean one. Read which assertion failed before assuming the gate broke.

   This is a source check, not a run: the gate takes ~90 s and a test cannot own that. What it can own is that the printed line
   is built from the skip count the suite reported, rather than a constant. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const gate = readFileSync(new URL('../ops/deploy/deploy-pr.sh', import.meta.url), 'utf8');
const suite = readFileSync(new URL('../ops/deploy/suite.sh', import.meta.url), 'utf8');

const green = gate.split('\n').find(l => /echo "GATE GREEN for/.test(l));
assert.ok(green, 'the gate still prints a green line');
assert.match(green, /skipped\)/, 'the green line names the skip count: ' + green.trim());
assert.match(green, /\$SKIPS/, 'and it is a value, not a word: ' + green.trim());

/* THE LAST ASSIGNMENT IS THE ONE THAT RUNS - with one limit worth stating: this reads the last MATCHING LINE, which is the last
   one the shell reaches only while there is exactly one. A full duplicate of the `SKIPS=` line appended below the real one (at top
   level, or indented inside a function that never runs) is what this test reads, and a function that never runs is not what the
   shell runs. The guard closes the realistic case - someone editing the line - not every way a string can appear in a script. */
const skipsLines = gate.split('\n').filter(l => /^\s*SKIPS=/.test(l));
assert.ok(skipsLines.length >= 1, 'the gate assigns SKIPS');
const extract = skipsLines[skipsLines.length - 1];
assert.ok(extract, 'the count is taken from the suite line the gate just printed');
assert.match(extract, /SUITELINE/, 'from the suite line, not from a constant: ' + extract.trim());
assert.match(extract, /skipped=/, 'and it reads the skipped= field: ' + extract.trim());

/* THE FALLBACK IS PART OF THE FEATURE. `?` is the only value that reads as "nobody looked"; `0` reads as "checked, none
   skipped". The first version of this test asserted the line carried a count and that the count came from the suite line, and
   both stayed green when the fallback changed to `0` - the test could see the feature and not the word that keeps it honest. */
assert.match(extract, /SKIPS:-\?/, 'an unparseable suite line falls back to ? : ' + extract.trim());
assert.ok(!/\$\{SKIPS:-0\}/.test(extract), 'and never to 0, which would claim the gate checked and found none: ' + extract.trim());

/* the suite is the half that can tell the difference at all: skips without --allow-skips are a non-zero exit */
assert.match(suite, /VERDICT=INCOMPLETE/, 'suite.sh still reports a skipped run as INCOMPLETE');
const incomplete = suite.split('\n').filter(l => /VERDICT=INCOMPLETE/.test(l));
assert.ok(incomplete.length >= 2, 'both the refused and the allowed skip path say INCOMPLETE: ' + incomplete.length + ' line(s)');
console.log('gate green carries skips: ok');
