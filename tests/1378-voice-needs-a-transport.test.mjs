/* #1378 a voice join that cannot carry media is a refusal, not a silent no-op.

   There is one media path and it is LiveKit: the WebRTC mesh was removed when it exposed player IP addresses. But the join
   read the transport only to decide which cue to play. So a server reporting anything other than livekit - or a client whose
   /api/voice-ice had not landed yet, which is the common case on a slow phone - marked the player in the room, showed the
   live panel and played "you joined", with no audio in either direction. A player sat in a room nobody could hear while the
   panel said they were in it.

   Two things are held here: the transport is learned through a promise the join can wait on (and asked once, and asked
   again after a failure rather than remembering the failure), and the join refuses before it enters the room. Fails on
   #1377, where the fetch was fire-and-forget and the join never checked. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const braceAt = (from, src = app) => {
  const open = src.indexOf('{', from);
  let depth = 0, i = open;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (!depth) break; }
  }
  return [open, i];
};

/* 1. the transport promise, run for real */
const from = app.indexOf('let _voiceTransportP');
assert.ok(from > 0, 'the transport promise exists');
const fnAt = app.indexOf('function voiceTransport()', from);
assert.ok(fnAt > from, 'voiceTransport exists');
const [, close] = braceAt(fnAt);
const src = app.slice(from, close + 1);

const make = (fetchImpl) => {
  const V = { transport: null, ice: null };
  const fn = new Function('V', 'fetch', src + '\nreturn voiceTransport;')(V, fetchImpl);
  return { V, transport: fn };
};

/* two joins at once ask once */
let calls = 0;
let release;
const gate = new Promise((r) => { release = r; });
const a = make(() => { calls++; return gate.then(() => ({ ok: true, json: async () => ({ transport: 'livekit', iceServers: [] }) })); });
const p1 = a.transport(), p2 = a.transport();
assert.equal(calls, 1, 'two calls share one fetch');
release();
assert.equal(await p1, 'livekit', 'and both resolve to the transport');
assert.equal(await p2, 'livekit');
assert.equal(a.V.transport, 'livekit', 'which is remembered on V');
assert.equal(await a.transport(), 'livekit', 'and a later call does not fetch again');
assert.equal(calls, 1, 'still one fetch');

/* a server that reports something else is reported as such, not guessed */
const b = make(async () => ({ ok: true, json: async () => ({ transport: 'p2p', iceServers: [{ urls: ['stun:x'] }] }) }));
assert.equal(await b.transport(), 'p2p', 'the transport is passed through as the server said it');
assert.deepEqual(b.V.ice, [{ urls: ['stun:x'] }], 'and the ICE list is still kept for the day a mesh path returns');

/* a failed fetch is not remembered as "no transport for this session" */
let tries = 0;
const c = make(async () => { tries++; if (tries === 1) throw new Error('offline'); return { ok: true, json: async () => ({ transport: 'livekit' }) }; });
assert.equal(await c.transport(), null, 'a failed fetch resolves to nothing');
assert.equal(await c.transport(), 'livekit', 'and the next attempt asks again rather than remembering the failure');
assert.equal(tries, 2, 'two attempts, not one');

/* 2. the join refuses before it enters the room */
const joinAt = app.indexOf('async function voiceJoin(');
assert.ok(joinAt > 0, 'the join exists');
const [jOpen, jClose] = braceAt(joinAt);
const join = app.slice(jOpen, jClose + 1);
const wait = join.indexOf('await voiceTransport()');
const on = join.indexOf('V.on = true');
const refuseAt = join.indexOf("transport !== 'livekit'");
assert.ok(wait > 0, 'the join waits for the transport');
assert.ok(refuseAt > 0, 'and refuses when it is not livekit');
assert.ok(on > refuseAt, 'the refusal comes before the player is marked in the room');
assert.ok(wait < on, 'and the wait comes before it too');
assert.match(join, /voiceCleanup\(\); refuse\('Voice is unavailable right now\./, 'the refusal leaves the room and says so');
assert.ok(!/if \(V\.transport !== 'livekit'\) sfxVoice\(true\)/.test(join), 'and no cue claims a join that did not happen');

console.log('1378 voice transport: asked once, asked again after failure, join refuses before entering the room');
