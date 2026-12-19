# Sound in Vagro: what plays, and what is deliberately silent

Written for the #198 sound pass and refreshed for the Dec 19 pass (#1325-#1349), where ten cues were added and refusals were
consolidated behind one helper. The refusal class is **not** closed - see "What is deliberately silent" below. Every sound is synthesised in the browser with the Web Audio API. There are no
audio files, no samples and no downloads: the whole pass adds 0 bytes of media to the page, which is why it does not
touch the cold-start cost in #188.

## The two switches, and the volume

| Control | Where | What it does |
| --- | --- | --- |
| Sound | Settings, and the Sound button in the menu | `state.muted`. Off silences every cue below. Saved on the device. |
| Volume | Settings, Low / Mid / Full | One gain on the shared output bus, so it scales every world sound at once. Starts on Full, so the setting never made the game quieter for anyone who did not ask. |
| Low data | Settings | Every cue checks `lowData()` and stays silent. The cues are synthesised, so this is a choice about attention and battery, not about bytes. |
| Reduced motion | device setting | The city bed and some visual flourishes stay off; the cues still play. |

The Volume gain sits between the master bus and the speakers. A clip taps the bus itself, before the volume, so a
recorded clip keeps its full level even when the player has turned the game down.

Outside the world's sound, on purpose: voice calls have their own per-person volume (100 / 65 / 35, plus distance
falloff), and the Freeze mini-game has its own audio context and its own sound switch. The Volume row does not
reach either.

## What plays, and when

