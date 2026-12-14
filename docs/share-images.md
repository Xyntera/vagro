# Share images, icons and the landing hero

Every image on this page is a render of the game itself, captured from the live build. No stock art, no AI images, no compositing in an editor beyond exposure and crop.

The rules come from the study at
https://github.com/Intelfy-Co/virality-skills/blob/HEAD/skills/roblox-thumbnails/reference/what-works.md
(the Roblox API and Figma parts of that repo do not apply to us; the findings do).

## What the study says to check every image against

1. A posed render, not a screenshot. The game's own camera, aimed deliberately, with the subject placed. No HUD.
2. Two or three main subjects. One reads as a still, five or more reads as a crowd and nothing lands.
3. Bright. The top decile of the sampled thumbnails had 14% near-black pixels against 18.5% for the median. Fewer near-black pixels is the measurable version of "reads at small size".
4. No genre word in the image. The picture has to say what the game is.
5. Little or no text. Text at thumbnail size is mud.
6. No shocked or grinning face. Neutral faces, looking at the world or at each other.
7. For the icon: one subject, big, centred, strong silhouette, plain background, no text and no game name.
8. More than one thumbnail. Never judge a single card on its own.

Two numbers are measured on every candidate before it is accepted:

- **luma**: mean brightness of the greyscale image, 0 to 255.
- **near-black**: share of pixels darker than 32, as a percentage.

The targets we hold ourselves to, given our palette is dark by design: luma at or above 95, near-black at or below 18%. Cards 2, 4 and 5 come in far under that on near-black (about 4%) because they are shot in the golden cities. The Hub card is the darkest of the four at 17.9%, which is inside the limit, and a Hub frame that needs a big empty plaza floor to stay bright will not survive being shrunk, so the Hub shot is framed on the spire with one character.

## How to capture

The rig is a headless Chrome session driving the real page, so what you get is exactly what a player sees.

```
google-chrome --no-sandbox --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader
```

Load `https://www.vagro.xyz/play`, join with a throwaway name (`#ob-name`, `#ob-adult`, `#ob-join`), then wait for `window.__lk` and a loaded city. `window.__lk` exposes what the rig needs:

- `loadCity(name)` and `state.city`
- `player { x, z, dir, moving, group, vkind }`
- `cam { dist, pitch, yaw }`, `camera`, `renderer`, `scene`
- `worldData { sky, fog, sun, colliders }`, `step(dt)`
- `parked[] { bx, bz, id, kind }`, `enterParked()`

Capture by rendering the WebGL canvas directly, never a page screenshot: `renderer.setSize(1200, 630, false)`, set `camera.aspect`, `camera.fov`, `camera.updateProjectionMatrix()`, position the camera, then `renderer.render(scene, camera)` twice and read `canvas.toDataURL('image/jpeg', 0.94)`. Rendering twice lets the first frame settle shadows and gait.

### The three camera recipes

**Third person, subject walking.** Set `player.x/z`, `player.dir`, `player.moving = true`, then `cam.dist`, `cam.pitch`, `cam.yaw` and call `step(1/60)` a few times so the walk cycle advances. `yaw = Math.PI` puts the camera behind the player looking along the direction of travel. This is how the Paris street and the Hub spire cards were shot.

**Free camera on a landmark.** Set `cam = [x, y, z]` and `look = [x, y, z]`, then `camera.position.set(...)` and `camera.lookAt(...)` after the last `step`, because the third-person controller will otherwise overwrite the position. Use this for wide city shots (Mumbai, Cairo) and for any framing that has to place the horizon exactly.

### Framing numbers that work at 1200x630

- One character walking with a landmark: third person, `dist` 7.5 to 8, `pitch` 0.10 to 0.22, `yaw` 3.14.
- Wide city: free camera 50 to 60 m out, 18 m up, fov 45, looking at the city centre.
- Car: find the nearest entry in `parked[]`, `enterParked()`, then a free camera 6.5 m behind and 3.2 m to one side at 2.5 m height, fov 42.

### Brightness by city

Sky colour and measured luma, brightest first:

| city | sky | note |
| --- | --- | --- |
| mumbai | `#c4b26b` | brightest, golden |
| cairo | `#c4c076` | golden, wide open |
| paris | `#8899c1` | blue hour, mid |
| athens | `#718ebf` | mid |
| elysiumhub | `#5c476e` | our brand Hub, darkest |

If a Hub card has to be brighter, raise `renderer.toneMappingExposure` (1.35 to 1.5) before the render and restore it after, rather than editing the file afterwards. A uniform multiply on the exported JPEG is acceptable as a last step (card 1 uses x1.16, which takes luma 104 to 120 without shifting hue) but it cannot fix a frame that is mostly dark by composition.

### Two traps

- Parked cars are in `parked[]` with `bx/bz`. A camera placed near the plaza edge lands on the road, puts a dark road slab across the bottom third and catches a red car. Keep both the characters and the camera off the road, and keep 7 m from any `parked[]` entry.
- Collectible diamonds float about 1.5 m up around the plaza and will sit right in front of a low camera. Check the frame before accepting it.

## How to reject a card

Reject and reshoot if any of these is true:

1. Near-black is over 18%.
2. Luma is under 95.
3. A subject's head touches or is cut by a frame edge, or the subject sits in the top third with the bottom half empty. A card that needs an empty foreground to stay bright is the same failure in disguise.
4. Any subject shows the back of the head when the card is meant to show people.
5. There is a HUD, a chat bubble, a name tag or a load-in artefact anywhere in frame.
6. A parked car, a collectible or a lamp post cuts through a subject.
7. The image needs a caption to say what the game is.
8. It does not read at 300 px wide. Shrink the candidate to 300 px and look at it on a phone before it goes in.

## The four cards that ship

| file | city | shot | luma | near-black |
| --- | --- | --- | --- | --- |
| `share/meet-paris-1200x630.jpg` | Paris | two characters, street, primary share image | 104.8 | 4.1% |
| `share/hub-spire-1200x630.jpg` | Hub | one character walking, spire behind, exposure x1.16 | 120.0 | 17.9% |
| `share/mumbai-car-1200x630.jpg` | Mumbai | car on the road, skyline behind | 100.7 | 4.3% |
| `share/cairo-wide-1200x630.jpg` | Cairo | wide city, brightest time | 122.0 | 4.5% |

## What cannot be checked from here

The Open Graph preview itself. Every crawler that matters fetches the deployed URL, so until this is live on `www.vagro.xyz` the only preview we can produce is a local mock of the crop. Label any mock as a mock, and check the real thing with a crawler after deploy (the Facebook sharing debugger, the LinkedIn post inspector, and a Telegram link paste all cache, so re-scrape after the first fetch).
