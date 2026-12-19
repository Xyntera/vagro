/* #1362 #1361 wrote the "greeting already given" mark inside syncFirstGoal, in a branch that needs the greeting to be on screen
   when the day closes. The goal most likely to close the day last - "Visit 2 cities" - completes during a crossing, when the
   pill is hidden and the render interval skips it, so the mark was skipped on exactly the path it existed for.

   The property: the mark is written where the fact is known, by the code that closes the day, and only for a returning
   player. It must not depend on what the pill happened to be showing. Fails on 1361. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the day closing writes the mark, and only for a returner */
const close = app.slice(app.indexOf('goalsOffered().every('), app.indexOf('goalsOffered().every(') + 1200);
assert.ok(/state\._returning\) state\._fgWelcomeDone = 1/.test(close), 'the all-done branch marks the greeting, for returners only');

/* the render no longer writes it, so a hidden pill cannot decide it */
const retire = app.slice(app.indexOf("el.dataset.welcome === '1'"), app.indexOf("el.dataset.welcome === '1'") + 200);
assert.ok(!/_fgWelcomeDone = 1/.test(retire), 'the pill only hides; it does not set the mark');

/* the paths that hide the pill without rendering are real: transit, the trail line and the collect step */
assert.ok(/if \(state\.stage !== 'play' \|\| state\.transit\) \{ el\.hidden = true; return; \}/.test(app), 'the transit guard exists, which is why the render cannot be the place');

/* and the mark still retires the greeting */
assert.ok(/if \(state\._fgWelcomeDone\) return null;/.test(app), 'a marked session is not greeted again');

/* the consequence of a session-long mark is written down where it happens */
assert.ok(/a tab left open across midnight gets no greeting for the new/.test(app), 'the long-lived-tab consequence is recorded');
