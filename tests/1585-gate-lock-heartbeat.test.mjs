/* #1585 THE GATE LOCK DECIDES STALENESS BY A HEARTBEAT, NOT BY A PID.
   On 1 Jan a gate was killed with -9, which skips its EXIT trap, so its lock survived; the lock was then deleted by hand and a
   second gate started beside a live one. Nothing was pushed, but the shape of that failure is the bad one: a green line from a tree
   that is not the tree being merged.
   PROVEN ON THE REAL GATE, not in this file: with a live gate holding the lock the second run refused with the same sentence as
   before ("another gate is running in this tree (pid N, ..., heartbeat 1s old)"); the holder was killed with -9 and the next run
   took the lock itself ("has not been refreshed for 14s (holder pid N), so that gate is gone: taking it") - no hand deletion.
   AND NO PROCESS-COMMAND-LINE INSPECTION: a first attempt matched live gate processes by their arguments and blocked the gate
   against a shell wrapper that merely named the file, twice. A check that fails closed on the tooling is a check people delete. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const gate = readFileSync(new URL('../ops/deploy/deploy-pr.sh', import.meta.url), 'utf8');

/* 1. taking the lock is atomic, so a lock a concurrent run just cleared cannot be silently recreated */
assert.match(gate, /take_lock\(\) \{ \( set -o noclobber; printf '%s %s\\n' "\$\$" "\$\(date \+%s\)" > "\$LOCK" \) 2>\/dev\/null; \}/,
  'the lock is taken with a noclobber redirect, so exactly one process can create it');
assert.match(gate, /take_lock \|\| \{ echo "BLOCKED: the gate lock was recreated while this run was clearing it/,
  'and a lock recreated in the same moment is refused rather than taken');

/* 2. the holder beats, and staleness is the age of that beat */
assert.match(gate, /LOCK_BEAT_SECONDS="\$\{VAGRO_GATE_LOCK_BEAT_SECONDS:-30\}"/, 'the heartbeat has a period');
assert.match(gate, /LOCK_STALE_SECONDS="\$\{VAGRO_GATE_LOCK_STALE_SECONDS:-90\}"/, 'and a staleness threshold');
assert.match(gate, /\( while :; do sleep "\$LOCK_BEAT_SECONDS"; printf '%s %s\\n' "\$\$" "\$\(date \+%s\)" > "\$LOCK" 2>\/dev\/null \|\| exit 0; done \) &/,
  'the holder rewrites the lock timestamp on a timer');
assert.match(gate, /if \[ "\$BEAT_AGE" -le "\$LOCK_STALE_SECONDS" \]; then/, 'a fresh beat refuses');
assert.match(gate, /has not been refreshed for \$\{BEAT_AGE\}s/, 'and a stale one is taken, in its own words');

/* 3. the refusal path for a live gate is unchanged in what it does and says */
assert.match(gate, /echo "BLOCKED: another gate is running in this tree \(pid \$\{HELD:-unknown\}, lock \$LOCK, heartbeat \$\{BEAT_AGE\}s old\)\. One gate at a time/,
  'a live gate is still refused, with the same sentence and one added fact');

/* 4. no process-command-line inspection anywhere in the lock */
assert.ok(!/pgrep|ps -o args|ps -eo/.test(gate), 'the lock never inspects another process command line');

/* 5. the trap clears the beat with the lock */
assert.match(gate, /trap 'kill "\$LOCK_BEAT_PID" 2>\/dev\/null; rm -f "\$LOCK"' EXIT INT TERM/, 'the holder stops beating and releases the lock on exit');

console.log('1585 gate lock heartbeat: ok');
