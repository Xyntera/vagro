# The imported library's tint

Measured on 14 Dec against the live page, before the tint was applied. The question was whether multiplying a palette colour
into a texture crushes the detail inside it, because the atlas has a 0 floor and multiply can only darken.

Method: the bench's own UV box out of its 1024x1024 atlas - (0.279, 0.099) to (0.738, 0.178), a 470x82 pixel region - drawn,
converted to relative luminance, 5th/50th/95th percentiles, contrast = (p95+0.05)/(p5+0.05). Then the same region multiplied
by each candidate colour, in linear light.

| colour | median luminance | contrast |
| --- | --- | --- |
| none (as authored) | 0.371 | 2.41 |
| #ff8a2a (the city's orange) | 0.151 | 2.58 |
| **#ffb066** (chosen) | **0.201** | **2.53** |
| #d97742 | 0.111 | 2.33 |
| #e8a06a | 0.165 | 2.41 |

Contrast does not collapse at any candidate: a uniform multiply compresses the range and keeps the dark outlines at their
relative distance. What multiply really does is darken, and the city's own orange takes the bench's median to 0.151, below the
plaza's dark surfaces, where an object stops reading as an object. #ffb066 keeps the median at 0.201 - clearly darker than the
city's unlit orange, so it still sits in the palette - and holds contrast at 2.53.

What this cannot see: these are statistics of the texture, not of the rendered frame. The render also carries the city's dusk
grade, so the ordering between candidates is reliable and the absolute brightness is only roughly predictive. The close frame
is the check on that.
