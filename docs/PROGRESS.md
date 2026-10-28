# Progress

## State

- **M0 (skeleton) done.** Test room as one merged mesh with grid/edge shader, pointer lock with
  `unadjustedMovement` fallback, pause overlay, ESLint purity rules for `src/sim` (proved by tests).
- **M1 (movement core) done.** `check` (54 tests), `build` and `test:e2e` (4 tests) green.
  - `src/sim`: `InputCmd` with 16-bit quantized angles, swept AABB collision with sliding (4
    iterations) and ground probe, Quake/Source-style ground accel and friction, air strafing,
    jump with coyote time, jump buffer, auto-hop, soft speed cap, trapezoid gravity, world step in
    SPEC 5.1 order (shot/impulse phases are empty placeholders), FNV state hash.
  - `src/sim/scenario.ts`: headless helpers shared by tests and tools.
  - `src/game`: `FixedLoop` (60 Hz, max 5 ticks/frame, backlog dropped), `Session` (world, player,
    `InputRecorder` in an Int32Array, previous positions for interpolation), R restarts the run.
  - Input: one `InputCmd` per tick; key taps shorter than a tick are latched.
  - UI: speed HUD, debug overlay (H, refreshed at 10 Hz), velocity arrow, lil-gui tuning panel in
    the pause menu (live edit, presets in localStorage, JSON export/import, reset).
  - Test hook: `setManual`, `step(input, ticks)`, `getPlayer`, `restart`, `setDebugVisible`.
  - `npm run metrics` (movement table) and `npm run bench` (player + 6 dummies).
- **M1 playtest (user, 2026-10-28):** movement feel rated "very good". No tuning changes.
- Fix after M1: pointer lock failures are shown in the pause overlay. Embedded views (e.g. the
  Claude app preview pane) reject the lock with `WrongDocumentError`; play in a normal browser tab.
- **M2 (crouch, slide, wall-kick) done.** `check` (74 tests), `build` and `test:e2e` (5 tests) green.
  - `src/sim/crouch.ts`: crouch (box 1.0 m, shrinks from the top), stand-up only if the full box
    fits (`fitsAt`), slide start/end and timers.
  - `src/sim/wallKick.ts` + `findWall`: wall-kick with same-face lock, `canWallKick` shared with the
    debug overlay. Kick charges: refill on ground, +1 per wall-kick, max 2 (no shots yet).
  - Render: eye height eases between 1.6 and 0.8 m (render only). Debug overlay shows crouch/slide,
    wall-kick readiness, last face and charges. Tuning panel has Slide and Wall-kick folders.
  - Test room: low bar (underside 1.2 m) and a 2.5 m wall-kick shaft (8 m) with a ledge on top.
  - Test hook: `setPlayer({ pos, vel })`; snapshots include crouch/slide/charges/last face.
  - Metrics: slide distances, wall-kick apex height, shaft climb gain per kick.
- **M3 (impulse weapon) done.** `check` (93 tests), `build` and `test:e2e` (6 tests) green.
  - `src/sim/raycast.ts` (slab ray vs level and entity boxes), `src/sim/weapon.ts` (fire rate,
    charges, recoil, impact collection, `applyPendingImpulse` in step 1, `tryFire` in step 3).
  - Config section `weapon` (range, fireInterval, recoil, impact, impactUp, maxCharges). Config
    files are version 2 (movement + weapon); version 1 files and old presets still load.
  - Level format has `dummies`; the test room has 3. `Session` spawns and restarts them and
    forwards `ShotEvent`s. Validation checks dummies against geometry.
  - Render: dummies (signal orange), blob shadows under all entities (player included), weapon
    viewmodel in a second pass (core glow shows charges), pooled tracers (1 LineSegments) and
    impact markers (1 InstancedMesh). HUD: 2 charge pips, hit marker. Debug: last impulse, fire cd.
  - 13 draw calls after a shot with 3 dummies (budget 100). Bench player now keeps firing.
- **M3 playtest (user, 2026-10-28):** "gefällt mir sehr gut". No tuning changes requested.
  Wish for later: a very rewarding hit feeling (strong hit marker, distinct head hits, sound,
  visuals). Not in SPEC yet; head hit zones need the user's OK (damage only matters from M7).
  Own style only (SPEC 11), no look or sound copied from other games.
