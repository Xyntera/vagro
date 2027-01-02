/* #1707 A BOOT THAT HAPPENED HAS TO SAY SO.

   The twelve-second timer sends `no-boot` when nothing started. That is one side of a line, and on its own it is ambiguous in the
   direction that matters: a phone that executed the bundle at fourteen seconds is recorded as a page that failed to boot, so a
   slow phone and a broken one look identical in the one instrument the iPhone question depends on.

   The module now sends `booted` with how long after navigation it ran. Read together: no-boot plus booted is slow, no-boot with
   no booted is a bundle that never executed, and booted with no session row is a bundle that ran and a world that never got
   going - the shape an iOS failure would take.

   This runs the real inline beacon out of the page, the same way tests/1660 does, and then checks the module's own call. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../ops/FUNNEL-WORTH-READING.md', import.meta.url), 'utf8');

function beaconSource() {
  const start = html.indexOf('/* #1660 THE BOOT BEACON');
  assert.ok(start > -1, 'the beacon is in the page');
  const open = html.lastIndexOf('<script>', start) + '<script>'.length;
  return html.slice(open, html.indexOf('</script>', start));
}

test('the beacon it claims to run is a script that parses', () => {
  /* #1711 THE REVIEWER WRAPPED THE VISIT MINT IN `if (0) {` AND THIS FILE STAYED GREEN. Every assertion here was a regex over source
     text, so a beacon that does not parse - which is a page that reports nothing, ever - read as a working instrument. Parsing it
     costs nothing and needs no DOM. */
  const src = beaconSource();
  assert.doesNotThrow(() => new Function(src), 'the inline beacon is valid JavaScript');
});

test('the module reports that it ran, with the time it took to get there', () => {
  const call = app.split('\n').find(l => l.includes("__vagroBootBeacon('booted'"));
  assert.ok(call, 'the module sends a booted beacon');
  assert.match(call, /performance\.now/, 'and says how long after navigation it ran, which is what tells a slow page from a broken one');
  /* it has to be after __vagroStarted is set, or the twelve-second timer could still fire a no-boot for a page that booted */
  assert.ok(app.indexOf('__vagroStarted = true') < app.indexOf("__vagroBootBeacon('booted'"), 'and it is sent once the page counts as started');
});

test('the beacon it calls is the page one, and it sends a kind the table can read', () => {
  const src = beaconSource();
  assert.ok(/window\.__vagroBootBeacon\s*=\s*send/.test(src), 'the page publishes the sender the module calls');
  assert.ok(/var body = JSON\.stringify\(\{ kind: kind,/.test(src), 'and the sender posts the kind with the user agent');
});

test('the reading is written down, because a beacon nobody can read in pairs is noise', () => {
  assert.match(doc, /`no-boot`\s*\n?\s*with a later `booted`/, 'the page says no-boot plus booted is a slow page');
  assert.match(doc, /`booted` with no `funnel_sessions` row is a bundle that ran and a world that never got going/, 'and names the shape an iPhone failure would take');
});

test('the visit id exists before anything can fail, so the rows can be read in pairs', () => {
  /* #1708 the id used to be minted when the card appeared - after the module runs - so a booted row carried a null visit id and
     could not be tied to the card view it belongs to. The beacon mints it first; the card reuses what is stored. */
  const src = beaconSource();
  assert.match(src, /sessionStorage\.setItem\('lk\.visit'/, 'the beacon mints the visit id');
  assert.ok(src.indexOf("sessionStorage.setItem('lk.visit'") < src.indexOf('window.__vagroBootBeacon = send'),
    'before the sender is published, so every beacon can carry it');
  assert.match(html, /sessionStorage\.getItem\('lk\.visit'\) \|\| ''/, 'and the card reads the stored id rather than minting a second');
});
