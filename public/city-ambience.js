/* #173 quiet per-city ambience. Original Web Audio synthesis only: no samples, no downloads.
   Coast, river, dense downtown and park each get a different filtered-noise bed.
   The master gain starts at 0 so the caller can fade it in. Fades use setTargetAtTime.
   Randomness is this file's mulberry32. It is not the world placement RNG. */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* Seoul's STYLE height sits inside a comment in cities.js, so height cannot see it.
   The quarter theme still marks Seoul as downtown, and this id is that same fact. */
const DOWNTOWN_IDS = new Set(['seoul']);

/* First match wins, all from fields already on the city def and its STYLE entry.
   1. dense downtown: a tall core (hmin >= 8 or hmax >= 28), a downtown district id, or Seoul
   2. river course, or Amsterdam's canal ring
   3. sea edge (water: north/south/east/west) on a shorter city
   4. park: lower inland cities */
export function cityAmbienceKind(id, def, style) {
  if (!id || id === 'kerala' || !def) return null;
  const hmin = style && style.hmin || 0;
  const hmax = style && style.hmax || 0;
  if (DOWNTOWN_IDS.has(id) || /downtown/i.test(id) || hmin >= 8 || hmax >= 28) return 'downtown';
  if (def.river || def.canalRing) return 'river';
  if (def.water) return 'coast';
  return 'park';
}

/* Brown-ish noise with the loop point blended so the first and last samples match. */
export function writeSeamlessNoise(dst, rand) {
  const len = dst.length;
  let b = 0;
  for (let i = 0; i < len; i++) {
    b = (b + 0.02 * (rand() * 2 - 1)) / 1.02;
    dst[i] = b;
  }
  let mean = 0;
  for (let i = 0; i < len; i++) mean += dst[i];
  mean /= len;
  let peak = 0;
  for (let i = 0; i < len; i++) { dst[i] -= mean; if (Math.abs(dst[i]) > peak) peak = Math.abs(dst[i]); }
  const scale = peak > 1e-8 ? 0.9 / peak : 0;
  for (let i = 0; i < len; i++) dst[i] *= scale;
  const fade = Math.max(2, Math.floor(len * 0.02));
  for (let i = 0; i < fade; i++) {
    const t = (i + 1) / fade;
    const end = len - fade + i;
    dst[end] = dst[end] * (1 - t) + dst[(i + 1) % fade] * t;
  }
  return dst;
}

function noiseBuffer(ac, rand) {
  const len = Math.floor(ac.sampleRate * 4);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  writeSeamlessNoise(buf.getChannelData(0), rand);
  return buf;
}

function layer(ac, dest, rand, type, freq, q, gain, nodes) {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac, rand);
  src.loop = true;
  const f = ac.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(dest);
  src.start();
  nodes.push(src, f, g);
  return g;
}

/* Slow gain wobble. Depth stays under the base so the gain never crosses zero. */
function swell(ac, param, base, depth, hz, nodes) {
  param.value = base;
  const o = ac.createOscillator();
  o.type = 'sine';
  o.frequency.value = hz;
  const d = ac.createGain();
  d.gain.value = depth;
  o.connect(d).connect(param);
  o.start();
  nodes.push(o, d);
}

function drone(ac, dest, freq, gain, nodes) {
  const o = ac.createOscillator();
  o.type = 'sine';
  o.frequency.value = freq;
  const g = ac.createGain();
  g.gain.value = gain;
  o.connect(g).connect(dest);
  o.start();
  nodes.push(o, g);
}

function chirp(ac, dest, rand) {
  const t = ac.currentTime;
  const o = ac.createOscillator();
  const g = ac.createGain();
  const f0 = 1400 + rand() * 1600;
  o.type = 'sine';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(400, f0 * 0.55), t + 0.16);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.018, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.24);
  o.onended = () => { try { o.disconnect(); g.disconnect(); } catch { /* already stopped */ } };
}

/* steady: prefers-reduced-motion. The bed stays, the swell and the chirps do not.
   Layer gains are the whole loudness. The master fades between 0 and 1. */
export function createCityBed(ac, kind, opts) {
  const opt = opts || {};
  const rand = opt.random || mulberry32((Date.now() ^ 0x51A7) >>> 0);
  const steady = !!opt.steady;
  const master = ac.createGain();
  master.gain.setValueAtTime(0, ac.currentTime);
  master.connect(ac.destination);
  const nodes = [];
  const timers = [];
  if (kind === 'coast') {
    const g = layer(ac, master, rand, 'lowpass', 520, 0.7, steady ? 0.011 : 0, nodes);
    if (steady) g.gain.value = 0.011;
    else swell(ac, g.gain, 0.011, 0.004, 0.07, nodes);
  } else if (kind === 'river') {
    const g = layer(ac, master, rand, 'bandpass', 1400, 0.65, steady ? 0.008 : 0, nodes);
    if (steady) g.gain.value = 0.008;
    else swell(ac, g.gain, 0.008, 0.0025, 0.22, nodes);
    layer(ac, master, rand, 'highpass', 2600, 0.5, 0.0025, nodes);
  } else if (kind === 'downtown') {
    layer(ac, master, rand, 'lowpass', 150, 0.6, 0.008, nodes);
    drone(ac, master, 49, 0.0035, nodes);
    drone(ac, master, 73, 0.0028, nodes);
  } else {
    layer(ac, master, rand, 'bandpass', 480, 0.4, 0.006, nodes);
    if (!steady) {
      const arm = () => {
        const id = setTimeout(() => {
          if (ac.state === 'running') chirp(ac, master, rand);
          arm();
        }, 4200 + rand() * 6800);
        if (id.unref) id.unref();
        timers.push(id);
      };
      arm();
    }
  }
  let stopped = false;
  return {
    kind: kind === 'coast' || kind === 'river' || kind === 'downtown' ? kind : 'park',
    gain: master,
    stop() {
      if (stopped) return;
      stopped = true;
      for (const id of timers) clearTimeout(id);
      timers.length = 0;
      const t = ac.currentTime;
      try { master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(0, t, 0.45); } catch { /* context already closed */ }
      const halt = () => {
        try { master.gain.cancelScheduledValues(ac.currentTime); master.gain.setValueAtTime(0, ac.currentTime); } catch { /* already gone */ }
        for (const n of nodes) { try { if (n.stop) n.stop(); } catch { /* already stopped */ } try { n.disconnect(); } catch { /* already disconnected */ } }
        try { master.disconnect(); } catch { /* already disconnected */ }
      };
      const timer = setTimeout(halt, 2000);
      if (timer.unref) timer.unref();
    }
  };
}
