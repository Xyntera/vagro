// Test-only fake clock for a spawned server.js (#157). Spawn the server with
// `--import <this file>` and FAKE_CLOCK_FILE pointing at a file holding an
// offset in ms: every Date.now() / new Date() in that server process then
// reads the offset, so a test can jump time forward without waiting in real
// time. The test advances the clock by rewriting the file; no restart, and
// no production code reads this file. Needs node >= 20.6 (--import).
import fs from 'node:fs';
const file = process.env.FAKE_CLOCK_FILE || '';
function offset() {
  if (!file) return 0;
  try { const n = Number(fs.readFileSync(file, 'utf8').trim()); return Number.isFinite(n) ? n : 0; } catch { return 0; }
}
const RealDate = Date;
class FakeDate extends RealDate {
  constructor(...args) { super(...(args.length ? args : [RealDate.now() + offset()])); }
  static now() { return RealDate.now() + offset(); }
}
globalThis.Date = FakeDate;
