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

## A red check asserts its own mutation first (29 Dec 2026)

A test that goes red proves something only when the edit that was supposed to break it actually applied. Twice on 29 December an
edit did not land - a comment claiming a fix sat next to code that did not do it - and both times the "red" was read as evidence of
coverage. So:

> **Every red check asserts its own mutation first, and the assertion is on the effect rather than the text.**

The guard is the first assertion in the file and it names the write: *did the thing I broke actually happen?* `collect: 1` is not
applied until a test that expects five collects to keep the day actually fails. A pin on a string is not the effect; a test that
reads the store, the row or the reply after the mutation is.

`tests/positions-table.test.mjs` is the shape: it asserts the data file changed at all before it asserts what is in it, so a dev
store that silently drops the write fails on the guard rather than passing on an untouched file.

**The commit says the red was re-run with that guard** - which mutation, which assertion fired, in the message, not only in the PR.

## A rule change needs a sweep for tests that asserted the old rule (29 Dec 2026)

Changing a rule changes what the tests around it mean, and the tests that break are not the ones you edited - they are the ones whose
subject changed somewhere else. On 29 December, making a script-shaped join a test account turned two tests into defenders of the old
rule in one gate: `tests/founder-test-players` asserted a headless user agent is an ordinary player who takes the next number, and
`tests/1485` recorded `marked: false` for a join carrying Node's default `undici` agent. Both were correct when written.

> **A rule change needs a sweep for tests that asserted the old rule, not just for code that implemented it - and a hand-run of the
> relevant test cannot find them, because the ones that break are the ones whose shape changed somewhere else. Only the full suite
> finds those.**

The builder had run the founder test by hand and it passed; it failed in the gate, on a rule change made in another file. So the
sweep is the gate, not the grep, and a green hand-run is not evidence about the class.

## The one shape behind most of a day's bugs (29 Dec 2026)

Nearly every defect closed on 29 December was one thing:

> **A claim produced by something other than the thing it describes.**

The specificity assertion that computed its own inputs; the `GOAL_DAY` mirror comparing two copies of one list; a vacuous third
assertion; the dev store's `claimStampPaid` returning `first: false` so no route test could ever see a stamp; two dates that agreed
only because the fixture padded them; a red check whose mutation silently did not apply; `tests/1424ze` pinning the supercar default as
a requirement; a 40 m probe that could not separate two defaults; `mergesWithoutGreenSuite` counting the billing failure instead of the
risk; `tzChanges`, which could never fire; and three tests defending rules that had changed.

Three fixes, and they are what this file is for:

> **Assert the effect, not the spelling** - supply a client value and observe what the server stored.
> **Read the bytes, not the summary** - the summary layer is where every one of these lived.
> **A number that cannot fail is not evidence** - check the instrument could have said no before you believe it said yes.

## A test asserts what the system should DO, never what it currently DOES (29 Dec 2026)

`tests/1424ze` required `speedFor('nonsense') === 24` and `speedFor(null) === 24`. Those numbers were read off the implementation, not
off a requirement, and they were **written down as things that must be true**. The default they defended was the hole: a missing
vehicle was judged at the supercar class, so a script with no vehicle field at all could buy the 400 m route goal in about seventeen
seconds. **An absent test leaves a behaviour undefended; a pinned test defends it** - anyone who found the default and thought it
wrong would have gone red and concluded they were wrong. The suite was not blind to the hole, it was holding it open.

> **When a test's expected value was read off the implementation rather than off the requirement, it is a photograph of the bug.**

**The practical test: if you cannot say why this number is right in a sentence that does not mention the code, the number is not a
requirement.** `speedFor('supercar') === 24` survives that sentence - a supercar is faster than a bicycle. `speedFor(null) === 24`
does not: there is no reason a player who has not said what they are riding should be judged at the fastest class in the game.

This is the same family as the two rules above it. A pin that names something the test does not own, a red check that does not assert
its own mutation, and a value copied from the code: all three are tests that report success while measuring nothing, and all three
have cost a day.

## Two other conventions that cost us time

- **A check that supplies the shape it is testing cannot fail on the shape being absent.** A stub that returns the object you expect
  proves the stub. Drive the shipped function, or feed the check a red case through the same code path.
