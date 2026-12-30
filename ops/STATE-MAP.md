# What the server holds, and what the client supplies

An inventory, not a plan. Written on 29 December 2026 after finding that the server has no record of which vehicles a player owns -
the vehicle was one instance of a general question, and the general question had never been asked. **Every row was read from
`server.js` on this commit.**

## THE RULE THAT SITS ABOVE THE THREE CLASSES

**The server cannot prove a player was anywhere.** Position is entirely client-asserted, and the movement gate only bounds how fast
it can change between two claims - it never checks that a claim is true. So every fact derived from position - `flew`, `visits`,
travelled, reached - is derived from a JSON field, and no number of extra columns changes that. A column holding `y` in front of a
client's `y` is the same word with a receipt attached.

> **Position-derived facts are (b) by nature and can never become (c). They may gate cosmetics and nothing else. Nothing of value may
> be gated on a position-derived fact, ever - no token, no allocation, no passport NFT, no launchpad claim - because the input is a
> JSON field.**

Two places in this tree already know it, and only one of them says so:

- **badges 2, 3 and 4** (Wayfarer 100 points, Voyager 500, Legend 1000). They are gated on points, and points are server-awarded -
  but the largest single award is the route goal, which is measured from client positions. **So they are position-derived at one
  remove, and the checkpoint comment at `server.js:3056` says so about the same number: the server cannot prove the player earned
  it.** They are cosmetics and they may stay cosmetics; the rule is what stops them becoming anything else;
- **the Pilot badge** (`facts.flew`, set at `server.js:2848` from the ping body, read by `BADGE_DEFS[4]` - the array is
  `[Season 1 Founder, Wayfarer, Voyager, Legend, Pilot]`, so the Pilot definition is index 4 and an earlier version of this document
  said 5, which is `undefined` - attested on chain at `POST /api/players/:id/badges/attest`). Soulbound in the contract, no market,
  nothing in the tree reads badges back, so today it is an embarrassment rather than a loss, and this rule is what keeps it that way.

**`flew` will never be (c), and that is the end state, not a backlog item.** Every altitude the server has came from a body, so there
is no check to add that is not the same word with a receipt. The Pilot badge is a cosmetic claim, it stays one, and any future feature
that reads a badge is reading a claim the server cannot check. Do not try to close `flew` and call it progress;
- **the season checkpoint** (`server.js:3056`), whose comment already says the server cannot prove the player earned the number it
  signs. Same shape, one file over, and nothing stopped it being repeated because the sentence lived in a code path rather than in a
  rule.

**Three classes, and the middle one is the reason this document exists:**

- **(a) the client holds it** - the server has no record at all;
- **(b) the server holds it, the client asserts it, nothing checks it** - it looks authoritative to the next feature that reads it,
  and it is not;
- **(c) the server holds it and checks it.**

> A record that looks authoritative and is not is worse than no record.

The launchpad is parked and needs the owner's word. This is why the map is worth writing before it: anything a launchpad can touch
has to be (c), because once something can be bought or minted, "the client says so" stops being a cheat and becomes a loss.

| State | Holds it | Client can assert it | Checked | What the server would need, and when |
| --- | --- | --- | --- | --- |
| Points | server | no | **yes** - awarded only by routes: join 15, collect `ITEMS[item]`, stamp 120, traveller, drop | nothing |
| Stamps / passport | server | the city name | **yes** - must be a known city and the player must be recorded there inside the window | nothing |
| Streak days (`kept_days`) | server | no | **yes** - written from accepted goals only | nothing |
| Collects | server | the slot id | **yes** - server-issued nonce, cooldown, and the pickup radius | nothing |
| Chat goal | server | the words | **yes** - a row the server accepted | nothing |
| Route metres | server | the coordinates | **yes** - bounded by the movement gate since #982 | nothing |
| City | server | the city id | **partly** - known-id check; a change is accepted at any distance by design, the city bound lives on the paying paths | nothing for the ping |
| Landmark visits (`facts.visits`) | server | the coordinates | **yes** - counted from accepted points | nothing |
| Which vehicle you are riding (`pos.veh`) | server | **yes, the body** | **no** | the vehicle, from an owned list, at the moment it is mounted |
| Pilot badge (`facts.flew`) | server | **yes, the body** | **no** | server-side evidence of flight, at the moment of the flight |
| The player's day (`tz`) | server | **yes, the body, ONCE** | **no** | recorded at join and never changed since #1503; a ping that claims a different offset is ignored, so the boundary cannot move |
| Vehicles owned | **nobody** | - | - | the acquisition path in the client, which has not been located; the server would learn it when a vehicle is acquired |
| Items / gems | **no such state** | - | - | nothing to own: `ITEMS` is a price table and a collect pays points immediately |
| Currency | server | no | **yes** - points only, no coins, no gems, no in-game wallet | nothing |
| Chain wallet | server | the address | **yes** - signature-verified before it is stored | nothing; this is the model the rest would follow |
| Badges (2, 3, 4) | server | no | **yes** - computed from points | nothing |
| Season score | server | no | **yes** - points-based | nothing |
| Look / cosmetics | server | **yes, the body** | **partly** - `cleanLook` bounds every key to `LOOK_MAX` and drops unknown keys, which is a known shape with any value, the same bound the City row calls partly | nothing |
| Postcards, chat lines, friends, handles | server | the words by definition | **yes** - rate limits, ownership checks, handle rules | nothing |

