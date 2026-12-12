'use strict';
/* #244 the pickup slots are the only thing standing between a modified client and free points, and their safety rests on two
   invariants that nothing tested: a slot's id is its index in the array the client is served, and a collected slot is
   replaced in place with a future ready time. This module holds the slot construction so those invariants can be tested
   directly instead of inferred from a running server. */
function newSlot(id, now, delayMs, spotsCount, taken, roll = Math.random) {
  const n = Math.max(0, spotsCount | 0);
  let spot = n ? Math.floor(roll() * n) % n : 0;
  if (taken && taken.has(spot)) { // never assign a taken spot: pick uniformly among the free ones
    const free = [];
    for (let i = 0; i < n; i++) if (!taken.has(i)) free.push(i);
    if (free.length) spot = free[Math.floor(roll() * free.length) % free.length];
  }
  return { id, item: null, spot, ready: now + delayMs };
}

/* the array a player is served for one city: ids are indices, spots are unique, and the count never exceeds the spots */
function buildCitySlots(count, spotsCount, now, roll = Math.random, makeItem = () => null) {
  const n = Math.max(0, spotsCount | 0);
  const total = Math.min(count, n);
  const taken = new Set(), arr = [];
  for (let i = 0; i < total; i++) { const sl = newSlot(i, now, 0, n, taken, roll); sl.item = makeItem(); taken.add(sl.spot); arr.push(sl); }
  return arr;
}

/* #291 a brand new player must have something within a few steps, and every item must be a server slot. This variant
   fills the first slots from a caller-supplied list of spot indices (the ones nearest the spawn) before falling back to
   the same uniform random pick, keeping both invariants: id is the index, and no spot is used twice. */
function buildCitySlotsNear(count, spotsCount, now, near, roll = Math.random, makeItem = () => null) {
  const n = Math.max(0, spotsCount | 0);
  const total = Math.min(count, n);
  const taken = new Set(), arr = [];
  const first = Array.isArray(near) ? near : [];
  for (let i = 0; i < total; i++) {
    let spot = -1;
    for (const idx of first) { const k = idx | 0; if (k >= 0 && k < n && !taken.has(k)) { spot = k; break; } }
    if (spot < 0) { const sl = newSlot(i, now, 0, n, taken, roll); spot = sl.spot; }
    taken.add(spot);
    arr.push({ id: i, item: makeItem(), spot, ready: now });
  }
  return arr;
}

module.exports = { newSlot, buildCitySlots, buildCitySlotsNear };