- **A judge must be able to fail.** If a test cannot be made red by breaking the thing it names, say in its header what it does not
  cover, in the file, where the next person reads it.

## A check with a clear failure message gets reused by accident (23 Dec 2026)

Two gate runs in one tree is not a thing a person should have to remember not to do. It happened, and **the check that caught it was
the dirty-tree check, which blocked because the release contained more than the commit it named - a reason it was not built for.** It
was right for the wrong reason, and it was the only thing that noticed. That is worth keeping: a check with a clear message gets
reused outside its design, and that is a feature. Do not narrow it later to "only the files I expect".

The gate now takes a lock (`/tmp/vagro-gate.lock`, pid inside) and refuses a second run in its own words. **One gate at a time is a
rule that is enforced rather than remembered.**

## An enumeration is only as good as its scope (23 Dec 2026)

`tests/1460a` greps `tests/`, `ops/` and `dev/` for git invocations and requires every hit to be either run against the absence case or
exempted with a reason. The first version of that grep did not walk `dev/` and did not know `spawnSync('git'`, and `dev/check.mjs`
sat outside its scope using exactly that call. **The scope is where the next failure lives**, so the grep has to be broad enough that
its own blind spots are visible, and every exemption has to name why it is safe - *"the block is one step later, in liveness.sh:57"*
is an exemption; a filename with no reason is a hole with paperwork.

## Known limits of two relaxed pins (23 Dec 2026)

The pin lint could not be built - ten legitimate pins died on it - and the corollary of that lesson is that a nearly-right regex
with a written limit beats a third attempt. Two pins were relaxed on 23 Dec and their residual couplings are recorded here rather
than fixed:

- **`tests/1449zh`, "the shared body carries the probe"** now asserts `/const shared = \{[^}]*\bdb,/`. It needs a comma after `db`,
  so `db` as the final key with no trailing comma would go red; and `[^}]*` stops at a nested object literal, so an inline
  `build: { ... }` written *before* `db` would go red. Neither is reachable in the current body, and the second is the exact shape
  that broke the previous version of this pin - which is why it is written down instead of chased with a cleverer regex.
- **A pin that names punctuation fails when the punctuation changes for a good reason.** `tests/join-refusals-recorded` required the
  exact `.catch(() => {})` shape on both refusal paths, so adding the counters that exist to make a failed write distinguishable from
  a quiet table turned it red. It now requires both counters on both paths - the property, not the punctuation. Same lesson as the
  `1449zh` pin above, twice in one day, and both times the suite caught it rather than a person.
- **`tests/1424zh`'s guarded-reader rule** is a parse, not a type system: it reads the source for direct property access on an
  error-shaped name. It caught a real one on 23 Dec (`build-info.js` read `e.code` inside the path that reports a missing
  manifest), and it would not catch an access through an alias.

## The gate's time budget is a number, and no test can tell a measured raise from an unmeasured one (29 Dec 2026)

`SUITE_TIMEOUT` in `ops/deploy/deploy-pr.sh` moved from 180 s to 360 s on 29 Dec, and the honest limit belongs here rather than in
a comment that reads like a guard: **no test can distinguish a raise that was measured from one that was not.** `tests/469` asserts
the number, that both timed passes run through it, that each prints its own duration and limit, that one line prints the gate total,
and that the limit says `(default)` or `(env)`. A raise with the literal in `469` edited to match is green, and so is a raise made
because a run was slow rather than because the suite grew.

What makes a raise reviewable is the output, not the assertion: every gate run prints `slow=Ns limit=Ns (default)`,
`suite=Ns limit=Ns (default)` and `gate total: slow=Ns + suite=Ns = Ns`, so the next increase is visible in the line it produces.
180 s was calibrated on 2026-12-14 against a suite whose route tests teleported the player; once the dev store ran the movement gate
those tests had to walk and the suite took about 215 s, which blocked a 928/928 green tree at `exit=124 VERDICT=NO-LINE`. That is the
kind of raise this section exists to keep legible: a budget re-derived because the suite got slower for a good reason, never a timeout
raised because it was hit.
