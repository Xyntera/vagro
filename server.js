const { sslFor, describeSsl, tlsMode } = require('./pg-ssl.js'); /* #1435 the database connection's TLS settings, in one place */
const { isReturn } = require('./return-gap.js'); /* #1431 the return rule, in one place so it cannot drift from its test */
const { suspectReason, automationReason } = require('./join-suspect.js');
const { flagForView, flagForDwell, NO_INTERACTION_MS } = require('./join-view-flag.js'); /* #1693 a card view is not a person */
const { referrerOf } = require('./join-referrer.js');
const { isLocalHost, dbHostsOf } = require('./db-host.js'); /* #601 one definition of this machine, shared with the suite's socket guard */
/* #1424zh THESE TWO LOAD BEFORE THE PROCESS HANDLERS BELOW, and that is the point of their position: with the handlers installed
   first, a missing file or a syntax error in either one is caught by uncaughtException, logged, and then the event loop empties -
   the process exits 0, Heroku reads a clean exit as a normal stop, and the dyno cycles quietly instead of failing a release. A
   module that cannot load must look like a failed deploy, so it loads before anything can catch it. */
const { createPresence } = require('./presence'); /* #1424y the count's bound, its floor and its age, in one place a test can drive */
const { dbErrorCode, isStorageDown, STORAGE_DOWN_MESSAGE } = require('./db-error-code');
const { createRequestErrorReporter } = require('./request-error');
/* #1424zg a failure on /api/health is a code, never the driver's message */
const { str, describe } = require('./safe-read'); /* every read of an unknown object's message, name or code goes through one guarded reader */
const { pruneOnce } = require('./prune'); /* #1424zh the retention rule for the instrumentation tables: dry run unless PRUNE=1 */
const { rigSplitSql, rigSplitView } = require('./rig-split');
const { arrivalStateView, ARRIVAL_STATE_SQL } = require('./arrival-state'); /* what a session row is evidence of: played, booted-and-still, unknown */ /* #1450 the rows the rig exclusion removes, said out loud */
const { probeStorage, healthStatus } = require('./health-db'); /* #1449 a bounded database probe, so health answers when the database does not */
const { makeQueryAccessor } = require('./query-accessor'); /* #1445 one definition of the accessor, so the test can call the shipped one instead of a copy */
const { snapshotOnce } = require('./backup'); /* #1443 a restorable copy of the whole database, taken before every sweep and kept in it */
/**
 * Vagro - a multiplayer world on X Layer (UI + API in one app).
 * Serves the game from ./public and the JSON API under /api.
 * Storage: Heroku Postgres when DATABASE_URL is set (durable), otherwise a
 * local JSON file (development only - Heroku dyno disks are ephemeral).
 * No code or data from the original site. Storage starts empty.
 */
'use strict';

// Strong-engine pass 2 (Dec 4): a game server must not die on a stray async fault.
// Routes and intervals are individually wrapped; these are the last-resort net so one
// bad rejection can never drop every connected player with a dyno restart.
/* THE TWO HANDLERS ABOVE RUN BEFORE ANY require, so they cannot call safe-read: a module that fails to load is exactly the case they
   exist to report, and requiring one here would make that failure their failure. This is the same rule, inline and dependency-free:
   read the property, and if the read itself throws, say so instead of throwing again from inside the handler. */
function describeEarly(e) {
  for (const prop of ['stack', 'message', 'name']) {
    try { const v = e && e[prop]; if (typeof v === 'string' && v) return v; } catch { /* a hostile property is not a reason to lose the report */ }
  }
  try { return typeof e === 'string' ? e : 'an error with nothing readable on it'; } catch { return 'an error with nothing readable on it'; }
}
process.on('unhandledRejection', (err) => { console.error('unhandledRejection:', describeEarly(err)); });
process.on('uncaughtException', (err) => { console.error('uncaughtException:', describeEarly(err)); });

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { newSlot: slotNewSlot, buildCitySlots: slotBuild, buildCitySlotsNear: slotBuildNear } = require('./pickup-slots'); /* #244 slot invariants, testable */
const backupState = { runs: 0, failures: 0, lastOkAt: null, lastError: null, bytes: null }; /* #1443 whether today's restorable copy exists, which is the one thing an operator needs after a bad delete */
const pruneState = { runs: 0, failures: 0, lastOkAt: null, lastError: null, degraded: null }; /* #1443 degraded: the last run counted but deleted nothing because there was no snapshot of the day */ /* #1441 a scheduled path that fails is unreadable on this app without it: there is no log drain */
const sweepState = { runs: 0, failures: 0, lastOkAt: null, lastError: null }; /* #1441 a silent sweep is how ten days went by: the outcome is readable from /api/health because this app has no log drain */
const BUILD_INFO = require('./build-info.js').readBuild();
const MERGE_AUDIT = require('./build-info.js').readMergeAudit(); /* #1467 merges that shipped without a green suite, derived from commits */ /* #1458 what is deployed, readable from the health body by anyone */
const { pruneNote } = require('./health-notes.js');
const { ipHash } = require('./ip-hash.js'); /* #1459 the network a player joined from, as a salted hash and never as an address */
/* #1464 a share view that fails to count is counted itself: a schema regression that dropped the column would silently zero
   both counters forever, and a zero nobody can tell is broken reads as a real zero. Same shape as ipHashWrites. */
const shareViewWrites = { ok: 0, failed: 0 };
const ipHashWrites = { ok: 0, failed: 0, noSalt: 0 }; /* #1462 noSalt is its own count: a missing salt is not a database failure, and a
   reader of {ok:0, failed:0} could not otherwise tell whether anything was even attempted */ /* #1459 joins whose network was recorded, and joins where it was not - a silent catch is an
   absence-of-evidence generator, and absence of evidence is the thing this build keeps being wrong about */
/* #1459 THE SAME FOR THE REFUSAL RECORD. `recordJoinRefusal(...).catch(() => {})` makes "nothing was refused" and "the write failed"
   the same observation. The in-memory counters above it say a refusal happened; this says whether the row landed. Two independent
   records of one event is the only way to tell a quiet table from a broken write. */
const joinRefusalWrites = { ok: 0, failed: 0 };
/* #1469 THE SAME FOR THE FUNNEL MARKS, and for a sharper reason: the collect and the ping both wrapped the markProgress call in a
   `try/catch` with a comment saying a measurement must never fail a request. A try/catch cannot see a promise, so the comment was the
   only thing enforcing it - a rejected write went past the catch to the process handler, which printed an error with no route, no
   mark and no player in it, and the funnel lost an event with nothing that said so. Held, counted both ways, and on the health body
   because this app has no log drain. */
/* #1571c A SWALLOWED WRITE IS A SILENT DEFECT. On 31 Dec the funnel's collected write threw "column does not exist" on every ping
   for twelve minutes and nothing anywhere said so: the promise's catch discarded the error, and the only symptom was a count that
   stopped moving. The step writes already counted their failures; the mark path did not. This counts them, keeps the last error
   and its time, and the health endpoint publishes it, so the next schema mismatch announces itself in minutes rather than waiting
   for someone to think of the right question to ask the database. */
const funnelWrites = { ok: 0, failed: 0, lastError: null, lastErrorAt: null };
/* #1660 THE BOOT BEACON. An iPhone that fails before the bundle runs writes no session row, so the largest question in the
   product - can iOS Safari boot this at all - had no number that could answer it. These count the beacons; the row in
   boot_beacons is the evidence. */
const bootBeaconWrites = { ok: 0, failed: 0, lastError: null };
const bootBeaconBucket = new Map();
/* #1668 THE LOAD SPLIT, REBUILT RATHER THAN STORED. It arrives from a browser, so every field is checked and clamped here: a
   label cut to 24 characters, a time to the same 10-minute ceiling the load itself uses, a count to a number a build cannot
   exceed. Anything that does not fit is dropped rather than repaired into a lie, and a split that is not an object at all comes
   back null, which stores the sample with the split empty and the load number intact. The whole thing is also capped by its
   serialised length, because the one thing this column must never do is make the funnel write fail. */
/* #1674 the one bound the frame sample has, named here so a test can read it beside the loop's own drop instead of trusting a
   comment. The loop records only intervals under 2000 ms; this is that number, and the two must not drift apart again. */
const FRAME_MS_CAP = 2000;
/* #1677 the phases a frame split may name, and the reason this list exists: a share column whose keys come from the browser means
   whatever the browser decides. Unknown keys are dropped; the five that remain always sum to 1000 per-mille or are not stored. */
const FRAME_PHASES = ['start', 'update', 'camera', 'hud', 'render'];
function sanitiseFrameSplit(raw) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out = {}; let total = 0;
    for (const k of FRAME_PHASES) {
      const v = Math.round(Number(raw[k]));
      if (!Number.isFinite(v) || v < 0 || v > 1000) return null; /* a split that does not fit is not repaired into one that does */
      out[k] = v; total += v;
    }
    return total === 1000 ? out : null;
  } catch (e) { return null; }
}
const BOOT_STAGES = new Set((() => { try { return require('./public/boot-stages.json').stages || []; } catch (e) { return []; } })());
function sanitiseLoadSplit(raw) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    /* #1672 A LABEL'S LENGTH WAS BOUNDED AND ITS VOCABULARY WAS NOT, so a browser could write any string into the stage column
       and a reader would read it as a stage. FUNNEL.md names the stages, so the thing that builds the column enforces them: a
       label that is not in public/boot-stages.json is dropped, and the doc and the code share the one list.
       A TIME THAT IS NOT A TIME IS DROPPED, NOT REPAIRED: the old code rounded junk to 0, which reads as "this stage happened at
       the very start" - a value the player's device never measured, stored as if it had. The split is only dropped whole when it
       is not an object at all or carries no valid mark, which is what FUNNEL.md says. A counter that is not a number is null, so
       a row says "not reported" instead of claiming zero. */
    const count = (v, cap) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? Math.min(cap, n) : null; };
    const marks = [];
    if (Array.isArray(raw.marks)) {
      for (const m of raw.marks.slice(0, 24)) {
        const p = String((m && m.p) || '').slice(0, 24);
        if (!BOOT_STAGES.has(p)) continue;
        const at = Math.round(Number(m && m.at));
        if (!Number.isFinite(at) || at < 0 || at > 600000) continue;
        marks.push({ p, at });
      }
    }
    if (!marks.length) return null;
    return { marks, frames: count(raw.frames, 100000), frameMs: count(raw.frameMs, 600000), tasks: count(raw.tasks, 100000), taskMs: count(raw.taskMs, 600000), assets: count(raw.assets, 100000), assetBytes: count(raw.assetBytes, 60000000) };
  } catch (e) { return null; }
}
const funnelWrite = (p, what) => p.then(() => { funnelWrites.ok++; }).catch((err) => {
  funnelWrites.failed++; funnelWrites.lastError = what + ': ' + String(describe(err)).slice(0, 160);
  funnelWrites.lastErrorAt = new Date().toISOString();
  if (funnelWrites.failed % 100 === 1) console.log('[funnel] ' + funnelWrites.lastError);
});
let qaNamedCache = { at: 0, n: null }; /* #448 ten-minute cache for the unmarked-QA count on /api/health */
const { recordCollectTotals } = require('./collect-totals');
const { createLegacyCounter } = require('./legacy-collects'); /* #243 who is using the legacy collect path, bounded, counts only */ /* #240 a paid collect never fails on a total */ /* #449 test-account marker: who counts as a test, and under what name */
const Ludo = require('./ludo');
const Echo = require('./echo');
const { visitStreak, keptDay, dayOf, goalDayKept } = require('./streak');
const Freeze = require('./freeze');
const Events = require('./events');
const Safety = require('./safety');

const SOCIAL = process.env.SOCIAL === '1';
const PAIR_VOICE = SOCIAL && process.env.SOCIAL_PAIR_VOICE === '1'; // 1:1 voice rooms are a separate switch: text DMs/blocks/reports (SOCIAL=1) never open them // blocks/reports/DMs: default OFF, endpoints 404 and no DDL when off
const PORT = process.env.PORT || 8787;
let rpcInflight = 0;
const RPC_MAX_BODY = 1048576, RPC_MAX_INFLIGHT = 8;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

/* Dec 1 user request: the join pick is a home COUNTRY, not a Kerala district. players.district now
   stores a country id; legacy Kerala-district rows in the districts table no longer match any id
   here and simply stop being listed. Same [id, name, local] triple shape as before. */
const DISTRICTS = ['Argentina', 'Australia', 'Brazil', 'Canada', 'China', 'Colombia', 'Egypt', 'France', 'Germany', 'Greece', 'Hong Kong', 'India', 'Indonesia', 'Italy', 'Japan', 'Kenya', 'Malaysia', 'Mexico', 'Morocco', 'Netherlands', 'New Zealand', 'Nigeria', 'Peru', 'Portugal', 'Russia', 'Singapore', 'South Africa', 'South Korea', 'Spain', 'Sweden', 'Thailand', 'Turkey', 'UAE', 'UK', 'USA']
  .map(n => [n.toLowerCase().replace(/[^a-z0-9]+/g, ''), n, '']);
/* #1503 the default city is CITIES[0] - kerala - and its offset is the fallback for a join that sends no usable `tz`. A number here
   rather than a city-to-offset table on purpose: the table was ruled out because the client can already name any offset once at join,
   and a table that pretends to derive the day from a city would be a second, weaker copy of that decision. */
/* #1508 THE TRAVEL ROUTE: a city change is an act the server ISSUED, not a field on a ping. The requirement is ATTRIBUTION, NOT
   DIFFICULTY - travel is meant to be the ordinary thing a player does, so the condition is the weakest one that cannot be produced
   from a request alone: an accepted position in the city being left, `TRAVEL_PRESENCE_MS` old, which the movement gate wrote from a
   point it accepted. What bounds the funnel and `travelled` inflation is the HOURLY CAP, not the presence condition - four is enough
   for a session of exploring (main's own estimate was about one hop an hour) and far below the dozens a farmer wants. Both numbers are
   starting values to be measured, not settled ones. */
/* #1509 THE TWO KNOBS ARE THE SECURITY PARAMETERS, SO THEY ARE BOUNDED AND A BAD ONE STOPS THE SERVER. `TRAVEL_PRESENCE_MS=0` makes
   travel free again - the exact teleport the journey exists to close - and every test would stay green, because the tests set the value
   themselves. A TTL of zero expires each token on issue; a year makes one valid forever. So: production refuses to start on a value
   outside the bounds and NAMES the variable, because a clamped value is a zero nobody can tell is wrong one layer out. Outside
   production a weaker value is allowed and logged as what it is - a server whose travel is not evidence about the rule. */
const TRAVEL_TTL_SECONDS = Number.isFinite(Number(process.env.TRAVEL_TTL_SECONDS)) ? Number(process.env.TRAVEL_TTL_SECONDS) : 900;
const TRAVEL_PRESENCE_MS = Number.isFinite(Number(process.env.TRAVEL_PRESENCE_MS)) ? Number(process.env.TRAVEL_PRESENCE_MS) : 60000;
const TRAVEL_BOUNDS = { presence: [30000, 600000], ttl: [60, 3600] };
/* #1510 THE TOKEN MUST COST SOMETHING A CLIENT CANNOT PRODUCE BY ASKING. It was rate-limited: 60 s in the city and four an hour, so a
   client that stood still for a minute could hop, reset its movement anchor for free, and bank the journey ping's metres without
   walking. A rate limit is throughput on an abuse, not a cost, so the token now STARTS A JOURNEY: the city changes only once the
   journey's time has actually elapsed, and the journey's length scales with the distance between the two cities. Time is the one
   resource a client cannot compress, and it is the only one that makes "earned" true.
   `TRAVEL_JOURNEY_SCALE` exists so a test can compress a six-minute journey to six seconds. IT IS NOT A PRODUCTION KNOB: its bounds
   are [1,1], so a production server refuses to start with any other value, and outside production a compressed value is logged as
   "not evidence about the rule" like the other two travel knobs. */
const TRAVEL_JOURNEY_SCALE = Number.isFinite(Number(process.env.TRAVEL_JOURNEY_SCALE)) ? Number(process.env.TRAVEL_JOURNEY_SCALE) : 1;
const TRAVEL_JOURNEY_BOUNDS = [1, 1];
{
  const prod = process.env.NODE_ENV === 'production';
  const check = (name, value, [lo, hi]) => {
    if (Number.isFinite(value) && value >= lo && value <= hi) return;
    /* exit(1) rather than throw: the process has an uncaughtException handler that logs and exits ZERO, and a dyno that exits zero is a
       dyno Heroku does not restart - the app would be down and nothing would say so. A refusal has to be a failure, not a clean stop. */
    /* NON-ZERO ON PURPOSE: THE SUPERVISOR READS THE EXIT CODE, NOT THE LOG. A clean exit is a dyno Heroku does not restart, so a
       refusal that reported success would leave the app down with nothing saying so - worse than no refusal at all. */
    if (prod) { console.error('refusing to start: ' + name + '=' + value + ' is outside ' + lo + '..' + hi + ', and this is the value the travel rule rests on'); process.exit(1); }
    console.log('[travel] ' + name + '=' + value + ' is outside the production bounds ' + lo + '..' + hi + ' - this server\'s travel is NOT evidence about the rule');
  };
  check('TRAVEL_PRESENCE_MS', TRAVEL_PRESENCE_MS, TRAVEL_BOUNDS.presence);
  check('TRAVEL_TTL_SECONDS', TRAVEL_TTL_SECONDS, TRAVEL_BOUNDS.ttl);
  check('TRAVEL_JOURNEY_SCALE', TRAVEL_JOURNEY_SCALE, TRAVEL_JOURNEY_BOUNDS);
}
const TRAVEL_PER_HOUR = 4;
const DEFAULT_TZ_OFFSET = 330;
const CITIES = [
  ['kerala', 'Kerala', '', 'India'], ['mumbai', 'Mumbai', 'मुंबई', 'India'], ['delhi', 'Delhi', 'दिल्ली', 'India'],
  ['dubai', 'Dubai', 'دبي', 'UAE'], ['london', 'London', 'London', 'UK'], ['paris', 'Paris', 'Paris', 'France'],
  ['newyork', 'New York', 'New York', 'USA'], ['tokyo', 'Tokyo', '東京', 'Japan'], ['sydney', 'Sydney', 'Sydney', 'Australia'],
  ['rio', 'Rio de Janeiro', 'Rio', 'Brazil'], ['cairo', 'Cairo', 'القاهرة', 'Egypt'], ['capetown', 'Cape Town', 'Kaapstad', 'South Africa'],
  ['singapore', 'Singapore', 'Singapore', 'Singapore'], ['istanbul', 'Istanbul', 'İstanbul', 'Turkey'],
  ['rome', 'Rome', 'Roma', 'Italy'], ['berlin', 'Berlin', 'Berlin', 'Germany'], ['moscow', 'Moscow', 'Москва', 'Russia'], ['beijing', 'Beijing', '北京', 'China'],
  ['seoul', 'Seoul', '서울', 'South Korea'], ['bangkok', 'Bangkok', 'กรุงเทพฯ', 'Thailand'], ['hongkong', 'Hong Kong', '香港', 'Hong Kong'], ['losangeles', 'Los Angeles', 'Los Angeles', 'USA'],
  ['mexicocity', 'Mexico City', 'Ciudad de México', 'Mexico'], ['buenosaires', 'Buenos Aires', 'Buenos Aires', 'Argentina'], ['toronto', 'Toronto', 'Toronto', 'Canada'], ['athens', 'Athens', 'Αθήνα', 'Greece'],
  ['nairobi', 'Nairobi', 'Nairobi', 'Kenya'], ['jakarta', 'Jakarta', 'Jakarta', 'Indonesia'],
  ['lisbon', 'Lisbon', 'Lisboa', 'Portugal'], ['amsterdam', 'Amsterdam', 'Amsterdam', 'Netherlands'],
  ['madrid', 'Madrid', 'Madrid', 'Spain'], ['marrakesh', 'Marrakesh', 'Marrakech', 'Morocco'], ['lima', 'Lima', 'Lima', 'Peru'],
  ['bogota', 'Bogotá', 'Bogotá', 'Colombia'], ['bogotadowntown', 'Bogotá - La Candelaria', 'La Candelaria', 'Colombia', 'bogota', '2.3km SW of Monserrate'], /* Update 123: anchored district; parent + note make the relationship explicit in the travel UI */
  ['auckland', 'Auckland', 'Tāmaki Makaurau', 'New Zealand'],
  ['lagos', 'Lagos', 'Èkó', 'Nigeria'], ['lagosisland', 'Lagos - Lagos Island', 'Lagos Island', 'Nigeria', 'lagos', '5.3km N of the lighthouse'], /* Update 124: anchored district of lagos (123 mechanism); note = real offset Beecroft Point lighthouse (6.403278,3.383833) -> Cathedral Church of Christ (6.4508,3.3902): 5.25km N + 0.70km E */
  ['stockholm', 'Stockholm', 'Stockholm', 'Sweden'],
  ['kualalumpur', 'Kuala Lumpur', 'Kuala Lumpur', 'Malaysia'],
  ['elysiumhub', 'X Layer Hub', 'X Layer Hub', 'X Layer'],
];
if (process.env.DEV_PRAGUE) CITIES.push(['prague', 'Prague', 'Praha', 'Czechia']); /* Update 167: LOCAL-DEV opt-in registration only - production never sets DEV_PRAGUE (Main 6:13: env-gated, never default) */
/* #381 the little traveler: a game character, not a player. Each city's traveler has a fixed name and a home city, drawn
   from these two lists by a hash of the city id, so everyone in Amsterdam meets the same person and their origin never
   changes between sessions. Payout scales with how far that home is from where you met them, capped below the stamp. */
const CITY_LATLON = { kerala: [9.93, 76.26], mumbai: [19.08, 72.88], delhi: [28.61, 77.21], dubai: [25.20, 55.27], london: [51.51, -0.13],
  paris: [48.86, 2.35], newyork: [40.71, -74.01], tokyo: [35.68, 139.69], sydney: [-33.87, 151.21], rio: [-22.91, -43.17],
  cairo: [30.04, 31.24], capetown: [-33.92, 18.42], singapore: [1.35, 103.82], istanbul: [41.01, 28.98], rome: [41.90, 12.50],
  berlin: [52.52, 13.40], moscow: [55.76, 37.62], beijing: [39.90, 116.40], seoul: [37.57, 126.98], bangkok: [13.76, 100.50],
  hongkong: [22.32, 114.17], losangeles: [34.05, -118.24], mexicocity: [19.43, -99.13], buenosaires: [-34.60, -58.38],
  toronto: [43.65, -79.38], athens: [37.98, 23.73], nairobi: [-1.29, 36.82], jakarta: [-6.21, 106.85], lisbon: [38.72, -9.14],
  amsterdam: [52.37, 4.90], madrid: [40.42, -3.70], marrakesh: [31.63, -7.99], lima: [-12.05, -77.04], bogota: [4.71, -74.07],
  bogotadowntown: [4.60, -74.07], auckland: [-36.85, 174.76], lagos: [6.52, 3.38], lagosisland: [6.45, 3.39], stockholm: [59.33, 18.07],
  kualalumpur: [3.14, 101.69] };
/* #382 the traveler is a real trace: the most recent real player who arrived in this city, by name and country from
   their passport, with how long ago. No generated names, no invented home cities - if nobody has arrived here, the step
   says so and pays nothing. Distance is the real one between the city they came from and the city they walked into, and
   only when the server saw that move. */
function travelerReward(km) { return km < 300 ? 20 : km < 2000 ? 35 : km < 6000 ? 50 : 60; }
function kmBetween(a, b) { const A = CITY_LATLON[a], B = CITY_LATLON[b]; if (!A || !B) return null;
  const R = 6371, toR = (d) => d * Math.PI / 180, dLat = toR(B[0] - A[0]), dLon = toR(B[1] - A[1]);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toR(A[0])) * Math.cos(toR(B[0])) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(x))); }
/* #1510 THE JOURNEY'S LENGTH: 60 s floor plus 4 s per sqrt(km), so it grows with distance and never with anything the client sends.
   Kerala -> Mumbai (1,050 km) is about 190 s; Kerala -> Tokyo (6,700 km) about 388 s; a pair with no distance on file is 300 s rather
   than free. Capped below the token's own expiry, because a journey that outlasts its token is a journey nobody can finish. */
function journeySeconds(from, to, ttlSeconds) {
  const km = kmBetween(from, to);
  const base = Math.max(30, km == null ? 300 : 60 + 4 * Math.sqrt(km));
  const scaled = Math.max(0, Math.round(base / TRAVEL_JOURNEY_SCALE)); /* 0 only reachable with a test's compressed scale: production's is 1 */
  return Math.min(scaled, Math.max(0, Number(ttlSeconds) - 30));
}
const CITY_GOAL = 500; // shared goal: points collected together in a city
const EMOTES = ['wave', 'laugh', 'dance', 'party', 'heart', 'clap', 'bow', 'bhangra', 'disco', 'robot', 'spin', 'moonwalk', 'garba', 'kathak', 'salsa', 'breakdance', 'ballet', 'hula', 'twist', 'shuffle', 'jump', 'sit'];
const EMOTE_MS = { dance: 8000, party: 8000, bhangra: 8000, disco: 8000, robot: 8000, spin: 8000, moonwalk: 8000, garba: 8000, kathak: 8000, salsa: 8000, breakdance: 8000, ballet: 8000, hula: 8000, twist: 8000, shuffle: 8000, jump: 3500, sit: 600000 }; // how long others see a move; short gestures stay 4 s
const eventsDb = new Map(); // stage shows, in memory + write-through to the existing DB (see events.js)
// durability truth: eventsDirty is set by ANY failed event write and cleared ONLY by a full
// reconcile that re-syncs every show, signup and queued deletion from memory - one show left
// unsaved keeps durable:false no matter how many unrelated writes later succeed.
let eventsDirty = false;
const pendingEventDeletes = []; // id batches whose delete write failed; retried by reconcile, capped
let reconcileTimer = null, reconcileStep = 0;
const eventWrite = Events.serialWriter(err => {
  eventsDirty = true; console.error('event persist failed:', describe(err)); scheduleEventReconcile();
});
async function reconcileEvents() {
  await Events.reconcileShows(eventsDb, store, pendingEventDeletes);
  eventsDirty = false; reconcileStep = 0;
}
function scheduleEventReconcile() {
  if (reconcileTimer) return;
  const delay = [5000, 30000, 120000][Math.min(reconcileStep++, 2)]; // prompt bounded retries; the 60s sweep below is the standing net
  reconcileTimer = setTimeout(() => {
    reconcileTimer = null;
    eventWrite(reconcileEvents).catch(() => { if (eventsDirty && reconcileStep < 3) scheduleEventReconcile(); });
  }, delay);
  reconcileTimer.unref();
}
const emotes = new Map(); // playerId -> { e, t }
const ITEMS = { flower: 5, mango: 10, jackfruit: 15, umbrella: 25, banana: 100 };
function weekKey(t = Date.now()) { const d = new Date(t); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); } /* Monday (UTC) of the week */
const reportSeen = new Map(); /* #79 reporter>target -> last report time */
const lmInside = new Map(); /* #75 playerId -> city whose landmark disc the player is currently inside */
const POINT_CAP = 2000000000; // players.points and districts.points are Postgres integers
const SEASON_END_ISO = '2027-01-01T00:00:00Z';
const SEASON_END = Date.parse(SEASON_END_ISO);
const SEASON_ORDER = 'season_one_points DESC, joined_at, id COLLATE "C"';
function seasonTime() {
  const now = Date.now();
  return { now, endsAt: SEASON_END, status: now < SEASON_END ? 'active' : 'ended' };
}
const JOIN_BONUS = 15;
/* #380 what the first stamp of a landmark pays, calibrated against the item ladder (flower 5, mango 10, jackfruit 15,
   umbrella 25, banana 100 by rarity) and the traveler, which pays nothing: the stamp must be the biggest single reward of
   a first session, so it sits above the rarest item without making that find worthless. */
const STAMP_POINTS = 120;
/* #437 the marker became trustworthy at this moment: from here on a rig is marked at creation (#419/#420) and the guard
   that refuses a marked account actually fires (#420). An unmarked account created before it is unknown - it may be a
   person, it may be a rig from before the rule - and unknown is never added to people. IST because that is the day the
   owner's clock was on when the rule landed. */
const OPERATOR_TOKEN = process.env.OPERATOR_TOKEN || ''; /* #1452 no default, no fallback: unset means the operator-only fields are never served */
const PEOPLE_SINCE = '2026-12-12T00:00:00+05:30';
const PRESENCE_TTL_MS = 60 * 1000;
const PV_CLAIM_TTL_MS = 14 * 1000;
const pvClaims = new Map();
const worldChat = new Map(); /* room -> { msgs: [{id,at,sender,name,body}], t } - world text chat: in-memory, last 100 per room, resets on restart */
let chatSeq = 0;
const CHAT_KEEP = 100, CHAT_MAX_ROOMS = 250, CHAT_MAX_LEN = 240, CHAT_RATE = 20; /* CHAT_RATE: messages per player per minute */
const chatHits = new Map();
const CHAT_ROOM_RE = /^(global|city:[a-z0-9][a-z0-9-]{0,23})$/;
function chatRoom(key) {
  let r = worldChat.get(key);
  if (!r) {
    if (worldChat.size >= CHAT_MAX_ROOMS) { let oldK = null, oldT = Infinity; for (const [k, v] of worldChat) if (v.t < oldT) { oldT = v.t; oldK = k; } if (oldK) worldChat.delete(oldK); }
    r = { msgs: [], t: 0 }; worldChat.set(key, r);
  }
  r.t = Date.now(); return r;
}
const cityBalls = new Map(); // 118v/w beach-ball relay: city -> Map(ballId -> {x,z,vx,vz,pid,tab,t}); in-memory only, same durability class as pvClaims
const voiceDrops = new Map(); // pid -> time: dropped from voice because the destination city room was full

/* ---------------- storage: postgres or json file ---------------- */

let store = null; // { async getPlayer(id), putPlayer(p), bumpDistrict(id, playersDelta, pointsDelta), allPlayers(), districtRows(), ping(id) }

async function initPostgres(databaseUrl) {
  const { Pool, Client } = require('pg');
  /* #1435 the connection's TLS settings come from one place, so the pin and its rollback are a config value rather than a patch.
     Without a CA in the environment this returns exactly what the old inline line did. */
  const ssl = sslFor(process.env);
  /* #1437 the mode is stated at boot, because "the pin is on" could otherwise only be established by reading config: a resolved
     value that says what the connection will actually do, and why. */
  console.log('postgres TLS: ' + describeSsl(ssl));
  /* #1424y BOOT GETS ITS OWN CLIENT, WITH NO TIME BOUND. The schema below is about thirty CREATE and ALTER statements, and the
     realistic failure at boot is not a slow query - it is a LOCK WAIT: an ACCESS EXCLUSIVE lock on players held by a query from the
     outgoing dyno during a rolling restart, which is exactly when boot runs. Before there was a bound that waited and then
     succeeded; with the pool's statement_timeout applied to it, it aborts at five seconds, the process exits, and the release
     fails. A request-level protection that can kill a deploy is not a protection. So the schema runs on a plain client with no
     STATEMENT bound, and the pool the REQUESTS use carries both.
     AND THE CLIENT DOES GET A CONNECT BOUND, because the two bounds answer different questions. A statement bound asks "is this
     query too slow", and at boot the answer must be no. A connect bound asks "is there a database at the other end at all", and
     there the answer has to be a fast yes or a fast no: pg's default is no connect timeout at all, so an unreachable host, a
     blackholed address or a dropped SYN leaves boot.connect() pending for as long as the socket lives. Then the dyno neither
     starts nor exits, Heroku sees no crash to restart and reports nothing, and the release sits there. A failed connect is loud
     instead: main().catch logs 'startup failed' and exits 1, and the dyno manager tries again. (The first version of this change
     said in its PR body that the connect bound was there and it was not - a handover sentence asserting a safety property the
     code did not implement. The option is named on the line below so a reader can grep for it.) */
  const boot = new Client({ connectionString: databaseUrl, ssl, connectionTimeoutMillis: 5000 });
  await boot.connect();
  let pool = { query: (q, p) => boot.query(q, p) }; /* stands in for the pool while the schema runs */
  /* #1424y NO REQUEST QUERY MAY HOLD A REQUEST OPEN FOREVER. Every route that touches the store answers a player's ping, and a query
     on a dead or stalled connection used to sit there until the socket gave up - so a bad minute in Postgres became a minute of
     unanswered pings on every route, not just the one that failed. statement_timeout is the server-side bound (Postgres cancels and
     the client sees an error it can handle); query_timeout is the client-side bound for a connection that is gone and never answers
     at all. The two catch different failures and both are cheap. 5 s is far longer than any query on a request path in this file
     and far shorter than a player's patience. */
  await pool.query(`CREATE TABLE IF NOT EXISTS players (
      id text primary key, token text not null, name text not null,
      district text not null, points integer not null default 0,
      look jsonb not null default '{}', auth text not null default 'guest',
      joined_at timestamptz not null default now(), last_seen bigint not null default 0, pos jsonb not null default '{}')`)
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS pos jsonb not null default '{}'`);;
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS city text not null default 'elysiumhub'`);
  /* #1581 A NEW PLAYER STARTS WHERE THEY CAN WALK. The default was kerala, which the client has never been able to build -
     it is the legacy world, and cities.js has no entry for it - so adoptServerCity() refused it, the client kept its own
     landing city, and every ping then read as a city change: refused without a travel token, which needs presence in a city
     the player is not in. A measured join returned city=kerala and every ping came back positionAccepted:false. The ALTER is
     here because ADD COLUMN IF NOT EXISTS cannot change a default that already exists. */
  await pool.query(`ALTER TABLE players ALTER COLUMN city SET DEFAULT 'elysiumhub'`);
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS facts jsonb not null default '{}'`); // server-verified facts for badge rules (Pilot badge, Dec 4)
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS wallet text`); // Dec 4 chain pass: wallet link + verification must survive reloads; putPlayer never wrote them before
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS test_marker text`);
  /* #1583 THE POPULATION FILTER IS NOT A REFINEMENT, IT IS THE MEASUREMENT. Five activity tables carry rows from rigs as well as
     people - `players.test_marker` is the only thing that separates them, and every query that forgot it counted machines as
     players. These are 89-98% driver traffic: funnel_sessions 525 rows of which 9 belong to unmarked players, stamps 185/7,
     kept_days 9/1. A view per table, one rule each, so a measurement asks for the real rows by NAME rather than by remembering a
     WHERE clause. `SELECT *` is deliberate: the view carries the population, it does not reshape the row, so a column added later
     is in the view without anyone editing it. Measurement filters (a tap source, a date range, a city) stay in the query - they
     select within the population and do not define it. */
  /* #1604 THE VIEWS ARE CREATED AFTER THE TABLES THEY SELECT FROM. This loop used to sit here, above the CREATE TABLE
     statements for funnel_sessions (~396), kept_days (~332), arrivals (~379), positions (~447) and stamps (~483), so on a
     fresh database the first view failed with "relation funnel_sessions does not exist" and the server never came up.
     Production only worked because its database already had the tables. The loop now runs at the end of the schema block. */
  /* #1480 what the server actually awarded, per player per day: the record the streak rule reads. Nothing here is the client's
     word - every column is written from a route that paid or accepted something. */
  await pool.query(`CREATE TABLE IF NOT EXISTS legacy_410s (player_id text NOT NULL, at timestamptz NOT NULL DEFAULT now(), marked boolean NOT NULL DEFAULT false)`); /* #1485 one row per 410: who, when, and whether the account is a rig */
  await pool.query(`CREATE TABLE IF NOT EXISTS kept_days (player_id text NOT NULL, day text NOT NULL, collects integer NOT NULL DEFAULT 0, stamps integer NOT NULL DEFAULT 0, chats integer NOT NULL DEFAULT 0, cities text[] NOT NULL DEFAULT '{}', metres double precision NOT NULL DEFAULT 0, at timestamptz DEFAULT now(), PRIMARY KEY (player_id, day))`);
  /* #1459 the network a player joined from, as a salted hash: enough to answer "are these joins one person", not enough to hold an
     address. Written once, at join, and never overwritten - see setJoinIpHash. */
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS ip_hash text`);
  await pool.query(`CREATE INDEX IF NOT EXISTS players_ip_hash ON players (ip_hash)`);
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS streak integer not null default 0`); // #304 consecutive days visited
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS last_day text`);
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS tz_offset int not null default 0`); /* #375 the player's own UTC offset in minutes, so a day means their day and the streak turns over at their midnight */ // #304 the UTC day the streak was last counted // #247 test players: a durable marker so cleanup is one statement. Never sent to a client and never shown in the game.
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS progress jsonb not null default '{}'`);
  /* #368 arrival instrumentation: who each arrival was and what they did. ua/referrer were never stored, so the
     traffic question could not be answered from data. One row per player row (= one per join), updated as they act. */
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS ua text`);
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS referrer text`);
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS join_suspect text`); /* #461 why a join looked automated, stored rather than acted on */
  /* #1424zf THE COLUMN A FRESH DATABASE DID NOT HAVE. getPlayer selects players.handle on every request that loads a player, and the
     join path writes one (#242), but nothing here ever created the column: production's table has it from a one-off, so the omission
     was invisible there and fatal on a database built from empty - every ping answered 400 with "column \"handle\" does not exist".
     Found by the fresh-database boot test the same morning it was written. The column only; the unique index #242 describes is not
     created here, because a duplicate handle in the live table would fail the boot and that is a decision for its own change. */
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS handle text`);
  /* #242 THE INDEX THE COMMENT ALREADY PROMISED. `findByHandle` and the claim path were written as if handles were unique "by index"
     and no index was ever created, so two players could hold one handle and the claim path could return either of them. Checked
     before adding it on 21 Dec: 0 duplicate handles in production, so this cannot fail the boot - which is the only reason it is safe
     to run here, since a failed statement in this block stops the server. Partial, because a player without a handle is not a
     duplicate of another player without one. */
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS players_handle_unique ON players (handle) WHERE handle IS NOT NULL`);
  /* Dec 14: a refused join has no player, so it cannot live in funnel_sessions (player_id is NOT NULL there). It gets its
     own small table, because the number of people our own guard turned away is the one number that would tell us whether a
     launch was blocked by the guard rather than by capacity. */
  await pool.query(`CREATE TABLE IF NOT EXISTS join_refusals (id bigserial primary key, at timestamptz not null default now(), reason text not null, ip_hash text)`);
  /* #1660 one row per failed boot: what failed, the user agent, and nothing personal. No player id and no address - a page that
     never started has no player, and the point is to learn which kind of failure iOS hits, not who hit it. */
  await pool.query(`CREATE TABLE IF NOT EXISTS boot_beacons (id bigserial primary key, at timestamptz not null default now(), kind text not null, ua text, detail text, screen text)`);
  /* #1714 A BEACON COULD NOT SAY WHETHER IT WAS OURS. On 3 Jan twenty boot beacons arrived from a Linux desktop Chrome that booted
     cleanly and never joined, and nothing in the row could tell a person from a probe - the same gap that let rigs count as people
     in the join table until #1424y. The marker the rigs already send on every join is read here too, so a check that looks at the
     real page can say so itself. */
  await pool.query(`ALTER TABLE boot_beacons ADD COLUMN IF NOT EXISTS marked boolean`);
  /* #1661 THE ONLY TABLE A STRANGER CAN WRITE TO IS THE ONLY ONE THAT WOULD GROW FOR EVER. The rate limit bounds the RATE (30 posts
     per address per 5 minutes) and says nothing about the total, so without a sweep the table's size is the number of addresses that
     ever visited times what each one could post times every day since - unbounded in the direction that ends in a disk alarm. It
     gets the same 30-day retention as the funnel, in the same sweep, and an index on the column the health read groups by: that read
     was a group-by over an unindexed table that grows with every failed boot. */
  /* #1687 the beacon carries the same keys the funnel and the pre-Play counter use, so the three can be joined on a key rather than
     compared by timestamp and user agent - which is how four unexplained rows had to be investigated today. */
  await pool.query(`ALTER TABLE boot_beacons ADD COLUMN IF NOT EXISTS session_id text, ADD COLUMN IF NOT EXISTS visit_id text`);
  await pool.query(`CREATE INDEX IF NOT EXISTS boot_beacons_at ON boot_beacons (at)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS join_refusals_at ON join_refusals (at)`);
  /* #1424j the pre-Play event. funnel_sessions cannot hold this: player_id is NOT NULL there and a player who never pressed
     Play has no player row. So the one number that describes the largest drop in the funnel - how many people reached the join
     card and left without pressing Play - gets its own small table, the same shape and the same reason as join_refusals above.
     One row per page load that displayed the card. rig marks a row that came from a rig or QA client, so the filter is in the
     data rather than in a query someone has to remember. */
  await pool.query(`CREATE TABLE IF NOT EXISTS join_views (id bigserial primary key, at timestamptz not null default now(), ua text, referrer text, rig boolean not null default false, ip_hash text)`);
  /* #1704 WHERE THE CONSENT CAME FROM. The card posts the box the player ticked; the recovery join has no box on its card, so it
     sends 'recovery' and the row says so rather than asserting a tick that did not happen in that session. First write wins. */
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS adult_source text`);
  /* #1702 the second signal, written by a beacon after twenty seconds of visible time on the card: how long the page stayed, and whether a
     hand was ever on it. Columns rather than a second table, because it describes the same view. */
  await pool.query(`ALTER TABLE join_views ADD COLUMN IF NOT EXISTS dwell_ms int, ADD COLUMN IF NOT EXISTS pointer_downs int, ADD COLUMN IF NOT EXISTS scrolled boolean`);
  /* #1693 the flag has a reason, so a row that was excluded can say why and a threshold that turns out to be wrong can be re-read
     against the same rows. Rows are flagged, never deleted. */
  await pool.query(`ALTER TABLE join_views ADD COLUMN IF NOT EXISTS flag_reason text`);
  await pool.query(`CREATE INDEX IF NOT EXISTS join_views_ip_at ON join_views (ip_hash, at)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS join_views_at ON join_views (at)`);
  /* #1424y THE VISIT ID: one id per page load, written on the card view and on the join it produces, so the fraction of arrivals
     who press Play can be counted at all. Until now a card view was a row in join_views and a join was a row in funnel_sessions,
     in different units with nothing between them - the largest drop in the funnel was the one number nobody could compute. */
  /* #1377 arrivals.chat and funnel_sessions.chat are not comparable across 3cee3bd (PR #658). Until that commit the chat
     route marked the arrival as its first statement, before the rate limit and before any validation, so a 429, an empty
     body, an unknown room or a safety rejection all set chat = true. From 3cee3bd the mark is written only when the message
     was accepted. A series that steps down across that date is the fix, not the players. Do not try to clean old rows: the
     column cannot tell a refused message from an accepted one after the fact, and a player who later chatted legitimately
     has the same row. */
  await pool.query(`CREATE TABLE IF NOT EXISTS arrivals (session_id text primary key, player_id text, joined_at timestamptz not null default now(), city text, ua text, referrer text, moved boolean not null default false, stamped boolean not null default false, collected int not null default 0, chat boolean not null default false, travelled boolean not null default false, last_screen text, goal_done boolean not null default false, from_city text, updated_at timestamptz not null default now())`); /* #371 goal_done: did this session finish the five-item goal, as opposed to how many items they picked up */
  await pool.query(`ALTER TABLE arrivals ADD COLUMN IF NOT EXISTS goal_done boolean not null default false`);
  await pool.query(`ALTER TABLE arrivals ADD COLUMN IF NOT EXISTS from_city text`);
  await pool.query(`ALTER TABLE arrivals ADD COLUMN IF NOT EXISTS collected_seq int not null default 0`);
  /* #298 first-touch times: additive, nullable, no backfill. Null means the step never happened in that session, and a
     null is the honest value for every row written before this shipped. */
  await pool.query(`ALTER TABLE arrivals ADD COLUMN IF NOT EXISTS first_move_ms int`);
  await pool.query(`ALTER TABLE arrivals ADD COLUMN IF NOT EXISTS first_collect_ms int`);
  await pool.query(`ALTER TABLE arrivals ADD COLUMN IF NOT EXISTS first_stamp_ms int`);
  /* #310 one row per page load, and only for the funnel (see ops/FUNNEL.md). Indexed for the report that is actually run: sessions in a window,
     newest first, grouped by player. Retention is swept on insert (see funnelInsert). */
  await pool.query(`CREATE TABLE IF NOT EXISTS funnel_sessions (session_id text primary key, player_id text not null, city text, started_at timestamptz not null default now(), first_move_ms int, first_collect_ms int, first_stamp_ms int)`);
  /* #1571b THE FUNNEL COLUMN WAS MISSING FROM PRODUCTION. #1571 put `collected_seq` on the arrivals statement twice and never on
     funnel_sessions, and nothing noticed: the funnel write is fire-and-forget with a catch, so it threw "column does not exist" on
     every ping for twelve minutes and the only symptom was a count that stopped moving. Found by asking the live database which
     tables had the column, not by reading the diff - the test that should have caught it asserted the ALTER's text, which matched
     the arrivals line and said nothing about the table. */
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS collected_seq int not null default 0`);
  /* #371 the city-load sample the client measures: the build and the player's own tap-to-playable wait, plus the source
     of the tap so a machine's row can be excluded by construction rather than by guessing from its name. */
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS load_ms int, ADD COLUMN IF NOT EXISTS load_tap_ms int, ADD COLUMN IF NOT EXISTS load_tap_source text, ADD COLUMN IF NOT EXISTS first_play_ms int, ADD COLUMN IF NOT EXISTS load_split jsonb, ADD COLUMN IF NOT EXISTS frame_p50 int, ADD COLUMN IF NOT EXISTS frame_p95 int, ADD COLUMN IF NOT EXISTS frame_n int, ADD COLUMN IF NOT EXISTS frame_split jsonb`);
  /* #1628 WHAT WAS ON THE SCREEN AND WHAT THE FINGER DID, in the first ten seconds of a first session.
     Huu joined on a real phone, rendered at 60fps for forty-five seconds, never moved, never collected a pickup that sat a few
     steps away, and was never offered a goal - and not one of those facts could be told apart from "the hint never drew" or "he
     pushed the pad and nothing happened", because we record movement and not input. These six columns are the difference:
     did the move hint draw at the moment the world became playable, did it still show ten seconds later, how many pointer events
     landed on the canvas and on the pad, and which input path the session came up on, so a row describes itself instead of
     needing its timestamps read backwards. Additive and nullable: an old client writes none of it and reads as unknown. */
  /* #1632 hint_at_play IS DEAD, AND IT IS DROPPED RATHER THAN KEPT BESIDE ITS REPLACEMENT. It sampled the card on the playable
     frame itself, and the card is drawn on a frame after that, so it could not read true on any path: a column that has only
     ever answered false teaches the next reader to ignore the column, and a figure computed from it means nothing. The
     replacement samples three seconds after the player becomes playable, which can say yes, and the pair with hint_at_10s
     then separates prompt (3s true), late (10s true, 3s false) and missing (both false). */
  /* #1634 A DROP COLUMN IS A SCHEMA CHANGE, AND SOMETHING ALREADY DEPENDS ON THE COLUMN. The first version of this line took the
     production app down: `real_funnel_sessions` is a view over this table (created further down, recreated every boot), and
     Postgres refuses to drop a column a view reads, so the boot threw before the server listened and every request answered
     503 for four minutes. The view is dropped first and rebuilt by the same boot a few lines later. The lesson is not "views
     exist": it is that a migration written against a fresh database is not a migration, because a fresh database has nothing
     depending on anything. */
  await pool.query(`DROP VIEW IF EXISTS real_funnel_sessions`);
  await pool.query(`ALTER TABLE funnel_sessions DROP COLUMN IF EXISTS hint_at_play`);
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS hint_at_3s boolean, ADD COLUMN IF NOT EXISTS hint_at_10s boolean, ADD COLUMN IF NOT EXISTS pointer_downs int, ADD COLUMN IF NOT EXISTS pointer_moves int, ADD COLUMN IF NOT EXISTS pad_touches int, ADD COLUMN IF NOT EXISTS tap_source text`);
  /* #1650 PAGE VISIBILITY, BECAUSE A SESSION THAT WENT QUIET HAS THREE POSSIBLE REASONS AND THE ROWS COULD NOT TELL THEM APART.
     superwince's session has 73 seconds with no position rows and then reappears 104 m away; Explorer2965 stops dead at the end of
     a long walk. A backgrounded tab, a ride and a bounce all look identical without this. Three facts, all cumulative so a ping
     cannot lower them: how many times the tab was hidden, how long in total, and when it last came back. */
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS hidden_count int not null default 0, ADD COLUMN IF NOT EXISTS hidden_ms int not null default 0, ADD COLUMN IF NOT EXISTS hidden_back_at timestamptz`);
  /* #1424zg THE VISIT ID'S MIGRATION RAN BEFORE ITS TABLE EXISTED. #773 added these four statements beside the join_views create,
     which is before funnel_sessions is created further down. Production already had the table, so nothing failed there; a fresh
     database failed at boot with 'relation "funnel_sessions" does not exist', which the database test path found on its first real
     run. They belong after the table they alter. */
  await pool.query(`ALTER TABLE join_views ADD COLUMN IF NOT EXISTS visit_id text`);
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS visit_id text`);
  await pool.query(`CREATE INDEX IF NOT EXISTS join_views_visit ON join_views (visit_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS funnel_sessions_visit ON funnel_sessions (visit_id)`);

  /* #1424zb the card's own cost, measured in the browser: from the tap on the join card to the first frame drawn after it. Not the
     load (that is load_ms) and not tap-to-playable (that is load_tap_ms) - this is the wait the player feels between their finger
     and any response at all, which is the number that decides whether the card needs a still behind it. */
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS card_tap_ms int`);
  /* #598 the session row becomes the record of a session, not just a load sample: what the player did in it, when it ended,
     and whether they had been here before. Until now "what was the last thing before it ended" lived only on arrivals, which
     holds one row per PLAYER (first insert wins), so a second session recorded nothing - and the read of 2026-12-16 could not
     compare a player who returned with one who did not, because no account had both a first session and a later one on record. */
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS moved boolean not null default false, ADD COLUMN IF NOT EXISTS stamped boolean not null default false, ADD COLUMN IF NOT EXISTS collected int not null default 0, ADD COLUMN IF NOT EXISTS chat boolean not null default false, ADD COLUMN IF NOT EXISTS travelled boolean not null default false, ADD COLUMN IF NOT EXISTS goal_done boolean not null default false`);
  /* #1433 WHAT THE SESSION WAS ACTUALLY GIVEN. A real returning session (jabbar, 22 days old, 3 min 27 s of walking, load 488 ms) left nothing to read about which goal it was offered or whether it was greeted, so every such report is a half-blind one. These four columns are the write the client now makes: the goal as offered, when it changed, when a goal was reached, and when the greeting drew. */
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS goal_offered text, ADD COLUMN IF NOT EXISTS goal_offered_at timestamptz, ADD COLUMN IF NOT EXISTS goal_changed_at timestamptz, ADD COLUMN IF NOT EXISTS goal_reached text, ADD COLUMN IF NOT EXISTS greeted_at timestamptz`);
  /* #1561 WAS THIS SESSION'S POSITION EVER REFUSED, AND DID IT EVER ACK ITS CITY. Both were invisible: the refusal counters are
     process-wide (`rejects.ping`) and the ack is client state, so the question "how often is a real player's position refused, and
     can they still collect" could not be asked of the data at all. A session whose position is refused never acks its city
     generation, and the collect gate skips every pickup until it does - so this is the pair of marks that would show a first-session
     drop of that shape. Written on the same paths as the other marks: the refusal where the server refuses, the ack where the
     client acks. */
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS ping_refused int not null default 0, ADD COLUMN IF NOT EXISTS ping_acked_at timestamptz`);
  /* #1563 WHAT THE PILL WAS SAYING WHEN EACH MARK HAPPENED. The funnel records the daily line's goal (`goal_offered`) but not the
     mission step, and the step is the surface that actually tells a player what to do for the first minutes - so every real
     player's first two minutes were invisible and the only way to see them was a rig. One text column per mark, written from the
     single `touch()` that already writes the mark, so the two cannot drift apart. */
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS step_at_move text, ADD COLUMN IF NOT EXISTS step_at_collect text, ADD COLUMN IF NOT EXISTS step_at_stamp text, ADD COLUMN IF NOT EXISTS step_at_play text`);
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS last_screen text, ADD COLUMN IF NOT EXISTS last_ping_at timestamptz, ADD COLUMN IF NOT EXISTS ended_at timestamptz, ADD COLUMN IF NOT EXISTS previous_session_exists boolean not null default false`);
  /* #1666 how far the first pickup was from the spawn point, in metres. Nullable on purpose: a session that collected nothing has no
     answer, and a zero would read as "collected at the spawn", which is a different fact. */
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS first_collect_m int`);
  /* #1462s THE CARD'S OWN MARKS. The client has sent next_thing_seen / next_thing_tapped / next_thing_go_failed since #1462 and
     the route accepted only offered/changed/reached/greeted, so every one of them answered 400 `unknown field` and the client
     swallowed it: the card's measurement existed in the client, in the route and in the neighbourhood of these columns, and the
     two vocabularies never met. Nothing about the card's fourth minute has ever been recorded. These are the columns those three
     names write. */
  await pool.query(`ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS next_thing_seen text, ADD COLUMN IF NOT EXISTS next_thing_seen_at timestamptz, ADD COLUMN IF NOT EXISTS next_thing_tapped text, ADD COLUMN IF NOT EXISTS next_thing_tapped_at timestamptz, ADD COLUMN IF NOT EXISTS next_thing_go_failed text, ADD COLUMN IF NOT EXISTS next_thing_go_failed_at timestamptz`);
  /* #598 one column, one write: did this account ever stamp a landmark. It is the cheapest fact that makes the whole existing
     population answerable, including every account that predates the session instrumentation. */
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS reached_stamp boolean not null default false`);
  await pool.query(`CREATE INDEX IF NOT EXISTS funnel_sessions_player_started ON funnel_sessions (player_id, started_at)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS funnel_sessions_started ON funnel_sessions (started_at)`);
  /* #344 where a player actually went. The two real sessions of 2026-12-13 left a 153-second hole between the first pickup and
     the first stamp that no row could fill, because players.pos keeps one coordinate and pings were never stored. This is the
     cheapest evidence the game can keep: one row per player per five seconds while they are online, pruned with the funnel. */
  await pool.query(`CREATE TABLE IF NOT EXISTS positions (player_id text not null, ts timestamptz not null default now(), city text, x real, z real)`);
  /* #1508 one row per journey. `used_at IS NULL` is the outstanding token, and the partial unique index makes "one journey booked at a
     time" a database fact rather than a check somebody remembered - the same move as the partial index on founder_no. Rows are pruned
     by the issue path (an hour past expiry), because a table that only grows is the sweep problem we already have once. */
  await pool.query(`CREATE TABLE IF NOT EXISTS travel_tokens (token text PRIMARY KEY, player_id text NOT NULL, from_city text NOT NULL, to_city text NOT NULL, issued_at timestamptz NOT NULL DEFAULT now(), used_at timestamptz, expires_at timestamptz NOT NULL)`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS travel_tokens_one_open ON travel_tokens (player_id) WHERE used_at IS NULL`);
  /* #1510 the journey's arrival time: the token cannot be spent before it, which is what makes the cost time rather than a rate limit */
  await pool.query(`ALTER TABLE travel_tokens ADD COLUMN IF NOT EXISTS arrives_at timestamptz`);
  /* #1510 WHAT A REAL PHONE ACTUALLY RAN AT. Every frame-time measurement made from outside the game was measuring the harness - the
     browser this was measured in delivers requestAnimationFrame at 25 Hz on a blank page, which is exactly what the game "measured" at.
     So the game reports its own numbers, once per session, aggregated: no per-frame upload, no third party, one row per session. */
  /* #1519 THE LAST SUCCESS OF A SCHEDULED PATH OUTLIVES THE PROCESS. dbBackup/dbPrune/dbSweep were boot-memory counters, so a deploy
     between two backups reset the surface to "runs: 1" and a reader would conclude the sweep runs once per deploy rather than once a
     day. The last ok run is written here and read back on boot, with the process counter still reported beside it. */
  await pool.query(`CREATE TABLE IF NOT EXISTS ops_last_success (name text PRIMARY KEY, ok_at timestamptz NOT NULL, bytes bigint, at timestamptz NOT NULL DEFAULT now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS client_perf (session_id text PRIMARY KEY, player_id text, why text, frames int NOT NULL, median_ms real NOT NULL, p95_ms real NOT NULL, worst_ms real NOT NULL, device text, conn text, dpr real, w int, h int, sha text, at timestamptz NOT NULL DEFAULT now())`);
  /* #1510 A ROW THAT CANNOT BE PRODUCED BY A PLAYER IS NOT A PLAYER NUMBER, and the field should not require the reader to know that.
     Every agent that measures the live build produces rows of this kind - the first two rows in production were a headless browser at
     1600x813 with dpr 1 - so they are marked rather than deleted: the row is evidence that the beacon arrived with all its fields, and
     the aggregates exclude it. Same rule as the founder accounts: strong evidence marks, and the marked count is reported beside the
     numbers so it is visible that rows exist and were excluded. */
  await pool.query(`ALTER TABLE client_perf ADD COLUMN IF NOT EXISTS test_marker text`);
  /* #1518 frames kept and frames seen are two numbers: the sampler keeps only gaps under 2000 ms so the median is not dominated by
     one backgrounded-tab gap, which means `frames` undercounts what the session saw. Both are stored, so the row can say it. */
  await pool.query(`ALTER TABLE client_perf ADD COLUMN IF NOT EXISTS sampled int`);
  /* #1424ze THE POINT THE SERVER KEPT. The speed gate lived in a Map, so a deploy or a restart reset every player's history and a
     restart was the cheapest moment to teleport. One row per player, written by the same statement that accepts a step, so the
     model survives the process that runs it. */
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS last_x real, ADD COLUMN IF NOT EXISTS last_z real, ADD COLUMN IF NOT EXISTS last_ts timestamptz, ADD COLUMN IF NOT EXISTS last_city text`);
  await pool.query(`CREATE INDEX IF NOT EXISTS positions_player_ts ON positions (player_id, ts)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS positions_ts ON positions (ts)`); /* #310 the retention sweep and the window filter both need this */ /* #382 the city the player was in before this one: the only honest source for how far a traveler actually came */
  await pool.query(`CREATE TABLE IF NOT EXISTS postcard_reads (postcard_id bigint not null, player_id text not null, at timestamptz not null default now(), primary key (postcard_id, player_id))`); /* #386 who has seen which postcard: the only way to say "your line was read" truthfully */
  await pool.query(`ALTER TABLE postcard_reads ADD COLUMN IF NOT EXISTS seen_by_author boolean NOT NULL DEFAULT false`); /* #426 the author has not been told yet */
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS last_open timestamptz`); /* #385 when they last opened the game: the boundary for "what happened while you were away" */
  await pool.query(`CREATE TABLE IF NOT EXISTS city_points (player_id text not null, city text not null, points bigint not null default 0, primary key (player_id, city))`); /* #384 points earned per real player per city, recorded from today: the only cumulative city total that can be un-mixed from automation */
  await pool.query(`CREATE TABLE IF NOT EXISTS traveler_meets (player_id text not null, city text not null, day text not null, at timestamptz not null default now(), primary key (player_id, city, day))`); /* #381 once per traveler per player per day */
  await pool.query(`CREATE TABLE IF NOT EXISTS stamps (player_id text not null, city text not null, at timestamptz not null default now(), primary key (player_id, city))`); /* #380 one row per landmark per player: the stamp that pays, and the only thing that decides whether it is the first */
  /* #1604 the population views, after every table they read: a view over a table that does not exist yet is a
     fresh-database boot failure, and the schema above is where those tables are made. */
  /* #1647 TWO BOOTS AT ONCE IS NOT AN EDGE CASE, IT IS THE TEST SUITE. Every database test boots a server against the same
     Postgres, in parallel, and each boot drops and rebuilds these five views. Postgres creates a view's row type under the same
     name in the same namespace, so the second boot to arrive gets `duplicate key value violates unique constraint
     "pg_type_typname_nsp_index"` and never listens: on 1 Jan that turned acceptPosition's specification red after a hundred and
     fifty seconds of waiting for a server that had already failed. The retry is narrow on purpose - only the codes that mean
     somebody else just made this object, only four times, and anything else still throws. The error's code is read through the
     guarded reader, because reading a property off an unknown error must not throw inside an error path. */
  for (let attempt = 0; ; attempt++) {
    try {
      for (const t of ['funnel_sessions', 'arrivals', 'kept_days', 'positions', 'stamps']) {
        await pool.query(`CREATE OR REPLACE VIEW real_${t} AS SELECT * FROM ${t} WHERE player_id IN (SELECT id FROM players WHERE test_marker IS NULL)`);
      }
      break;
    } catch (e) {
      const code = str(e, 'code');
      if (!['23505', '42P07', '42710'].includes(code) || attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 60 * (attempt + 1)));
    }
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS postcards (id bigserial primary key, city text not null, player_id text not null, from_city text, from_country text, text text not null, hidden boolean not null default false, at timestamptz not null default now())`); /* #372 one short line left at a landmark; screened on write, read by anyone who lands there */
  await pool.query(`CREATE INDEX IF NOT EXISTS postcards_city_at ON postcards (city, at DESC)`);
  /* #399 a shared card: the phone draws the picture, the server only stores the bytes and serves one page that previews it.
     The image is capped at 300 KB by the writer and every player keeps only their newest 20 cards, so the table has a ceiling. */
  await pool.query(`CREATE TABLE IF NOT EXISTS share_cards (id text primary key, player_id text not null, city text not null, at_slug text, title text, jpeg bytea not null, bytes int not null, created_at timestamptz not null default now())`);
  await pool.query(`CREATE INDEX IF NOT EXISTS share_cards_player ON share_cards (player_id, created_at DESC)`);
  /* #1464 a card that is opened is the only evidence the share pipe carries anyone. Two cards exist and nothing recorded whether
     either was ever looked at, so "nobody shares" and "shares land on nobody" were the same fact. Two counters because they are
     two events: the page opened (a person), and the image fetched (an unfurl in a chat, or a person). Neither is a join. */
  await pool.query(`ALTER TABLE share_cards ADD COLUMN IF NOT EXISTS page_views int not null default 0, ADD COLUMN IF NOT EXISTS image_views int not null default 0, ADD COLUMN IF NOT EXISTS last_view_at timestamptz`);
  await pool.query(`CREATE TABLE IF NOT EXISTS postcard_reports (postcard_id bigint not null, player_id text not null, at timestamptz not null default now(), primary key (postcard_id, player_id))`); /* #373 one report per player per card; two reports hide it */ // #312 funnel: first-touch timestamps, one write per step per player for life, never sent to a client
  /* #248 Founder numbers are frozen on the row instead of being recomputed from join order.
     Until now a player's number was their position in the join order, so excluding test players (or deleting them later)
     would have renumbered real people. The one-time backfill below writes down exactly the numbers players already have,
     including the test rows, so nobody's number changes. From here only an unmarked player is ever issued a number. */
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS founder_no integer`);
  {
    const any = await pool.query('SELECT 1 FROM players WHERE founder_no IS NOT NULL LIMIT 1');
    if (!any.rowCount) await pool.query(`UPDATE players p SET founder_no = s.rn FROM (SELECT id, row_number() OVER (ORDER BY joined_at, id) AS rn FROM players) s WHERE p.id = s.id AND s.rn <= 1000`);
    await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS players_founder_no ON players (founder_no) WHERE founder_no IS NOT NULL');
  }
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS wallet_verified boolean not null default false`);
  // One transaction installs the score mirror and seeds it before any concurrent writer resumes.
  await pool.query(`
    ALTER TABLE players ADD COLUMN IF NOT EXISTS season_one_points integer;
    CREATE OR REPLACE FUNCTION vagro_season_one_score() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF clock_timestamp() < TIMESTAMPTZ '${SEASON_END_ISO}' AND NEW.joined_at < TIMESTAMPTZ '${SEASON_END_ISO}' THEN
        NEW.season_one_points := NEW.points;
      END IF;
      RETURN NEW;
    END $$;
    DROP TRIGGER IF EXISTS season_one_score ON players;
    CREATE TRIGGER season_one_score BEFORE INSERT OR UPDATE OF points ON players
      FOR EACH ROW EXECUTE FUNCTION vagro_season_one_score();
    UPDATE players SET season_one_points = points WHERE season_one_points IS NULL
      AND joined_at < TIMESTAMPTZ '${SEASON_END_ISO}' AND clock_timestamp() < TIMESTAMPTZ '${SEASON_END_ISO}';
    CREATE INDEX IF NOT EXISTS players_season_one_rank ON players (${SEASON_ORDER}) WHERE season_one_points IS NOT NULL;
  `);
  await pool.query(`CREATE TABLE IF NOT EXISTS privy_links (privy_id text primary key, player_id text not null, email text not null default '', at timestamptz not null default now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS drop_claims (day text not null, player_id text not null, at timestamptz not null default now(), primary key (day, player_id))`);
  await pool.query(`CREATE TABLE IF NOT EXISTS city_stats (id text primary key, points bigint not null default 0)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS city_weekly (week text not null, city text not null, points bigint not null default 0, PRIMARY KEY (week, city))`); /* #74 weekly city board: resets by week key, history kept */
  await pool.query(`CREATE TABLE IF NOT EXISTS ludo_games (id text primary key, data jsonb not null, updated_at bigint not null)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS voice_reports (id serial primary key, reporter text not null, target text not null, room text not null, reason text not null, at bigint not null)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS voice_usage (month text primary key, est_seconds double precision not null default 0, billed_seconds double precision, updated_at timestamptz default now())`); /* #1498 the month's minutes, so a deploy cannot reset the cap */
  if (SOCIAL) { // default OFF: no social DDL on boot unless SOCIAL=1 (schema change is an unapproved user choice)
    await pool.query(`CREATE TABLE IF NOT EXISTS blocks (blocker text not null, blocked text not null, at timestamptz not null default now(), primary key (blocker, blocked))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS dm_messages (id bigserial primary key, sender text not null, recipient text not null, body text not null, at timestamptz not null default now(), read_at timestamptz)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS reports (id bigserial primary key, reporter text not null, target text not null, category text not null, reason text not null, at timestamptz not null default now())`);
    await pool.query(`CREATE INDEX IF NOT EXISTS dm_messages_pair_idx ON dm_messages (sender, recipient, id)`);
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS districts (
      id text primary key, points integer not null default 0, players integer not null default 0)`);
  // stage shows + signups: approved durable scope - existing DB only, rows deleted 10 minutes after
  // a show ends or is cancelled (same keepEndedMs the in-memory sweep uses), host has 3 minutes to
  // reconnect after a restart (enforced by the sweep's bootAt grace, not by these tables).
  await pool.query(`CREATE TABLE IF NOT EXISTS event_shows (
      id text primary key, city text not null, kind text not null, title text not null,
      starts_at bigint not null, ends_at bigint not null,
      host_id text not null, host_name text not null,
      cancelled boolean not null default false, cancelled_at bigint, cancel_reason text,
      created_at bigint not null)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS event_signups (
      show_id text not null, player_id text not null, role text not null, name text not null,
      primary key (show_id, player_id))`);
  /* the schema is done: the boot client goes, and the pool the requests will use takes over */
  await boot.end();
  pool = new Pool({ connectionString: databaseUrl, ssl, max: 5, statement_timeout: 5000, query_timeout: 5000, connectionTimeoutMillis: 5000 });
  // an error on an idle pool client (dropped connection, database restart) must not crash the server
  pool.on('error', err => console.error('postgres idle client error:', describe(err)));
  return {
    kind: 'postgres',
    /* #1440 THE SCHEDULED WORK ASKS THE STORE. `pool` is declared inside this function, so a module-scope sweep that calls
       `pool.connect()` throws a ReferenceError, catches it itself, and has never done anything - the funnel sweep included, which
       is why 246 sessions still sat with `ended_at IS NULL`. These two keep the pool private and make the dependency explicit
       instead of widening a module-scope variable. */
    sweepClient: () => pool.connect(),
    pruneQuery: makeQueryAccessor((q, p) => pool.query(q, p)), /* #1445 the second argument is not optional: a wrapper that drops it turns `INSERT ... VALUES ($1,$2,$3)` into a statement with three parameters and none supplied, which Postgres rejects with 42P02 */
    showStore: true,
    async saveShow(e) {
      const r = Events.showRow(e);
      await pool.query(`INSERT INTO event_shows (id, city, kind, title, starts_at, ends_at, host_id, host_name, cancelled, cancelled_at, cancel_reason, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        ON CONFLICT (id) DO UPDATE SET cancelled=$9, cancelled_at=$10, cancel_reason=$11`,
        [r.id, r.city, r.kind, r.title, r.starts_at, r.ends_at, r.host_id, r.host_name, r.cancelled, r.cancelled_at, r.cancel_reason, r.created_at]);
    },
    async saveSignup(showId, playerId, role, name) {
      await pool.query(`INSERT INTO event_signups (show_id, player_id, role, name) VALUES ($1,$2,$3,$4)
        ON CONFLICT (show_id, player_id) DO UPDATE SET role=$3, name=$4`, [showId, playerId, role, name]);
    },
    async removeSignup(showId, playerId) { await pool.query('DELETE FROM event_signups WHERE show_id=$1 AND player_id=$2', [showId, playerId]); },
    async syncSignups(showId, memberIds) { await pool.query('DELETE FROM event_signups WHERE show_id=$1 AND NOT (player_id = ANY($2::text[]))', [showId, memberIds]); },
    async deleteShows(ids) {
      if (!ids.length) return;
      await pool.query('DELETE FROM event_signups WHERE show_id = ANY($1::text[])', [ids]);
      await pool.query('DELETE FROM event_shows WHERE id = ANY($1::text[])', [ids]);
    },
    async purgeShows(cutoff) {
      await pool.query('DELETE FROM event_signups WHERE show_id IN (SELECT id FROM event_shows WHERE LEAST(ends_at, COALESCE(cancelled_at, ends_at)) < $1)', [cutoff]);
      const r = await pool.query('DELETE FROM event_shows WHERE LEAST(ends_at, COALESCE(cancelled_at, ends_at)) < $1', [cutoff]);
      return r.rowCount;
    },
    async loadShows() {
      const shows = (await pool.query('SELECT * FROM event_shows')).rows;
      const signups = (await pool.query('SELECT * FROM event_signups')).rows;
      const byShow = {}; for (const s of signups) (byShow[s.show_id] = byShow[s.show_id] || []).push(s);
      return shows.map(row => ({ show: row, signups: byShow[row.id] || [] }));
    },
    async getPlayer(id) {
      /* test_marker is selected here because the share guard reads it off this row: it was missing from this projection, so
         pl.test_marker was always undefined in production and a marked account could publish a card. #419 */
      const r = await pool.query('SELECT id, token, name, handle, district, city, points, look, auth, pos, facts, wallet, wallet_verified AS "walletVerified", joined_at AS "joinedAt", last_seen AS "lastSeen", streak, last_day AS "lastDay", tz_offset AS "tzOffset", last_open AS "lastOpen", test_marker AS "testMarker" FROM players WHERE id=$1', [id]);
      return r.rows[0] || null;
    },
    async putPlayer(p) {
      await pool.query(`INSERT INTO players (id, token, name, district, points, look, auth, joined_at, last_seen, pos, city, streak, last_day)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (id) DO UPDATE SET name=$3, district=$4, look=$6, last_seen=$9, pos=$10, city=$11`, /* points deliberately NOT overwritten: only addPoints/payLudo change them, atomically; the streak is written by setStreak alone */
        [p.id, p.token, p.name, p.district, p.points, p.look, p.auth, p.joinedAt, p.lastSeen, p.pos || {}, p.city || 'elysiumhub', Number(p.streak) || 0, p.lastDay || null]);
    },
    /* #1459 FIRST WRITE WINS: the network a player joined from is recorded once and never rewritten by a later session from
       somewhere else, because "where did this account first appear" is the question this column answers. `AND ip_hash IS NULL`
       makes that a property of the statement rather than of the caller remembering to check. */
    async setAdultSource(id, source) {
      const src = source === 'recovery' ? 'recovery' : 'card';
      await pool.query('UPDATE players SET adult_source=$2 WHERE id=$1 AND adult_source IS NULL', [id, src]);
    },
    async setJoinIpHash(id, hash) {
      if (!hash) return;
      await pool.query('UPDATE players SET ip_hash=$2 WHERE id=$1 AND ip_hash IS NULL', [id, hash]);
    },
    async setToken(id, hashed, expectedOld) { await pool.query('UPDATE players SET token=$2 WHERE id=$1 AND token=$3', [id, hashed, expectedOld]); },
    /* #1512 THE TOKEN IS A LOOKUP KEY, SO THE BODY DOES NOT HAVE TO NAME ANYBODY. The perf route used to record the id the body
       typed; resolving the owner from the bearer token means the row belongs to the request rather than to a claim inside it.
       Both stored forms are tried because a row may be hashed or legacy plaintext (HASH_TOKENS upgrades one at a time). */
    async recordLastSuccess(name, okAt, bytes) {
      await pool.query('INSERT INTO ops_last_success (name, ok_at, bytes) VALUES ($1,$2,$3) ON CONFLICT (name) DO UPDATE SET ok_at=EXCLUDED.ok_at, bytes=EXCLUDED.bytes, at=now()',
        [String(name).slice(0, 24), okAt, bytes == null ? null : Math.round(Number(bytes))]);
    },
    async lastSuccess(name) {
      const r = await pool.query('SELECT ok_at, bytes FROM ops_last_success WHERE name=$1', [String(name).slice(0, 24)]);
      const row = r.rows[0];
      return row ? { okAt: new Date(row.ok_at).toISOString(), bytes: row.bytes == null ? null : Number(row.bytes) } : null;
    },
    async playerByToken(header) {
      const h = String(header || ''); if (!h.startsWith('Bearer ')) return null;
      const given = h.slice(7); if (!given) return null;
      /* #1518 THE STORED HASH IS NOT A BEARER. Looking the candidate up with `token = ANY([hashToken(given), given])` meant a row
         holding `h:<sha256>` matched when the client sent `h:<sha256>` itself - so a leak of that column would have been an
         authentication leak rather than a hash leak, and the second password was the first one's digest. The row is found by the
         candidate, then VERIFIED with checkToken, which hashes what was given and compares with safeEq: a hashed value presented as
         a token hashes to something else and fails. */
      const r = await pool.query('SELECT id, token FROM players WHERE token = ANY($1)', [[hashToken(given), given]]);
      const row = r.rows[0];
      return row && checkToken(row.token, header) ? { id: row.id } : null;
    },
    /* #430 a real player must not find a rig account by name: a friend request to one is a conversation with nobody.
       Marked accounts can still find each other, which is how two rigs are paired. */
    async findByName(name, includeMarked) { const r = await pool.query('SELECT id, name, handle FROM players WHERE lower(name)=lower($1) AND (test_marker IS NULL OR $2::boolean) LIMIT 3', [name, !!includeMarked]); return r.rows; }, /* #195 friends: exact name lookup */
    async findByHandle(handle, includeMarked) { const r = await pool.query('SELECT id, name, handle FROM players WHERE handle IS NOT NULL AND lower(handle)=lower($1) AND (test_marker IS NULL OR $2::boolean) LIMIT 3', [handle, !!includeMarked]); return r.rows; }, /* #242 handles: exact handle lookup, unique by index */
    async setHandle(id, handle) { await pool.query('UPDATE players SET handle=$2 WHERE id=$1', [id, handle || null]); }, /* #242 handles: the one write path for the column, used by the claim screen */
    /* #450 marking a row clears any Founder number it took by accident, in the same statement: there is no window where a
       row is marked and still numbered. Unmarking leaves the number alone - nothing is ever reissued or renumbered, so a
       gap in the sequence is the only cost, and a gap is honest where a rig holding a number is not. */
    /* one row per refused join: reason and a hashed address, never the raw address */
    async recordJoinRefusal(reason, ip) {
      /* #1459 one definition of the hash, shared with join_views and players: three inline copies would drift, and a hash that
         differs by table cannot answer the only question these columns exist for. */
      const h = ipHash(String(ip || '')) || '';
      await pool.query('INSERT INTO join_refusals (reason, ip_hash) VALUES ($1, $2)', [String(reason).slice(0, 24), h]);
    },
    async recordBootBeacon(kind, ua, detail, screen, sessionId, visitId, marked) {
      await pool.query('INSERT INTO boot_beacons (kind, ua, detail, screen, session_id, visit_id, marked) VALUES ($1,$2,$3,$4,$5,$6,$7)', [String(kind).slice(0, 40), String(ua || '').slice(0, 200), String(detail || '').slice(0, 200), String(screen || '').slice(0, 20), String(sessionId || '').slice(0, 40) || null, String(visitId || '').slice(0, 40) || null, !!marked]);
    },
    async recordJoinView(ua, referrer, rig, ip, visit) {
      const h = ipHash(String(ip || '')) || ''; /* #1459 the same definition as recordJoinRefusal and players.ip_hash */
      /* #1693 THE FLAG IS DECIDED ON BEHAVIOUR, NOT ON THE USER AGENT. A person opens the card once, or a few times while deciding;
         an address producing view after view in an hour is a machine whatever string it sends. Measured on 1 Jan: 185 of 259
         unflagged rows came from seven Linux addresses, one of them 167 views in six hours. The count is taken before the insert so
         the row being written is not in it, and a row is flagged rather than refused or deleted, so the filter can be re-read. */
      let recent = 0;
      if (h) { try { const r = await pool.query(`SELECT count(*)::int AS n FROM join_views WHERE ip_hash=$1 AND at > now() - interval '1 hour'`, [h]); recent = (r.rows[0] && r.rows[0].n) || 0; } catch (e) { recent = 0; } }
      const flag = flagForView({ marked: !!rig, recentFromAddress: recent });
      await pool.query('INSERT INTO join_views (ua, referrer, rig, ip_hash, visit_id, flag_reason) VALUES ($1,$2,$3,$4,$5,$6)', [String(ua || '').slice(0, 200), String(referrer || '').slice(0, 200), flag.rig, h, visit ? String(visit).slice(0, 40) : null, flag.reason]);
    },
    /* #1702 THE SECOND SIGNAL LANDS ON THE ROW THE FIRST ONE WROTE. One row per view: the update targets the newest row for this
       visit id and address, so a reloaded card gets its own row and a late beacon cannot attach itself to somebody else's view.
       The flag only ever upgrades - a row already flagged keeps its own reason - because the reasons are answers to different
       questions and the first one to say "machine" is the one a reader should see. */
    async recordJoinViewDwell(ip, visit, dwellMs, hands, scrolled) {
      const h = ipHash(String(ip || '')) || '';
      const v = String(visit || '').slice(0, 40);
      if (!h || !v) return;
      const d = Math.max(0, Math.min(600000, Math.round(Number(dwellMs) || 0)));
      const n = Math.max(0, Math.min(100000, Math.round(Number(hands) || 0)));
      const sc = !!scrolled;
      /* #1703 the quiet views this address has already made, counted before this row is written: one quiet view is a reader, and
         a slow loop is the same view over and over. */
      let priorIdle = 0;
      try {
        const r = await pool.query(`SELECT count(*)::int AS n FROM join_views WHERE ip_hash=$1 AND at > now() - interval '1 hour'
          AND dwell_ms >= $2 AND COALESCE(pointer_downs,0) = 0 AND scrolled IS NOT TRUE`, [h, NO_INTERACTION_MS]);
        priorIdle = (r.rows[0] && r.rows[0].n) || 0;
      } catch (e) { priorIdle = 0; }
      const flag = flagForDwell({ dwellMs: d, hands: n, scrolled: sc, priorIdleFromAddress: priorIdle });
      /* #1712 the behaviour signal is the only thing that can move a view out of the human count, so when it fires it also takes
         the reason - a row labelled address-rate that was then excluded for having no hand on it should say which one excluded it.
         A marked row keeps its own reason: it was already out of the count before any of this. */
      await pool.query(`UPDATE join_views SET dwell_ms=$3, pointer_downs=$4, scrolled=$5,
          rig = rig OR $6, flag_reason = CASE WHEN $6 THEN $7 WHEN flag_reason IS NULL THEN NULL ELSE flag_reason END
        WHERE id = (SELECT id FROM join_views WHERE visit_id=$1 AND ip_hash=$2 ORDER BY at DESC LIMIT 1)`, [v, h, d, n, sc, flag.rig, flag.reason]);
    },
    async setTestMarker(id, marker) { await pool.query('UPDATE players SET test_marker=$2, founder_no = CASE WHEN $2::text IS NULL THEN founder_no ELSE NULL END WHERE id=$1', [id, marker || null]); },
    async setStreak(id, streak, day) { await pool.query('UPDATE players SET streak=$2, last_day=$3 WHERE id=$1', [id, streak, day]); },
    /* #1480 one row per player per day, incremented only by a route that awarded something. `bumpDay` takes the fields to add,
       so a caller cannot write a day the server did not see: there is no setter for the boolean, only counters. */
    async bumpDay(id, day, f) {
      const b = f || {};
      await pool.query(`INSERT INTO kept_days (player_id, day, collects, stamps, chats, cities, metres) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (player_id, day) DO UPDATE SET
          collects = kept_days.collects + $3, stamps = kept_days.stamps + $4, chats = kept_days.chats + $5,
          cities = ARRAY(SELECT DISTINCT unnest(kept_days.cities || $6::text[])), metres = kept_days.metres + $7`,
        [id, day, Number(b.collects) || 0, Number(b.stamps) || 0, Number(b.chats) || 0, Array.isArray(b.cities) ? b.cities : [], Number(b.metres) || 0]);
    },
    async dayRow(id, day) { const r = await pool.query('SELECT collects, stamps, chats, metres FROM kept_days WHERE player_id=$1 AND day=$2', [id, day]); return r.rows[0] || null /* #1526 `cities` is not read: no route writes it, and a column that is only read is a column that looks alive */; },
    async recordLegacy410(id, marked) { await pool.query('INSERT INTO legacy_410s (player_id, marked) VALUES ($1,$2)', [id, !!marked]); },
    async setTz(id, off) { await pool.query('UPDATE players SET tz_offset=$2 WHERE id=$1 AND tz_offset<>$2', [id, Number(off) || 0]); }, /* #375 one write, only when it changes */ /* #304 the one write path for the streak columns */ /* #247 bookkeeping only: marks a row created by a browser test, never read by the game */
    /* #312 the one write path for the funnel column: first touch only, so at most one write per step per player, ever */
    async markProgress(id, step) { await pool.query("UPDATE players SET progress = progress || jsonb_build_object($2::text, $3::bigint) WHERE id=$1 AND NOT (progress ? $2)", [id, step, Date.now()]); },
    /* #343 the funnel has two clocks and they do not agree. progress.<step> is when the SERVER first received the news (up to a
       ping interval late, and the rows show it lagging the client's own move and stamp times by 0.2-0.4 s); funnel_sessions.
       first_*_ms is the client's milliseconds from the tap, which is the clock a player experiences. Measured on the two real
       sessions: Dinkan's first pickup is 7.4 s on the receipt clock and 28.2 s on the client clock. So the client's number is
       copied into progress under its own key, first touch only, and every table that says "when" can read one clock. */
    /* #486 the same rule as funnelMark, because this is the second door to the same number: a duration that arrived negative is
       a clock that jumped, not a player who moved before the tap. Math.round(Number(-5) || 0) is -5 - `|| 0` only catches NaN -
       so the column beside it refused the value while this profile field kept it. Refused here too. */
    /* #493 whether this player is being told they are a founder for the first time: one jsonb key, written once, and the
       answer is the write's own rowCount rather than a value the caller has to re-read. The gate for a once-ever moment has to
       be server-side, because a local mark plays twice on a second device. */
    async markProgressFirst(id, key) {
      const r = await pool.query("UPDATE players SET progress = progress || jsonb_build_object($2::text, $3::bigint) WHERE id=$1 AND NOT (progress ? $2) RETURNING id", [id, key, Date.now()]);
      return r.rowCount > 0;
    },
    async markProgressClock(id, key, ms) {
      const n = Math.round(Number(ms));
      if (!Number.isFinite(n) || n < 0) return;
      await pool.query("UPDATE players SET progress = progress || jsonb_build_object($2::text, $3::bigint) WHERE id=$1 AND NOT (progress ? $2)", [id, key, n]);
    },
    /* #344 one position row per player per five seconds, and the guard is in the statement rather than in memory: a restart or a
       second dyno cannot double-write, and the (player_id, ts) index makes the check a single index probe. */
    /* #1424ze accept a claimed step against the point this player last left with the server, and keep the new point. The clock is
       the database's own now(), never the client's. Returns the accepted point, or the point the server still believes when the step
       is refused - a refusal that does not say where the server thinks the player is leaves the client out of step forever. */
    async acceptPosition(id, city, x, z, maxSpeed, opts) {
      const nx = Number(x), nz = Number(z);
      if (!Number.isFinite(nx) || !Number.isFinite(nz)) return { ok: false, reason: 'no-position', at: null };
      /* #1494 THE 60 s CAP IS A RECONNECT ALLOWANCE, and its size depends on the speed it is multiplied by: at the old 24 m/s default
         one silent minute bought 1,452 m; at walking it buys 312 m. The number beside the constant is the one that matters. */
      const dtCap = 60;
      /* #1507 THE PING CANNOT CHANGE THE CITY, AND THE ANCHOR RESET IS WHY. The statement used to carry a second branch in its WHERE
         that accepted a city change at any distance and reset last_x/last_z with it. THAT BRANCH IS NOT IN THIS FILE ANY MORE and the
         statement below has seven parameters and no eighth - a reader looking for it will not find it, and should not quote this
         paragraph as the live rule. It was removed because one request from Kerala -
         `{city:'tokyo', x:0, z:0}` - put the player at Tokyo's origin with a fresh movement anchor, so the next ping could be
         anywhere there and the gate had nothing to compare against: the whole distance bound, the walking default and the 250 m cap
         were bypassed by a field, and the `travelled` and `city` funnel steps were paid for it. A FIELD THAT SILENTLY CHANGES A
         GATE'S PRECONDITION DOES NOT BELONG ON THE HOT PATH. The anchor reset is necessary because coordinates are per city - which
         is exactly why the change itself must be EARNED rather than free.
         THE `OR (...)` BRANCH IS DELETED BECAUSE IT IS NOW DEAD, NOT BECAUSE IT WAS WRONG WHEN IT WAS WRITTEN: the ping route refuses
         a city change before it gets here (#1507), and the collect passes `sameCityOnly=true`, so no caller can reach it.
         THE ROUTE THAT CHANGES A CITY EXISTS AND IS `POST /api/travel` (#1508): it issues a single-use, account-bound token, and the
         ping consumes it before `moveCity` writes the city and resets the anchor. An earlier version of this comment said there was no
         such route, which was true for about an hour and then read as a description of the file - a comment claiming a feature does
         not exist is the one a future reader deletes working code on the strength of.
         WHAT IS STILL WRONG, RECORDED HERE BECAUSE THIS IS WHERE THE WORD APPEARS: the token is RATE-LIMITED, NOT EARNED. Its cost is
         `citySeenBefore(from, now - TRAVEL_PRESENCE_MS)` (60 s in the city) plus four tokens an hour - a throughput limit on an abuse,
         not a cost - so a client that stands still for a minute can hop, reset its anchor for free and bank up to 250 route metres on
         the journey ping. "Earned" is the word this comment used to use and it was not true; see the queue for the journey that makes
         it true (a token that changes the city only once distance/speed has elapsed, crediting the metres actually walked). */
      const sameCity = !!(opts && opts.sameCityOnly);
      const r = await pool.query(`UPDATE players SET last_x=$2, last_z=$3, last_ts=now(), last_city=$4
        WHERE id=$1 AND (last_ts IS NULL OR last_x IS NULL
          OR (last_city IS NOT DISTINCT FROM $4 AND sqrt((last_x-$2::real)^2 + (last_z-$3::real)^2) <= $5 * LEAST($6, GREATEST(0, EXTRACT(EPOCH FROM (now()-last_ts)))) + $7))
        RETURNING last_x, last_z, last_city, last_ts`,
        [id, nx, nz, city || null, Number.isFinite(maxSpeed) ? maxSpeed : 24, dtCap, 12]);
      if (r.rowCount > 0) return { ok: true, reason: 'ok', at: { x: nx, z: nz, city: city || null, ts: r.rows[0].last_ts } };
      const p = await pool.query('SELECT last_x, last_z, last_city, last_ts FROM players WHERE id=$1', [id]);
      const row = p.rows[0] || {};
      /* the reason is read from what the row actually holds, not assumed: a payout refused for the wrong city is a different fact
         from a step that was too fast, and reporting one as the other is how a wrong sentence reaches a player. */
      const reason = (sameCity && row.last_city && row.last_city !== (city || null)) ? 'wrong-city' : 'too-fast';
      return { ok: false, reason, at: { x: row.last_x, z: row.last_z, city: row.last_city, ts: row.last_ts } };
    },
    async recordPosition(id, city, x, z) {
      await pool.query(`INSERT INTO positions (player_id, city, x, z) SELECT $1,$2,$3,$4 WHERE NOT EXISTS (SELECT 1 FROM positions WHERE player_id=$1 AND ts > now() - interval '5 seconds')`,
        [id, city || null, Number(x) || 0, Number(z) || 0]);
    },
    /* #381 the day a traveler was met is the player's own day, the same clock the streak uses */
    async claimTraveler(playerId, city, day) { const r = await pool.query('INSERT INTO traveler_meets (player_id, city, day) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING player_id', [playerId, city, day]); return r.rowCount > 0; }, /* #1385 the same method was written twice in this object literal; the second copy won and the first was dead */
    /* #241b the same fix one surface over: the traveler meet row and its payout move together, so a met traveler can never
       be recorded with no points. Taken as part of the #241 work rather than as its own issue. */
    async claimTravelerPaid(playerId, city, day, points) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const ins = await c.query('INSERT INTO traveler_meets (player_id, city, day) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING player_id', [playerId, city, day]);
        if (!ins.rowCount) {
          const p = await c.query('SELECT points FROM players WHERE id=$1', [playerId]);
          await c.query('COMMIT');
          return { first: false, total: p.rows[0] ? Number(p.rows[0].points) : null };
        }
        const up = await c.query('UPDATE players SET points = LEAST($3, points::bigint + $2)::int WHERE id=$1 RETURNING points, COALESCE(city, \'elysiumhub\') AS city, test_marker', [playerId, points, POINT_CAP]);
        if (!up.rows[0]) { await c.query('ROLLBACK'); return { first: false, total: null }; }
        if (!up.rows[0].test_marker && Number(points) > 0) {
          await c.query('INSERT INTO city_points (player_id, city, points) VALUES ($1,$2,$3) ON CONFLICT (player_id, city) DO UPDATE SET points = city_points.points + $3', [playerId, up.rows[0].city, Number(points)]);
        }
        await c.query('COMMIT');
        return { first: true, total: Number(up.rows[0].points) };
      } catch (e) { try { await c.query('ROLLBACK'); } catch { /* best effort */ } throw e; } finally { c.release(); }
    },
    /* #382 the most recent real arrival in a city, excluding the player asking */
    /* #383 the traveler is a person: an arrival by a marked automation account is not someone a player can meet */
    /* #385 what changed for this player since a moment, counted from real rows only: real arrivals in their city, real
       postcards at landmarks they have stamped. Nothing generated, and nothing when nothing happened. */
    async welcomeSince(playerId, city, since) {
      const arr = await pool.query(`SELECT COUNT(*)::int AS n FROM arrivals a JOIN players p ON p.id=a.player_id
        WHERE a.city=$1 AND a.player_id<>$2 AND a.joined_at > $3 AND p.test_marker IS NULL`, [city, playerId, since]);
      const pc = await pool.query(`SELECT COUNT(*)::int AS n FROM postcards q JOIN players p ON p.id=q.player_id
        WHERE q.at > $2 AND q.player_id<>$1 AND NOT q.hidden AND p.test_marker IS NULL AND q.city IN (SELECT city FROM stamps WHERE player_id=$1)`, [playerId, since]);
      return { arrivals: arr.rows[0] ? arr.rows[0].n : 0, postcards: pc.rows[0] ? pc.rows[0].n : 0 };
    },
    async markOpened(id) { await pool.query('UPDATE players SET last_open=now() WHERE id=$1', [id]); },
    /* #334 the last arrival a player can be shown has to be a person: the same three things that slip past test_marker IS NULL
       (our QA names, a headless Chrome probe, a curl probe) are excluded here too, because this row is now read out to a player
       as a person who stood there. No human arrival means no row, and the client leaves the slot empty. */
    async recentArrival(city, excludeId) { const r = await pool.query(`SELECT a.player_id, a.joined_at, a.from_city FROM arrivals a JOIN players p ON p.id=a.player_id WHERE a.city=$1 AND a.player_id<>$2 AND p.test_marker IS NULL AND p.name NOT ILIKE '% QA' AND coalesce(p.ua,'') NOT ILIKE '%curl/%' AND coalesce(p.ua,'') NOT ILIKE '%HeadlessChrome%' ORDER BY a.joined_at DESC LIMIT 1`, [city, excludeId]); return r.rows[0] || null; },
    /* #380 the first stamp of a landmark: the insert is the test, so two taps in flight can only pay once */
    /* #303 incident 2: how many landmarks this player has ever stamped. The daily goal store counts today, so it cannot
       tell a first-ever stamp from a first-of-the-day one, and the return line needs the lifetime answer. */
    async stampsCount(playerId) { const r = await pool.query('SELECT COUNT(*)::int AS n FROM stamps WHERE player_id=$1', [playerId]); return r.rows[0] ? r.rows[0].n : 0; },
    /* #349 which spires this player has already stamped. The count alone could not answer the question the mission asks - "is this
       spire done?" - so a returning player was told to walk to one that pays nothing. One indexed read per login. */
    async stampedCities(playerId) { const r = await pool.query('SELECT city FROM stamps WHERE player_id=$1', [playerId]); return r.rows.map(x => x.city); },
    async claimStamp(playerId, city) {
      const r = await pool.query('INSERT INTO stamps (player_id, city) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING player_id', [playerId, city]);
      if (r.rowCount > 0) await pool.query('UPDATE players SET reached_stamp=true WHERE id=$1', [playerId]); /* #598 */
      return r.rowCount > 0;
    },
    /* #241 the stamp row and the points move together or not at all. The old order inserted the row and paid afterwards, so
       a failed payout left a stamped city with no points, and the retry paid nothing because the row was already there -
       there is no DELETE for a stamp anywhere, so that loss was permanent. One transaction, both writes, same reward. */
    async claimStampPaid(playerId, city, points, day) { /* #1489 the day row is written in the SAME transaction as the award */
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const ins = await c.query('INSERT INTO stamps (player_id, city) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING player_id', [playerId, city]);
        if (!ins.rowCount) {
          const p = await c.query('SELECT points FROM players WHERE id=$1', [playerId]);
          await c.query('COMMIT');
          return { first: false, total: p.rows[0] ? Number(p.rows[0].points) : null };
        }
        const up = await c.query('UPDATE players SET points = LEAST($3, points::bigint + $2)::int, reached_stamp = true WHERE id=$1 RETURNING points, COALESCE(city, \'elysiumhub\') AS city, test_marker', [playerId, points, POINT_CAP]); /* #598 the stamp path is the only place that can set it honestly */
        if (!up.rows[0]) { await c.query('ROLLBACK'); return { first: false, total: null }; }
        if (!up.rows[0].test_marker && Number(points) > 0) {
          await c.query('INSERT INTO city_points (player_id, city, points) VALUES ($1,$2,$3) ON CONFLICT (player_id, city) DO UPDATE SET points = city_points.points + $3', [playerId, up.rows[0].city, Number(points)]);
        }
        /* #1489 EVERYTHING THAT WAS PAID IS COUNTED, in the same transaction. The award above and this row commit together, so a
           failure here rolls the payout back and the client gets an error it can retry - instead of the player being paid and the
           pill staying dark, which is the failure the morning was spent removing, arriving from the other side. */
        if (day) await c.query(`INSERT INTO kept_days (player_id, day, stamps) VALUES ($1,$2,1) ON CONFLICT (player_id, day) DO UPDATE SET stamps = kept_days.stamps + 1`, [playerId, day]);
        await c.query('COMMIT');
        return { first: true, total: Number(up.rows[0].points) };
      } catch (e) { try { await c.query('ROLLBACK'); } catch { /* best effort; the throw below is the truth */ } throw e; } finally { c.release(); }
    },
    /* #372 postcards: one line per card, screened before it is written, read newest-first for a city */
    async addPostcard(city, playerId, fromCity, text) {
      const c = CITIES.find(x => x[0] === fromCity);
      const r = await pool.query('INSERT INTO postcards (city, player_id, from_city, from_country, text) VALUES ($1,$2,$3,$4,$5) RETURNING id, city, from_city, from_country, text, at', [city, playerId, c ? c[1] : null, c ? c[3] : null, text]);
      return r.rows[0];
    },
    /* #386 a read is a row: the first time a player sees someone else's card it is recorded, once */
    /* #429 a read is recorded only between accounts of the same kind: a rig reading a real player's line must never tell that
       person a human read it, and two rig accounts must still be able to prove the loop. */
    async recordReads(cardIds, viewerId) { for (const id of cardIds) { try { await pool.query(`INSERT INTO postcard_reads (postcard_id, player_id)
      SELECT q.id,$2 FROM postcards q JOIN players a ON a.id=q.player_id JOIN players v ON v.id=$2
      WHERE q.id=$1 AND q.player_id<>$2 AND ((a.test_marker IS NULL) = (v.test_marker IS NULL)) ON CONFLICT DO NOTHING`, [id, viewerId]); } catch { /* a read is never worth a failed page */ } } },
    async readsSince(playerId, since) { const r = await pool.query('SELECT COUNT(*)::int AS n FROM postcard_reads r JOIN postcards q ON q.id=r.postcard_id WHERE q.player_id=$1 AND r.player_id<>$1 AND r.at > $2', [playerId, since]); return r.rows[0] ? r.rows[0].n : 0; },
    /* #387 how many real lines stand at this landmark, excluding the asker's own and excluding automation */
    /* #427 the count must describe the same set the list shows, or the card says "2 of 3 shown" about two different sets.
       Same filter as cityPostcards: real lines, plus marked ones for a marked reader. */
    async cityPostcardCount(city, viewerIsTest) { const r = await pool.query(`SELECT COUNT(*)::int AS n FROM postcards q JOIN players p ON p.id=q.player_id WHERE q.city=$1 AND NOT q.hidden AND (p.test_marker IS NULL OR $2::boolean)`, [city, !!viewerIsTest]); return r.rows[0] ? r.rows[0].n : 0; },
    /* #390 a line is shown with who wrote it and where they are from - their passport country, never the city the card sits in.
       A writer with no country gets no country: an empty space is honest, a constant is not. */
    /* #426 a writer sees their own line, marked as theirs, and a marked test account also sees the other marked accounts'
       lines: without that, two rig accounts can never prove the read loop, and the first proof of it would have to be a
       real person. Real players still only ever see real lines. */
    async cityPostcards(city, limit, viewerId, viewerIsTest) {
      const r = await pool.query(`SELECT q.id, q.city, q.text, q.at, p.name AS author, p.district, q.player_id
        FROM postcards q JOIN players p ON p.id=q.player_id
        WHERE q.city=$1 AND NOT q.hidden AND (p.test_marker IS NULL OR $3::boolean) ORDER BY q.at DESC LIMIT $2`,
        [city, Math.max(1, Math.min(10, limit || 3)), !!viewerIsTest]);
      return r.rows.map(x => { const d = DISTRICTS.find(t => t[0] === x.district); return { id: x.id, city: x.city, text: x.text, at: x.at, author: x.author || null, country: d ? d[1] : null, mine: viewerId ? x.player_id === viewerId : false }; });
    },
    /* #426 the author's receipts: which cities someone read their line in, handed over once and then marked told */
    async takeReadReceipts(playerId) {
      const r = await pool.query(`UPDATE postcard_reads r SET seen_by_author=true FROM postcards q
        WHERE q.id=r.postcard_id AND q.player_id=$1 AND r.player_id<>$1 AND NOT r.seen_by_author
        RETURNING q.city`, [playerId]);
      const cities = [...new Set(r.rows.map(x => x.city))];
      return { cities, n: r.rows.length };
    },
    /* #399 share cards: store the bytes the phone drew, keep only the newest 20 per player */
    async putShareCard(id, playerId, city, atSlug, title, jpeg) {
      await pool.query('INSERT INTO share_cards (id, player_id, city, at_slug, title, jpeg, bytes) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, playerId, city, atSlug || null, title || null, jpeg, jpeg.length]);
      await pool.query(`DELETE FROM share_cards WHERE player_id=$1 AND id NOT IN (SELECT id FROM share_cards WHERE player_id=$1 ORDER BY created_at DESC LIMIT 20)`, [playerId]);
    },
    async getShareCard(id) { const r = await pool.query('SELECT id, player_id, city, at_slug, title, jpeg, bytes FROM share_cards WHERE id=$1', [id]); return r.rows[0] || null; },
    /* #1464 one increment, one row, never on the request path: a counter that could fail a card would be a worse trade than no
       counter. `kind` is 'page' or 'image' and nothing else reaches this. */
    async countShareView(id, kind) { try { await pool.query(kind === 'image' ? 'UPDATE share_cards SET image_views = image_views + 1, last_view_at = now() WHERE id = $1' : 'UPDATE share_cards SET page_views = page_views + 1, last_view_at = now() WHERE id = $1', [id]); shareViewWrites.ok++; } catch { shareViewWrites.failed++; /* a counter never breaks a card, and a failed count is counted (#1464) */ } },
    /* #373 a report is one tap and one row per player per card; the second report hides the card from every reader */
    async reportPostcard(cardId, playerId) {
      /* #1388 a report is a claim about a card that exists. Nothing here checked that, and a card id is public (it is in the
         card's own row and in the reads it takes), so any id - a forged one, or one from a list that is no longer current -
         came back `{ok:true, reports:1}` and the client took the card off the screen with "Reported". The id is checked
         against postcards before the report is written, so a report nobody can see is neither confirmed nor stored. */
      const card = await pool.query('SELECT id FROM postcards WHERE id=$1', [cardId]);
      if (!card.rowCount) return null;
      await pool.query('INSERT INTO postcard_reports (postcard_id, player_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [cardId, playerId]);
      const r = await pool.query('SELECT count(*)::int AS n FROM postcard_reports WHERE postcard_id=$1', [cardId]);
      const n = r.rows[0].n;
      if (n >= 2) await pool.query('UPDATE postcards SET hidden=true WHERE id=$1', [cardId]);
      return { reports: n, hidden: n >= 2 };
    },
    /* #464 first reason wins: the label is written at the first request that can see the browser, and a later request must not
       overwrite the reason a rule matched with a weaker one. */
    async setJoinSuspect(id, reason) { if (!reason) return; await pool.query('UPDATE players SET join_suspect=$2 WHERE id=$1 AND join_suspect IS NULL', [id, String(reason).slice(0, 40)]); },
    async setArrivalInfo(id, ua, referrer) { await pool.query('UPDATE players SET ua=$2, referrer=$3 WHERE id=$1', [id, (ua||'').slice(0,300), (referrer||'').slice(0,300)]); },
    async recordArrival(playerId, ua, referrer, city) { await pool.query('INSERT INTO arrivals (session_id, player_id, city, ua, referrer) VALUES ($1,$1,$2,$3,$4) ON CONFLICT (session_id) DO NOTHING', [playerId, city||null, (ua||'').slice(0,300), (referrer||'').slice(0,300)]); },
    /* #310 the funnel is its own table. arrivals feeds the welcome line and the traveler card, both of which read one row
       per player; asking it to hold one row per page load broke those two. This table means one thing: a page load. */
    async funnelInsert(playerId, sid, city, visit) {
      const sk = playerId + ':' + String(sid || '').slice(0, 24);
      /* #598 two writes, both about the row being opened. First: the previous session, if it never got an end, ends at its own
         last ping - a session that stopped by closing the tab and one that stopped by travelling were the same row before this.
         Second: previous_session_exists is computed BEFORE the insert, so it answers "had this account been here before", which
         is the property the return question needs and which a date comparison against joined_at could not give. */
      await pool.query('UPDATE funnel_sessions SET ended_at = COALESCE(last_ping_at, started_at) WHERE player_id=$1 AND session_id<>$2 AND ended_at IS NULL', [playerId, sk]);
      await pool.query('INSERT INTO funnel_sessions (session_id, player_id, city, previous_session_exists, visit_id) VALUES ($1,$2,$3,EXISTS(SELECT 1 FROM funnel_sessions WHERE player_id=$2),$4) ON CONFLICT (session_id) DO NOTHING',
        [sk, playerId, city || null, visit ? String(visit).slice(0, 40) : null]);
    },
    /* #1424h the fact the greeting stands on, read back for the session this request is in. previous_session_exists is
       computed at the insert from rows that existed before it, so this answers "had this account been here before this page
       load". null means there is no row for the session, which the client treats as unanswered rather than as false. */
    async sessionReturned(playerId, sid) {
      const r = await pool.query('SELECT previous_session_exists FROM funnel_sessions WHERE session_id=$1', [playerId + ':' + String(sid || '').slice(0, 24)]);
      return r.rows.length ? r.rows[0].previous_session_exists === true : null;
    },
    /* #1431 the time of the last session that is not this one. `sessionReturned` answers whether an earlier session existed; the
       greeting needs to know how long ago it was, because a reload ten seconds later is not a return. Null when there is no
       earlier row or the read fails, and isReturn falls back to account age then rather than guessing. */
    async lastSessionBefore(playerId, sid) {
      /* #1432 the last SIGN OF LIFE, not the last session's start. A player who plays for forty minutes and then reloads has a
         forty-minute "gap" if this reads started_at, so they are greeted without ever having left - the same false greeting as
         the account-age rule, one size smaller. funnelInsert already ends the previous session at COALESCE(last_ping_at,
         started_at) before this read, so ended_at is there to read; the coalesce keeps a row that never got an end honest. */
      const r = await pool.query('SELECT max(COALESCE(ended_at, last_ping_at, started_at)) AS last_at FROM funnel_sessions WHERE player_id=$1 AND session_id <> $2',
        [playerId, playerId + ':' + String(sid || '').slice(0, 24)]);
      return r.rows.length && r.rows[0].last_at ? r.rows[0].last_at : null;
    },
    /* #310 the retention sweep is not a login's job: it runs on its own timer (see funnelSweep below), so the request that
       happens to cross the hour never pays for it. */
    /* #371 one row per page load, first city only: the sample the client measured for the load it started in. The source
       is part of the row so the funnel can read tap_source = 'input' and drop rigs, synthetic clicks and boot replays by
       construction, on top of the test_marker exclusion that already keeps machines out. */
    /* #1433 the session's goal events, written by the client on the row it is already in. A field is written once per session:
       `offered` and `changed` keep the latest goal, `reached` and `greeted` are timestamps, and nothing here can create a row -
       a session the funnel never opened is not given one by a measurement. */
    /* #1561 the refusal counter, on the session row the ping already belongs to. An UPDATE only: a session the funnel never
       opened is not given a row by a measurement (the same rule the goal marks keep). */
    async notePingRefused(playerId, sid) {
      const sk = playerId + ':' + String(sid || '').slice(0, 24);
      return pool.query('UPDATE funnel_sessions SET ping_refused = ping_refused + 1 WHERE session_id=$1 AND player_id=$2', [sk, playerId]);
    },
    /* #1650 the three visibility facts, written from the ping the client already sends. GREATEST because they are cumulative and
       pings can arrive out of order: a stale one must never walk the count back. Bounded like every other counter here. */
    async sessionVisibility(playerId, sid, v) {
      const num = (x, cap) => Math.max(0, Math.min(cap, Math.round(Number(x) || 0)));
      const n = num(v && v.n, 1000), ms = num(v && v.ms, 86400000);
      const backMs = Number(v && v.back);
      const back = Number.isFinite(backMs) && backMs > 0 ? new Date(backMs) : null;
      if (!n && !ms && !back) return { rowCount: 0 };
      const sk = playerId + ':' + String(sid || '').slice(0, 24);
      return pool.query(`UPDATE funnel_sessions SET hidden_count = GREATEST(hidden_count, $3), hidden_ms = GREATEST(hidden_ms, $4),
          hidden_back_at = GREATEST(hidden_back_at, $5) WHERE session_id=$1 AND player_id=$2`, [sk, playerId, n, ms, back]);
    },
    /* #1666 the first collect's distance, written once: COALESCE keeps the first answer, because a later collect is not the first */
    async sessionFirstCollectM(playerId, sid, m) {
      const n = Math.round(Number(m));
      if (!Number.isFinite(n) || n < 0) return { rowCount: 0 };
      const sk = playerId + ':' + String(sid || '').slice(0, 24);
      return pool.query('UPDATE funnel_sessions SET first_collect_m = COALESCE(first_collect_m, $3) WHERE session_id=$1 AND player_id=$2', [sk, playerId, Math.min(n, 100000)]);
    },
    async markSessionGoal(playerId, sid, field, goal) {
      const sk = playerId + ':' + String(sid || '').slice(0, 24);
      const col = { offered: 'goal_offered', changed: 'goal_changed_at', reached: 'goal_reached', greeted: 'greeted_at', acked: 'ping_acked_at', step_firstMoveMs: 'step_at_move', step_firstCollectMs: 'step_at_collect', step_firstStampMs: 'step_at_stamp', step_firstPlayMs: 'step_at_play' }[field];
      /* #1462s the card's three marks, each its own column: `next_thing_tapped` means the button RAN (#1462e), so it cannot share
         a column with the press that reached nothing. */
      if ({ next_thing_seen: 1, next_thing_tapped: 1, next_thing_go_failed: 1 }[field]) {
        return pool.query(`UPDATE funnel_sessions SET ${field}=$3, ${field}_at=COALESCE(${field}_at, now()) WHERE session_id=$1 AND player_id=$2`, [sk, playerId, String(goal || '').slice(0, 24)]);
      }
      if (!col) return 'rejected';
      if (field === 'offered') return pool.query('UPDATE funnel_sessions SET goal_offered=$3, goal_offered_at=COALESCE(goal_offered_at, now()) WHERE session_id=$1 AND player_id=$2', [sk, playerId, String(goal || '').slice(0, 24)]);
      /* #1563 the step fields hold a STEP NAME, not a goal key, so they are validated against the mission's own vocabulary and
         written as text. `none` is a real answer: the pill had handed the screen to the daily goals. */
      if (/^step_/.test(field)) return pool.query(`UPDATE funnel_sessions SET ${col}=$3 WHERE session_id=$1 AND player_id=$2`, [sk, playerId, String(goal || 'none').slice(0, 16)]);;
      if (field === 'reached') return pool.query('UPDATE funnel_sessions SET goal_reached=$3 WHERE session_id=$1 AND player_id=$2', [sk, playerId, String(goal || '').slice(0, 24)]);
      return pool.query(`UPDATE funnel_sessions SET ${col}=now() WHERE session_id=$1 AND player_id=$2`, [sk, playerId]);
    },
    /* #1628 the first-touch probe: booleans and counters, clamped, first value wins per column so a late or repeated report cannot
       rewrite what a session looked like at its start. `tap_source` uses the same four-value vocabulary the load sample accepts. */
    async firstTouchProbe(playerId, sid, p) {
      const sk = playerId + ':' + String(sid || '').slice(0, 24);
      const num = (v, cap) => (v === null || v === undefined || !Number.isFinite(Number(v))) ? null : Math.max(0, Math.min(cap, Math.round(Number(v))));
      const bool = (v) => (v === true || v === false) ? v : null;
      const src = p && ['input', 'input-late', 'synthetic', 'boot-replay'].includes(p.tapSource) ? p.tapSource : null;
      /* #1673 the frame sample: whole milliseconds, clamped to a second, and null when the device reported nothing - a session
         that never drew a frame has no frame time, and a zero would read as a perfect one. `frame_n` is what makes the two
         percentiles readable: a p50 from four frames is not a claim about a session. */
      /* #1674 THE CLAMP WAS BELOW THE CLIENT'S OWN BOUND, so the number the column exists for was the one it could not hold: the
         loop drops an interval of 2000 ms or more, so a stutter at 1,400 ms arrives here - and 1,000 was stored, which reads as a
         session that never went above a second. A device that stutters at 1,400 ms is exactly the device this measures. The cap
         is now the client's own bound: anything the loop can send fits, and a value above it cannot come from the client at all. */
      const ms = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? Math.min(FRAME_MS_CAP, n) : null; };
      const split = sanitiseFrameSplit(p && p.frameSplit);
      return pool.query(`UPDATE funnel_sessions SET
          hint_at_3s = COALESCE(hint_at_3s, $3), hint_at_10s = COALESCE(hint_at_10s, $4),
          pointer_downs = COALESCE(pointer_downs, $5), pointer_moves = COALESCE(pointer_moves, $6),
          pad_touches = COALESCE(pad_touches, $7), tap_source = COALESCE(tap_source, $8),
          frame_p50 = COALESCE(frame_p50, $9), frame_p95 = COALESCE(frame_p95, $10), frame_n = COALESCE(frame_n, $11),
          frame_split = COALESCE(frame_split, $12)
        WHERE session_id=$1 AND player_id=$2`,
        [sk, playerId, bool(p && p.hintAt3s), bool(p && p.hintAt10s), num(p && p.downs, 100000), num(p && p.moves, 100000), num(p && p.padTouches, 100000), src, ms(p && p.frameP50), ms(p && p.frameP95), num(p && p.frameN, 100000), split]);
    },
    async loadMark(playerId, sid, city, ms, tapMs, src, split) {
      const clamp = v => (v === null || v === undefined || !Number.isFinite(Number(v))) ? null : Math.max(0, Math.min(600000, Math.round(Number(v))));
      const a = clamp(ms);
      /* #373 an outcome, not a boolean. 'stored' and 'already' both mean the session has its sample and the client must stop
         sending it; 'rejected' means the sample can never be stored (an unusable tap source, or a value out of range) and the
         client must stop too. Only a thrown write is worth a retry, and a measurement path that retries forever is a
         measurement path that costs work on every ping for the life of the page. */
      if (a === null) return 'rejected';
      if (!['input', 'input-late', 'synthetic', 'boot-replay'].includes(src)) return 'rejected'; /* #474 input-late: the tap landed after the card had already revealed, so tap-to-playable is the player's pause, not the load */
      const sk = playerId + ':' + String(sid || '').slice(0, 24);
      /* #1668 THE SPLIT IS UNTRUSTED SHAPED JSON AND IS TREATED AS SUCH. It rides a funnel write, so it is rebuilt field by field
         with every value clamped and every label cut, rather than stored as sent: a client is not a source of truth about the
         size of a row. A split that does not fit the shape is dropped and the sample is stored without it - the load number is
         the thing that matters and it must never be lost because the extra was malformed. */
      const splitRow = sanitiseLoadSplit(split);
      const r = await pool.query(`INSERT INTO funnel_sessions (session_id, player_id, city, load_ms, load_tap_ms, load_tap_source, load_split) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (session_id) DO UPDATE SET city = COALESCE(funnel_sessions.city, EXCLUDED.city),
          load_ms = COALESCE(funnel_sessions.load_ms, EXCLUDED.load_ms),
          load_tap_ms = COALESCE(funnel_sessions.load_tap_ms, EXCLUDED.load_tap_ms),
          load_tap_source = COALESCE(funnel_sessions.load_tap_source, EXCLUDED.load_tap_source),
          load_split = COALESCE(funnel_sessions.load_split, EXCLUDED.load_split)
        WHERE funnel_sessions.load_ms IS NULL`, [sk, playerId, city || null, a, clamp(tapMs), src, splitRow]);
      /* rowCount 0 here means the row already holds a load_ms: the first sample won and there is nothing left to do */
      return r.rowCount > 0 ? 'stored' : 'already';
    },
    /* #1424zb THE CARD'S TAP DOES NOT FIT IN THE LOAD SAMPLE. On a cold arrival the city is already loaded behind the card, so the
       load sample is built at that first reveal - before the player taps Play. Rides it and the value is null for exactly the session
       the measurement exists for. So it gets its own one-value write, first value wins, and the client stops sending once it is acked. */
    async cardTapMark(playerId, sid, ms) {
      const n = Math.round(Number(ms));
      if (!Number.isFinite(n) || n < 0 || n > 600000) return 'rejected';
      const sk = playerId + ':' + String(sid || '').slice(0, 24);
      const r = await pool.query('UPDATE funnel_sessions SET card_tap_ms = $2 WHERE session_id = $1 AND card_tap_ms IS NULL', [sk, n]);
      return r.rowCount > 0 ? 'stored' : 'already';
    },
    async funnelMark(playerId, sid, key, val, city) {
      if (!{ first_move_ms: 1, first_collect_ms: 1, first_stamp_ms: 1, first_play_ms: 1 }[key]) return;
      const n = Math.round(Number(val));
      if (!Number.isFinite(n) || n < 0) return;
      const sk = playerId + ':' + sid;
      /* #310 one statement: create the row if the login's insert has not landed yet (a slow or failed GET used to lose the
         whole load) and keep the first value when it has. The ping is authenticated and rate-limited, and started_at
         defaults to now(), which FUNNEL.md already says is the insert time and not t0. */
      await pool.query(`INSERT INTO funnel_sessions (session_id, player_id, city, ${key}) VALUES ($1,$2,$3,$4)
        ON CONFLICT (session_id) DO UPDATE SET ${key} = COALESCE(funnel_sessions.${key}, EXCLUDED.${key})`, [sk, playerId, city || null, n]);
    },
    /* #598 the same actions, written to the SESSION row. arrivals keeps its one-row-per-player meaning because the welcome
       line and the traveler card read it; this is the record that makes two sessions of the same player comparable. */
    async markSession(playerId, sid, key, val, seq) {
      const sk = playerId + ':' + String(sid || '').slice(0, 24);
      const col = { moved: 'moved', stamped: 'stamped', chat: 'chat', travelled: 'travelled', goal_done: 'goal_done' }[key];
      if (col) {
        const r = await pool.query(`UPDATE funnel_sessions SET ${col}=true WHERE session_id=$1`, [sk]);
        if (!r.rowCount) await pool.query(`INSERT INTO funnel_sessions (session_id, player_id, ${col}) VALUES ($1,$2,true) ON CONFLICT (session_id) DO NOTHING`, [sk, playerId]);
        return;
      }
      if (key === 'collected') {
        /* #1571 THE HIGHEST SEQUENCE WINS, NOT THE HIGHEST NUMBER. GREATEST could not tell a stale report from a correction and
           so made every refused collect permanent; a plain assignment would let a stale report undo a real one. The report's own
           sequence is the only thing that orders them.
           #1571d THE UNSEQUENCED CASE IS NARROWER THAN IT WAS. `$3 = 0` used to win unconditionally, which reinstated the original
           bug for the whole compatibility window - and nothing ends that window. It now wins only where no sequenced report has
           ever written this row (`collected_seq = 0`): an old bundle still last-write-wins among its own reports, so its count is
           never frozen, but it can no longer overwrite a value a sequenced report set. */
        const n = Number(val) || 0, sq = Math.max(0, Number(seq) || 0);
        const r = await pool.query('UPDATE funnel_sessions SET collected=$2, collected_seq=$3 WHERE session_id=$1 AND (collected_seq < $3 OR ($3 = 0 AND collected_seq = 0))', [sk, n, sq]);
        if (!r.rowCount) await pool.query('INSERT INTO funnel_sessions (session_id, player_id, collected, collected_seq) VALUES ($1,$2,$3,$4) ON CONFLICT (session_id) DO NOTHING', [sk, playerId, n, sq]);
        return;
      }
      if (key === 'last_screen') {
        const r = await pool.query('UPDATE funnel_sessions SET last_screen=$2 WHERE session_id=$1', [sk, String(val || '').slice(0, 40)]);
        if (!r.rowCount) await pool.query('INSERT INTO funnel_sessions (session_id, player_id, last_screen) VALUES ($1,$2,$3) ON CONFLICT (session_id) DO NOTHING', [sk, playerId, String(val || '').slice(0, 40)]);
        return;
      }
      /* city and from_city stay on arrivals: they are about the journey, not the session */
    },
    /* #598 the heartbeat that gives a session an end. One indexed UPDATE by primary key per ping; the end is then the last
       ping, accurate to one ping interval, with no new client call and no new door. */
    async touchSession(playerId, sid) { await pool.query('UPDATE funnel_sessions SET last_ping_at=now() WHERE session_id=$1', [playerId + ':' + String(sid || '').slice(0, 24)]); },
    /* the only write path for an arrival's actions: four booleans, a high-water mark, and the last screen seen */
    /* #1413 the server's own record of where a player has been: the arrivals row the ping writes when the city changes. Read
       only as a second request the client has to have made - it is still the client's word, because the city in that row came
       from a ping body. */
    /* #1508 the journey: issue, count for the cap, and consume. Consuming is one UPDATE with every condition in its WHERE, so a
       token cannot be spent twice by two requests racing - the second one matches no row. */
    async travelTokenIssue(id, from, to, token, ttlSeconds, journeySeconds) {
      await pool.query(`DELETE FROM travel_tokens WHERE expires_at < now() - interval '1 hour'`);
      /* AN EXPIRED TOKEN MUST STOP BLOCKING: the partial unique index is on `used_at IS NULL`, so an unused token that has expired
         would hold the slot forever and a player who booked a journey and closed the tab could never book another. Retiring it here
         is what keeps "one outstanding" meaning "one that can still be spent". */
      await pool.query(`UPDATE travel_tokens SET used_at = now() WHERE player_id=$1 AND used_at IS NULL AND expires_at <= now()`, [id]);
      const r = await pool.query(`INSERT INTO travel_tokens (token, player_id, from_city, to_city, expires_at, arrives_at) VALUES ($1,$2,$3,$4, now() + ($5::text || ' seconds')::interval, now() + ($6::text || ' seconds')::interval) ON CONFLICT DO NOTHING RETURNING token, arrives_at`, [token, id, from, to, String(ttlSeconds), String(journeySeconds || 0)]);
      return r.rowCount > 0;
    },
    async travelTokenCount(id, sinceMs) {
      const r = await pool.query('SELECT count(*)::int AS n FROM travel_tokens WHERE player_id=$1 AND issued_at >= to_timestamp($2/1000.0)', [id, Number(sinceMs) || 0]);
      return (r.rows[0] && r.rows[0].n) || 0;
    },
    /* #1508 EVERY CONDITION IS IN THE WHERE, so a token cannot be spent twice, redirected, shared, or used after the stored city has
       moved. THE `from_city` TERM IS NOW DRIVEN: #1529 issues a journey, moves the stored city in the store's own file the way a repair
       or a rollback would, reboots, and spends the old token - refused, with the player's city unchanged. It was written because the
       state it guards is only reachable by a repair, a rollback or a future route, and a check that is enforced and never driven
       survives a refactor that breaks it, invisibly. IF A PATH THAT MOVES THE STORED CITY WITHOUT A TOKEN IS ADDED, drive it here too. */
    async travelTokenUse(id, token, from, to) {
      const r = await pool.query(`UPDATE travel_tokens SET used_at = now() WHERE token=$1 AND player_id=$2 AND from_city=$3 AND to_city=$4 AND used_at IS NULL AND expires_at > now() AND arrives_at <= now() RETURNING token`, [token, id, from, to]);
      return r.rowCount > 0;
    },
    /* #1510 one row per session: a second report for the same session is a duplicate, not a second measurement */
    async recordClientPerf(r) {
      const q = await pool.query(`INSERT INTO client_perf (session_id, player_id, why, frames, median_ms, p95_ms, worst_ms, device, conn, dpr, w, h, sha, test_marker, sampled)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT (session_id) DO NOTHING RETURNING session_id`,
        [String(r.sessionId).slice(0, 64), r.playerId || null, String(r.why || '').slice(0, 16), r.frames | 0, r.medianMs, r.p95Ms, r.worstMs, String(r.device || '').slice(0, 200), String(r.conn || '').slice(0, 24), r.dpr || null, r.w | 0, r.h | 0, String(r.sha || '').slice(0, 40) || null, r.testMarker || null, r.sampled == null ? null : (r.sampled | 0)]);
      return q.rowCount > 0;
    },
    /* #1510 the number to watch: the median of the medians over the last seven days, and the worst session's median. Aggregate only. */
    async clientPerfSummary() {
      const q = await pool.query(`SELECT count(*) FILTER (WHERE test_marker IS NULL)::int AS sessions,
        count(*) FILTER (WHERE test_marker IS NOT NULL)::int AS marked,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY median_ms) FILTER (WHERE test_marker IS NULL)::real AS p50_of_medians,
        percentile_cont(0.95) WITHIN GROUP (ORDER BY median_ms) FILTER (WHERE test_marker IS NULL)::real AS p95_of_medians,
        max(worst_ms) FILTER (WHERE test_marker IS NULL)::real AS worst_single_frame, max(at) AS last_at
        FROM client_perf WHERE at > now() - interval '7 days'`);
      const r = q.rows[0] || {};
      return { sessions: r.sessions || 0, marked: r.marked || 0, p50OfMedians: r.p50_of_medians, p95OfMedians: r.p95_of_medians, worstSingleFrame: r.worst_single_frame, lastAt: r.last_at || null };
    },
    /* #1510 "you are still on your way" is a different fact from "no such token", and the player needs the first one: a refusal that
       says only "no" leaves them sending the same ping forever. Returns seconds remaining, 0 when there is nothing outstanding. */
    async travelTokenWait(id, token, from, to) {
      const r = await pool.query(`SELECT GREATEST(0, CEIL(EXTRACT(EPOCH FROM (arrives_at - now()))))::int AS s FROM travel_tokens WHERE token=$1 AND player_id=$2 AND from_city=$3 AND to_city=$4 AND used_at IS NULL AND expires_at > now()`, [token, id, from, to]);
      return r.rows[0] ? Number(r.rows[0].s) || 0 : 0;
    },
    /* the city change itself, with the anchor reset that is the whole reason it has to be earned: coordinates are per city */
    async moveCity(id, city, x, z) {
      await pool.query('UPDATE players SET city=$2, last_x=$3, last_z=$4, last_ts=now(), last_city=$2 WHERE id=$1', [id, city, Number(x) || 0, Number(z) || 0]);
    },
    /* #1508 ATTRIBUTION, NOT DIFFICULTY: a position in this city recorded at or before `cutoff`, i.e. the player has actually BEEN here
       for that long. `citySeenSince` answers the opposite question (seen within the window) and is what the stamp asks. */
    async citySeenBefore(playerId, city, cutoffMs) {
      const r = await pool.query('SELECT 1 FROM positions WHERE player_id=$1 AND city=$2 AND ts <= to_timestamp($3/1000.0) LIMIT 1', [playerId, city, Number(cutoffMs) || 0]);
      return r.rowCount > 0;
    },
    async citySeenSince(playerId, city, sinceMs) {
      const r = await pool.query('SELECT 1 FROM arrivals WHERE session_id=$1 AND city=$2 AND updated_at > to_timestamp($3/1000.0) LIMIT 1', [playerId, city, Math.floor(Number(sinceMs) || 0)]);
      return r.rowCount > 0;
    },
    async markArrival(playerId, key, val, seq) {
      const col = { moved: 'moved', stamped: 'stamped', chat: 'chat', travelled: 'travelled', goal_done: 'goal_done' }[key];
      if (col) return pool.query(`UPDATE arrivals SET ${col}=true, updated_at=now() WHERE session_id=$1`, [playerId]);
      if (key === 'collected') { const n = Number(val) || 0, sq = Math.max(0, Number(seq) || 0); return pool.query('UPDATE arrivals SET collected=$2, collected_seq=$3, updated_at=now() WHERE session_id=$1 AND (collected_seq < $3 OR ($3 = 0 AND collected_seq = 0))', [playerId, n, sq]); } /* #1571 ordered by the report, not by the value */
      if (key === 'last_screen') return pool.query('UPDATE arrivals SET last_screen=$2, updated_at=now() WHERE session_id=$1', [playerId, String(val||'').slice(0,40)]);
      if (key === 'city') return pool.query('UPDATE arrivals SET city=$2, updated_at=now() WHERE session_id=$1', [playerId, String(val||'').slice(0,40)]);
      if (key === 'from_city') return pool.query('UPDATE arrivals SET from_city=$2, updated_at=now() WHERE session_id=$1', [playerId, String(val||'').slice(0,40)]);
      /* #298 write once: COALESCE keeps the first value, so a later ping can never move a first-touch time */
      if (key === 'first_move_ms' || key === 'first_collect_ms' || key === 'first_stamp_ms') {
        const n = Math.round(Number(val));
        if (!Number.isFinite(n) || n < 0) return;
        return pool.query(`UPDATE arrivals SET ${key}=COALESCE(${key},$2), updated_at=now() WHERE session_id=$1`, [playerId, n]);
      }
    },
    async setPlayerFact(id, key, val) { await pool.query('UPDATE players SET facts = facts || jsonb_build_object($2::text, $3::jsonb) WHERE id=$1', [id, key, JSON.stringify(val)]); },
    async setWallet(id, address, verified) { await pool.query('UPDATE players SET wallet=$2, wallet_verified=$3 WHERE id=$1', [id, address, !!verified]); },
    async founderRows() { const r = await pool.query('SELECT id, founder_no FROM players WHERE founder_no IS NOT NULL AND founder_no <= 1000 AND test_marker IS NULL ORDER BY founder_no'); /* #1462au a rig that joined unmarked once keeps a founder number; it is not a founder */ return r.rows.map(x => ({ id: x.id, no: x.founder_no })); },
    /* #248 the only way a Founder number is issued: a marked test player never gets one, and the cap is the count of numbers already out */
    async issueFounderNo(id) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT pg_advisory_xact_lock(hashtext('vagro-founder-no'))");
        /* #1495 THE LOWEST FREE NUMBER, SO A VACATED ONE IS RECOVERED RATHER THAN LOST. A number is issued to every join, and an
           account marked AFTER it joined has its number cleared (`setTestMarker`), so with `max+1` the sequence walked past it and
           the promise - "the first 1000 explorers" - broke early: on 29 Dec 424 numbers had been issued, 136 rows held one and 128
           of those were real, so 288 numbers were spent on accounts that no longer hold one and the cap would have bitten at about
           712 real players.
           The race is the one this statement already had: two concurrent joins under the advisory lock are serialised, and if the
           lock is ever dropped the partial unique index on founder_no (381) rejects the loser, whose join simply gets no number -
           exactly the resolution `max+1` had. MEASURED on the production database on 29 Dec: 0.415 ms execution, 9 shared buffers,
           one index search for the anti-join over generate_series(1,1000). It is not a cost the join path can notice. */
        const r = await c.query('SELECT g AS n FROM generate_series(1,1000) g WHERE NOT EXISTS (SELECT 1 FROM players p WHERE p.founder_no = g) ORDER BY g LIMIT 1');
        const n = r.rows[0] ? Number(r.rows[0].n) : 0;
        if (!n || n > 1000) { await c.query('COMMIT'); return null; }
        await c.query('UPDATE players SET founder_no=$2 WHERE id=$1 AND founder_no IS NULL', [id, n]);
        await c.query('COMMIT');
        return n;
      } catch (e) { try { await c.query('ROLLBACK'); } catch {} return null; }
      finally { c.release(); }
    },
    /* #1495 THE COUNT THAT DECIDES "LEFT" IS THE UNFILTERED ONE, and the inversion is the point. #398 chose `highest` for badges
       left because numbers were then issued as max+1: the count over-promised while numbers were missing from the run. Lowest-free
       makes the run have holes BY DESIGN - a vacated number is reusable - so the count of rows holding a number is now exactly how
       many numbers are unavailable, and `highest` over-states it by every hole. Both are kept, because they answer different
       questions: `held` is capacity, `claimed` is people. */
    async founderHeld() { const r = await pool.query('SELECT count(*)::int AS n FROM players WHERE founder_no IS NOT NULL'); return r.rows[0] ? r.rows[0].n : 0; },
    async founderIssued() { const r = await pool.query('SELECT count(*)::int AS n FROM players WHERE founder_no IS NOT NULL AND test_marker IS NULL'); /* #1462au the counter a player reads excludes marked accounts: 14 rig/QA rows held a number on 28 Dec */ return r.rows[0].n; },
    async founderHighest() { const r = await pool.query('SELECT coalesce(max(founder_no),0)::int AS n FROM players WHERE founder_no IS NOT NULL'); /* #1462au NOT filtered, on purpose: `highest` is the highest number issued, kept as a high-water mark and NOT as the answer to \"how many are left\" - since #1495 the run has holes by design and the count of rows holding a number is the capacity answer. badges LEFT is the cap minus this, never this itself. (The sentence here said the inverse until 28 Dec; the code was right and the comment was not, and a reader who trusted it would render 416 as remaining when 584 remain.) Numbers are issued as max+1 over EVERY row that holds one, so a marked account holding 430 consumed that number whether or not it is a person: filtering it made the board say 416 while the next join would be issued 431. */ return r.rows[0].n; },
    async playerCount() { const r = await pool.query('SELECT count(*)::int AS n FROM players'); return r.rows[0].n; },
    /* #437 the only honest population number: people since the marker became trustworthy, and everything older as a
       separate unknown bucket that is never summed into it. */
    /* #1450 the rows the rig exclusion removes, per table the cohort is computed from. Counts only, same rule as peopleCounts. */
    async rigSplit() { const r = await pool.query(rigSplitSql()); return r.rows; },
    /* WHAT A SESSION ROW IS EVIDENCE OF. Counts only, the same rule as peopleCounts, and never summed with it: a session that
       started through the boot replay and never moved off spawn is not a person who played, and a session that never played on
       a trusted tap is not one either - but the two are different facts and each keeps its own number. See arrival-state.js
       for the rule and ops/FUNNEL.md for what each state means when it is quoted. */
    async arrivalStates(since) {
      /* the rule and its SQL live together in arrival-state.js, so the module and the dashboard cannot drift - they did, on
         rows written before load_tap_source existed (#1646) */
      const r = await pool.query(ARRIVAL_STATE_SQL, [since]);
      return r.rows;
    },
    async peopleCounts(since) {
      /* #438 three people-ish numbers and one rig number, each with its own filter and never summed together:
         peopleSince is certain (unmarked, created after the marker became trustworthy);
         peopleBefore is a FLOOR, only accounts carrying evidence recorded when they were classified - a real phone user
         agent, a district chosen at join, or a join time more than an hour from any other account;
         unknownOlder is everything else older than the cutoff, and it can never move into either people number. */
      const r = await pool.query(`WITH t AS (
          SELECT id, joined_at, lag(joined_at) OVER (ORDER BY joined_at) AS prev, lead(joined_at) OVER (ORDER BY joined_at) AS nxt FROM players),
        g AS (SELECT p.*, LEAST(COALESCE(p.joined_at-t.prev, '1 day'::interval), COALESCE(t.nxt-p.joined_at, '1 day'::interval)) AS gap
          FROM players p JOIN t ON t.id=p.id),
        e AS (SELECT *, (NULLIF(btrim(COALESCE(ua,'')),'') IS NOT NULL OR (NULLIF(btrim(COALESCE(district,'')),'') IS NOT NULL AND btrim(district) <> 'none') OR gap > interval '1 hour') AS evidence FROM g)
        SELECT
          count(*) FILTER (WHERE test_marker IS NULL AND joined_at >= $1)::int AS people_since,
          count(*) FILTER (WHERE test_marker IS NULL AND joined_at <  $1 AND evidence)::int AS people_before,
          count(*) FILTER (WHERE test_marker IS NULL AND joined_at <  $1 AND NOT evidence)::int AS unknown_older,
          count(*) FILTER (WHERE test_marker IS NOT NULL)::int AS marked,
          count(*) FILTER (WHERE test_marker IS NULL AND joined_at < $1 AND NULLIF(btrim(COALESCE(ua,'')),'') IS NOT NULL)::int AS ev_ua,
          count(*) FILTER (WHERE test_marker IS NULL AND joined_at < $1 AND NULLIF(btrim(COALESCE(district,'')),'') IS NOT NULL AND btrim(district) <> 'none')::int AS ev_district,
          count(*) FILTER (WHERE test_marker IS NULL AND joined_at < $1 AND gap > interval '1 hour')::int AS ev_isolated
        FROM e`, [since]);
      return r.rows[0] || { people_since: 0, people_before: 0, unknown_older: 0, marked: 0, ev_ua: 0, ev_district: 0, ev_isolated: 0 };
    },
    /* #20 integrity check: read-only counts of rows that should never exist; never changes data */
    async integrityReport() {
      const r = await pool.query(`SELECT count(*)::int AS players,
        count(*) FILTER (WHERE points < 0)::int AS negative_points,
        count(*) FILTER (WHERE token IS NULL OR token = '')::int AS missing_token,
        count(*) FILTER (WHERE name IS NULL OR name = '')::int AS missing_name,
        count(*) FILTER (WHERE wallet_verified AND (wallet IS NULL OR wallet = ''))::int AS verified_without_wallet,
        count(*) FILTER (WHERE points >= ${POINT_CAP})::int AS at_point_cap,
        /* #448 a QA row that was never marked counts as a person everywhere test_marker is filtered. The name is the only
           signal left after the fact, so it is surfaced as a count, never used as a filter: nothing here changes what a
           player sees, it makes the gap visible the day it happens instead of at the next audit. */
        count(*) FILTER (WHERE test_marker IS NULL AND name ILIKE '%qa%')::int AS unmarked_qa_named,
        /* #1424zf #242 says handles are unique by index and no such index exists in this repo. The count is here rather than in a
           one-off query because a one-off query is a number nobody sees twice: this line already runs sixty seconds after every boot
           and then daily, so the answer arrives on its own and the index decision waits for it instead of on somebody's memory. */
        (SELECT count(*)::int FROM (SELECT handle FROM players WHERE handle IS NOT NULL GROUP BY handle HAVING count(*) > 1) d) AS duplicate_handles
        FROM players`);
      const d = await pool.query('SELECT coalesce(sum(players),0)::int AS dp FROM districts');
      return { ...r.rows[0], district_player_sum: d.rows[0].dp };
    },
    /* #448 the count behind the nightly line and /api/health. Cached for ten minutes because /api/health is fetched by
       every browser on startup and an unanchored ILIKE has no index to use: a scan on that path would be paid by players
       to answer a question that only changes when someone creates a QA account. */
    async unmarkedQaNamed() {
      const now = Date.now();
      if (qaNamedCache.n !== null && now - qaNamedCache.at < 10 * 60 * 1000) return qaNamedCache.n;
      const r = await pool.query("SELECT count(*)::int AS n FROM players WHERE test_marker IS NULL AND name ILIKE '%qa%'");
      qaNamedCache = { at: now, n: r.rows[0] ? r.rows[0].n : 0 };
      return qaNamedCache.n;
    },
    async awardDrop(day, pid, reward) {
      const result = await pool.query(`WITH claim AS (
        INSERT INTO drop_claims (day, player_id) SELECT $1, id FROM players WHERE id=$2
        ON CONFLICT DO NOTHING RETURNING player_id
      ) UPDATE players SET points = LEAST($4, points::bigint + $3)::int
        FROM claim WHERE players.id = claim.player_id`, [day, pid, reward, POINT_CAP]);
      return result.rowCount === 1;
    },
    async dropClaimCount(day) { const r = await pool.query('SELECT count(*)::int AS n FROM drop_claims WHERE day=$1', [day]); return r.rows[0].n; },
    async seasonTop(limit) {
      /* #383 the season board is a board of people: marked automation is never ranked */
      return (await pool.query(`SELECT id, name, season_one_points AS points FROM players
        WHERE season_one_points IS NOT NULL AND test_marker IS NULL ORDER BY ${SEASON_ORDER} LIMIT $1`, [limit])).rows;
    },
    async seasonRank(id) {
      const result = await pool.query(`SELECT rank, points FROM (
        SELECT id, season_one_points AS points, (row_number() OVER (ORDER BY ${SEASON_ORDER}))::int AS rank
        FROM players WHERE season_one_points IS NOT NULL AND test_marker IS NULL
      ) standings WHERE id = $1`, [id]);
      return result.rows[0] || null;
    },
    async getPrivyLink(privyId) { const r = await pool.query('SELECT privy_id, player_id, email FROM privy_links WHERE privy_id=$1', [privyId]); return r.rows[0] || null; },
    async putPrivyLink(privyId, playerId, email) { await pool.query('INSERT INTO privy_links (privy_id, player_id, email) VALUES ($1,$2,$3) ON CONFLICT (privy_id) DO UPDATE SET player_id=$2, email=$3', [privyId, playerId, email]); },
    async privyLinkOfPlayer(playerId) { const r = await pool.query('SELECT privy_id, email FROM privy_links WHERE player_id=$1 LIMIT 1', [playerId]); return r.rows[0] || null; },
    async addPoints(id, delta) {
      const r = await pool.query(`UPDATE players SET points = LEAST($3, points::bigint + $2)::int WHERE id=$1 RETURNING points, COALESCE(city,'elysiumhub') AS city, test_marker`, [id, delta, POINT_CAP]);
      const row = r.rows[0]; if (!row) return null;
      /* #384 a marked account never adds to a city total, so the city bar is a number about people from the day it starts */
      if (!row.test_marker && Number(delta) > 0) { try { await pool.query('INSERT INTO city_points (player_id, city, points) VALUES ($1,$2,$3) ON CONFLICT (player_id, city) DO UPDATE SET points = city_points.points + $3', [id, row.city, Number(delta)]); } catch { /* a city total never fails a payout */ } }
      return Number(row.points);
    },
    async bumpDistrict(id, playersDelta, pointsDelta) {
      await pool.query(`INSERT INTO districts (id, points, players) VALUES ($1, LEAST($4::int, $3), $2)
        ON CONFLICT (id) DO UPDATE SET points = LEAST($4, districts.points::bigint + $3)::int, players = districts.players + $2`,
        [id, playersDelta, pointsDelta, POINT_CAP]);
    },
    async allPlayers() {
      /* #383 a leaderboard of people: accounts created by automation are marked on the row and never listed */
      /* #396 a join is not a score: the 15-point join bonus is not something anyone did, so an account sitting on it is an empty row, not a player.
         The board lists accounts that earned something beyond joining, and automation is still never listed. */
      const r = await pool.query('SELECT id,name,district,city,points,look,auth,pos,joined_at AS "joinedAt",last_seen AS "lastSeen" FROM players WHERE test_marker IS NULL AND points > $1 ORDER BY points DESC LIMIT 50', [JOIN_BONUS]);
      return r.rows;
    },
    async districtRows() {
      const r = await pool.query('SELECT * FROM districts');
      return r.rows;
    },
    async activeCityCounts(since) {
      /* #383 one row per player, so two tabs are one person; automation never counts as someone here */
      const r = await pool.query(`SELECT COALESCE(city, 'elysiumhub') AS city, COUNT(*)::int AS n FROM players WHERE last_seen > $1 AND test_marker IS NULL GROUP BY 1`, [since]);
      const out = {}; for (const row of r.rows) out[row.city] = row.n; return out;
    },
    /* #428 a marked account is not a person standing in the world: a real player never sees its avatar, name tag or
       movement. The city count already excluded them, so before this the count said one and the world showed two.
       A marked viewer still sees marked accounts, which is what lets two rig accounts test the world together. */
    async activePlayersInCity(since, city, limit, origin, includeMarked) {
      if (origin) {
        const r = await pool.query(`SELECT id,name,district,city,points,look,pos,last_seen AS "lastSeen" FROM players
          WHERE last_seen > $1 AND COALESCE(city, 'elysiumhub') = $2
          AND (test_marker IS NULL OR $6::boolean)
          AND jsonb_typeof(pos->'x') = 'number' AND jsonb_typeof(pos->'z') = 'number'
          ORDER BY power((pos->>'x')::double precision - $4, 2) + power((pos->>'z')::double precision - $5, 2), id
          LIMIT $3`, [since, city, limit || 60, origin.x, origin.z, !!includeMarked]);
        return r.rows;
      }
      const r = await pool.query('SELECT id,name,district,city,points,look,pos,last_seen AS "lastSeen" FROM players WHERE last_seen > $1 AND COALESCE(city, \'elysiumhub\') = $2 AND (test_marker IS NULL OR $4::boolean) ORDER BY last_seen DESC LIMIT $3', [since, city, limit || 60, !!includeMarked]);
      return r.rows;
    },
    async activePlayersByIds(ids) {
      if (!ids.length) return [];
      const r = await pool.query('SELECT id, city, pos, last_seen AS "lastSeen" FROM players WHERE id = ANY($1::text[])', [ids]);
      return r.rows;
    },
    async bumpCityWeek(week, id, delta) { await pool.query(`INSERT INTO city_weekly (week, city, points) VALUES ($1,$2,$3) ON CONFLICT (week, city) DO UPDATE SET points = city_weekly.points + $3`, [week, id, delta]); },
    async cityWeekRows(week) { const r = await pool.query('SELECT city AS id, points FROM city_weekly WHERE week=$1 ORDER BY points DESC', [week]); return r.rows.map(x => ({ id: x.id, points: Number(x.points) })); },
    async bumpCity(id, delta) {
      await pool.query(`INSERT INTO city_stats (id, points) VALUES ($1,$2) ON CONFLICT (id) DO UPDATE SET points = city_stats.points + $2`, [id, delta]);
    },
    async payLudo(g, playerId, value, district, city) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query('INSERT INTO ludo_games (id, data, updated_at) VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING', [g.id, JSON.stringify(Object.assign({}, g, { rewarded: false })), Date.now()]);
        const r = await c.query('SELECT data FROM ludo_games WHERE id=$1 FOR UPDATE', [g.id]);
        if (r.rows[0] && r.rows[0].data.rewarded) { await c.query('ROLLBACK'); return false; }
        await c.query('UPDATE players SET points = LEAST($3, points::bigint + $2)::int WHERE id=$1', [playerId, value, POINT_CAP]);
        if (district !== 'none') await c.query(`INSERT INTO districts (id, points, players) VALUES ($1, LEAST($3::int, $2), 0) ON CONFLICT (id) DO UPDATE SET points = LEAST($3, districts.points::bigint + $2)::int`, [district, value, POINT_CAP]);
        await c.query(`INSERT INTO city_stats (id, points) VALUES ($1,$2) ON CONFLICT (id) DO UPDATE SET points = city_stats.points + $2`, [city, value]);
        await c.query('UPDATE ludo_games SET data=$2, updated_at=$3 WHERE id=$1', [g.id, JSON.stringify(g), Date.now()]);
        await c.query('COMMIT');
        return true;
      } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
    },
    async addBlock(a, b) { await pool.query('INSERT INTO blocks (blocker, blocked) VALUES ($1,$2) ON CONFLICT DO NOTHING', [a, b]); },
    async removeBlock(a, b) { await pool.query('DELETE FROM blocks WHERE blocker=$1 AND blocked=$2', [a, b]); },
    async blocksOf(a) { const r = await pool.query('SELECT blocked FROM blocks WHERE blocker=$1', [a]); return r.rows.map(x => x.blocked); },
    async blockPairs() { const r = await pool.query('SELECT blocker, blocked FROM blocks'); return r.rows; },
    async isBlockedEither(a, b) { const r = await pool.query('SELECT 1 FROM blocks WHERE (blocker=$1 AND blocked=$2) OR (blocker=$2 AND blocked=$1) LIMIT 1', [a, b]); return r.rowCount > 0; },
    async addDm(sender, recipient, body) { const r = await pool.query('INSERT INTO dm_messages (sender, recipient, body) VALUES ($1,$2,$3) RETURNING id, at', [sender, recipient, body]); return { id: Number(r.rows[0].id), at: new Date(r.rows[0].at).toISOString() }; },
    async dmsBetween(a, b, limit, before) { const r = await pool.query('SELECT id, sender, recipient, body, at, read_at AS "readAt" FROM dm_messages WHERE ((sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1)) AND ($4::bigint IS NULL OR id < $4) AND at >= $5 ORDER BY id DESC LIMIT $3', [a, b, limit, before == null ? null : before, new Date(dmCutoff()).toISOString()]); return r.rows.reverse().map(x => ({ id: Number(x.id), sender: x.sender, recipient: x.recipient, body: x.body, at: new Date(x.at).toISOString(), readAt: x.readAt ? new Date(x.readAt).toISOString() : null })); },
    async dmInbox(a,before){
      const r=await pool.query(`WITH visible AS (
        SELECT m.*, CASE WHEN sender=$1 THEN recipient ELSE sender END AS peer
        FROM dm_messages m WHERE (sender=$1 OR recipient=$1) AND at >= $2
      ), latest AS (SELECT DISTINCT ON (peer) * FROM visible ORDER BY peer,id DESC)
      SELECT l.peer AS id,p.name,l.id AS latest_id,l.body,l.at,
        (SELECT count(*)::int FROM visible v WHERE v.peer=l.peer AND v.recipient=$1 AND v.read_at IS NULL) AS unread
      FROM latest l JOIN players p ON p.id=l.peer
      WHERE ($3::bigint IS NULL OR l.id<$3) AND NOT EXISTS
        (SELECT 1 FROM blocks b WHERE (b.blocker=$1 AND b.blocked=l.peer) OR (b.blocker=l.peer AND b.blocked=$1))
      ORDER BY l.id DESC LIMIT 51`,[a,new Date(dmCutoff()).toISOString(),before]);
      return r.rows.map(x=>({id:x.id,name:x.name,latestId:Number(x.latest_id),body:x.body,at:new Date(x.at).toISOString(),unread:x.unread}));
    },
    async hasDmTable() { const r = await pool.query("SELECT to_regclass('public.dm_messages') IS NOT NULL AS ok"); return !!r.rows[0].ok; }, // read-only existence check: OFF never creates the table
    async purgeDms(cutoffMs) { const r = await pool.query('DELETE FROM dm_messages WHERE at < $1', [new Date(cutoffMs).toISOString()]); return r.rowCount || 0; },
    async deleteDm(id, sender) { const r = await pool.query('DELETE FROM dm_messages WHERE id=$1 AND sender=$2', [id, sender]); return (r.rowCount || 0) > 0; },
    async markDmRead(recipient, sender, ids) { if (!ids || !ids.length) return; await pool.query('UPDATE dm_messages SET read_at=now() WHERE recipient=$1 AND sender=$2 AND read_at IS NULL AND id = ANY($3::bigint[])', [recipient, sender, ids]); },
    async unreadDmCounts(a) { const r = await pool.query('SELECT sender, count(*)::int AS n FROM dm_messages WHERE recipient=$1 AND read_at IS NULL AND at >= $2 GROUP BY sender', [a, new Date(dmCutoff()).toISOString()]); return r.rows; },
    async addSocialReport(r) { await pool.query('INSERT INTO reports (reporter, target, category, reason) VALUES ($1,$2,$3,$4)', [r.reporter, r.target, r.category, r.reason]); },
    async addReport(r) { await pool.query('INSERT INTO voice_reports (reporter, target, room, reason, at) VALUES ($1,$2,$3,$4,$5)', [r.reporter, r.target, r.room, r.reason, r.at]); },
    async voiceUsageGet(month) { const r = await pool.query('SELECT est_seconds FROM voice_usage WHERE month=$1', [String(month)]); return r.rows[0] ? Number(r.rows[0].est_seconds) || 0 : 0; },
    async voiceUsageAdd(month, seconds) { const n = Number(seconds); if (!Number.isFinite(n) || n <= 0) return; await pool.query('INSERT INTO voice_usage (month, est_seconds) VALUES ($1,$2) ON CONFLICT (month) DO UPDATE SET est_seconds = voice_usage.est_seconds + EXCLUDED.est_seconds, updated_at = now()', [String(month), n]); },
    async saveGame(g) { await pool.query('INSERT INTO ludo_games (id, data, updated_at) VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET data=$2, updated_at=$3', [g.id, JSON.stringify(g), Date.now()]); },
    async deleteGame(id) { await pool.query('DELETE FROM ludo_games WHERE id=$1', [id]); },
    async loadGames() { const r = await pool.query('SELECT data FROM ludo_games WHERE updated_at > $1', [Date.now() - 60 * 60000]); return r.rows.map(x => x.data); },
    async cityRows() {
      /* #384 cumulative, per city, from real players only. It starts today and grows from zero: the old accumulator cannot be
         un-mixed from my automation, so it is retired rather than patched. */
      const r = await pool.query('SELECT city AS id, COALESCE(SUM(points),0)::int AS points FROM city_points GROUP BY 1');
      return r.rows.map(x => ({ id: x.id, points: Number(x.points) }));
    },
  };
}

function highestDmId(list) {
  let m = 0;
  if (!list) return m;
  for (let i = 0; i < list.length; i++) {
    const id = list[i] && list[i].id;
    if (typeof id === 'number' && id > m) m = id;
  }
  return m;
}
function initJson(file) {
  /* #1501 THE DEV STORE KEEPS WHAT IT WAS GIVEN, OR REFUSES LOUDLY. This used to read the file and then REPLACE the whole object
     whenever `districts` was absent, so a fixture of `{players, voiceUsage}` was silently discarded and the server correctly read zero
     from an empty store. That cost two runs hunting a bug in code that was fine, because a store that throws away your data without
     saying so is indistinguishable from a store that never had it. Now: a file that is present but unreadable is a refusal, not a fresh
     start (starting empty would overwrite it on the first save); a key that is present is kept; a key that is absent gets its default. */
  let data = null, unreadable = null;
  if (fs.existsSync(file)) {
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { unreadable = err; }
    if (unreadable) throw new Error('store file ' + file + ' could not be parsed (' + str(unreadable, 'message') + '); refusing to start on an empty store that would overwrite it');
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('store file ' + file + ' does not hold an object; refusing to replace it with an empty store');
  }
  data = Object.assign({ players: {}, districts: {} }, data || {});
  for (const key of ['players', 'districts']) {
    if (data[key] === undefined) data[key] = {};
    else if (!data[key] || typeof data[key] !== 'object' || Array.isArray(data[key])) throw new Error('store file ' + file + ' has a ' + key + ' key that is not an object: ' + JSON.stringify(data[key]));
  }
  if (Array.isArray(data.dms) && data.dms.length) data.dmSeq = Math.max(data.dmSeq || 0, highestDmId(data.dms)); // id high-water is seeded at load, before any retention purge can remove the highest ids (legacy files have no dmSeq)
  const save = () => {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  };
  function recordSeasonScore(p) {
    if (Date.now() < SEASON_END && Date.parse(p.joinedAt) < SEASON_END) p.seasonOnePoints = p.points;
  }
  if (Date.now() < SEASON_END) {
    const missing = Object.values(data.players).filter(p => p.seasonOnePoints == null && Date.parse(p.joinedAt) < SEASON_END);
    for (const p of missing) recordSeasonScore(p);
    if (missing.length) save();
  }
  function seasonRows() {
    return Object.values(data.players).filter(p => p.seasonOnePoints != null).sort((a, b) =>
      b.seasonOnePoints - a.seasonOnePoints || Date.parse(a.joinedAt) - Date.parse(b.joinedAt) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  return {
    kind: 'json-file (development only - not durable on Heroku)',
    async getPlayer(id) { return data.players[id] || null; },
    async recordJoinRefusal(reason, ip) { (data.joinRefusals = data.joinRefusals || []).push({ at: Date.now(), reason, ip: String(ip || '').slice(0, 40) }); if (data.joinRefusals.length > 5000) data.joinRefusals.shift(); },
    async recordBootBeacon(kind, ua, detail, screen, sessionId, visitId, marked) { (data.bootBeacons = data.bootBeacons || []).push({ marked: !!marked, at: Date.now(), kind, ua: String(ua || '').slice(0, 200), detail: String(detail || '').slice(0, 200), screen: String(screen || '').slice(0, 20), session: String(sessionId || '').slice(0, 40) || null, visit: String(visitId || '').slice(0, 40) || null }); if (data.bootBeacons.length > 2000) data.bootBeacons.shift(); },
    async recordJoinView() {}, /* #1424j the pre-Play event is a Postgres-only record; the json-file store is development only */
    async setTestMarker(id, marker) { const p = data.players[id]; if (!p) return; if (marker) { p.testMarker = marker; p.founderNo = null; } else delete p.testMarker; save(); }, /* #450 the marker and the number move together */
    async setStreak(id, streak, day) { const p = data.players[id]; if (p) { p.streak = streak; p.lastDay = day; save(); } }, async setTz(id, off) { const p = data.players[id]; if (p) { p.tzOffset = Number(off) || 0; save(); } } /* #1496 the dev store records the offset, so a route test can see the day move */, /* #304 */
    async bumpDay(id, day, f) { const b = f || {}; const all = (data.keptDays || (data.keptDays = {})); const per = (all[id] || (all[id] = {})); const row = (per[day] || (per[day] = { collects: 0, stamps: 0, chats: 0, cities: [], metres: 0 })); /* #1480 */
      row.collects += Number(b.collects) || 0; row.stamps += Number(b.stamps) || 0; row.chats += Number(b.chats) || 0;
      row.metres += Number(b.metres) || 0; if (Array.isArray(b.cities)) for (const c of b.cities) if (!row.cities.includes(c)) row.cities.push(c); save(); },
    async dayRow(id, day) { const all = data.keptDays || {}; const per = all[id] || {}; return per[day] || null; },
    async recordLegacy410(id, marked) { const all = (data.legacy410s || (data.legacy410s = [])); all.push({ player_id: id, at: new Date().toISOString(), marked: !!marked }); save(); },
    async markProgress(id, step) { const p = data.players[id]; if (p) { p.progress = Object.assign({}, p.progress || {}); if (!(step in p.progress)) { p.progress[step] = Date.now(); save(); } } }, /* #312 funnel, first touch only */
    async markProgressFirst(id, key) { const p = data.players[id]; if (!p) return false; p.progress = Object.assign({}, p.progress || {}); if (key in p.progress) return false; p.progress[key] = Date.now(); save(); return true; }, /* #493 the development store answers the same question the same way */
    async markProgressClock(id, key, ms) { const n = Math.round(Number(ms)); if (!Number.isFinite(n) || n < 0) return; /* #486 the same refusal as the Postgres store */ const p = data.players[id]; if (p) { p.progress = Object.assign({}, p.progress || {}); if (!(key in p.progress)) { p.progress[key] = n; save(); } } }, /* #343 the client's clock, same guard */
    /* #1446 EVERY METHOD HERE IS DECLARED WITH NO PARAMETERS, so a signature drift between this store and the postgres one cannot
       show up in a dev run - and a dev run therefore proves nothing about signatures. Harmless while these do nothing; worth knowing
       before trusting a green dev session. */
    async setArrivalInfo() {}, async recordArrival() {}, async rigSplit() { return []; }, async markArrival() {}, async sweepClient() { return null; }, async pruneQuery() { return { rows: [], rowCount: 0 }; }, async citySeenSince(id, city, since) { const arr = ((data.positions || {})[id] || []); return arr.some(p => p.city === city && p.at >= since); } /* #1491 */, async citySeenBefore(id, city, cutoff) { const arr = ((data.positions || {})[id] || []); return arr.some(p => p.city === city && p.at <= cutoff); } /* #1508 */, /* #1508 the journey, mirrored so a route test drives the real path */ async travelTokenIssue(id, from, to, token, ttl, journeySeconds) { const all = (data.travelTokens || (data.travelTokens = [])); const now = Date.now(); for (let i = all.length - 1; i >= 0; i--) if (all[i].expires < now - 3600000) all.splice(i, 1); for (const t of all) if (t.player === id && !t.used && t.expires <= now) t.used = now; /* #1508 an expired token stops blocking */ if (all.some(t => t.player === id && !t.used)) return false; all.push({ token, player: id, from, to, issued: now, used: null, expires: now + Number(ttl) * 1000, arrives: now + Number(journeySeconds || 0) * 1000 }); save(); return true; }, async travelTokenCount(id, since) { return (data.travelTokens || []).filter(t => t.player === id && t.issued >= since).length; }, async travelTokenUse(id, token, from, to) { const t = (data.travelTokens || []).find(x => x.token === token && x.player === id && x.from === from && x.to === to && !x.used && x.expires > Date.now() && (x.arrives || 0) <= Date.now()); if (!t) return false; t.used = Date.now(); save(); return true; }, async travelTokenWait(id, token, from, to) { const t = (data.travelTokens || []).find(x => x.token === token && x.player === id && x.from === from && x.to === to && !x.used && x.expires > Date.now()); if (!t || !t.arrives) return 0; return Math.max(0, Math.ceil((t.arrives - Date.now()) / 1000)); }, /* #1510 the client's own frame times, one row per session, mirrored so a route test drives the real path */
    async recordClientPerf(r) { const all = (data.clientPerf || (data.clientPerf = [])); if (all.some(x => x.session === r.sessionId)) return false; all.push({ session: r.sessionId, player: r.playerId || null, why: r.why || '', frames: r.frames | 0, sampled: r.sampled == null ? null : (r.sampled | 0), median: r.medianMs, p95: r.p95Ms, worst: r.worstMs, device: r.device || '', conn: r.conn || '', dpr: r.dpr || null, w: r.w | 0, h: r.h | 0, sha: r.sha || null, marker: r.testMarker || null, at: Date.now() }); if (all.length > 500) all.splice(0, all.length - 500); save(); return true; },
    async clientPerfSummary() { const all = (data.clientPerf || []); const real = all.filter(x => !x.marker); const med = real.map(x => x.median).sort((a, b) => a - b); const q = p => med.length ? med[Math.min(med.length - 1, Math.floor(p * med.length))] : null; return { sessions: real.length, marked: all.length - real.length, p50OfMedians: q(0.5), p95OfMedians: q(0.95), worstSingleFrame: real.reduce((m, x) => Math.max(m, x.worst || 0), 0) || null, lastAt: all.length ? new Date(all[all.length - 1].at).toISOString() : null }; }, async moveCity(id, city, x, z) { const p = data.players[id]; if (!p) return; p.city = city; data.lastPos = data.lastPos || {}; data.lastPos[id] = { x: Number(x) || 0, z: Number(z) || 0, city, ts: Date.now() }; save(); } /* #1491 answered from the positions the dev store recorded, not a constant */, /* #1652 THE DEV STORE HAD NO sessionVisibility, so every route test against it measured nothing and reported success. #1188 then
       added a stub that returned { rowCount: 0 } - a plausible constant that wrote nothing, which is exactly what the pin above says
       cannot happen, and it contradicted this store's own banner: a method the dev store does not implement throws instead of
       answering. #1663 it records the three facts in memory, keyed the same way the Postgres store keys the row, so a route test
       measures a real write and can read it back out of the data file. */
    async sessionFirstCollectM(playerId, sid, m) {
      const n = Math.round(Number(m));
      if (!Number.isFinite(n) || n < 0) return { rowCount: 0 };
      const all = (data.firstCollect || (data.firstCollect = {}));
      const key = playerId + ':' + String(sid || '').slice(0, 24);
      if (all[key] != null) return { rowCount: 0 };
      all[key] = Math.min(n, 100000); save();
      return { rowCount: 1 };
    },
    async sessionVisibility(playerId, sid, v) {
      const num = (x, cap) => Math.max(0, Math.min(cap, Math.round(Number(x) || 0)));
      const n = num(v && v.n, 1000), ms = num(v && v.ms, 86400000);
      const backMs = Number(v && v.back);
      const back = Number.isFinite(backMs) && backMs > 0 ? backMs : null;
      if (!n && !ms && !back) return { rowCount: 0 };
      const all = (data.visibility || (data.visibility = {}));
      const key = playerId + ':' + String(sid || '').slice(0, 24);
      const cur = all[key] || { hidden_count: 0, hidden_ms: 0, hidden_back_at: null };
      cur.hidden_count = Math.max(cur.hidden_count || 0, n);
      cur.hidden_ms = Math.max(cur.hidden_ms || 0, ms);
      cur.hidden_back_at = Math.max(cur.hidden_back_at || 0, back || 0) || null;
      all[key] = cur; save();
      return { rowCount: 1 };
    }, async markSession() {}, async touchSession() {}, async funnelInsert() {}, async markSessionGoal() {}, async cardTapMark() {}, async sessionReturned() { return null; }, async funnelMark() {}, async recordPosition(id, city, x, z) { const all = (data.positions || (data.positions = {})); const arr = (all[id] || (all[id] = [])); arr.push({ city, x, z, at: Date.now() }); if (arr.length > 50) arr.splice(0, arr.length - 50); save(); }, /* #1491 the dev store keeps positions instead of dropping them */ /* #1510 THE DEV STORE RUNS THE MOVEMENT GATE INSTEAD OF SAYING YES TO EVERY POINT. `{ok:true}` meant no route test could see a step the
       real gate refuses, so the two most important rows of the state map - `pos.veh` and `facts.flew` - could only be pinned by a source
       check, and a client naming a supercar it does not own was never refused in a test. The SQL at store.acceptPosition is
       authoritative and is driven against a real database by tests/db/accept-position-spec.mjs; this mirror exists so a route test can
       drive a refusal. Same shape as the SQL: the first point is accepted; a city change is REFUSED (the ping earns one through the
       travel token, and a field that silently changes the gate's precondition is the teleport this class is about); within a city the
       step is bounded by speed x min(60 s, the gap since the last accepted point) + 12 m. The speed default is the WALKING one, 5, so a
       missing or unknown vehicle cannot buy distance - the same default the real gate has had since #982. */
    async acceptPosition(id, city, x, z, maxSpeed, opts) {
      const nx = Number(x), nz = Number(z);
      if (!Number.isFinite(nx) || !Number.isFinite(nz)) return { ok: false, reason: 'no-position', at: null };
      const last = (data.lastPos || (data.lastPos = {}))[id] || null;
      const at = last ? { x: last.x, z: last.z, city: last.city, ts: last.ts } : null;
      const speed = Number.isFinite(Number(maxSpeed)) && Number(maxSpeed) > 0 ? Number(maxSpeed) : 5;
      const now = Date.now();
      if (last && last.city !== (city || null)) return { ok: false, reason: (opts && opts.sameCityOnly) ? 'wrong-city' : 'city-change', at };
      if (last) {
        const dt = Math.min(60, Math.max(0, (now - last.ts) / 1000));
        if (Math.hypot(nx - last.x, nz - last.z) > speed * dt + 12) return { ok: false, reason: 'too-fast', at };
      }
      data.lastPos[id] = { x: nx, z: nz, city: city || null, ts: now };
      save();
      return { ok: true, reason: 'ok', at: { x: nx, z: nz, city: city || null, ts: now } };
    }, /* #1668 THE DEV STORE KEEPS THE LOAD SAMPLE INSTEAD OF REFUSING IT. It answered 'rejected' for every sample, which meant
       no route test could ever see a load land - the one store a test can measure was saying no to the measurement. It now applies
       the same two rules the SQL does: the first sample of a session wins, and the split goes through the same sanitiser. */
    async loadMark(playerId, sid, city, ms, tapMs, src, split) {
      const a = Math.round(Number(ms));
      if (!Number.isFinite(a) || a < 0 || a > 600000) return 'rejected';
      if (!['input', 'input-late', 'synthetic', 'boot-replay'].includes(src)) return 'rejected';
      const sk = playerId + ':' + String(sid || '').slice(0, 24);
      const all = (data.loadSamples || (data.loadSamples = {}));
      if (all[sk]) return 'already';
      all[sk] = { city: city || null, ms: a, tapMs: tapMs === null || tapMs === undefined ? null : Math.round(Number(tapMs)), src, split: sanitiseLoadSplit(split) };
      save();
      return 'stored';
    }, /* #344 positions are a Postgres-only record */ /* #310 the dev store must answer these too, or a ping throws and skips the arrivals marks after it */ async addPostcard() { return null; }, async countShareView() { /* #1464 the dev store has no share cards to count */ }, async cityPostcards() { return []; }, async reportPostcard() { return { reports: 0, hidden: false }; }, async claimStamp() { return false; }, async stampsCount(id) { const all = data.stamps || {}; return (all[id] || []).length; } /* #1491 the dev store counts what it recorded, instead of a constant a test cannot tell from a real answer */, async stampedCities() { return []; }, /* #1489 THE DEV STORE PAYS A STAMP THE SAME WAY THE DATABASE DOES, because a route test has to be able to drive the mechanic
       without a database. Before this it always answered first:false, so no test could ever see a stamp award - which is how a day
       row that landed in the wrong transaction survived a green suite. */
    async claimStampPaid(id, city, points, day) { const p = data.players[id]; if (!p) return { first: false, total: null };
      const all = (data.stamps || (data.stamps = {})); const set = (all[id] || (all[id] = []));
      if (set.includes(city)) return { first: false, total: Number(p.points) || 0 };
      set.push(city); p.points = Math.min(POINT_CAP, (Number(p.points) || 0) + Number(points || 0)); p.reachedStamp = true;
      if (day) { const kd = (data.keptDays || (data.keptDays = {})); const per = (kd[id] || (kd[id] = {})); const row = (per[day] || (per[day] = { collects: 0, stamps: 0, chats: 0, cities: [], metres: 0 })); row.stamps += 1; }
      save(); return { first: true, total: p.points }; }, async claimTraveler() { return false; }, /* #1491 THE DEV STORE PAYS A TRAVELLER THE WAY THE DATABASE DOES, day row included, because a plausible constant makes every
       assertion above it vacuous - the same defect the stamp path had. */
    async claimTravelerPaid(id, city, day, points) { /* the traveller is not one of the five goals, so no day row: the award and the record only */ const p = data.players[id]; if (!p) return { first: false, total: null };
      const all = (data.travelers || (data.travelers = {})); const key = city + '@' + day; const seen = (all[id] || (all[id] = {}));
      if (seen[key]) return { first: false, total: Number(p.points) || 0 };
      seen[key] = true; p.points = Math.min(POINT_CAP, (Number(p.points) || 0) + Number(points || 0));
      save(); return { first: true, total: p.points }; }, async recentArrival() { return null; }, async recordReads() {}, async readsSince() { return 0; }, async cityPostcardCount() { return 0; }, async welcomeSince() { return { arrivals: 0, postcards: 0 }; }, /* #1673 THE DEV STORE KEEPS THE FIRST-TOUCH PROBE INSTEAD OF ANSWERING rowCount 0. That constant was the same shape #1663
       found in sessionVisibility: a store that reports success and records nothing, so no route test could ever see a probe land -
       including the frame sample, which is the one number a phone can give us about how the game feels. First value wins, like the
       SQL. */
    async firstTouchProbe(playerId, sid, p) {
      const sk = playerId + ':' + String(sid || '').slice(0, 24);
      const all = (data.firstTouch || (data.firstTouch = {}));
      if (all[sk]) return { rowCount: 0 };
      const bool = (v) => (v === true || v === false) ? v : null;
      const n = (v, cap) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= 0 ? Math.min(cap, x) : null; };
      all[sk] = { hintAt3s: bool(p && p.hintAt3s), hintAt10s: bool(p && p.hintAt10s), downs: n(p && p.downs, 100000), moves: n(p && p.moves, 100000),
        padTouches: n(p && p.padTouches, 100000), tapSource: p && p.tapSource ? String(p.tapSource).slice(0, 16) : null,
        frameP50: n(p && p.frameP50, 1000), frameP95: n(p && p.frameP95, 1000), frameN: n(p && p.frameN, 100000),
        frameSplit: sanitiseFrameSplit(p && p.frameSplit) };
      save();
      return { rowCount: 1 };
    }, async markOpened() {}, /* #368 arrivals are a Postgres-only record; the json-file store is development only */
    async putPlayer(p) {
      const old = data.players[p.id];
      if (!old) recordSeasonScore(p);
      data.players[p.id] = old ? { ...p, testMarker: p.testMarker || old.testMarker, founderNo: p.founderNo || old.founderNo, points: old.points, seasonOnePoints: old.seasonOnePoints } : p;
      save();
    },
    /* #1459 the development store keeps the same first-write-wins rule on the player record: a later session from elsewhere does
       not rewrite where the account first appeared. It has no database, so the hash lives beside the player in the JSON file. */
    async setJoinIpHash(id, hash) {
      if (!hash) return;
      const p = data.players[id];
      if (p && !p.ipHash) { p.ipHash = hash; save(); }
    },
    async setToken(id, hashed, expectedOld) { const p = data.players[id]; if (p && p.token === expectedOld) { p.token = hashed; save(); } }, async recordLastSuccess(name, okAt, bytes) { const all = (data.lastSuccess || (data.lastSuccess = {})); all[name] = { okAt, bytes: bytes == null ? null : Math.round(Number(bytes)) }; save(); }, async lastSuccess(name) { return ((data.lastSuccess || {})[name]) || null; }, /* #1519 the dev store keeps it in the same file it keeps everything else, so a restart in a test reads it back */ async playerByToken(header) { const h = String(header || ''); if (!h.startsWith('Bearer ')) return null; const given = h.slice(7); if (!given) return null; for (const id of Object.keys(data.players || {})) { const p = data.players[id]; if (p && checkToken(p.token, header)) return { id }; } return null; }, /* #1512 the same answer the Postgres store gives, from the rows this store holds - and #1518 the same verification: checkToken hashes what was given, so a stored hash presented as a token fails */
    async findByName(name) { const n = String(name).toLowerCase(); return Object.values(data.players).filter(p => String(p.name).toLowerCase() === n).slice(0, 3).map(p => ({ id: p.id, name: p.name, handle: p.handle || null })); },
    async findByHandle(handle) { const n = String(handle).toLowerCase(); return Object.values(data.players).filter(p => p.handle && String(p.handle).toLowerCase() === n).slice(0, 3).map(p => ({ id: p.id, name: p.name, handle: p.handle })); },
    async setHandle(id, handle) { const p = data.players[id]; if (p) { p.handle = handle || null; save(); } },
    async setPlayerFact(id, key, val) { const p = data.players[id]; if (p) { p.facts = Object.assign({}, p.facts || {}, { [key]: val }); save(); } },
    async setWallet(id, address, verified) { const p = data.players[id]; if (p) { p.wallet = address; p.walletVerified = !!verified; save(); } },
    async founderRows() { return Object.values(data.players).filter(p => p.founderNo).sort((x, y) => x.founderNo - y.founderNo).map(p => ({ id: p.id, no: p.founderNo })); },
    /* #1510 THE DEV STORE ALLOCATES AND COUNTS THE WAY PRODUCTION DOES, because a divergence here is invisible to every route test:
       production takes the lowest free number (#1495) and the dev store took max+1, so the suite proved an allocation production no
       longer runs - and `founderIssued` counted marked rows that production excludes, so `claimed` differed locally for any rig row.
       Both are the same statement now, and the divergence list on the boot banner does not have to carry them. */
    async issueFounderNo(id) { const p = data.players[id]; if (!p || p.founderNo) return null; const used = new Set(Object.values(data.players).map(q => q.founderNo).filter(Boolean)); let n = 1; while (used.has(n)) n++; if (n > 1000) return null; p.founderNo = n; save(); return n; },
    async founderIssued() { return Object.values(data.players).filter(p => p.founderNo && !p.testMarker).length; },
    async founderHighest() { return Object.values(data.players).reduce((m, p) => Math.max(m, p.founderNo || 0), 0); }, /* #1495 every row holding a number, marked or not - the capacity answer */ async founderHeld() { return Object.values(data.players).filter((p) => p.founderNo).length; },
    async playerCount() { return Object.keys(data.players).length; },
    async awardDrop(day, pid, reward) {
      const player = data.players[pid];
      const claims = data.drops?.[day] || {};
      if (!player || claims[pid]) return false;
      const updated = { ...player, points: Math.min(POINT_CAP, Number(player.points) + reward) };
      recordSeasonScore(updated);
      data.drops ??= {};
      data.drops[day] = claims;
      claims[pid] = 1;
      data.players[pid] = updated;
      try { save(); }
      catch (error) {
        delete claims[pid];
        data.players[pid] = player;
        throw error;
      }
      return true;
    },
    async dropClaimCount(day) { return Object.keys(((data.drops || {})[day]) || {}).length; },
    async seasonTop(limit) {
      return seasonRows().slice(0, limit).map(p => ({ id: p.id, name: p.name, points: p.seasonOnePoints }));
    },
    async seasonRank(id) {
      const rows = seasonRows(), index = rows.findIndex(p => p.id === id);
      return index < 0 ? null : { rank: index + 1, points: rows[index].seasonOnePoints };
    },
    async getPrivyLink(privyId) { const l = (data.privy || {})[privyId]; return l ? { privy_id: privyId, player_id: l.player_id, email: l.email } : null; },
    async putPrivyLink(privyId, playerId, email) { data.privy = data.privy || {}; data.privy[privyId] = { player_id: playerId, email }; save(); },
    async privyLinkOfPlayer(playerId) { for (const [k, l] of Object.entries(data.privy || {})) if (l.player_id === playerId) return { privy_id: k, email: l.email }; return null; },
    async addPoints(id, delta) { const p = data.players[id]; if (!p) return null; p.points = Math.min(POINT_CAP, Number(p.points) + delta); recordSeasonScore(p); save(); return p.points; },
    async bumpDistrict(id, playersDelta, pointsDelta) {
      if (!data.districts[id]) data.districts[id] = { id, points: 0, players: 0 };
      data.districts[id].players += playersDelta;
      data.districts[id].points = Math.min(POINT_CAP, data.districts[id].points + pointsDelta);
      save();
    },
    async allPlayers() {
      return Object.values(data.players).sort((a, b) => b.points - a.points).slice(0, 50);
    },
    async districtRows() { return Object.values(data.districts); },
    async activeCityCounts(since) { const out = {}; for (const p of Object.values(data.players)) if (Number(p.lastSeen) > since) { const c = p.city || 'elysiumhub'; out[c] = (out[c] || 0) + 1; } return out; },
    async activePlayersInCity(since, city, limit, origin) {
      let rows = Object.values(data.players).filter(p => Number(p.lastSeen) > since && (p.city || 'elysiumhub') === city);
      if (origin) rows = rows.filter(p => p.pos && Number.isFinite(p.pos.x) && Number.isFinite(p.pos.z)).sort((a,b) => ((a.pos.x-origin.x)**2+(a.pos.z-origin.z)**2)-((b.pos.x-origin.x)**2+(b.pos.z-origin.z)**2) || a.id.localeCompare(b.id));
      return rows.slice(0, limit || 60);
    },
    async activePlayersByIds(ids) { const set = new Set(ids); return Object.values(data.players).filter(p => set.has(p.id)); },
    async bumpCityWeek(week, id, delta) { data.cityWeekly = data.cityWeekly || {}; const w = data.cityWeekly[week] = data.cityWeekly[week] || {}; w[id] = (w[id] || 0) + delta; save(); },
    async cityWeekRows(week) { return Object.entries((data.cityWeekly || {})[week] || {}).map(([id, points]) => ({ id, points })).sort((a, b) => b.points - a.points); },
    async bumpCity(id, delta) { data.cities = data.cities || {}; data.cities[id] = (data.cities[id] || 0) + delta; save(); },
    async payLudo(g, playerId, value, district, city) {
      const p = data.players[playerId]; if (!p) return false;
      p.points = Math.min(POINT_CAP, Number(p.points) + value);
      recordSeasonScore(p);
      if (district !== 'none') { if (!data.districts[district]) data.districts[district] = { id: district, points: 0, players: 0 }; data.districts[district].points = Math.min(POINT_CAP, data.districts[district].points + value); }
      data.cities = data.cities || {}; data.cities[city] = (data.cities[city] || 0) + value;
      save(); return true;
    },
    async addBlock(a, b) { data.blocks = data.blocks || {}; data.blocks[a] = data.blocks[a] || {}; data.blocks[a][b] = 1; save(); },
    async removeBlock(a, b) { if (data.blocks && data.blocks[a]) delete data.blocks[a][b]; save(); },
    async blocksOf(a) { return Object.keys((data.blocks || {})[a] || {}); },
    async blockPairs() { const out = []; for (const [a, m] of Object.entries(data.blocks || {})) for (const b of Object.keys(m)) out.push({ blocker: a, blocked: b }); return out; },
    async isBlockedEither(a, b) { const m = data.blocks || {}; return !!((m[a] && m[a][b]) || (m[b] && m[b][a])); },
    async addDm(sender, recipient, body) { data.dms = data.dms || []; if (data.dmSeq == null) data.dmSeq = highestDmId(data.dms); const id = ++data.dmSeq; const at = new Date().toISOString(); data.dms.push({ id, sender, recipient, body, at, readAt: null }); save(); return { id, at }; },
    async dmsBetween(a, b, limit, before) { return (data.dms || []).filter(m => ((m.sender === a && m.recipient === b) || (m.sender === b && m.recipient === a)) && (before == null || m.id < before) && new Date(m.at).getTime() >= dmCutoff()).slice(-limit); }, // expired messages are never returned, even before the sweep physically deletes them
    async dmInbox(a,before){
      const peers=new Map();
      for(const m of data.dms||[]){if((m.sender!==a&&m.recipient!==a)||new Date(m.at).getTime()<dmCutoff())continue;
        const id=m.sender===a?m.recipient:m.sender;if(!data.players[id]||(data.blocks?.[a]?.[id]||data.blocks?.[id]?.[a]))continue;
        let row=peers.get(id);if(!row){row={id,name:data.players[id].name,latestId:0,body:'',at:null,unread:0};peers.set(id,row);}
        if(m.recipient===a&&!m.readAt)row.unread++;
        if(m.id>row.latestId)Object.assign(row,{latestId:m.id,body:m.body,at:m.at});
      }
      return [...peers.values()].filter(r=>before==null||r.latestId<before).sort((a,b)=>b.latestId-a.latestId).slice(0,51);
    },
    async hasDmTable() { return Array.isArray(data.dms) && data.dms.length > 0; },
    async purgeDms(cutoffMs) { const n0 = (data.dms || []).length; data.dms = (data.dms || []).filter(m => new Date(m.at).getTime() >= cutoffMs); if (data.dms.length !== n0) save(); return n0 - data.dms.length; },
    async deleteDm(id, sender) { const n0 = (data.dms || []).length; data.dms = (data.dms || []).filter(m => !(m.id === id && m.sender === sender)); if (data.dms.length !== n0) { save(); return true; } return false; },
    async markDmRead(recipient, sender, ids) { if (!ids || !ids.length) return; const set = new Set(ids); for (const m of data.dms || []) if (set.has(m.id) && m.recipient === recipient && m.sender === sender && !m.readAt) m.readAt = new Date().toISOString(); save(); },
    async unreadDmCounts(a) { const n = {}; for (const m of data.dms || []) if (m.recipient === a && !m.readAt && new Date(m.at).getTime() >= dmCutoff()) n[m.sender] = (n[m.sender] || 0) + 1; return Object.entries(n).map(([sender, n2]) => ({ sender, n: n2 })); },
    async addSocialReport(r) { data.socialReports = data.socialReports || []; data.socialReports.push({ ...r, at: new Date().toISOString() }); save(); },
    async addReport(r) { data.reports = data.reports || []; data.reports.push(r); save(); },
    /* #1498 the dev store keeps the month's minutes too, so a route test can see a restart keep the cap */
    /* #1500 a value that is present but not a number is a READ FAILURE, not a zero: the dev store's job is to be the store, and a store
       that answers 0 for a corrupt row is the same lie as a missing file answered with an empty one. */
    async voiceUsageGet(month) {
      const v = (data.voiceUsage || {})[String(month)];
      if (v === undefined || v === null) return 0;
      const n = Number(v);
      if (!Number.isFinite(n)) throw new Error('voiceUsage[' + String(month) + '] is not a number: ' + JSON.stringify(v));
      return n;
    },
    async voiceUsageAdd(month, seconds) { const k = String(month), n = Number(seconds); if (!Number.isFinite(n) || n <= 0) return; data.voiceUsage = Object.assign({}, data.voiceUsage || {}, { [k]: (Number((data.voiceUsage || {})[k]) || 0) + n }); save(); },
    async saveGame() {}, async deleteGame() {}, async loadGames() { return []; },
    // stage shows stay in-memory on the dev store: no showStore flag, so the API reports durable: false
    async saveShow() {}, async saveSignup() {}, async removeSignup() {}, async syncSignups() {}, async deleteShows() {}, async purgeShows() { return 0; }, async loadShows() { return []; },
    async cityRows() { return Object.entries(data.cities || {}).map(([id, points]) => ({ id, points })); },
  };
}


/* ---- Ludo (in-memory, resets when the server restarts) ---- */
const ludoGames = new Map(), playerGame = new Map();
const echoGames = new Map(), playerEcho = new Map(); // Echo Dance: in-memory only (games last minutes; nothing saved)
const freezeGames = new Map(), playerFreeze = new Map(); // Freeze Beat: same in-memory lifetime rules
const LUDO_WIN_HUMAN = 25, LUDO_WIN_COMPUTER = 10;
const gameKey = g => [g.rev, g.status, g.turn, g.phase, g.turnAt, g.botAt, g.rewarded, g.players[1] && g.players[1].pid].join('|');
async function persistGame(g) {
  const k = gameKey(g);
  if (g._k === k) return;
  g._k = k;
  try { await store.saveGame(g); } catch (e) { console.error('ludo save failed', describe(e)); }
}
async function loadLudo() {
  try {
    for (const g of await store.loadGames()) {
      ludoGames.set(g.id, g);
      for (const p of g.players) if (p && !p.bot && g.status !== 'finished') playerGame.set(p.pid, g.id);
      if (g.status === 'finished') for (const p of g.players) if (p && !p.bot && !playerGame.has(p.pid)) playerGame.set(p.pid, g.id);
    }
    console.log('ludo games restored:', ludoGames.size);
  } catch (e) { console.error('ludo load failed', describe(e)); }
}

async function loadEvents() {
  try {
    const now = Date.now(), cut = now - Events.LIMITS.keepEndedMs, rows = await store.loadShows();
    let restored = 0;
    for (const { show, signups } of rows) {
      if (Math.min(+show.ends_at, show.cancelled_at != null ? +show.cancelled_at : +show.ends_at) <= cut) continue; // past the 10-minute keep window; purged below
      const e = Events.fromRow(show, signups);
      eventsDb.set(e.id, e); restored++;
    }
    await store.purgeShows(cut); // retention: delete rows 10 minutes after end/cancel
    if (restored) console.log('events: restored', restored, 'show(s) from', store.kind);
  } catch (err) { console.error('events restore failed (shows run in-memory only):', describe(err)); }
}
function sweepGames(now) {
  for (const [id, g] of ludoGames) {
    const old = g.status === 'finished' ? now - g.turnAt > 10 * 60000 : g.status === 'waiting' ? now - g.created > Ludo.WAIT_MS : now - g.turnAt > 30 * 60000;
    if (old) { ludoGames.delete(id); store.deleteGame(id).catch(() => {}); for (const p of g.players) if (p && playerGame.get(p.pid) === id) playerGame.delete(p.pid); }
  }
}
const paying = new Set();
async function ludoReward(g, player) {
  if (!g || g.status !== 'finished' || g.rewarded || paying.has(g.id)) return;
  paying.add(g.id);
  try {
    const w = g.players[g.winner];
    if (!w || w.bot) { g.rewarded = true; await persistGame(g); return; }
    const winner = w.pid === player.id ? player : await store.getPlayer(w.pid);
    if (!winner) { g.rewarded = true; await persistGame(g); return; }
    const value = g.players.some(p => p && p.bot) ? LUDO_WIN_COMPUTER : LUDO_WIN_HUMAN;
    // paid marker and points credit commit together (one DB transaction on Postgres)
    const done = Object.assign({}, g, { rewarded: true, reward: { pid: w.pid, points: value } });
    delete done._k;
    const paid = await store.payLudo(done, winner.id, value, winner.district, winner.city || 'elysiumhub');
    g.rewarded = true; g.reward = done.reward; g._k = null;
  } finally { paying.delete(g.id); }
}


/* ---- Voice rooms (LiveKit Cloud carries the audio: it relays rather than connecting players directly, so a player never
   learns another player's address, and nothing is recorded or stored by this site. The header said peer-to-peer until
   #1426b; the client has been LiveKit-only since #1378 and the Help panel has said so since #1416. ---- */
const VOICE_ENABLED = process.env.VOICE_ENABLED === '1';
const TURN_STATIC_SECRET = process.env.TURN_STATIC_SECRET || 'openrelayprojectsecret'; // Open Relay public static-auth secret (published at metered.ca/tools/openrelay); override when a dedicated TURN exists
// Mesh cost grows per member: every client connects to every other client, so each extra member
// is one more audio upload and one more decoder on every device, and every join bursts SDP+ICE
// signals against the 40 signals/s rate limit. 8 doubles the room while staying phone-friendly.
// A bigger city crowd needs a proximity subset or a media server, not a bigger mesh.
const VOICE_MAX = Math.max(2, Math.min(50, Number(process.env.VOICE_MAX) || 50)), VOICE_TTL = 15000; // room size cap; each member still hears only their VOICE_HEAR nearest
const VOICE_HEAR = Math.max(1, Math.min(24, Number(process.env.VOICE_HEAR) || 12)); // global voice room (Dec 1): a member hears everyone in the room up to this cap; beyond it a deterministic tie-break picks
const VOICE_INBOUND = Math.max(VOICE_HEAR, Math.min(24, Number(process.env.VOICE_INBOUND) || 12)); // cap on total connections per member so a dense pile can't force unbounded uploads
const LIVEKIT_URL = process.env.LIVEKIT_URL || '', LIVEKIT_API_KEY = process.env.LIVEKIT_API_KEY || '', LIVEKIT_API_SECRET = process.env.LIVEKIT_API_SECRET || '';
const VOICE_TRANSPORT = process.env.VOICE_TRANSPORT || ((LIVEKIT_URL && LIVEKIT_API_KEY && LIVEKIT_API_SECRET) ? 'livekit' : 'p2p'); /* livekit = media through LiveKit Cloud SFU; p2p = the original WebRTC mesh (one-flag fallback) */
function livekitAccessToken(identity, name, room, canPublish) { /* LiveKit access token: HS256 JWT, grants under the video claim (livekit-server-sdk format), 1h TTL */
  const now = Math.floor(Date.now() / 1000), b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ iss: LIVEKIT_API_KEY, sub: String(identity), name: String(name || ''), iat: now, nbf: now - 10, exp: now + 600, video: { roomJoin: true, room, canPublish: !!canPublish, canSubscribe: true, canPublishData: false } });
  return head + '.' + crypto.createHmac('sha256', LIVEKIT_API_SECRET).update(head).digest('base64url');
}

// ---- abuse limits (in-memory, per dyno; generous for real play) ----
const collectRate = new Map(), joinRate = new Map();
/* Dec 14 (Main): a fixed sixty-per-hour-per-IP join cap refuses a crowd, not an abuser - on a mobile network a hundred
   people can share one carrier address. Replaced with a token bucket: a burst of JOIN_BURST covers a group arriving
   together, and JOIN_PER_HOUR is what a sustained abuser is actually held to. Marked (rig/QA) accounts are exempt
   outright, so a load test can never be refused by the guard it is testing. JOIN_GLOBAL_MAX is a circuit breaker for
   the whole app, not a policy: it exists so a scripted wave cannot create a million rows, and it logs loudly when it
   trips, because refusing a crowd silently is worse than refusing it. All of this is in-process on purpose: it is per
   dyno and it resets on deploy, which is a hole for an abuser and a kindness for a launch wave. */
const perfMap = new Map();
const perfCache = { at: 0, v: null };
const joinBucketMap = new Map();
const JOIN_BURST = Number(process.env.JOIN_BURST) || 20, JOIN_PER_HOUR = Number(process.env.JOIN_PER_HOUR) || 120;
/* #503 a SHADOW limit at ten joins a minute per IP: it logs and never refuses. Twelve unmarked joins arrived from a Node
   client (ua "node") over three days, four at a time in two pairs, and the existing burst of 20 with a 120/hour refill lets
   that through by design - it is a ceiling for abuse, not an observation. Ten a minute is below what a household or a
   shared carrier NAT can plausibly produce and far above a real player, so a day of shadow logs says what a real arrival
   looks like against it before anything is refused. Nothing is blocked on the UA: a UA is trivially forged and an unusual
   client is still a player, which is why the UA is logged here and the decision is made on rate. */
const JOIN_SHADOW_PER_MIN = Number(process.env.JOIN_SHADOW_PER_MIN) || 10;
const joinShadowMap = new Map();
const joinViewMap = new Map(); /* #1424j per-address bucket for the pre-Play event: 20 in a burst, 120 an hour */
const JOIN_GLOBAL_MAX = Number(process.env.JOIN_GLOBAL_MAX) || 3000;
const joinGlobalRate = new Map();
const joinRefused = { bucket: 0, global: 0 };
let dayWriteFailed = 0; /* #1489 a day row that did not land after a paid collect: counted, logged, and visible on /api/health */
const joinShadow = { seen: 0 };
const clientErrRate = new Map(), clientErrors = []; /* #21 */
// ping write-amplification protection: every allowed ping is a store read + write, so bound them.
// Two layers: pre-auth per-IP (bounds total ping traffic incl. invalid tokens, no ID lookup so no
// auth oracle), post-auth per-player (a caller must hold the player's token to touch that bucket,
// so an unauthenticated caller cannot exhaust a KNOWN player's quota). Residual risks, accepted:
// - one hostile user on a shared NAT can exhaust the whole network's IP bucket with tokenless
//   invalid requests (no tokens needed) and 429 everyone behind it until the window slides;
// - below the IP ceiling, invalid-token pings still cost one getPlayer SELECT each;
// - a >MAX_KEYS fresh-key flood (distinct router-set IPs) evicts legit IP buckets fail-open.
// hit() lives in ratelimit.js with a hard memory bound; each protection has its OWN map, so a
// flood on one bucket family cannot evict another family's entries.
const pingIpRate = new Map(), pingPlayerRate = new Map();
const sessionGoalRate = new Map(); /* #1433 its own map: a session's goal events are a few per load, not a ping's cadence */
/* #312 funnel steps a client may report: first-touch timestamps only, no ordering, no payload */
/* #1576 THE CLIENT MAY NOT CLAIM A PICKUP. `pickup` is in this set AND the server writes it authoritatively when a collect
   succeeds (:3497), so a ping carrying steps:['pickup'] recorded the step with no collect ever happening - the client asserting a
   fact the server already owns, which is the same shape as `collected` before #1047. `moved` was already server-only; `pickup`
   now matches it. The client still sends it and the server drops it here. */
const FUNNEL_STEPS = new Set(['stamp', 'trav', 'city2', 'chat']);
const PING_RL_WIN = Number(process.env.PING_RL_WIN) || 10000, PING_RL_PLAYER = Math.max(5, Number(process.env.PING_RL_PLAYER) || 45), PING_RL_IP = Math.max(20, Number(process.env.PING_RL_IP) || 1000);
const { hit, bucket, clientIpFrom } = require('./ratelimit');
const clientIp = req => clientIpFrom(req.socket.remoteAddress, req.headers['x-forwarded-for'], process.env.TRUST_PROXY);

// ---- server-owned pickup supply: the server decides what each slot is worth ----
const ITEM_WEIGHTS = [['flower', .42], ['mango', .3], ['jackfruit', .16], ['umbrella', .09], ['banana', .03]];
const pickupSlots = new Map(); // playerId -> { city, slots: [{ id, item, spot, jx, jz, ready }] }
const legacyCounter = createLegacyCounter(); /* #243 bounded per-player legacy collect counts, counts only */
const SLOT_COUNT = 40, LEGACY_MODE = process.env.LEGACY_COLLECT || 'off'; // full = existing behaviour (default until a communicated transition). flat: old clients still score but only LEGACY_FLAT points, whatever item they claim; off: 410; full: old behaviour (never default)
const LEGACY_FLAT = 5
function rollItem() { let r = Math.random(), t = ITEM_WEIGHTS.reduce((a, b) => a + b[1], 0); r *= t; for (const [n, w] of ITEM_WEIGHTS) { r -= w; if (r <= 0) return n; } return 'flower'; }
// Tokens at rest: "h:<sha256>" (hashed) or the legacy plaintext. Verification accepts both; HASH_TOKENS=1 makes new joins
// hashed and upgrades legacy rows one by one when their owner next authenticates (no bulk migration, nothing becomes unrecoverable for the user).
const HASH_TOKENS = process.env.HASH_TOKENS === '1';
const hashToken = t => 'h:' + crypto.createHash('sha256').update(String(t)).digest('hex');
function safeEq(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function checkToken(stored, header) {
  const h = String(header || ''); if (!h.startsWith('Bearer ')) return null;
  const given = h.slice(7);
  if (String(stored).startsWith('h:')) return safeEq(hashToken(given), stored) ? 'hashed' : null;
  return safeEq(given, stored) ? 'legacy' : null;
}
const SPOTS = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'public', 'spots.json'), 'utf8')); } catch { return {}; } })();
const PICK_RADIUS = 4.5, MAX_SPEED = 24, SPEED_SLACK = 12; // world units, units/second (car = 15)
const tracks = new Map(); // playerId -> { x, z, t, city } last accepted position
// Pickup spots never land on a stage platform or its ramp: collecting there collides with shows
// (vehicles already refuse the stage). Audience court and open ground stay collectible. Slots are
// in-memory and reference spots by index, so filter once at boot (indices stay stable per process).
const spotsFiltered = new Map();
function spotsOf(city) {
  let f = spotsFiltered.get(city); if (f) return f;
  const all = SPOTS[city] || [], st = (Events.STAGES || {})[city];
  f = !st ? all : all.filter(p => {
    const onPlat = Math.abs(p[0] - st.x) < st.w / 2 + .5 && Math.abs(p[1] - st.z) < st.d / 2 + .5;
    const rz = p[1] - (st.z + st.d / 2), onRamp = Math.abs(p[0] - st.x) < 3 && rz >= 0 && rz <= (st.ramp || 3) + .5;
    return !onPlat && !onRamp;
  });
  spotsFiltered.set(city, f); return f;
}
/* #259 the hub has no spots in spots.json (it has no stage), so a logged-in player in the hub was served zero pickups and could not collect anything. Fallback plaza spots keep the first city playable. */
const HUB_SPOTS = (() => {
  const out = [];
  for (const r of [13.5, 16.5]) for (let k = 0; k < 6; k++) { const a = (k * 60 + 15) * Math.PI / 180; out.push([Math.round(Math.sin(a) * r * 100) / 100, Math.round((-26 + Math.cos(a) * r) * 100) / 100]); }
  /* #294 the ring spots all sit beside the spawn, never ahead of it, so a new player had nothing in front of them to walk
     toward. Three spots on the plaza path between the spawn and the spire ring: positions only, no geometry, no colliders. */
  out.push([0, -19], [-1.8, -20.4], [1.8, -20.4]);
  return out;
})();
/* #291 where a player starts in each city: the hub puts them on the ring edge south of the spire, every other city
   spawns at the descriptor spawn (0, 10). Used only to order the slots, never to place anything. */
const SPAWN_AT = { elysiumhub: [0, -16.6], kerala: [-20, -216], default: [0, 10] }; /* kerala spawns at (-20, districtZone(3).zc + 8) = (-20, -216), not at the descriptor spawn */
const { inFirstFrame: firstFrameIn } = require('./pickup-cone.js'); /* #301 */
const NEAR_SPAWN = 4;
const nearCache = new Map();
/* #294 an item behind the player's shoulder is not "near the spawn" in the way that matters: the spawn camera looks
   from behind the player toward the city, so a new player needs something AHEAD to walk toward. Spots inside a forward
   cone from the spawn are preferred; distance only decides inside that preference. */
function inForwardCone(sx, sz, sp) {
  /* #301 the world-space cone was a guess at the view. It let a spot 19 m ahead and 9.6 m to the side through, and that
     spot landed at 462 px on a 390 px screen, so the first frame still had nothing to walk to. pickup-cone.js projects the
     real first frame instead, and its test pins the four hub spots and their measured screen positions. */
  return firstFrameIn(sx, sz, sp);
}
function nearestSpots(city, k) {
  const key = city + ':' + k;
  let hit = nearCache.get(key); if (hit) return hit;
  const spots = citySpots(city), sp = SPAWN_AT[city] || SPAWN_AT.default;
  const scored = spots.map((p, i) => {
    const d = Math.hypot(p[0] - sp[0], p[1] - sp[1]);
    return [i, inForwardCone(p[0], p[1], sp) ? d : d + 1e4, d];
  });
  scored.sort((a, b) => (a[1] - b[1]) || (a[2] - b[2]));
  const idx = scored.slice(0, Math.max(0, k | 0)).map(q => q[0]);
  nearCache.set(key, idx); return idx;
}
function citySpots(city) { const l = spotsOf(city); return (l && l.length) ? l : (city === 'elysiumhub' ? HUB_SPOTS : (l || [])); }
/* #244 slot construction lives in pickup-slots.js so its invariants (id is the index, spots are unique, a collected slot
   is replaced with a future ready time) can be tested without a server. */
function newSlot(id, now, delayMs, city, taken) { return slotNewSlot(id, now, delayMs, citySpots(city).length, taken); }
/* #1412 the slot's coordinates are in this view, so a script could send them from anywhere and collect at the route's cap.
   The nonce is issued here, once per slot instance, and the collect route will not pay without it. What that buys, exactly:
   a cached view cannot be replayed, and every collect costs one GET of this view. What it does NOT buy is a slower rate - a
   city holds SLOT_COUNT (40) slots and each carries its own cooldown, so a script that fetches the view once per cycle can
   collect up to 40 times a window, which is about 96 a minute against the route's own cap of 90. So the honest number is
   slots per city divided by the cooldown, and it lands at the route cap, not at one collect per 25 s. It does not prove the
   player was there; nothing on this server can. A floor under the cost, not a fix. */
function slotView(sl, city) { const p = citySpots(city)[sl.spot] || [0, 0]; if (!sl.nonce) sl.nonce = crypto.randomBytes(8).toString('hex'); return { id: sl.id, item: sl.item, points: ITEMS[sl.item], spot: sl.spot, x: p[0], z: p[1], nonce: sl.nonce }; }
function slotsFor(pid, city, now) {
  let e = pickupSlots.get(pid);
  if (!e) { e = { byCity: {}, touched: now }; pickupSlots.set(pid, e); }
  e.touched = now;
  if (!e.byCity[city]) {
    const count = Math.min(SLOT_COUNT, citySpots(city).length), arr = [];
    /* #291 the first NEAR_SPAWN slots are the spots closest to where the player actually starts, so a brand new player
       always has items within a few steps without the client ever inventing an item of its own. */
    const _near = nearestSpots(city, NEAR_SPAWN);
    for (const sl of slotBuildNear(count, citySpots(city).length, now, _near, Math.random, rollItem)) arr.push(sl);
    e.byCity[city] = arr; // kept per city, so switching city cannot refresh cooldowns
  }
  if (pickupSlots.size > 5000) for (const [k, v] of pickupSlots) if (v.touched < now - 3600000) { pickupSlots.delete(k); tracks.delete(k); }
  return e.byCity[city];
}
/* #1424ze THE GATE MOVED OUT OF MEMORY. This function used to hold the last accepted point and the speed rule in a Map, so a deploy
   reset every player's history and a restart was the cheapest moment to teleport. The rule now lives in movement.js and the point in
   players.last_x/last_z/last_ts, written by store.acceptPosition; the Map below is only the live presence cache that other players'
   views read, and it is filled from the point the database accepted. */
let legacyCollects = 0; const rejects = { near: 0, fast: 0, ping: 0, city: 0, wrongCity: 0 };
/* #1496 THE DAY IS BUILT FROM AN OFFSET THE CLIENT SENDS ONCE, AT JOIN, AND NEVER AGAIN.
   #1503 THE COUNTER IS GONE WITH THE THING IT COUNTED. `tzChanges` and `noteTzChange` existed to make a moving day boundary visible
   because it was allowed; the ping can no longer move it, and the join can never be a change (a fresh row has no previous offset), so
   the counter could only ever read zero - a zero nobody can tell is broken, which is the shape this repo keeps having to remove. The
   evidence that the rule holds is now behavioural: a ping that claims a different offset leaves the stored one and the reply's `today`
   where they were (tests/1496). */
/* #1424zf wrongCity is the payout refusing a city the player was not recorded in; city is #242's 'posted city is not the player's', which is measurement only */ /* #242 city: a collect whose posted city is not the player's - measured, never rejected */
let voiceDiagN = 0;
const dmHits = new Map(), reportHits = new Map(), blockHits = new Map(), friendHits = new Map(), handleHits = new Map();
const postcardHits = new Map(); /* #372 five postcards an hour per player */
const dmCutoff = () => Date.now() - DM_RETENTION_DAYS * 86400000; // reads, unread counts and the sweep all use this one cutoff
const REPORT_CATEGORIES = ['harassment', 'spam', 'hate', 'sexual', 'cheating', 'other'], DM_MAX = 500, DM_RETENTION_DAYS = Number.isFinite(Number(process.env.DM_RETENTION_DAYS)) && Number(process.env.DM_RETENTION_DAYS) > 0 && Number(process.env.DM_RETENTION_DAYS) <= 3650 ? Number(process.env.DM_RETENTION_DAYS) : 14, dmPurgeState = { lastOkAt: null, lastError: null, failures: 0, deleted: 0 }, // BUILDER'S PROPOSED DEFAULT, NOT AN APPROVED POLICY (the user's Oct 28 12:17 reply gave no number; main read it as delegating the pick and must confirm): DMs are deleted this many days after they were sent
   DM_RATE = Math.max(1, Number(process.env.DM_RATE_MAX) || 20); // proposal values, not policy (DM_RATE_MAX lets tests send 51+)
const privateCalls=require('./private-calls').createCalls();
const voiceRooms = new Map(), voiceOf = new Map(), voiceRate = new Map();
/* #5 shared taxi: player-to-player ride requests, in memory only (single dyno), OFF unless SHARED_TAXI=1. A rider on foot asks, a driver in a taxi in the same city accepts, then the rider joins with Ride along (#72). Nothing is stored or paid. */
const SHARED_TAXI = process.env.SHARED_TAXI === '1';
const taxiReqs = new Map(), taxiRate = new Map();
const TAXI_OPEN_MS = 180000, TAXI_LIVE_MS = 600000;
/* LiveKit free-plan guard: estimated participant-minutes this month (members in a voice room x elapsed time). Over the cap, new tokens are refused until next month, so the 5,000 free minutes can't drain quietly. In memory: a dyno restart resets it, so the cap sits well under the plan. */
const LK_MINUTE_CAP = Math.max(100, Number(process.env.LIVEKIT_MINUTE_CAP) || 3500);
/* #1498 THE CAP USED TO LIVE IN MEMORY AND A DEPLOY LIFTED IT. `lkUsage.seconds` was module state, so every release set the month's
   usage to zero and the 3500-minute cap could be reset by shipping - and this repo ships a dozen times a day. The month's usage is now
   a row: read once at boot (below, in the listen callback), incremented where the minutes are counted, and the figure `lkOverCap`
   enforces. `billed_seconds` is there for the provider's own number when it reports one, because our figure is an estimate (members x
   elapsed, capped at 20 s per 10 s tick) and a cap enforced only against our own arithmetic is a cap on our arithmetic. */
const lkUsage = { month: '', seconds: 0, last: 0, accrued: 0, source: 'memory', readAt: null };
/* #1500 AN UNKNOWN SPEND IS TREATED AS THE MAXIMUM, NOT THE MINIMUM. #1498 made the month's usage a row so a deploy could not lift the
   cap, and then left the read fail-OPEN: `voiceUsageGet(...).catch(() => {})` left `lkUsage.seconds` at 0, and `lkOverCap` enforced
   against 0 for the life of the process. A database blip at boot lifted the cap exactly the way a deploy used to, silently - the same
   room with a different door. So a read that fails sets the figure to the CAP ITSELF and voice is refused until the store answers, with
   a backoff retry so it heals without a restart. Being wrong in that direction costs a player voice during a database blip; being wrong
   in the other direction spends money nobody counted. There is no previous month's figure to carry forward either - on a cold boot there
   is none, and inventing one would be guessing at the number that decides whether money is spent.
   `source` says where the figure came from, because a zero nobody can tell is broken is how the last one survived: 'store' is the row,
   'memory' is a fresh month nothing has persisted yet, 'unknown' is the cap standing in for a read that failed. The cap is written in two
   places on purpose - the figure itself and the read that hands it out - because a state that says "unknown" must never answer with a
   number, whichever of the two paths a future edit reaches first. */
const LK_RETRY_MS = [1000, 2000, 5000, 15000, 60000, 300000];
function lkUsageLoad(attempt = 0) {
  const month = new Date().toISOString().slice(0, 7);
  lkUsage.month = month;
  let p;
  try { p = Promise.resolve(store.voiceUsageGet(month)); } catch (err) { p = Promise.reject(err); }
  p.then((s0) => {
    /* the store's figure replaces whatever was held, including the sentinel: a count read as a floor would keep a healed cap in force */
    lkUsage.seconds = Number(s0) || 0;
    lkUsage.source = 'store';
    /* #1502 THE PATH NOBODY CAN WATCH FROM A DEPLOY IS STILL WATCHABLE FROM OUTSIDE: if this timestamp stops advancing while the process
       is up, the store read is failing and voice is at-cap. That is the one moment anyone would want to observe the fail-closed window,
       and it is the only handle a reader who cannot deploy this build has on the class. */
    lkUsage.readAt = new Date().toISOString();
  }).catch((err) => {
    lkUsage.seconds = LK_MINUTE_CAP * 60;
    lkUsage.source = 'unknown';
    /* #1502 and here the timestamp DOES advance while the figure is the cap, which is how the two states are told apart: `unknown` plus a
       moving `readAt` is a read that is being retried and failing, not a read that was never attempted. */
    lkUsage.readAt = new Date().toISOString();
    console.log('voice cap: the month\'s usage could not be read (' + str(err, 'message') + ') - refusing voice at the ' + LK_MINUTE_CAP + '-minute cap until the store answers');
    const wait = LK_RETRY_MS[Math.min(attempt, LK_RETRY_MS.length - 1)];
    setTimeout(() => lkUsageLoad(attempt + 1), wait).unref();
  });
}
function lkUsageTick(now) {
  if (VOICE_TRANSPORT !== 'livekit') return;
  const month = new Date(now).toISOString().slice(0, 7);
  if (lkUsage.month !== month) { lkUsage.month = month; lkUsage.seconds = 0; lkUsage.accrued = 0; lkUsageLoad(); }
  if (lkUsage.last) {
    let n = 0; for (const m of voiceRooms.values()) n += m.size;
    const add = Math.min(20, (now - lkUsage.last) / 1000) * n;
    lkUsage.accrued += add;
    /* #1500 THE DURABLE NUMBER IS A FLOOR, NOT A COUNT: this persist is fire-and-forget, so a database outage drops those seconds for
       good while memory keeps them, and the next boot resets memory to the store. The store therefore under-reports, which for a cap is
       the safe direction. Read it as a count and the cap gets trusted more than it should. */
    if (add > 0) store.voiceUsageAdd(month, add).catch(() => { /* a failed persist must not stop the local count */ });
  }
  lkUsage.last = now;
}
setInterval(() => lkUsageTick(Date.now()), 10000).unref(); /* count even when nobody polls */
const lkSeconds = () => (lkUsage.source === 'unknown' ? LK_MINUTE_CAP * 60 : lkUsage.seconds + lkUsage.accrued);
const lkMinutes = () => Math.round(lkSeconds() / 60);
const lkOverCap = () => lkMinutes() >= LK_MINUTE_CAP;
function voiceSweep(now) {
  lkUsageTick(now);
  privateCalls.sweep(now);
  //290 expired transient diagnostics/rate windows must not grow across departed players.
  for (const [pid, rate] of voiceRate) if (now - rate.t > 1000) voiceRate.delete(pid);
  for (const [pid, at] of voiceDrops) if (now - at >= 60000) voiceDrops.delete(pid);
  for (const [room, m] of voiceRooms) {
    for (const [pid, v] of m) if (now - v.last > VOICE_TTL) {const call=privateCalls.endPlayer(pid,now);if(call){voiceLeave(call.from);voiceLeave(call.to);} m.delete(pid); voiceOf.delete(pid); }
    if (!m.size) voiceRooms.delete(room);
  }
}
function voiceLeave(pid) {
  const room = voiceOf.get(pid); voiceOf.delete(pid);
  const m = room && voiceRooms.get(room); if (m) { m.delete(pid); if (!m.size) voiceRooms.delete(room); }
}
// one symmetric connect graph per room per view: an edge exists when either member hears the other.
// Degree is capped (VOICE_INBOUND) so a dense pile can't force unbounded uploads: a member's own hear edges are always
// kept; excess inbound edges drop the best-connected (then farthest) hearer first, so sparse neighbours keep theirs.
// A trimmed edge disappears from BOTH views within a poll, so no required hear edge silently dies one-sided.
function voiceGraph(m, cityId) {
  const ids = [...m.keys()];
  const posOf = id => { const t = tracks.get(id); return t && t.city === cityId && isFinite(t.x) && isFinite(t.z) ? { x: t.x, z: t.z } : null; };
  const dist = (a, b) => { const pa = posOf(a), pb = posOf(b); return pa && pb ? Math.hypot(pa.x - pb.x, pa.z - pb.z) : 1e9; };
  // distance ties (dense piles) break on a per-hearer pair hash, not insertion order: spreads wanted-hear across the
  // pile so the degree cap is shared instead of stranding late joiners; deterministic per poll (no flapping).
  const tie = (a, b) => { const s = a + ':' + b; let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; h ^= h >>> 16; h = Math.imul(h, 0x45d9f3b); h ^= h >>> 16; return h; }; // avalanche mix so numeric id suffixes don't correlate rankings
  const hear = new Map();
  for (const id of ids) hear.set(id, ids.filter(o => o !== id).sort((a, b) => dist(id, a) - dist(id, b) || tie(id, a) - tie(id, b)).slice(0, VOICE_HEAR));
  const deg = new Map(ids.map(id => [id, new Set(hear.get(id))]));
  for (const a of ids) for (const b of hear.get(a)) deg.get(b).add(a);
  for (const id of ids) {
    const s = deg.get(id);
    if (s.size <= VOICE_INBOUND) continue;
    const inb = [...s].filter(d => hear.get(id).indexOf(d) < 0).sort((x, y) => deg.get(y).size - deg.get(x).size || dist(id, y) - dist(id, x));
    for (const d of inb) { if (s.size <= VOICE_INBOUND) break; s.delete(d); deg.get(d).delete(id); }
  }
  return { hear, deg, posOf };
}
let blockCache = { t: 0, pairs: new Set() };
async function blockedSet(pid, ids) { // ids in `ids` that are blocked either way with pid (5 s cache; SOCIAL only)
  if (!SOCIAL) return new Set();
  const now = Date.now();
  if (now - blockCache.t > 5000) { const rows = await store.blockPairs(); blockCache = { t: now, pairs: new Set(rows.map(r => r.blocker + '|' + r.blocked)) }; }
  return new Set(ids.filter(o => blockCache.pairs.has(pid + '|' + o) || blockCache.pairs.has(o + '|' + pid)));
}
/* Friend invite (session only): a one-time code that lives 10 minutes in memory. Nothing is saved. A code is the only way in, so there is no stranger-to-stranger invite. */
const MEET_INVITES = new Map(), MEET_TTL = 600000, meetHits = new Map(), meetMakeHits = new Map();
function meetSweep(now) { for (const [c, v] of MEET_INVITES) if (v.exp <= now) MEET_INVITES.delete(c); }
function meetCode() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let c = ''; const b = crypto.randomBytes(6); for (let i = 0; i < 6; i++) c += A[b[i] % A.length]; return c; }
function voiceView(room, pid, hide) {
  hide = hide || new Set();
  const m = voiceRooms.get(room) || new Map();
  const members = [...m].filter(([id]) => !hide.has(id)).map(([id, v]) => ({ id, name: v.name, listenOnly: v.listenOnly }));
  // global voice room (Dec 1 user request): a member hears everyone in the room up to VOICE_HEAR; no proximity gating
  // or spatial mixing. Positions only serve as a deterministic overflow tie-break when the room exceeds the cap.
  const g = voiceGraph(m, room === 'world' ? null : room.slice(5));
  const conn = g.deg.get(pid) || new Set();
  const hear = (g.hear.get(pid) || []).filter(id => conn.has(id) && !hide.has(id)); // audible = wanted AND connected
  const inbound = [...conn].filter(id => hear.indexOf(id) < 0 && !hide.has(id));
  const pos = {}; { const t0 = tracks.get(pid); /* same-city spots only (the global room spans cities, where distance means nothing) */
    if (t0 && isFinite(t0.x) && isFinite(t0.z)) { pos[pid] = [+t0.x.toFixed(1), +t0.z.toFixed(1)]; for (const id of hear) { const t = tracks.get(id); if (t && t.city === t0.city && isFinite(t.x) && isFinite(t.z)) pos[id] = [+t.x.toFixed(1), +t.z.toFixed(1)]; } } }
  /* own spot included: the LiveKit client scales each voice by distance */
  return { room, max: room.startsWith('dm:') ? 2 : VOICE_MAX, hearMax: VOICE_HEAR, members, hear, inbound, pos, me: pid };
}

/* ---------------- helpers ---------------- */

const districtKey = id => (DISTRICTS.find(d => d[0] === id) || [null])[0];

/* look: allowlist of small integers (live data holds exactly preset/skin/hair/hairColor). A field is only changed by a valid in-range
   integer (number or digit string); anything else (negative, NaN, float, object, out of range) is ignored and the current choice is kept, never clamped to a different style. */
const LOOK_MAX = { preset: 7, skin: 7, hair: 7, hairColor: 3, outfit: 14, outfitVar: 2 };
const LOOK_DEFAULT = { preset: 0, skin: 3, hair: 0, hairColor: 0 };
function cleanLook(raw, base) {
  const out = {};
  const keep = base && typeof base === 'object' ? base : {};
  for (const k of Object.keys(LOOK_MAX)) {
    const v = keep[k];
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= LOOK_MAX[k]) out[k] = v; else if (k in LOOK_DEFAULT) out[k] = LOOK_DEFAULT[k];
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) for (const k of Object.keys(LOOK_MAX)) {
    const v = raw[k];
    const n = typeof v === 'number' ? v : (typeof v === 'string' && /^\d{1,2}$/.test(v) ? Number(v) : NaN);
    if (Number.isInteger(n) && n >= 0 && n <= LOOK_MAX[k]) out[k] = n;
  }
  return out;
}
function provisionalHandle(id) { return 'explorer' + crypto.createHash('md5').update(String(id)).digest('hex').slice(0, 8); }
function publicPlayer(p) {
  /* #562 a coarse "seen in the last 30 days" flag, not the timestamp. The expired-invite fallback needs to know whether a
     link still points at somebody who plays; a link that keeps reporting where a person is months after they stopped is a
     window nobody asked for. Nothing else needs the exact time, so nothing else gets it. */
  const seen = p.lastSeen instanceof Date ? p.lastSeen.getTime() : (Date.parse(p.lastSeen) || Number(p.lastSeen) || 0);
  const recent = seen > 0 && Date.now() - seen < 30 * 86400000;
  return { id: p.id, recent, name: p.name, handle: p.handle || null, district: p.district, city: p.city || 'elysiumhub', points: Number(p.points), look: p.look, auth: p.auth, wallet: p.wallet || null, walletVerified: Boolean(p.walletVerified), joinedAt: p.joinedAt, founder: (typeof founderCache !== 'undefined' && founderCache.map.get(p.id)) || null, pilot: Boolean(p.facts && p.facts.flew) };
}

/* ---- Season 1: founder numbers, daily drop, public season board (Dec 2). Points only: no payouts, no on-chain spend. ---- */
const state_transit_guard = b => Boolean(b && b.y > 3); // airborne/flight pings never claim
const { makeAttestor } = require('./badge-attest.js');
/* #1537 A BAD CHAIN NAME MUST FAIL THE RELEASE, NOT CYCLE THE DYNO. `active()` throws with the valid list on an unknown value, and
   that throw lands in the uncaughtException handler below, which logs and exits ZERO - the file's own header calls that out: a dyno
   that exits zero is a clean stop, so a typo in VAGRO_CHAIN would look like a normal restart with the app down. Exit 1 explicitly,
   the same way the other boot-time guards here do. */
const CHAIN = (() => {
  try { return require('./chain-config.js').active(); }
  catch (e) { console.error(describe(e)); process.exit(1); } /* every read of an unknown object's message goes through safe-read's describe, which is the repo's rule and what the suite enforces */
})(); // one source of chain truth: chain id, RPC, explorer, contracts (chain-config.js)
/* An env value still wins ON ELYSIUM, and on the default chain an unset value still means "no contract": this must stay
   byte-identical in behaviour when VAGRO_CHAIN is unset, so the change can land with the flag off and change nothing in production.
   #1591 ON ANY OTHER CHAIN THE PROFILE IS AUTHORITATIVE AND AN ENV ADDRESS CANNOT OVERRIDE IT. The flip set VAGRO_CHAIN=xlayer-test
   and /api/badges/info still served the mainnet badges and season addresses, because BADGES_ADDRESS and SEASON_ADDRESS were still
   in the environment from the X Layer deploy and an env value won unconditionally. The chain id and the contract then disagreed: a
   claim would have been signed for 1952 and sent to an address that has no code there. A one-flag move is only one flag if the
   addresses move with it, so the flag decides the addresses too, and the env vars are read only on the chain they were written for. */
/* #1591b the rule lives in chain-config.js so a test can call it: this file only uses the answer and reports what it refused. */
const CHAIN_ADDRS = require('./chain-config.js').resolveAddresses(process.env, CHAIN, CHAIN.key);
const BADGES_ADDRESS = CHAIN_ADDRS.badges;
const TOKEN_FACTORY_ADDRESS = CHAIN_ADDRS.tokenFactory;
const SEASON_ADDRESS = CHAIN_ADDRS.season;
/* A REFUSED ADDRESS IS A BROKEN DEPLOY, NOT A QUIET DEFAULT. This was the shape of the bug: a trailing newline in BADGES_ADDRESS
   made badgeAttestor null and the app booted with badges off, saying nothing. The line is loud now, and it names the value so the
   person who pasted it can see the character that broke it. */
if (CHAIN_ADDRS.trimmed.length) {
  console.error('[chain] ' + CHAIN.key + ': contract address value(s) had leading or trailing whitespace and were trimmed: '
    + CHAIN_ADDRS.trimmed.map(r => r.name + '=' + JSON.stringify(r.raw)).join(', ') + ' - fix the config var, the value works but the paste is wrong');
}
if (CHAIN_ADDRS.rejected.length) {
  console.error('[chain] ' + CHAIN.key + ': ignored contract address(es) that are not 40 hex characters: '
    + CHAIN_ADDRS.rejected.map(r => r.name + '=' + JSON.stringify(r.raw)).join(', ')
    + ' - a value that is not an address is treated as unset, so that contract is OFF on this deploy');
}
let seasonSigner = null; try { seasonSigner = makeAttestor(process.env.BADGE_ATTESTOR_KEY, SEASON_ADDRESS, 'Vagro Season', CHAIN.chainId); } catch { seasonSigner = null; }
let badgeAttestor = null; try { badgeAttestor = makeAttestor(process.env.BADGE_ATTESTOR_KEY, BADGES_ADDRESS, 'Vagro Badges', CHAIN.chainId); } catch { badgeAttestor = null; }
/* #1591b THE NULL IS LOUD. badges and the season publish are opt-in routes that answer 503 when their signer is missing, which is
   right for a chain with no contract - but on a chain whose profile HAS the address, a null signer means a key or an address is
   wrong, and that has to reach the log rather than the player's 503. */
if (BADGES_ADDRESS && !badgeAttestor) console.error('[chain] badges are configured for ' + CHAIN.key + ' (' + BADGES_ADDRESS + ') but the attestor could not be built: check BADGE_ATTESTOR_KEY. Claims will answer 503');
if (SEASON_ADDRESS && !seasonSigner) console.error('[chain] season is configured for ' + CHAIN.key + ' (' + SEASON_ADDRESS + ') but the signer could not be built: check BADGE_ATTESTOR_KEY. Publishing will answer 503');
const BADGE_DEFS = [
  { id: 1, name: 'Season 1 Founder', rule: 'Awarded to the first 1000 explorers of Season 1.', ok: (p, f) => Boolean(f) },
  { id: 2, name: 'Wayfarer', rule: 'Earn 100 points in Season 1.', ok: p => Number(p.points) >= 100 },
  { id: 3, name: 'Voyager', rule: 'Earn 500 points in Season 1.', ok: p => Number(p.points) >= 500 },
  { id: 4, name: 'Legend', rule: 'Earn 1000 points in Season 1.', ok: p => Number(p.points) >= 1000 },
  { id: 5, name: 'Pilot', rule: 'Fly a plane or helicopter above 10 m.', ok: p => Boolean(p.facts && p.facts.flew) }
];
const attestHits = new Map();
const hubPriceCache = { at: 0, body: null };
const montraCache = { at: 0, body: null, cfg: null };
const FOUNDER_CAP = 1000, DROP_REWARD = 100, DROP_RADIUS = 7;
let founderCache = { at: 0, map: new Map() };
async function founderMap() {
  if (Date.now() - founderCache.at < 60e3 && founderCache.map.size) return founderCache.map;
  try { const rows = await store.founderRows(); const m = new Map(); rows.forEach(r => m.set(r.id, r.no)); founderCache = { at: Date.now(), map: m }; } catch { founderCache.at = Date.now(); }
  return founderCache.map;
}
const utcDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
function dropOfDay(day = utcDay()) { // deterministic from the date: same drop for everyone, no storage needed
  const keys = CITIES.map(c => c[0]).filter(id => Array.isArray(SPOTS[id]) && SPOTS[id].length);
  const h = crypto.createHash('sha256').update('vagro-drop:' + day).digest();
  const city = keys[h.readUInt32BE(0) % keys.length], list = SPOTS[city], spot = list[h.readUInt32BE(4) % list.length];
  const c = CITIES.find(x => x[0] === city);
  const endsAt = Date.parse(day + 'T00:00:00Z') + 86400e3;
  return { day, city, cityName: c ? c[1] : city, x: spot[0], z: spot[1], reward: DROP_REWARD, radius: DROP_RADIUS, endsAt };
}
const PRIVY_TICKET_KEY = crypto.createHash('sha256').update('vagro-ticket|' + (process.env.PRIVY_APP_SECRET || crypto.randomBytes(16).toString('hex'))).digest('hex'); // derived from the secret: survives restarts
/* ---- Privy email sign-in (Dec 2): link a verified email to an explorer, or recover it on another device.
   The App Secret (PRIVY_APP_SECRET) is only ever read here on the server, never sent to the browser. ---- */
const PRIVY_APP_ID = process.env.PRIVY_APP_ID || 'cmx54i6kt01je0gjh5s3vz9zy';
const PRIVY_APP_SECRET = process.env.PRIVY_APP_SECRET || '';
const PRIVY_ON = Boolean(PRIVY_APP_SECRET);
const PRIVY_HEADERS = { 'content-type': 'application/json', 'privy-app-id': PRIVY_APP_ID, 'privy-client': 'vagro-server:1.0', origin: 'https://www.vagro.xyz' };
let privyJwks = { at: 0, keys: [] };
async function privyKeys() {
  if (Date.now() - privyJwks.at < 3600e3 && privyJwks.keys.length) return privyJwks.keys;
  const r = await fetch('https://auth.privy.io/api/v1/apps/' + PRIVY_APP_ID + '/jwks.json');
  const j = await r.json();
  privyJwks = { at: Date.now(), keys: Array.isArray(j.keys) ? j.keys : [] };
  return privyJwks.keys;
}
const b64u = x => Buffer.from(String(x).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
async function privyVerifyJwt(token) { // ES256 signature + iss/aud/exp checks; returns the Privy user id (did:privy:...) or null
  try {
    const [h, p, sig] = String(token).split('.');
    if (!h || !p || !sig) return null;
    const head = JSON.parse(b64u(h).toString()); const claims = JSON.parse(b64u(p).toString());
    if (head.alg !== 'ES256') return null;
    const key = (await privyKeys()).find(k => k.kid === head.kid);
    if (!key) return null;
    const ok = crypto.verify('sha256', Buffer.from(h + '.' + p), { key: crypto.createPublicKey({ key, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, b64u(sig));
    if (!ok) return null;
    if (claims.iss !== 'privy.io' || claims.aud !== PRIVY_APP_ID || !(claims.exp * 1000 > Date.now())) return null;
    return /^did:privy:/.test(claims.sub || '') ? claims.sub : null;
  } catch { return null; }
}
async function privyUser(did) { // server-side lookup with the App Secret: confirms the account and its verified email
  const r = await fetch('https://auth.privy.io/api/v1/users/' + encodeURIComponent(did), { headers: Object.assign({}, PRIVY_HEADERS, { authorization: 'Basic ' + Buffer.from(PRIVY_APP_ID + ':' + PRIVY_APP_SECRET).toString('base64') }) });
  if (!r.ok) return null;
  return r.json();
}
const privyHits = new Map();
function privyLimited(ip, kind, max) {
  const k = kind + ':' + ip, now = Date.now(); const a = (privyHits.get(k) || []).filter(t => now - t < 10 * 60e3);
  a.push(now); privyHits.set(k, a); if (privyHits.size > 5000) privyHits.clear();
  return a.length > max;
}
function send(res, status, body, headers) {
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  }, headers || {}));
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

const { readBody } = require('./read-body');
const { markerFor } = require('./test-marker');
const { speedFor } = require('./movement'); /* #1424ze the vehicle's speed class, so a walk and a supercar are not the same claim */

const MIME = { '.webmanifest': 'application/manifest+json', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.webp': 'image/webp', '.woff2': 'font/woff2' };

/* ---- secp256k1 recovery + keccak-256 (vendored js-sha3, MIT) for verified wallet sign-in on X Layer (Dec 1) ---- */
const { keccak_256 } = require('./vendor/sha3.js');
function keccak256(buf) { return Buffer.from(keccak_256(new Uint8Array(buf)), 'hex'); }
const SEC_P = 2n**256n - 2n**32n - 977n;
const SEC_N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141n;
const SEC_G = [0x79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798n, 0x483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8n];
const modP = (a, m) => { const r = a % m; return r < 0n ? r + m : r; };
const powMod = (a, e, m) => { let r = 1n, b = modP(a, m); while (e > 0n) { if (e & 1n) r = modP(r * b, m); b = modP(b * b, m); e >>= 1n; } return r; };
const invMod = (a, m) => powMod(a, m - 2n, m);
function ecAdd(p, q) {
  if (!p) return q; if (!q) return p;
  const [x1, y1] = p, [x2, y2] = q;
  if (x1 === x2) {
    if (modP(y1 + y2, SEC_P) === 0n) return null;
    const m = modP(3n * x1 * x1 * invMod(2n * y1, SEC_P), SEC_P);
    const x3 = modP(m * m - 2n * x1, SEC_P);
    return [x3, modP(m * (x1 - x3) - y1, SEC_P)];
  }
  const m = modP((y2 - y1) * invMod(x2 - x1, SEC_P), SEC_P);
  const x3 = modP(m * m - x1 - x2, SEC_P);
  return [x3, modP(m * (x1 - x3) - y1, SEC_P)];
}
function ecMul(k, p) { let r = null, b = p; while (k > 0n) { if (k & 1n) r = ecAdd(r, b); b = ecAdd(b, b); k >>= 1n; } return r; }
function ecrecoverAddress(hashBuf, r, sv, recId) {
  const x = r + BigInt(recId >> 1) * SEC_N;
  if (x >= SEC_P) return null;
  const alpha = modP(x * x * x + 7n, SEC_P);
  const beta = powMod(alpha, (SEC_P + 1n) / 4n, SEC_P);
  const y = (beta % 2n === BigInt(recId & 1)) ? beta : SEC_P - beta;
  const e = BigInt('0x' + hashBuf.toString('hex'));
  const sR = ecMul(sv, [x, y]);
  const eG = ecMul(modP(e, SEC_N), SEC_G);
  if (!sR || !eG) return null;
  const Q = ecMul(invMod(r, SEC_N), ecAdd(sR, [eG[0], modP(-eG[1], SEC_P)]));
  if (!Q) return null;
  const buf = Buffer.alloc(64);
  let qx = Q[0], qy = Q[1];
  for (let i = 0; i < 32; i++) { buf[31 - i] = Number(qx & 0xffn); qx >>= 8n; buf[63 - i] = Number(qy & 0xffn); qy >>= 8n; }
  return '0x' + keccak256(buf).subarray(12).toString('hex');
}
function verifyPersonalSign(message, signature, address) { /* EIP-191 personal_sign */
  if (!/^0x[0-9a-fA-F]{130}$/.test(signature) || !/^0x[0-9a-fA-F]{40}$/.test(address)) return false;
  const prefix = Buffer.from('\x19Ethereum Signed Message:\n' + Buffer.byteLength(message));
  const hash = keccak256(Buffer.concat([prefix, Buffer.from(message)]));
  const sig = Buffer.from(signature.slice(2), 'hex');
  const r = BigInt('0x' + sig.subarray(0, 32).toString('hex'));
  const sv = BigInt('0x' + sig.subarray(32, 64).toString('hex'));
  let v = sig[64]; if (v >= 27) v -= 27;
  if (v > 1) return false;
  const recovered = ecrecoverAddress(hash, r, sv, v);
  return Boolean(recovered) && recovered.toLowerCase() === address.toLowerCase();
}

/* ---- static file cache + gzip (perf pass, Dec 1) ---- */
const zlib = require('zlib');
const STATIC_CACHE = new Map(); /* file -> { mtimeMs, buf, gz, etag } */
const GZIP_EXTS = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.xml', '.map', '.webmanifest']);
/* #1424y ANNOUNCE THE MODULE GRAPH, DON'T LET IT BE DISCOVERED. Measured on the live build at 4x CPU and 1.6 Mbps: /dist/app.js
   starts at 465 ms and the four world chunks all start at ~2,753 ms - the moment app.js has parsed enough to discover its imports.
   That discovery gap is about 2.3 seconds of the first load, and the page's existing modulepreload points at the entry only, so it
   covers none of it. Measured with the chunks announced up front, in the same browser under the same throttling: ready 5,361 -> 4,065 ms
   and first frame 5,479 -> 4,123 ms. The chunk names are content-hashed per build, so they are read from the dist directory rather than
   written into the HTML, and cached against the directory's mtime. */
let PRELOAD_CACHE = { at: 0, links: '' };
/* #1424y THE ANNOUNCEMENT COMES FROM THE BUILD, not from a walk of the bundle at boot. The first version preloaded every chunk in dist
   (the page went 6 scripts -> 14, parse 3,323 ms -> 7,370 ms: eight chunks the entry never imports); the second walked app.js's import
   lines at request time, which is a parse of a build artifact and a guess that goes quietly wrong the day the bundler changes how it
   emits imports. The build now writes dist/preload.json from esbuild's own metafile - the same step that produces the bundle produces
   the list of what the bundle will fetch - and this reads it. No manifest, no announcement: the page still works, just slower, and the
   measurement says so. */
function distPreloadLinks() {
  try {
    const file = path.join(PUBLIC_DIR, 'dist', 'preload.json');
    const st = fs.statSync(file);
    if (PRELOAD_CACHE.at === st.mtimeMs) return PRELOAD_CACHE.links;
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    /* #1424y the manifest is an object now - {chunks, built_from, built_at} - because the bundle should be able to say what it was
       built from. A bare array is an older manifest and still serves, so a rolled-back dist does not lose its preloads. */
    const chunks = Array.isArray(manifest) ? manifest : (manifest && Array.isArray(manifest.chunks) ? manifest.chunks : []);
    const links = chunks.filter(f => /^chunk-[A-Za-z0-9_-]+\.js$/.test(f))
      .sort() /* the build writes it sorted; sorting again keeps the served order stable even if a manifest is hand-edited */
      .map(f => '<link rel="modulepreload" href="/dist/' + f + '">').join('');
    PRELOAD_CACHE = { at: st.mtimeMs, links };
    return links;
  } catch { return ''; }
}

/* The page is told which chain it is on, from the same profile the server signs with: one source of truth, and no chain id in
   the browser that can disagree with the server. Escaped for a script body because the payload is JSON, not HTML. */
function chainScriptTag() {
  const pub = { chainId: CHAIN.chainId, chainName: CHAIN.chainName, currency: CHAIN.currency, rpc: CHAIN.rpc, explorer: CHAIN.explorer, contracts: CHAIN.contracts, token: (require('./chain-config.js').TOKEN || null) };
  return '<script>window.__CHAIN=' + JSON.stringify(pub).replace(/</g, '\\u003c') + ';</script>';
}

function serveStatic(req, res, pathname) {
  const host = String((req.headers && req.headers.host) || '').toLowerCase();
  /* #1682 THE APEX LOSES THE PATH. https://vagro.xyz/play answers 301 Location: https://www.vagro.xyz - the path and the query
     are dropped - so a shared or typed /play link lands on the landing page instead of the game, and the person who sent it never
     sees the Play button where they expect the game. Today that hop is a Heroku URL redirect in front of the app (the response
     carries z-urlredirect-redirected-for and the apex does not resolve to this app's domain), and that redirect cannot preserve a
     path. So the app answers for the apex itself: if a request ever arrives here with the apex host, it is a 301 to the same path
     and query on www. That makes the fix one DNS change away instead of a behaviour that has to be written on the day someone
     remembers, and it is inert until the apex points at the app. */
  if (host === 'vagro.xyz' || host === 'vagro.xyz:443' || host === 'vagro.xyz:80') {
    const q = String(req.url || '').indexOf('?');
    const search = q >= 0 ? String(req.url).slice(q) : '';
    res.writeHead(301, { Location: 'https://www.vagro.xyz' + (pathname || '/') + search, 'Cache-Control': 'no-cache' });
    res.end();
    return;
  }
  const docsHost = host.startsWith('docs.'); /* docs.vagro.xyz serves the docs site */
  let rel = decodeURIComponent(
    pathname === '/' ? (docsHost ? '/docs-site/index.html' : '/landing.html')
    : (pathname === '/play' || pathname === '/play/') ? '/index.html'
    : (pathname === '/credits' || pathname === '/credits/') ? '/credits.html' /* #402 the credits page a player can actually reach */
    : (pathname === '/ember' || pathname === '/ember/') ? '/ember/index.html' /* #1649 the Ember launchpad page: a directory is not a file, and stat() answers 404 for it - the route has to name the file */
    : pathname === '/index.html' ? '/index.html' /* direct game link keeps working */
    : docsHost ? '/docs-site/index.html' /* single-page docs: every path on the docs host lands here */
    : (pathname === '/docs' || pathname === '/docs/') ? '/docs-site/index.html'
    : pathname);
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  const relative = path.relative(PUBLIC_DIR, file); //298 a sibling named public-* is outside too, despite sharing the string prefix
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) { send(res, 403, { error: 'forbidden' }); return; }
  fs.stat(file, (statErr, st) => {
    if (statErr || !st.isFile()) { send(res, 404, { error: 'not found' }); return; }
    const ext = path.extname(file);
    let entry = STATIC_CACHE.get(file);
    if (!entry || entry.mtimeMs !== st.mtimeMs) {
      try {
        let buf = fs.readFileSync(file);
        if (ext === '.html') {
          let html = buf.toString();
          if (html.includes('</head>')) html = html.replace('</head>', chainScriptTag() + '</head>');
          if (distPreloadLinks() && html.includes('<link rel="modulepreload" href="/dist/app.js"')) html = html.replace('</head>', distPreloadLinks() + '</head>');
          buf = Buffer.from(html);
        }
        entry = { mtimeMs: st.mtimeMs, buf, gz: GZIP_EXTS.has(ext) && buf.length > 1024 ? zlib.gzipSync(buf, { level: 6 }) : null, etag: '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '"' };
        STATIC_CACHE.set(file, entry);
      } catch { send(res, 404, { error: 'not found' }); return; }
    }
    /* #251 the bundle entry names its chunks by content hash, and every deploy removes the previous build's chunks. A
       browser that kept app.js for its 300 s cache window would then ask for a chunk that no longer exists, so a lazy
       import (Launchpad, football) failed with a 404 until the cache expired. The dist files now revalidate every load
       (ETag, so an unchanged file costs a 304) and a reload can never pair an old entry with new chunks. */
    const inDist = relative.startsWith('dist' + path.sep);
    /* #253 the stylesheet revalidates too: with deploys every ten minutes, a five-minute CSS cache could pair a fresh
       bundle with an old sheet - the same class of mismatch as the hashed chunks in #251, one file over. Images, fonts and
       media keep their cache; an unchanged .css costs a 304. */
    const cacheControl = ext === '.html' || ext === '.css' || inDist ? 'no-cache' : GZIP_EXTS.has(ext) ? 'public, max-age=300' : 'public, max-age=3600';
    if (req.headers['if-none-match'] === entry.etag) { res.writeHead(304, { 'ETag': entry.etag, 'Cache-Control': cacheControl }); res.end(); return; }
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cacheControl, 'ETag': entry.etag, 'Vary': 'Accept-Encoding' };
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
    if (range && (ext === '.mp4' || ext === '.webm')) { /* video needs byte ranges (iOS Safari) */
      const total = entry.buf.length; let a = range[1] === '' ? Math.max(0, total - Number(range[2])) : Number(range[1]); let z = range[1] === '' || range[2] === '' ? total - 1 : Math.min(Number(range[2]), total - 1);
      if (!(a <= z) || a >= total) { res.writeHead(416, { 'Content-Range': 'bytes */' + total }); res.end(); return; }
      res.writeHead(206, Object.assign({}, headers, { 'Content-Range': 'bytes ' + a + '-' + z + '/' + total, 'Content-Length': z - a + 1, 'Accept-Ranges': 'bytes' })); res.end(entry.buf.subarray(a, z + 1)); return;
    }
    if (ext === '.mp4' || ext === '.webm') headers['Accept-Ranges'] = 'bytes';
    if (entry.gz && /\bbr\b/.test(String(req.headers['accept-encoding'] || ''))) { /* #61 brotli, built on first request per file version */
      if (!entry.br) { try { entry.br = zlib.brotliCompressSync(entry.buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }); } catch { entry.br = false; } }
      if (entry.br) { headers['Content-Encoding'] = 'br'; headers['Content-Length'] = entry.br.length; res.writeHead(200, headers); res.end(entry.br); return; }
    }
    if (entry.gz && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) { headers['Content-Encoding'] = 'gzip'; headers['Content-Length'] = entry.gz.length; res.writeHead(200, headers); res.end(entry.gz); return; }
    headers['Content-Length'] = entry.buf.length;
    res.writeHead(200, headers); res.end(entry.buf);
  });
}

/* ---------------- routes ---------------- */

async function handleApi(req, res, url, parts) {
  if (req.method === 'OPTIONS') return send(res, 204, {});

  if (req.method === 'POST' && url.pathname === '/api/client-error') { /* #21 crash reporter: error text and page path only. No IP, token, name, wallet or query string is kept. */
    if (!hit(clientErrRate, clientIp(req), Date.now(), 600000, 20) || !hit(clientErrRate, '*all', Date.now(), 3600000, 300)) return send(res, 429, { error: 'slow down' });
    const body = await readBody(req);
    const clean = (v, n) => String(v == null ? '' : v).replace(/0x[0-9a-fA-F]{40,}/g, '0x[hex]').replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]').replace(/\b(p|tok|token)_[A-Za-z0-9_-]{8,}/g, '[id]').replace(/[A-Fa-f0-9]{32,}/g, '[hex]').replace(/[?#][^\s)'"]*/g, '').replace(/[\u0000-\u001F\u007F]/g, ' ').slice(0, n);
    const row = { at: new Date().toISOString(), kind: clean(body.kind, 16) === 'promise' ? 'promise' : 'error', msg: clean(body.msg, 300), src: clean(body.src, 120), line: Number(body.line) | 0, col: Number(body.col) | 0, page: clean(body.page, 60) };
    if (!row.msg) return send(res, 400, { error: 'msg required' });
    clientErrors.push(row); if (clientErrors.length > 100) clientErrors.shift();
    console.log('[client-error] ' + JSON.stringify(row));
    return send(res, 200, { ok: true });
  }

  /* #1424j the pre-Play event: one row per page load that displayed the join card, so the drop between "saw the card" and
     "pressed Play" is a number rather than an assumption. No player exists yet at this point, so it is unauthenticated by
     necessity: it carries no identifier, only a hashed address for de-duplication, and it is rate-limited per address so it
     cannot be used to write rows in bulk. A rig or QA client is recorded with rig = true rather than refused, because the
     filter belongs in the data - the same rule the baseline uses for ua node. */
  if (req.method === 'POST' && url.pathname === '/api/join-view') {
    if (!bucket(joinViewMap, clientIp(req), Date.now(), 20, 120)) return send(res, 429, { error: 'too many' });
    const vUa = String(req.headers['user-agent'] || '');
    const vMarked = markerFor(req.headers['x-vagro-test'], vUa, req.headers['x-vagro-rig-key'], process.env.VAGRO_RIG_KEY).isTest;
    /* #1702 the same route carries the second signal: `d` is the dwell in milliseconds, `dn` the pointer downs and `sc` whether
       anything scrolled. A beacon without `d` is the view itself, exactly as before. */
    if (url.searchParams.has('d')) {
      store.recordJoinViewDwell(clientIp(req), url.searchParams.get('v'), url.searchParams.get('d'), url.searchParams.get('dn'), url.searchParams.get('sc') === '1').catch(() => {});
      return send(res, 200, { ok: true, dwell: true });
    }
    store.recordJoinView(vUa, req.headers.referer || '', vMarked, clientIp(req), url.searchParams.get('v')).catch(() => {});
    return send(res, 200, { ok: true });
  }

  /* #1508 POST /api/travel { to } -> a single-use token bound to (player, from, to). The refusal reasons are separate because they
     send a player to different places: an unknown city is a bug in the client, "already there" is a no-op, "stay a minute" is the
     attribution condition, and "a journey is already booked" means one is outstanding. */
  if (req.method === 'POST' && url.pathname === '/api/travel') {
    const body = await readBody(req);
    /* the same authentication the other player routes use: the id in the body, the token in the header, compared in constant time */
    const who = String((body && body.playerId) || '');
    const me0 = who ? await store.getPlayer(who) : null;
    if (!me0 || !checkToken(me0.token, req.headers.authorization)) return send(res, 401, { error: 'sign in to your explorer first' });
    const player = me0;
    const to = String((body && body.to) || '');
    const from = player.city || 'elysiumhub';
    if (!CITIES.some((c) => c[0] === to)) return send(res, 400, { error: 'unknown city' });
    if (to === from) return send(res, 409, { error: 'you are already there' });
    const present = await store.citySeenBefore(player.id, from, Date.now() - TRAVEL_PRESENCE_MS).catch(() => false);
    if (!present) return send(res, 409, { error: 'stay a minute where you are before you leave' });
    const issued = await store.travelTokenCount(player.id, Date.now() - 3600000).catch(() => 0);
    if (issued >= TRAVEL_PER_HOUR) return send(res, 429, { error: 'too many journeys this hour' });
    const token = 'tr_' + crypto.randomBytes(12).toString('hex');
    /* #1510 the journey's length is decided here, from the distance between the two cities, and the token cannot be spent before it */
    const secs = journeySeconds(from, to, TRAVEL_TTL_SECONDS);
    const ok = await store.travelTokenIssue(player.id, from, to, token, TRAVEL_TTL_SECONDS, secs).catch(() => false);
    if (!ok) return send(res, 409, { error: 'a journey is already booked' });
    return send(res, 200, { token, from, to, journeySeconds: secs, arrivesAt: new Date(Date.now() + secs * 1000).toISOString(), expiresAt: new Date(Date.now() + TRAVEL_TTL_SECONDS * 1000).toISOString() });
  }

  /* #1510 STRONG EVIDENCE MARKS, and these are the strongest there are: a desktop or headless user agent, a desktop-width viewport at
     a device pixel ratio of 1, or a device string that names no phone at all. Weak evidence would only label, and nothing here is weak
     - a phone reports its own UA, its own dpr and its own viewport, so a row that fails all three is not a phone. */
  const perfMarkerFor = (r) => {
    const ua = String(r.device || '').toLowerCase();
    if (!ua) return 'no-device';
    const phoneish = /iphone|ipad|ipod|android|mobile/.test(ua);
    if (!phoneish && /headless|x11; linux|x11; ubuntu|linux x86_64|windows nt|macintosh|cros /.test(ua)) return 'desktop-ua';
    if (!phoneish && (Number(r.dpr) || 1) <= 1 && (Number(r.w) || 0) >= 1200) return 'desktop-viewport';
    if (!phoneish) return 'no-phone-in-ua';
    return null;
  };

  /* #1510 POST /api/perf - the game's own frame time, once per session. It carries no player data beyond the id it is already signed
     in with (#1512: and that id is only used to find the row the bearer token is then checked against), it is aggregated before it
     leaves the page, and the numbers are bounded here rather than trusted: a client that sends
     nonsense gets a 400, and a session that reports twice is one row. The alternative to this route was asking the player what his
     phone does, which is how a week was spent measuring a harness. */
  if (req.method === 'POST' && url.pathname === '/api/perf') {
    if (!bucket(perfMap, clientIp(req), Date.now(), 60, 600)) return send(res, 429, { error: 'too many' });
    const body = await readBody(req);
    const num = (v, lo, hi) => (Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : null);
    const sessionId = String((body && body.sessionId) || '');
    if (!/^[A-Za-z0-9_-]{4,64}$/.test(sessionId)) return send(res, 400, { error: 'no session' });
    const frames = num(body.frames, 10, 100000);
    const medianMs = num(body.medianMs, 1, 5000);
    const p95Ms = num(body.p95Ms, 1, 5000);
    const worstMs = num(body.worstMs, 1, 60000);
    /* #1518 frames kept and frames seen: `frames` is the count of gaps under 2000 ms, `sampled` is every frame the loop saw */
    const sampled = num(body.sampled, 0, 100000);
    if (frames == null || medianMs == null || p95Ms == null || worstMs == null) return send(res, 400, { error: 'no numbers' });
    if (p95Ms < medianMs || worstMs < p95Ms) return send(res, 400, { error: 'impossible distribution' });
    /* #1512 THE ROW BELONGS TO THE PLAYER THE TOKEN PROVES, NOT THE ONE THE BODY NAMES. Every route that acts on a player already
       verifies `Authorization: Bearer` against that player's row (`checkToken`, and the ping refuses without it at 2461); this route
       was the one place that recorded whose row it was without asking. A report with a valid token is attributed to the player that
       token belongs to; a report without one is stored with no player rather than the id it typed, because a field that names
       someone is evidence about them and an unverified name is not evidence. */
    /* #1512 THE BODY NO LONGER DECIDES WHO THE ROW BELONGS TO. It may name anybody; the token is resolved to the row it was issued
       for and that player owns the report. A report with no valid token is stored with no player rather than the name it typed. */
    let authedId = null;
    try { const owner = await store.playerByToken(req.headers.authorization); authedId = owner ? owner.id : null; } catch { /* an unattributable row still measures a device */ }
    const rowIn = { sessionId, playerId: authedId, why: body.why, frames, sampled, medianMs, p95Ms, worstMs,
      device: body.device, conn: body.conn, dpr: num(body.dpr, 0, 8), w: num(body.w, 0, 20000), h: num(body.h, 0, 20000), sha: body.sha };
    rowIn.testMarker = perfMarkerFor(rowIn);
    /* #1510 THE SHA IS THE SERVER'S, NOT THE CLIENT'S. The first four rows in production carry an empty sha: the page reads a global
       (`__vagroBuildSha`) that nothing ever sets, so the column was null by construction - a field that looks like provenance and can
       never hold any. The server knows which build it is running, and a client cannot lie about it. */
    rowIn.sha = (BUILD_INFO && BUILD_INFO.builtFrom) || null;
    const okRow = await store.recordClientPerf(rowIn).catch(() => false);
    if (okRow) perfCache.at = 0; /* a new row must be visible on the next health read, not up to a minute later */
    return send(res, okRow ? 200 : 409, { ok: !!okRow });
  }

  if (req.method === 'POST' && url.pathname === '/api/join') {
    const joinUa = String(req.headers['user-agent'] || '');
    const joinIsMarked = markerFor(req.headers['x-vagro-test'], joinUa, req.headers['x-vagro-rig-key'], process.env.VAGRO_RIG_KEY).isTest;
/* #396 a rig or QA account is never refused, but only when it proves it is one with the server's own key - a header the client can set for itself is not proof */
    if (!joinIsMarked) {
      if (!hit(joinGlobalRate, '*all', Date.now(), 3600000, JOIN_GLOBAL_MAX)) {
        joinRefused.global++;
        store.recordJoinRefusal('global', clientIp(req)).then(() => { joinRefusalWrites.ok++; }).catch(() => { joinRefusalWrites.failed++; });
        console.warn('[JOIN_REFUSED] reason=global-ceiling ceiling=' + JOIN_GLOBAL_MAX + '/h refused_total=' + joinRefused.global);
        return send(res, 429, { error: 'the world is very busy right now, please try again in a few minutes' });
      }
      if (!bucket(joinBucketMap, clientIp(req), Date.now(), JOIN_BURST, JOIN_PER_HOUR)) {
        joinRefused.bucket++;
        store.recordJoinRefusal('ip-bucket', clientIp(req)).then(() => { joinRefusalWrites.ok++; }).catch(() => { joinRefusalWrites.failed++; });
        console.warn('[JOIN_REFUSED] reason=ip-bucket burst=' + JOIN_BURST + ' refill=' + JOIN_PER_HOUR + '/h refused_total=' + joinRefused.bucket);
        return send(res, 429, { error: 'too many new players from this network right now, please try again in a few minutes' });
      }
      /* #503 shadow only: this never refuses a join. It exists so a day of real traffic shows what a real arrival looks
         like against ten a minute, and so a scripted burst is visible in the log the moment it happens. */
      if (!bucket(joinShadowMap, clientIp(req), Date.now(), JOIN_SHADOW_PER_MIN, JOIN_SHADOW_PER_MIN * 60)) {
        joinShadow.seen++;
        console.warn('[JOIN_SHADOW] over=' + JOIN_SHADOW_PER_MIN + '/min ip=' + clientIp(req) + ' ua=' + JSON.stringify(joinUa.slice(0, 90)) + ' shadow_total=' + joinShadow.seen + ' (not refused)');
      }
    }
    const body = await readBody(req);
    const name = String(body.name || '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 24);
    const district = body.district === 'none' ? 'none' : districtKey(String(body.district || ''));
    if (!name) return send(res, 400, { error: 'name is required' });
    if (Safety.badWords(name) || Safety.contactInfo(name)) return send(res, 400, { error: 'please pick a friendly name without bad words, links or contact details' });
    if (!district) return send(res, 400, { error: 'unknown district' });
    if (body.adult !== true) return send(res, 400, { error: 'adult confirmation required' });
    const rawToken = crypto.randomBytes(24).toString('hex');
    const player = {
      id: 'p_' + crypto.randomBytes(9).toString('hex'),
      token: HASH_TOKENS ? hashToken(rawToken) : rawToken,
      name, district, points: JOIN_BONUS,
      look: cleanLook(body.look),
      auth: 'guest', joinedAt: new Date().toISOString(), lastSeen: Date.now(),
    };
    await store.putPlayer(player);
    /* #1459 the address the join came from, hashed at the edge and written once. A failure here must not refuse a join - the player
       is already created - but it is counted rather than swallowed, because a column that silently stops being written is the same
       as no column. */
    { const h = ipHash(clientIp(req));
      if (!h) { ipHashWrites.noSalt++; } /* the salt is absent or malformed: no row is written rather than an unsalted one */
      else store.setJoinIpHash(player.id, h).then(() => { ipHashWrites.ok++; }).catch(() => { ipHashWrites.failed++; }); }
    /* #247 browser-test players carry a durable marker, so a cleanup is one statement instead of an archaeology dig.
       The marker is set when the request says it is a test, and automatically for an automation user agent.
       It is bookkeeping only: never returned by any endpoint and never shown in the game. */
    const ua = String(req.headers['user-agent'] || '');
    /* #548 a card id is public by design - it is in the card's own image URL and in the page HTML - so an unvalidated one lets
       anyone who has seen a card attribute a join to it, which makes a card's arrival count indistinguishable from a real one in
       the very funnel this work exists to read. Two gates, both cheap: the id must have the shape we mint, and a share_cards row
       must exist for it. A bad card is simply not a card - it is dropped and the join falls through to the invite or the Referer
       exactly as before, so validation can never cost a join. */
    if (body && body.card) {
      const cid = String(body.card);
      const shaped = /^[A-Za-z0-9_-]{1,32}$/.test(cid);
      const exists = shaped && Boolean(await store.getShareCard(cid).catch(() => null));
      if (!exists) {
        body.card = '';
        /* #566 a card that has the shape we mint but no row is a legitimate arrival losing its attribution - a deleted card,
           or a card id from a build that no longer exists. Silence hides that, so it is counted next to the refusals in the
           same table (reason 'card-missing'). A counter must never cost a join. */
        if (shaped) { try { await store.recordJoinRefusal('card-missing', clientIp(req)); } catch { /* never fail a join for a count */ } }
      }
    }
    const referrer = referrerOf(req.headers, body, req.url); /* #446 'none' when nothing said where they came from, so absence is a fact and not a blank */
    { /* #1503 THE JOIN IS THE ONLY PLACE THE OFFSET IS EVER WRITTEN, and it is written for every account. A client that sends no
         usable `tz` used to land on the column's `default 0` - UTC forever - which is harmless for the rate but makes "the day is the
         player's own" false for that account. It now falls back to the DEFAULT CITY'S offset, and `tzSet` is recorded either way, so
         nobody is silently on UTC without a record of it. */
      const claimed = Number(body.tz);
      const usable = Number.isFinite(claimed) && Math.abs(claimed) <= 840;
      player.tzOffset = usable ? Math.round(claimed) : DEFAULT_TZ_OFFSET;
      /* #1510 THE RECORD SAYS WHERE THE OFFSET CAME FROM, NOT ONLY THAT ONE WAS SET. `tzSource` was computed and kept in memory but never
         persisted, so after the request the record said "an offset was set" and not whether it was the account's own or the default
         city's - which is the difference between "this player is in Kerala" and "we assumed Kerala", and it is read during an incident. */
      try { player.facts = Object.assign({}, player.facts || {}, { tzSet: true, tzSource: usable ? 'body' : 'default-city' }); store.setPlayerFact(player.id, 'tzSet', true).catch(() => {}); store.setPlayerFact(player.id, 'tzSource', usable ? 'body' : 'default-city').catch(() => {}); } catch { /* a marker is never worth failing a join */ }
      try { await store.setTz(player.id, player.tzOffset); } catch { /* never fail a join for a clock */ } }
    /* #1505 THE SUSPECT SIGNAL MARKS, IT DOES NOT ONLY LABEL. On 29 Dec a curl join with the rig key and no test header was a person to
       `markerFor` and `ua:curl` to `automationReason` on the SAME REQUEST, and nothing reconciled them: it took founder number 64 and sat
       in the public founder list for half an hour. Two instruments, one observation, opposite conclusions - so one direction is chosen
       here: a STRONG automation signal marks the join as a test account, which is also what stops it taking a founder number.
       Strong means the user agent (`ua:*`) or a script-shaped name (`name:auto`). The weak signals (`tz:zero`, which an honest UTC
       player with a hardened browser can trip) still only label, because marking on those would cost a real player their number to
       catch nobody. A keyed request is already a test and keeps its own marker. */
    let suspect = null;
    try { suspect = joinIsMarked ? null : automationReason(req.headers, { ua, tz: player.tzOffset, name: player.name }); await store.setJoinSuspect(player.id, suspect); } catch { /* a label must never fail a join */ } /* #461 #598 */
    const strongSuspect = !!(suspect && /(^|\+)(ua:|name:auto)/.test(suspect));
    try { try { await store.setAdultSource(player.id, (body && body.adultSource) || 'card'); } catch { /* a provenance note must never fail a join */ } await store.setArrivalInfo(player.id, ua, referrer); await store.recordArrival(player.id, ua, referrer, player.city || null); await store.funnelInsert(player.id, SID_OF(req), player.city || null, (body && body.visit) || null); /* #1699 THE JOIN HANDLER PARSES ITS OWN BODY into `body` and never sets req.body, so this read null on every join that has ever been made - including the recovery join, which does send the id. Both halves of #1424y's tie were broken: the client did not send it and the server did not look where it reads. */ /* #369 the row names the city the player actually spawned in: it was inserted null and nothing ever filled it */ } catch { /* measurement must never fail a join */ } /* #368 */
    /* #449 the header carries a name, not just a yes: x-vagro-test: qa-vesper marks the row qa-vesper at creation, so a
       collaborator's QA account is labelled without a later UPDATE. The bare 1 still means rig, and anything that does not
       match the pattern is stored as rig rather than echoed into the column. markerFor holds that rule and is tested. */
    const { isTest, marker: testMarker } = markerFor(req.headers['x-vagro-test'], ua, req.headers['x-vagro-rig-key'], process.env.VAGRO_RIG_KEY);
    /* #1505 the suspect signal is the second way in, so a probe without the key cannot take a founder number by forgetting a header */
    const isTestJoin = isTest || strongSuspect;
    const joinMarker = isTest ? testMarker : 'rig';
    if (isTestJoin) {
      try { await store.setTestMarker(player.id, joinMarker); } catch { /* a marker failure must never fail a join */ }
    }
    /* #248 a test player never takes a Founder number: the 1000 slots are for players who are actually here */
    if (!isTestJoin) { try { const no = await store.issueFounderNo(player.id); if (no) founderCache.at = 0; } catch { /* a number is never worth failing a join for */ } }
    /* #242 every player gets a provisional handle at join, the same recipe the migration used for the 530 already here */
    try { await store.setHandle(player.id, provisionalHandle(player.id)); } catch { try { await store.setHandle(player.id, 'explorer' + crypto.randomBytes(4).toString('hex')); } catch { /* the claim screen can still set one */ } }
    if (founderCache.map.size < FOUNDER_CAP) founderCache.at = 0;
    if (district !== 'none') await store.bumpDistrict(district, 1, JOIN_BONUS);
    return send(res, 201, { player: Object.assign(publicPlayer(player), { stampsEver: 0 }), token: rawToken, joinBonus: JOIN_BONUS });
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/passport-nft/')) { // ERC-721 metadata for the soulbound passport NFT
    const m = url.pathname.match(/^\/api\/passport-nft\/(\d+)\.json$/);
    if (!m) return send(res, 404, { error: 'not found' });
    const id = m[1];
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=300' });
    return res.end(JSON.stringify({
      name: 'Vagro Explorer Passport #' + id,
      description: 'A unique explorer passport for the Vagro world game on X Layer (Hyperliquid L2). Soulbound: it belongs to the wallet that earned it and cannot be transferred. In-game collectible only - no sale, no value promise.',
      image: 'https://www.vagro.xyz/passport-nft.svg',
      external_url: 'https://www.vagro.xyz/',
      attributes: [{ trait_type: 'Type', value: 'Explorer Passport' }, { trait_type: 'Chain', value: 'X Layer' }, { trait_type: 'Soulbound', value: 'Yes' }],
    }));
  }
  /* ---- the X Layer launchpad (X Layer launchpad) read-only feed, cached so the game never hammers their API ---- */
  if (req.method === 'GET' && url.pathname === '/api/montra/tokens') {
    /* #1648 DEAD SINCE THE ELYSIUM PROFILE WAS RETIRED, AND NAMED RATHER THAN LEFT LOOKING ALIVE. This feed reads DexScreener
       pairs on the Elysium chain, and Elysium is no longer a chain this build knows, so the branch below is the only one that can
       run: the endpoint answers an empty feed everywhere. The coin's price is therefore not served by the game at all. Removing
       the path is a separate change; leaving it unmarked would be the "a column that can never say yes" fault in code form. */
    if (CHAIN.key !== 'elysium') return send(res, 200, { source: null, tokens: [] }); // retired with the Elysium profile: no chain this build knows has a launchpad feed
    const now = Date.now();
    if (!montraCache.body || now - montraCache.at > 30000) {
      try {
        const [t, c] = await Promise.all([fetch('https://api.montramarkets.xyz/api/tokens?sort=new&limit=12', { signal: AbortSignal.timeout(6000) }).then(r => r.json()), montraCache.cfg ? Promise.resolve(montraCache.cfg) : fetch('https://api.montramarkets.xyz/api/config', { signal: AbortSignal.timeout(6000) }).then(r => r.json())]);
        const clean = v => String(v == null ? '' : v).slice(0, 66);
        montraCache.cfg = c;
        montraCache.body = { source: 'montramarkets.xyz', factory: /^0x[0-9a-f]{40}$/i.test(c.contracts && c.contracts.factory) ? c.contracts.factory : null, launchFee: clean(c.launchFee), tokens: (t.tokens || []).slice(0, 12).map(k => ({ address: clean(k.address), name: clean(k.name), symbol: clean(k.symbol), creator: clean(k.creator), quote: clean(k.quote && k.quote.symbol), marketCapUsd: Number(k.marketCapUsd) || 0, holders: Number(k.holders) || 0, launchedAt: Number(k.launchedAt) || 0 })) };
        montraCache.at = now;
      } catch { if (!montraCache.body) return send(res, 502, { error: 'X Layer is not reachable right now' }); }
    }
    return send(res, 200, montraCache.body);
  }
  /* ---- X Layer Hub price boards. Prices come only from X Layer's own API (hypercore quotes for OKB and KNTQ, launch price for MONTRA). Nothing is hard-coded; an unverifiable token returns null and the board says "price unavailable". ---- */
  if (req.method === 'GET' && url.pathname === '/api/hub/prices') {
    /* #1585 THE OKB CHART. The board used to be X Layer-only: on every other chain it returned an empty list, so the hub's token
       towers read "price unavailable" on the chain this game actually runs on. OKB is the gas token of that chain, so it gets a row
       from OKX's own public market API - the ticker for the price and 24 hourly candles for the sparkline - and the same rules as
       every other row here: a number the source did not return is null, and an old number is served as unavailable rather than as
       live. The sparkline is the last 24 closes, oldest first, and it is capped so a longer answer cannot become a different chart. */
    const now = Date.now();
    if (!hubPriceCache.body || now - hubPriceCache.at > 30000) {
      try {
        const J = u => fetch(u, { signal: AbortSignal.timeout(6000) }).then(r => { if (!r.ok) throw new Error('bad status'); return r.json(); });
        const dex = addr => J('https://api.dexscreener.com/latest/dex/tokens/' + addr).then(d => { const ps = (d.pairs || []).filter(p => p.chainId === 'elysium' && p.baseToken && String(p.baseToken.address).toLowerCase() === addr.toLowerCase() && Number(p.priceUsd) > 0 && p.liquidity && p.liquidity.usd >= 5000).sort((x, y) => y.liquidity.usd - x.liquidity.usd); const p = ps[0]; return p ? { usd: Number(p.priceUsd), mc: p.marketCap > 0 ? p.marketCap : null, change: p.priceChange && typeof p.priceChange.h24 === 'number' ? p.priceChange.h24 : null } : null; }).catch(() => null);
        const [iceD, kntqD] = await Promise.all([dex('0x49c08C6Bb912f512A467a2973FB93Cb2c91436dE'), dex('0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0')]);
        // #1585 a source that is down costs its own rows, not the whole board: on X Layer X Layer is unreachable by design, and an
        // unhandled rejection there used to take OKB's live row down with it.
        const [cfg, montra] = await Promise.all([J('https://api.montramarkets.xyz/api/config').catch(() => null), J('https://api.montramarkets.xyz/api/tokens/0x063f7cc5339f92a5fd7baf3d22233044fda1f327').catch(() => null)]);
        const q = sym => ((cfg && cfg.quotes) || []).find(x => x.symbol === sym);
        const num = v => (typeof v === 'number' && isFinite(v) && v > 0) ? v : null;
        const row = (sym, name, usd, source, change, at, mc) => ({ sym, name, usd: num(usd), mcUsd: num(mc), source: num(usd) ? source : null, change24hPct: typeof change === 'number' && isFinite(change) ? Math.round(change * 10) / 10 : null, at: at || null });
        const okx = async p => { const r = await fetch('https://www.okx.com' + p, { signal: AbortSignal.timeout(6000), headers: { accept: 'application/json' } }); if (!r.ok) throw new Error('bad status'); return r.json(); };
        const [okT, okC] = await Promise.all([okx('/api/v5/market/ticker?instId=OKB-USDT').catch(() => null), okx('/api/v5/market/candles?instId=OKB-USDT&bar=1H&limit=24').catch(() => null)]);
        const ok0 = okT && Array.isArray(okT.data) ? okT.data[0] : null;
        const okLast = ok0 && Number(ok0.last) > 0 ? Number(ok0.last) : null;
        const okOpen = ok0 && Number(ok0.open24h) > 0 ? Number(ok0.open24h) : null;
        const okSpark = okC && Array.isArray(okC.data) ? okC.data.map(c => Number(c && c[4])).filter(v => isFinite(v) && v > 0).reverse().slice(-24) : null;
        hubPriceCache.body = { fetchedAt: now, tokens: [
          row('MONTRA', 'X Layer', (montra && montra.priceUsd) || (q('MONTRA') && q('MONTRA').usd), 'montramarkets.xyz', montra && montra.change24hPct, null, montra && montra.marketCapUsd),
          row('OKB', 'Hyperliquid OKB', q('OKB') && q('OKB').usd, 'Hyperliquid spot via montramarkets.xyz', null, q('OKB') && q('OKB').usdAt),
          row('KNTQ', 'Kinetiq', q('KNTQ') && q('KNTQ').usd, 'Hyperliquid spot via montramarkets.xyz', null, q('KNTQ') && q('KNTQ').usdAt, kntqD && kntqD.mc),
                    row('ICE', 'Iceberg', iceD && iceD.usd, 'DexScreener, deepest X Layer pool for contract 0x49c0...36dE', iceD && iceD.change, null, iceD && iceD.mc),
          Object.assign(row('OKB', 'OKB \u00b7 X Layer gas', okLast, 'OKX public ticker, OKB-USDT', okLast && okOpen ? ((okLast - okOpen) / okOpen) * 100 : null, ok0 && Number(ok0.ts) > 0 ? Number(ok0.ts) : null, null), { spark: okSpark && okSpark.length > 1 ? okSpark : null }) ] };
        hubPriceCache.at = now;
      } catch { if (!hubPriceCache.body) return send(res, 502, { error: 'prices unavailable' }); }
    }
    // never serve an old price as live: past 5 minutes without a successful refresh, every row reads unavailable
    if (Date.now() - hubPriceCache.body.fetchedAt > 300000) return send(res, 200, { fetchedAt: hubPriceCache.body.fetchedAt, stale: true, tokens: hubPriceCache.body.tokens.map(t => ({ sym: t.sym, name: t.name, usd: null, mcUsd: null, source: null, change24hPct: null, at: null, spark: null })) });
    return send(res, 200, hubPriceCache.body);
  }
  /* ---- Season badges on X Layer (VagroBadges, soulbound). The server only signs for facts it can verify. ---- */
  if (req.method === 'GET' && url.pathname === '/api/badges/info') {
    return send(res, 200, { chainId: CHAIN.chainId, contract: BADGES_ADDRESS || null, factory: TOKEN_FACTORY_ADDRESS || null, enabled: Boolean(badgeAttestor), season: SEASON_ADDRESS || null, badges: BADGE_DEFS.map(b => ({ id: b.id, name: b.name, rule: b.rule })) });
  }
  if (req.method === 'GET' && url.pathname.startsWith('/api/badge/')) {
    const m = url.pathname.match(/^\/api\/badge\/(\d+)\.json$/); const def = m && BADGE_DEFS.find(b => b.id === Number(m[1]));
    if (!def) return send(res, 404, { error: 'not found' });
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=300' });
    return res.end(JSON.stringify({ name: 'Vagro ' + def.name, description: def.rule + ' Soulbound in-game badge on X Layer. Not for sale, no value promise.', image: 'https://www.vagro.xyz/art/badge-' + def.id + '.png', external_url: 'https://www.vagro.xyz/', attributes: [{ trait_type: 'Season', value: '1' }, { trait_type: 'Soulbound', value: 'Yes' }] }));
  }
  if (req.method === 'GET' && url.pathname === '/api/districts') {
    return send(res, 200, { districts: DISTRICTS.map(([id, en]) => ({ id, name: en })) });
  }
  if (req.method === 'GET' && url.pathname === '/api/items') {
    return send(res, 200, { items: Object.entries(ITEMS).map(([name, points]) => ({ name, points })) });
  }

  if (parts[1] === 'players' && parts[2]) {
  /* #1490 A VALUE THE CLIENT NEEDS CANNOT RIDE ONLY ON THE REPLIES THAT SUCCEED. Three ping replies returned none of the streak fields -
   the per-network 429, the vehicle-claim `positionSuppressed`, and `positionAccepted: false` - and that last one sits AFTER the block
   that advances the streak. So a ping could keep the day, write it, and tell the client nothing: a rig pinging {x:0,z:0} trips the
   movement gate and reads "streak 0, keptDay undefined" while the day was kept. Every ping reply now carries the same three fields,
   including the refusals, and so does the player read. */
/* #1521 THE DAILY GOALS ARE THE SERVER'S, AND `goal_done` IS COMPUTED FROM ITS OWN COUNTERS. The set was defined in the client
   (`GOALS` in public/next-thing.js) and filtered by `goalsOffered()`, which decides a goal is not offered when nobody else is online -
   so two players on the same day could be set different tasks, and a player who finished the four they were shown never closed the
   day. `goal_done` was then whatever the client said it was (`body.goalDone`), which is a client declaring its own success metric.
   THE SET IS FIXED AND ROTATES BY DAY INDEX, the same for everyone, so the season and the leaderboard compare players who were asked
   the same thing. The counts come from `kept_days`, which the collect, stamp and chat routes already write. */
/* #1526 THE SET IS THE GOALS SOMETHING ACTUALLY WRITES. `city` was in it from #1480 and nothing has written `kept_days.cities`
   since #1484 refused to record a city from a ping body (#972 removed the client half). The column stayed writable in SQL, so the
   row read as alive: `goalRows` computed 0/2 for it for every player for ever, `goalsNow.done` could never be true, `goal_done`
   never fired again, and the panel drew a row nobody could finish. A goal with no writer is a goal that cannot advance, and the
   suite passed because its finished-day fixture seeded `cities` by hand - a column no route writes.
   THE RULE, so the next goal does not repeat it: a key in this list must have a route that increments it. collect/stamp/chat are
   written by their routes, route by an accepted step (#1480), and the city is not written by anything because the server has no
   polygons to say which city a point is in (#1484). */
const DAILY_GOALS = [['collect', 'Collect 5 items', 5], ['stamp', 'Stamp a landmark', 1], ['chat', 'Say hello in chat', 1], ['route', 'Travel 400 m on a vehicle', 400]];
function goalRows(row) {
  const r = row || {};
  const n = { collect: Number(r.collects) || 0, stamp: Number(r.stamps) || 0, chat: Number(r.chats) || 0, route: Number(r.metres) || 0 }; /* #1526 no city: nothing writes it */
  const rows = DAILY_GOALS.map(([key, label, need]) => ({ key, label, need, n: Math.min(n[key], need), done: n[key] >= need }));
  return { rows, done: rows.every((g) => g.done) };
}
const streakReply = (player) => ({ streak: Number(player.streak) || 0, keptDay: player.lastDay || null, today: dayOf(Date.now() + (Number(player.tzOffset) || 0) * 60000) });
  if (req.method === 'POST' && parts[3] === 'ping' && !hit(pingIpRate, clientIp(req), Date.now(), PING_RL_WIN, PING_RL_IP)) return send(res, 429, { error: 'too many requests from this network' }); /* #1490 NOT here: this limiter runs before the token is resolved, so there is no player to describe - and the reply must stay identical in shape for a valid and an unknown id, which is the property tests/ping-rate pins. */
    const player = await store.getPlayer(parts[2]);
    if (!player) return send(res, 404, { error: 'player not found' });
    const action = parts[3] || '';
    if (req.method === 'GET' && !action) {
      /* #310 the read stays public so player cards keep working, but every WRITE in this branch needs the token: without it
         an anonymous request could advance another player's streak, mark them opened, or mint funnel rows against their id. */
      const authed = !!checkToken(player.token, req.headers.authorization);
      /* #304 a visit counts once per UTC day, whichever device they come back on. The client shows the number; it never decides it. */
      /* #385 the line is built before last_open moves, from real rows only, and only when they have been away long enough to
         have missed something. Nothing is invented to fill it. */
      let welcome = null;
      try {
        const prev = player.lastOpen ? Date.parse(player.lastOpen) : 0;
        if (prev && Date.now() - prev > 30 * 60000) {
          const w = await store.welcomeSince(player.id, player.city || 'elysiumhub', new Date(prev).toISOString());
          let reads = 0; try { reads = await store.readsSince(player.id, new Date(prev).toISOString()); } catch { reads = 0; }
          /* #386 the strongest of the three, and the only one about them: someone read their line */
          if (reads > 0) welcome = { line: reads === 1 ? 'Someone read the line you left at a landmark' : reads + ' people read the line you left at a landmark' };
          else if (w.arrivals > 0) welcome = { line: w.arrivals + (w.arrivals === 1 ? ' person walked into ' : ' people walked into ') + ((CITIES.find(c => c[0] === (player.city || 'elysiumhub')) || [0, 'your city'])[1]) + ' while you were away' };
          else if (w.postcards > 0) welcome = { line: w.postcards === 1 ? 'Someone left a line at a landmark you stamped' : w.postcards + ' new lines at landmarks you stamped' };
          /* #1623 THE FLOOR UNDER THE THREE ABOVE. Every one of them needs another person to have done something, and in a
             world with two arrivals a week none of them is ever true, so the line was silent by construction rather than by
             choice. The fallback says the two things that are always true of a return: how long they were away, and how many
             explorers are in their city now. The busier variants stay first, so the day the world is loud this stops firing.
             It is silent today because the world is quiet, not because the feature is unfinished - do not delete it as dead code. */
          else {
            const days = Math.max(1, Math.floor((Date.now() - prev) / 86400000));
            let here = 0; try { const counts = await store.activeCityCounts(new Date(Date.now() - 24 * 3600e3).toISOString()); here = Math.max(0, (Number(counts[player.city || 'elysiumhub']) || 0) - 1); } catch { here = 0; } /* minus themselves: the count includes the reader */
            welcome = { line: 'You were away ' + (days === 1 ? 'a day' : days + ' days') + (here > 0 ? '. ' + here + (here === 1 ? ' explorer is' : ' explorers are') + ' in ' + ((CITIES.find(c => c[0] === (player.city || 'elysiumhub')) || [0, 'your city'])[1]) + ' now' : '') };
          }
        }
      } catch { /* a welcome line is never worth a failed load */ }
      if (authed) { try { await store.markOpened(player.id); } catch { /* cosmetic */ } }
      /* #375 the streak counts the player's own days. #1394 records why that is deliberately NOT the rule the traveller
         payout uses, three hundred lines down: a streak is a player-facing daily thing, so "day" has to be the player's day -
         resetting at 05:30 in the morning for someone in IST would be worse for them than a midnight reset, and they would be
         right to complain. The traveller payout is a reward a client must not be able to move, so it uses the server's day.
         Two rules answering two different questions, not two versions of one. The accepted edge, stated here and there: in IST
         a traveller can be met once before 05:30 UTC and again after it, so the same traveller can pay twice inside one local
         day. Known, bounded to one extra payout per traveller per local day, and accepted rather than fixed. */
      const today = dayOf(Date.now() + (Number(player.tzOffset) || 0) * 60000), v = visitStreak(player.streak, player.lastDay, today);
      /* #1477 A VISIT DOES NOT COUNT A DAY ANY MORE, AND NOTHING IS WRITTEN HERE. The advance moved to the ping, where the client
         reports that a goal was finished in the player's own day and `keptDay` (streak.js) decides - the one path that can move
         the number. A join used to grow it by one for opening the app, which is exactly why the only number in the game that can go
         down was free to keep. `v` is kept for `returned` alone: the greeting still asks whether they were here on an earlier day,
         and that answer does not depend on the streak's rule. */
      void v.changed; /* the old write is gone on purpose: re-adding it is what this line makes visible in a diff */
      /* #310 a returning player's login is a page load too, and this is the only place that writes it: behind the token
         check, so nobody can mint funnel rows against someone else's id. arrivals is untouched. */
      if (authed) { try { await store.funnelInsert(player.id, SID_OF(req), player.city || null); } catch { /* measurement must never fail a login */ } }
      /* #1424h the greeting's trigger, taken from the row this request just opened: the client no longer decides whether it is a
         return, and an unanswered read (null) is not a false one. */
      let returnedBefore = null;
      /* #1424h a return is someone who joined more than half an hour ago. A row on its own cannot tell a reload ten seconds
         later from a return tomorrow - both leave one behind - but the join time on this same row can, and the old pref had
         exactly the same edge. */
      if (authed) { try {
        const prev = await store.sessionReturned(player.id, SID_OF(req));
        /* #1431 the gap, not the age: a reload ten seconds after the last session is not a return, and greeting it as one is a
           message that describes something that did not happen. isReturn owns the rule; this line only feeds it. */
        const lastSessionAt = prev === true ? await store.lastSessionBefore(player.id, SID_OF(req)) : null;
        returnedBefore = isReturn({ prev, joinedAt: player.joinedAt, lastSessionAt, now: Date.now() });
      } catch { /* a greeting trigger is never worth a failed load */ } }
      /* #304 the lifetime stamp count at login: the client cannot tell a first-ever stamp from a first-of-the-day one, and
         both the gem nudge and the return line need the lifetime answer. One read, once per session. */
      let stampsEver = 0; try { stampsEver = await store.stampsCount(player.id); } catch { /* a count never blocks a login */ }
      let stamped = []; try { stamped = await store.stampedCities(player.id); } catch { /* the list never blocks a login */ } /* #349 */
      /* #311 the read stays public so player cards work, but a wallet address tied to a game identity is not public data:
         the leaderboard publishes player ids, so an anonymous caller could walk it and collect them. Only the authenticated
         response carries wallet and walletVerified; the client already sends its bearer token on this call. */
      const pub = Object.assign(publicPlayer(player), { stampsEver, stamped });
      if (!authed) { delete pub.wallet; delete pub.walletVerified; delete pub.stamped; } /* #350 the stamped cities are game data, not personal, but the leaderboard publishes player ids: an anonymous caller could read which cities any player has stamped. Same shape as the wallet leak above, smaller. */
      /* #1477d THE DAY THE SERVER COUNTS, SENT WITH THE STREAK. The pill's open state was derived from localStorage alone, so a player
         who kept today on their phone rendered open on their laptop while the number read kept - the retention signal failing exactly
         the player who came back. `lastDay` is the server's own record of the last day that counted, in the player's own day. */
      return send(res, 200, { player: pub, /* #1477e `today` IS THE SERVER'S OWN ANSWER TO "WHICH DAY IS IT FOR THIS PLAYER", built from the stored offset. The client used to
         compare the server's `last_day` against the BROWSER's date, so a device whose timezone disagreed with the stored offset could
         be a day out and read open on a day that was kept - the same wrong answer as the device split, by a different route. Both
         sides of the comparison now come from the server. */
        visit: { streak: Number(player.streak) || 0, returned: v.returned, keptDay: player.lastDay || null, today }, welcome, returnedBefore });
    }
    const authRes = checkToken(player.token, req.headers.authorization);
    if (!authRes) return send(res, 401, { error: 'missing or invalid bearer token' });

    if (action === 'postcard-reads' && req.method === 'GET') { /* #426 the author hears that someone read their line, and where */
      try { return send(res, 200, await store.takeReadReceipts(player.id)); } catch { return send(res, 200, { cities: [], n: 0 }); }
    }
    if (action === 'postcards') { /* #372 a stamped player leaves one line at a landmark; anyone landing there reads the newest three */
      const qcity = String(url.searchParams.get('city') || player.city || '');
      if (req.method === 'GET') {
        if (!CITIES.some(c => c[0] === qcity)) return send(res, 400, { error: 'unknown city' });
        const cards = await store.cityPostcards(qcity, 3, player.id, !!player.testMarker);
        let total = cards.length;
        try { total = await store.cityPostcardCount(qcity, !!player.testMarker); } catch { /* the count is never worth a failed page */ } /* #387 real lines by other people, for the passport line */
        try { await store.recordReads(cards.map(c => c.id), player.id); } catch { /* reading never fails */ }
        return send(res, 200, { cards, total });
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
      const body = await readBody(req);
      const city = String(body.city || '');
      if (!CITIES.some(c => c[0] === city)) return send(res, 400, { error: 'unknown city' });
      const text = String(body.text || '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
      if (!text) return send(res, 400, { error: 'write a line first' });
      if (!hit(postcardHits, player.id, Date.now(), 3600000, 5)) return send(res, 429, { error: 'a few postcards an hour is plenty' });
      if (Safety.badWords(text) || Safety.contactInfo(text) || /https?:|www\.|@[a-z0-9_]{3,}/i.test(text)) return send(res, 422, { error: 'keep it friendly: no links, handles or contact details' });
      const from = arrivalCity.get(player.id) || player.city || '';
      const card = await store.addPostcard(city, player.id, from, text);
      return send(res, 200, { ok: true, card });
    }
    if (action === 'traveler') { /* #382 the real trace: the last player who actually arrived here */
      if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
      const body = await readBody(req);
      const city = String(body.city || '');
      if (!CITIES.some(c => c[0] === city)) return send(res, 400, { error: 'unknown city' });
      /* #1385 the payout is for meeting the traveller who is here, so the player has to be here. Without this the route
         answered for any city in the world, and one player could meet every city's traveller in a day from one spot.
         What the check reads - the last city this player's ping reported - is itself the client's word, so this raises the
         cost of the abuse rather than proving where anyone stands; proving it would mean validating a recorded position,
         which is more machinery than a 20-60 point payout carries. Say that plainly rather than implying the hole is shut. */
      const here = arrivalCity.get(player.id) || player.city || '';
      if (city !== here) return send(res, 409, { error: 'You have to be in ' + ((CITIES.find(c => c[0] === city) || [])[1] || city) + ' to meet the traveller there.' });
      const last = await store.recentArrival(city, player.id);
      if (!last) return send(res, 200, { ok: true, none: true, awarded: 0, points: Number(player.points) || 0 });
      const who = await store.getPlayer(last.player_id);
      const name = (who && who.name) || 'An explorer';
      const dc = DISTRICTS.find(d => d[0] === (who && who.district));
      const country = dc ? dc[1] : null;
      const agoMin = Math.max(0, Math.round((Date.now() - Date.parse(last.joined_at)) / 60000));
      const km = last.from_city ? kmBetween(last.from_city, city) : null;
      const pts = km == null ? 20 : travelerReward(km);
      /* #1385 the day is the server's, not the client's. player.tzOffset comes from the join and ping bodies, so flipping it
         moved the day boundary and the same traveller paid twice on the same real day. #1394 the old sentence here claimed
         streak.js said the client never decides, which was not true of the code - the streak uses the player's day on purpose.
         This is not the same rule as the streak, it is the other one: the streak is player-facing, this is a payout, and a
         payout must not be movable by a client. The accepted edge is the one written at the streak: in IST the same traveller
         can pay once before 05:30 UTC and once after, inside one local day. */
      const day = dayOf(Date.now());
      /* #241b one call, one transaction: the meet row and its payout cannot come apart, so a met traveler is never
         recorded with no points. Same fix as the stamp, one surface over. */
      const claim = await store.claimTravelerPaid(player.id, city + ':' + last.player_id, day, pts);
      if (!claim.first) return send(res, 200, { ok: true, awarded: 0, points: claim.total == null ? (Number(player.points) || 0) : claim.total, name, country, agoMin, km });
      return send(res, 200, { ok: true, awarded: pts, points: claim.total == null ? (Number(player.points) || 0) + pts : claim.total, name, country, agoMin, km });
    }
    if (action === 'session-goal') { /* #1433 measurement only: which goal this session was offered, when it changed, when one was
      reached, and when the greeting drew. Token-authed like every other write in this branch - an anonymous request could
      otherwise write into someone else's session row. */
      if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
      if (!checkToken(player.token, req.headers.authorization)) return send(res, 401, { error: 'auth required' });
      /* #1434 BOUNDED, because "once per event per page load" is a promise the client makes and the server cannot see. The
         blast radius is this player's own row, but a hand-rolled client could rewrite what a session was "offered" after the
         fact - and a measurement that can be rewritten is not a measurement. */
      if (!hit(sessionGoalRate, player.id, Date.now(), 60000, 30)) return send(res, 429, { error: 'too many session-goal writes' });
      const body = await readBody(req);
      const field = String(body.field || '');
      if (!['offered', 'changed', 'reached', 'greeted', 'acked', 'step_firstMoveMs', 'step_firstCollectMs', 'step_firstStampMs', 'step_firstPlayMs', 'next_thing_seen', 'next_thing_tapped', 'next_thing_go_failed', 'first_touch'].includes(field)) return send(res, 400, { error: 'unknown field' });
      /* #1434 AN ENUM, NOT A STRING. Slicing to 24 characters stored whatever a request claimed - `<svg onload=alert(1)>` fits
         in 22 - so the column could record a goal the game never offers. The five keys are the whole vocabulary. */
      const goal = body.goal == null ? null : String(body.goal);
      /* #1563 a step field carries a mission step, and the four steps plus `none` are the whole vocabulary - the same enum
         discipline the goal keys get, so the column cannot record a step the mission never has. */
      const STEPS = ['stamp', 'trail', 'collect', 'traveler', 'none'];
      if (/^step_/.test(field)) { if (goal !== null && !STEPS.includes(goal)) return send(res, 400, { error: 'unknown step' }); }
      else if (goal !== null && !SESSION_GOALS.includes(goal)) return send(res, 400, { error: 'unknown goal' });
      let wrote = 0, failed = false;
      try {
        /* #1628 the probe carries a small object rather than one goal word, and it goes through its own writer so its six columns
           are clamped in one place. Everything else on this route is unchanged. */
        const r = field === 'first_touch'
          ? await store.firstTouchProbe(player.id, SID_OF(req), (body && typeof body.probe === 'object' && body.probe) || {})
          : await store.markSessionGoal(player.id, SID_OF(req), field, goal);
        wrote = (r && Number(r.rowCount)) || 0;
      } catch { failed = true; /* a measurement never fails a session, but it does have to say so */ }
      /* #1434 ZERO IS NOT SUCCESS. A write that matched no row - a session the funnel never opened, or a stale sid - answered
         `ok: true` and looked identical to one that landed. The first empty column nobody has to explain costs more than this.
         AND A FAILED WRITE IS NOT A MISSING ROW: the catch left `wrote` at 0 and answered 202, so a database error and a row
         that was never there were the same answer - the exact ambiguity this split exists to remove. 202 means the row was not
         there; 500 means the write was tried and failed. */
      if (failed) return send(res, 500, { ok: false, error: 'write failed' });
      return send(res, wrote ? 200 : 202, { ok: !!wrote, matched: wrote });
    }
    if (action === 'stamp') { /* #380 the first stamp of a landmark pays; every later stamp of the same one pays nothing */
      if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
      const body = await readBody(req);
      const city = String(body.city || '');
      if (!CITIES.some(c => c[0] === city)) return send(res, 400, { error: 'unknown city' });
      /* #1413 a stamp cost one request and paid 120 points, so 41 requests filled the whole passport from one spot. The server
         now requires its own arrival record to name that city inside the window. That row is written from a ping body, so it is
         still the client's word: a script pings the city and stamps it, and the passport fills at two requests per city instead
         of one. What the check buys is that second request, on a second rate-limited route - not a passport of cities the
         session was really in, and not a proof of anything.
         Fails open on a store error: a stamp must never be lost to a measurement.
         The window is refreshed by every ping, so an active player never ages out; the one edge is a sleeping laptop that wakes
         and taps Stamp before its first ping lands, which is why player.city is accepted as the same evidence - it is written by
         the same ping, so it is neither fresher nor staler than the row. */
      const STAMP_CITY_WINDOW_MS = 30 * 60 * 1000;
      const here = player.city === city || await store.citySeenSince(player.id, city, Date.now() - STAMP_CITY_WINDOW_MS).catch(() => true);
      if (!here) return send(res, 409, { error: 'Walk up to the landmark in ' + ((CITIES.find(c => c[0] === city) || [])[1] || city) + ' to stamp it.' });
      /* #241 one call: the row and the payout are the same transaction, so a failed payout can never leave a stamped city
         that paid nothing. A retry after a real failure now pays, because the row was rolled back with it. */
      const claim = await store.claimStampPaid(player.id, city, STAMP_POINTS, dayOf(Date.now() + (Number(player.tzOffset) || 0) * 60000));
      let stampsEver = null; try { stampsEver = await store.stampsCount(player.id); } catch { /* the award never depends on a count */ }
      if (!claim.first) return send(res, 200, { ok: true, awarded: 0, stampsEver, points: claim.total == null ? (Number(player.points) || 0) : claim.total });
      /* the day row was written inside the claim's transaction (#1489); nothing is written here */
      return send(res, 200, { ok: true, awarded: STAMP_POINTS, stampsEver, points: claim.total == null ? Number(player.points) + STAMP_POINTS : claim.total });
    }
    if (action === 'postcards-report') { /* #373 one tap from the card; two reports hide it */
      if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
      const body = await readBody(req);
      const id = Number(body.id);
      if (!Number.isFinite(id) || id <= 0) return send(res, 400, { error: 'unknown postcard' });
      if (!hit(reportHits, player.id, Date.now(), 3600000, 20)) return send(res, 429, { error: 'too many reports, try again later' });
      const r = await store.reportPostcard(Math.trunc(id), player.id);
      if (!r) return send(res, 404, { error: 'that postcard is gone' }); /* #1388 no card, no confirmation */
      return send(res, 200, { ok: true, ...r });
    }
    if (HASH_TOKENS && authRes === 'legacy') { const h = hashToken(String(req.headers.authorization).slice(7)); await store.setToken(player.id, h, player.token); player.token = h; }

    if (['friends', 'friend-request', 'friend-accept', 'friend-decline', 'friend-remove', 'handle-check', 'handle-claim'].includes(action)) { /* #195 friends by exact username: request and accept, a list stored in each player's facts. No messages, no contact. Not behind SOCIAL (no DMs). */
      const now = Date.now(); const FCAP = 100;
      const arr = (p, k) => Array.isArray(p && p.facts && p.facts[k]) ? p.facts[k].filter(x => typeof x === 'string') : [];
      const setF = async (p, k, v) => { p.facts = Object.assign({}, p.facts || {}, { [k]: v }); await store.setPlayerFact(p.id, k, v); };
      const names = async (ids) => { const out = []; for (const id of ids.slice(0, FCAP)) { const q = await store.getPlayer(id); if (q) out.push({ id, name: q.name, handle: q.handle || null }); } return out; };
      /* #244 handles: one rule set, one availability check, one claim path. Free renames for now, rate limited. */
      const HANDLE_RE = /^[a-z][a-z0-9_]{2,19}$/;
      const HANDLE_RESERVED = new Set(['admin', 'vagro', 'support', 'official', 'moderator', 'staff', 'help', 'team', 'root', 'system', 'guest', 'explorer', 'null', 'undefined']);
      const handleWhy = (h) => !h ? 'Type a handle' : !HANDLE_RE.test(h) ? 'Lowercase letters, digits and underscore, 3 to 20, starting with a letter' : HANDLE_RESERVED.has(h) ? 'That handle is reserved' : '';
      if (action === 'handle-check' && req.method === 'GET') {
        const h = String(url.searchParams.get('h') || '').toLowerCase();
        const why = handleWhy(h);
        if (why) return send(res, 200, { ok: false, reason: why });
        const taken = (await store.findByHandle(h, true)).filter(x => x.id !== player.id);
        return send(res, 200, taken.length ? { ok: false, reason: 'That handle is taken' } : { ok: true, handle: h });
      }
      if (action === 'handle-claim') {
        if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
        if (!hit(handleHits, player.id, now, 3600000, 10)) return send(res, 429, { error: 'Too many handle changes, try again later' });
        const body = await readBody(req);
        const h = String(body.handle || '').toLowerCase().replace(/^@/, '').trim();
        const why = handleWhy(h);
        if (why) return send(res, 400, { error: why });
        const taken = (await store.findByHandle(h, true)).filter(x => x.id !== player.id);
        if (taken.length) return send(res, 409, { error: 'That handle is taken' });
        /* #1424zf THE PRE-CHECK IS NOT THE CONSTRAINT. Two players claiming one handle in the same window both pass the check above,
           and the loser used to write the row anyway; with the unique index the loser's UPDATE now throws 23505 straight into the
           request wrapper, which answers 400 with the raw Postgres text - a player reading `duplicate key value violates unique
           constraint "players_handle_unique"`. The index is right and the sentence is wrong, so the violation is caught here and
           answered with the same 409 the pre-check gives. Same class as the "Someone got there first" fix: a player never reads a
           diagnostic. */
        try { await store.setHandle(player.id, h); }
        catch (e) { if (str(e, 'code') === '23505') return send(res, 409, { error: 'That handle is taken' }); throw e; }
        return send(res, 200, { ok: true, handle: h });
      }
      if (action === 'friends') {
        if (req.method !== 'GET') return send(res, 405, { error: 'use GET' });
        return send(res, 200, { friends: await names(arr(player, 'friends')), incoming: await names(arr(player, 'friendIn')), outgoing: await names(arr(player, 'friendOut')) });
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
      if (!hit(friendHits, player.id, now, 60000, 20)) return send(res, 429, { error: 'too many requests, try again in a minute' });
      const body = await readBody(req);
      const pullOne = (list, id) => list.filter(x => x !== id);
      const makeFriends = async (a, b) => { await setF(a, 'friends', [...new Set([...arr(a, 'friends'), b.id])].slice(-FCAP)); await setF(b, 'friends', [...new Set([...arr(b, 'friends'), a.id])].slice(-FCAP)); await setF(a, 'friendIn', pullOne(arr(a, 'friendIn'), b.id)); await setF(a, 'friendOut', pullOne(arr(a, 'friendOut'), b.id)); await setF(b, 'friendIn', pullOne(arr(b, 'friendIn'), a.id)); await setF(b, 'friendOut', pullOne(arr(b, 'friendOut'), a.id)); };
      if (action === 'friend-request') {
        const nm = String(body.handle || body.name || '').replace(/[\u0000-\u001F\u007F]/g, '').trim().replace(/^@/, '').slice(0, 24);
        /* #1541 AN EXACT ID WINS, BECAUSE THE CALLER THAT HAS ONE KNOWS WHO WAS TAPPED. The voice roster row is built from a member and
           carries that member's id, but it used to send only name and handle - so two players sharing a display name made Add friend
           fail with the 409 below, from a row that could not have meant anyone else. The name path keeps its 409 for callers that
           genuinely only have a name (the search box); an id that does not resolve falls through to it unchanged. */
        let found = [];
        const wantId = String(body.id || '').trim().slice(0, 64);
        if (wantId) { const q = await store.getPlayer(wantId).catch(() => null); if (q && q.id !== player.id) found = [q]; }
        /* #1542 THE EMPTY-NAME REFUSAL COMES AFTER THE ID ATTEMPT. It ran first, so a caller sending only { id } - the roster row that
           knows exactly who was tapped - was rejected two lines above the comment saying an exact id wins. A name is still required
           when there is no id, which is the search box and the empty-box case #1420 is about. */
        if (!found.length && !nm) return send(res, 400, { error: 'Type a username or @handle first.' });
        /* #242 a handle is unique, so it is tried first; a name still works while a player has not claimed one */
        if (!found.length) {
          const byHandle = (await store.findByHandle(nm, !!player.testMarker)).filter(x => x.id !== player.id);
          found = byHandle;
        }
        if (!found.length) {
          const byName = (await store.findByName(nm, !!player.testMarker)).filter(x => x.id !== player.id);
          if (byName.length > 1) return send(res, 409, { error: 'More than one player has that name', matches: byName.map(x => ({ id: x.id, name: x.name, handle: x.handle || null })) });
          found = byName;
        }
        if (!found.length) return send(res, 404, { error: 'No player has that name or handle. Check the spelling.' });
        const t = await store.getPlayer(found[0].id); if (!t) return send(res, 404, { error: 'That player could not be loaded. Try again.' }); /* #1420 the old line said no player had that username; this branch is the case where one does and the record will not load */
        if (arr(player, 'friends').includes(t.id)) return send(res, 200, { ok: true, status: 'already friends', name: t.name, handle: t.handle || null });
        if (arr(player, 'friendIn').includes(t.id)) { await makeFriends(player, t); return send(res, 200, { ok: true, status: 'friends', name: t.name, handle: t.handle || null }); }
        if (arr(t, 'friendIn').length >= FCAP || arr(player, 'friendOut').length >= FCAP) return send(res, 429, { error: 'too many pending requests' });
        await setF(t, 'friendIn', [...new Set([...arr(t, 'friendIn'), player.id])]);
        await setF(player, 'friendOut', [...new Set([...arr(player, 'friendOut'), t.id])]);
        return send(res, 200, { ok: true, status: 'requested', name: t.name, handle: t.handle || null });
      }
      const tid = String(body.target || ''); const t = tid && tid !== player.id ? await store.getPlayer(tid) : null;
      if (!t) return send(res, 404, { error: 'person not found' });
      if (action === 'friend-accept') { if (!arr(player, 'friendIn').includes(t.id)) return send(res, 404, { error: 'no request from that player' }); await makeFriends(player, t); return send(res, 200, { ok: true }); }
      if (action === 'friend-decline') { await setF(player, 'friendIn', pullOne(arr(player, 'friendIn'), t.id)); await setF(t, 'friendOut', pullOne(arr(t, 'friendOut'), player.id)); return send(res, 200, { ok: true }); }
      await setF(player, 'friends', pullOne(arr(player, 'friends'), t.id)); await setF(t, 'friends', pullOne(arr(t, 'friends'), player.id)); return send(res, 200, { ok: true });
    }

    if (['block', 'unblock', 'blocks', 'report', 'dm'].includes(action)) {
      if (!SOCIAL) return send(res, 404, { error: 'not found' });
      const now = Date.now();
      const rl = (map, n) => hit(map, player.id, now, 60000, n);
      const other = async (id) => { id = String(id || ''); if (!id || id === player.id) return null; return await store.getPlayer(id); };
      if (action === 'blocks' && req.method === 'GET') { // ids plus display names so the owner of a block can find and undo it
        const ids = await store.blocksOf(player.id); const people = [];
        for (const id of ids.slice(0, 200)) { const p = await store.getPlayer(id); people.push({ id, name: p ? p.name : 'Unknown player' }); }
        return send(res, 200, { blocked: ids, people });
      }
      if (action === 'block' || action === 'unblock') {
        if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
        if (!rl(blockHits, 30)) return send(res, 429, { error: 'too many requests' });
        const body = await readBody(req); const t = await other(body.target);
        if (!t) return send(res, 404, { error: 'person not found' });
        if (action === 'block') {await store.addBlock(player.id,t.id);const call=privateCalls.get(player.id,now);if(call&&(call.from===t.id||call.to===t.id)){privateCalls.endPlayer(player.id,now);voiceLeave(call.from);voiceLeave(call.to);}} else await store.removeBlock(player.id, t.id); blockCache.t = 0;
        return send(res, 200, { ok: true });
      }
      if (action === 'report') {
        if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
        if (!rl(reportHits, 10)) return send(res, 429, { error: 'too many reports' });
        const body = await readBody(req); const t = await other(body.target);
        if (!t) return send(res, 404, { error: 'person not found' });
        const category = REPORT_CATEGORIES.includes(body.category) ? body.category : 'other';
        { const rk = player.id + '>' + t.id, nw = Date.now(); if (nw - (reportSeen.get(rk) || 0) < 600000) return send(res, 200, { ok: true, duplicate: true }); /* #79 same person reported twice within 10 min is stored once */ reportSeen.set(rk, nw); if (reportSeen.size > 5000) for (const [k, v] of reportSeen) if (nw - v > 600000) reportSeen.delete(k); }
        await store.addSocialReport({ reporter: player.id, target: t.id, category, reason: String(body.reason || '').slice(0, 200) });
        return send(res, 200, { ok: true });
      }
      // dm: POST {to, body} | GET ?with=id | GET /dm/unread
      if(parts[4]==='inbox'&&req.method==='GET'){
        const raw=url.searchParams.get('before'),before=raw&&/^\d+$/.test(raw)?Number(raw):null;
        const rows=await store.dmInbox(player.id,before);return send(res,200,{conversations:rows.slice(0,50),hasMore:rows.length>50});
      }
      if (parts[4] === 'unread' && req.method === 'GET') { // blocked pairs (either direction) are suppressed from counts, messages are kept (no deletion); counts return after unblock
        const rows = await store.unreadDmCounts(player.id); const hide = await blockedSet(player.id, rows.map(r => r.sender));
        return send(res, 200, { unread: rows.filter(r => !hide.has(r.sender)) });
      }
      if (req.method === 'DELETE' && /^\d+$/.test(parts[4] || '')) { // sender deletes their own message: removed for both people; someone else's message is never found
        if (!rl(dmHits, DM_RATE)) return send(res, 429, { error: 'too many requests' });
        const ok = await store.deleteDm(Number(parts[4]), player.id);
        return ok ? send(res, 200, { ok: true }) : send(res, 404, { error: 'message not found' });
      }
      if (req.method === 'POST') {
        if (!rl(dmHits, DM_RATE)) return send(res, 429, { error: 'too many messages' });
        const body = await readBody(req); const t = await other(body.to);
        if (!t) return send(res, 404, { error: 'person not found' });
        const text = String(body.body || '').trim().slice(0, DM_MAX);
        if (!text) return send(res, 400, { error: 'message is empty' });
        if (await store.isBlockedEither(player.id, t.id)) return send(res, 403, { error: 'you cannot message this person' });
        const m = await store.addDm(player.id, t.id, text);
        return send(res, 201, { message: { id: m.id, at: m.at, sender: player.id, recipient: t.id, body: text } });
      }
      if (req.method === 'GET') {
        const t = await other(url.searchParams.get('with'));
        if (!t) return send(res, 404, { error: 'person not found' });
        if (await store.isBlockedEither(player.id, t.id)) return send(res, 403, { error: 'you cannot message this person' });
        const bq = url.searchParams.get('before'); const before = bq && /^\d+$/.test(bq) ? Number(bq) : null; // pagination: older page = ids below `before`
        const msgs = await store.dmsBetween(player.id, t.id, 50, before);
        await store.markDmRead(player.id, t.id, msgs.filter(m => m.recipient === player.id && !m.readAt).map(m => m.id)); // only what was delivered in this response
        return send(res, 200, { messages: msgs, hasMore: msgs.length === 50, retentionDays: DM_RETENTION_DAYS });
      }
      return send(res, 405, { error: 'method not allowed' });
    }

    if (action === 'chat') { /* world text chat: global room + one room per city; in-memory, last 100 per room */
      const now = Date.now();
      if (req.method === 'POST') {
        if (!hit(chatHits, player.id, now, 60000, CHAT_RATE)) return send(res, 429, { error: 'too many messages' });
        const body = await readBody(req);
        const room = String(body.room || '');
        if (!CHAT_ROOM_RE.test(room)) return send(res, 400, { error: 'unknown chat room' });
        const text = String(body.body || '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, CHAT_MAX_LEN);
        if (!text) return send(res, 400, { error: 'message is empty' });
        if (Safety.badWords(text) || Safety.contactInfo(text)) return send(res, 422, { error: 'keep it friendly: no bad words, links or phone numbers' });
        /* #1404 a marked account is not a person in the room. #428 hides marked accounts from the world - the city count
           and activePlayersInCity both filter them - but the room kept every sender, so one message from a rig was readable
           by every real player in it, on the one surface whose whole premise is that other people are here. The message
           carries its sender's marker and the reader drops it, the same shape as #428: a marked viewer still sees marked
           senders, so two rigs can test a conversation with each other and nobody else ever reads one. */
        const m = { id: ++chatSeq, at: new Date(now).toISOString(), sender: player.id, name: player.name, body: text, marked: !!player.testMarker };
        const r = chatRoom(room); r.msgs.push(m); if (r.msgs.length > CHAT_KEEP) r.msgs.splice(0, r.msgs.length - CHAT_KEEP);
        try { await store.bumpDay(player.id, dayOf(Date.now() + (Number(player.tzOffset) || 0) * 60000), { chats: 1 }); }
        catch (e) { dayWriteFailed++; console.log('[kept] chat day write failed: ' + (str(e, 'code') || 'no-code')); } /* #1490 chat is a goal of 1: a swallowed failure here loses the day silently, which is what the collect was fixed for */
        /* #1375 the arrival mark is written where the fact is known - the message was accepted - not at the top of the
           route. It used to run before the rate-limit check and before any validation, so a 429, an empty body, an unknown
           room or a safety rejection all told the arrivals record that this player had chatted. That column is what the
           funnel and the returning-session watch read, so a rejected first message read as a player who talked.
           #1380 this is now the ONLY writer of that fact, on both tables. The client's ping also mapped the chat step onto
           these columns (mark('chat') in the ping's steps), so arrivals.chat had two doors - this one, which knows the
           message was accepted, and a client claim that was merely correct today because the client marks the step after
           the POST resolves. One fact, one writer: a client that ever marked optimistically could not reopen the hole,
           because the server would no longer be reading the claim. */
        try { await store.markArrival(player.id, 'chat'); await store.markSession(player.id, SID_OF(req), 'chat'); } catch { /* measurement only */ }
        return send(res, 201, { message: m });
      }
      if (req.method === 'GET') {
        const room = String(url.searchParams.get('room') || '');
        if (!CHAT_ROOM_RE.test(room)) return send(res, 400, { error: 'unknown chat room' });
        const aq = url.searchParams.get('after'); const after = aq && /^\d+$/.test(aq) ? Number(aq) : 0;
        const viewerMarked = !!player.testMarker; /* #1404 see the writer: a marked sender is only
           visible to a marked reader */
        const msgs = chatRoom(room).msgs.filter(m => m.id > after && (!m.marked || viewerMarked));
        const hide = SOCIAL ? await blockedSet(player.id, msgs.map(m => m.sender)) : new Set(); /* blocked people stay hidden, same rule as DMs */
        return send(res, 200, { messages: msgs.filter(m => !hide.has(m.sender)) });
      }
      return send(res, 405, { error: 'method not allowed' });
    }

    if(action==='private-call'){
      if(!PAIR_VOICE||!VOICE_ENABLED)return send(res,404,{error:'not found'});
      const now=Date.now(),sub=parts[4]||'';
      const c=privateCalls.get(player.id,now);
      if(c&&await store.isBlockedEither(c.from,c.to)){privateCalls.endPlayer(player.id,now);voiceLeave(c.from);voiceLeave(c.to);}
      if(req.method==='GET'&&!sub){const current=privateCalls.get(player.id,now),view=privateCalls.view(current,player.id);if(view){const peer=await store.getPlayer(view.peer);view.peerName=peer?peer.name:'Unknown player';}return send(res,200,{call:view});}
      if(req.method!=='POST')return send(res,405,{error:'use POST'});
      if(!hit(blockHits,'call:'+player.id,now,60000,30))return send(res,429,{error:'too many call actions'});
      const body=await readBody(req);
      if(sub==='invite'){
        const target=String(body.to||''),peer=await store.getPlayer(target);
        if(!peer||target===player.id)return send(res,404,{error:'person not found'});
        if(await store.isBlockedEither(player.id,target))return send(res,403,{error:'you cannot call this person'});
        // Calls never switch either participant out of an existing room or pending join.
        if(voiceOf.has(player.id)||voiceOf.has(target))return send(res,409,{error:'Leave your current voice room before starting a private call'});
        const r=privateCalls.invite(player.id,target,now);return send(res,r.status||201,r.error?{error:r.error}:{call:privateCalls.view(r.call,player.id)});
      }
      if(sub==='accept'){
        const current=privateCalls.get(player.id,now);
        if(!current||voiceOf.has(current.from)||voiceOf.has(current.to))return send(res,409,{error:'Leave the current voice room before accepting'});
        const r=privateCalls.accept(player.id,String(body.id||''),now);return send(res,r.status||200,r.error?{error:r.error}:{call:privateCalls.view(r.call,player.id)});
      }
      if(sub==='end'){
        const current=privateCalls.get(player.id,now);if(!current||!privateCalls.end(player.id,String(body.id||''),now))return send(res,404,{error:'call not found'});
        voiceLeave(current.from);voiceLeave(current.to);return send(res,200,{ok:true});
      }
      return send(res,404,{error:'not found'});
    }

    if (action === 'meet-invite' && req.method === 'POST') {
      const now = Date.now(); meetSweep(now);
      if (!hit(meetMakeHits, player.id, now, 60000, 6)) return send(res, 429, { error: 'too many invites, wait a minute' });
      for (const [c, v] of MEET_INVITES) if (v.pid === player.id) MEET_INVITES.delete(c);
      if (MEET_INVITES.size >= 5000) return send(res, 503, { error: 'try again later' });
      let code = meetCode(); while (MEET_INVITES.has(code)) code = meetCode();
      MEET_INVITES.set(code, { pid: player.id, exp: now + MEET_TTL });
      return send(res, 200, { code, expiresAt: now + MEET_TTL }, { 'Cache-Control': 'no-store' });
    }
    if (action === 'voice') {
      if (!VOICE_ENABLED) return send(res, 404, { error: 'voice is not enabled' });
      const sub = parts[4] || '', now = Date.now();
      voiceSweep(now);
      let room = 'world'; // one global voice room (Dec 1 user request): city/proximity gating removed
      if (sub === 'join' && req.method === 'POST') {
        const body = await readBody(req);
        if (String(body.scope || 'global') === 'area' && /^[a-z0-9-]{2,40}$/.test(String(body.city || ''))) room = 'area:' + String(body.city); /* area voice rooms (Dec 1): same-city players hear each other; 'world' stays the global room */
        if (!body.dm) {
          const tab = typeof body.tab === 'string' && /^[a-z0-9]{4,16}$/.test(body.tab) ? body.tab : 'x';
          if ([...pvClaims.values()].some(c => c.pid === player.id && c.tab !== tab && now - c.t <= PV_CLAIM_TTL_MS))
            return send(res,409,{error:'Another tab is driving this account. Park there before joining voice here.'});
        }
        if (body.dm) { // 1:1 voice room, SOCIAL only; key is built from the caller's own id so a third party cannot join it
          if (!PAIR_VOICE) return send(res, 404, { error: 'not found' });
          const peer = body.dm === player.id ? null : await store.getPlayer(String(body.dm));
          if (!peer) return send(res, 404, { error: 'person not found' });
          if ((await blockedSet(player.id, [peer.id])).size) return send(res, 403, { error: 'you cannot call this person' });
          if(!body.callId||privateCalls.get(player.id,now)?.id!==String(body.callId))return send(res,409,{error:'Private invitation changed'});
          if(!privateCalls.allowed(player.id,peer.id,now))return send(res,403,{error:'The invitation must be accepted before joining private voice'});
          room = 'dm:' + [player.id, peer.id].sort().join(':');
        }
        if(!body.dm&&privateCalls.get(player.id,now))return send(res,409,{error:'End the private invitation or call before joining world voice'});
        if (voiceOf.get(player.id) && voiceOf.get(player.id) !== room) voiceLeave(player.id);
        let m = voiceRooms.get(room); if (!m) { m = new Map(); voiceRooms.set(room, m); }
        if (!m.has(player.id) && m.size >= VOICE_MAX) return send(res, 409, { error: 'voice room is full (max ' + VOICE_MAX + ')' });
        m.set(player.id, { name: player.name, last: now, queue: [], listenOnly: !!body.listenOnly });
        voiceOf.set(player.id, room); voiceDrops.delete(player.id);
        return send(res, 200, voiceView(room, player.id, await blockedSet(player.id, [...m.keys()])));
      }
      if (sub === 'livekit-token' && req.method === 'POST') { // LiveKit transport: join token for the global room; our voice rooms stay the membership/report layer
        if (VOICE_TRANSPORT !== 'livekit') return send(res, 404, { error: 'not found' });
        lkUsageTick(Date.now()); if (lkOverCap()) return send(res, 429, { error: 'Voice is resting for this month. Text chat still works.' });
        const body = await readBody(req);
        const mroom = voiceOf.get(player.id);
        if (!mroom || mroom.startsWith('dm:')) return send(res, 409, { error: 'not in a voice room' });
        const lkroom = mroom === 'world' ? 'vagro-world' : 'vagro-' + mroom.replace(/[^a-z0-9]+/g, '-'); /* area rooms get their own LiveKit room, name derived from membership so client and server can never disagree */
        return send(res, 200, { url: LIVEKIT_URL, room: lkroom, token: livekitAccessToken(player.id, player.name, lkroom, !body.listenOnly) });
      }
      const mine = voiceOf.get(player.id), mm = mine && voiceRooms.get(mine), me = mm && mm.get(player.id);
      // A non-owning tab must not drain signals or end the active driver's world voice.
      if (mine && !mine.startsWith('dm:')) {
        const rawTab=url.searchParams.get('tab'),tab=typeof rawTab==='string'&&/^[a-z0-9]{4,16}$/.test(rawTab)?rawTab:'x';
        if ([...pvClaims.values()].some(c=>c.pid===player.id&&c.tab!==tab&&now-c.t<=PV_CLAIM_TTL_MS))
          return send(res,409,{error:'Another tab is driving this account. Use voice in that tab.'});
      }
      if (sub === 'leave' && req.method === 'POST') { const call=privateCalls.endPlayer(player.id,now);if(call){voiceLeave(call.from);voiceLeave(call.to);}voiceLeave(player.id); return send(res, 200, { ok: true }); }
      if (!me) { const df = voiceDrops.get(player.id); if (df && now - df < 60000) return send(res, 409, { error: "the voice room is full (max " + VOICE_MAX + ") - tap Voice to try again" }); return send(res, 409, { error: 'not in a voice room' }); }
      if(mine.startsWith('dm:')){const call=privateCalls.get(player.id,now);if(!call||call.state!=='accepted'){voiceLeave(player.id);return send(res,409,{error:'private call ended'});}if(mm.size===2)call.expires=now+120000;}
      me.last = now;
      if (sub === '' && req.method === 'GET') {
        const hide = await blockedSet(player.id, [...mm.keys(), ...me.queue.map(q => q.from)]); // senders of already-queued signals too: they may have left the room
        const drained = me.queue.splice(0, me.queue.length);
        if (mine.startsWith('dm:') && hide.size) { voiceLeave(player.id); return send(res, 409, { error: 'call ended' }); }
        const signals = drained.filter(q => !hide.has(q.from)); // a signal queued before a block must not be delivered after it
        return send(res, 200, Object.assign(voiceView(mine, player.id, hide), { signals }));
      }
      if (sub === 'signal' && req.method === 'POST') {
        if (VOICE_TRANSPORT === 'livekit') return send(res, 404, { error: 'not found' }); /* no peer-to-peer signalling when media runs on LiveKit */
        const body = await readBody(req);
        const r = voiceRate.get(player.id) || { t: now, n: 0 };
        if (now - r.t > 1000) { r.t = now; r.n = 0; } r.n++; voiceRate.set(player.id, r);
        if (r.n > 40) return send(res, 429, { error: 'too many signals' });
        const to = (await blockedSet(player.id, [String(body.to || '')])).size ? null : mm.get(String(body.to || ''));
        if (!to || to === me) return send(res, 404, { error: 'peer not in room' });
        const call=mine.startsWith('dm:')?privateCalls.get(player.id,now):null;
        if(call&&String(body.callId||'')!==call.id)return send(res,409,{error:'Private signal belongs to another invitation'});
        const data = JSON.stringify(body.data || null);
        if (data.length > 8000) return send(res, 413, { error: 'signal too large' });
        if (to.queue.length < 200) to.queue.push({ from: player.id, data: body.data, ...(call?{callId:call.id}:{}) });
        return send(res, 200, { ok: true });
      }
      if (sub === 'report' && req.method === 'POST') {
        if (!hit(reportHits, 'voice:' + player.id, now, 60000, 10)) return send(res, 429, { error: 'too many reports' });
        const body = await readBody(req);
        const target = mm.has(String(body.target || '')) ? String(body.target) : null;
        if (!target || target === player.id) return send(res, 404, { error: 'person not in room' });
        const reason = String(body.reason || 'unspecified').slice(0, 200);
        await store.addReport({ reporter: player.id, target, room: mine, reason, at: now });
        return send(res, 200, { ok: true });
      }
      return send(res, 404, { error: 'unknown voice action' });
    }
    if (action === 'ludo') {
      const sub = parts[4] || '';
      const now = Date.now();
      sweepGames(now);
      let g = ludoGames.get(playerGame.get(player.id));
      if (g) Ludo.advance(g, now);
      if (g) await persistGame(g);
      if (req.method === 'GET' && !sub) { await ludoReward(g, player); return send(res, 200, { game: g ? Ludo.view(g, player.id) : null }); }
      if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
      if (sub === 'new') {
        const body = await readBody(req);
        if (g && g.status !== 'finished') return send(res, 409, { error: 'finish or leave your current game first', game: Ludo.view(g, player.id) });
        const me = { pid: player.id, name: player.name };
        if (body.mode === 'computer') {
          g = Ludo.newGame('g_' + crypto.randomBytes(5).toString('hex'), me, { pid: 'bot_' + crypto.randomBytes(3).toString('hex'), name: 'Computer', bot: true }, now);
        } else {
          g = null;
          for (const c of ludoGames.values()) if (c.status === 'waiting' && c.players[0].pid !== player.id) { g = c; break; }
          if (g) { g.players[1] = me; g.status = 'playing'; g.turnAt = now; g.rev++; Ludo.advance(g, now); }
          else g = Ludo.newGame('g_' + crypto.randomBytes(5).toString('hex'), me, null, now);
        }
        ludoGames.set(g.id, g);
        await persistGame(g);
        for (const p of g.players) if (p && !p.bot) playerGame.set(p.pid, g.id);
        return send(res, 201, { game: Ludo.view(g, player.id) });
      }
      if (!g) return send(res, 404, { error: 'no game' });
      if (sub === 'leave') {
        if (g.status === 'playing') {
          const i = g.players.findIndex(p => p && p.pid === player.id);
          if (i < 0) { playerGame.delete(player.id); return send(res, 409, { error: 'not in this game' }); }
          g.status = 'finished'; g.winner = 1 - i; g.phase = 'done'; g.forfeit = true; g.turnAt = now; g.rev++;
          g.log.push(player.name + ' left the game');
          await ludoReward(g, player);
        } else if (g.status === 'waiting') ludoGames.delete(g.id);
        playerGame.delete(player.id);
        if (g.status === 'finished') await persistGame(g); else await store.deleteGame(g.id).catch(() => {});
        return send(res, 200, { game: null });
      }
      if (g.status !== 'playing') return send(res, 409, { error: 'game not in progress', game: Ludo.view(g, player.id) });
      if (g.players[g.turn].pid !== player.id) return send(res, 409, { error: 'not your turn', game: Ludo.view(g, player.id) });
      try {
        if (sub === 'roll') Ludo.roll(g, now);
        else if (sub === 'move') { const body = await readBody(req); const pc = Number(body.piece); if (!Number.isInteger(pc)) throw new Error('piece must be 0-3'); Ludo.move(g, pc, now); }
        else return send(res, 404, { error: 'unknown ludo action' });
      } catch (e) { return send(res, 409, { error: str(e, 'message'), game: Ludo.view(g, player.id) }); }
      Ludo.advance(g, now);
      await persistGame(g);
      await ludoReward(g, player);
      return send(res, 200, { game: Ludo.view(g, player.id) });
    }
    if (action === 'echo') {
      const sub = parts[4] || '';
      const now = Date.now();
      sweepEcho(now);
      let g = echoGames.get(playerEcho.get(player.id));
      if (g) Echo.advance(g, now);
      if (req.method === 'GET' && !sub) return send(res, 200, { game: g ? Echo.view(g, player.id) : null });
      if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
      if (sub === 'new') {
        const body = await readBody(req);
        if (g && g.status !== 'finished') return send(res, 409, { error: 'finish or leave your current game first', game: Echo.view(g, player.id) });
        const me = { pid: player.id, name: player.name };
        if (body && body.mode === 'computer') {
          g = Echo.newGame('e_' + crypto.randomBytes(5).toString('hex'), me, { pid: 'bot_' + crypto.randomBytes(3).toString('hex'), name: 'Computer', bot: true }, now);
          Echo.start(g, now);
        } else {
          g = null;
          for (const c of echoGames.values()) if (c.status === 'waiting' && c.players[0].pid !== player.id) { g = c; break; }
          if (g) Echo.join(g, me, now);
          else g = Echo.newGame('e_' + crypto.randomBytes(5).toString('hex'), me, null, now);
        }
        echoGames.set(g.id, g);
        for (const p of g.players) if (p && !p.bot) playerEcho.set(p.pid, g.id);
        return send(res, 201, { game: Echo.view(g, player.id) });
      }
      if (!g) return send(res, 404, { error: 'no game' });
      if (sub === 'leave') {
        if (g.status === 'playing') {
          const i = g.players.findIndex(p => p && p.pid === player.id);
          g.status = 'finished'; g.winner = 1 - i; g.phase = 'done'; g.forfeit = true; g.rev++;
          g.log.push(player.name + ' left the game');
        } else if (g.status === 'waiting') echoGames.delete(g.id);
        playerEcho.delete(player.id);
        return send(res, 200, { game: null });
      }
      if (sub === 'submit') {
        const body = await readBody(req);
        try { Echo.submit(g, player.id, body && body.seq, now); } catch (e) { return send(res, 409, { error: str(e, 'message'), game: Echo.view(g, player.id) }); }
        Echo.advance(g, now);
        return send(res, 200, { game: Echo.view(g, player.id) });
      }
      return send(res, 404, { error: 'unknown echo action' });
    }

    if (action === 'freeze') {
      const sub = parts[4] || '';
      const now = Date.now();
      sweepFreeze(now);
      let g = freezeGames.get(playerFreeze.get(player.id));
      if (g) Freeze.advance(g, now);
      if (req.method === 'GET' && !sub) return send(res, 200, { game: g ? Freeze.view(g, player.id) : null });
      if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
      if (sub === 'new') {
        const body = await readBody(req);
        if (g && g.status !== 'finished') return send(res, 409, { error: 'finish or leave your current game first', game: Freeze.view(g, player.id) });
        const me = { pid: player.id, name: player.name };
        if (body && body.mode === 'computer') {
          g = Freeze.newGame('f_' + crypto.randomBytes(5).toString('hex'), me, { pid: 'bot_' + crypto.randomBytes(3).toString('hex'), name: 'Computer', bot: true }, now);
          Freeze.start(g, now);
        } else {
          g = null;
          for (const c of freezeGames.values()) if (c.status === 'waiting' && c.players[0].pid !== player.id) { g = c; break; }
          if (g) Freeze.join(g, me, now);
          else g = Freeze.newGame('f_' + crypto.randomBytes(5).toString('hex'), me, null, now);
        }
        freezeGames.set(g.id, g);
        for (const p of g.players) if (p && !p.bot) playerFreeze.set(p.pid, g.id);
        return send(res, 201, { game: Freeze.view(g, player.id) });
      }
      if (!g) return send(res, 404, { error: 'no game' });
      if (sub === 'leave') {
        if (g.status === 'playing') {
          const i = g.players.findIndex(p => p && p.pid === player.id);
          g.status = 'finished'; g.winner = 1 - i; g.phase = 'done'; g.forfeit = true; g.rev++;
          g.log.push(player.name + ' left the game');
        } else if (g.status === 'waiting') freezeGames.delete(g.id);
        playerFreeze.delete(player.id);
        return send(res, 200, { game: null });
      }
      if (sub === 'tap') {
        const body = await readBody(req);
        try { Freeze.freeze(g, player.id, now, body && body.reactionMs); } catch (e) { return send(res, 409, { error: str(e, 'message'), game: Freeze.view(g, player.id) }); }
        Freeze.advance(g, now);
        return send(res, 200, { game: Freeze.view(g, player.id) });
      }
      return send(res, 404, { error: 'unknown freeze action' });
    }
    if (req.method === 'POST' && action === 'ping') {
      if (!hit(pingPlayerRate, player.id, Date.now(), PING_RL_WIN, PING_RL_PLAYER)) return send(res, 429, { error: 'pinging too fast' });
      const body = await readBody(req);
      const sid = SID_OF(req); /* #310 one normaliser: the same validated value the insert uses, so a request without a sid cannot create pid:anon rows that read as sessions that never moved */
      /* #598 every mark lands twice: on arrivals (one row per player, which the welcome line and traveler card read) and on
         this session's own row, which is what makes a returner comparable with a player who never came back. */
      const mark = (k, v, sq) => { funnelWrite(store.markArrival(player.id, k, v, sq), 'arrivals.' + k); funnelWrite(store.markSession(player.id, sid, k, v, sq), 'sessions.' + k); };
      /* #464 main, 7:17pm: "a session that arrives with no browser should still be marked even if it never joins a city". The
         join handler is not the only door: a client that loads the page and pings never reaches it, and the probes that hit
         tonight did exactly that. The ping is the first request any client makes, so the label is written here as well, and
         first reason wins so a later ping cannot overwrite it. */
      try { /* #466 the same marker the join path computes: a request that proves itself with the server's rig key is a test,
             and a test is not a suspect. Without this a keyed rig that pings before it joins is labelled first, and first-write-wins
             then keeps the label after the join has established what it is, so the account carries test_marker and join_suspect
             and is excluded twice for two different reasons. Reviewer, 10:27pm on #464. */
        const why = automationReason(req.headers, { ua: String(req.headers['user-agent'] || ''), tz: player.tzOffset, name: player.name }); /* #598 */
        const proved = markerFor(req.headers['x-vagro-test'], req.headers['user-agent'], req.headers['x-vagro-rig-key'], process.env.VAGRO_RIG_KEY).isTest;
        if (why && !proved) await store.setJoinSuspect(player.id, why); } catch { /* a label must never fail a ping */ }
      const firstGot = []; /* #313 filled below, at the writes themselves, and echoed to the client */
      let founderCueFirst = false, founderCueAsked = false; /* #493 declared out here: the response below is outside the block that sets it */
      let streakNow, keptDayNow, todayNow; /* #1477 set only when this ping changed the streak, so the pill hears about it in the same reply */
      player.lastSeen = Date.now();
      store.touchSession(player.id, sid).catch(() => {}); /* #598 the session's end is its last ping */
      /* #1650 the tab's own visibility, from the ping the client already sends. #1652: it is FIRE AND FORGET like touchSession one
         line above, because awaiting a second UPDATE put every ping behind it before the position write and the pv early return.
         The counted writer is what makes a failure visible without failing the ping: a rejected promise lands in funnelWrites.failed
         and on the health body, where a silent catch used to swallow a store that had no such method at all. */
      /* #1666 the first collect's distance rides the same ping, once: the client sends it only on the first pickup, and the writer
         keeps the first answer even if two arrive. */
      if (body.fcm !== undefined && body.fcm !== null && typeof store.sessionFirstCollectM === 'function') funnelWrite(store.sessionFirstCollectM(player.id, sid, body.fcm), 'sessions.firstCollectM');
      if (body.vis && typeof body.vis === 'object') {
        if (typeof store.sessionVisibility !== 'function') console.log('[vis] the store has no sessionVisibility: the visibility counters are not being written');
        else funnelWrite(store.sessionVisibility(player.id, sid, body.vis), 'sessions.visibility');
      }
      // While another tab owns this account's live vehicle claim, it also owns
      // the advertised driver position/city. A background tab cannot move that driver.
      const pingTab580 = typeof body?.tab === 'string' && /^[a-z0-9]{4,16}$/.test(body.tab) ? body.tab : 'x';
      if ([...pvClaims.values()].some(c => c.pid === player.id && c.tab !== pingTab580 && player.lastSeen - c.t <= PV_CLAIM_TTL_MS)) {
        await store.putPlayer(player);
        return send(res, 200, Object.assign({ exploringTogether: await presence.count(), pvDenied: !!body?.pv, positionSuppressed: true }, streakReply(player)));
      }
      /* #369 the arrival row learns the city from the first ping and again only when it changes; the players column
         defaults to 'kerala', so "player.city is empty" is never true and cannot be the first-visit test. */
      /* #1503 THE PING DOES NOT MOVE THE OFFSET, AND THAT IS THE WHOLE DAY RULE. `dayOf(t + o)` with a fixed `o` is a monotone step
         function whose steps are exactly 24 hours apart, and `keptDay` requires `today === prevDay + 1`, so a boundary that cannot
         move gives at most one streak day per 24 real hours whatever offset the client picked. Choosing the offset shifts WHERE the
         step falls, never how often: banking two days 61 seconds apart and repairing a skipped one both needed the boundary to move,
         and it can no longer move. `tz_offset` has one writer (`setTz`) and one caller left - the join - which mints a fresh id and
         token, so a re-join is a new account with no streak and is not a mutation route for an existing one. A ping that claims a
         different offset is IGNORED rather than refused: the reply's `today` already comes from the stored offset, so a client cannot
         end up believing a day the server does not hold. An honest traveller keeps their home boundary, which is the industry
         standard for a daily reset. */
      /* #1477 THE ONE PATH THAT MOVES THE STREAK. `body.kept` is the client saying a goal was finished in the player's own day -
         the day's goal counts live in localStorage and reach the server nowhere else, so this is the fact the rule needs and the
         only new wire field it adds. `keptDay` decides: no kept day, no change; a kept day after yesterday, one more; a gap, back
         to one. The day is the player's own, built from tzOffset exactly as the join builds it (#375). */
      /* #1480 THE CLIENT NO LONGER GETS TO SAY THE DAY WAS KEPT. `body.kept` was the local count asserted upward, so a collect the
         server refused still kept the day here as well as on the pill. The day is now read from `kept_days`, which only the routes
         that paid or accepted something write. The field is still accepted and ignored, so an old tab does not error - it simply
         cannot buy a day it did not earn. */
      {
        const keptToday = dayOf(Date.now() + (Number(player.tzOffset) || 0) * 60000);
        let dayRow = null; try { dayRow = await store.dayRow(player.id, keptToday); } catch { /* a read failure is not a kept day */ }
        const k = keptDay(player.streak, player.lastDay, keptToday, goalDayKept(dayRow));
        if (k.changed) { player.streak = k.streak; player.lastDay = keptToday; streakNow = k.streak; keptDayNow = keptToday; todayNow = keptToday; try { await store.setStreak(player.id, k.streak, keptToday); } catch { /* a streak write must never fail a ping */ } }
      }
      /* #1424ze THE CITY IS WRITTEN AFTER THE STEP IS ACCEPTED, not here. It used to be set from body.city about forty lines before
         the position gate, and a refused ping returned without undoing it - so a refused request still moved the player's city, and
         the city-level payouts (the stamp, the traveller) could not be gated by the movement model at all. The write now sits beside
         the accept, below, and only runs when the step was accepted. */
      /* #312 funnel: first touch only, at most five writes per player for life, nothing sent to the client.
         city2 is not derived here: the first ping reports the city the player spawned in, so a server-side diff
         marked every join as a city change. The client reports it when it actually arrives somewhere else. */
      let goalsNow = null; /* #1521 the day's goals, read from kept_days in the block below and carried in the reply */
      try {
        if (body && Array.isArray(body.steps)) for (const st of body.steps.slice(0, 4)) if (FUNNEL_STEPS.has(st)) { funnelWrite(store.markProgress(player.id, st), 'progress.' + st); /* #1380 chat is not mapped here: the chat route writes it, and only when it accepted the message. */ if (st === 'stamp') mark('stamped'); /* #1562 THE PICKUP STEP NO LONGER WRITES `collected`. It wrote `player.points - JOIN_BONUS`
              into a column whose other writer (line below, #369) writes the client's own pickup COUNT, and the store keeps the
              larger of the two with GREATEST - so a session with 1,235 points and a handful of pickups recorded 1,235, and a
              session whose step landed before the points were credited recorded 0 while `first_collect_ms` was present. Two
              quantities in one column is not a count of anything: `collected` is now only ever the client's count. */ }
        /* #298 the client sends each first-touch once, already in ms from its session start. #313 these three are awaited and
           only echoed when the write RESOLVED: echoing what the body carried would tell the client to stop sending a key the
           server failed to store, and that session's number would be gone with no retry. Three awaits on the one ping per
           session that carries them, never on the others. */
        /* #493 the founder cue is a once-ever moment, so its gate is here rather than in a local flag: the client asks on the
           authenticated ping, the write is first-touch only, and only the request that actually set the key is told it was the
           first. A second device, a reload or a rejoin all read false and stay silent. */
        /* #495 answered for BOTH polarities whenever the ask was processed: `presence means answered`, so the client can stop asking after one reply instead of retrying a question that can never succeed again. */
        if (body && body.founderCue) { founderCueAsked = true; try { founderCueFirst = await store.markProgressFirst(player.id, 'founderCue'); } catch { /* a cue never fails a ping */ } }
        if (body && body.first && typeof body.first === 'object') {
          /* #486 a negative duration never reaches either store; #487 and it is acked as refused, so the client stops re-sending a value that can
             never be stored (unreachable today, because the client's clocks are monotonic, but a silent drop would re-send it on every ping) */ if (Number.isFinite(body.first.firstMoveMs) && body.first.firstMoveMs < 0) firstGot.push('firstMoveMs');
          if (Number.isFinite(body.first.firstMoveMs) && body.first.firstMoveMs >= 0) { try { await store.funnelMark(player.id, sid, 'first_move_ms', body.first.firstMoveMs, body.city); await store.markProgressClock(player.id, 'firstMoveMs', body.first.firstMoveMs); firstGot.push('firstMoveMs'); } catch { /* the client keeps sending it */ } }
          /* #486 a negative duration never reaches either store; #487 and it is acked as refused, so the client stops re-sending a value that can
             never be stored (unreachable today, because the client's clocks are monotonic, but a silent drop would re-send it on every ping) */ if (Number.isFinite(body.first.firstCollectMs) && body.first.firstCollectMs < 0) firstGot.push('firstCollectMs');
          if (Number.isFinite(body.first.firstCollectMs) && body.first.firstCollectMs >= 0) { try { await store.funnelMark(player.id, sid, 'first_collect_ms', body.first.firstCollectMs, body.city); await store.markProgressClock(player.id, 'firstCollectMs', body.first.firstCollectMs); firstGot.push('firstCollectMs'); } catch { /* retried next ping */ } }
          /* #486 a negative duration never reaches either store; #487 and it is acked as refused, so the client stops re-sending a value that can
             never be stored (unreachable today, because the client's clocks are monotonic, but a silent drop would re-send it on every ping) */ if (Number.isFinite(body.first.firstStampMs) && body.first.firstStampMs < 0) firstGot.push('firstStampMs');
          if (Number.isFinite(body.first.firstStampMs) && body.first.firstStampMs >= 0) { try { await store.funnelMark(player.id, sid, 'first_stamp_ms', body.first.firstStampMs, body.city); await store.markProgressClock(player.id, 'firstStampMs', body.first.firstStampMs); firstGot.push('firstStampMs'); } catch { /* retried next ping */ } }
          /* #385 tap -> first playable frame. No progress clock: this one is a funnel column, not a profile field. */
          if (Number.isFinite(body.first.firstPlayMs)) { try { await store.funnelMark(player.id, sid, 'first_play_ms', body.first.firstPlayMs, body.city); firstGot.push('firstPlayMs'); } catch { /* retried next ping */ } }
        /* #1424zb the card's tap arrives on its own, after the sample, because the sample was built before the tap happened */
        if (Number.isFinite(Number(body.first.cardTapMs))) { try { const st = await store.cardTapMark(player.id, sid, body.first.cardTapMs); if (st) firstGot.push('cardTap'); } catch { /* retried next ping */ } }
        }
        /* #371 the load sample rides the authenticated ping, so a measurement never gets its own unauthenticated door and
           never sits in front of anything the player can feel. Echoed only when the write resolved, like the three above. */
        if (body && body.first && body.first.load && typeof body.first.load === 'object') {
          const L = body.first.load;
          /* #373 ack stored, already and rejected alike: all three mean there is nothing left for the client to send. Only a
             thrown write stays unacked, because only that is worth retrying. */
          try { const st = await store.loadMark(player.id, sid, L.city, Number(L.ms), L.tapMs === null || L.tapMs === undefined ? null : Number(L.tapMs), String(L.tapSource || ''), L.split); if (st) firstGot.push('load'); } catch { /* the client keeps sending it */ }
        }
        /* #1424ze the positions row is written beside the accept, from the accepted point, not here from the request. */
        if (body && (body.moving === true || body.movedEver === true)) { funnelWrite(store.markProgress(player.id, 'moved'), 'progress.moved'); mark('moved'); } /* #368 same signal, second record: the per-arrival row */
        if (body && body.collected !== undefined) mark('collected', Number(body.collected) || 0, Number(body.colseq) || 0); /* #369 the client counts its own pickups; the points column is not that count */
        /* #1521 `goal_done` IS THE SERVER'S ANSWER NOW. It used to be `body.goalDone`, the client's own claim that it had finished the
           day - a client declaring its own success metric, on the field the whole retention question is read from. The counts come
           from kept_days, which the collect, stamp and chat routes write, against the set defined above. */
        try {
          const gDay = dayOf(Date.now() + (Number(player.tzOffset) || 0) * 60000);
          goalsNow = Object.assign({ day: gDay }, goalRows(await store.dayRow(player.id, gDay)));
          if (goalsNow.done) mark('goal_done');
        } catch { /* a goal read never fails a ping */ }
        if (body && body.screen !== undefined) mark('last_screen', body.screen);
      } catch { /* measurement must never fail a ping */ }
      let dropGot = 0;
      if (body && typeof body === 'object' && isFinite(+body.x) && isFinite(+body.z)) {
        const pcity = CITIES.some(c => c[0] === body.city) ? body.city : (player.city || 'elysiumhub');
        /* #1507 THE PING REFUSES A CITY CHANGE, BEFORE THE GATE SEES IT. A body naming a city other than the stored one used to be
           accepted at any distance and reset the movement anchor with it, which is a teleport: one request from Kerala to
           `{city:'tokyo', x:0, z:0}` and the next ping could be anywhere in Tokyo, with the `travelled` and `city` funnel steps paid
           for it. It is refused the same way an impossible distance is - `positionAccepted:false` and the point the server believes -
           so the client's existing refusal handling puts the player back where the server has them, and it is counted separately
           because "you tried to change city" and "you moved too fast" send a reader to different places.
           A city change moves to its own route when one exists; there is no such route yet, which is the temporary regression
           recorded in `acceptPosition`. */
        const knownCity = CITIES.some(c => c[0] === body.city);
        const storedCity = player.city || 'elysiumhub';
        /* #1508 THE ONLY WAY A PING CHANGES THE CITY IS A TOKEN THE SERVER ISSUED - and a token is cheap to ask for, which is the hole
           #1510 records: the cost is a 60 s presence and four an hour, not a journey.
           Every condition is in the consume's WHERE - player,
           from, to, unused, unexpired - so a token cannot be spent twice, redirected or shared, and a token whose `from` no longer
           matches the stored city matches no row. The city write and the anchor reset happen here and nowhere else; the rest of the
           ping then runs as it always does, so a journey credits its distance and pays its funnel steps exactly like a step does. */
        if (knownCity && body.city !== storedCity) {
          const spent = body.travel ? await store.travelTokenUse(player.id, String(body.travel), storedCity, body.city).catch(() => false) : false;
          if (!spent) {
            rejects.city++;
            /* #1510 a token that exists but has not arrived is "still on your way", not "no journey": the two send a player to
               different places, and a refusal that says only "no" leaves them sending the same ping forever. */
            const wait = body.travel ? await store.travelTokenWait(player.id, String(body.travel), storedCity, body.city).catch(() => 0) : 0;
            const t = tracks.get(player.id);
            return send(res, 200, Object.assign({ exploringTogether: await presence.count(), positionAccepted: false, stillTravelling: wait > 0 ? wait : undefined, at: t ? { x: t.x, z: t.z, city: storedCity } : null }, streakReply(player)));
          }
          try { await store.moveCity(player.id, body.city, +body.x, +body.z); } catch { /* the city write is the journey; a failure leaves the player where they were */ }
          player.city = body.city;
          /* #1510 THE ARRIVAL IS NOT A STEP. The anchor resets because coordinates are per city, so the distance from the old city's
             point to the new one measures nothing - and crediting it is exactly how two hops kept a day without walking. The track is
             dropped so the route goal sees no previous point and credits zero; the player's first real step in the new city counts. */
          tracks.delete(player.id);
        } else {
          /* #1424ze the gate now reads and writes a point the database keeps, so a restart is not a reset, and a refusal says where
             the server believes the player is - otherwise the client keeps sending the same rejected point forever. */
          const step = await store.acceptPosition(player.id, pcity, +body.x, +body.z, speedFor(body.veh));
          if (!step.ok) { rejects.ping++; /* #1561 the refusal is recorded on the session row before it is answered, because the
            question "how many real sessions were refused, and did they ever collect" could not be asked of the counters: they are
            process-wide and die with the dyno. A measurement never fails a ping. */
            try { await store.notePingRefused(player.id, SID_OF(req)); } catch { /* a counter never fails a ping */ }
            return send(res, 200, Object.assign({ exploringTogether: await presence.count(), positionAccepted: false, at: step.at || null }, streakReply(player))); }
        }
        const prevTrack = tracks.get(player.id); /* #1480 the point BEFORE this one, for the route goal's distance */
        tracks.set(player.id, { x: +body.x, z: +body.z, t: Date.now(), city: pcity }); /* the presence cache follows the point the database accepted */
        /* #1480 THE TWO GOALS THE SERVER CAN SEE FROM MOVEMENT. The city goal counts the cities the server accepted a point in;
           the route goal counts the distance between accepted points, and only when the gap is plausible for one ping, so a
           teleport that the movement gate did not catch cannot buy 400 m in one step. Both are written from the point the server
           accepted, never from the client's own counter. */
        { const prevT = prevTrack; const day = dayOf(Date.now() + (Number(player.tzOffset) || 0) * 60000);
          /* #1484 NO CITY IS WRITTEN FROM THE BODY. `pcity` is the ping's own `city` field, which the client sets, so recording it
             would let two pings naming two cities keep the city goal without travelling. Only the distance survives, because it is
             measured between two points the movement gate accepted. */
          const bump = {};
          /* #1492 THE CAP IS A CAP, NOT A CLIFF. This credited a step only when it was under 250 m, so a step of 251 m - a fast
             connection, a bike, a tab resumed after a few minutes away - credited NOTHING: not 250, not the excess. The player who
             moved most could keep no day, and the pill stayed dark while they did the thing. A step now credits the cap, so the
             anti-cheat bound is unchanged and moving always earns something.
             The same-city condition went with it: it broke the chain at every city boundary - the first step into a new city
             credited nothing - and its one reason was bounding a city-to-city jump, which the cap already bounds. It was also
             left over from when the city goal read this row; that goal left in #972 and the condition's reason left with it. */
          if (prevT) { const d = Math.hypot(+body.x - prevT.x, +body.z - prevT.z); if (d > 0) bump.metres = Math.min(d, 250); }
          /* nothing new to record is no write at all: the ping already writes a position every step, and a second unconditional
             row write per ping is load for no fact. */
          if (bump.metres) { try { await store.bumpDay(player.id, day, bump); } catch (e) { dayWriteFailed++; console.log('[kept] route day write failed: ' + (str(e, 'code') || 'no-code')); } } /* #1490 counted like the collect and the chat */ }
        /* #1424ze the two records of one fact are written here, after the accept, from the point that was accepted: the positions
           row the traveller distance is read from, and the city the stamp and the traveller check. A refused step writes neither. */
        try { await store.recordPosition(player.id, pcity, +body.x, +body.z); } catch { /* a position is never worth failing a ping */ }
        if (CITIES.some(c => c[0] === body.city)) {
          const known = arrivalCity.get(player.id);
          if (!known || known !== body.city) { arrivalCity.set(player.id, body.city); mark('city', body.city); if (known) { mark('travelled'); mark('from_city', known); } } /* #382 remember where they came from */
          player.city = body.city;
        }
        { const d = dropOfDay(); if (pcity === d.city && Math.hypot(+body.x - d.x, +body.z - d.z) <= d.radius && body.moving !== undefined && !state_transit_guard(body)) {
            if (await store.awardDrop(d.day, player.id, d.reward)) dropGot = d.reward;
        } }
        /* #75 landmark visits: the server counts a visit when a ping puts the player inside the landmark disc (0,-26) of their city, once per approach (they must walk out past 18 m to count again). Counts live in players.facts.visits, one number per city. */
        { const lx = +body.x, lz = +body.z; if (pcity && pcity !== 'kerala' && Number.isFinite(lx) && Number.isFinite(lz) && !state_transit_guard(body)) {
            const dd = Math.hypot(lx, lz + 26), was = lmInside.get(player.id);
            if (dd > 18) { if (was) lmInside.delete(player.id); }
            else if (dd <= 10 && was !== pcity) {
              lmInside.set(player.id, pcity);
              const vis = Object.assign({}, (player.facts && player.facts.visits) || {}); vis[pcity] = Math.min(9999, (Number(vis[pcity]) || 0) + 1);
              player.facts = Object.assign({}, player.facts || {}, { visits: vis }); store.setPlayerFact(player.id, 'visits', vis).catch(() => {});
            } } }
        // parked-vehicle claim: one holder per vehicle per city, in memory (single dyno); stale claims expire
        let pv = typeof body.pv === 'string' && /^[a-z]{2,12}(:[0-8]|:air:[0-3]:(plane|heli))$/.test(body.pv) ? body.pv : null, pvDenied = false; // Dec 3: airport apron bays (city:air:<apron>:plane|heli) join the canonical street-bay id set - aircraft were unclaimable ("That vehicle is taken") while the regex only knew street bays
        if(pv && pv.split(':')[0] !== pcity){pv=null;pvDenied=true;} // Canonical 0..8 IDs only: client builds at most nine sequential shared bays. This does not prove a particular bay spawned.
        // a claim belongs to the player's reported valid city only
        const tab = typeof body.tab === 'string' && /^[a-z0-9]{4,16}$/.test(body.tab) ? body.tab : 'x', nowMs = Date.now();
        for (const [k, c] of pvClaims) if (nowMs - c.t > PV_CLAIM_TTL_MS || (c.pid === player.id && c.tab === tab && k !== pv)) pvClaims.delete(k);
        if(pv && [...pvClaims].some(([k,c])=>c.pid===player.id&&c.tab!==tab&&k!==pv)){pv=null;pvDenied=true;} // one account cannot reserve a second bay from a different tab
        if (pv) {
          const c = pvClaims.get(pv);
          if (c && !(c.pid === player.id && c.tab === tab)) { pv = null; pvDenied = true; } else pvClaims.set(pv, { pid: player.id, tab, t: nowMs });
        }
        // 118w beach-ball relay: last-toucher-owns with VALIDATED takeover - a client can only report a ball it owns, a stale ball, or a ball it stands next to whose owner went quiet; positions cannot teleport
        if (Array.isArray(body.bb)) {
          const bc = player.city || 'elysiumhub'; let bm = cityBalls.get(bc); if (!bm) { bm = new Map(); cityBalls.set(bc, bm); }
          for (const row of body.bb.slice(0, 3)) {
            if (!Array.isArray(row) || row.length < 5) continue;
            const [bid, bx, bz, bvx, bvz] = row;
            if (typeof bid !== 'string' || !/^bb[0-2]$/.test(bid)) continue;
            if (![bx, bz, bvx, bvz].every(v => Number.isFinite(+v))) continue;
            const fx = +bx, fz = +bz, fvx = +bvx, fvz = +bvz;
            if (Math.abs(fx) > 132 || Math.abs(fz) > 132 || Math.hypot(fvx, fvz) > 15) continue;
            const cur = bm.get(bid);
            if (cur && nowMs - cur.t <= 6000 && (cur.pid !== player.id || cur.tab !== tab)) {
              const near = Math.hypot(+body.x - cur.x, +body.z - cur.z) <= 4; // takeover requires standing next to the ball...
              if (!near || nowMs - cur.t <= 1200) continue; // ...and the current owner quiet for a beat
            }
            if (cur && nowMs - cur.t <= 6000 && Math.hypot(fx - cur.x, fz - cur.z) > (nowMs - cur.t) / 1000 * 15 + 2.5) continue; // no teleports
            bm.set(bid, { x: fx, z: fz, vx: fvx, vz: fvz, pid: player.id, tab, t: nowMs });
          }
        }
        player.pos = { x: +body.x, z: +body.z, dir: +body.dir || 0, moving: !!body.moving, veh: ['car', 'scooter', 'roadster', 'supercar', 'suv', 'pickup', 'van', 'taxi', 'bike', 'bicycle', 'boat', 'flyster', 'plane', 'heli'].includes(body.veh) ? body.veh : null /* Dec 3: plane/heli presence (aircraft ships) - other players were shown on foot while someone flew past */, pv, y: Math.max(0, Math.min(60, +body.y || 0)) };
        if ((body.veh === 'plane' || body.veh === 'heli') && +body.y >= 10 && !(player.facts && player.facts.flew)) { player.facts = Object.assign({}, player.facts || {}, { flew: true }); store.setPlayerFact(player.id, 'flew', true).catch(() => {}); } // Pilot badge: server only records flight it can verify from presence
      }
      // legacy city:* voice memberships migrate into the single world room on ping; travel never ejects voice.
      const vCur = voiceOf.get(player.id), vWant = 'world';
      if (vCur && vCur.startsWith('dm:')) { // a 1:1 call is not a city room: ordinary same-city pings leave it alone; actually travelling to another city ends it (no auto-join of the city room)
        const seen = citySeenAt.get(player.id);
        if (seen && seen.city !== (player.city || 'elysiumhub')) {const call=privateCalls.endPlayer(player.id,Date.now());if(call){voiceLeave(call.from);voiceLeave(call.to);}voiceLeave(player.id);}
      } else if (vCur && vCur !== vWant) {
        const mOld = voiceRooms.get(vCur), meOld = mOld && mOld.get(player.id);
        const listenOnly = meOld ? !!meOld.listenOnly : false;
        voiceLeave(player.id);
        let mNew = voiceRooms.get(vWant); if (!mNew) { mNew = new Map(); voiceRooms.set(vWant, mNew); }
        if (mNew.size < VOICE_MAX) { mNew.set(player.id, { name: player.name, last: Date.now(), queue: [], listenOnly }); voiceOf.set(player.id, vWant); }
        else voiceDrops.set(player.id, Date.now()); // destination room full: client poll gets the precise 409 and offers rejoin
      }
      citySeenAt.set(player.id, { city: player.city || 'elysiumhub', t: Date.now() });
      await store.putPlayer(player);
      /* #313 firstGot is built where the writes happen, never from the request body. */
      return send(res, 200, { exploringTogether: await presence.count(), goals: goalsNow || undefined, pvDenied: !!(body && body.pv && player.pos && !player.pos.pv), dropClaimed: dropGot || undefined, founderCueFirst: founderCueAsked ? !!founderCueFirst : undefined, streak: streakNow != null ? streakNow : (Number(player.streak) || 0), keptDay: keptDayNow != null ? keptDayNow : (player.lastDay || null), today: todayNow || dayOf(Date.now() + (Number(player.tzOffset) || 0) * 60000), firstGot }); /* #1488 AND SO IS THE KEPT DAY. It rode only the reply that changed the streak, so a second tab - or a client that did not make that ping - held a stale `keptDay` and read the day as open while the server had it kept. Same shape as the streak below.
         #1486 AND SO IS THE STREAK. It was sent only by the ping that changed it, so a client that did not make that ping - a second tab, or
         a session whose goal was earned by another request - never learned the number and never painted the pill. Both now ride every
         reply. #1481 the day is sent on EVERY ping, not only on the one that moved the streak: the client keys the day's goal counts to it, and a client that only heard the day when the number moved would file the new day's goals under yesterday */
    }
    if (action === 'events') {
      const now = Date.now(), eid = parts[4] || '', sub = parts[5] || '';
      if (req.method === 'GET' && !eid) {
        const city = CITIES.some(c => c[0] === url.searchParams.get('city')) ? url.searchParams.get('city') : (player.city || 'elysiumhub');
        const pres = await eventPresence(now); Events.sweep(eventsDb, now, pres);
        const mine = [...eventsDb.values()].filter(e => e.host.id === player.id && !e.cancelled && e.endsAt > now).map(e => Events.view(e, now, player.id, pres));
        return send(res, 200, { city, stage: Events.STAGE_CITIES.includes(city), now: new Date(now).toISOString(), kinds: Events.KINDS, durable: store.showStore === true && !eventsDirty, events: Events.list(eventsDb, now, city, player.id, pres), mine });
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
      const body = await readBody(req);
      const host = { id: player.id, name: player.name };
      let r; const pres = await eventPresence(now); Events.sweep(eventsDb, now, pres);
      /* #1581 A SHOW IS HOSTED WHERE THE HOST IS. Events.create falls back to kerala when the input names no city, so a host
         standing in elysiumhub opened a show in a city they were not standing in - the same default that stopped new players
         walking. The city is the one the server has for the player, never one the request names. */
      if (!eid) r = Events.create(eventsDb, now, host, Object.assign({}, body || {}, {
        /* a show may name a stage city of its own - a district stage is a real place - and only falls back to where the host
           is standing when it names none. The old default was kerala, which is where a hub host's show used to land. */
        city: (body && Events.STAGES && Events.STAGES[body.city]) ? body.city : (player.city || 'elysiumhub') }));
      else if (sub === 'join') r = Events.join(eventsDb, now, host, eid, String((body || {}).role || ''));
      else if (sub === 'leave') r = Events.leave(eventsDb, now, host, eid);
      else if (sub === 'cancel') r = Events.cancel(eventsDb, now, host, eid);
      else return send(res, 404, { error: 'unknown event action' });
      if (r.error) return send(res, r.code || 400, { error: r.error, kinds: r.kinds });
      // write-through to the existing database so shows survive a restart; a failed write logs and
      // the in-memory show continues (the durable flag only promises persistence while PG is up)
      try {
        if (!eid) await eventWrite(async () => { await store.saveShow(r.event); await store.saveSignup(r.event.id, player.id, 'dancer', player.name); });
        else if (sub === 'join') await eventWrite(async () => { await store.saveSignup(eid, player.id, String((body || {}).role), player.name); });
        else if (sub === 'leave') await eventWrite(async () => { await store.removeSignup(eid, player.id); });
        else if (sub === 'cancel') await eventWrite(async () => { await store.saveShow(r.event); });
      } catch (err) { /* already logged by the chain's onError; the in-memory show continues */ }
      return send(res, 200, { event: Events.view(r.event, now, player.id, pres) });
    }
    if (action === 'taxi') { /* #5 */
      /* #203: with the flag off the client still probes once per session. Answer the read quietly with "off"
         instead of a 404 in the console; every write stays exactly as unreachable as before. */
      if (!SHARED_TAXI) return req.method === 'GET'
        ? send(res, 200, { on: false, mine: null, assigned: null, open: [] }, { 'Cache-Control': 'no-store' })
        : send(res, 404, { error: 'not found' });
      const now = Date.now();
      for (const [k, r] of taxiReqs) if (now - r.t > (r.driver ? TAXI_LIVE_MS : TAXI_OPEN_MS)) taxiReqs.delete(k);
      const seen = p => p && p.pos && now - (Date.parse(p.lastSeen) || +p.lastSeen || 0) < 30000 && CITIES.some(c => c[0] === p.city) && Number.isFinite(+p.pos.x) && Number.isFinite(+p.pos.z);
      if (req.method === 'GET') {
        const mine = taxiReqs.get(player.id) || null, asDriver = [...taxiReqs.values()].find(r => r.driver === player.id) || null;
        const drv = seen(player) && player.pos.veh === 'taxi';
        const open = drv ? [...taxiReqs.values()].filter(r => !r.driver && r.city === player.city && r.id !== player.id && Math.hypot(r.x - player.pos.x, r.z - player.pos.z) < 150).slice(0, 5).map(r => ({ rider: r.id, name: r.name, x: Math.round(r.x), z: Math.round(r.z), m: Math.round(Math.hypot(r.x - player.pos.x, r.z - player.pos.z)) })) : [];
        return send(res, 200, { on: true, mine: mine && { driver: mine.driver || null, driverName: mine.driverName || null }, assigned: asDriver && { rider: asDriver.id, name: asDriver.name }, open }, { 'Cache-Control': 'no-store' });
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });
      if (!hit(taxiRate, player.id, now, 60000, 12)) return send(res, 429, { error: 'slow down' });
      const body = await readBody(req), op = String(body.op || '');
      if (op === 'request') {
        if (!seen(player)) return send(res, 409, { error: 'move around first so the game knows where you are' });
        if (player.pos.veh) return send(res, 409, { error: 'get out of your vehicle first' });
        taxiReqs.set(player.id, { id: player.id, name: String(player.name || 'Player').slice(0, 24), city: player.city, x: +player.pos.x, z: +player.pos.z, t: now, driver: null, driverName: null });
        return send(res, 200, { ok: true });
      }
      if (op === 'cancel' || op === 'done') {
        taxiReqs.delete(player.id);
        for (const [k, r] of taxiReqs) if (r.driver === player.id) taxiReqs.delete(k);
        return send(res, 200, { ok: true });
      }
      if (op === 'accept') {
        const r = taxiReqs.get(String(body.rider || ''));
        if (!r || r.driver) return send(res, 409, { error: 'that request is gone' });
        if (!seen(player) || player.pos.veh !== 'taxi' || player.city !== r.city) return send(res, 409, { error: 'you need to be driving a taxi in the same city' });
        if ([...taxiReqs.values()].some(x => x.driver === player.id)) return send(res, 409, { error: 'finish your current pickup first' });
        r.driver = player.id; r.driverName = String(player.name || 'Driver').slice(0, 24); r.t = now;
        return send(res, 200, { ok: true });
      }
      return send(res, 400, { error: 'unknown op' });
    }
    if (req.method === 'POST' && action === 'emote') {
      const body = await readBody(req);
      if (String(body.emote || '') === 'none') { emotes.delete(player.id); return send(res, 200, { ok: true }); }
      if (!EMOTES.includes(String(body.emote || ''))) return send(res, 400, { error: 'unknown emote', emotes: EMOTES });
      emotes.set(player.id, { e: body.emote, t: Date.now() });
      return send(res, 200, { ok: true });
    }
    if (req.method === 'GET' && action === 'pickups') {
      const now = Date.now();
      const city = CITIES.some(c => c[0] === url.searchParams.get('city')) ? url.searchParams.get('city') : (player.city || 'elysiumhub');
      const sl = slotsFor(player.id, city, now);
      return send(res, 200, { city, radius: PICK_RADIUS, slots: sl.map(x => Object.assign(slotView(x, city), { readyIn: Math.max(0, x.ready - now) })) });
    }
    if (req.method === 'POST' && action === 'collect') {
      /* #1469 the pickup mark is a measurement and must never fail a collect - but the try/catch that said so caught nothing: the
         promise was never held, so a rejected write went past it to the process handler, which prints an error with no route, no mark
         and no player in it. Held and counted instead, the way ipHashWrites and joinRefusalWrites already are. */
      funnelWrite(store.markProgress(player.id, 'pickup'), 'progress.pickup');
      const body = await readBody(req);
      /* #242 measurement only: how often does a collect name a city the player is not in? The endpoint accepts it today,
         and this counts it without changing the answer, the payout or the client. Nothing here rejects anything. */
      try { const posted = body && CITIES.some(c => c[0] === body.city) ? body.city : null; if (posted && player.city && posted !== player.city) rejects.city++; } catch { /* a counter never fails a collect */ }
      let value, slotInfo = null;
      if (body && body.slot !== undefined) {
        const now = Date.now();
        /* #1483 THE LIMIT IS NOT A REFUSAL OF THE GOAL, IT IS A REFUSAL TO HEAR ABOUT IT - and this line returns before the award, so a
           throttled collect keeps no day. That is a decision, not an accident: 6 a second and 90 a minute against slots that run at
           16-35 s means a person walking cannot reach either number, and only a script can. If these numbers are ever raised or the
           slot timer shortened, the gap between them and real play is the thing being traded - not just the rate. */
        if (!hit(collectRate, player.id + ':s', now, 1000, 6) || !hit(collectRate, player.id + ':m', now, 60000, 90)) return send(res, 429, { error: 'collecting too fast' });
        const cityId0 = CITIES.some(c => c[0] === body.city) ? body.city : (player.city || 'elysiumhub');
        /* #291 the hub has no spots in spots.json, so spotsOf is empty there and every hub collect was refused with
           "pickups out of date". citySpots is the list the slots were actually built from (hub plaza fallback included). */
        if (!citySpots(cityId0).length) return send(res, 409, { error: 'pickups out of date' });
        const sl = slotsFor(player.id, cityId0, now)[+body.slot];
        if (!sl) return send(res, 409, { error: 'Someone got there first - that one is gone.' }); /* #1424zf player words, not operator words */
        /* #1412 the slot's own token, issued by /pickups for this slot instance. Without it the coordinates in the view were all a
           script needed. It does not prove presence; it makes a collect cost the world's own cooldown. */
        if (!sl.nonce || String(body.nonce || '') !== sl.nonce) return send(res, 409, { error: 'Someone got there first - that one is gone.' }); /* #1424zf a lost race is a human event, not a diagnostic */
        if (now < sl.ready) return send(res, 409, { error: 'That one is not ready yet.' });
        const cx = +body.x, cz = +body.z;
        if (!isFinite(cx) || !isFinite(cz)) return send(res, 400, { error: 'position required' });
        const sp = citySpots(cityId0)[sl.spot];
        if (Math.hypot(cx - sp[0], cz - sp[1]) > PICK_RADIUS) { rejects.near++; return send(res, 409, { error: 'too far from that pickup' }); }
        /* #1424zf a payout checks the journey: the last accepted point has to be in the city being paid in, so `ping {city:A}` then
           `collect {city:B}` cannot be paid in B without having been recorded there. Not a journey check - a match check, and the
           travel token is what would make it a journey. */
        const step = await store.acceptPosition(player.id, cityId0, cx, cz, speedFor(body.veh), { sameCityOnly: true });
        if (!step.ok) {
          if (step.reason === 'wrong-city') { rejects.wrongCity++; return send(res, 409, { error: 'You have to be in ' + ((CITIES.find(c => c[0] === cityId0) || [])[1] || cityId0) + ' to pick that up.' }); }
          rejects.fast++; return send(res, 409, { error: 'moving too fast' });
        }
        tracks.set(player.id, { x: cx, z: cz, t: now, city: cityId0 });
        value = ITEMS[sl.item];
        const delay = 16000 + Math.floor(Math.random() * 19000);
        const arr = slotsFor(player.id, cityId0, now), taken = new Set(arr.map(q => q.spot));
        const nxt = newSlot(sl.id, now, delay, cityId0, taken); arr[sl.id] = nxt;
        slotInfo = { next: slotView(nxt, cityId0), readyIn: delay };
      } else {
      // Count authenticated legacy attempts even when off rejects them, so cutover monitoring cannot hide old tabs.
      legacyCollects++; const legacyN = legacyCounter.record(player.id); if (legacyCollects % 20 === 1) console.log('legacy-collect count=' + legacyCollects + ' by one account ' + legacyN);
      if (LEGACY_MODE === 'off') {
        /* #1486 THE CODE DEFAULT IS THE SAFE ONE: a deploy that loses the env var used to restore slot-less collects, which pay and count with no
           nonce - a retried legacy collect double-pays and double-counts. Losing the variable now closes the path instead of opening it.
           #1485 THE ANSWER AND THE BEHAVIOUR SAY THE SAME THING. The current client answers a 410 with `recoverCollecting()`, which shows
           a panel and resyncs points without reloading - so a body that said only "please reload the game" told the player to do
           something the app then did not do. The sentence now promises what both paths deliver: the current client shows its panel
           and ignores the text, an old client reads it and reloads, and both are told the same true thing - their login and points
           stay. Written once, in the one place the 410 is sent. */
        const legacyMsg = 'Your game is out of date. Reload to get the current version - your login and saved points stay here.';
        /* AND IT IS COUNTED IN THE DATABASE WHEN THE INSERT SUCCEEDS, not in a counter that a deploy resets. The write is best-effort: a
           failed insert is swallowed below, because a count must never fail a refusal - so the honest claim is "a row when the write
           lands", not "every hit is a row". The question this answers is whether a real person
           is stuck on an old client, so each hit is a row with the account and whether it is marked; the per-day unmarked count is
           the number worth reading. A count that vanishes on the next dyno restart cannot answer it. */
        try { await store.recordLegacy410(player.id, !!player.testMarker); } catch { /* a count never fails a refusal */ }
        return send(res, 410, { error: legacyMsg });
      }
      if (!ITEMS[String(body.item || '')]) return send(res, 400, { error: 'unknown item', items: Object.keys(ITEMS) });
      value = LEGACY_MODE === 'full' ? ITEMS[String(body.item)] : LEGACY_FLAT; // old clients cannot choose the value any more
      // full preserves historical scoring behaviour without a 429. The v20 silent-error claim was a later comment, not recovered source.
      // Retained v25 shows an explicit410 reload toast but returns before optimistic-score reconciliation. The old exploit therefore stays open in this mode (disclosed, not fixed). The limiter below only
      // applies to the opt-in flat mode, which already changes legacy values and needs a communicated transition.
      if (LEGACY_MODE !== 'full') { const nw = Date.now(); if (!hit(collectRate, player.id + ':ls', nw, 5000, 8) || !hit(collectRate, player.id + ':lm', nw, 60000, 90)) return send(res, 429, { error: 'collecting too fast' }); }
      }
      const now2 = Date.now();
      const cityId = CITIES.some(c => c[0] === body.city) ? body.city : (player.city || 'elysiumhub');
      player.lastSeen = now2; player.city = cityId;
      const newTotal = await store.addPoints(player.id, value);
      if (newTotal === null) return send(res, 404, { error: 'player not found' });
      player.points = newTotal;
      await store.putPlayer(player); // no longer touches points
      /* #240 the points are already paid at this line: a failed total must not turn that into a 500. recordCollectTotals
         runs each write on its own and logs what failed, which is the behaviour the funnel and arrival writes already had. */
      await recordCollectTotals(store, player, cityId, value, weekKey(), m => console.log(m));
      /* #1480 the collect that finishes a goal is the one the SERVER paid for. The day's collect count is written here, from the
         award, so the fifth awarded collect is what keeps the day - not a count the client kept in localStorage. */
      /* #1489 A SWALLOWED WRITE IS THE SAME DEFECT AS A RULE THE CLIENT CAN ASSERT. The points are already paid at this line, so a
         failure here cannot fail the request without lying about the payout - but it must not be invisible either. It is counted and
         logged, and the remaining gap is named: the collect award and this row are still two statements, so a crash between them
         leaves a paid collect with no day. Making them one transaction is the next change on this path. */
      try { await store.bumpDay(player.id, dayOf(Date.now() + (Number(player.tzOffset) || 0) * 60000), { collects: 1 }); }
      catch (e) { dayWriteFailed++; console.log('[kept] collect day write failed: ' + (str(e, 'code') || 'no-code')); }
      return send(res, 200, Object.assign({ player: publicPlayer(player), gained: value }, slotInfo || {}));
    }
    if (req.method === 'POST' && action === 'badges' && parts[4] === 'attest') { /* short-lived signed permission to claim a badge with the verified wallet; no gas, no funds */
      if (!badgeAttestor) return send(res, 503, { error: 'badges are not configured' });
      if (!hit(attestHits, player.id, Date.now(), 60000, 6)) return send(res, 429, { error: 'too many requests' });
      const body = await readBody(req);
      const def = BADGE_DEFS.find(b => b.id === Number((body || {}).badgeId));
      if (!def) return send(res, 400, { error: 'unknown badge' });
      if (!player.walletVerified || !/^0x[0-9a-fA-F]{40}$/.test(player.wallet || '')) return send(res, 400, { error: 'verify your wallet first' });
      const fm = await founderMap();
      if (!def.ok(player, fm.get(player.id))) return send(res, 403, { error: 'not eligible yet: ' + def.rule });
      const deadline = Math.floor(Date.now() / 1000) + 600;
      return send(res, 200, { badgeId: def.id, name: def.name, wallet: player.wallet, deadline, signature: badgeAttestor.signClaim(player.wallet, def.id, deadline), contract: BADGES_ADDRESS, chainId: CHAIN.chainId });
    }
    /* #1414 WHAT THIS SIGNATURE IS, said where the signing happens so anyone reading the on-chain side knows it. The number in
       this checkpoint is the player's points, and the server cannot prove the player earned them: every spatial fact it acts on
       is the client's word (see the client-asserted-state inventory), and the two payouts that matter are only cost-raised, not
       verified - a collect spends the slot the server issued (#1412), so a script fetching the view once per cycle collects at
       the route's 90 a minute, not the world's 16-35 s slot timer (#1412 corrected this number: a city holds SLOT_COUNT 40
       slots each with its own cooldown, about 96 a minute against the cap); a stamp needs the server's own arrival row to name the city within 30 minutes (#1413), which
       is a ping in that city first. A script that pays those costs still farms points, and this signature would then attest to
       them. Points are a scoreboard, not a currency. If a future season pays anything of real value on these numbers, the thing
       that has to be built first is a server-side movement record that the payouts read - not a stricter check on the same
       client-asserted values. Until then this line is the record of what the number is and is not. */
    if (req.method === 'POST' && action === 'season' && parts[4] === 'checkpoint') { /* signed permission to publish this player's season points and achievement bits on X Layer; stats only, no value */
      if (!seasonSigner) return send(res, 503, { error: 'season record is not configured' });
      if (!hit(attestHits, 's' + player.id, Date.now(), 60000, 6)) return send(res, 429, { error: 'too many requests' });
      if (!player.walletVerified || !/^0x[0-9a-fA-F]{40}$/.test(player.wallet || '')) return send(res, 400, { error: 'verify your wallet first' });
      const fm = await founderMap(), pts = Math.max(0, Math.min(1e9, Math.floor(Number(player.points) || 0)));
      let mask = 0; if (fm.get(player.id)) mask |= 1; if (pts >= 100) mask |= 2; if (pts >= 500) mask |= 4; if (pts >= 1000) mask |= 8;
      const deadline = Math.floor(Date.now() / 1000) + 600;
      return send(res, 200, { season: 1, points: pts, achievements: mask, wallet: player.wallet, deadline, signature: seasonSigner.signCheckpoint(player.wallet, 1, pts, mask, deadline), contract: SEASON_ADDRESS, chainId: CHAIN.chainId });
    }
    if (req.method === 'PUT' && action === 'wallet') { /* EVM wallet link (Dec 1): address only, no signature verify yet - chain-specific verified auth lands with the chain integration pass */
      const body = await readBody(req);
      const address = String((body || {}).address || '');
      if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return send(res, 400, { error: 'invalid wallet address' });
      player.wallet = address.toLowerCase();
      player.walletVerified = false; // linking a new address clears the old proof
      player.lastSeen = Date.now();
      await store.putPlayer(player);
      await store.setWallet(player.id, player.wallet, false);
      return send(res, 200, Object.assign({ player: Object.assign(publicPlayer(player), { stampsEver: await store.stampsCount(player.id).catch(() => 0) }) }, streakReply(player))); /* #1490 THE READ CARRIES THE STREAK, on the read itself: a resumed session that only ever gets a rejected ping learns the number here. An earlier version of this fix was a dead variable in the JOIN handler - a comment asserting a fix next to code that did not do it. */
    }

    if (req.method === 'POST' && action === 'wallet' && parts[4] === 'verify') { /* verified wallet sign-in: personal_sign proof, no gas, no on-chain write */
      const body = await readBody(req);
      const address = String((body || {}).address || '').toLowerCase();
      const message = String((body || {}).message || '');
      const signature = String((body || {}).signature || '');
      if (!message.startsWith('Vagro wallet link\n')) return send(res, 400, { error: 'unexpected message' });
      const tsMatch = message.match(/ts:(\d+)/);
      if (!tsMatch || Math.abs(Date.now() - Number(tsMatch[1])) > 10 * 60 * 1000) return send(res, 400, { error: 'stale signature' });
      if (!verifyPersonalSign(message, signature, address)) return send(res, 401, { error: 'signature does not match address' });
      player.wallet = address;
      player.walletVerified = true;
      player.lastSeen = Date.now();
      await store.putPlayer(player);
      await store.setWallet(player.id, address, true);
      return send(res, 200, Object.assign({ player: Object.assign(publicPlayer(player), { stampsEver: await store.stampsCount(player.id).catch(() => 0) }) }, streakReply(player))); /* #1490 THE READ CARRIES THE STREAK, on the read itself: a resumed session that only ever gets a rejected ping learns the number here. An earlier version of this fix was a dead variable in the JOIN handler - a comment asserting a fix next to code that did not do it. */
    }

    if (req.method === 'PATCH' && action === 'look') {
      const body = await readBody(req);
      player.look = cleanLook(body, player.look);
      player.lastSeen = Date.now();
      await store.putPlayer(player);
      return send(res, 200, Object.assign({ player: Object.assign(publicPlayer(player), { stampsEver: await store.stampsCount(player.id).catch(() => 0) }) }, streakReply(player))); /* #1490 THE READ CARRIES THE STREAK, on the read itself: a resumed session that only ever gets a rejected ping learns the number here. An earlier version of this fix was a dead variable in the JOIN handler - a comment asserting a fix next to code that did not do it. */
    }
    return send(res, 404, { error: 'unknown player action' });
  }

  if (req.method === 'GET' && url.pathname === '/api/leaderboards') {
    const players = (await store.allPlayers()).map(publicPlayer);
    const rows = await store.districtRows();
    const districts = DISTRICTS.map(([id, en]) => {
      const row = rows.find(r => r.id === id) || { points: 0, players: 0 };
      return { id, name: en, points: Number(row.points), playing: Number(row.players) };
    }).sort((a, b) => b.points - a.points || String(a.name).localeCompare(String(b.name))); // ties break alphabetically, stable order
    const cityRows = await store.cityRows();
    const counts = await store.activeCityCounts(Date.now() - PRESENCE_TTL_MS);
    const cities = CITIES.map(([id, name, local, country, parent, note]) => ({
      id, name, local, country, parent: parent || null, note: note || null,
      points: Number((cityRows.find(r => r.id === id) || { points: 0 }).points),
      online: counts[id] || 0,
    })).sort((a, b) => b.points - a.points || b.online - a.online || String(a.name).localeCompare(String(b.name)));
    return send(res, 200, { players, districts, cities, exploringTogether: await presence.count() });
  }
  if (req.method === 'GET' && url.pathname === '/api/cities/weekly') { const wk = weekKey(); const all = (await store.cityWeekRows(wk)).filter(r => CITIES.some(c => c[0] === r.id)); const rows = all.slice(0, 10); const out = { week: wk, resetsAt: new Date(Date.parse(wk) + 7 * 864e5).toISOString(), rows }; const city = url.searchParams.get('city'); if (city && CITIES.some(c => c[0] === city)) { const i = all.findIndex(r => r.id === city); if (i >= 10) out.you = { rank: i + 1, points: all[i].points }; } return send(res, 200, out); }
  if (req.method === 'GET' && url.pathname === '/api/cities') {
    const cityRows = await store.cityRows();
    const nowC = Date.now();
    const counts = await store.activeCityCounts(nowC - PRESENCE_TTL_MS);
    return send(res, 200, { goal: CITY_GOAL, cities: CITIES.map(([id, name, local, country, parent, note]) => ({
      id, name, local, country, parent: parent || null, note: note || null,
      points: Number((cityRows.find(r => r.id === id) || { points: 0 }).points),
      online: counts[id] || 0,
      live: [...eventsDb.values()].filter(e => e.city === id && !e.cancelled && e.startsAt <= nowC && e.endsAt > nowC).map(e => e.kind), // kinds only - no host identity
    })) });
  }

  if (req.method === 'GET' && url.pathname === '/api/world') {
    const now = Date.now();
    /* #1582c THE FALLBACK MUST BE A CITY THE CLIENT CAN BUILD. It was 'kerala': a city in CITIES that public/cities.js has never
       had, so an unknown or missing ?city handed back a world the client cannot construct - the same class as the join default that
       left 48 players unable to take a step (#1581). The fallback is the hub now, which is what a new player starts in. */
    const city = CITIES.some(c => c[0] === url.searchParams.get('city')) ? url.searchParams.get('city') : 'elysiumhub';
    const counts = await store.activeCityCounts(now - PRESENCE_TTL_MS);
    // Use the caller's already-stored same-city position. No coordinates in URLs
    // or added location storage, and callers cannot choose another player's origin.
    /* #1520 THE WORLD READ ASKS WHO IS ASKING, AND THE GUARD ON /api/near NOW MEANS SOMETHING. This returned up to 60 players with
       unrounded positions to anyone who asked: a bearer was checked only when `near` was present, and only to decide the ordering
       origin, so the wider read handed out exactly what `/api/near` had just been made to protect - one call instead of one per id.
       Every legitimate caller already sends the bearer, because the client's `api()` adds it to every request, so this costs
       nothing and closes the actual exposure. */
    let origin = null, me0 = null;
    const nearId = url.searchParams.get('near');
    const me = nearId ? await store.getPlayer(nearId) : null;
    if (!me || !checkToken(me.token, req.headers.authorization)) return send(res, 401, { error: 'sign in to your explorer first' }, { 'Cache-Control': 'no-store' });
    me0 = me;
    if ((me.city || 'elysiumhub') === city && me.pos && Number.isFinite(me.pos.x) && Number.isFinite(me.pos.z)) origin = { x: me.pos.x, z: me.pos.z };
    const viewerIsTest = !!(nearId && origin && me0 && me0.testMarker); /* #428 */
    const here = (await store.activePlayersInCity(now - PRESENCE_TTL_MS, city, 60, origin, viewerIsTest)).filter(p => p.pos && isFinite(+p.pos.x));
    const players = here.map(p => {
      const em = emotes.get(p.id);
      return { id: p.id, name: p.name, district: p.district, city, look: p.look, pos: (p.pos && p.pos.pv && ((pvClaims.get(p.pos.pv) || {}).pid !== p.id || now - (pvClaims.get(p.pos.pv)?.t || 0) > PV_CLAIM_TTL_MS)) ? Object.assign({}, p.pos, { pv: null }) : p.pos, emote: em && now - em.t < (EMOTE_MS[em.e] || 4000) ? em.e : null };
    });
    for (const [id, em] of emotes) if (now - em.t > (EMOTE_MS[em.e] || 4000) + 2000) emotes.delete(id);
    const cityRows = await store.cityRows();
    const pts = Number((cityRows.find(r => r.id === city) || { points: 0 }).points);
    const bmW = cityBalls.get(city), bb = []; // 118w: serve fresh ball states; sweep stale
    if (bmW) { for (const [bid, v] of bmW) { if (now - v.t < 10000) bb.push([bid, v.x, v.z, v.vx, v.vz, v.pid]); else bmW.delete(bid); } }
    return send(res, 200, { now, players, city, online: counts[city] || 0, bb,
      goal: { points: pts % CITY_GOAL, target: CITY_GOAL, rounds: Math.floor(pts / CITY_GOAL) },
      exploringTogether: Object.values(counts).reduce((a, b) => a + b, 0) });
  }

  if (req.method === 'GET' && url.pathname === '/api/events/board') { /* #82 one list of live and upcoming shows across all stage cities; same fields the per-city list already exposes publicly */
    const now = Date.now(), pres = await eventPresence(now), out = [];
    for (const city of Events.STAGE_CITIES) for (const e of Events.list(eventsDb, now, city, null, pres)) if (e && (e.status === 'live' || e.status === 'upcoming')) out.push(e);
    out.sort((x, y) => (x.status === 'live' ? 0 : 1) - (y.status === 'live' ? 0 : 1) || Date.parse(x.startsAt || x.starts_at) - Date.parse(y.startsAt || y.starts_at));
    return send(res, 200, { now: new Date(now).toISOString(), events: out.slice(0, 20) });
  }
  if (req.method === 'GET' && url.pathname === '/api/events') {
    const city = url.searchParams.get('city') || 'elysiumhub';
    if (!CITIES.some(c => c[0] === city)) return send(res, 400, { error: 'unknown city' });
    const now = Date.now();
    return send(res, 200, { city, stage: Events.STAGE_CITIES.includes(city), now: new Date(now).toISOString(), kinds: Events.KINDS, durable: store.showStore === true && !eventsDirty, events: Events.list(eventsDb, now, city, null, await eventPresence(now)) });
  }
  if (req.method === 'GET' && url.pathname === '/api/season/me') {
    const player = await store.getPlayer(url.searchParams.get('id') || '');
    if (!player || !checkToken(player.token, req.headers.authorization)) return send(res, 401, { error: 'Sign in to view your rank.' });
    const standing = await store.seasonRank(player.id);
    return send(res, 200, { ...seasonTime(), standing, joinedAfterSeason: Date.parse(player.joinedAt) >= SEASON_END },
      { 'Cache-Control': 'private, no-store' });
  }
  if (req.method === 'GET' && url.pathname === '/api/season') { // public: names + points only
    const fm = await founderMap(); const top = await store.seasonTop(10);
    const d = dropOfDay();
    /* #1495 `left` IS SENT RATHER THAN DERIVED BY THE PAGE. It was `cap - highest`, justified by "numbers are issued as max+1", and
       lowest-free made that premise false: on 29 Dec the page said 576 left when 864 were free. `held` is every row holding a number
       (a marked row's number is still unavailable, because the allocation anti-joins against it), `claimed` is the people, and `left`
       is the capacity answer the page needs. */
    const held = Math.min(FOUNDER_CAP, await store.founderHeld());
    return send(res, 200, {
      /* #1499 A READ THAT CARRIES A NUMBER MUST NAME THE BUILD THAT PRODUCED IT. The reader's /api/season fetch at 07:40:01Z returned
         the old shape and the same URL eighteen seconds later returned the new one: a read taken seconds after a deploy can be served by
         the previous build, which is exactly when somebody claims a number is confirmed from outside. /api/health names its build;
         this payload did not, so the reading was ambiguous. `build.note` says builtFrom is one commit behind the dist commit, so a match
         is sufficient and a mismatch means "not proven live", never "not live". */
      build: { builtFrom: (BUILD_INFO && BUILD_INFO.builtFrom) || null, builtAt: (BUILD_INFO && BUILD_INFO.builtAt) || null },
      season: 'Season 1', ...seasonTime(), top: top.map((p, i) => ({ rank: i + 1, name: p.name, points: Number(p.points), founder: fm.get(p.id) || null })),
      /* #1495 the premise of #398 was deleted by lowest-free, so the reading inverts: `highest` counted numbers taken while the run
         had no holes; now it has holes by design and the COUNT of rows holding a number is the truth. `held` is capacity, `claimed`
         is people, `left` is cap - held, and the page renders `left` rather than deriving it. */
      founders: { claimed: Math.min(FOUNDER_CAP, await store.founderIssued()), held, left: Math.max(0, FOUNDER_CAP - held), highest: Math.min(FOUNDER_CAP, await store.founderHighest()), cap: FOUNDER_CAP },
      drop: { cityName: d.cityName, reward: d.reward, endsAt: d.endsAt, claimed: await store.dropClaimCount(d.day) },
    });
  }
  if (req.method === 'GET' && url.pathname === '/api/drop') { const d = dropOfDay(); return send(res, 200, { drop: d, claimed: await store.dropClaimCount(d.day), now: Date.now() }); }
  if (req.method === 'GET' && url.pathname === '/api/near') { /* #76 where an inviter is right now (city and spot), only if seen in the last 5 minutes; nothing else about them */
    /* #1514 THIS ROUTE RETURNS SOMEBODY ELSE'S POSITION, so it asks who is asking. The bearer proves a signed-in player, which
       stops anonymous scraping of ids; it does NOT prove a relationship, because the friends list is kept on the device and the
       server has no friendship to check. The precision is unchanged tonight on purpose - see the queue: the position is rounded to
       0.1 world units and refreshed only within five minutes of that player's activity, which is accurate enough to walk up to
       somebody. Whether a friend may see that is a product decision, not a header. */
    const asker = await store.playerByToken(req.headers.authorization).catch(() => null);
    if (!asker) return send(res, 401, { error: 'sign in to your explorer first' }, { 'Cache-Control': 'no-store' });
    const p = await store.getPlayer(String(url.searchParams.get('id') || '')), ok = p && p.pos && Date.now() - (Date.parse(p.lastSeen) || +p.lastSeen || 0) < 300000 && CITIES.some(c => c[0] === p.city) && Number.isFinite(+p.pos.x) && Number.isFinite(+p.pos.z);
    return send(res, 200, ok ? { city: p.city, x: Math.round(p.pos.x * 10) / 10, z: Math.round(p.pos.z * 10) / 10 } : {}, { 'Cache-Control': 'no-store' });
  }
  if (req.method === 'GET' && url.pathname === '/api/meet-invite') { /* peek = who invited (name only); accept=1 = where they are, and the code is used up */
    const now = Date.now(); meetSweep(now);
    if (!hit(meetHits, clientIp(req), now, 60000, 30)) return send(res, 429, { error: 'too many tries' });
    const code = String(url.searchParams.get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8), inv = MEET_INVITES.get(code);
    if (!inv || inv.exp <= now) return send(res, 404, { error: 'This invite has expired.' }, { 'Cache-Control': 'no-store' });
    const p = await store.getPlayer(inv.pid);
    if (!p) return send(res, 404, { error: 'This invite has expired.' }, { 'Cache-Control': 'no-store' });
    if (url.searchParams.get('accept') !== '1') return send(res, 200, { name: String(p.name || 'A friend'), expiresAt: inv.exp }, { 'Cache-Control': 'no-store' });
    const seen = p.pos && now - (Date.parse(p.lastSeen) || +p.lastSeen || 0) < 300000 && CITIES.some(c => c[0] === p.city) && Number.isFinite(+p.pos.x) && Number.isFinite(+p.pos.z);
    if (!seen) return send(res, 409, { error: 'Your friend is not online right now.' }, { 'Cache-Control': 'no-store' });
    MEET_INVITES.delete(code);
    return send(res, 200, { name: String(p.name || 'A friend'), city: p.city, x: Math.round(p.pos.x * 10) / 10, z: Math.round(p.pos.z * 10) / 10 }, { 'Cache-Control': 'no-store' });
  }
  /* #1514 A VISIT HISTORY IS ONE PLAYER'S OWN DATA, SO IT ASKS WHO IS ASKING. This route took any id and returned that player's
     per-city visit counts to anyone who named them; the bearer was not read. The rule applied here is the one that separates the
     public reads from the private ones: leaderboards and the founder number stay open because their openness is the point, and a
     player's own record requires that player's token. The client already sends it - `api()` adds the bearer to every call - so the
     only thing this changes is who can read somebody else's history. */
  if (req.method === 'GET' && url.pathname === '/api/visits') {
    const want = String(url.searchParams.get('id') || '');
    const owner = await store.playerByToken(req.headers.authorization).catch(() => null);
    if (!owner || owner.id !== want) return send(res, 401, { error: 'sign in to your explorer first' }, { 'Cache-Control': 'no-store' });
    const p = await store.getPlayer(want);
    return send(res, 200, { visits: (p && p.facts && p.facts.visits) || {} });
  } /* #75 counts per city only */
  if (req.method === 'GET' && url.pathname === '/api/founder') { const n = (await founderMap()).get(String(url.searchParams.get('id') || '')) || null; return send(res, 200, { founder: n, cap: FOUNDER_CAP }); }
  if (url.pathname.startsWith('/api/privy/')) { /* Privy email sign-in: init (send code) / verify (link or recover) */
    if (!PRIVY_ON) return send(res, 503, { error: 'email sign-in is not configured' });
    const ip = clientIp(req);
    if (req.method === 'GET' && url.pathname === '/api/privy/status') return send(res, 200, { enabled: true });
    if (req.method === 'POST' && url.pathname === '/api/privy/init') {
      if (privyLimited(ip, 'init', 5)) return send(res, 429, { error: 'too many code requests, try again in a few minutes' });
      const body = (await readBody(req).catch(() => ({}))) || {};
      const email = String(body.email || '').trim().toLowerCase().slice(0, 120);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'enter a valid email' });
      const r = await fetch('https://auth.privy.io/api/v1/passwordless/init', { method: 'POST', headers: PRIVY_HEADERS, body: JSON.stringify({ email }) });
      return r.ok ? send(res, 200, { sent: true }) : send(res, 502, { error: 'could not send a code, try again' });
    }
    if (req.method === 'POST' && url.pathname === '/api/privy/verify') {
      if (privyLimited(ip, 'verify', 10)) return send(res, 429, { error: 'too many attempts, try again in a few minutes' });
      const body = (await readBody(req).catch(() => ({}))) || {};
      const email = String(body.email || '').trim().toLowerCase().slice(0, 120);
      const code = String(body.code || '').replace(/\D/g, '').slice(0, 6);
      const mode = body.mode === 'recover' ? 'recover' : body.mode === 'auto' ? 'auto' : 'link';
      const ticket = String(body.ticket || '');
      let did = null, tEmail = email;
      if (mode === 'link' && ticket) { // second step of email sign-up: a short-lived ticket minted after the code was verified
        const [td, te, tx, tsig] = ticket.split('|');
        const want = crypto.createHmac('sha256', PRIVY_TICKET_KEY).update(td + '|' + te + '|' + tx).digest('hex');
        if (!tsig || tsig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(tsig), Buffer.from(want)) || Number(tx) < Date.now()) return send(res, 401, { error: 'email check expired, verify your email again' });
        did = td; tEmail = te;
      } else if (!email || code.length !== 6) return send(res, 400, { error: 'enter the 6-digit code' });
      let acctEmail = tEmail;
      if (!did) {
      const r = await fetch('https://auth.privy.io/api/v1/passwordless/authenticate', { method: 'POST', headers: PRIVY_HEADERS, body: JSON.stringify({ email, code }) });
      if (!r.ok) return send(res, 401, { error: 'that code did not work' });
      const j = await r.json().catch(() => ({}));
      for (const t of [j.privy_access_token, j.token]) { if (t && !did) did = await privyVerifyJwt(t); }
      if (!did) return send(res, 502, { error: 'could not verify the sign-in' });
      const u = await privyUser(did);
      const acct = u && Array.isArray(u.linked_accounts) ? u.linked_accounts.find(a => a.type === 'email' && String(a.address).toLowerCase() === email) : null;
      if (!acct) return send(res, 502, { error: 'could not confirm the email' });
      }
      const link = await store.getPrivyLink(did);
      if (mode === 'auto' && !link) { const tx = Date.now() + 600e3; const tk = did + '|' + email + '|' + tx; return send(res, 200, { needsJoin: true, ticket: tk + '|' + crypto.createHmac('sha256', PRIVY_TICKET_KEY).update(tk).digest('hex') }); }
      if (mode === 'recover' || mode === 'auto') {
        if (!link) return send(res, 404, { error: 'no explorer is linked to this email yet' });
        const pl = await store.getPlayer(link.player_id);
        if (!pl) return send(res, 404, { error: 'linked explorer no longer exists' });
        const rawToken = crypto.randomBytes(24).toString('hex');
        const newStored = HASH_TOKENS ? hashToken(rawToken) : rawToken;
        await store.setToken(pl.id, newStored, pl.token); pl.token = newStored;
        return send(res, 200, Object.assign({ player: Object.assign(publicPlayer(pl), { stampsEver: await store.stampsCount(pl.id).catch(() => 0) }), token: rawToken, email }, streakReply(pl))); /* #1490 the email login is a resumed session too */
      }
      const m = /^Bearer (.+)$/.exec(String(req.headers.authorization || ''));
      const pid = String(body.playerId || '');
      const pl = pid ? await store.getPlayer(pid) : null;
      if (!pl || !m || !checkToken(pl.token, req.headers.authorization)) return send(res, 401, { error: 'sign in to your explorer first' });
      if (link && link.player_id !== pl.id) return send(res, 409, { error: 'this email is already linked to another explorer. Use Recover instead.' });
      await store.putPrivyLink(did, pl.id, acctEmail);
      return send(res, 200, { linked: true, email: acctEmail });
    }
    return send(res, 404, { error: 'unknown route' });
  }
  if (req.method === 'POST' && url.pathname === '/api/share') {
    /* #399 the picture comes from the player's own screen: JPEG only, 300 KB ceiling, real accounts only, one link per card */
    let body;
    try { body = await readBody(req, 460000); } catch (e) { return send(res, str(e, 'message') === 'body too large' ? 413 : 400, { error: 'share body too large' }); }
    const m = /^Bearer (.+)$/.exec(String(req.headers.authorization || ''));
    const pid = String(body.playerId || '');
    const pl = pid ? await store.getPlayer(pid) : null;
    if (!pl || !m || !checkToken(pl.token, req.headers.authorization)) return send(res, 401, { error: 'sign in to your explorer first' });
    /* #419 a probe gets a dry run: the same checks, the same encode, the image handed back and nothing stored. A test
       account must never be able to publish a card, and a probe must not need an unmarked account for the seconds it
       takes to share - that window is exactly where a half-finished probe could leave a card behind. */
    const dry = body.dry === true;
    if (!dry && (pl.testMarker || pl.test_marker)) return send(res, 403, { error: 'test accounts do not publish cards' });
    const city = String(body.city || '').slice(0, 40);
    /* #1406 the guard asked CITY_LATLON, which is the lat/lon table used for distances and weather, not the list of cities the
       game has. The X Layer Hub is a city with no lat/lon - it is a plaza - so the one place every player starts could not
       share a card: the first stamp's "Share this" answered 400 unknown city, measured on the live build with a first-timer
       at the spire. CITIES is the list that defines a city, and /s/<id> already resolves the hub from it, so the guard asks
       the same list the page does. */
    if (!CITIES.some(c => c[0] === city)) return send(res, 400, { error: 'unknown city' });
    const atSlug = String(body.at || '').replace(/[^a-z0-9-]/g, '').slice(0, 32);
    const raw = String(body.jpeg || '');
    const b64 = raw.startsWith('data:image/jpeg;base64,') ? raw.slice(23) : raw;
    let buf;
    try { buf = Buffer.from(b64, 'base64'); } catch { buf = null; }
    if (!buf || buf.length < 2000 || buf.length > 300 * 1024 || buf[0] !== 0xFF || buf[1] !== 0xD8 || buf[2] !== 0xFF) return send(res, 400, { error: 'expected a JPEG under 300 KB' });
    if (dry) return send(res, 200, { dry: true, city, bytes: buf.length, jpeg: 'data:image/jpeg;base64,' + buf.toString('base64') });
    const id = crypto.randomBytes(8).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 10);
    const title = String(body.title || '').replace(/[<>\r\n]/g, ' ').trim().slice(0, 80);
    await store.putShareCard(id, pl.id, city, atSlug, title, buf);
    return send(res, 201, { id, url: 'https://www.vagro.xyz/s/' + id, image: 'https://www.vagro.xyz/s/' + id + '.jpg' });
  }
  if (req.method === 'GET' && url.pathname === '/api/presence') {
    return send(res, 200, { exploringTogether: await presence.count() });
  }
  if (req.method === 'POST' && url.pathname === '/api/voice-diag') {
    const b = await readBody(req).catch(() => ({}));
    const ok = v => String(v || '').replace(/[^a-z-]/g, '').slice(0, 14);
    voiceDiagN = (voiceDiagN || 0) + 1;
    if (voiceDiagN <= 5000) console.log('voice-diag', ok(b.s), 'ice=' + ok(b.ice), 'role=' + ok(b.role), 'pair=' + ok(b.pair), 'gather=' + ok(b.gather), 'rx=' + Math.min(99999999, Number(b.rx) || 0), 'ac=' + ok(b.ac), 'pan=' + ok(b.pan), 'ael=' + ok(b.ael), 'ms=' + Math.min(99999, Number(b.ms) || 0));
    return send(res, 200, { ok: true });
  }
    if (req.method === 'GET' && url.pathname === '/api/voice-ice') { // public ICE config + voice transport flag: STUN + TURN relays (static-auth credentials, per-request, 24h TTL)
      const user = (Math.floor(Date.now() / 1000) + 86400) + ':littleworld';
      const cred = crypto.createHmac('sha1', TURN_STATIC_SECRET).update(user).digest('base64');
      if (VOICE_TRANSPORT === 'livekit') return send(res, 200, { transport: VOICE_TRANSPORT, iceServers: [] }); /* media goes through LiveKit only: no STUN/TURN list, no peer-to-peer addresses */
      return send(res, 200, { transport: VOICE_TRANSPORT, iceServers: [
        { urls: ['stun:stun.cloudflare.com:3478', 'stun:openrelay.metered.ca:80'] },
        { urls: ['turn:staticauth.openrelay.metered.ca:80', 'turn:staticauth.openrelay.metered.ca:443', 'turn:staticauth.openrelay.metered.ca:443?transport=tcp'], username: user, credential: cred },
        { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' }, // legacy public creds; kept as a second relay option while they still answer
      ] });
    }
  if (req.method === 'GET' && url.pathname === '/api/build') { /* short commit id written into the deploy bundle, so QA can confirm what is live */
    let id = 'dev'; try { id = require('fs').readFileSync(require('path').join(__dirname, 'build-id.txt'), 'utf8').trim().slice(0, 12) || 'dev'; } catch { /* local run */ }
    return send(res, 200, { build: id });
  }
  if (req.method === 'GET' && url.pathname === '/api/people') { /* #437 counts only, no names, no ids */
    /* #1452 the rig split needs a token that is configured and matched; with no token configured it is never served, so it fails
       closed rather than becoming public by omission */
    const operator = Boolean(OPERATOR_TOKEN) && str(req.headers, 'x-operator-token') === OPERATOR_TOKEN;
    try {
      const c = await store.peopleCounts(PEOPLE_SINCE);
      return send(res, 200, {
        since: PEOPLE_SINCE,
        peopleSince: Number(c.people_since) || 0,
        peopleBeforeCutoff: Number(c.people_before) || 0,
        peopleBeforeCutoffIsAFloor: true,
        peopleBeforeEvidence: { phoneUserAgent: Number(c.ev_ua) || 0, chosenDistrict: Number(c.ev_district) || 0, isolatedJoinTime: Number(c.ev_isolated) || 0 },
        unknownOlder: Number(c.unknown_older) || 0,
        markedRigs: Number(c.marked) || 0,
        /* the sessions behind those people, by what each one is evidence of - counts only, null when the database did not answer */
        sessionsByArrival: await store.arrivalStates(PEOPLE_SINCE).then((r) => arrivalStateView(r)).catch(() => null),
        /* #1452 OPERATOR-ONLY, AND "NOT MEASURED" IS null. This is a per-table rig breakdown - a new disclosure that does not belong
           on an unauthenticated endpoint, so it is served only to a caller holding OPERATOR_TOKEN. A failed query answers null, never
           zeros: rigSplitView([]) used to answer 0/0 for all three tables, byte-identical to an empty database, in the one field whose
           purpose is to separate "no rows yet" from "not measured". */
        rowsExcludedAsRig: operator ? await store.rigSplit().then((r) => rigSplitView(r)).catch(() => null) : null,
        note: 'peopleSince is certain; peopleBeforeCutoff is a floor - accounts that carry evidence recorded when they were classified, so at least that many people; unknownOlder is neither, and nothing in this response adds the buckets together',
      });
    } catch { return send(res, 200, { since: PEOPLE_SINCE, peopleSince: null, peopleBeforeCutoff: null, peopleBeforeCutoffIsAFloor: null, peopleBeforeEvidence: null, unknownOlder: null, markedRigs: null, rowsExcludedAsRig: null, sessionsByArrival: null, note: 'counts unavailable: the database did not answer, so every count here is null rather than zero' }); } /* #1454 every key the healthy body carries, as null: the third time this file has had a field that exists on one branch and not the other */
  }
/* #1519 LAST SUCCESS, LAST ATTEMPT, AND WHICH ONE YOU ARE LOOKING AT. The process counters are the attempt side and they reset with
   the process; the store row is the success side and it does not. `source` names which one answered and `readAt` moves on every read,
   so a stale reading is distinguishable from a fresh one - the same shape as the voice cap's sentinel, at a much smaller scale. */
/* #1660 THE NUMBER THE iOS QUESTION NEEDED. How many boots failed in the last day, by kind, and the newest one with its user
   agent - so "no iPhone has ever written a session" can be told apart from "iPhones are failing here". An unreadable table says
   so rather than reading as zero. */
/* #1689 A TEST THAT TALKS TO ANOTHER FILE'S SERVER ASSERTS AGAINST ANOTHER FILE'S STATE. node --test runs the suite's files
   concurrently and every route test asks the kernel for a free port, so the window between closing the probe socket and the
   server's own listen is a window in which another file can take that port. The symptom is not a crash: it is a file reading a
   stranger's data and failing assertions that are true of its own server. LK_INSTANCE lets a spawned server say which instance it
   is, so a test can refuse to talk to one it did not start. Absent in production, so it costs a null field. */
const SERVER_INSTANCE = String(process.env.LK_INSTANCE || '').slice(0, 40) || null;
async function bootBeaconHealth() {
  let c = null;
  try {
    c = await store.sweepClient();
    const r = await c.query("select kind, count(*)::int n from boot_beacons where at > now() - interval '24 hours' group by 1 order by n desc");
    /* #1714 how many of them were ours: a beacon that cannot say so makes a probe look like a person, which is the question that
       cost a night of guessing on 3 Jan. */
    /* #1714 THE ALIAS ATE THE COLUMN. `count(*)::int as marked` next to `filter (where marked is not true)` made Postgres resolve
       `marked` in the FILTER to the output column, so it asked "is 25 not true" - true for every row - and the live summary
       reported 25 marked and 25 unmarked out of 25. Both counts are qualified and the aliases are named so they cannot collide. */
    const m = await c.query("select count(*) filter (where boot_beacons.marked)::int as marked_n, count(*) filter (where boot_beacons.marked is not true)::int as unmarked_n from boot_beacons where at > now() - interval '24 hours'");
    const last = await c.query('select at, kind, ua, detail, session_id, visit_id, marked from boot_beacons order by at desc limit 1');
    return { last24h: r.rows.reduce((a, x) => a + x.n, 0), byKind: Object.fromEntries(r.rows.map((x) => [x.kind, x.n])), marked24h: (m.rows[0] && m.rows[0].marked_n) || 0, unmarked24h: (m.rows[0] && m.rows[0].unmarked_n) || 0, newest: last.rows[0] || null, writes: bootBeaconWrites };
  } catch (e) {
    return { error: 'unreadable', detail: dbErrorCode(e), writes: bootBeaconWrites };
  } finally { try { if (c) c.release(); } catch { /* a released client is not an error */ } }
}
async function durablePath(name, mem) {
  const out = Object.assign({}, mem);
  let stored = null;
  try { stored = await store.lastSuccess(name); } catch { /* an unreadable store leaves the process answer, and says so */ }
  const memOk = mem.lastOkAt || null;
  const useStore = !!stored && (!memOk || Date.parse(stored.okAt) > Date.parse(memOk));
  if (useStore) { out.lastOkAt = stored.okAt; if (stored.bytes != null) out.bytes = stored.bytes; }
  out.source = useStore ? 'store' : (memOk ? 'process' : 'none');
  out.readAt = new Date().toISOString();
  return out;
}
  /* #1660 THE PATH THAT DOES NOT DEPEND ON THE APP. This is the one endpoint a page can reach when the bundle never parsed, WebGL
     never existed, or the module threw on the first line: the inline script posts here with sendBeacon, before anything else runs.
     It answers 200 and records what failed. No auth, because a page that cannot boot has no token, and no player id, because it
     has no player. Rate-limited per address so a broken loop cannot fill the table. */
  if (req.method === 'POST' && url.pathname === '/api/boot-beacon') {
    let b = {};
    try { b = await readBody(req); } catch { b = {}; }
    const kind = String((b && b.kind) || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
    if (!kind) return send(res, 400, { error: 'kind is required' });
    if (!bucket(bootBeaconBucket, clientIp(req), Date.now(), 30, 300)) return send(res, 200, { ok: true, recorded: false });
    const ua = String((b && b.ua) || req.headers['user-agent'] || '').slice(0, 200);
    const detail = String((b && b.detail) || '').slice(0, 200);
    const screen = String((b && b.screen) || '').slice(0, 20);
    const sessionId = String((b && b.session) || '').replace(/[^a-z0-9]/gi, '').slice(0, 40);
    const visitId = String((b && b.visit) || '').replace(/[^a-z0-9.\-]/gi, '').slice(0, 40);
    const beaconMarked = markerFor(req.headers['x-vagro-test'], ua, req.headers['x-vagro-rig-key'], process.env.VAGRO_RIG_KEY).isTest;
    store.recordBootBeacon(kind, ua, detail, screen, sessionId, visitId, beaconMarked).then(() => { bootBeaconWrites.ok++; }).catch((err) => { bootBeaconWrites.failed++; bootBeaconWrites.lastError = String(describe(err)).slice(0, 160); });
    return send(res, 200, { ok: true, recorded: true });
  }
  if (req.method === 'GET' && url.pathname === '/api/health') {
    legacyCounter.sweep(); /* #243 the same 24 h window, now with a per-player count behind it */
    /* #1449 AN ENDPOINT THAT SAYS WHETHER THE APP IS ALIVE MUST NOT BE THE ONE THAT HANGS. One bounded `SELECT 1` decides the status
       line: 200 when the database answers, 503 with a code when it does not, instead of a 200 `{ok:true}` that had awaited a dead
       pool and would never arrive. The fields that need the database are omitted from the failing body rather than filled with
       plausible zeroes - a monitor reads the status, a person reads the code. */
    const db = await probeStorage({ query: store.pruneQuery });
    /* #1451 ONE BODY, TWO STATUSES. The first version of the failing branch dropped every field the healthy one carried, including
       constants that need nothing from the database - so a dashboard scraping `voice` or `legacyMode` during an outage got
       `undefined` for values that were sitting in memory. Only `unmarkedQaNamed` genuinely requires the database, so only it is
       absent on a failing body, and the note says exactly that. */
    /* #1496 THE COUNTERS FORGET ON DEPLOY, AND A ZERO FROM A PROCESS THAT STARTED A MINUTE AGO IS NOT A CLEAN RECORD. The reject
       counters live in memory, so a deploy resets them: `rejects.ping: 0` at 12:51 and `: 1` at 12:39 were the same probe, and a
       monitor reading the second number would have concluded there had been no refusals. Persisting them is the better fix and a
       bigger one; this is the cheap half that makes the reading honest - the process says how long it has been counting, so a reader
       can tell "zero refusals" from "zero refusals since 07:16". */
    /* #1510 asked once per health read: the aggregate is a seven-day query, and a health route that is read every few seconds must not
       pay for it more than once per cache window */
    const clientPerfState = await (async () => { const nowMs = Date.now(); if (perfCache.at && nowMs - perfCache.at < 60000) return perfCache.v; const v = await store.clientPerfSummary().catch(() => null); perfCache.at = nowMs; perfCache.v = v; return v; })();
    const shared = { instance: SERVER_INSTANCE, build: BUILD_INFO, bootBeacons: await bootBeaconHealth(), mergesWithoutGreenSuite: MERGE_AUDIT, rejects, joinRefused, funnelWrites, db, uptimeSeconds: Math.round(process.uptime()), startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(), presence: presence.health(), resAfterSent: RES_AFTER_SENT, storage: store.kind, db_tls: tlsMode(process.env), dbPrune: await durablePath('prune', pruneState), dbPruneNote: pruneNote(pruneState), dbBackup: await durablePath('backup', backupState), ipHashWrites, shareViewWrites, joinRefusalWrites, dbSweep: await durablePath('sweep', sweepState), /* #1441 both scheduled paths, each with its own clock */ /* #1438 the database connection's TLS mode, always present and never ambiguous - the mode only, no host, issuer or certificate */ voice: VOICE_ENABLED, voiceTransport: VOICE_TRANSPORT, voiceMinutes: lkMinutes(), voiceMinuteCap: LK_MINUTE_CAP, voiceUsage: { month: lkUsage.month, seconds: Math.round(lkSeconds()), source: lkUsage.source, readAt: lkUsage.readAt }, /* #1510 the only number about a real phone that exists: the median of the sessions' medians over seven days */ clientPerf: clientPerfState, social: SOCIAL, pairVoice: PAIR_VOICE, dmRetentionDays: SOCIAL || dmPurgeState.active ? DM_RETENTION_DAYS : null, dmPurge: SOCIAL || dmPurgeState.active ? dmPurgeState : null, voiceMax: VOICE_MAX, legacyMode: LEGACY_MODE, legacyCollects, keptDayWriteFailed: dayWriteFailed, ...legacyCounter.report() };
    if (!db.ok) {
      return send(res, healthStatus(db), { ok: false, ...shared, unmarkedQaNamed: null, note: 'the database did not answer inside the budget; every field above is served from memory, and unmarkedQaNamed is the only one that needs the database, so it is null rather than guessed' });
    }
    return send(res, healthStatus(db), { ok: true, ...shared, unmarkedQaNamed: store.unmarkedQaNamed ? await store.unmarkedQaNamed() : null });
  }
  return send(res, 404, { error: 'not found' });
}

/* #1424y WHAT HAPPENS TO THE ANSWER WHEN SOMETHING FAILS AFTER IT WAS SENT. The old catch did nothing when headers were already on
   the wire: no response could be sent, so the error vanished - the one case where the client cannot be told is the one case where the
   record has to be kept. It is counted and logged now. And when headers were NOT sent, a send() that itself threw was swallowed by a
   bare catch, so the request ended with no response and no line saying why. Both halves are named. */
let RES_AFTER_SENT = 0;
/* #1424zh the handler lives in ./request-error.js now, built with the real dependencies, so its test drives the same construction
   the server uses instead of a copy with injected free variables. The counter stays here because /api/health carries it. */
const reportRequestError = createRequestErrorReporter({
  send,
  isStorageDown,
  storageMessage: STORAGE_DOWN_MESSAGE,
  onAfterSent: () => { RES_AFTER_SENT++; },
});

function sweepFreezeGames(now) {
  for (const [id, g] of freezeGames) {
    if (g.status === 'waiting' && now - g.created > Freeze.CFG.WAIT_MS) { freezeGames.delete(id); playerFreeze.delete(g.players[0].pid); }
    else if (g.status === 'finished' && now - g.phaseAt > Freeze.CFG.DONE_KEEP_MS) { freezeGames.delete(id); for (const p of g.players) if (p && !p.bot) playerFreeze.delete(p.pid); }
  }
}
function sweepFreeze(now) { sweepFreezeGames(now); for (const g of freezeGames.values()) Freeze.advance(g, now); }
function sweepEcho(now) {
  for (const [id, g] of echoGames) {
    if (g.status === 'waiting' && now - g.created > Echo.WAIT_MS) { echoGames.delete(id); playerEcho.delete(g.players[0].pid); }
    else if (g.status === 'finished' && now - g.phaseAt > Echo.DONE_KEEP_MS) { echoGames.delete(id); for (const p of g.players) if (p && !p.bot) playerEcho.delete(p.pid); }
  }
}
const citySeenAt = new Map();
/* #309 a session key the client carries: <player>:<sid>. It survives a restart because nothing about it lives in this
   process, and a request without a well-formed sid falls back to the player id exactly as before. */
const SESSION_GOALS = ['collect', 'stamp', 'chat', 'city', 'route']; /* #1434 the five keys the client can offer, in one place */
const SID_OF = (req) => { const v = String((req && req.headers && req.headers['x-vagro-session']) || ''); return /^[a-z0-9]{6,24}$/i.test(v) ? v : 'anon'; };
const FUNNEL_RETENTION_DAYS = 30; /* #310 the funnel only needs recent sessions; rows older than this go */
/* #310 one sweeper per cluster, on its own clock, not on a login's. The lock is transaction-scoped so it is released on
   commit or rollback whatever happens, and SET LOCAL only means anything inside that transaction - outside one Postgres
   ignores it, which is how the first version of this both ignored the timeout and could strand the lock. */
let funnelSweepTimer = setInterval(() => { funnelSweep().catch((err) => { sweepState.failures++; sweepState.lastError = dbErrorCode(err); console.error('funnel sweep rejected:', str(err, 'code') || 'no-code', describe(err)); }); }, 3600000); if (funnelSweepTimer.unref) funnelSweepTimer.unref(); /* #310 hourly, off the request path */
async function funnelSweep() {
  let c = null;
  try {
    c = await store.sweepClient(); /* #1440 not `pool`: that name lives inside initPostgres and does not exist out here */
    await c.query('BEGIN');
    const l = await c.query('SELECT pg_try_advisory_xact_lock(730110) AS ok');
    if (l.rows[0] && l.rows[0].ok) {
      await c.query('SET LOCAL statement_timeout = 5000');
      await c.query(`DELETE FROM funnel_sessions WHERE started_at < now() - interval '${FUNNEL_RETENTION_DAYS} days'`);
      await c.query(`DELETE FROM positions WHERE ts < now() - interval '${FUNNEL_RETENTION_DAYS} days'`); /* #344 same retention, same sweep */
      await c.query(`DELETE FROM boot_beacons WHERE at < now() - interval '${FUNNEL_RETENTION_DAYS} days'`); /* #1661 same retention, same sweep: a failed boot is worth knowing about for a month, not for ever */
      /* #598 a session that never got an end - a closed tab whose next open never came - ends at its last ping once it has been
         quiet for half an hour. Same statement as the one funnelInsert runs, so both routes give the same answer. */
      await c.query(`UPDATE funnel_sessions SET ended_at = COALESCE(last_ping_at, started_at) WHERE ended_at IS NULL AND COALESCE(last_ping_at, started_at) < now() - interval '30 minutes'`);
    }
    await c.query('COMMIT');
    sweepState.runs++; sweepState.lastOkAt = new Date().toISOString(); try { await store.recordLastSuccess('sweep', sweepState.lastOkAt, null); } catch { /* as above */ }
  } catch (err) { sweepState.failures++; sweepState.lastError = dbErrorCode(err); console.error('funnel sweep failed (retention and unended sessions wait for the next hour):', str(err, 'code') || 'no-code', describe(err)); try { if (c) await c.query('ROLLBACK'); } catch { /* the release in finally is what matters */ } }
  finally { if (c) { try { c.release(); } catch { /* already released */ } } }
}
const arrivalCity = new Map(); /* #369 what the arrival row currently says for a player: the only honest "first city" test, since the players column is defaulted */ // playerId -> { city, t } of last ping (stage-show host grace is per show city)
async function eventPresence(now) {
  const ids = new Set();
  for (const e of eventsDb.values()) if (!e.cancelled && e.endsAt > now) { ids.add(e.host.id); for (const id of e.dancers.keys()) ids.add(id); for (const id of e.audience) ids.add(id); }
  let rows = [];
  try { rows = await store.activePlayersByIds([...ids]); } // narrow: only show members, never the whole active world
  catch (err) { console.error('event presence lookup failed (counts degrade, shows keep running):', describe(err)); }
  for (const [id, s] of citySeenAt) if (s.t < now - Events.HOST_GRACE_MS * 2) citySeenAt.delete(id);
  return Events.buildPresence(rows, citySeenAt, now, PRESENCE_TTL_MS);
}
/* #1424y presenceCount lives in ./presence.js now. The history is in that file's header: no bound, then a bound and no floor,
   then a floor that counted answers instead of episodes. What stays here is the wiring - what a scan is - so the module is the
   code the server runs and a test can drive it through the same export. */
const presence = createPresence({
  scan: () => store.activeCityCounts(Date.now() - PRESENCE_TTL_MS).then(c => Object.values(c).reduce((a, b) => a + b, 0)),
});


/* #601 the suite must never touch the live database. On 16 Dec a test that inherited DATABASE_URL from the shell booted this
   server against production Postgres and joined four players into it while the gate was running.

   The first attempt at this guard keyed on a VAGRO_SUITE flag, and that was the wrong shape: the only thing that set the flag
   was the gate, which already strips the variable, so the guard protected the path that never needed it and every other way of
   running the suite - npm run check, node --test tests/<file>, any wrapper - walked past it. Production is now identified by
   the dyno instead: this process refuses any database that is not on this machine unless it is running on Heroku, so a test
   context is the default rather than something a caller has to remember to declare. */
function suiteDbRefusal(url) {
  if (!url) return null;
  if (process.env.DYNO) return null; /* the dyno is the only escape, and only Heroku sets DYNO: NODE_ENV=production is a variable a person sets by hand, so it must not open the door */
  const hosts = dbHostsOf(url);
  if (hosts === null) return 'DATABASE_URL is not a URL this server can read';
  const remote = hosts.filter(h => !isLocalHost(h));
  if (!remote.length) return null;
  return 'this is not the production dyno and DATABASE_URL points at ' + remote.join(', ') + ', which is not this machine. Tests and local runs use their own throwaway store; unset DATABASE_URL, point it at localhost, or run on the dyno.';
}

async function main() {
  Events.setBootAt(Date.now());
  { const refusal = suiteDbRefusal(process.env.DATABASE_URL); if (refusal) { console.error('REFUSING: ' + refusal); process.exit(2); } }
  store = process.env.DATABASE_URL ? await initPostgres(process.env.DATABASE_URL) : initJson(DATA_FILE);
  if (store.integrityReport) { /* #20 nightly integrity log: one line, counts only (no names, ids or tokens) */
    const runIntegrity = async () => { try { const r = await store.integrityReport(); const bad = r.negative_points + r.missing_token + r.missing_name + r.verified_without_wallet + (r.unmarked_qa_named || 0) + (r.duplicate_handles || 0); /* #448 an unmarked QA row is a person to every count, so the line says ATTENTION */ console.log('[integrity] ' + (bad ? 'ATTENTION ' : 'ok ') + JSON.stringify(r)); } catch (e) { console.log('[integrity] check failed: ' + describe(e).slice(0, 120)); } };
    setTimeout(runIntegrity, 60 * 1000).unref(); setInterval(runIntegrity, 24 * 60 * 60 * 1000).unref();
  }
  Events.setChangeSink(ch => {
    eventWrite(async () => {
      for (const e of ch.cancelled) await store.saveShow(e);
      if (ch.deleted.length) await store.deleteShows(ch.deleted);
    }).catch(() => { if (ch.deleted.length) { pendingEventDeletes.push(ch.deleted); if (pendingEventDeletes.length > 64) pendingEventDeletes.splice(0, pendingEventDeletes.length - 64); } });
  });
  // retention + recovery cadence while the server keeps running: every sweep retries a dirty state
  // (reconcile re-syncs everything from memory) and applies the 10-minute deletion rule. Deletions
  // normally land at the 10-minute mark via the request-driven sweep sink; this bounds recovery of
  // a failed delete to one sweep interval and covers idle servers with no API traffic.
  const purgeEvery = +process.env.EVENT_PURGE_SWEEP_MS > 0 ? +process.env.EVENT_PURGE_SWEEP_MS : 60000;
  setInterval(() => {
    const nowSweep = Date.now();
    for (const [pid, t] of tracks) if (nowSweep - t.t > 3600000) tracks.delete(pid);
    for (const [pid, e] of pickupSlots) if (!e || e.touched < nowSweep - 3600000) pickupSlots.delete(pid);
    for (const [id, em] of emotes) if (nowSweep - em.t > (EMOTE_MS[em.e] || 4000) + 60000) emotes.delete(id);
    sweepGames(nowSweep); sweepEcho(nowSweep); sweepFreeze(nowSweep); voiceSweep(nowSweep);
    eventWrite(async () => {
      if (eventsDirty || pendingEventDeletes.length) await reconcileEvents();
      const n = await store.purgeShows(Date.now() - Events.LIMITS.keepEndedMs);
      if (n) console.log('events: purged', n, 'show(s) past the 10-minute keep window');
    }).catch(() => {});
  }, purgeEvery).unref();
  { // #1424zh retention for the tables that fill up with instrumentation. Dry run unless PRUNE=1, because a destructive default
    // that turns itself on is how a retention rule becomes an incident. Counts only in the log: no ids, no names.
    if (store.kind === 'postgres') {
      const dryRun = process.env.PRUNE !== '1';
      const prune = async () => {
        /* #1443 THE SNAPSHOT COMES FIRST, AND A DAY WITHOUT ONE IS A DRY RUN. Collecting the counts does not require deleting the
           rows, so a failed snapshot does not stop the sweep - it stops the deleting. Without this, the day someone sets PRUNE=1 a
           broken dump would delete rows while the health field showed `failures: 1` beside rows already gone. Loud, not destructive. */
        let snapOk = false;
        try { const s = await snapshotOnce({ query: store.pruneQuery }); backupState.runs++; backupState.lastOkAt = new Date().toISOString(); backupState.bytes = s.bytes; snapOk = true; try { await store.recordLastSuccess('backup', backupState.lastOkAt, backupState.bytes); } catch { /* the process counter still says it, and the next run tries again */ } }
        catch (e) { backupState.failures++; backupState.lastError = dbErrorCode(e); console.error('snapshot failed, so this sweep counts and deletes nothing:', str(e, 'code') || 'no-code', describe(e).slice(0, 140)); }
        try { await pruneOnce({ query: store.pruneQuery, dryRun: dryRun || !snapOk }); pruneState.runs++; pruneState.lastOkAt = new Date().toISOString(); pruneState.degraded = !snapOk; try { await store.recordLastSuccess('prune', pruneState.lastOkAt, null); } catch { /* as above */ } } /* #1443 degraded says in the place an operator is looking that this run counted without a copy, instead of asking them to correlate dbPrune with dbBackup at 3am */ /* #1440 not `pool`: that name lives inside initPostgres and does not exist out here */
        catch (e) { pruneState.failures++; pruneState.lastError = dbErrorCode(e); console.error('prune failed:', str(e, 'code') || 'no-code', describe(e).slice(0, 140)); }
      };
      setTimeout(prune, 120 * 1000).unref();
      setInterval(prune, +process.env.PRUNE_SWEEP_MS > 0 ? +process.env.PRUNE_SWEEP_MS : 24 * 60 * 60 * 1000).unref();
    }
  }
  { // DM retention: delete messages older than DM_RETENTION_DAYS at boot and then every sweep (DM_PURGE_SWEEP_MS, default 1 h).
    // With SOCIAL off the sweep still runs if dm_messages already exists (after a switch-off), so the expiry promise survives it; a fresh OFF install never creates the table.
    const dmPurge = async () => { try { if (!SOCIAL && !(await store.hasDmTable())) return; dmPurgeState.active = true; const n = await store.purgeDms(dmCutoff()); dmPurgeState.lastOkAt = new Date().toISOString(); dmPurgeState.deleted += n; if (n) console.log('dm: deleted', n, 'message(s) past the', DM_RETENTION_DAYS, 'day retention'); } catch (e) { dmPurgeState.failures++; dmPurgeState.lastError = dbErrorCode(e); console.error('dm purge failed:', dbErrorCode(e), describe(e).slice(0, 200)); } };
    await dmPurge(); setInterval(dmPurge, +process.env.DM_PURGE_SWEEP_MS > 0 ? +process.env.DM_PURGE_SWEEP_MS : 3600000).unref();
  }
  await loadLudo();
  await loadEvents();
  const server = http.createServer(async (req, res) => {
    try { //297 malformed request URLs/Host must receive400, not reject outside the handler and exit the server
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const parts = url.pathname.split('/').filter(Boolean);
      if (req.method === 'POST' && url.pathname === '/ely-rpc') { // same-origin proxy to the fixed X Layer RPC (browser CORS blocks direct calls); passport feature
        if (rpcInflight >= RPC_MAX_INFLIGHT) return send(res, 429, { error: 'rpc busy' });
        rpcInflight++;
        try {
          const chunks = []; let len = 0, tooBig = false;
          for await (const chunk of req) {
            len += chunk.length;
            if (len > RPC_MAX_BODY) { tooBig = true; break; }
            chunks.push(chunk);
          }
          if (tooBig) return send(res, 413, { error: 'body too large' });
          const upstream = await fetch(process.env.ELY_RPC_UPSTREAM || CHAIN.rpc, {
            method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15000),
            headers: { 'Content-Type': 'application/json' }, body: Buffer.concat(chunks),
          }); // fixed upstream only, server holds no keys; redirects are not followed
          if (upstream.status >= 300 && upstream.status < 400) return send(res, 502, { error: 'elysium proxy failed' });
          const parts = []; let n = 0;
          const reader = upstream.body && upstream.body.getReader ? upstream.body.getReader() : null;
          if (!reader) {
            const buf = Buffer.from(await upstream.arrayBuffer());
            if (buf.length > RPC_MAX_BODY) return send(res, 502, { error: 'upstream response too large' });
            res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') || 'application/json' });
            return res.end(buf);
          }
          while (true) {
            const step = await reader.read();
            if (step.done) break;
            n += step.value.byteLength;
            if (n > RPC_MAX_BODY) { await reader.cancel().catch(() => {}); return send(res, 502, { error: 'upstream response too large' }); }
            parts.push(Buffer.from(step.value));
          }
          res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') || 'application/json' });
          return res.end(Buffer.concat(parts));
        } catch { return send(res, 502, { error: 'elysium proxy failed' }); }
        finally { rpcInflight--; }
      }
      /* #399 /s/<id> is the whole share: one page that previews the card for WhatsApp and X, then drops the visitor into
         the city the card was stamped in. /s/<id>.jpg is the stored picture itself, absolute, https, no login, no redirect. */
      if ((req.method === 'GET' || req.method === 'HEAD') && parts[0] === 's' && parts.length === 2) {
        const seg = parts[1];
        const isImg = /\.jpg$/.test(seg);
        const id = (isImg ? seg.slice(0, -4) : seg).replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
        const card = id ? await store.getShareCard(id).catch(() => null) : null;
        if (!card) return isImg ? send(res, 404, { error: 'not found' }) : serveStatic(req, res, '/index.html'); /* a dead link still lands in the game */
        /* #1464 count the open, not the check: GET only (a HEAD is a probe), and the image is counted apart from the page because
           an unfurl in a chat is not a person reading it. WHAT NEITHER NUMBER IS: `page_views` counts requests, so a script
           looping this URL adds a view per request, and `image_views` counts fetches of a year-cached image, so a chat unfurl
           and a person look the same. Both are honest about the thing they measure and neither is a person, and neither is a
           join - a join from a card carries card:<id> in the referrer column. */
        if (req.method === 'GET') store.countShareView(card.id, isImg ? 'image' : 'page').catch(() => {});
        if (isImg) {
          res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': card.jpeg.length, 'Cache-Control': 'public, max-age=31536000, immutable' });
          return res.end(req.method === 'HEAD' ? undefined : card.jpeg);
        }
        const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const cityName = (CITIES.find(c => c[0] === card.city) || [])[1] || card.city;
        const head = card.title || cityName;
        /* #545 the card route carries the card, so a stranger who arrives from a card is attributable the same way an invite
           is. The join writes `card:<id>` into the same referrer column an invite writes `ref:<code>` into, so one funnel query
           reads both and the prefix says which door they came through; the sharer comes from share_cards.player_id in one hop.
           Without this a card arrival was indistinguishable from someone typing the address. */
        const dest = '/play?city=' + encodeURIComponent(card.city)
          + (card.at_slug ? '&at=' + encodeURIComponent(card.at_slug) : '')
          + '&card=' + encodeURIComponent(card.id)
          /* #1566 WHEN THE STAMP HAPPENED, so the landing can say "3 h ago" without a second request. Epoch seconds, not a
             formatted string: the client owns the wording and the reader's clock is the one that matters. */
          + '&stamp=' + Math.floor(new Date(card.created_at).getTime() / 1000); /* #548 the sharer is not passed: share_cards.player_id already resolves it in one hop, and a player id in the invite slot kept a malformed invite shape reachable on any client that sent ref without card */
        const page = '<!doctype html><html lang="en"><head><meta charset="utf-8">'
          + '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
          + '<title>' + esc(head) + ' · Vagro</title>'
          + '<meta name="description" content="' + esc(head) + ' - a stamp in Vagro.">'
          + '<meta property="og:type" content="article">'
          + '<meta property="og:site_name" content="Vagro">'
          + '<meta property="og:title" content="' + esc(head) + '">'
          + '<meta property="og:description" content="Someone stamped this place in Vagro. Tap to walk there.">'
          + '<meta property="og:image" content="https://www.vagro.xyz/s/' + esc(card.id) + '.jpg">'
          + '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
          + '<meta property="og:url" content="https://www.vagro.xyz/s/' + esc(card.id) + '">'
          + '<meta name="twitter:card" content="summary_large_image">'
          + '<meta name="twitter:title" content="' + esc(head) + '">'
          + '<meta name="twitter:description" content="Someone stamped this place in Vagro. Tap to walk there.">'
          + '<meta name="twitter:image" content="https://www.vagro.xyz/s/' + esc(card.id) + '.jpg">'
          + '<style>html,body{margin:0;height:100%;background:#07090b;color:#f1f5f7;font:16px/1.5 system-ui,sans-serif}'
          + 'main{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:18px;padding:24px;box-sizing:border-box;text-align:center}'
          + 'img{max-width:100%;height:auto;border-radius:14px;border:1px solid rgba(255,138,42,.35)}'
          + 'a{display:inline-block;padding:14px 22px;border-radius:12px;background:#ff8a2a;color:#120a02;font-weight:800;text-decoration:none}</style>'
          + '</head><body><main><img src="/s/' + esc(card.id) + '.jpg" alt="' + esc(head) + '" width="1200" height="630">'
          + '<a href="' + esc(dest) + '">Walk there in Vagro</a></main></body></html>';
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' });
        return res.end(req.method === 'HEAD' ? undefined : page);
      }
      if (parts[0] === 'api') return await handleApi(req, res, url, parts);
      if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, url.pathname);
      return send(res, 405, { error: 'method not allowed' });
    } catch (err) {
      const tooBig = reportRequestError(req, res, req.url, err);
      if (tooBig || str(err, 'message') === 'request timeout') res.on('finish', () => req.destroy());
    }
  });
  server.listen(PORT, () => {
    /* #1606 THE PORT LINE IS A CONTRACT, NOT JUST A BANNER. Two test helpers read the boot line to learn the port - they wait for
       "on http://localhost:<port> - storage:" - and the copy change that named the project and its chain dropped the "on", so both
       helpers waited forever and the suite hung instead of failing. A message a program parses is an interface: it can gain words,
       it cannot lose the ones being matched. */
    console.log(`Vagro on X Layer - listening on http://localhost:${server.address().port} - storage: ${store.kind}`);
    /* #1498 the month's minutes are read AT BOOT, not on the first tick: the cap that spends money must be in force from the first
       request a deploy serves. A missing row is a fresh month, not a fresh zero. */
    lkUsageLoad();
  /* #1424zf the dev store accepts every position claim, because there is no SQL to run. Saying so at boot is the difference between
     an honest limitation and a footgun: a person who reads this line knows the movement gate is not in force here, and nobody can
     mistake a green dev run for evidence about the rule. */
  /* #1510 THE BANNER SAID THE OPPOSITE OF THE TRUTH once the dev store implemented the gate, and a boot line that describes a stub
     that no longer exists is the same defect as a counter that cannot fire. What is still true, and worth saying, is that the mirror is
     a mirror: the SQL is authoritative and the numbers it uses come from the same table, but a green dev run is evidence about the
     route, not about the database. */
  /* #1510 A GREEN RUN HAS TO SAY WHAT IT WAS GREEN AGAINST. Every known difference between this server and production is named here, at
     boot, in one block: a dev store that behaves differently from production is a test double that can make a test pass for the wrong
     reason, and announcing the divergence is the cheapest fix there is. A difference that is not on this list is a difference nobody
     knows about, which is the state this block exists to end. */
  if (!process.env.DATABASE_URL) console.log('\n' + '!'.repeat(78) + '\nTHIS SERVER IS NOT PRODUCTION. Known differences, all of them:\n'
    + '  - movement gate: MIRRORED in the JSON dev store, NOT enforced by the database. A route test can drive a refusal here;\n'
    + '    tests/db/accept-position-spec.test.mjs drives the SQL. The mirror is the stricter direction, and it is still not the rule.\n'
    + '  - state: a JSON file (' + DATA_FILE + '), one process. The SQL rule\'s concurrency - two pings racing on the same row - is not exercised.\n'
    + '  - travel: TRAVEL_PRESENCE_MS and TRAVEL_TTL_SECONDS below their production floors are allowed here and logged as such.\n'
    + '  - store methods the dev store does not implement throw instead of answering, so no route can pass on a plausible constant.\n'
    + 'A green run on this server is evidence about a route, never about the rule in production.\n' + '!'.repeat(78));
  });
}

main().catch(err => { console.error('startup failed:', err); process.exit(1); });
