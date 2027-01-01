/* #1598 A MISSING FIELD IN /api/season MUST NOT TAKE OUT FOUR SECTIONS AND SAY NOTHING.
   The loader read d.founders.claimed first. A record with no `founders` object threw a TypeError, the block's own
   `.catch(function () {})` swallowed it, and the leaderboard, the founders panel, the drop city and the badge count all
   stopped rendering while the page looked merely quiet. A record with cap but no claimed put "undefined founders so far" in
   the hero. This pin runs the page's own loader against stubbed responses - a full record, a record with no founders at all,
   and a record with cap but no claimed - and asserts what the DOM ends up with in each case. It asserts behaviour, not the
   shape of the guard, so a rewrite that keeps the rules still passes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');
const at = html.indexOf("fetch('/api/season')");
assert.ok(at > 0, 'the page still loads the season record');
const start = html.lastIndexOf('function load()', at);
/* the slice runs to the line that calls the loader, so it covers the whole function including its closing brace and works on
   the OLD code too - a marker that only exists in the fixed version would fail the extraction instead of the behaviour, which
   is the trap this whole night has been about */
const afterLoad = html.indexOf('load(); setInterval(load, 60000);', at);
assert.ok(afterLoad > start, 'the loader is defined before it is called');
const block = html.slice(start, afterLoad);

function node(id) {
  return { id, textContent: '', innerHTML: '', hidden: false, style: {}, className: '' };
}

function run(record) {
  const els = {};
  const document = { getElementById: id => (els[id] = els[id] || node(id)) };
  /* the markup ships the row hidden; the loader reveals it. Seeding it here is what makes "was it revealed" a question the
     stub can answer at all - the first version of this pin only read the count's text and never looked at the row, so moving
     the reveal above the guard left a record with no founders showing "founders so far" and an empty number, suite green. */
  els['st-f-row'] = node('st-f-row'); els['st-f-row'].style.display = 'none';
  const clock = { sync() { } };
  const esc = s => String(s);
  const errors = [];
  const console_ = { error: (...a) => errors.push(a) };
  const fetch = async () => ({ json: async () => record });
  // eslint-disable-next-line no-new-func
  const load = new Function('document', 'clock', 'esc', 'fetch', 'console', block + '; return load;')(document, clock, esc, fetch, console_);
  load();
  return { els, errors, promise: new Promise(r => setTimeout(r, 20)).then(() => ({ els, errors })) };
}

const full = {
  season: 'Season 1', top: [{ rank: 1, name: 'Gg', points: 1850 }],
  founders: { claimed: 124, held: 132, left: 868, highest: 424, cap: 1000 },
  drop: { cityName: 'Moscow', reward: 100, endsAt: Date.now() + 3600e3, claimed: 0 },
};

test('a full record fills everything', async () => {
  const { els, errors } = await run(full).promise;
  assert.equal(els['st-f'].textContent, 124, 'the hero count is the number, not undefined');
  assert.equal(els['st-f-row'].style.display, '', 'and the row carrying it is revealed');
  assert.equal(els['founders-n'].textContent, '124 / 1000');
  assert.equal(els['drop-city'].textContent, 'Moscow');
  assert.match(els['season-top'].innerHTML, /Gg/, 'the leaderboard renders');
  assert.equal(errors.length, 0, 'and nothing is logged');
});

test('a record with no founders renders the rest and leaves the count absent', async () => {
  const rec = JSON.parse(JSON.stringify(full)); delete rec.founders;
  const { els, errors } = await run(rec).promise;
  assert.equal((els['st-f'] || {}).textContent || '', '', 'no number is invented for the hero');
  assert.equal(els['st-f-row'].style.display, 'none', 'and the row is NOT revealed: an empty "founders so far" is the same defect as a dash');
  assert.equal((els['founders-n'] || {}).textContent || '', '', 'and none in the panel');
  assert.match(els['season-top'].innerHTML, /Gg/, 'the leaderboard still renders without a founders object');
  assert.equal(els['drop-city'].textContent, 'Moscow', 'and so does the drop city');
  assert.equal(errors.length, 0, 'a missing section is not an error: the record was readable');
});

test('a founders object with cap but no claimed does not print undefined', async () => {
  const rec = JSON.parse(JSON.stringify(full)); delete rec.founders.claimed;
  const { els } = await run(rec).promise;
  assert.ok(!/undefined/.test((els['st-f'] || {}).textContent || ''), 'the hero never prints undefined');
  assert.equal(els['st-f-row'].style.display, 'none', 'and the row stays hidden when the count is not a number');
  assert.ok(!/undefined/.test((els['founders-n'] || {}).textContent || ''), 'nor does the panel');
});

test('a throw in the loader is logged, not swallowed', async () => {
  const rec = { get founders() { throw new TypeError('shape changed'); } };
  const { errors } = await run(rec).promise;
  assert.equal(errors.length, 1, 'a TypeError is reported once');
  assert.ok(/shape changed/.test(String(errors[0][1])), 'and carries the reason');
});
