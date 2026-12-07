import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The football practice mode (incl. the goalkeeper) is client-only: no network APIs, no storage, no reward or score hooks.
const src = readFileSync(new URL('../public/football.js', import.meta.url), 'utf8');

test('football.js makes no network calls and writes no storage', () => {
  for (const word of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'EventSource', 'localStorage', 'sessionStorage', 'indexedDB', 'import(']) {
    assert.equal(src.includes(word), false, 'football.js must not use ' + word);
  }
});

test('goalkeeper mode does not call the goal reward hook', () => {
  const keeperBranch = src.slice(src.indexOf('if(keeperOn){'), src.indexOf('}else{tally++'));
  assert.ok(keeperBranch.length > 20);
  assert.equal(keeperBranch.includes('onGoal'), false);
});
