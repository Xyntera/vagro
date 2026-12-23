# tests/

One file per property. The name says what is being protected, not which ticket asked for it.

## A source pin may name exactly one thing

A "source pin" is a test that reads `server.js` (or another file) and asserts on its text, because the behaviour cannot be driven
without a database, a timer, or a browser. They are cheap and they have a failure mode worth stating:

> **A source pin may name exactly one thing; anything it includes for context is what will change.**

Three pins went red on 23 December 2026 for the same reason, and none of them was wrong about the thing it cared about:

- a health-field pin included the field's **position** in the object, so inserting another field broke it;
- a prune-timer pin included the `dryRun` **expression**, which belonged to a different test;
- a status-counter pin included the literal **`200`**, which became computed when `/api/health` learned to answer 503.

The difference between a fixed pin and a good one is **ownership**: all three pinned something the test did not own. Syntax cannot
tell them apart — two lint rules were prototyped and neither worked — so this is a sentence rather than a check.

One narrow rule does work and lives in `1451zh-a-source-pin-may-name-one-thing.test.mjs`: **no source pin may assert a literal
HTTP status inside a `send(res, …)` call.** Pin the payload, or the decision that produces the status, not the number.

## Two other conventions that cost us time

- **A check that supplies the shape it is testing cannot fail on the shape being absent.** A stub that returns the object you expect
  proves the stub. Drive the shipped function, or feed the check a red case through the same code path.
- **A judge must be able to fail.** If a test cannot be made red by breaking the thing it names, say in its header what it does not
  cover, in the file, where the next person reads it.
