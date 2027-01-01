/* #1629 THE HERO LINE SAYS WHAT A FOUNDER PLACE IS, NOT HOW CLOSE WE ARE TO SOMETHING.

   "125 founders so far" read as a milestone and as a door at once. The cap is 1000, so a reader who subtracts finds 875 places
   still open: the scarcity the old line implied was never there, and leaning on it would read as a lie to anyone who did the
   subtraction. What is worth saying is the mechanic - a number taken out of a total - so the line reads
   "125 of 1,000 founders". The shorter phrasing is not a style choice: the long one pushed "$0 TO PLAY" onto a second row at
   390, which made the stat row two-and-one and left the third thing it exists to say hanging off the end.

   The rule these pins hold: the count and the cap come from the same record the founder number is issued from, so the line
   cannot drift from the passport, and neither is written as a literal in the markup. A literal 1,000 would pass every visual
   check today and be wrong the day the cap moves. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');

test('the hero states a count out of a total', () => {
  const row = html.match(/<div id="st-f-row"[^>]*>.*?<\/div>/);
  assert.ok(row, 'the founder stat row exists');
  assert.match(row[0], /id="st-f-lbl"/, 'the label has its own id so the filler can write it');
  assert.doesNotMatch(row[0], /founders so far/, 'the milestone phrasing is gone from the markup');
});

test('the total is read from the record, never written as a literal', () => {
  const filler = html.slice(html.indexOf("var F = d && d.founders"), html.indexOf("var D = d && d.drop"));
  assert.match(filler, /var c = d\.founders\.claimed, cap = d\.founders\.cap/, 'the count and the cap are read together');
  assert.match(filler, /st-f-lbl'\); if \(sl\) sl\.textContent = 'of ' \+ cap\.toLocaleString\('en-US'\) \+ ' founders'/, 'the label is built from that cap');
  /* the comment above the line names the long phrasing on purpose - a comment that DESCRIBES the old copy is not the old copy
     (#1424g), so the check reads the assignment and not the block around it */
  const assign = filler.split('\n').find(l => l.includes('sl.textContent')) || '';
  assert.doesNotMatch(assign, /places taken/, 'and it stays short enough for the phone: the long phrasing wrapped the third stat');
  assert.doesNotMatch(filler, /'of 1,000|'of 1000/, 'and not from a literal the cap could drift away from');
});

test('the line only appears when both numbers are real', () => {
  const filler = html.slice(html.indexOf("var F = d && d.founders"), html.indexOf("var D = d && d.drop"));
  const guard = filler.indexOf("typeof F.claimed === 'number' && typeof F.cap === 'number'");
  const reveal = filler.indexOf("sfr.style.display = ''");
  assert.ok(guard > 0 && reveal > guard, 'the reveal sits behind the guard that both numbers are numbers');
});
