/* #317 the corner place label repeated the city name the top bar already shows ("VAGRO · Elysium Hub" above, "Elysium Hub"
   in the corner). #398 wrote the rule but it only ran on the frame the city name was written, which is before the top bar
   has its text, so the comparison failed once and the duplicate stayed for the whole session. The check now re-runs whenever
   either side is set, keeps the label for a crossing and for a real district. Fails on the build that shipped: there is no
   re-check and the one inline comparison is all there is. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.ok(app.includes('function syncDistrictTag() {'), 'the duplicate check is a function that can run more than once');
assert.ok(app.includes('if (state.transit) return;'), 'a crossing keeps its label: it names where you are going, not where you are');
assert.ok(app.includes("const a = (dt.textContent || '').trim(), b = (bc.textContent || '').trim();"), 'it compares the label text with the top bar text');
assert.ok(app.includes('if (a && b && a === b) tag.hidden = true;'), 'and hides the label only when they are the same words');
/* it runs where the top bar's city is written */
assert.ok(app.includes("$('brand-city').textContent = brandCityName(id); syncDistrictTag();"), 'the check runs after the top bar is written');
assert.ok(app.includes("if (_b) _b.textContent = brandCityName(id); if (_b) syncDistrictTag();"), 'and it runs with the early write too, so the label never sits beside a brand naming another city (#525)');
/* and where the corner label's own text is written */
assert.ok(/\$\('dt-en'\)\.textContent = state\.transit \?/.test(app) && /syncDistrictTag\(\); \} \/\/ 150: crossing label replaces the city tag mid-transit/.test(app), 'and after the corner label is written');
assert.ok(app.split('syncDistrictTag()').length - 1 >= 3, 'both writers call it');
/* the 520px compound names (Bogota - La Candelaria, Lagos - Lagos Island) show only the tail in the top bar, so the corner
   label is longer than it and must keep its slot: the rule is equality of the two strings, never a prefix or suffix match */
assert.ok(app.includes('if (a && b && a === b) tag.hidden = true;'), 'only an exact match is suppressed');
assert.ok(!/startsWith\(b\)|endsWith\(b\)|includes\(b\)/.test(app.slice(app.indexOf('function syncDistrictTag()'), app.indexOf('function syncDistrictTag()')+900)), 'no prefix or suffix matching, so a longer corner name keeps its label');
console.log('district duplicate: ok');
