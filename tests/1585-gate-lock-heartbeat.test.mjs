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
/* THE THRESHOLD IS DERIVED FROM THE LONGEST SYNCHRONOUS STEP, NOT CHOSEN. On 1 Jan the suite was measured at 266 s and the
   threshold was 90 s: for the whole time the suite ran, a gate that was alive and working looked gone, and a second gate started
   in that window took the lock. A threshold below the work it is meant to survive does not detect a dead gate, it detects a busy
   one. This pins the number above the measured step so shortening it back is a red test rather than a quiet edit. */
assert.match(gate, /LOCK_STALE_SECONDS="\$\{VAGRO_GATE_LOCK_STALE_SECONDS:-420\}"/,
  'the staleness threshold is above the measured 266 s suite, with headroom');
const stale = Number(gate.match(/LOCK_STALE_SECONDS="\$\{VAGRO_GATE_LOCK_STALE_SECONDS:-(\d+)\}/)[1]);
assert.ok(stale >= 266 + 60, `the threshold (${stale}s) clears the measured 266 s suite by at least a minute of headroom`);
assert.match(gate, /#1585 THE THRESHOLD MUST BE LONGER THAN THE GATE'S LONGEST SYNCHRONOUS STEP/,
  'and the file says why the number is what it is, in the same place as the number');
assert.match(gate, /DO NOT SHORTEN THIS BACK/, 'including the instruction not to shorten it back without a measurement');
assert.match(gate, /longest synchronous step in the same change/, 'and what that measurement has to be of');
/* THE BEAT COMES FROM A PROCESS THE SYNCHRONOUS STEP CANNOT STARVE. A background subshell is a child of the gate, in its process
   group: a timeout or a group signal reaches it and a step that fills the box can take it down with everything else. The beater is
   detached with setsid and stops itself when the gate's token goes or its pid stops answering - so kill -9 (which skips the trap)
   still ends the beat rather than leaving a lock that never goes stale. */
assert.match(gate, /BEAT_TOKEN=\$\(mktemp \/tmp\/vagro-gate\.beat\.XXXXXX\)/, 'the beater is stopped by a token file, not by a signal');
assert.match(gate, /setsid bash -c 'tok="\$1"; lock="\$2"; period="\$3"; pid="\$4"; while \[ -e "\$tok" \] && kill -0 "\$pid"/,
  'the beater runs detached in its own session, and also stops when the gate pid is gone (kill -9 skips the trap)');
assert.match(gate, /start_beater\nbeat_now\n/, 'the beater starts and the first beat is written immediately');
assert.match(gate, /^beat_now\(\) \{ printf '%s %s\\n' "\$\$" "\$\(date \+%s\)" > "\$LOCK" 2>\/dev\/null; \}$/m,
  'the beat is written by a function that both the beater and the gate use, so there is one definition of a beat');
assert.match(gate, /if \[ "\$BEAT_AGE" -le "\$LOCK_STALE_SECONDS" \]; then/, 'a fresh beat refuses');
assert.match(gate, /has not been refreshed for \$\{BEAT_AGE\}s/, 'and a stale one is taken, in its own words');

/* 3. the refusal path for a live gate is unchanged in what it does and says */
assert.match(gate, /echo "BLOCKED: another gate is running in this tree \(pid \$\{HELD:-unknown\}, lock \$LOCK, heartbeat \$\{BEAT_AGE\}s old\)\. One gate at a time/,
  'a live gate is still refused, with the same sentence and one added fact');

/* 4. no process-command-line inspection anywhere in the lock */
assert.ok(!/pgrep|ps -o args|ps -eo/.test(gate), 'the lock never inspects another process command line');

/* 5. the trap clears the beat with the lock */
assert.match(gate, /trap 'stop_beater; rm -f "\$LOCK"' EXIT INT TERM/, 'the holder stops beating and releases the lock on exit');

console.log('1585 gate lock heartbeat: ok');