## The (b) rows, called out - this is the list that will silently become load-bearing

Each of these is DRIVEN, not just read: `facts.flew` by `tests/pilot-badge.test.mjs`, `tz` by
`tests/1496-a-timezone-change-is-refused.test.mjs`, `pos.veh` by `tests/1528-the-speed-class-is-the-bodys.test.mjs`. A drive goes
red the day its row is closed - that is the point, and the red is the record that closing it was deliberate. `tests/1494`
checks that every drive named here exists.

1. **`facts.flew` - the Pilot badge, and it does not stop at a badge.** One ping with `veh: 'plane'` (or `heli`) and `y: 10` sets a
   permanent fact, with no ownership behind it and nothing checking it. `BADGE_DEFS[4]` reads that fact, and the badge path is
   attested on chain (`badgeAttestor`), so a single request is the input to a mintable artifact. Nothing else in the game reads it
   today - the client shows a toast from its own state at `public/app.js:4399`, not from the fact.
2. **`pos.veh` - the speed class the movement gate enforces.** Written from the ping body and read by `speedFor(body.veh)` at the
   ping and the collect. Since #982 a missing or unknown vehicle is walking, which bounds the damage, but a client that names a
   supercar it does not own is still judged at 24 m/s.
3. **The city a player is in - REFUSED ON THE PING SINCE #1507, AND THAT IS A TEMPORARY REGRESSION.** A ping naming a city other than
   the stored one used to be accepted at any distance and reset the movement anchor with it: one request from Kerala to
   `{city:'tokyo', x:0, z:0}` defeated the whole movement gate and paid the `travelled` and `city` funnel steps. The ping now refuses
   it. **There is no route that changes a city today** - the travel token this map names as the intended item does not exist - so a
   player who travels keeps their old city until that route is built. Recorded here so it is found as a known trade rather than
   discovered by someone who cannot leave Kerala.
4. **`tz` - the day boundary.** Not spendable. It used to be the one (b) row that moves a *day*: the client sent an offset on every
   ping and the streak the retention work reads was cut by it, so two days could be banked 61 seconds apart and a skipped one repaired.
   Since #1503 the offset is recorded once at join and never changes: with a fixed offset `dayOf(t + o)` steps exactly 24 hours apart,
   so at most one streak day is reachable per 24 real hours whatever offset the client picked. What the client still chooses is WHERE
   the boundary falls, once, and that is a choice every daily reset in the industry offers.

## The (a) row

**Vehicles owned.** There is no purchase route, no garage and no `facts` key. `player.pos.veh` records what a client says it is riding
right now; nothing anywhere records what it may ride. Building that starts with the client's acquisition path, because that is the
moment the fact is born.

## What this is not

Not a proposal to change all of it. **Of the nineteen rows: twelve are checked by the server (c), two are partly checked (the city, whose
id is validated and whose changes are deliberately unbounded on the ping, and the look, whose shape is bounded and whose values are
not), three are (b), one is (a), and one is no state at all (items - a collect pays points immediately and there is nothing to own).**
Twelve plus two plus three plus one plus one is nineteen, and the reader should not have to do that sum.
Each has a named moment at which the server could learn the fact. The point of writing it down is that "is this server-authoritative"
should not have to be re-derived per feature - and that the (b) list is short enough to close.