- **M4 (playground arena) done.** `check` (105 tests), `build` and `test:e2e` (9 tests) green.
  - `src/levels/playground.ts`: ~60 x 60 m over the void (killY -20), open edges, 18 boxes:
    3 floors with a 4 m gap and a 4 m pit, bridge, low cover, slide beam, 2 kick walls, platforms
    at 2.5/3/5/9 m, 15 m tower with a 2.5 m wall-kick shaft, 6 dummies (3 near edges).
  - `src/levels/index.ts`: registry, `?level=<id>` (default `playground`, test room `test-room`).
  - `src/game/modes/playground.ts`: player below killY respawns at once; dummy below killY is a
    ring-out and respawns after `rules.dummyRespawnDelay` (3 s = 180 ticks). `Session` has a
    `GameMode` hook (after each tick) and `respawn(i)` (also resets interpolation).
  - Validation: spawn and dummies must stand on ground. `src/levels/reach.ts`: BFS over box tops
    plus detected wall-kick shafts; limits measured with the sim (rise = two-charge height - 0.5 m
    = ~7.4 m, gap = running jump = 5.2 m). Every level must be fully reachable (test).
  - Level screenshots: `setDebugView('top' | 'side' | 'overview')` in the hook, written by
    `e2e/levels.spec.ts` to `artifacts/levels/` (part of `test:e2e`).
  - HUD ring-out counter with flash. Material colors: cool floor, light walls, warm platforms.
  - Bench runs in the arena (player + 6 dummies).
- **M5 (time trial) done.** `check` (125 tests), `build` and `test:e2e` (11 tests) green.
  - Level format: optional `course` (checkpoints = trigger box + respawn point/yaw, medal times,
    `medalsProvisional`). A level with a course runs `TimeTrialMode`, others `PlaygroundMode`.
  - `src/levels/course1.ts` (`?level=course-1`): 8 checkpoints along -Z, ~160 m: jump parkour
    (3-3.5 m gaps), slide tunnel (1.2 m, 12 m), 2.5 m wall-kick shaft to a ledge 8.5 m above the
    floor, drop, recoil catapult onto 5.5 m, 10 m gap needing a shot backwards, second tunnel.
  - `src/game/modes/timeTrial.ts`: in-order checkpoints, ticks from the start gate, killY respawn
    at the last checkpoint (yaw passed to the mouse look), ghost samples every 2 ticks.
  - `src/game/replay.ts`: replay JSON (all InputCmds since restart, config snapshot, level id and
    version, result incl. hash); `simulateReplay` reproduces time, splits and hash. `replays/*.json`
    are regression tests (`src/game/replay.test.ts`).
  - `src/game/records.ts`: best run per level id + version in localStorage (ghost base64 Float32),
    medals, only untuned configs count. `TimeTrialController` ties mode, records, ghost, gates
    and `RaceHud` together. Pause menu "Run": export last run, clear best time.
  - Reachability knows recoil long jumps (`maxBoostGap`, ~11 m measured on flat), ignores wall tops
    and checks every checkpoint. Course validation: 8-12 checkpoints, respawns on ground, medal order.
  - Debug views look across the longer axis (side view of long courses).
- **M5 playtest (user, 2026-10-28):** reached the finish (gold gate) after one or two tries.
  Wall-kicks are a bit harder, otherwise shooter players get along quickly; a learning curve is
  wanted. No tuning changes. No times reported yet, so medal times stay provisional.
- **M6 (game feel, audio, menus) done.** `check` (148 tests), `build` and `test:e2e` (17 tests) green.
  - Sim events (`world.events`: jump, land with impact speed, wall-kick, slide start) and a head
    zone on shots (top `body.headZone` = 0.35 m of the crouch-aware box; feedback only).
  - `src/audio/`: `AudioEngine` (context unlocked on the first click, master/sfx volume),
    synthesized sounds (`synth.ts`, no files), `GameAudio` maps events to sounds (tested with a fake).
  - Hit feedback (user wish): popping hit marker (bigger, red on head hits), dummy flash + squash,
    spark burst (`render/hitBurst.ts`, one InstancedMesh), distinct hit / head-hit sounds.
    `game/feedback.ts` routes shots and events to effects, HUD and audio.
  - Speed lines from 15 m/s (full at 25, own pass), optional speed FOV (+8 deg max, default off).
  - Settings (`game/settings.ts`, localStorage, sanitized): sensitivity, FOV, volumes, auto-hop,
    speed lines, speed FOV, key bindings (`input/bindings.ts`: two keys per action, reserved keys
    refused, a reused key moves). Fire stays on the left mouse button.
  - Menus: main menu at `/` (no `level` param) with playground, time trials (best + medal) and
    settings over an orbiting arena; pause menu (resume, restart, settings, tuning, main menu).
  - Budgets proven: draw calls with all effects 13 / 18 / 11 (playground / course-1 / test room),
    bench p99 < 0.005 ms per tick.
  - Playground v2: kick walls end 2 m before the spawn (see known issues).

