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
- `maxCharges` lives in `MovementConfig` until the weapon gets its own config section in M3.
- Collision keeps a 1 mm skin gap; ground probe accepts feet up to 1 cm above a box top.
- Restart (R) resets world tick to 0 and clears the input recording.
- Typing in text fields (tuning panel) does not trigger game keys.
- Config import accepts only own, known keys with matching types (no `__proto__` tricks).
- Debug overlay text and HUD speed only touch the DOM at 10 Hz / on value change (no per-frame
  strings).

## Known issues

- **Residual per-tick garbage:** with a moving player the sim produces ~16-80 bytes of short-lived
  garbage per tick (~1-5 KB/s, varies with V8 heuristics); idle player and dummies produce none, and
  nothing is retained after GC. Cut by ~80 % already (module-level `let` doubles moved into objects,
  `Math.hypot` -> `Math.sqrt`). Source not pinned down; impact on GC pauses expected to be nil.
  Revisit if a browser profile ever shows GC pauses.
- Bench max tick time occasionally 0.3-2 ms (single outliers from JIT/GC in Node); p99 is ~0.003 ms.
- Floor and wall colors are close; revisit contrast with the arena in M4.
- E2E runs only Chromium; Firefox pointer lock fallback is untested automatically.
- Real-hardware FPS and input feel are not measured by me (user tests).
- On this machine PowerShell blocks `npm.ps1` (execution policy); use `npm.cmd run dev` or cmd.exe.

## Next step

- M3 (impulse weapon): propose plan, wait for approval. After M3: playtest questions (SPEC 9).
