# Sound in Vagro: what plays, and what is deliberately silent

Written for the #198 sound pass. Every sound is synthesised in the browser with the Web Audio API. There are no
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

## What is deliberately silent

- Menus opening and closing, panels sliding, toasts appearing. A cue on every transition would bury the world's sound,
  and the button tick already tells the player the tap landed.
- The daily goals, the passport, the map and the leaderboard. These are reading surfaces.
- Photograph mode. It gets the button tick and nothing else: it is a save, not a moment in the world.

## What is not verified, and cannot be from this box

- Nobody has listened to it on a real phone. The cues fire (measured by counting the audio nodes the page builds) and
  the switches silence them (guarded by `tests/sound-cues.test.mjs`), but whether a cue is audible over rain plus an
  engine at ordinary phone volume, and whether it sounds good rather than merely present, needs ears on a device.
- iOS Safari: the audio context only starts after a gesture. The game resumes it on the first tap or key. Untested on a
  real iPhone for this pass.
- The Freeze mini-game and voice are outside the Volume row by design; see above.