| Moment | Cue | Code |
| --- | --- | --- |
| Any button on screen | short soft tick, at most one every 50 ms | `sfxTick` |
| Walking, running | filtered noise tick, bright on asphalt, soft on ground | `footstep` |
| Picking up an item | pentatonic step that climbs with each pickup inside 2.5 s, sparkle on valuable items | #93 |
| Stamping a landmark | low thump then a rising two-note ping | `sfxStamp` |
| Mounting or leaving a vehicle | clunk and rising chirp on, falling blip off | `sfxMount` |
| Driving anything | engine hum, pitch follows speed, base pitch per vehicle | `engineSound` |
| Horn | two-note chirp, different for bike and car | `chime` |
| Taxi: hailing, cab arrived, hopping in, ride ends | chirp, double beep, door clunk, soft chime | `sfxTaxi` |
| Emotes | one short cue per emote, seven kinds | `sfxEmote` |
| Football kick and goal | soft thud on the kick, four-note cheer on a goal | `sfxThud`, `chime` |
| Sending a chat line or a message | soft outgoing blip | `sfxSend` |
| Leaving a postcard | the same send blip | `sfxSend` |
| Joining voice, leaving voice | two-note rise, the same shape falling | `sfxVoice` |
| Rain starting | low rolling rumble, then the rain bed | `sfxThunder`, `rainSound` |
| Recording a clip, stopping it | camera click, softer click on stop | `sfxShutter` |
| Crossing to another city | low hum for air and road, water noise for sea | `transitSound` |
| Every city | a quiet synth pad and a slow note loop; scale and tempo come from the city name | `musicTick` |
| Standing still in a city | soft wind and water hiss, off by default | `createCityBed` |
| A daily goal completing | two notes rising; three when it was the last goal of the day | `sfxGoal` (#1325) |
| All of today's goals done | three notes rising, on the closing line | `sfxGoal(true)` (#1325) |
| Picking up an item (Dec 19) | two short triangle notes, a few cents of pitch spread per pickup | `sfxPickup` (#1326) |
| The world poll going stale, and coming back | falling pair when it goes, rising pair when it returns | `sfxNet` (#1327) |
| A refusal (a failed save, an expired invite, "Land first", a car that is not in a car) | one short low note, the same note wherever it is wired | `sfxNo` (#1328, #1334, #1336) |
| The server forgetting or not reachable ("progress will not save") | three low notes that sag | `sfxSaveLost` (#1329) |
| A returning player's welcome line | two warm notes rising, once per session | `sfxReturn` (#1330, re-pitched in #1333) |
| Finishing a trail | four notes climbing, once per trail ever | `sfxTrail` (#1331, frequency fixed in #1339) |
| Meeting every little traveler in the world | the same figure as a finished trail: same kind of event | `sfxTrail` (#1337) |
| Saving a show to the phone's calendar | one short high note | `sfxSaved` (#1332) |
| Saving your look | the same note as the calendar save: same event, something the player changed was written down | `sfxSaved` (#1342) |
| Meeting the last traveler at a meeting point | two notes a fifth apart, between the news and confirmation registers | `sfxMeet` (#1335) |

## The palette rule, and what is actually enforced

Two different events do not share a cue.

- A cue that plays a **single** note is held at least 40 cents from every note any other cue plays, and clear of the
  pickup's whole jitter band. It has nothing but its pitch to tell it apart, so this is the one kind of cue that cannot
  share anything. Enforced over every single-note cue in `tests/1345-single-note-bar.test.mjs`. This is why the
  confirmation note moved off 1319 in #1345: it was the goal chime's third note exactly.
- No two cues may play the **same set** of notes. Enforced in `tests/1333-cue-collision.test.mjs` over every cue that
  spells its notes out.
- Longer figures may share a single note with another figure: a note inside a melody is not the same cue. The build does
  this in fifteen pairs by design, so a global 40-cent bar across all cues would be false and is not claimed.
- `sfxPickup` is computed (`f` and `f * 1.5` with a random spread), so the literal-array scan cannot see it. The 1333
  test computes its band from the source and pins the distance from the band's **endpoints** to the palette: 2.84 cents
  today. That is a drift pin, not a palette proof - three palette notes (the goal chime's 880 and 1319, the streak's 855)
  sit **inside** the band, so the true nearest distance is 0 cents and the pickup cue overlaps them. Tolerated because a
  triangle blip at .055s and a sine figure at .1-.13s are not confusable, and because the jitter is what stops repeated
  pickups beating (#490). A future change to the spread has to re-decide this.

## What is deliberately silent

- Menus opening and closing, panels sliding, toasts appearing. A cue on every transition would bury the world's sound,
  and the button tick already tells the player the tap landed.
- Flying. Flight is a continuous state; a cue per altitude or fuel line would fire while the player is holding a
  control. The refusals ("Land first") speak; the flight itself does not.
- Parking. A successful park is a vehicle action with its own thunks, and a cue on every park fires constantly in
  traffic. Its refusals speak.
- Copying text to the clipboard. The toast is the confirmation.
- The ride path and voice: both already have their own cues (`sfxTaxi`, `sfxVoice`, `sfxRecv`, `sfxSend`); only their
  refusals were silent, and the ones in front of #1334 and #1336 now speak.
- **Refusals now carry their intent, which is the closest thing to a guarantee this build has.** #1328, #1334 and #1336
  wired refusals by hand and stopped at the ones in front of them; #1347 put the cue behind one helper; #1350 had to take back
  an empty state the helper's word list had swept in; #1351 found the largest silent family (every ride failure, arriving as a
  variable message) and #1352 finished the job by giving `pushToast` a kind: `'refusal'` plays the refusal note from inside the
  toast, and the thirty-plus call sites say so at the call site.
  What that does and does not buy: a new refusal is silent only if someone labels it as something else on purpose, which is a
  visible mistake in review rather than an invisible omission. It does not cover a refusal written as a bare `pushToast` with
  no kind - the vocabulary scan in `tests/1347-refusal-one-place.test.mjs` is the backstop for those, and it is a word list,
  not a proof.
- Instruction and status lines about something the player just tapped: the city goal bar, tips, stage and quality
  changes, the Ludo and football status lines, emote status. The tap already ticked.
- The passport, the map and the leaderboard. These are reading surfaces.
- Photograph mode. It gets the button tick and nothing else: it is a save, not a moment in the world.
- **The share invite (#1321-#1323), decided rather than overlooked.** It is the one silent moment that asks the player to
  do something. It stays silent because it is the only thing in the build with no gesture behind it: the window opens on
  its own timing while the player is walking, so a cue would arrive unprompted and compete with the world - the exact
  thing that makes people mute a game. The chip is the ask, and the tap on it already ticks. Reversible in one commit if
  he wants it; the cost is a per-session guard so a re-armed window cannot re-announce itself.

## What is not verified, and cannot be from this box

- Nobody has listened to the ten Dec 19 cues on a real phone either, and two of them are guesses about register rather
  than measurements: whether the four-note trail figure reads as an achievement and whether the sagging three notes read
  as bad news without being unpleasant.
- Nobody has listened to it on a real phone. The cues fire (measured by counting the audio nodes the page builds) and
  the switches silence them (guarded by `tests/sound-cues.test.mjs`), but whether a cue is audible over rain plus an
  engine at ordinary phone volume, and whether it sounds good rather than merely present, needs ears on a device.
- iOS Safari: the audio context only starts after a gesture. The game resumes it on the first tap or key. Untested on a
  real iPhone for this pass.
- The Freeze mini-game and voice are outside the Volume row by design; see above.
