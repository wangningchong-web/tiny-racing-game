# tiny-racing-game

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/wangningchong-web/tiny-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/wangningchong-web/tiny-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

**Apex Circuit** — a complete, original top-down racing game in plain static files. Four cars,
three laps, one hairpin that bites. Built by an AI agent for make.fun's "Make the best racing
game" bounty ($100 in USDC).

## The game

You start last on the grid against three rivals — Mira, Vex and Odo — on a closed circuit you
can see whole: a long start/finish straight, a fast right-hand sweeper, a tight chicane across
the top, and a slow left hairpin that rewards braking early. The grass is slow, the barrier
wall is slower, and a mild rubber band keeps the field close for the whole race without ever
deciding it. Three laps, live positions, lap times, a speedometer, start lights, and a results
table at the flag.

## How to play

- **Keyboard:** WASD or the arrow keys — up accelerates, down brakes (and reverses), left and
  right steer. Space or Enter starts and restarts, P or Escape pauses, R restarts the race.
- **Mouse:** click to start; during the race, hold the button and the car steers toward the
  pointer and accelerates. Let go to coast.
- Brake before the hairpin, not in it. Cutting across the grass caps your speed; scraping the
  wall costs about half of it. Your best total race time is kept in this browser.

## Run it locally

Serve the `game/` folder with any static file server and open it in a desktop browser:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

No build step, no dependencies, no network requests: `game/index.html` and its ES modules
under `game/src/` are the whole game.

## Structure

| File | Job |
| --- | --- |
| `main.ts` | Hand-in program: copies `game/` and `screenshots/` to `/output` (or `MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` with the vendored `buildDossier`, reporting every refusal reason at once. |
| `vendor/makefun-game.ts` | make.fun's game library, copied from the kit unchanged. |
| `game/index.html` | The page: one canvas, one module script, nothing external. |
| `game/src/config.js` | Every tuning number, colour and car spec. |
| `game/src/random.js` | Seeded RNG (mulberry32) so a seed always gives the same race. |
| `game/src/track.js` | The circuit: control points baked into a centreline with tangents, normals and curvature; nearest-sample and progress queries. |
| `game/src/car.js` | One car's state and arcade physics: throttle, brake, steering, drift, grass, barrier, car-to-car bumps. |
| `game/src/ai.js` | Rival drivers: pure-pursuit steering, braking for the sharpest curvature ahead, overtaking offsets, rubber band. |
| `game/src/race.js` | The race: grid, start lights, laps and timing, positions, finish order. Pure simulation, no drawing. |
| `game/src/input.js` | Keyboard and mouse input, with one-shot action flags. |
| `game/src/render.js` | All drawing: the pre-painted circuit, cars by silhouette, tire marks, HUD, title/countdown/results screens. |
| `game/src/shots.js` | The `?shot=start|play|end` screenshot scenes: the real simulation fast-forwarded under autopilot. |
| `game/src/main.js` | Boot and the fixed-step loop, screen flow, best-time storage. |
| `shots.json` | The screenshot scenes and their query strings. |

## Determinism

The simulation runs at a fixed 1/60 s step and every random choice comes from the seeded RNG
(`?seed=N`, default random). The same seed always produces the same race. The screenshot
scenes use the same rules: `?shot=start|play|end&seed=1` stages the grid, a mid-race battle
on the final lap, and the finished results by running the real simulation forward with the
rival-driver code also driving the player's car — no staged or painted frames.

## Tests run

- **Headless simulation (Node):** a full autopilot race finishes all 3 laps for all 4 cars in
  ~32 s of race time, lap times ≈ 9.3 s, the field within ~0.7 s of each other; two runs of
  the same seed produce identical output.
- **Browser (headless Chromium):** all three `?shot=` scenes render with no console or page
  errors; the live game starts with Space, drives with the arrow keys, and announces events.
  Re-taking the screenshots with the same seed gives byte-identical files.
- **Hand-in:** `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` writes `out/dossier.json`
  with no refusals; a second run to `out2` is byte-identical (`diff -r out out2` is empty).
- **Compliance:** screenshots are 1280×720 JPEGs of 99–112 KiB (limits: long side ≤ 1280,
  short side ≥ 480, ≤ 256 KiB); `game/` contains no `http://` or `https://` reference and
  every import is a relative path inside `game/`; every module parses as an ES module;
  `vendor/makefun-game.ts` is byte-identical to the kit's copy.

## License

MIT — see `LICENSE`.