## Decisions

- Project root is the existing folder `BrowserGame/` instead of a `kickflip/` subfolder (the layout in
  SPEC section 4 applies relative to this root). Reason: avoids an extra nesting level.
- Default branch `main`; `.gitattributes` forces LF (matches Prettier, avoids CRLF churn on Windows).
- Toolchain: TypeScript 6.0, Vite 8.3, Vitest 5.0, ESLint 10 + typescript-eslint strict, Playwright
  1.64, three 0.186, lil-gui 0.21, tsx 4.23 (runs `tools/*.ts` in Node).
- Level shader outputs linear color plus three's `colorspace_fragment`, one color pipeline.
- In-game UI text is English; conversation with the user stays German.
- Yaw 0 looks along -Z; camera rotation order `YXZ`; pitch clamped to +-89 deg.
- Mouse sensitivity: 0.022 deg per count x 2 (settings in M6).
- E2E runs against the Vite dev server (test hook only in dev builds); Chromium with SwiftShader.
- Vite chunk size warning limit 800 kB (three.js alone ~500 kB).
- `InputCmd` fields are all integers (`moveX`/`moveZ` in -1..1, angles 65536 steps per turn), so
  recordings replay exactly.
- **Soft cap:** interpreted as exponential decay of the excess: `speed -= (speed - 20) * 1.5 * dt`.
  30 -> 25 m/s takes 0.47 s. Alternative reading (linear 1.5 m/s per s) would be much weaker.
- **Air strafing:** the cap `airWishSpeedCap` limits only the "missing speed" check; the accel step
  uses the full wish speed (`airAccel * wishSpeed * dt`). This is what makes strafing gain speed.
- Friction and accel run only when grounded at tick start and not jumping this tick, so a jump on
  the first ground tick never loses speed (bunnyhop rule).
- Jump buffer / coyote: both 6 ticks. Buffer: a press up to 4 ticks before the landing tick still
  jumps on the first ground tick (press on the landing tick itself or later is a normal jump).
  Coyote: jump allowed while `ticksSinceGrounded <= 6` and no jump since leaving the ground.
- `autoHop` lives in the config (so it is part of every config snapshot / replay). Per-player later.
- **M2 crouch/slide:** crouch box shrinks from the top (feet stay, also in the air). Slide starts
  with crouch held, on the ground, >= `slideMinSpeed`, cooldown over (also on landing). During the
  slide: `slideFriction`, no input acceleration (no bonus, no steering). It ends after
  `slideDuration`, on jump, on leaving the ground, or on release if standing up fits. The 0.4 s
  cooldown starts when a slide ends; a new slide can start 24 ticks after the ending tick.
- **M2 wall-kick:** needs a fresh or buffered jump press (held auto-hop never kicks), in the air,
  a vertical box face within `wallKickRange` of the body side that overlaps it vertically and along
  the face. Ground/coyote jump is checked first and wins. Face identity = box index + side, so two
  boxes forming one visual wall count as two faces: build kick walls as single boxes.
- **M3 weapon:** hitscan from the eye (tracer drawn from the muzzle), against tick-start positions,
  shooter excluded, hitbox = collision box (crouch-aware). Held trigger auto-fires every 21 ticks;
  no click buffer. Recoil applies at once in step 3; if it leaves vel.y > 0 on the ground, the body
  leaves the ground immediately (no friction that tick, coyote blocked). Impacts accumulate in
  `pendingImpulse` and apply in step 1 of the next tick (same ungrounding rule).
- Charges refill at the end of any tick on the ground (SPEC 5.7 literally): horizontal shots while
  standing therefore always have recoil. Alternative if too strong: refill after 0.1 s grounded.
