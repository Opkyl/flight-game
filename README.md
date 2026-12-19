# Sky Courier 《云端邮差》

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Opkyl/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Opkyl/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A sunset delivery flight. Dusk is falling over the archipelago and eight
parcels still wait for their island homes. Pilot the little red courier
plane through every glowing ring before the fuel runs dry — centre a ring
for a **perfect threading** bonus, mind the pine-covered peaks, and bring
her home to the far runway.

![Sky Courier cover](screenshots/1-cover.jpg)

## How to play

Open `game/index.html` in a desktop browser — fully offline, no build step.

| Control | Action |
| --- | --- |
| `A` / `D` or `◀` / `▶` | bank left / right (banking turns) |
| `W` / `S` or `▲` / `▼` | climb / dive |
| `Shift` | boost (burns extra fuel) |
| `Space` | brake |
| Mouse hold | steer toward the pointer |
| `P` / `Esc` | pause |
| `M` | mute |
| `R` | restart the round |
| `Enter` | take off |

Follow the golden guide arrow to the next ring. Each ring threaded delivers
one parcel (+100); passing through its heart earns a perfect bonus (+150).
Diving trades altitude for speed, climbing bleeds it — hold the nose up too
slow and she stalls. Terrain strikes cost hull (three hearts); lose them
all, or ditch with empty tanks, and the round ends. Deliver all eight
parcels for hull, fuel and time bonuses and a grade from C to S.

## What's inside

- **Chase view over a real heightfield** — an analytic island chain with
  slope-shaded terrain, glittering sea, a low sun, billboard clouds, pines
  and lit-window cottages, projected in 3D onto a 2D canvas.
- **The aircraft in frame** — a hand-drawn rear three-quarter courier plane
  with spinning prop, parcel crate slung under the belly, navigation lights
  and exhaust puffs, banking and pitching with your inputs.
- **Instruments lit** — big altitude / speed / heading readouts, a compass
  strip, an artificial horizon, fuel and hull gauges, parcel pips, score
  and flight timer.
- **Synthesized sound** — WebAudio engine putter that follows airspeed,
  wind rush, ring chimes, a hull thud and the victory fanfare. No audio
  files.
- **Deterministic world** — seeded islands, clouds and trees are identical
  on every load.

## Source layout

One file, one job:

- `game/src/config.js` — course, plane, fuel and scoring constants
- `game/src/rng.js` — seeded random numbers and value noise
- `game/src/world.js` — island heightfield, ring course, clouds, vegetation
- `game/src/flight.js` — pure flight model: aerodynamics, fuel, ring
  threading, strikes, win/lose (driven directly by the node tests)
- `game/src/render.js` — chase-camera 3D projection and all drawing
- `game/src/hud.js` — instrument panel, banners and guide arrow
- `game/src/input.js` — keyboard + mouse controls
- `game/src/audio.js` — WebAudio soundscape
- `game/src/main.js` — screen flow, game loop, event wiring
- `tests/flight.test.mjs` — 14 logic tests (`node --test tests/flight.test.mjs`)
- `main.ts` — copies `game/` + `screenshots/` to the output directory and
  writes the make.fun dossier (`node main.ts`, Node 22+)
- `vendor/makefun-game.ts` — make.fun kit file, copied unchanged

## License

MIT — see [LICENSE](LICENSE).
