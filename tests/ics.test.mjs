import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIcs, icsEscape, icsUtc, icsFold, icsFileName, SHOW_MINUTES } from '../public/ics.js';

const lines = t => t.split('\r\n');

test('UTC time: Z suffix, zero padded, independent of the machine zone', () => {
  assert.equal(icsUtc(Date.UTC(2026, 0, 5, 3, 4, 5)), '20260105T030405Z');
  assert.equal(icsUtc('2026-12-31T23:59:59Z'), '20261231T235959Z');
  assert.throws(() => icsUtc(NaN), RangeError);
});

test('escaping: backslash, semicolon, comma and newlines', () => {
  assert.equal(icsEscape('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  assert.equal(icsEscape(null), '');
});

test('folding: lines over 75 octets are split, each part within 75, and unfolding restores the text', () => {
  const long = 'SUMMARY:' + 'x'.repeat(200);
  const folded = icsFold(long).split('\r\n');
  assert.ok(folded.length > 2);
  const enc = new TextEncoder();
  for (const l of folded) assert.ok(enc.encode(l).length <= 75, l.length);
  assert.ok(folded.slice(1).every(l => l.startsWith(' ')));
  assert.equal(folded.map((l, i) => i ? l.slice(1) : l).join(''), long);
  assert.equal(icsFold('short'), 'short');
});

test('folding never splits a multi-byte character', () => {
  const t = 'SUMMARY:' + 'é€😀'.repeat(40);
  const parts = icsFold(t).split('\r\n');
  assert.equal(parts.map((l, i) => i ? l.slice(1) : l).join(''), t);
  const enc = new TextEncoder(); for (const l of parts) assert.ok(enc.encode(l).length <= 75);
});

test('buildIcs: required fields, CRLF, UTC start, 30 minute default end', () => {
  const t = buildIcs({ id: 'ev1', title: 'Open stage, late', city: 'Lisbon', startsAt: '2026-12-08T18:30:00.000Z', now: Date.UTC(2026, 11, 7, 12, 0, 0) });
  const L = lines(t);
  assert.equal(L[0], 'BEGIN:VCALENDAR'); assert.equal(L.at(-2), 'END:VCALENDAR'); assert.equal(L.at(-1), '');
  assert.ok(L.includes('BEGIN:VEVENT') && L.includes('END:VEVENT'));
  assert.ok(L.includes('DTSTART:20261208T183000Z'));
  assert.ok(L.includes('DTEND:20261208T190000Z'));
  assert.ok(L.includes('DTSTAMP:20261207T120000Z'));
  assert.ok(L.includes('SUMMARY:Open stage\\, late'));
  assert.ok(L.includes('LOCATION:Lisbon'));
  assert.ok(L.includes('UID:ev1@vagro'));
  assert.ok(!/\n/.test(t.replace(/\r\n/g, '')), 'no bare newlines');
  assert.equal(SHOW_MINUTES, 30);
});

test('buildIcs: uses a real end time, ignores an end before the start, rejects a bad start', () => {
  assert.ok(lines(buildIcs({ id: 'a', title: 't', city: 'c', startsAt: 0, endsAt: 3600000, now: 0 })).includes('DTEND:19700101T010000Z'));
  assert.ok(lines(buildIcs({ id: 'a', title: 't', city: 'c', startsAt: 3600000, endsAt: 0, now: 0 })).includes('DTEND:19700101T013000Z'));
  assert.throws(() => buildIcs({ id: 'a', title: 't', city: 'c', startsAt: 'nope' }), RangeError);
});

test('file name is simple and safe', () => {
  assert.equal(icsFileName('São Paulo', 'Open stage'), 'vagro-s-o-paulo-open-stage.ics');
  assert.equal(icsFileName('', ''), 'vagro-show-show.ics');
});

test('ics.js is client only: no network or storage', () => {
  const src = readFileSync(new URL('../public/ics.js', import.meta.url), 'utf8');
  for (const w of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'localStorage', 'sessionStorage']) assert.equal(src.includes(w), false, w);
});
