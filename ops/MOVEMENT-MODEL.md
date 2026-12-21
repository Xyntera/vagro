# A server-side movement model: the design, and the first slice

Written 2026-12-21. This is a design, not a sprint, and it is written before any code because the thing it replaces is a
sentence that has been true since the game shipped: **the server has no independent knowledge of where a player is.** Every
spatial fact it acts on is a value the client sent. A collect, a stamp, a traveler meet and a drop all compare one
client-asserted number with another client-asserted number, and agree.

## What the server knows today

Read from `server.js`, not from memory of it:

- **`positions`** - one row per player per 5 seconds (`recordPosition`, gated by `NOT EXISTS ... ts > now() - 5 seconds`),
  holding `player_id, ts, city, x, z`. Written from the ping body. Retention 30 days (`FUNNEL_RETENTION_DAYS`).
- **`trackPos`** - an in-memory gate: rejects a step faster than `MAX_SPEED * dt + SPEED_SLACK` (24 units/s plus 12), with
  `dt` capped at 60 s, and resets on a city change. It is called by the ping and by the collect route.
- **Collect** - a per-slot nonce issued by the pickups view, `PICK_RADIUS` 4.5 units from the spot, the speed gate, and rate
  limits (6 a second, 90 a minute). 40 slots a city, each with its own 16-35 s cooldown.
- **The client pings about every 4 seconds** and sends `x`, `z`, `city`, `veh`, `y`.

So the honest summary: there is a speed gate, but it is **per dyno, in memory, and resets on deploy or restart**; and the
position a payout is checked against is the one in that request's body, not one the server kept.

## What a movement model would have to know

1. **A receipt clock.** Already there: the server's own `now()` at the moment the request lands. Not the client's timestamp,
   ever. Everything below is measured against it.
2. **A last accepted point, persisted.** Today it lives in a Map. One restart and every player's history is gone, so a
   restart is the cheapest moment to teleport. The model needs one row per player - `last_x, last_z, last_ts` on `players` -
   updated by the same write that accepts the step.
3. **The surface.** Which points a player could legally be at, per city: the clamp (`S - 5`), the water edges, and
   `roadAsphalt` for vehicles. `cities.js` already computes all three; the model does not need new geometry, it needs to ask
   the existing functions rather than trusting the claim.
4. **The vehicle's speed class.** The ping already sends `veh`. A car at 15 units/s and a supercar are not the same claim,
   and the current single `MAX_SPEED` 24 treats every claim as a supercar.
5. **The edges of the world.** Travel between cities and the taxi are legitimate discontinuities. A model that does not name
   them will flag every real journey as a teleport. They are already recorded as arrivals and sessions, so the edge is
   "a position that follows an accepted travel, within that travel's window".

## What the server owns, and what the client keeps

- **The server owns** the accepted point, its timestamp, the city it was accepted in, and every payout decision. Those are
  facts it writes.
- **The client keeps** the frame-by-frame motion: where the player is between pings, what the camera does, what a vehicle
  does on a slope. That is presentation, and the server must never need it to decide anything. A model that required the
  server to simulate every frame would be a second game, and it would disagree with the first one.
- **Validation without simulating.** The server does not integrate motion; it checks one claim against the last accepted
  point with the elapsed receipt time: `distance <= speed(vehicle) * dt + slack`, plus "is this point on a surface a player
  could stand on". Two comparisons per ping, no physics.

## What happens when the client disagrees with the server

Today: the ping answers `positionAccepted: false` and the game carries on, so a client that is out of step keeps sending
the same rejected point forever and never learns where the server thinks it is. That is the one behaviour a movement model
must not keep, because it turns a disagreement into a silent stalemate.

What it should do instead, in order of cost:

1. **Answer with the accepted point** on a rejection - `{ positionAccepted: false, at: { x, z, city } }` - and let the
   client correct itself. One field on a reply that already exists.
2. **Count it.** `rejects.fast` exists but is in memory and dies with the dyno; a rejection that is not persisted cannot be
   read a week later, which is exactly when the question "is anyone forging position" gets asked.
3. **Do not punish a first offence.** A phone that slept, a tab that was backgrounded, a network that stalled: all produce
   one implausible step and then agreement. The model should snap to the server's point and say nothing to the player. A
   second implausible step inside the same minute is a different fact, and that one is worth a counter, not a ban.

## What it costs per tick

Measured on production, 2026-12-21:

| what | number |
|---|---|
| `positions` rows, all time (since Dec 13) | 8,252 |
| rows in the last 24 hours | 561, across 140 players |
| table size, with indexes | 1.4 MB |
| pings per player per minute | about 15 (one per 4 s) |

At this traffic the whole table is smaller than one image asset, and the per-ping cost of a movement model is one comparison
against the previous accepted point plus, when it changes, one `UPDATE` on the player row. That is the same order as the
writes the ping already does. **The cost is not the reason to hesitate; the reason to hesitate is that it buys cost, not
proof.** The number to watch is not bytes, it is writes per second on `players`: at 140 concurrent players the model is
about 35 updates a second, which is fine; at 10,000 it is 2,500 a second, which is a different design (batched, per-shard).

## Two holes this slice does not close, stated rather than implied

