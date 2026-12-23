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

**A lint for this cannot work, and three attempts proved it.** The third tried to catch the one pin that actually broke — a payload
pin that included the literal `200` in front of `send(res, …)` — and it flagged **ten legitimate pins** in the same suite (`1375`,
`1385`, `1388`, `1406`, `1412`, `1413`, `1433zh`), each asserting a *route's refusal status* (`429`, `422`, `409`, `404`, `400`,
`500`) and each exactly the thing that test exists to protect. The difference is ownership, not syntax: one pins a number it chose,
the other pinned a number that was context. Nothing in the text says which is which, which is why the reviewer's two prototypes
failed as well and why this is a sentence rather than a check.

So: **pin the payload, or the decision that produces the status, not a number you did not choose.**

Two earlier attempts, recorded so nobody rebuilds them: a rule on `send(res, <3 digits>` missed the real pin because a source pin is
a **regex literal** and writes `send\\(res,`; and a version that handled the escaping still missed it, because the real status was
the alternation `(200|healthStatus\\(db\\))`.

**Fixtures come from the artifact.** A fixture retyped from the real line can be retyped wrong — the third attempt's "exact pre-#865
pin" had the alternation quietly dropped, and the rule only appeared to work because of the edit. Read fixtures with
`git show <sha>:<path>`, never by typing them again.

## Two other conventions that cost us time

- **A check that supplies the shape it is testing cannot fail on the shape being absent.** A stub that returns the object you expect
  proves the stub. Drive the shipped function, or feed the check a red case through the same code path.
- **A judge must be able to fail.** If a test cannot be made red by breaking the thing it names, say in its header what it does not
  cover, in the file, where the next person reads it.
