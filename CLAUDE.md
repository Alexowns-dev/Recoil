# RECOIL (formerly KICKFLIP)

Fast desktop browser FPS where the weapon is the main movement tool: every shot moves you.
Solo first (movement playground, time trial with ghost), built multiplayer-ready via a deterministic sim.

Full brief: `docs/SPEC.md`. Current state, decisions, next step: `docs/PROGRESS.md` (read both first).
History per milestone: `docs/HISTORY.md` (only when the reason behind old code matters).

## Tech stack

TypeScript (strict), Vite, Three.js (no engine), own kinematic AABB physics (no physics engine),
Vitest, Playwright, lil-gui, ESLint, Prettier. Procedural geometry, WebAudio synth; since 2026-11-13
glTF/GLB and PBR assets are allowed (user decision, licences and rules in docs/PROGRESS.md).
Server from M8 only: Node.js LTS + `ws`, same sim code. Desktop browsers only.

## npm scripts

- `npm run dev` / `build` / `preview`: Vite dev server, production build, preview build
- `npm run typecheck` / `lint` / `test`: tsc, ESLint, Vitest
- `npm run check`: typecheck + lint + test (run after every change)
- `npm run test:e2e`: Playwright smoke tests + screenshots to `artifacts/`
- `npm run metrics`: movement metrics table for the current config
- `npm run bench`: sim tick benchmark
- `npm run duels`: 280 headless bot duels: exchange length, spawn kills, route variety (M7, v2 M22)
- `npm run thumbs`: map pictures into `src/assets/thumbs` (dev server running; after changing a map's look)
- `npm run soundcheck`: loudness and bass of the kill sounds (dev server running); `?sounds=1` plays them
- `npm run spawns`: per duel arena, how many spawns are safe (out of sight) from each floor spot
- `npm run server` / `dev:server`: online game server on :8787 (`-- --static dist` also serves
  the client); `test:e2e` starts it too
- `npm run netsim`: online duels over simulated links, correction statistics (M8)
- Brawl: `?level=foundry&mode=brawl&bot=hard` (v2 M24; any duel arena works)
- Online URLs: `?online=create|<code>|bot-easy|bot-medium|bot-hard`, `&lag=80&jitter=20` simulates latency
- `npm run perf`: sim + bot cost per tick on every arena, with match fingerprints that must stay equal
- `npx tsx tools/stutter.ts`: stutters in the built game in Chrome and Firefox (`--browser=chrome,firefox`,
  `--scen=royale,duel,brawl,locker,back`, `--runs`, `--rate=4`, `--build`/`--plain`, `--profile`
  Chrome samples or `--ffprof` Firefox's profiler per slow frame; `HEADED=1` visible Chrome)
- `npx tsx tools/menufreeze.ts`: main menu start in Chrome (kept profile, clicks every 150 ms): boot,
  when frames and clicks run smoothly, worst gap; `--url=`, `--set=k=v;...`, `--rate=1,4`
- `npm run startperf`: built game in Chrome from the load on (first and repeat visit; `RATE=4` slower CPU): frames, long
  tasks, heap; `ONLY=royale`, `PROFILE=1` names what ran in each stall. `npm run royalestart`: sim
  ms per tick in a Battle Royale's first 50 s, with fingerprints
- `npx tsx tools/officeperf.ts`: built game as on a weak office PC (1x/4x CPU throttling, 1280x720):
  frame CPU/GPU ms, long frames, draw calls; `--views --big` fixed island views, `--profile`, `--alloc`, `--trace`
- `npm run gpuperf`: built game in Chrome on the real GPU: first frame, JS heap, frame times, draw calls
  (`npm run build` first; `-- --island` tours the island and writes screenshots)
- `npm run royalemap`: builds the Battle Royale island, prints its numbers, draws it from above
  (`artifacts/royale-map.png`; `-- --nav` adds the bot graph)
- Island: `?level=royale`, `&at=<place id>` starts at a place, `&mode=brawl&bots=30` adds bots
- Battle Royale: `?level=royale&mode=royale&bot=hard` (v4 M34; `&bots=<n>` changes the 30 bots,
  `&seed=<n>` replays a match, `&tips=1` shows the key tips in test mode, `&storm=1|0` forces or stops the storm); F picks up, swaps and
  opens chests; 5/X heals, 6/V shields
- Lookdev (graphics test scene, branch `graphics-modernization`): `?lookdev=1`; GPU time per
  frame for it and the game: `npx tsx tools/lookdevperf.ts`; plan in `docs/GRAFIK-MODERNISIERUNG.md`
- `npm run royalecover`: how open the island is (cover within 6 m, sight lines, open squares,
  `artifacts/royale-cover.png`)
- `npm run royales`: whole Battle Royale matches without a player (length, outs, pickups, ms/tick,
  how fights end, gunfight plans)
- `npm run royalespread`: how spread out the Battle Royale bots stand in a match's first minute
  (sky island and ground; cells, largest group, mean distance)
- `npm run botfight`: bot vs a standing, strafing or moving target per level, gun, distance
- `npm run roomcost`: CPU and bandwidth per online room, per arena
- `npm run deploy -- <ssh-host> [commit]`: put a commit on the VPS and restart it
- Friends list: no accounts, `DATA_DIR` keeps `friends.json` (`src/server/friends/`)
- Deployment: `docs/VPS-ANLEITUNG.md` (German, step by step), `docs/DEPLOY.md`, `compose.yaml`

## Architecture rules

1. `src/sim` (and `src/bot`) is pure and deterministic: no `three`, no imports from outside `src/sim`, no DOM/`window`,
   no `Math.random`/`Date.now`/`performance.now`. Time = tick number. Randomness only via seeded PRNG.
   Enforced by ESLint.
2. Fixed 60 Hz sim, accumulator loop, max 5 ticks per frame. Render as fast as possible, interpolate
   between the last two sim states.
3. Mouse look applied every render frame; sim takes yaw/pitch from the next tick's `InputCmd`.
4. `InputCmd` per tick: `{ tick, moveX, moveZ, yaw, pitch, buttons }`, buttons bitmask (jump, crouch,
   fire), quantized angles. Every session is recordable as an InputCmd list.
5. All game values typed in `src/sim/config.ts` (single source). Times in seconds, rounded to ticks.
6. One entity kind: player, dummies, bots share the same movement sim (dummies get empty inputs).
7. Units: meters, seconds, m/s. Y is up.
8. Bit-exact determinism on the same JS engine. Ghosts store positions, not inputs.
9. No allocations per tick/frame in sim and render loop. Merge static geometry.
   Budgets: < 100 draw calls; one tick with player + 6 dummies < 0.5 ms.
10. Small modules, guideline < 300 lines per file.

## Working rules

1. One milestone at a time (SPEC section 8). Start with a short plan (files, steps, tests), wait for OK,
   then implement, verify, report, stop. Never start the next milestone on your own.
2. After each milestone update `docs/PROGRESS.md` (state, decisions with reasons, known issues, next step):
   keep its State short (replace, do not append); the milestone's full notes go to `docs/HISTORY.md`.
3. After every change `npm run check`. Before closing a milestone also `npm run build` and
   `npm run test:e2e`, and look at the screenshots yourself.
4. Small commits after each green step, Conventional Commits in English.
5. Talk to the user in German. Code, identifiers, comments, commits in English.
6. Ask the user about architecture questions; decide small things yourself and log them in PROGRESS.md.
7. New dependencies only with a one-sentence justification in the plan.
8. You cannot feel the game: never claim it feels good. Give measurements and concrete test questions.
   Never change tuning values silently; propose them as "old -> new, expected effect".
9. Explain game-dev concepts in 2-3 sentences the first time they come up.
10. Milestone report: Done, Test yourself (numbered, <= 5 min), Metrics, Game-feel questions (2-4),
    Open issues and risks, Proposal for next milestone.