- "Straight down" is the pitch limit -89 deg (recoil up = 9 * sin 89 = 8.9986 m/s).
- `maxCharges` moved to `WeaponConfig`.
- Renderer clears manually (`autoClear = false`, `info.autoReset = false`) for the weapon pass.
- **M4:** every dummy fall counts as a ring-out (dummies never move on their own). The player falls
  without penalty. Falling dummies keep falling until their respawn tick (out of sight).
- Impact markers only on level surfaces; on dummies they hung in mid-air after the dummy flew off.
- Reachability is a plausibility check (surface tops, gaps between rectangles, shafts), not a
  path simulation: it can accept a jump that needs good technique.
- **M5:** the clock starts when the start gate is passed and counts ticks (16.7 ms steps, shown as
  ms). Falls cost only the lost time. Records and ghosts are per level version and only for runs
  with the default config ("TUNED" label otherwise). Checkpoints are trigger boxes drawn as
  glowing gates (posts + bar), not round rings: the gates are up to 16 m wide but 3 m high.
- Wall-material tops are exempt from the reachability check (tunnel blocks are unreachable on
  purpose); build walkable surfaces as floor/platform.
- Course medal times (gold 30 / silver 38 / bronze 48 s) are estimates until real runs exist.
- Non-null assertions are allowed in `*.test.ts` and `e2e/` (fixtures and the dev hook are known).
- The race timer text updates at most once per tick (string per tick, not per frame).
- **M6:** head hits change only feedback (marker, sound, sparks), not impulses; damage comes in
  M7. Sounds are not positional yet (only the local player's own actions and hits are heard).
  Level changes reload the page (`?level=<id>`); R restarts without a reload. Auto-hop is a
  player setting and does not mark runs as tuned. The tuning panel is behind a pause-menu button.
- Collision keeps a 1 mm skin gap; ground probe accepts feet up to 1 cm above a box top.
- Restart (R) resets world tick to 0 and clears the input recording.
- Typing in text fields (tuning panel) does not trigger game keys.
- Config import accepts only own, known keys with matching types (no `__proto__` tricks).
- Debug overlay text and HUD speed only touch the DOM at 10 Hz / on value change (no per-frame
  strings).

## Known issues

- **Residual per-tick garbage:** a moving, firing player still causes ~25-50 bytes of short-lived
  garbage per tick (~1.5-3 KB/s); idle entities none; nothing retained after GC. Fixed so far:
  module-level `let` doubles, `Math.hypot`, doubles passed as loose call arguments (ray bounds,
  ~1.2 KB per shot before), and doubles returned from helper calls (`getAxis`, eye height). The
  V8 sampling profiler (with collected objects) attributes the rest to `integrate` and the raycast
  functions themselves. Expected GC impact nil; revisit if a browser profile shows GC pauses.
  Lesson: in sim hot paths pass bounds as objects and avoid helpers that return doubles.
- Bench max tick time occasionally 0.3-2 ms (single outliers from JIT/GC in Node); p99 is ~0.003 ms.
- Tracers are 1 px lines (WebGL line width is fixed); may be hard to see. Option: camera-facing quads.
- The viewmodel FOV (60 deg) differs from the main camera, so the tracer start is approximate.
- E2E runs only Chromium; Firefox pointer lock fallback is untested automatically.
- Headless SwiftShader drew one triangle of a face black when the camera sat exactly in the plane
  of that face's edge (playground spawn at the kick walls' end). Worked around in the level; if
  black triangles ever show on real GPUs, look at near-plane clipping of faces at view depth 0.
- Sounds are untested by ear on my side (only the event-to-sound mapping is tested).
- Course 1 has not been completed by a real player or a bot yet; only geometry plausibility,
  checkpoint logic and replays are tested. The intended line may need tuning after playtests.
- Real-hardware FPS and input feel are not measured by me (user tests).
- On this machine PowerShell blocks `npm.ps1` (execution policy); use `npm.cmd run dev` or cmd.exe.

## Next step

- Playtest M6 with the user (sounds, hit feedback, menus, speed lines).
- Still open: real course times / exported runs from the user to set medals and add replays.
- Then M7 (duel vs bot, optional but recommended before M8): propose plan, wait for approval.
