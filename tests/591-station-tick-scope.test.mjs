/* #591 the tick must not read a name that is not there.

   #590 replaced `const lift = 84 + barH + 8` with a `want` expression but left the yield branch below it reading `lift`.
   That threw a ReferenceError inside the tick every 500 ms, and the tick's own `catch { b.hidden = true; }` turned it into a
   silent one: the station pill was hidden at every station on the live build, with the pill's inline bottom still written
   correctly before the throw, so the DOM looked half-right. Nothing in the suite caught it because the pins check strings,
   not scope.

   These assertions are the cheap version of that: the slot expression is written once in each place it is needed, and the
   name the old code used is gone from the whole block.
   */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

function block() {
  const i = app.indexOf("b.id = 'hub-act'");
  assert.ok(i > 0, 'the station pill block exists');
  /* comments stripped: the fix's own comment quotes the name it removed, and a pin that matches prose fails for the wrong
     reason */
  return app.slice(i, app.indexOf("}, 500);", i) + 9).replace(/\/\*[\s\S]*?\*\//g, '');
}

test('the yield branch measures the pill slot itself instead of reading a name that is not defined', () => {
  const b = block();
  assert.ok(!/\blift\b/.test(b), 'no reference to `lift`, which #590 removed');
  assert.match(b, /const top = window\.innerHeight - \(84 \+ barH \+ 8\) - b\.offsetHeight;/, 'the yield branch computes the same slot the pill is written with');
  assert.match(b, /const want = barH > 0 \? \(84 \+ barH \+ 8\) \+ 'px' : '';/, 'and that is the same expression the pill is placed with');
});

test('every name the tick reads inside the hit branch is declared in that branch', () => {
  const b = block();
  const start = b.indexOf('if (hit) {');
  /* #594 the guard's text changed shape (it is two-sided now), so the window ends at the hide it performs rather than at a
     string that no longer exists - a test anchored to one spelling of a line stops checking anything the day it is reworded */
  const end = b.indexOf('}', b.indexOf('b.hidden = true;', start));
  const inner = b.slice(start, end);
  for (const name of ['rb', 'barH', 'want', 'fg', 'fgB', 'top', 'brand', 'brandB']) {
    const declared = new RegExp('(const|let) ' + name + '\\b').test(inner);
    assert.ok(declared, name + ' is declared inside the branch that uses it');
  }
});

test('the pill still hides when the world is not the hub, a panel is open, or the player is in transit', () => {
  const b = block();
  assert.match(b, /if \(state\.city !== 'elysiumhub' \|\| !player \|\| !worldData \|\| !worldData\.places \|\| state\.panel !== 'none' \|\| state\.transit\) \{ b\.hidden = true; \}/, 'the early hide is untouched');
});
