# web/src/twin: the digital twin on the website

The 3D preview on `digital-twin.html`. It is kept apart from the rest of the site: everything about the 3D view
is in this folder, and the site uses it in one place (`<MiniTwin client:visible />` in
`src/pages/digital-twin.astro`), with its styles in one block of `public/assets/style.css` ("digital twin preview").
`client:visible` means Three.js is downloaded only when a visitor scrolls to the view.

Everything shown is **simulated and illustrative**: no satellite has flown, and the ground stations are example sites,
not a contracted network. Keep the label and the caption saying so (decision D8's rule on claims applies here too).

## Layout

```text
MiniTwin.tsx            the island: clock, Play/Pause and speed, the readout and the caption (React)
scene/MiniTwinScene.ts  the 3D scene: globe, orbit ring, satellite, stations, link (Three.js only, no clock)
scene/earth.ts          copied: globe with day and night, atmosphere, stars, glow sprites
scene/frames.ts         copied: frame conversions (ECI/ECEF to Three.js), colours
scene/fatLine.ts        copied: lines with a width in pixels
sim/orbit.ts            copied: the orbit model (no DOM)
sim/register.ts         copied: the parameter register (values, units, sources)
sim/stations.ts         copied: the three illustrative ground stations
test/orbit.test.ts      copied: the twin's checks of the orbit model against the engine's published values
test/published.ts       copied: those published values (only the tests use them)
```

The data flow is one way: `sim/` knows nothing about Three.js, `scene/` knows nothing about React or time, and the
island drives both.

## The copies

The files marked "copied" come unchanged from the digital-twin repository
([ArchangX/digital-twin](https://github.com/ArchangX/digital-twin), branch `feature/bundle-loader`, commit `c4dbeb5`,
from `src/sim/`, `src/data/stations.ts`, `src/data/published.ts`, `src/scene/` and `tests/orbit.test.ts`), except:

- import paths (`stations.ts`, `orbit.test.ts`);
- `earth.ts` draws the coastlines from `land-110m` instead of `land-50m` (55 KB instead of 545 KB).

Fix or change them in the digital-twin repository first, then copy them here again, so that the two never disagree.
`npm test` (in `web/`) runs the twin's orbit checks on the copy, and CI runs them on every change.

## Later

The full twin (spacecraft model, timeline, power and heat) is a separate application in that repository. It can be
published on its own address (its README plans `twin.archangx.com`) and linked from `digital-twin.html`.