**The sixty-second cap is a free teleport.** `dt` is capped at 60 s, so after a minute of silence the allowance is 1,452 units
against a maximum separation of about 314 in any city. **Not pinging for a minute is therefore a teleport, and this model allows
it on purpose** - a phone that slept, a tab that was backgrounded and a network that stalled all look like that, and refusing
them would break real players to inconvenience a script that can wait. So the honest sentence is: **this stops a fast teleport,
not a teleport.**

**A city change is a cost, not a journey.** It used to be free at any distance, which made `ping {city: A}` then
`collect {city: B, x: spot}` accepted instantly: the city is a field the client chooses. It now has to be at least
`CITY_FLIP_S` (8 seconds) since the last accepted point, so a flip costs time and a script cannot flip per request. **That bounds
the rate of flipping, not the flip.** What the bound buys, exactly: a script can still cross the map, it just cannot do it at
speed, so the only thing that changes is how many hops a farming script makes per hour. The server has no travel route to record a journey from - the city arrives on the ping and
nowhere else - so tying a city change to a recorded arrival needs a server-issued travel token. That token is **the top of the economy backlog rather than a footnote**: it is the only thing
that turns "the server can attest where a player is" from a claim into a fact, and season points are signed to a chain on that
claim. It is also the one
that matters economically: until it exists, the movement gate adds nothing to what a script can already do against `PICK_RADIUS`,
the nonce and the cooldown.

## What it cannot cover, stated plainly

- **A bot that walks at a legal speed to the real coordinates and taps collect.** Indistinguishable from a player, by
  construction: it is doing exactly what a player does. No server-side model can tell them apart without a proof of human
  input, and this game is not going to require one.
- **Multiple accounts.** Each one moves legally.
- **A client that lies about its city.** The model can bound the distance inside a city; it cannot know which city the
  player is physically near. The city is a menu, not a place.
- **Anything about intent.** The model bounds what a claim can be, never why it was made.

**This is a forgery defence, not a cheat defence, and the difference is worth keeping in the file.** A cheat defence would stop
someone playing well or playing a lot; this stops a claim the server can show to be impossible. Do not soften the sentence above
when someone later reads this plan and expects it to make play unfakeable.

So the model's honest promise is narrow and worth stating in exactly these words: **it makes every payout depend on a point the
server kept rather than one the request carried, and it stops a fast teleport - not a teleport.** It does not make play
unfakeable and it should never be described as if it did. (This paragraph said "removes the free teleport" until 2026-12-21,
twenty-five lines below the section that says the opposite; the second reader caught the contradiction, which is why both now say
the same thing.)

## The first slice, named

**One position authority, for paying paths only.** Concretely:

1. Add `last_x`, `last_z`, `last_ts`, `last_city` to `players`, written by the ping when a step is accepted.
2. Make `trackPos` read and write those columns instead of the in-memory Map, so a restart is no longer a reset.
3. Make the four paying paths - collect, stamp, traveler, drop - check the distance from **the stored point**, not from
   `body.x/body.z`. A request that carries coordinates still sends them; they are compared, not trusted.
4. Name the travel edges so a legitimate city change is not a rejection.

That is one migration, one statement, the ping and the collect, and the client's snap. It touches no reward value, no price and
no on-chain anything, and it reverts in one commit.

**As built (#780):** `players.last_x/last_z/last_ts/last_city`, `store.acceptPosition` (one statement, the database's own clock),
the ping and the collect asking it, the refusal carrying the server's point and the client snapping to it, the city and the
`positions` row written only after the accept, and the JS arithmetic deleted so the rule exists once. **The stamp, the traveller
and the drop are not covered** - the drop already sits behind the accept, and the stamp and the traveller send no coordinates at
all, so pointing them at the stored point is a client change plus a route change, twice. That is 1b, and it is re-planned after
the city ordering above rather than before it.

## What would make the rest worth building

The second slice - the walkable surface and per-vehicle speeds - is only worth building if the first one shows a gap in the
data: rejected steps, `too-fast` counts, or a payout whose stored point disagrees with the claim. Those counters already
exist (`rejects.fast`, `rejects.near`, `rejects.ping`). Read them for a week before designing the surface test. If they are
zero, the model's first slice is enough for this traffic and the rest is speculation.

## Not designed here: the second dyno

Written down rather than built, because it becomes urgent the day traffic arrives and a speculative build now would be the wrong
shape. `pickupSlots`, `tracks`, `pvClaims`, `cityBalls`, `arrivalCity`, `lmInside` and the `rejects` counters are all per-process
Maps. On one dyno that is fine. On two:

- each dyno issues its own set of pickup slots, so a player's slot 7 is a different item on each - the nonce, the cooldown and the
  payout would disagree with themselves between requests;
- `arrivalCity` would be empty on the dyno that did not see the ping, so the traveller and the stamp would refuse a player who is
  standing where they say;
- `tracks` would be two views of the same player, so the presence cache and the speed gate would each see half the truth.

Three options, none of them chosen: **sticky sessions** (cheapest, breaks on a dyno restart), **a shared store** (Redis or a table;
correct, and it puts a network round trip inside paths that are currently in-memory), or **a deliberate single-dyno constraint**
(honest, and it caps the game at whatever one process can serve). The choice belongs with whoever first needs two dynos, and it
should be made with traffic in hand rather than guessed at now.
