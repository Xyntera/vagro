# What the server holds, and what the client supplies

An inventory, not a plan. Written on 29 December 2026 after finding that the server has no record of which vehicles a player owns -
the vehicle was one instance of a general question, and the general question had never been asked. **Every row below was read from
`server.js` on this commit; where a row says "client", the value arrives in a request body and nothing else contradicts it.**

The rule the table is judged by, for the launchpad decision that is parked and needs the owner's word: anything that can be bought
or minted has to be server-authoritative, because "the client says so" stops being a cheat and becomes a loss.

| State | Authoritative today | Where it comes from | What the server would need, and when |
| --- | --- | --- | --- |
| Points | **server** | awarded only by routes: join 15, collect `ITEMS[item]`, stamp 120, traveller, drop | nothing - the client never sends a number |
| Stamps / passport | **server** | `stamps` table, `claimStampPaid` in one transaction | nothing |
| Streak days (`kept_days`) | **server** | written from accepted goals, never from the client | nothing |
| Collects | **server** | slot issued by the server with a nonce and a cooldown; the client only names the slot | nothing |
| Chat goal | **server** | a chat row the server accepted | nothing |
| Route metres | **server arithmetic, client input** | the server measures between accepted ping points; the points are the client's | nothing beyond the gate (below) |
| Which vehicle you are riding | **client** | `player.pos.veh` copied from the ping body (2857); `speedFor(body.veh)` at 2771 and 2983 | **an ownership record, at the moment a vehicle is acquired** - the acquisition path is in the client and has not been located yet |
| Vehicles owned | **nobody** | there is no purchase route, no garage, no `facts` key for it | same as above: the server would have to learn it when it happens |
| Pilot badge (`facts.flew`) | **client** | set when the ping body says `veh: plane\|heli` and `y >= 10` (2848) - one request awards it | server-side evidence of flight, at the moment of the flight: an accepted point at altitude |
| Landmark visits (`facts.visits`) | **server arithmetic, client input** | counted when an accepted point lands inside the disc (2808) | nothing |
| City | **client input, server-checked** | the body's `city` must be a known id; a change is accepted at any distance by design, because the city bound lives on the paying paths | nothing for the ping; the paying paths already require a recorded point in that city |
| The player's day (`tz`) | **client** | `tz` in the body; the server builds the player's day from it | a stored offset bound to the account at join, changed only by an authenticated route - today a client can move its own day boundary |
| Items / gems | **no such state** | `ITEMS` is a price table, not a bag: a collect pays points immediately and the slot is consumed | nothing - there is nothing to own |
| Currency | **server** | points only; no coins, no gems, no in-game wallet | nothing |
| Chain wallet | **server, signature-verified** | address + `wallet_verified`, set through the verified sign-in | nothing - this one is already the model the rest would follow |
| Badges | **server rules, one client input** | computed from points and facts; the `flew` fact is the client's | see Pilot above |
| Season score | **server** | points-based | nothing |
| Look / cosmetics | **client** | stored as sent | nothing - cosmetic |
| Postcards, chat lines, friends, handles | **server** | the words are the client's by definition; the rows are the server's | nothing |

## The three rows that are not "nothing"

1. **Vehicles owned, and which one you are riding.** The only state in the game with no server-side record at all. Building it starts
   with the client's acquisition path (shop, stage reward, garage UI - not yet located), because that is the moment the fact is born.
2. **The Pilot badge.** One request with `veh: 'plane'` and `y: 10` awards it. Small, and the same shape as the vehicle: the client
   asserts a fact about the world that only the server could check.
3. **The player's day.** `tz` moves the boundary of a streak day, which is the number the retention work reads. Not exploitable for
   anything spendable, and it is the one input that moves a *day* rather than a distance.

## What this is not

Not a proposal to change all of it. Sixteen of the nineteen rows are already the server's, and the ones that are not are three, each
with a named moment at which the server could learn the fact. The reason to write this down now rather than after the launchpad is
that the map is cheap and the answer to "is this server-authoritative" should not have to be re-derived per feature.
