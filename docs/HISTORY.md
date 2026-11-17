# History

Milestone by milestone, what was built, measured and decided (M0 to M33). Moved out of
`PROGRESS.md` on 2026-11-12 so a new session reads only the current state; look things up
here when the reason behind old code matters.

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
- **M7 (duel vs bot) done.** `check` (175 tests), `build` and `test:e2e` (21 tests) green.
  - Sim: `hp`/`alive`/`invulnerable` on entities, damage collected like impacts and applied in
    step 1 (mutual kills order-independent), `damage`/`kill` events with the attacker, dead
    entities frozen and not hittable. `sim/prng.ts` (mulberry32).
  - `game/modes/duel.ts` (60 s, kill -> shooter scores, ring-out -> opponent scores, respawn
    after 1 s at the spawn farthest from the opponent), `game/duelMatch.ts` (session + mode +
    bot(s), player-vs-bot and bot-vs-bot), `game/modeSetup.ts` (playground / time trial / duel).
  - `src/bot/`: `Bot` reads the world and returns an InputCmd only; waypoint BFS navigation,
    line of sight (no wallhack), reaction time, turn rate, aim error from a seeded PRNG,
    strafing, hops. Difficulties easy/medium/hard in `config.ts` (`botDifficulties`). src/bot
    has the same ESLint purity rules as src/sim (it will run on the server in M8).
  - `src/levels/duel1.ts` (`?level=duel-1&bot=easy|medium|hard`): 30 x 30 m, open edges, center
    block, covers, 3 m / 5 m platforms, side kick walls, 4 spawns, 12 waypoints. Validation checks
    spawns, waypoints and that every link is walkable for a body.
  - In game: violet bot with a visor and a floating HP bar, HP HUD, red arc toward an attacker,
    gold kill ring, duel score/clock/result, panned enemy shots, hurt and kill sounds; menu entry.
  - `npm run duels`: 240 bot duels. Exchange (first sight -> kill or ring-out): mean 1.64 s,
    median 1.03 s, 3 % within the 5-15 s target (medium vs medium: mean 2.66 s, 9 %).
    Tuning experiments (medium vs medium, nothing changed in the game):
    bot aim 3 -> 6 deg + reaction 0.3 -> 0.4 s: 4.8 s, 36 %; damage 34/50 -> 25/40: 3.5 s, 16 %;
    fire interval 0.35 -> 0.5 s: 3.1 s, 12 %; damage 25/40 + weaker bot: 5.2 s, 39 %; all three:
    6.8 s, 51 % (but only 1.4 points per duel). Decision on tuning is with the user.
- **M7 playtest (user, 2026-10-28), SPEC 9:** 1) recoil is fun, needs testing with several
  players; 2) beginners can move but need to get into it; 3) a good player should be clearly
  better through aim and movement; 4) spectacular moments happen. Bots: easy is fine, medium
  needs concentration, hard is barely doable (laptop, and probably on a gaming setup too): too hard.
- **Bot tuning after M7 playtest (variant C, user OK 2026-10-28):** medium reaction 0.30 -> 0.35 s,
  aim error 3.0 -> 4.5 deg, turn 360 -> 300 deg/s; hard reaction 0.18 -> 0.22 s, aim error
  1.2 -> 1.8 deg, turn 720 -> 600 deg/s, aim height 1.45 -> 1.35 m (chest, head hits only by
  error). Easy and the weapon unchanged (good aim must stay rewarding). `npm run duels` now:
  medium vs medium exchange 3.83 s (was 2.66), hard vs medium 1.81 s and 28:6 wins (was 1.25 s,
  39:1), hard vs easy 26:4; overall mean 2.81 s, 14 % within 5-15 s. Bot-vs-bot is only a proxy
  for player-vs-bot; the next playtest decides.
- **User goals (2026-10-28):** host the game long-term on the user's own website next to other
  projects; play online against friends and against bots, parkour/time trials, and possibly
  aim training (not in SPEC yet: backlog, needs the user's go). Consequences from M8 on: relative
  asset paths (works in a subfolder), configurable game-server URL, deployment doc covering
  "static client on the website + small game server" and "all on one VPS".
- **M8 (online 1v1) done.** `check` (196 tests), `build` and `test:e2e` (23 tests) green.
  - `src/server/`: authoritative game server (`npm run server`, Node + `ws`, port `PORT` or
    8787, `--static dist` also serves the client). Rooms with 6-digit codes, 60 Hz loop, the
    same `Session` + `DuelMode` as offline. Input validation, rate limit (60/s, burst 120), tick
    order (max 30 ticks ahead), kick after 240 rejected messages, 16 KB max message.
  - `src/net/protocol.ts` (version 1, JSON): inputs in batches, full-state snapshots at 30 Hz
    (33 numbers per entity), shots and sim events, scores, clock, pong with server tick.
  - `src/net/client/`: `NetClient` predicts the own player with the shared sim, reconciles on
    every snapshot (adopt server state at its tick, replay unacknowledged inputs), shows the
    opponent 100 ms in the past (interpolated), smooths knockback corrections (tau 120 ms) and
    snaps on death/respawn. Input lead = rtt/2 + 15 ms + 2 x jitter. Locally the player is always
    entity 0 and the opponent entity 1, so rendering/HUD/feedback are shared with offline play
    through `game/viewSession.ts`.
  - Lag compensation: the server checks shots against where the shooter saw the opponent
    (`world.hitPosition` hook, history of 32 ticks, at most 12 ticks = 200 ms rewind).
  - In game: menu "Online duel vs a friend" (Create room / code + Join), `?online=create|<code>`,
    room code and status panel (also in the pause menu), ping, opponent left / connection lost
    messages, rematch after the round. Server URL: `?server=`, `VITE_KICKFLIP_SERVER` at build
    time, else same host (dev/preview ports use `:8787`). `Dockerfile` and `docs/DEPLOY.md`.
  - Tests: virtual-time network harness (`src/net/testing/netHarness.ts`, latency + jitter
    links), client tests (no corrections without hits at 80 +- 20 ms, scores agree, every
    correction has a cause), real WebSocket integration test, two-browser Playwright test
    (`e2e/online.spec.ts`, Playwright starts the game server too).
  - `npm run netsim` (5 x 60 s per link, medium bots on both clients): late inputs 0 and
    unexplained corrections 0 on all links. Knockback corrections (mean / p90 / max, largest
    part shown in one frame): 40 +- 10 ms 1.24 / 1.65 / 2.39 m (0.31 m); 80 +- 20 ms 1.95 /
    2.76 / 3.53 m (0.46 m); 150 +- 30 ms 2.69 / 3.95 / 4.39 m (0.57 m).
- **M8 playtest (user, 2026-10-28, two windows on one PC):** own movement online feels
  direct ("ganz gut"), hits feel fair, room code / waiting / rematch all worked. Knockback when
  being hit (smoothed correction) could not be judged: hard to play against oneself on one PC.
  Needs a test with a real opponent or artificial latency.
- **User plans (2026-10-28):** the website (built by Claude in another project) is not online
  yet; first the site and the games get perfect, then publishing. Online play is built now but
  switched on later; server costs only once the game is really good. Roadmap agreed up to M13
  (see Next step). New wish: an own design concept (world, characters, look); clean like
  modern competitive shooters, not photorealistic.
- **M9 (online vs bot, lag simulation, hosting prep) done.** `check` (203 tests), `build` and
  `test:e2e` (24 tests) green.
  - Practice rooms: protocol v2, `create` takes a bot difficulty; the server bot sits on the
    second seat and plays with InputCmds from the server world (same `Bot` as offline). Menu
    "Online practice vs bot" (Easy/Medium/Hard), `?online=bot-easy|bot-medium|bot-hard`.
  - `?lag=80&jitter=20`: `LaggedPipe` delays both directions with the netsim's `LatencyLink`
    (moved to `src/net/latencyLink.ts`), ping shows "(simulated +80±20 each way)". Menu links
    keep `server`, `lag` and `jitter`.
  - Hosting prep: `ALLOWED_ORIGINS` (WebSocket origin allowlist), `GET /health`, online menu
    entries only in dev or when `VITE_KICKFLIP_SERVER` is set (`same-host` for builds the
    server serves itself; set in the Dockerfile). `docs/DEPLOY.md`: free step 1 (static,
    offline modes) and step 2 (online, costs).
  - Fix found by a stress run of the two-browser e2e: inputs that reach the server too late
    (stalled tab) caused an unexplained correction. Snapshots now carry the client's late
    input count; the harness can simulate a stall (test).
  - `npm run netsim` new row, client vs server bot (medium) at 80 +- 20 ms: late inputs 0,
    unexplained 0; knockback corrections mean 1.70 / p90 2.79 / max 3.04 m (0.39 m per frame
    at most). The other rows are unchanged from M8.
- **M9 playtest (user, 2026-10-28):** at `lag=80` hits and knockback arrive noticeably late,
  offline plays better; `lag=150` is "kaum spielbar, macht keinen Spaß"; the online bot feels
  partly like offline medium. New wish: movement cleaner and smoother: W walks, Shift or
  double-tap W sprints, slide and jump should flow; check what is fun and feels good.
- **M10 (walk/sprint, feel, design concept) done.** `check` (220 tests), `build` and
  `test:e2e` (29 tests) green.
  - Movement (user OK for the values): walking 8 -> 6.5 m/s, new sprint 9 m/s (`Buttons.sprint`,
    forward and diagonals only, not crouched), air control keeps 8 m/s (`airMaxSpeed`), slide
    start 6 -> 7.5 m/s (slides come from sprint or fast landings), new slide push +1.5 m/s.
  - Keys: Shift sprints (hold), double-tap W sprints until W is released (setting), C crouches
    and slides. Saved pre-M10 bindings move Shift from crouch to sprint (test).
  - Render-only feel: view widens up to +4 deg from walking to sprint speed, camera dip on hard
    landings (from 7.5 m/s impact, max 14 cm, spring back ~0.25 s); both can be switched off.
  - Bots hold sprint (the sim only sprints forward). Protocol v3. Old replays get the legacy
    values (`withLegacyDefaults`); records are keyed by a physics version (old times hidden).
  - Metrics: walk 6.5 / sprint 9 m/s reached in 0.15 s; braking 0.33 / 0.38 s; jump distance
    4.22 / 5.85 m (reach limit now uses the sprint jump); slide from sprint 7.85 m, 0.2 s into
    the slide 9.31 m/s, slide jump 5.89 m; sprint + jump + shot backwards 18.0 m/s (was 15.5).
  - `npm run duels`: exchange mean 2.93 s (was 2.81), 15 % within 5-15 s (was 14 %); hard vs
    medium 26:5. Ring-outs are about half of medium-vs-medium points, as before M10 (51 %).
  - Design concept `docs/DESIGN.md` (Constructs, recommended; Kinetic League; Sky Isles) and a
    style prototype: `?style=classic|constructs|league|isles` or the "Look" row in the main menu
    (remembered per browser). A style sets sky, level palette, grid and edge lines, procedural
    figures (merged boxes, inside the hit box), weapon colors and HUD accent/opponent colors.
    Screenshots `artifacts/m10-style-*.png`; draw calls < 100 in every style.
- **M10 playtest (user, 2026-10-28):** walk vs sprint is okay but should feel cleaner; slide
  from sprint and slide jump work but could be better; double-tap W is liked (it is a
  setting). **Style choice: Sky Isles world, but with robots** instead of robed figures and
  no tower-like stacking. It must look much more catchy: clean graphics, animations and
  effects are not there yet.
- **M11 (Sky Isles with robots, smoother movement) done.** `check` (227 tests), `build` and
  `test:e2e` (27 tests) green.
  - Movement (user OK): sprint part above walking speed with `sprintAccel` 6.3 (walk -> sprint
    ~0.3 s, was 0.15 s); `coastFriction` 2 while pushing but faster than the wish speed (Shift
    released: 9 -> 6.5 m/s in ~0.2 s, was ~0.05 s); slides turn toward the move keys at
    `slideSteerRate` 90 deg/s without speed gain (looking around never steers); slide friction
    0.6 -> 0.45. Metrics: slide from sprint 7.85 -> 8.42 m, 0.2 s into it 9.31 -> 9.59 m/s, slide
    jump 5.89 -> 6.08 m. Duels: exchange mean 2.83 s, 14 % within 5-15 s (unchanged).
  - Render-only: camera rolls 3 deg into slides; optional view bob (setting, off).
  - Look: Sky Isles is the default (`?style=classic` for the old look; the M10 picker and the
    Constructs/League prototypes are gone). Sky dome with sun, drifting cloud sea 5 m above
    killY, low-poly rock bases under floors (`render/rocks.ts`, kept clear of all level boxes),
    12 far islands with ruins in the haze, stone variation, moss tops and soft bevels.
  - Robots (`render/figures.ts`, `figureAnimator.ts`): merged blocks with part ids and pivots,
    posed in the vertex shader (one draw call per mesh): walk cycle by speed, lean, aim with
    head/torso/right arm, jump and slide poses, hit flash. On a kill they break into their
    blocks (`figureDebris.ts`, one instanced mesh); on a respawn they grow from the feet in a
    light beam. Draw calls: 19 in the duel arena (budget 100).
  - Frame cost measured in the app's browser pane (Intel iGPU, forced frames with pixel reads):
    Sky Isles 18 ms, classic 20 ms, i.e. no measurable extra cost. Real FPS: user test.
- **M12 (effects and polish) done.** `check` (232 tests), `build` and `test:e2e` (28 tests)
  green. No gameplay values changed.
  - Shots: camera-facing beams with a white-hot core (own gold, opponent red) instead of 1 px
    lines, starting exactly at the on-screen muzzle; star muzzle flash; impact dust and
    sparks instead of white rings; a light cone for charged shots of others (own shots only
    when shooting down, so it never blinds).
  - Movement: dust on landings (by impact), jumps and slide starts, slide trails, wall-kick
    sparks, cloud puff when a body falls into the cloud sea, gold speed lines.
  - Kills: flash and a ground shockwave ring on top of the M11 break-apart.
  - Weapon "artifact": stone and brass, golden core, two charge crystals that pop on refill,
    sway, run bob, lowered sprint pose (only with sprint held).
  - UI: Sky Isles theme (warm dark glass, engraved gold title, gold buttons, crystal charge
    pips, gold crosshair) scoped by `data-look`, classic unchanged; checkpoint gates as
    sandstone arches with a glowing band and a faint veil on the next gate and the finish.
  - Sounds (synth): pulse shot with a metallic ring, whoosh recoil, stone landings,
    singing-bowl checkpoint, shatter on kills, sand rush on slides, charge hum, wind bed that
    rises with speed (10 Hz automation).
  - Budgets: draw calls with beams, sparks and dust 29 (playground), 42 course-1, 24 duel-1
    (limit 100); particle pools 220 + 260, all effects pooled without per-frame allocations.
  - Protocol v4: the version now also changes with the shared sim; an outdated local server
    (pre-M11 movement) made the two-browser e2e fail under load.
- **M12 playtest (user, 2026-10-29):** remove online practice vs bot from the menu; medium
  and hard bots too strong (hard barely playable): all three easier and more human, rare
  slides; hit sounds should be harder and more satisfying (hit marker, head hits most
  rewarding, not the gun sound); take some pace out of the whole game vs bots, a balanced
  middle, not so slow that movement loses its point.
- **Tuning pass after the M12 playtest (user asked to adjust, 2026-10-29):**
  - Pace: walk 6.5 -> 6.2, sprint 9 -> 8.5, air 8 -> 7.6 m/s, slide push 1.5 -> 1.2 m/s,
    fire interval 0.35 -> 0.42 s, hit knockback 7 -> 6 m/s, duel respawn 1 -> 1.5 s. Jump,
    gravity and recoil unchanged (parkour and recoil jumps stay). Sprint jump 5.85 -> 5.52 m,
    slide jump 6.08 -> 5.61 m; all levels still reachable. Records: physics version 3.
  - Bots: reaction 0.45/0.35/0.22 -> 0.6/0.48/0.32 s, aim error 6/4.5/1.8 -> 8/5.5/3.5 deg,
    turn 180/300/600 -> 150/230/380 deg/s (easy/medium/hard). Human traits: reaction rolled
    per sighting (75-125 %), aim at where the target was 0.2/0.12/0.08 s ago, more spread
    while running, walk while fighting and side-step only part of the time (medium 50 %,
    hard 75 %), sprint on the way with rare slides. They no longer shoot with their back to
    an edge, step to the middle instead and brake when drifting toward an edge: their own
    recoil caused 80 %+ of ring-outs once fights got longer.
  - `npm run duels`: ring-outs 0 %, hard vs medium 18:2, hard vs easy 30:0, exchange mean
    8.2 s, 58 % within the 5-15 s target (was 14 %). Bot-vs-bot points per duel are low
    (0.7-2.5) because both sides dodge; vs a person: user test.
  - Sounds: hit marker = dry high tick + distorted crack + punch; head hit = sharp crack,
    ringing metallic ding, heavy clipped low impact and a ring bursting from the crosshair;
    kill = clipped low boom under the chord. Compressor in the sfx chain.
  - Menu: online practice vs bot removed (`?online=bot-...` still works for tests).
  - Netcode: correction-cause windows in server ticks (30) instead of 500 ms local time.
    netsim at 80 +- 20 ms: knockback corrections mean 1.53 m (was 1.95; smaller knockback).
- **M13 (aim training, cleaner menus, smoother figures) done.** `check` (241 tests), `build`
  and `test:e2e` (31 tests, twice) green. User wishes: aim training lean (duels are the
  focus), menus more professional, settings were cut off at the top and not nice, other
  players' movement looked clunky.
  - Menus: main menu in sections (Duel: versus bot with Easy/Medium/Hard, versus a friend
    with a code; Practice: playground, time trial, aim training; settings as a link).
    Settings in tabs (Controls with keys, Video, Audio), switches with hints; menu screens
    center only while they fit and scroll from the top otherwise (e2e checks a 600 px window).
  - Figures: hips and legs point where the figure runs, the upper body twists to the aim
    (max 63 deg, vertex shader), smoothed aim; knee joints (back leg kicks up in the run,
    bent knees in crouches and landings, legs out in slides); stride and swing by speed,
    arms pump and the weapon lowers in a sprint, steps bounce the body, strafes lean it;
    crouches and slides lower the hip instead of squashing. Robots hold a weapon.
  - Aim training (`?level=aim-range&aim=flick|tracking`): small island, no recoil, 30 s
    rounds. Flick: one target at a time, round starts with the first hit; tracking: time
    with the crosshair on a target moving on a smooth path. Result: targets, accuracy,
    center hits, reaction / time on target, best per mode (localStorage). Hits: ray vs
    target sphere on each tick's shots, deterministic.
- **M14 (second duel arena, easier wall-kicks) done.** `check` (245 tests), `build` and
  `test:e2e` (34 tests, twice) green. User: wall-kicks never work for them, maybe leave them
  out; "decide yourself". Decision: keep them (course 1, playground and both arenas use
  them) but make them forgiving and visible.
  - Wall-kicks: range 0.35 -> 0.6 m; new `wallKickOnHold`: a held jump key kicks off a new
    wall once the rise has slowed below 5.5 m/s ("hold jump and steer into the walls";
    simulated: the 8 m test shaft is climbed both with presses and with a held key). Shaft
    height per kick 0.72 -> 0.51 m (kicks happen earlier). Arrows above the crosshair light
    up while a kick is possible; the pause menu has a one-line tip. Protocol v5, records
    physics version 4, old replays keep the pressed-only rule.
  - Duel arena 2 "Twin Spires" (`duel-2`): 34 x 28 m, two 2 m side terraces with a step, a
    bridge at 4.5 m between two pillars, four low covers, kick walls at the north and south
    edges, ground waypoint loop. Bot duels there: no ring-outs, hard vs medium 23:1, hard vs
    easy 34:0, exchange mean 10.3 s (52 % within 5-15 s), 2.5-5 points per duel. 24 draw calls.
  - Menu: one "Versus bot" row with an arena picker (Plaza / Twin Spires, remembered).
    `npm run duels` takes `DUELS_LEVEL`. Online duels still use the plaza (arena choice
    online needs the joining client to load the room's level: later).
  - e2e: 45 s per test (software WebGL under load).
- **M15 (no wall-kicks, grounded movement, sounds) done.** `check` (231 tests), `build` and
  `test:e2e` green. User after M14: take wall-kicks out (recoil jumps are enough), movement
  should feel less like gliding, more like CoD/Valorant, a bit less pace; cleaner, more real
  animations; harder, cleaner sounds.
  - Wall-kicks removed everywhere (sim, config, event 3, HUD arrows, pause tip, effects,
    sound, tuning panel, debug overlay, reach check shafts). Entity field 17 is reserved now.
    Levels: kick walls gone from both arenas (v2); course 1 v2 has a 4.5 m recoil step
    instead of the shaft; playground v3 has two recoil steps (5.5 m, 11 m) up to the tower.
  - Tuning (old -> new): walk / sprint / air 6.2 / 8.5 / 7.6 -> 5.6 / 7.4 / 6.6 m/s; ground
    accel 10 -> 14; friction 6 -> 9; stop speed 2.5 -> 4; sprint accel 6.3 -> 12; coast
    friction 2 -> 9 (no glide after Shift); gravity 20 -> 22; jump 6.5 -> 6.8 (same 1.05 m
    height, airtime 0.65 -> 0.63 s); air accel 12 -> 8; auto-hop off; slide min speed /
    boost / friction / duration 7.5 / 1.2 / 0.45 / 1 s -> 6.6 / 1.6 / 0.7 / 0.8 s.
    Metrics: walk reached in 0.13 s (was 0.15), stop from walk 0.15 s / 0.34 m (was 0.32 s /
    0.74 m), from sprint 0.18 s (was 0.37); sprint jump 4.7 m (was 5.5); slide 5.5 m from
    sprint (was 7.8); jump + shot 5.7 m (was 6.0); two charges 7.4 m (was 8.0); five strafe
    hops 6.7 m/s (was 12.7, bunny-hopping is gone).
  - Knockback stagger (new): for 0.35 s after a hit a body has ground friction 2 instead of
    9, so hits still slide it toward the edge (ring-outs stay possible; without it a dummy
    1.5 m from the edge no longer fell). Entity field 32 = stagger ticks.
  - Animation: longer strides (2.2 / 3.0 m per cycle, was 1.6 / 2.3) at a lower cadence,
    smooth body bounce, torso leans into starts and back on stops, both hands on the
    weapon while aiming; first-person bob is a figure eight in step with the stride.
  - Sound: mix gets a generated convolution room (0.7 s), a 35 Hz high-pass, a glue
    compressor and a brick-wall limiter. Shot = click + distorted crack + falling thump +
    room tail; hit marker drier and sharper; head hit with a ringing metal ping; kill with
    a heavy boom, a glass crack and a stinger; landings like a boot on stone.
  - Bot duels (duel-1): ring-outs 0 %, hard vs medium 21:2, hard vs easy 30:0, exchange mean
    7.7 s (53 % within 5-15 s), 1.1-3 points per duel. Protocol v6, records physics v5.
- **M16 (three guns) done.** `check` (241 tests), `build` and `test:e2e` (34 tests) green.
  User: pistol as now, a sniper with clean CoD-style quickscopes, an SMG with strong recoil.
  - Sim (`src/sim/gun.ts`, `config.guns`, `WeaponId`): weapon choice, aim and reload ride in
    the buttons (aim 16, reload 32, bits 6-7 = slot + 1; 0 keeps the gun), so InputCmd, wire
    format and replays keep their shape. Entity state: weapon, switch / aim / reload ticks,
    rounds per gun, view kick (pitch, yaw), ticks since the last shot, spray count (44
    serialized fields). Shots go along view + kick + spread; spread is uniform over a cone
    from a hash of tick and the command's angles (client and server agree; the client now
    steps its prediction at the server tick). Magazines only count in duels
    (`weapon.infiniteAmmo` false); an empty magazine reloads on its own.
  - Guns (old pistol unchanged in rate, damage and recoil jump):
    pistol 0.42 s, 34/50, recoil 9 (charge), 8 rounds, 1.3 s reload, kick 2 deg;
    sniper 1.15 s, 80/150 (head kills), recoil 11 (charge), impact 9, 5 rounds, 2.4 s,
    aim 0.22 s, hip spread 7 deg (+3 moving, +4 air), 0 once fully scoped (also moving or in
    the air: clean quickscopes), kick 4.5 deg; SMG 0.083 s, 15/22 falling to 60 % from 12 to
    28 m, a 1.1 m/s push per shot without charges, 30 rounds, 1.9 s, hip 2.2 deg (+2.5
    moving, +4 air), aimed 0.6 deg, kick 0.75 deg for 10 shots then 35 %, snaking sideways
    (pull down against it). Aiming: 0.65-0.8 x walking speed, no sprint.
  - Client: 1/2/3, wheel and Q (last gun) switch, right mouse aims, R reloads in duels and
    restarts only in practice modes. Aim zooms the view (pistol 82 %, SMG 80 %, sniper 30 %
    of the FOV) and scales the mouse to match. Three first-person models with sights;
    switch, reload, aim and kick animations; the SMG core glows with heat. Camera shows the
    view kick (smoothed). HUD: slots, gun name, rounds, reload bar, spread ticks, scope
    overlay. Robots hold the gun they use (three gun parts scaled in the vertex shader).
    Own sounds per gun (sniper crack and bolt, tight SMG), reload, switch and scope.
  - Bots: easy pistol only, medium pistol + SMG, hard all three, picked by distance (< 9 m
    SMG, > 15 m sniper, with 0.5 s patience); a sniper bot fires only fully scoped; bots pull
    back 50-85 % of their kick and reload out of fights. Duels: duel-1 hard vs medium 19:1,
    exchange mean 8.1 s; duel-2 mean 10.8 s; no ring-outs. Protocol v7.
  - Settings v2: auto-hop is a player setting and was saved as "on" for everyone, so the
    M15 change had no effect in the game; it is now off by default and reset once.
- **M17 (skins, how to play, polish) done.** `check` (245 tests), `build` and `test:e2e`
  (35 tests) green. User: skins and a page that explains the game with clean animations.
  - Profile (`src/game/profile.ts`, localStorage): duel wins per bot level, opponents
    defeated, headshots on opponents, the equipped skin.
  - Eight weapon skins (`src/game/skins.ts`): Sandstone (the style's colors) and Obsidian
    free; Ivory (10 opponents), Jade (win vs Medium), Crimson (25 headshots), Frost (25 in
    Flick), Prism (a time-trial gold), Royal (win vs Hard). A locked skin can be previewed,
    not equipped; a locked or unknown choice falls back to Sandstone.
  - Locker (main menu): a turning 3D preview of each gun in each skin (own small WebGL
    canvas, renders only while open), progress bars for the goals, stats.
  - How to play (main menu with a "new" badge until opened, and the pause menu): six
    cards (shots move you, charges, movement, three guns, duel rules, controls), each with
    a looping CSS/SVG animation; reduced motion stops them.
  - Polish: duels hide the speed readout; tracer size per gun (SMG thin and short, sniper
    fat); version label v1.0 in the menu.
- **M18 (playtest polish) done.** User after M17: "schon sehr gut, macht Spaß"; stops feel
  good, SMG recoil "mega gut", sounds and balance "perfekt"; quickscope a bit slow.
  - SMG sights: the closed round rear sight covered the target when aiming; now an open
    notch (two thin posts) and a front post whose tip sits on the line of sight.
  - Crosshair (settings tab "Crosshair" with a live preview): shapes cross + dot (default),
    cross, T, circle, dot; six colors; line length 2-14 px (default 5) and thickness 1-4 px
    (default 1.5, thinner than before). The lines are the spread ticks (open with spread).
  - Kick charges moved from under the crosshair to the bottom right ("KICK", above the
    weapon panel); hidden in aim training.
  - Sniper aim 0.22 -> 0.15 s (user). The scope overlay shows exactly when the sim counts
    the sniper as fully aimed (what you see is what you hit); render smoothing of the zoom
    35 -> 25 ms.
  - Settings show "KICKFLIP v1.0 · Game by Alexandros Gaitanidis" (user request).
  - Tests: the bot-vs-bot net score test takes the first seed with points; the duel e2e
    gives the hard bot 30 s (sniper misses at range under load).
- **M19 (holding the guns) done.** `check` (246 tests), `build` and `test:e2e` (36 tests)
  green. User: Back buttons in the locker and the guide sat on the content's edge; the way
  the gun is held looked odd, the aimed pistol floated in the middle.
  - First person (`src/render/viewArms.ts`): robot hands and forearms on every gun (right
    hand on the grip; pistol: left hand cups it from below; sniper and SMG: left hand on
    the fore-end / front grip). Part of the model, so they follow aim, switch, reload and
    kick. Hip pose smaller (scale 0.75 -> 0.66) and turned 0.07 rad toward the center;
    aimed guns sit further away (pistol 0.64 m, SMG 0.58 m) with the sights on the
    crosshair; the pistol's charge crystals moved to the side of the slide (they were on
    the line of sight). The locker preview shows the guns without hands.
  - Third person: arms can turn in at the shoulder (two new pose slots); aiming, the left
    hand reaches across to the gun and the right arm brings it in front of the chest
    (two-handed hold); the upper body blades so the gun still points along the aim.
  - Locker and guide headers: spacing and a divider under the title row with Back.
- **M20 (Insane bots, release build) done.** `check` (246 tests), `build` and `test:e2e`
  (36 tests) green. User: "hard is beatable", wants a level above it.
  - Bot level `insane`: reaction 0.2 s, aim error 2.2 deg, turn 520 deg/s, aims at the head
    (1.5 m), strafes 85 % of the fight, tracking lag 0.05 s, pulls back 95 % of its kick,
    all three guns. Menu button (hot accent) next to Hard; `?online=bot-insane` works too.
    Bot duels: insane vs hard 35:0 (5 draws), 10.8 points per duel, exchange mean 3.9 s.
  - Ninth skin "Inferno": win a duel against Insane (Insane wins also count for Jade and
    Royal). Profile keeps insane wins.
  - Release: `npm run build` -> `dist/` (static, online entries hidden without a server).
- **M21 (round flow, weapon pick, three arenas, menu) done.** `check` (248 tests), `build`
  and `test:e2e` (39 tests) green. User: after a bot duel nothing happened and R did not
  help; pick one weapon per round (bot and online); a third, larger map, more difference
  between maps and sizes; a nobler, more animated menu with the map shown.
  - Round flow (`src/ui/duelFlow.ts`, duels vs bots): weapon pick (cards with stat bars,
    1/2/3, Enter), a 3-2-1-FIGHT countdown (the game holds), then a result screen (victory /
    defeat / draw, score, kills, ring-outs, deaths, accuracy, headshots) with the weapon
    for the next round; R or Enter rematch, M main menu. The flow releases the mouse and
    replaces the pause menu while it shows. Pause "Restart" goes back to the pick. Test
    mode keeps the direct start unless `flow=1`.
  - Weapon lock: entity field 43 `loadout`; `updateGun` forces it and ignores the weapon
    keys. Offline the bot takes one of its guns per round; online (protocol v8) players
    send `loadout` between rounds (1/2/3 while waiting or after a round, R rematch), the
    server bot rotates its guns per round. HUD dims the other slots.
  - Arenas with sizes and moods (`theme` on LevelDef; `useLevelTheme` swaps sky, sun,
    clouds, rocks and materials): Plaza small (30 x 30 m, noon); Twin Spires medium (now
    44 x 36 m, v3, sunset: higher terraces and bridge, two 4 m sniper nests); new Sky Crown
    large (68 x 60 m, dusk: central island with a tower and a floating crown platform over
    four 2 m blocks, four outer islands on 3 m bridges with 6 m recoil-jump gaps, lookouts
    and floating ledges). Bot duels: duel-2 hard vs medium 21:0, mean 11.4 s; duel-3 hard
    vs medium 33:1, insane vs hard 33:4, mean 11.8 s (59 % within 5-15 s).
  - Main menu: the selected arena turns behind the menu in its own light (cross-fade and a
    fly-in on a change), its name, size, mood and a line about it large on the right;
    arena cards, difficulty (Easy-Insane, remembered) and a pulsing Play button; the
    panel and sections slide in, the title shimmers.
- **M22 (knife, crosshairs, legendary skin) done.** `check` (250 tests), `build` and
  `test:e2e` (39 tests) green. User: a mega animated skin for beating Insane on every map,
  more crosshairs and options, a knife to switch to in a one-gun round; asked for a name.
  - Knife (`WeaponId.knife`, slot 4): melee, 2.6 m reach, 55 / 80, 0.45 s, a 7 m/s shove,
    no rounds, 8 % faster running; a slash animation (alternating sweeps), no tracer, own
    swish sound, a blade in the robots' hand. In a one-gun round the gun and the knife are
    allowed (wheel and Q flip between them, 4 takes the knife). Weapon bits are three bits
    now (buttons up to 511), protocol v9.
  - Crosshair: nine shapes (cross + dot, cross, T, X, X + dot, circle, circle + dot,
    square, dot), eight colors, gap, opacity, outline on/off, dynamic spread on/off.
  - Legendary skin "Ascendant" (animated): core runs through the spectrum and pulses, the
    brass follows and glows, the stone shimmers violet; unlocked by beating Insane on all
    three arenas (profile keeps the arenas). Locker card with a flowing spectrum frame.
- **Name: RECOIL** (user, 2026-10-29; was KICKFLIP). Visible name only (menus, pause,
  credits, page title, server text, docs titles). Storage keys (`kickflip.*`), the test
  hook (`window.__kickflip`), `VITE_KICKFLIP_SERVER` and the package name stay, so saved
  settings, skins and records survive.
- **v2 roadmap (user, 2026-11-01):** more fun and replay value in six blocks, numbered M22-M27
  in the v2 plan (the knife milestone above was also called M22; v2 entries say "v2 M2x").
  Order confirmed: bots -> graphics -> Brawl mode + large map -> parkour 2.0 -> progression
  -> fifth map + polish. Assets: hybrid (procedural base, a small CC0 KTX2 set only on
  High/Ultra), office PCs must run Low/Medium at 60 FPS.
- **v2 M22 (bots 2.0, fair spawns) done.** `check` (264 tests), `build` and `test:e2e` (39
  tests) green. User: bots predictable (you know their route from behind a wall), spawn
  camping on Sky Crown with the sniper.
  - Spawns: a spawn the opponent can see (eye or chest height) or within 12 m is never
    picked; among the rest a weighted roll (far ones likelier), seeded per match and round
    (`DuelMode(duel, seed)`, `reseed`). Every arena got spawn shelters (`spawnShelter`: a
    U of 2.6 m walls at the edge, open to the back and the sides) with bot exit waypoints
    added automatically: Plaza 4 + 2 open spawns (v3), Twin Spires 6 (v4), Sky Crown 6
    (v2). `npm run spawns`: from every floor spot at least 2 (Plaza), 3 (Twin Spires) or
    4 (Sky Crown) spawns are safe. Spawn protection 1.5 s (`rules.spawnProtection`, the
    existing `invulnerable` field; ends with the protected side's first shot; hits neither
    hurt nor push); the figure pulses ice blue, the HP bar reads "Protected". Bots do not
    shoot a protected target.
  - Bot brain in small modules: `memory.ts` (sight; hears shots 45 m, sprint steps and hard
    landings 13 m, blurred with distance; a lost sighting is extrapolated 1.2 s; forgotten
    after 9 s; never reads a hidden position), `navigation.ts` (Dijkstra, per-life random
    waypoint costs, flank cost for waypoints the threat sees, waypoint visibility matrix,
    cover and search spots, fight spots on its own side), `tactics.ts` (roam / hunt / hold /
    fight / retreat; roaming visits the waypoints out of view the longest, hunting checks
    hidden spots around the guess, holding pre-aims the expected angle, hurt bots break line
    of sight once per life and reload; range and flank rolled once per news, not per
    replan), `aim.ts` (flicks overshoot up to 8 deg and correct, slower near the target,
    tremor, worse under stress), `fight.ts` (aim error, strafing, crouch shooting, closing
    in when far), `personality.ts` (rusher / lurker / sniper / jumper per round; jumpers
    recoil-boost with the pistol), `ground.ts` (edge checks: drops up to 8 m are ground).
  - Difficulty fields: `awareness`, `overshoot`, `tremor`, `tactics` (easy .5/.35/.08/.15,
    medium .75/.25/.06/.45, hard .95/.15/.04/.75, insane 1.1/.08/.025/1).
  - `npm run duels` reports spawn kills (dead within 3 s of a respawn), contact time and
    distinct routes (spawn + nearest waypoint after 1.5/3/4.5 s). Old -> new, medium vs
    medium: Plaza 1.1 -> 5.2 points per duel, draws 75 -> 33 of 120, routes 52 -> 78 %;
    Twin Spires 1.0 -> 3.3 points, draws 78 -> 48, routes 32 -> 80 %; Sky Crown 2.9 -> 2.8
    points, exchange 13.7 -> 15.2 s, routes 21 -> 72 %. Insane vs hard spawn kills: Plaza
    28 -> 19 %, Twin Spires 25 -> 11 %. Ordering holds (insane vs hard 33:3, 24:7, 27:8;
    hard vs medium 32:1, 23:8, 22:8).
  - e2e: tests place players and bots outside the shelters (`setEntity` in the test hook);
    real-time tests tagged `@solo` run after all others (Playwright project `solo`).

- **v2 M22 playtest (user, 2026-11-01):** Plaza vs Hard fine, bots move and behave well;
  but on Twin Spires and Sky Crown they never hit at range; spawning right in front of the
  wall felt disorienting. Fixes:
  - Aim at range (`fight.ts`, new difficulty field `settle`: easy .9, medium .6, hard .4,
    insane .28 s): up close (< 12 m) unchanged hasty shooting; from 22 m on the error
    settles to 18 % with time, the trigger waits until the crosshair is on the target,
    the bot aims down sights (pistol, SMG too) and side-steps less; the SMG walks in
    firing instead of sprinting silently. `npm run accuracy` (standing target, hit %):
    hard pistol 10 m 54 -> 46, 30 m 6 -> 58; sniper 30 m 11 -> 48; SMG 20 m 9 -> 31.
  - Spawn shelters are one wide wall 2.6 m in front (was a U at 1.6 m), the view turned
    45 deg toward the arena's middle past one end. Twin Spires shelters moved (v4 kept),
    Sky Crown side shelters to z +-7.3 (an exit waypoint was off the island edge: both
    bots got stuck there; the level check now wants waypoints 0.5 m inside a surface).
  - Roaming prefers spots that overlook much of the arena and lie toward the middle;
    shots are heard from 80 m; a hit tells the bot roughly where the shooter is.
  - Bot duels after the fixes (medium vs medium, points per duel / exchange mean): Plaza
    5.2 / 7.5 s, Twin Spires 5.3 / 7.9 s, Sky Crown 4.2 / 10.1 s (before the fixes 5.2 /
    3.3 / 2.8). Insane vs hard 37:3, 35:4, 32:4; hard vs medium 35:3, 27:6, 27:7.

- **v2 M23 part 1 (graphics: light, materials, quality) done.** `check` (269 tests), `build`
  and `test:e2e` (40 tests) green.
  - Quality presets Low / Medium / High / Ultra (`src/render/quality.ts`), setting
    `quality` (default Auto), `dynamicRes` (on), `showFps` (off) in Settings -> Video.
    Auto: GPU name (software -> Low, integrated -> Medium, else High) and one step down
    for the next map when the first seconds run under 45 FPS. Dynamic resolution renders
    60-100 % of the pixels to hold ~58 FPS. Test mode runs Low (`?quality=` overrides).
  - Baked light (`lightmap.ts`): per face texels of sun visibility (4 rays across the
    sun) and ambient occlusion (12 rays, 2.5 m) from the sim's ray casts at load, 0.5 /
    0.35 / 0.25 / 0.2 m per texel; 25-210 ms per map. Runtime cost: one texture lookup.
  - Procedural PBR-like surfaces (`textures.ts`, a 4-layer texture array, 256-1024 px):
    stone tiles (floors), concrete panels with tie holes (walls), staggered blocks (sides),
    moss (platform tops), each with roughness, cavity and a normal map; the level shader
    adds rounded edges, a sun highlight and a sky sheen; Low uses a lite variant (no
    normal maps, highlights, bevels). The style palettes stay (shade + sun split kept).
  - Neutral tone mapping everywhere (custom shaders include it); Medium+ render through a
    post chain (`post.ts`): HDR target (MSAA 4x on High/Ultra, FXAA on Medium), bloom on
    High/Ultra, grading per arena mood, vignette.
  - Robots, guns and hands are standard (PBR) materials lit by a prefiltered sky
    environment per arena (`environment.ts`, 64-256 px PMREM).
  - Noon sun a little lower (y 0.55 -> 0.42) so walls cast readable shadows.
  - Draw calls: Low 40, High 55 (budget 100 / 150). Software WebGL: duel-1 Low 16.7 FPS
    (was 19), load +0.2-0.5 s. e2e: 3 workers (was 4), 60 s timeout (was 45).
  - Decision: procedural textures only for now (no CC0 download; KTX2 conversion would
    need an external tool); revisit if the look is not enough.

- **v2 M23 playtest (user, 2026-11-01):** "much better"; High and Ultra run at a locked
  60 FPS on the user's machine; bots fair and better; spawn view good.
- **v2 M23 part 2 (details) done.** `check` (269 tests), `build` and `test:e2e` (40 tests)
  green.
  - Level trims (`decor.ts`, Sky Isles look): a light cornice band 3 cm under every top
    edge facing open air and a darker plinth at the foot of walls and platforms standing
    on something; 5-6 cm deep, visual only (no collision), baked with the level.
  - Guns: slide serrations, ejection port, trigger and guard, under-barrel rail, base
    plate, muzzle crown (pistol); bolt with knob, scope turrets and eyepiece, slotted
    muzzle brake, folded bipod, cheek rest, butt pad (sniper); shroud vents, magazine
    ribs, charging handle, ported compensator (SMG). Static parts of one material are
    merged per gun: draw calls went down (Low 40 -> 33, High 55 -> 48).
  - Robots: chest plate, backpack with vents and a glowing core, shoulder pads, belt,
    knee caps, forearm plates, visor frame, ear pods with lights; still inside the hit box.
  - Bullet marks (`decals.ts`): ragged hole, scorch and chips, glowing hot for 0.6 s,
    fading after 10 s; 96 in one instanced mesh; size per gun (pistol 0.28, sniper 0.42,
    SMG 0.2 m, knife none).
  - Spent casings (`casings.ts`) fly from each gun's ejection port in first person.

- **v2 M23 playtest 2 (user, 2026-11-01):** marks, casings and robots good; but Ultra
  dropped to 40-50 FPS in game, it felt laggy and not clean, sometimes blurry (a smeared
  wall in the playground). Smooth play first, top graphics for everyone.
- **v2 M23 performance pass done.** `check` (269 tests), `build`, `test:e2e` (40) green.
  - Cause of the blur and hitches: dynamic resolution stepped down after one slow window
    and could never step up on a 60 Hz screen (it wanted < 12.9 ms frames, vsync gives
    16.7); every step reallocated the post chain's HDR/MSAA targets (another hitch).
    Bloom also smeared bright sunlit walls. Fixes: dynamic resolution off by default
    (settings v3 turns it off once), min 75 %, two slow windows to step down, recovers at
    60 Hz.
  - The post chain is gone (post.ts deleted): every preset renders straight to the screen
    with the browser's MSAA and tone-maps in the materials. Presets now differ mainly in
    pixel density: Medium and up get the full look (textures, normal maps, baked light).
    Low 0.4 m light / 512 px lite, Medium 0.25 / 512, High 0.2 / 1024 at up to 1.25x
    pixels, Ultra 0.15 / 1024 at up to 2x.
  - Sky and cloud sea draw after the level (depth test skips covered pixels); clouds use
    one fbm instead of two; the level shader drops the old value noise when textured.
  - All shaders compile at load (`renderer.compile`, `WeaponView.precompile`): no stall
    on the first shot, casing, weapon switch or kill.
  - Measured on the dev machine (forced frames with read-back, playground, Ultra):
    17.0 -> ~10 ms per frame. Draw calls: Low and High 33.

- **v2 M23 playtest 3 (user, 2026-11-01):** no more lag on Ultra, but it looked less good
  than with the post chain; the opponent's HP bar glitched behind walls on Sky Crown.
- **v2 M23 look and HP bar done.** `check` (269 tests), `build`, `test:e2e` (40) green.
  - Grading per arena mood inside the tone mapping (`grading.ts`: a custom tone mapping
    with gain, saturation and contrast before three's Neutral): every material gets it,
    no extra pass. A CSS vignette over the canvas (no GPU cost).
  - The opponent's HP bar is a screen-space HTML bar (`src/ui/enemyBar.ts`, the 3D plane
    `hpBar.ts` is gone: it cut into walls and its two planes flickered at distance). It
    shows only while the camera has a clear line to the opponent's head or chest, fades,
    shrinks with distance (42-74 px), and a white chip trails each hit.

- **v2 M23 playtest 4 (user):** look good again at 60 FPS on Ultra; the HP bar looked too
  big far away: it now follows the opponent's on-screen width (14-56 px), 4 px tall.
- **v2 M24 (Brawl + Foundry) done.** `check` (277 tests), `build`, `test:e2e` (44) green.
  - Foundry (`levels/foundry.ts`, 80 x 72 m, noon): two factory halls (6 m walls, doors
    toward the yard and north/south, concrete roofs with an 8 x 8 m skylight, pillars,
    crates), a yard with three containers and a floating catwalk, a bridge between the
    roofs, open ground north and south with low walls and crates; 6 edge shelters + 8
    hall spawns; bot graph on the ground through the doors. `npm run spawns`: from every
    spot at least 5 spawns are safe (1:1). Also a duel arena ("Huge") in the menu.
  - Brawl (`modes/brawl.ts`, `brawlMatch.ts`): the player and 6 bots, everyone against
    everyone; first to 20 kills (`rules.brawlKills`) or the most after 5 min; ring-outs
    count for whoever hit the faller in the last 5 s, otherwise a death only; respawn
    after 2 s at a spawn no living opponent sees (crowded: any hidden one, last resort:
    the one the fewest see), 1.5 s protection. Measured: ~7 % of respawns are seen
    anyway (along an edge row). Bots pick their own targets: the nearest one in sight
    (sticky), else whoever hit them, else a shot heard within 45 m, else they keep
    looking; a target switch clears the bot's memory (no wallhack). 7 medium bots: ~85
    kills per 5 min, leader 16-20; sim + bots 0.03 ms per tick.
  - UI: Brawl HUD (your kills, place, leader, clock), killfeed (5 lines, own kills and
    deaths outlined), multi-kill and spree banners, scoreboard on Tab, Brawl flow (intro,
    countdown, standings with rematch R / menu M), names and colors per bot, an HP bar
    over every bot in sight. Menu: Brawl on Foundry or Sky Crown with the chosen
    difficulty (`?level=foundry&mode=brawl&bot=hard`). All guns and the knife are free.
  - Legendary skin: fixed to Plaza, Twin Spires and Sky Crown (a new arena must not lock
    it again).
- **v2 M24 playtest polish done.** `check` (277), `build`, `test:e2e` (44) green.
  - Brawl bots per map (`ArenaInfo.brawlBots`): Plaza 4, Twin Spires 5, Sky Crown 5,
    Foundry 6. Menu and intro read the count.
  - Foundry in its own `industrial` theme: steel tread plates (floors, container tops),
    corrugated cladding (walls, container sides), rust-orange containers, hazy grey sky,
    a low back light, less saturated grading with harder contrast. Two new texture layers
    (`plates`, `cladding`); a theme can now map materials to layers (`StyleDef.layers`).
  - Light bake 2-5x faster with the same result (occluders filtered per 16-texel tile):
    Foundry 1.8 s -> 0.36 s. Bakes are cached per level, and the menu pre-bakes all arenas
    in a Web Worker (`src/render/prebake.ts`): an arena switch takes ~35 ms instead of ~1 s.
  - Main menu: three mode tabs (Duel, Brawl, Practice). Duel and Brawl share 2 x 2 map
    cards (mood-colored edge, size), the difficulty row and one Play button that says what
    it starts ("Foundry · you + 6 bots · first to 20"). Brawl works on every arena now.
  - Brawl top HUD: three big numbers (place, your kills, leader's kills or your lead), a
    bar toward the kill target, the clock.

- **v2 M24 playtest 2:** graphics presets in one row (Ultra wrapped), the version reads
  v2.0 everywhere (`src/ui/version.ts`). Brawl Insane about 10 % easier
  (`brawlInsane` in config: reaction 0.2 -> 0.22 s, aim error 2.2 -> 2.4 deg, turn
  520 -> 470 deg/s, settle 0.28 -> 0.31 s, tremor 0.025 -> 0.028 deg). Smoother Brawl
  frames: enemy bars read the view size once per resize and write styles only on change
  (was a layout read per bar per frame), the ranking is sorted only after a score change.
  Measured (Foundry, 7 fighters, Ultra, app pane 1536 x 1152): CPU 0.9 ms per frame
  median, 1.4 ms p95; GPU 4.3 ms median.
- **v2 M25 (Parkour 2.0) done.** `check` (289 tests), `build`, `test:e2e` (49) green.
  - Sim (`src/sim/dynamic.ts`, `dynamicState.ts`): moving platforms (position from the
    tick, eased out and back; riders carried, moved before a rising and after a sinking
    box so neither starts inside the other; anyone run into is pushed out), jump pads
    (set the velocity, refill charges, event `pad`), shoot-to-open gates (a solid door
    that sinks in 0.5 s once its target box is shot, event `gateOpen`). Everything
    collides with `world.dynamic.solids` (static boxes + movers + gates + targets);
    `rayHit.box` tells which box a shot hit. Session restart resets them.
  - Render (`src/render/dynamicView.ts`): movers interpolated between ticks (glide at any
    frame rate), translucent gate fields that sink, red targets (green once hit),
    pulsing pads. Sounds: pad whoosh, gate signal.
  - Courses: **Spire Run** (vertical to 24 m: recoil climb, pad, lift, gliding platform,
    gate, long jump, pad to the summit) and **Rooftops** (~200 m: gaps, two vents to
    slide under, a platform over the street, pad onto the tall block, gate, long jump,
    chimneys). Medal times provisional (Spire 26/34/45 s, Rooftops 30/38/50 s).
  - Reachability knows movers (both ends, linked) and pads (launch arc); every pad is
    also flown in the real sim in a test and must land on a surface.
  - Menu, Practice tab: every course by name with best time, medal and the gold time.

- **v2 M25 playtest polish:** moving platforms carry their texture (level surfaces are
  textured in mesh space; they looked like flowing), steel platforms with a glowing rim,
  pads with a steel rim and flowing chevrons, gates with a steel frame and a scanline
  field, round targets that flip green when hit. Ghost: a pale silhouette (rim light)
  that fades out within 1.5-4 m of the player. Enemy HP bars test sight from this
  frame's camera (they used last frame's: after a respawn teleport a bar showed through
  a wall) and hide at once (fade in only).
- **v2 M26 (progression, kept small) done.** `check` (291 tests), `build`, `test:e2e` (49).
  - Level and XP (`src/game/xp.ts`): kill 10, headshot +5, duel 15 + win 30/50/75/100 by
    bot level, Brawl 20 + 60/40/25 for places 1-3, time trial 20 + medal 15/25/40, aim
    round 10. Level 1 needs 100 XP, each level 50 more. A small LV badge with a bar in
    the menu header, "+N XP" on duel/Brawl results, a toast after a time trial or aim
    round. No achievements screen on purpose.
  - Final kill cam (`src/game/killCam.ts`, `killCamSetup.ts`; reworked after the playtest:
    it jumped and showed after every death). Records every rendered frame with its time
    (positions as drawn, aims, guns, ADS, shots), offline and online alike. Each scoring
    kill or ring-out marks the tape; 1 s later (or when the round ends on it) the last
    4 s are frozen. When the round ends, that clip plays once from the killer's eyes with
    their gun in view and its recoil, tracers and sparks, FINAL KILLCAM tag and
    "<killer> eliminated <victim> · <gun>", then the result screen. Played back by time
    with interpolated positions and angles: smooth at any frame rate. (The jumping came
    from the old tick ring being overwritten while it played.) Respawn delays back to
    1.5 s (duel) and 2 s (Brawl).
    Playtest 2: 5 s clip (4 s before, 1 s after), slow motion around the kill (0.65 s
    before to 0.25 s after at 0.3x, eased; about 6.5 s in all), the killer's sniper scopes
    in (zoom and scope overlay), their shots are heard. CoD-like frame: letterbox bars
    slide in, a big FINAL KILLCAM title, the killer's card bottom left (name, level or
    bot difficulty, gun), the victim bottom right, a white flash in, a cooler vignette in
    the slow motion, a fade to black. Unit test: playback never goes backwards, slow
    motion sits on the kill, the length.
  - Guns: pistol x0.88, sniper x1.12, SMG x1 (aimed position corrected by the sights'
    height); more details (hammer, trim lines, fluted barrel, scope rail and lens rings,
    SMG rail), all merged (no extra draw calls); smoother body material. Default look
    graphite with gold trim.
  - Skins redone: Standard, Carbon (free), Arctic, Toxic, Oni, Circuit (level 5), Neon
    Pulse, Nightshade, Regal, Solar (level 10), Dragonfire, Aurora (animated legendary).
    Names close to another game's (Oni, Prime, Phantom, Ascendant) renamed after the
    playtest; ids stayed, so stored choices keep working.
  - Bug sweep: `npm run brawls` (a full headless Brawl per arena and difficulty) and
    `e2e/sweep.spec.ts` (every level and mode with movement, shots and switches, every
    menu screen; no console errors).

- **v2 M26 sound and hit feedback (playtest):**
  - The constant hiss is gone: the wind loop is silent up to 9 m/s (was always on at a
    low level, band-passed noise) and soft above; the room reverb is lower (wet 0.55 ->
    0.32).
  - 3D sound: other players' shots and steps play where they happen through an HRTF
    panner (left, right, front, behind, distance falloff); the listener follows the
    camera every frame. Before, enemy shots were not even panned (the pan got lost).
  - Footsteps (`src/game/footsteps.ts`): one per stride (1.65 m walking, 2.15 m
    sprinting), louder the faster; silent below 2.2 m/s, crouched or sliding. Own steps
    quiet in the middle, others' louder and placed in 3D, their landings thump.
  - New kill sound (thunk, deep drop, clean ding) and hit sound (crisp tick).
  - Hit marker like CoD: four ticks, white on a body hit, orange-red and wider on a head
    hit, a bigger red X that holds on a kill.
  - Damage numbers (setting, on by default, Crosshair tab): own hits pop up over the
    target, gold on a head hit.

- **v2 M26 playtest 3:** replay camera smoothed (turn 45 ms, eye height 90 ms: bots aim
  per tick with a tremor and the eye snapped on crouches); damage numbers 17 -> 13 px
  (head 21 -> 15) and hit marker ticks smaller; harder gun sounds (extra crack and sub
  layers, longer tails); pistol x0.88 -> x0.78; arms as dark tactical gloves with thumb,
  knuckle plate and cuff, merged per material (3 draw calls for both arms instead of 12);
  knife: a beveled tanto blade (extruded shape) with a glowing edge and fuller, wrapped
  grip, pommel ring, angled up into view, x1.2; the slash has a wind-up, a fast cut with
  push and roll, and an eased follow-through (0.38 s).

- **v2 M27 (hands, minimap, menu) done.**
  - Arms rebuilt round (RoundedBoxGeometry, tubes): a gloved fist with four curled
    fingers and a thumb around the grip, a knuckle plate, cuff with a glowing seam and a
    round sleeve; non-indexed so they merge (4 draw calls for both arms). The knife is
    held like a real knife: the grip across the fist through the fingers, the blade out
    at the index finger, angled up into view.
  - Minimap (`src/ui/minimap.ts`): a round radar top left that turns with the view; the
    level drawn once from above (higher = lighter); teammates always (for TDM), enemies
    only for 2 s after they fire. Redraws at 30 Hz. Setting, on by default.
  - Main menu as a lobby (third try after two playtests: a Continue card and back
    buttons did not fit; a map strip along the bottom was cut off on the laptop and
    would scroll sideways with more maps). A slim top bar (RECOIL, Play / Locker / How
    to play / Settings, the level badge and the version); below it one compact column:
    the game mode and the map as cards with Change, the difficulty, the Play button that
    says what it starts (and "Versus a friend" in duels). The cards open pickers over
    the dimmed scene: the modes (Team Deathmatch listed as Soon) and a map grid that
    wraps with any number of maps (top-down picture per map, Random; hovering shows the
    map behind). Escape or a click beside closes them. Practice lists its entries in
    the column. Markup pieces in `menuParts.ts`.
  - Map pictures (playtest: the top-down sketches did not say much): the backdrop renders
    each arena once from a high three-quarter view in its own light, right after its
    shaders compiled, into the canvas and copies a 16:9 cut out before the frame
    overwrites it (never on screen); a shimmer until it arrives. The lobby column has
    its own thin scrollbar lane. Locker previews scaled from each gun's own size
    (pistol, SMG and knife looked far too big).
  - Menu backdrop (`menuPreview.ts`): one renderer for all arenas instead of a new
    WebGL context per switch (that was the 1 s hang: shaders compiled again). Every
    arena's scene is built once and compiled in the background (`compileAsync`), with
    its grade kept by a theme key in the materials' program keys; a switch is a 90 ms
    dim and an instant swap. It rests while the guide, locker or settings are open.

- **v3 M28 (Team Deathmatch, Harbor) done.** `check` (304 tests), `build` and `test:e2e`
  (73 tests; the online two-browser test failed once under full load, passed on rerun) green.
  - Sim: `EntityState.team` (-1 none). Shots pass through teammates: no damage, no push.
    Not in online snapshots (TDM is offline).
  - Rules like CoD's TDM (`src/game/modes/tdm.ts`): 4 vs 4 (player + 3 bots on Blue),
    first to 50 team kills or the lead after 8 min, a tie is a draw; respawn 2.5 s with
    the 1.5 s protection; ring-outs count for the enemy who last hit; assists for damage
    in the last 5 s. Spawns: each team starts in its base; later every spawn is scored
    (no enemy sees it or stands within 16 m, near teammates, own half, a small roll), so
    a team pushed out of its half spawns elsewhere (flip).
  - Bots (`tdmMatch.ts`): targets only on the other team; callouts (what a team's bots
    see is shared every 6 ticks, fresh for 0.75 s, a little blurred); a lane per life
    (`Tactics.pull`: roaming prefers spots near the lane's front, 30 % into the enemy half).
  - Harbor (`src/levels/harbor.ts`, ~100 x 100 m, mirrored north/south): quay (west, long
    sight lines, bollards, a fishing boat with a wheelhouse perch), container yard under
    a gantry crane (middle, girder at 8.6 m, recoil-climb from the containers), fish hall
    (east, rooms, doorways, counters, cold rooms, mezzanine). Canal bridges and the hall's
    west doors connect the lanes at a third. Water all around (killY -2.8). New
    render-only fields: `Box.color` / `topColor` (painted containers), `LevelDef.water`;
    theme `harbor` (morning sun from the east, turquoise water); water shader (four
    analytic waves that fade with distance, Fresnel sky, sun glitter) and a far port
    (ships, cranes, breakwater with lighthouse, skyline) instead of clouds and islands.
  - UI: TDM HUD (team scores around the clock with bars, killfeed in team colors,
    banners incl. Assist, both team tables on Tab), teammate name tags through walls,
    enemy health bars only in sight, minimap with teammates; flow: intro card, countdown,
    Victory / Defeat / Draw with the score, tables, XP (25 played, +60 win, 5 per assist),
    final kill cam. Menu: Team Deathmatch is a real mode; the map picker shows only the
    maps a mode plays on (`ArenaInfo.modes`): Harbor (TDM only) and Foundry.
  - `npm run tdms [matches]`: bot-only matches per TDM map. 10 each (medium):
    Foundry 5:5 wins, 316 s, 88 kills, spawn deaths < 3 s 0.1 %, flips 0.3 per match;
    Harbor 6:4, 371 s, 94 kills, first kill 8.1 s, spawn deaths 0.1 %, lanes used evenly
    (8117/8140/7655). Tick with 8 fighters and 7 bots: 0.059 ms (Harbor). Draw calls on
    Harbor 24.

- **v3 M29 (playtest fixes, Freighter, map vote, Quick Play) done.** `check` (311 tests),
  `build` and `test:e2e` (74 tests; the smoke pause test failed once under full load and
  passes alone) green.
  - Playtest fix, crouched bots: the crouched hit box was the 1.0 m collision box, the
    crouched figure is drawn ~1.38 m tall, so shots at its head missed. New
    `body.crouchHitHeight` 1.35 m for shots (collision stays 1.0 m, low bars still fit);
    tests tie the figure's crouch drop to it.
  - Team tags: one `TeamTags` manager; tags that would overlap on screen stack (the
    nearer teammate keeps its place, the farther eases up a line), gone closer than
    2.5 m, small and dim beyond 35 m.
  - TDM bots (`teamPlay`): fixed roles per team (Blue bots rusher, jumper, sniper; Red
    sniper, rusher, jumper, lurker; the headless player seat a lurker), the rifle only
    for the sniper, rushers keep the SMG to 25 m without a rifle. They rotate every
    10-22 s without contact (next lane or another depth), push 0.25 deeper after a kill,
    walk some of the time near their lane's front (careful roles more), slide 2.5x as
    often, jump out of slides, hop on the way; boosts are mostly the jumper's.
    `npm run tdms` also prints kills per gun, slides, boosts and lane changes.
  - Freighter replaces Harbor (playtest: look and layout did not please): a dock at dusk
    with a freighter across the middle (in through the cargo door or side ports, the hold
    under open hatches, steps up to the deck, the bridge house at the stern up to
    11.4 m), the dry dock west (a tug on keel blocks, gantries on pillars), the rail yard
    east (box and tank cars, rails as floor strips). Theme `evening`. `MirrorBuilder` and
    `mirroredGraph` in `levels/build.ts`.
  - Map vote (`ui/matchVote.ts`, `game/nextMatch.ts`): after Brawl, TDM and every Quick
    Play match, two matches and Random under the result, 15 s, bots vote one by one
    (dots), most votes win (ties rolled), "Next: ..." and the winner loads with the same
    difficulty. Duels outside Quick Play keep the rematch with the weapon pick. The
    result scrolls on short screens. `?vote=<s>` for tests.
  - Quick Play was built and taken out again after the playtest (the user did not like it);
    the vote stays for Brawl and TDM.
  - Key bindings take the middle and side mouse buttons (`Mouse3`, `Mouse4`, `Mouse5`) for
    every action. Left and right stay shoot and aim. Side buttons never page back: their
    mouse events are cancelled on every page, and since some drivers send the browser's own
    back command, `input/mouseNav.ts` keeps a guard history entry (in a match back is always
    undone, in the menu only right after a side button).
  - Measurements (8 bot matches each, medium): Freighter 4:4, 431 s, 93 kills, first
    kill 10.6 s, spawn deaths < 3 s 0 %, lanes 7388/7180/7889, kills Pistol 56 % / SMG
    17 % / Sniper 27 % (before the roles: Sniper 53-58 %), per bot and minute 2.9 slides,
    1.3 boosts, 2.4 lane changes; tick 0.108 ms.

- **v3 M29 second playtest pass (movement, slide, bots, classes, death, menu) done.**
  - Movement (tuning agreed in the plan): air wish cap 0.8 -> 3.5 m/s, air accel 8 -> 11;
    air steering never makes you faster than before the tick or than the air speed (no
    Quake strafe-hop gain: 5 ideal hops 7.3 m/s, was 6.7; without the cap it was 11.3).
    Landing: friction 3 for 0.15 s while a move key is held. Landing dip 14 -> 5 cm,
    spring twice as fast.
  - Slide like Neon's (Valorant): crouch while sprinting (Shift held, then any WASD
    direction) or faster than sprint: an 11 m/s burst along the move keys, held 0.2 s,
    eased to 4.5 m/s by 0.55 s (~5 m); committed (runs its course), straight; a jump
    carries its speed; two charges, each back in 3 s; a crouch while walking stays a
    crouch. Camera leans into its side (4 deg), +6 deg FOV rush; SLIDE bars in the HUD.
    New entity fields (slide charges, recharge, direction, landing ticks): protocol 10,
    records physics version 6 (old times hidden).
  - Bots: if only the head shows (on a deck behind a rail) they see and aim at the head
    (playtest: from the Freighter deck you could snipe without being hit); reactions
    slow with distance (+1/60 per m, at most +80 %); a target in the air or above 9 m/s:
    aim error x2, tracking lag x1.5; a sniper fires only after 0.25 s fully scoped.
    `npm run duels`: hard vs medium 34:3, insane vs hard 35:2, exchange mean 7.05 s
    (47 % within 5-15 s). TDM Freighter (12 matches): blue 4, red 8 (watch it).
  - Classes: `loadout` is the gun next to the pistol (pistol and knife always come
    along). Duels pick Marksman (pistol + sniper) or Rusher (pistol + SMG), online too
    (the server bot takes a class its difficulty knows); practice and parkour have the
    pistol only (the gun made for jumping); Brawl and TDM keep every gun.
  - Weapon switch: the old gun drops away (0.1 s, render only), the new one swings up
    from below and settles with a small overshoot (`render/switchPose.ts`).
  - Death and respawn: the view sinks and tips over (alternating sides), the picture
    drains of color behind a red vignette, a card names the killer, its gun and its HP
    left (or "You fell"); gun and crosshair hidden. Respawn: fade in from black, the
    view rises from a crouch, the gun is drawn.
  - Menus grow on big screens with CSS zoom: x1.25 from 1800 x 950, x1.5 from 2400 x 1300
    CSS px; laptops unchanged.
- **v3 M29 third playtest pass (loading, parkour guidance, guide, menu motion) done.**
  `check` (325 tests), `build` green. Full e2e: 74 of 76 passed; the two failures
  (a test waiting 5 s for the menu, the map vote running out before the click) were
  fixed and pass in a rerun of their specs; solo 4 passed.
  - Class cards: Marksman and Rusher sit centered (the grid had three columns for two).
  - Loading: `index.html` is dark from the first byte with the RECOIL logo, the map name
    and a progress bar; it fades out after the first frame (`ui/boot.ts`). Light bakes
    and the painted surface textures are kept in IndexedDB (`render/bakeStore.ts`, keyed
    by a geometry hash and a version); missing ones are made in workers (bake worker, up
    to three surface workers, `render/surfacePrep.ts`) while the bar moves. The menu also
    keeps what it bakes. `npm run loadtime` measures Play to first frame (menu, then the
    level URL, high preset, SwiftShader): before 2.7-5.5 s, now 0.84-0.95 s on later
    visits; a first visit still paints and bakes (1.1-4.1 s). The 2-4 s were mostly the
    1024 px surface painting (6 layers), not the bake.
  - Parkour guidance on all three courses: a marker over the next gate (through walls,
    distance, "CLIMB" / "DROP" when 2.5 m above or below, an arrow on the screen edge when
    it is off screen), glowing floor arrows with a light wave along the route, wall signs
    (recoil jump, slide, shoot under the gate targets), one draw call
    (`render/courseHints.ts`, `ui/objectiveMarker.ts`, data `CourseDef.hints`).
  - Course fixes: Course 1 v3, the ledge above the recoil steps stands on a 16 m wide
    tower (a long jump passed under its gate to the next floor and the run waited for a
    gate left behind). Spire Run v2: a beam to slide under before the last pad. Gates
    count 10 m above their frame (`GATE_HEADROOM`): a recoil jump over Rooftops' vent
    sailed over the 3 m gate behind it. Old records of the two changed courses are hidden.
  - How to play: seven short pages plus Controls, one looping animation each, at most two
    sentences, the player's own keys as caps; Next, the dots or the arrow keys.
  - Menu motion: the lobby slides in card by card, pickers fade and scale (they stay laid
    out while hidden), changed mode or map text fades up, one hover style, Play fades to
    the loading screen's color before the game page loads.
- **v3 M29 fourth playtest pass (arrows, Rooftops finale, clips, arena props) done.**
  `check` (332 tests), `build` green; e2e without online: 74 of 76, the two failures
  (duel bot hunt, TDM flow) pass alone (load). Online not tested this pass (on request).
  - Floor arrows only where the way is not obvious (about half as many); wall signs stay.
  - Rooftops v2: a hard finale after vent 2, about 105 m more (300 m in all): a double
    recoil step (5.5 m, 6 m), a vent right before a 4 m gap (slide into the jump), a
    1.5 m wide moving platform, a last 9.5 m long jump that needs the shot backwards.
    Medals 44 / 55 / 72 s, provisional; old Rooftops records hidden.
  - Clips: K (bindable) keeps the last 30 s in all offline modes. The recorder writes the
    figures' states once per sim tick into a ring made once (~0.0002 ms per tick, no
    garbage); K copies it out (~0.5 ms) with a 320 x 180 JPEG of the frame and keeps
    both in IndexedDB (`recoil-clips`, list and recordings apart, 20 clips, pinned ones
    are never dropped). Menu tab "Clips": cards with picture, map, mode, date, length;
    Watch builds the map and plays the clip (pause, timeline, 1x / 0.5x / 0.25x, eyes or
    chase camera, Space / arrows / C / Esc); Download plays it once from the start and
    records the canvas and the game's sound with `MediaRecorder` (MP4 where the browser
    can, else WebM). Nothing is encoded while playing a match.
  - Props on Plaza, Twin Spires and Sky Crown (`render/decorProps.ts`): ivy down walls,
    grass fringes over the island edges, banners on tall walls, a mosaic around the
    middle; trees and waterfalls on the far islands. All flat on faces (a test checks it),
    in the existing meshes: draw calls unchanged (23-26), the bake +/- 10 ms.
  - Playtest fixes: clips show the sniper scope through the player's eyes (the HTML
    overlay stays in the viewer; the video composes it into each frame on a 2D canvas,
    only while recording). The props flickered: the grass band sat 1 cm in front of the
    floors' edge trim and some leaves 5 mm apart, finer than the depth buffer at 70 m
    (~6 mm). Now every kind has its own depth, 2 cm apart, and banners and vines take
    spans of their own on a face (they had landed on top of each other); a test checks
    that no broad faces lie closer than 1.5 cm where they overlap.
- **Bots take the high ground (v3 M29 playtest).** `bot/perches.ts` finds per arena the
  box tops a two-charge recoil climb reaches from the bot graph (rise 1.3-5.5 m, room to
  land, a free column beside the face, a view over at least 20 % of the waypoints):
  3-17 per arena (Freighter: containers, wagons, gantries). `bot/climb.ts`: now and then,
  out of a fight, a bot walks to one (jumpers often, others sometimes), jumps beside the
  face, shoots straight down twice, lands on top, holds 5-12 s (looking over the arena,
  crouching at the edge now and then; in a fight it stands and shoots), then walks on and
  drops down. Its own PRNG and route planner: the rest of the bot is bit for bit as
  before while it does not climb. TDM: 0.2-0.3 climbs per bot and minute, 1.7-2.4 % of
  the time on high ground; duels: hard vs medium 31:2, insane vs hard 34:3.
- **v3 M30 (profile) done.** The top bar's chip (emblem, name, level) opens the profile:
  - The player card (`game/cards.ts`): background (8), emblem (8), title (8), unlocked by
    level, kills, head shots, duel wins, an Insane win or a gold medal; locked parts say
    what unlocks them. The name (2-16 characters, cleaned) is used on name tags and in
    kill feeds.
  - Six robots (`render/robots.ts`, reshaped base blocks, looks only, inside the body):
    Automaton, Scout, Brute free; Sentinel (level 5), Ronin (10), Warden (20), each with
    its own glow color; a turning 3D preview. Bots wear the free ones (every bot looks a
    little different); the player's robot shows in kill cams and the clip chase view.
  - Records (best time and medal per course) and stats (`game/stats.ts`): per mode played,
    won, win rate, kills, deaths, K/D, best streak; the last 20 matches.
  - Backup (decision A, user): everything stays in the browser; "Save progress file"
    writes every `kickflip.*` key (level, XP, unlocks, card, stats, records with ghosts,
    settings) to a JSON file, "Load progress file" takes it back (another browser or PC).
    Clips stay out. Real accounts on a server: a later milestone (M31) with the online
    test.
  - Profile tidy-up (after the user's look): the scroll box keeps room for the lifted
    hover and the gold frame (the top row was cut off); the robot tab is a compact list
    (name, Equipped or lock and level) beside a stage with the preview, name and blurb;
    card parts sit 8 per row with small lock icons and no sideways scroll. Accounts and
    online: later, the user has no server yet.
- **Per-gun sensitivity and duels with every gun (v3 M30 playtest).**
  - Settings > Controls: pistol, SMG and sniper sensitivity, each a factor (0.2-3, default
    1. on the mouse sensitivity, applied to the gun in hand. Decision: a factor instead of
       an own absolute value, so a new mouse or DPI needs one change only; the sniper's works
       on top of the zoom scaling, so 1 keeps the scoped feel. The knife uses the base.
  - Offline duels have no class pick any more (the user's wish): the start screen lists
    the four guns with their bound keys, every gun is in hand, the bot uses what its
    difficulty knows. Online duels keep the class pick until the online test.
- **Locker tidied (v3 M30 playtest).** A stage on the left (gun tabs as one segmented bar,
  the turning gun, the shown skin's name, state or unlock goal with its progress) beside a
  compact 3-column grid (swatch, name, Equipped or a small lock, progress bar), the same
  look as the profile; an unlock count in the title. The duel stats line moved out (the
  profile's Stats tab has them). The lock icon is shared (`ui/icons.ts`).
- **Smooth menu start (v3 M30 playtest: the turning arena stuttered once or twice).**
  Measured with `npm run menujank` (new: long tasks and frame gaps after the menu's first
  frame, first and later visit; `GPU=1` uses the GPU, `GAP=34` a finer threshold) and
  `menu-build` / `menu-thumb` user timings. Causes and fixes (`ui/menuPreview.ts`):
  - Each arena's environment map made a new PMREM generator and sky and threw them away,
    so the blur and sky shaders compiled again every time (up to 0.3 s): one generator and
    sky per renderer now (`render/environment.ts`). Building an arena: 70-350 ms -> 16-70 ms.
  - Map pictures: rendered at window size, read back through a 2D canvas and encoded with
    `toDataURL` on the main thread (about 2 s under SwiftShader). Now a 384 x 216 corner of
    the canvas, snapshot with `createImageBitmap` (a GPU copy) and encoded with
    `convertToBlob` (async); takeThumb 2 s -> 0.08-0.25 s under SwiftShader. Kept in
    IndexedDB per map and build (`__BUILD_ID__`: the commit, or a dev server start), so a
    later visit takes none.
  - The warm-up waits until the shown arena has rested 2 s (fly-in 1.8 s) and no mouse or
    key input came for 1 s; one arena per idle moment (`requestIdleCallback`, 200 ms
    timeout fallback), 300 ms between arenas; textures go to the GPU one per frame
    (`initTexture`); at most one picture per 0.5 s.
  - Game start: the level's textures still upload with its first frame, behind the loading
    screen (nothing turns there).
  - Decision: no map pictures made at build time (the brief's "even better" option). It
    needs a GPU render inside the build (headless, a second render path) for a cost that
    now only falls on the very first visit; and building arenas only on Play would bring
    back the hitch on a map switch in the menu (v2 M27 playtest). Open for later.
  - Under SwiftShader a long task stays when a new arena is drawn the first time (the
    software GL translates its shaders then); with a GPU `compileAsync` did that before.
- **Lobby column bigger on desktop (v3 M30 playtest).** From 1200 x 760 the left column
  (mode, map, difficulty, Play) is 25 % of the width (340-460 px); its cards, map picture,
  buttons and Play grow with it (clamped). 1920 x 1080 and 1366 x 768 fit without scrolling.
- **Movement, menu and bots after the next playtest (v3 M30).**
  - Air: W+A after a forward jump did nothing (the diagonal already had more speed than
    the 3.5 m/s air cap). Each key axis now steers on its own: W+A = W and A; single keys
    feel as before, never faster than before the tick.
  - Slide ("dash"): also out of a walk, in the keys' direction (forward, back, sideways,
    diagonal); min speed 4.5 -> 2.5 m/s, no sprint needed. A crouch standing still stays
    a crouch; a crouch while walking is now a slide (the user's choice).
  - Momentum slide: entered faster than the 11 m/s burst (out of a recoil boost) it keeps
    the run's speed with friction 0.7 for up to 1.2 s (like before M29), ends at 4.5 m/s.
  - Practice (playground, time trial): endless slides (`movement.infiniteSlides`, off in
    duels, Brawl, TDM and online), no slide bars there.
  - Menu: a switch to an arena whose light is not baked yet waits in the dim for the
    worker (on a first visit Duel -> TDM baked Freighter on the main thread, 2-4 s);
    every bake goes to the worker at once; this mode's maps first, then each mode's first
    map; opening the mode picker gets those ready; the calm wait for a build 1 -> 0.4 s;
    map pictures only wait for the fly-in, not for a still mouse.
  - Bots (`npm run tdms -- 4 <level>` now reports still time out of fights, mean speed and
    hit / head shot rates): most still time was "hold". Holds lurker 2.5 -> 1.2 s, sniper
    3 -> 1.5 s, jumper 1.2 -> 0.8 s; while holding a bot jiggles (0.4 s steps left, pause,
    right, by the tick: no extra randomness); perch stays 5-12 -> 3-6 s. Still out of
    fights 28-34 % -> 11-20 %, mean speed 4.1 -> 4.9 m/s.
  - Aim: a settled bot kept only 0.18 of its error (near-perfect at range): 0.26; settle
    hard 0.4 -> 0.55 s, insane 0.28 -> 0.4 s. Insane head shots per shot 19-22 % ->
    14-17 %. Duels keep the order: hard vs medium 33:2 (was 31:2), insane vs hard 32:6
    (34:3); spawn kills insane vs hard 14 % (known 16-22 %).
- **v3 M31 playtest pass (user, 2026-11-04: bunny hops, TDM map use, bot levels, kill feedback).**
  - Bunny-hop fatigue (`movement.hopFatigue`, on in duels, Brawl, TDM and online): a jump
    within the 0.15 s landing window is a chained hop. Hops 1-3 are full; each further one
    jumps 10 % lower (floor 70 %) and keeps 85 % of its speed above sprint (7.4 m/s), so a
    chain never drops below sprint speed. Every 0.9 s without a chained hop one step comes
    back; fully fresh after 3.6 s. Plain jumps, slides and recoil boosts cost nothing.
    Entity state +2 fields (`hopChain`, `hopRestTicks`, serialized and hashed).
  - TDM: fronts 0.3 -> 0.5 deep, rotations 10-22 -> 6-14 s to depth 0.3-1.0, a kill pushes
    up to 1.0. While an enemy has had no contact for 6 s, a team sends one bot every 5 s
    on a 20 s push to depth 1.0-1.2 on a rolled lane (no position known): it ignores
    callouts, far shots and enemies beyond 25 m. Bots fought at long range from their own
    halves (most kills at 20-30 m+, 64 % of the time standing still at range): a driven
    bot now walks in beyond its range instead. `npm run tdms` reports the time in the
    enemy half; `CAMP=1` leaves the player's seat empty in its base and counts enemy
    visits within 25 m per minute (12 matches, before -> after): Foundry hard 1.06 -> 1.50,
    insane 1.11 -> 1.57; Freighter hard 1.97 -> 2.26, insane 1.28 -> 1.31. Time in the
    enemy half stays at 11-30 %: the teams still meet in the middle.
  - Bot levels: new `aggression` (0 / 0.3 / 0.6 / 0.9: shifts each style's aggression by
    (a - 0.5) x 0.6, holds shorter, fights closer), `pressure` (0 / 0.1 / 0.25 / 0.45:
    fires at range before the aim has settled, a wider trigger cone; Hard and Insane walk in
    firing instead of sprinting in silent) and `fightSlide` (side slides in fights). Insane
    reaction 0.2 -> 0.18 s, aim error 2.2 -> 2.6 deg, hops 0.025 -> 0.05, slides 0.006 ->
    0.01; Brawl insane 2.85 deg / 0.2 s / settle 0.44 s. Bot vs bot hit rates per shot
    (TDM): hard pistol 31-34 -> 27-30 %, insane 22-24 % (head 9-10 %): the targets move
    more now. Duels keep the order: hard vs medium 31:5, insane vs hard 29:3.
  - Kill feedback (`src/game/killStreak.ts`): kills within 4 s count as one multi-kill (by
    sim tick). Sounds on top of the kill: double (two bells), triple (three rising bells and
    a punch), four or more (a run, a ringing chord, a deep drop), every 5 kills without dying
    a streak sound (a sweep into a wide chord). Banners in TDM and Brawl grow per tier; from
    a triple on the screen edges glow gold; a head-shot kill marks gold.
- **v3 M31 second pass (user, 2026-11-04: streak bar, sounds, death, map pictures, two maps, heal,
  bot types, sniper pierce, clips).** Check 374 tests, build green; e2e without online 82 of 88
  on the first run under load, the failures passed alone (one test expected the old count of
  map cards, fixed).
  - Clips: every sound the game plays goes on the tape as it plays (`ClipRecorder.noteSound`;
    shots only before, so hits, kills, steps and reloads were missing); old clips replay
    their shots' sounds. Causes of silent clips: a clip opens on a new page, where the
    browser holds sound back until a click, and sounds in that time were lost; the video
    recorder started before sound ran and named no audio codec. Now a clip waits behind
    "Click to play with sound", a video starts when the recorder runs and sound is ready,
    its formats name the audio codec, it cannot hang (hidden tab or timeout stop it with a
    message). An e2e test decodes the downloaded file and checks it holds sound. A clip with
    more figures than the scene no longer breaks.
  - Death: the camera sank a fixed 1.25 m from any eye height (a crouch or slide went under
    the floor) and hung in the air. Now it looks for the real ground at the moment of death
    and rests 0.34 m above it, folding from standing height, falling (at most 1.3 s) from
    higher, with a short skid that stops at walls; the view freezes at that moment and looks
    down at most 0.5 rad. Over the void it holds still; a fast fall fades to black 10 m
    above the kill line. Debris lands on the real ground (feet height was its floor in the
    air). Death screen: grey and dim, a slim strip with a hairline filling to the respawn.
  - Map pictures: no longer rendered by the menu. `npm run thumbs` (dev server running)
    saves `src/assets/thumbs/<id>.jpg`, inlined in the code (`mapThumbs.ts`, about 140 kB), so
    they show on a first visit's first frame. The warm-up keeps building arenas.
  - Multi-kills: window 4 -> 3.5 s; a slim bar under the score runs down the time left and
    names the next step. Sounds rebuilt: slams (power chords through a clipper, a transient,
    a sub drop) climbing a minor line from 2 to 6 kills, pre-hits from 3, octave and air from
    4, a third hit from 5; a three-hit streak sound. `npm run soundcheck`: loudness of the
    first 0.5 s -18.6 (kill) -17.8 -14.5 -13.7 -12.3 -11.7 dB (kill + 2..6), rings 0.28 ->
    0.86 s, bass share 47-51 %, peak <= 0.93 after the limiter. `?sounds=1` plays them all.
    The gold frame is gone: clean white banners with a line drawing out, warmer per count.
  - Heal: 50 HP per scored kill (ring-outs too) in Team Deathmatch and Brawl, bots too, not
    in duels (`rules.killHeal`, `healKiller`); a green pulse on the bar and a soft sound.
  - Sniper pierce (`gun.pierce` 2, `pierceDamage` 0.8; others 0): after the first body the
    bullet goes on through up to 2 more, walls stop it, each body has its own head check
    (head 150, 120, 96; body 80, 64, 51). Each further piece is a `pierced` ShotEvent (no
    sound, no kick, not heard by bots), also online (protocol 11) and on clip tapes (the
    flag rides on the weapon field, saved clips keep their layout).
  - Bot types (`personality.ts`): rusher, flanker (was lurker), sniper, duelist (was jumper),
    support (new, follows its nearest teammate). `rollTeam` mixes them per match and per
    rematch: at most 2 of a type, 1 support, 1 sniper (2 from team size 5). Each type has
    how deep it goes, how often it goes straight there (scaled by level: Easy about 40 % of
    Insane) past far fights and callouts (this replaces the quiet-team pushes), and how
    much it likes the high ground; climbs rest 10-22 -> 6-14 s; teams walk less near the
    front (75 -> 40 % at most). Spawns: own half weight 10 -> 5. Enemy half, hard, 8 matches:
    Foundry 18 %, Freighter 31 %; 4 matches: Hollow Farm 20 %, Skyline Hotel 37 %. Enemies
    near a player in its base per minute: Foundry 2.63 (was 1.06 before the first pass), Freighter
    2.53 (1.97), Hollow Farm 2.26, Skyline Hotel 2.64. Flips per match: 4, 12, 2, 18 of
    about 90 respawns. High ground 1.3-4 % of the time: still low. Duels: hard vs medium
    29:7, insane vs hard 34:3.
  - Maps: Hollow Farm (`hollowFarm.ts`, theme `meadow`, 90 x 90 m) and Skyline Hotel
    (`skylineHotel.ts`, theme `skyline`, 76 x 60 m plus decks), Brawl and TDM, 34-35 draw
    calls. `Box.look`; surfaces dirt, planks, brick (6 -> 9 layers: +50 % texture memory);
    far hills and far towers instead of islands; 420 tufts of thin grass blades, render only,
    knee-low, not baked. Bots walk the ground floor (no slopes in the sim, steps need a
    jump): upstairs only by recoil climbs.
- **v3 M31 third pass (playtest: "Hollow Farm verbugt", sounds "random"):**
  - Kill sound: one sound in 5 stages (`kill`, `kill2`..`kill5`, each replaces the last), rising
    D5, F5, G5, A5, D6, 1 dB per stage, no spree chord. It was random because ring-outs had
    no kill event (no sound, no stage), falls did not end the count, and the 5-kill chord
    ignored the window. `GameAudio.ownKill` / `ownDeath`, `ModeSetup.onOwnRingOut`; a new
    match no longer continues a count. Measured: -22.7, -21.8, -21.1, -19.5, -18.8 dB.
  - The giant see-through leaves: far hills had no collision and could reach into the map.
    They now stay out (test by construction), and all shapes that are no boxes have hidden
    boxes close inside. `Box.hidden`, `Box.noShadow`, `LevelDef.scenery`
    (`src/render/scenery.ts`: leaves, cylinders, pitched roofs, thin details, hills), seen from
    both sides. `drawnFaces.test.ts`: no two drawn faces share a plane and area (the flicker).
  - Hollow Farm v2: hills, hedges and a hidden 40 m wall instead of the earth walls (bullets
    leave no mark on it), rounded trees, pitched roofs, a round silo, fences; houses with a
    back door and a way behind them; no checkered meadow; blades as triangles.
  - Skyline Hotel v2: 4 jump pads and stairs, a bridge, galleries, rooms and drops upstairs;
    `Waypoint.jumps` (one way), `mirroredGraph` knows floors; spawns on both floors; Brawl
    7 -> 10 bots. Measured (3 matches of 2 min, hard): upstairs 28.5 % in Brawl, 16.6 % in TDM,
    pads 9-14 launches per minute. Windows, lamps, planters; surface `plaster` (10 layers)
    and look `stone`; far towers with window rows.
  - Navigator: floors count in `nearest`; a walk starts at the nearest waypoint in plain
    sight, not through a wall (bots stood in room corners: 67 -> 25 samples standing still
    for 2 s on the hotel); under a waypoint upstairs it plans again. Enemy half, hard, 3
    matches: Foundry 21 %, Freighter 20 %, Hollow Farm 26 %, Skyline Hotel 44 %.
  - Light: Hollow Farm's and the hotel's shade darker and warmer, higher sun on the farm;
    hidden crowns and roofs cast the shadows.

- **v3 M31 fourth pass (complete, user approved 2026-11-05):** HUD/death menu,
  arena pool and populations, sticky threat-aware bot targets, hotel windows, kill sounds.
  - Audio: retained D5/F5/G5/A5/D6 roots, +1 dB stage gain and 3.5 s window. Main-note
    decays 0.24/0.28/0.32/0.36/0.40 -> 0.24/0.30/0.36/0.42/0.46 s. Triangle gain
    0.20 -> 0.17, octave 0.05 -> 0.012, new lower sine 0.14: less bright chime, more
    body. Transient cutoff 2600 -> 2100 Hz, gain 0.20 -> 0.16. Stage 4 octave answer
    0.35 -> 0.14; stage 5 has an original A-D-C-D cadence at 12/100/190/300 ms.
    These are the synthesis details of the approved warmer sound direction, not weapon tuning.
  - `soundcheck` now includes the actual high-pass and room reverb, seeded noise, clipping,
    stage loudness and finale duration checks, optional stereo WAV exports. Before/after
    files: `artifacts/audio/{before,after}/stages.wav`. Stage loudness before -> after
    (first 0.5 s, dBFS): -22.7/-21.7/-21.1/-19.5/-18.8 -> -23.3/-22.0/-21.1/-20.0/-17.9.
    New final stage rings 0.587 s above -40 dBFS; peak 0.82, with hit/shatter 0.821.
    Listening approval still belongs to the user. No reference audio is shipped.
  - Browser checks can use installed Chrome with `PLAYWRIGHT_CHANNEL=chrome` (this
    machine has no bundled Playwright browser). No new dependencies.
  - HUD: smaller Brawl/TDM scores, streak at 94 px, banners at 132 px in every combat
    mode. Pause and its submenus suppress the death layer without resetting death/respawn.
    Seven browser checks cover HUD spacing at 1280x720 and 960x540 and menu transitions.
    Duel clock retains its 62 px offset with smaller text; the score-to-clock gap is tested too.
  - Hotel windows: single double-sided planes 6 cm from walls, frames 3 cm; removed
    coplanar rear faces and overlapping thin solids. Tests now cover the window scenery
    and the actual generated quad. Skyline thumbnail refreshed. Check: 390 tests green.

  - Bots: shared pure target policy in Brawl/TDM. Commitment 0 -> 0.8 s (48 ticks),
    interrupted by target death/lost sight or a visible recent attacker able to kill now.
    After commitment, cost is distance * (1 + visible HP / max HP) / 2, retaining the
    current-target 0.75 and spawn-protection 3 multipliers. Recent damage weights cost by
    own HP / max HP; no player-seat preference, no hidden HP, seeded/tick-only behavior.
    Damage triggers immediate reconsideration; respawn clears stale attackers. Eight
    regression cases cover finishing wounded bots, approach, survival, LOS and seat symmetry.
    Typecheck, lint and all 404 unit/integration tests pass.
  - Arena pool: all seven combat maps in Duel (offline/online) and Brawl; TDM keeps
    Foundry, Freighter, Hollow Farm and Skyline Hotel. Approved Brawl populations:
    Plaza 4 -> 4, Twin Spires 5 -> 5, Sky Crown 5 -> 6, Foundry 6 -> 8,
    Freighter 7 (previously unavailable) -> 10, Hollow Farm 7 -> 9, Skyline 10 -> 10.
    TDM 4v4 -> 5v5 / 6v6 / 5v5 / 5v5 in that map order, including the player.
    Menu, intros, actual rosters and headless tools use those same map facts.
    Sky Crown needed two extra valid spawn points for seven fighters; Brawl now excludes
    occupied spawn points before considering a hidden fallback. All populations start separately.
  - Online map selection now reaches the server. Guests inspect the room's map before
    building the scene, without taking a seat; the host's choice overrides a guest URL.
    Unknown rooms show an explanation and a main-menu link. Protocol 11 -> 12: restart
    the server with this build. Server integration tests create/inspect/join all seven arenas.
  - Headless comparison (same seeds/difficulties, populations and target policy changed
    together): all 14 Brawls finished. Easy Foundry 13.4 -> 17.4 kills/min, Hollow Farm
    12.8 -> 18.8; Freighter now 21.4. Two hard TDM matches per map: kills/min before ->
    after Foundry 19.0 -> 24.7, Freighter 14.0 -> 19.5, Farm 16.4 -> 19.1, Hotel 15.9 -> 20.2.
    Spawn deaths within 3 s: 1.1 -> 1.7%, 0 -> 0.6%, 0 -> 0%, 0 -> 0%. First kill is
    not uniformly sooner (Hotel 4.2 -> 8.7 s); these small samples are not a feel verdict.
    Average tick cost after: Brawl 0.020-0.300 ms, TDM 0.095-0.301 ms; not GPU frame times.
    Logs: artifacts/brawls-{before,after}.txt and artifacts/tdms-{before,after}.txt.
  - Browser validation fixes: menu expectations reflect seven arenas plus Random; room errors
    are checked by their visible explanation and back link. Initial light baking gets 15 s
    in the old smoke/pause checks. Preview captures wait for the actual hotel scene and
    instrument the exact Vite module URL (including HMR timestamps); four orbit views inspected.
    The two-client network test waits for initial spawn facing and renders at 640x360:
    at full resolution SwiftShader ran roughly 8-10 FPS, below the 12 FPS needed for the
    existing five-ticks-per-frame catch-up cap. All movement, hit, score agreement, zero
    unexplained corrections and respawn checks remain. No network timing or sim tuning changed.
    Temporary baseline worktree/configurations removed; no added dependencies.
  - Final validation: `npm run check` passes (TypeScript, ESLint, 404 tests / 63 files),
    production build passes. All 99 browser cases passed across the full sweep and targeted
    reruns (not one clean parallel run). Final online/map selection run: 5/5 in 1.3 min,
    including a real two-client hit/respawn and simulated 80 +/- 20 ms lag. HUD, hotel
    orbit, combat scoreboards and online screenshots inspected. One parallel run logged
    transient resource 404s in two movement tests; isolated reruns kept error assertions
    and passed. Audio checks and 14 Brawl / 8 TDM headless matches completed as above.

- **Hollow Farm v3, section 1 (playable layout, awaiting user review).** Rebuilt as a
  terraced farm with a central packing yard, a sheltered dry cut 2.4 m below it, and a
  stone terrace 2.4 m above. Ground colors move from bright grass to muted olive,
  gravel and limestone. The open packing shed and staggered walls break sightlines.
  Mirrored team bases have screened spawns. Four jump pads (9 m/s east, 12 m/s up)
  connect the uphill routes, with separate downhill ledges. All 64 bot waypoints connect.
  level validation, pad landings, and 12 additional pad-edge/drop scenarios pass.
  - Geometry version 2 -> 3, same arena ID and match populations. Movement and bot rules
    are shared as before. Client and server must use the same map build in online play.
    Old clips store only the map ID and will render against the current geometry.
  - Three Hard bot-only rounds per mode and version, seeds 1-3. Kills per minute
    (total kills / total time) Brawl 28.8 -> 36.2, TDM 19.5 -> 24.3. Mean first kill
    Brawl 1.2 -> 2.8 s, TDM 6.0 -> 6.5 s. Deaths within 3 s of spawning Brawl
    20/372 -> 23/355, TDM 0/284 -> 0/264. All matches finished. Headless tick time
    averaged about 0.05-0.06 ms on v3. Logs: `artifacts/hollow-farm-{before,after}.jsonl`.
  - `npm run metrics` measures a 1.05 m normal jump, 4.69 m sprint jump and up to 7.38 m
    rise with two recoil charges. `npm run check` passes all 408 tests. The production build
    and targeted map browser tests (3/3) pass. Inspected the overview and three routes in
    screenshots. The browser budget check measures 28 draw calls. The full Playwright
    suite passes all 99 cases in one run with installed Chrome and SwiftShader.
    The menu thumbnail still shows v2. Final vegetation, light, material detail and
    thumbnail belong to the second section after user feedback.

### Hollow Farm v4: compact courtyard revision (user review checkpoint)

- Replaced the rejected three-band terrace layout with a compact farm based on v2's
  barn, houses, garden and silo landmarks. Footprint 90 x 90 -> 66 x 66 m (46.2% less
  area). Shorter rotations and building-defined sightlines replace broad empty lanes.
  Ground routes connect through the barn's side doors and around the service core.
- A 2.4 m loft crosses the barn, with two opposing lifts and two side drops. The
  entrance screens interrupt ground-level shots through the entire barn. The loft
  grew from an isolated side perch into a central passage during validation. All
  72 waypoints are mutually reachable, including houses and both loft entrances.
  Two map lifts replace four terrace lifts: vertical launch remains 12 m/s; horizontal
  launch is 9 m/s east -> 8 m/s toward the barn. The matched landing distance and
  generous pad footprint make entry reliable. No shared movement, combat or bot tuning changed.
- Muted plaster, timber, limestone and gravel, with narrow olive garden beds. Only
  Hollow Farm's scenery uses lower hills (45% of previous height), 32 distant tree
  masses instead of 130, no grass-tuft scatter and no distant green block mountains.
  Other maps retain their render paths. The actual scene is used for the new menu
  thumbnail, generated with `npm run thumbs -- http://localhost:5173 hollow-farm`.
- Added 21 map regression cases: complete graph connectivity, 18 pad-center/edge
  landings in the real simulation and two loft drops. Updated map-specific browser
  camera positions and boundary check. `npm run check`: 427/427 tests, 64 files.
  Production build passes, with the existing large-chunk warning. Inspected the final
  overview, yard, garden and loft screenshots and the regenerated thumbnail. The
  browser measures 26 draw calls (budget < 100). Movement metrics remain unchanged:
  1.05 m normal jump, 4.69 m sprint gap, 7.38 m rise with two recoil charges.
  Full browser regression: 91 passed in the parallel run, three timeouts (Plaza clip
  startup, Freighter TDM deploy, world screenshot scenario), five dependent solo
  cases not run. All eight outstanding cases passed serially without product code
  changes (4.1 min), completing all 99 browser cases. Logs:
  `artifacts/hollow-farm-v4-e2e{,-rerun}.txt`.
- Three Hard bot-only matches per mode, seeds 1-3, unchanged populations (9 Brawl
  bots, TDM 5v5). All six finish. Compared with v3, aggregate kills/min Brawl
  36.2 -> 32.0, TDM 24.3 -> 21.3; mean first kill Brawl 2.8 -> 3.5 s, TDM
  6.5 -> 4.4 s. Spawn deaths within 3 s: Brawl 23/355 -> 7/383, TDM 0/264 -> 0/263.
  These are deterministic bot samples, not evidence of human game feel.
- Usage samples once per second include living bots airborne above the loft, not
  only grounded frames. TDM loft visitors after the first two seconds of a life:
  9, 8, 8 of 10 fighters; 25, 19, 14 entries. Brawl visitors: 7, 4, 3. All three
  combat routes are used. Loft occupancy remains lower than the larger ground
  routes and should be checked in the user playtest. Logs are in
  `artifacts/hollow-farm-v4-usage.jsonl`; reproduction helper is
  `artifacts/hollow-farm-usage.ts` (ignored local instrumentation).
- Geometry version 3 -> 4, same arena ID and populations. As before, old clips store
  only a map ID, so they render against the new geometry. Online peers must use the
  same map build. Stop here for user feedback, with no further map or gameplay work.

### Hollow Farm v4: natural palette and surface polish

- User accepted the compact layout and requested a less drab, greener appearance
  without the original map's saturated green or additional rendering cost. Changed
  only Hollow Farm's colors: sage/olive hills and garden, warmer timber, light lime
  plaster, pale gravel and limestone, dark slate-green roofs and cooler silo metal.
- The level surface material selects a farm-only texture scale (4 -> 3 m per repeat)
  and detail strength (1 -> 0.72). Finer patterns and softer joints use the existing
  textures and shader samples. Other maps keep 4 m / full detail. Existing noise,
  edge treatment, light baking and quality presets are preserved. No new assets,
  plants, meshes, dependencies or simulation changes; regenerated the map thumbnail.
- Compared the complete collision boxes, spawns, pads and navigation against the
  pre-change snapshot: identical. Geometry version remains 4. The accepted map
  size, floor heights, movement and match populations are unchanged.
- Before/after static-scene benchmark on Intel Graphics through Chrome/D3D11,
  1280 x 720, fixed yard camera, 30 warmup frames and 90 measured frames, with a
  synchronous pixel readback to include submitted rendering work. Median Low
  1.5 -> 1.4 ms, High 2.7 -> 2.8 ms; High p95 3.6 -> 3.6 ms. This is a controlled
  scene measurement, not whole-game FPS or a guarantee across hardware.
  Static scene: 7 draw calls, 31,526 triangles and 2,541,884 geometry-buffer bytes
  before and after. Surface texture arrays remain 512 px / 10 layers on Low and
  1024 px / 10 layers on High, with the same lightmap dimensions and texture counts.
  Logs and comparisons: `artifacts/farm-art-{before,after}-metrics.json` and PNGs;
  local reproduction helper: `artifacts/farm-art-bench.ts` (ignored instrumentation).
- `npm run check`: 427/427 tests. Production build passes with the existing large-chunk
  warning. Full browser suite: 99/99 passed in one run (8.7 min, two workers). Inspected
  the actual in-game overview, yard, garden and loft screenshots and refreshed thumbnail.
  In-game draw calls remain 26. No new known functional issues; whole-game FPS on the
  user's preferred settings remains a manual comparison. Stop here for visual feedback.

- Menu polish: Duel, Brawl and Team Deathmatch show their start instructions once per
  browser profile. Later starts keep the title and start action. The map picker sorts
  arenas by the displayed footprint area (smallest first), with Random at the end.

- Weapon model polish: chamfered pistol and SMG parts, a framed sniper eyepiece and a
  more distinct knife bevel. The weapon view aligns open sights from the model's
  front sight tip and both render scales. The SMG muzzle effect follows its new crown.

- Hollow Farm uses neutral gravel-colored dust for bullet impacts so shots no longer
  inherit the meadow's green dust tint.

- Knife view: four fingers and a thumb wrap the forward grip. The hand and knife
  share a wrist pivot at the cuff, with alternating diagonal cuts and a smooth return
  to rest. The render animation still lasts 0.38 s and uses the existing attack event.

- Knife follow-up: seated the blade root inside the guard in the shared model. The
  blade rests straighter and thrusts toward screen center with a short extension and
  eased recovery. Render duration remains 0.38 s.

- Graphics pass across the shared surface textures and main menu. Tile and stone
  joints are narrower, concrete and wood have finer grain, and metal and gravel
  have softer relief. Fixed missing plaster normal strength and added a regression
  check. Surface cache v4 regenerates on first use. Texture dimensions, layers and
  shader samples keep their existing budgets.
- Regenerated all seven arena thumbnails at 480 x 270. Total JPEG size 135,716 ->
  145,730 bytes. Picker cards use a full 16:9 preview and more legible metadata.
  Mode cards use an opaque fill instead of a backdrop blur. Checked the picker at
  1280 x 720 and map selection at 960 x 540 in Chrome.
- Paired static render comparison (Intel/D3D11, 1280 x 720, 120 readback samples per
  variant). Draw calls and triangles stayed at 6 / 8,204 on Plaza and 4 / 22,754 on
  Freighter. Median / p95 ms, old -> new: Plaza Low 3.0/4.3 -> 3.0/4.1, High
  3.2/4.6 -> 3.8/4.5; Freighter Low 2.7/3.1 -> 2.8/3.1, High 3.0/4.2 -> 2.7/4.5.
  The mixed timings are specific to fixed scenes. Gameplay FPS is still a manual
  comparison. See `artifacts/graphics-polish/paired.json` and the menu screenshot.

- Weapon HUD: position the reload bar below the ammo readout without shifting the
  weapon name, slots or ammo in any mode. The weapon browser test checks the position.

- Kill stage timbre pass: transient cutoff 2100 -> 2250 Hz and gain 0.16 -> 0.18
  for a firmer attack. Stages 1-4 shift 0.02 gain from sine to triangle; stage 5
  favors the lower octave with a short brass-like overtone. Pitches, onsets and
  decay times stay the same. Browser soundcheck passed: -23.3/-22.1/-21.1/-20.0/
  -16.9 dBFS, finale still 0.587 s above -40 dBFS, mixed peak 0.771 without clipping.
  Audition: `artifacts/audio/punch/stages.wav`.

- Reference-driven kill sound pass: the attached MP3 has 69% of measured active
  spectral energy below 150 Hz. The previous stages had 3-5%; the new ones have
  51-77% using the same analysis. The motif is voiced one octave lower over a
  sub-bass layer. Crunch cutoff/gain 2250 -> 2700 Hz / 0.18 -> 0.24 and impact gain
  0.34 -> 0.54 give a firmer attack. Note intervals, onsets and main decays are
  preserved. Soundcheck passed; stage 5 lasts 0.583 s above -40 dBFS and the
  loudest tested peak is 0.816. WAV reel: `artifacts/audio/reference-voicing/stages.wav`.

- Reference timbre revision: the MP3 repeats a low impact near 94 Hz with a tail
  around 47 Hz. The synth now uses a 104 -> 92 -> 47 Hz body, independently damped
  sine resonances and a short filtered attack per note. The four-note finale and
  stage timings retain their original onsets. The same spectrum analysis measures
  74-75% of active energy below 150 Hz (reference: 69%). Soundcheck passed with
  peak 0.857 and a 0.598 s finale above -40 dBFS. Reel: `artifacts/audio/reference-impact/stages.wav`.

- Kill sounds now use the selected **Glutstoss 11** mix in its original key. Four
  muted guitar chords lead into the finale's riff and drop-D power chord. The
  five stereo cues are synthesized locally, prepared in a worker on audio unlock
  and played through the existing SFX mix. The 48 kHz render matches the approved
  WAV within one 16-bit sample step. No audio files ship with the game.
  Browser soundcheck measured -19.1/-18.2/-17.1/-16.6/-14.0 dBFS and a maximum
  peak of 0.886, including layered kill, shatter and hit sounds. The finale's
  audible tail goes from 0.598 to 1.095 s above -40 dBFS for the approved longer
  resolution. Try all five cues and the layered streak in `?sounds=1`.

- SMG movement: confirmed hits on upward-facing level surfaces get 1.1 -> 1.2 m/s
  recoil per shot for slightly more height and travel. Wall, enemy and missed shots
  retain 1.1 m/s. In a fixed 45-degree jump and three-shot burst, rise was 1.67 ->
  1.74 m and horizontal travel to landing was 1.73 -> 1.97 m. Protocol 12 -> 13
  keeps clients and servers on matching simulation and map builds. Prediction
  uses level geometry to keep recoil stable when the interpolated opponent moves.
  The server flags enemy hits that block the floor boost so corrections are attributed.
- The bound clip key remains active through the final killcam fade, including
  after mouse unlock. The existing match tape is saved and the toast stays visible.
- Hollow Farm v5: the barn and farmhouse roofs use flat, slate-colored decks with
  matching visible surfaces and collision. The former highest walkable elevations
  are retained (8.7 and 5.7 m). Existing loft routes and spawns remain. Refreshed
  the map thumbnail.
- Kill streak window 3.5 -> 4.0 s (210 -> 240 ticks), shared by audio and HUD.
  The test covers the exact boundary and the first tick after it.

- Approved follow-up: SMG floor recoil 1.2 -> 1.6 m/s per shot (base 1.1 plus
  0.5 floor bonus). A jump with three shots straight down reaches 2.16 -> 2.66 m;
  the pistol reaches 5.67 m in the same firing interval. At 45 degrees the SMG
  rises 1.74 -> 2.03 m and travels 1.97 -> 2.87 m before landing. Protocol 13 -> 14.
- Knife view now has a lower, outward right-hand stance, a closed glove with joined
  finger pads and a relaxed left fist. The right forearm shares the wrist pivot
  with the hand and blade. A 0.38 s wind-up, diagonal cut and recovery replaces
  the forward thrust. The arm-free locker preview keeps its presentation.
  `check` passes all 435 tests and the production build passes. The focused
  weapons E2E passes; real Chrome input also checks single and held clicks,
  recovery and the locker. Inspected before/after screenshots in
  `artifacts/knife-reference/`. The sampled Hollow Farm scene with the knife uses
  39 draw calls (budget 100). Hardware FPS and perceived boost strength need playtesting.

- Knife animation follow-up from the two user videos: the accepted ready stance
  feeds a 0.72 s draw/flip/catch, a forward slash on primary fire and a forward
  stab on secondary fire. Attacks can interrupt the flip with a short blend.
  The right sleeve follows the moving cuff from a fixed elbow on the right.
  Knife motion lives in its own render module and reuses its pose/vector storage.
- Right mouse now attacks with the knife. Quick taps are latched to the next tick;
  holding repeats at the existing 0.45 s interval. Both attacks use 55/80 body/head
  damage and 2.6 m reach. Older replay configs omit the new capability flag and
  retain their previous aim-button behavior.
- Secondary attacks travel through shot events and the network, and are stored
  independently of piercing in clips and the final killcam. Old shot tapes still
  decode as primary attacks. Protocol 14 -> 15 requires matching client/server builds.
  `check` passes 446 tests in 66 files; build and the weapons browser test pass.
  Chrome input checks cover short/held clicks, rapid switching and interrupting
  the flip. Forward travel at the attack pose is about 0.20 m for the slash and
  0.31 m for the stab in model space. The sampled scene uses 38 draw calls.
  Frames and a short preview are in `artifacts/knife-actions/`; inspected flip,
  catch, ready, slash and stab. The finger catch and sleeve silhouette still need
  user review at normal speed.

- Knife reference correction: rebuilt the draw around the index/thumb contact point,
  with jointed finger skinning and a changing roll plane beside the sleeve. Hand
  rotations use quaternion interpolation; hand travel has continuous velocity
  between authored poses. The visible draw lasts 0.72 -> 0.90 s; slash and stab
  recovery last 0.38 -> 0.55 / 0.66 s to follow the supplied video phases.
- The right wrist and sleeve now share one curved, uncapped surface whose opening
  stays outside the view. The knife-specific cuff seam was removed. Finger joints
  retain their pinch while the other fingers release and close. Vertex buffers,
  vectors and quaternions are reused during animation. The two new render modules
  handle the fingers and sleeve independently from motion sampling.
- Added geometry regressions for a stable grip pivot, blade/sleeve clearance and
  keeping the sleeve opening offscreen in every phase. Detailed reference crops
  are in `artifacts/knife-detail-reference/`; the new capture and sampled poses
  are in `artifacts/knife-correction/`. Visual similarity still needs user review.

- Knife reference correction after visual rejection of the first roll: rebuilt the
  grip around the index/thumb contact, with jointed fingers sharing one skinned
  mesh. The draw uses a varying roll plane beside the forearm and a 0.90 s
  raise/roll/catch/settle sequence (previously 0.72 s). Authored attack paths follow
  the supplied videos' forward strike, leftward follow-through and low recovery.
  Visible recovery is 0.55 s for a slash and 0.66 s for a stab (previously 0.38 s).
- The right sleeve is now a single curved surface extending into the glove, with
  its open base outside the view. Position curves have continuous velocity;
  hand orientation uses quaternion interpolation. Animation storage is reused.
  Geometry regressions check blade/sleeve clearance, the fixed grip contact,
  continuous cuff position and the offscreen sleeve opening throughout all actions.
- Validation: `check` passes 448 tests, build and the focused weapons E2E pass.
  Native Chrome mouse checks cover single/held clicks, both attacks, quick switching
  and interrupting the draw. Inspected the sampled phases; at most 39 draw calls
  in the sampled scene. Reference crops: `artifacts/knife-detail-reference/`.
  Updated still-camera preview: `artifacts/knife-correction/preview.webm`.
  Visual approval of the new roll, finger contact and right attack is pending.

- Knife motion refinement: reduced the draw's raised-hand arc and final settle
  overshoot. Both attacks now use compact forward paths and a direct recovery.
  The slash's farthest sideways offset is 0.38 -> 0.17 m; the stab's is 0.43 ->
  0.17 m in model space. Large hand inversions were removed; the stab's authored
  yaw peaks at 0.95 rad. Added regression bounds against a half-turn wrist pose
  and excessive sideways travel. Updated preview: `artifacts/knife-natural/preview.webm`.
  Validation passes: 448 tests, production build, focused weapons E2E and native
  mouse-input checks for single/held attacks and interrupting the draw. Inspected
  draw, slash, stab and recovery captures; visual approval remains with the user.

### Arena round limits, menu refresh and loading performance (2026-11-07)

- User-approved match limits are resolved once at live match setup, from
  `ARENA_ROUND_SECONDS` in `src/sim/config.ts`, shared by offline games, online
  rooms and lobby descriptions. Plaza/Twin Spires duel 60 -> 120 s; Sky Crown
  60 -> 180 s; Foundry/Freighter/Hollow Farm/Skyline Hotel 60 -> 240 s.
  Brawl stays 300 s on Plaza/Twin Spires, becomes 360 s on Sky Crown and 480 s
  on the four larger maps (previously 300 s). TDM 480 -> 600 s. Intended effect:
  more encounters and comeback time, especially across larger arenas. Kill goals,
  bots, weapons and movement tuning are unchanged. Raw/custom sessions and recorded
  config formats keep their existing behavior; no protocol change is required.
- Menus share graphite panels, restrained warm accents, consistent typography,
  buttons, focus outlines and low-window scrolling. Includes lobby/map/mode pickers,
  locker, profile, settings, guide, clips, pause, match start/results and voting.
  Settings have a persistent category sidebar, scrollable content and visible Back.
  No external fonts, dependencies or extra blur passes were added.
- Locker/profile borrow the existing menu WebGL canvas and renderer. Switching
  screens returns that canvas and restores the renderer's tone mapping, pixel ratio
  and clear alpha. Only the active screen renders; background map warm-up pauses
  during modal screens. A gun is built individually and cached across weapon/skin
  changes; skin colors and animated emissive values are reset on selection. Replaced
  profile meshes/materials are disposed. Canvas dimensions are compared at rounded
  device-pixel sizes, including fractional Windows scaling.
- Follow-up request: improve Freighter and all-map loading/re-entry. The menu now
  restores IndexedDB light bakes, deduplicates simultaneous preparations, prepares
  the selected map before drawing, uploads textures before its first render and
  warms additional maps one at a time. Previously it baked the initial preview
  synchronously and queued every other map again on each menu visit.
- Light baking reuses the exact repeated sun/ambient ray directions in double
  precision. Compared against the previous implementation on all seven arenas at
  High light detail: atlas pixels, face rects and texel sizes are byte-identical.
  Recorded CPU bake times fell on all seven maps in that comparison, e.g.
  Freighter 1649 -> 1452 ms, Foundry 306 -> 213 ms; runtime quality presets unchanged.
- Chrome headless, native GPU, 1280x720, High, fresh per-map browser context:
  Freighter first load 3845 -> 3282 ms, reload 644 -> 622 ms, menu return 2706 ->
  680 ms. Other menu returns: Plaza 523 -> 552 ms, Twin Spires 582 -> 644 ms,
  Sky Crown 736 -> 634 ms, Foundry 1014 -> 642 ms, Hollow Farm 1109 -> 635 ms,
  Skyline Hotel 1483 -> 655 ms. Warm game reloads measured 485-680 ms. There
  were zero new light-bake worker jobs on every warm reload/menu return, instead
  of six redundant menu jobs. These are local single-run comparisons, not FPS
  or cross-device guarantees. Artifacts: `artifacts/menu-refresh/`.
- Locker A/B against the unchanged HEAD in a separate local server, Chrome native
  GPU, 1440x900 and DPR 1.25, after the loading overlay disappears: first open
  441 -> 42 ms until the next painted frame (click handler 353 -> 1 ms); after
  four idle seconds, 127 -> 31 ms. Reopening measured 20 ms. Repeated locker /
  profile / profile-tab switches preserve the same canvas. Verified Settings at
  960x540 with DPR 1.25 and direct `?menu=clips` entry/back without a stuck loader.
- Validation: `npm run check` passes 457 tests in 68 files; production build passes.
  Full `npm run test:e2e` passes 99 tests using installed Chrome, native GPU and one
  worker (three concurrent software renderers overloaded this notebook). Two
  focused menu regressions also pass after adding canvas hand-back assertions.
  Inspected lobby, map picker, locker, profile, settings at normal/low height,
  match results and the generated arena captures. In-game draw-call budget checks
  pass at both Low and High. No real-hardware gameplay FPS claim is made.

### Warm menu palette and lobby polish (2026-11-07)

- User-approved follow-up to the menu refresh: retain the layout and return all menu
  surfaces, input fields, preview stages and overlays to warm dark browns/cream text,
  matching the existing loading screen and page transition. No gameplay, rendering
  quality, round limits or dependencies changed.
- The lobby mode stripe now uses the selected mode's existing color: Duel gold,
  Brawl orange, Team Deathmatch blue, Practice green. The duplicated size/dimensions/
  mood line above the background arena title is removed; the map tile keeps its facts.
- Top-bar vertical padding 18 -> 14 px (8 CSS px less total height). Lobby padding
  reserves 14 px beside the scrollbar, including the narrower desktop layout, so
  cards and buttons no longer meet the scroll thumb.
- Start screens for all three combat modes use free-standing titles/actions over
  a warm vignette instead of a wide panel. Results retain their structured panels.
  Start/countdown overlays stay hidden until the loading veil is fully removed,
  preventing two overlapping sets of text during the fade.
- Extended existing browser checks for all four mode stripe colors, removal of the
  duplicated map line and the lobby's scroll gutter. Screenshots and review captures:
  `artifacts/menu-polish/`. User review of the warm palette and free-standing start
  screens is the next step.
- Validation: `npm run check` passes 457 tests, production build passes and 11
  targeted browser tests pass (menus, all mode stripe colors, gutter, profile,
  guide, settings and duel/TDM start/result flows). Inspected captures at 1280x720
  and 960x540 with DPR 1.25. Native Chrome review reports no page errors and
  verifies hidden start text during the loading veil and no start-panel border.

### Online room menu and connection-state redesign (2026-11-07)

- Replaced the inline Create/Join strip with a dedicated warm-brown Online duel
  menu. Host/join cards are separate; the selected arena is shown, the code field
  accepts six digits and Join is disabled until valid. Escape/Back returns to the
  main lobby without rebuilding its renderer.
- Online status now owns one responsive modal for connecting, waiting, opponent
  departure, unavailable server, disconnection and server errors. Buttons use
  border-box sizing and stay within the card, including at 640x360 / DPR 1.25.
  Room codes are selectable and can be copied; invite links retain the explicit
  server override and discard clip, debug and simulated-lag parameters. Clipboard
  denial has an inline fallback message. No external dependencies were added.
- Waiting/error states release pointer lock and hide game HUD, pause/submenus,
  death/killcam layers and ping beneath the online modal. Starting a round removes
  the modal; the existing Click to play pause entry captures the mouse. Prediction
  sends idle inputs while a blocking online state is visible and stops driving a
  closed transport. The authoritative sim, protocol and game tuning are unchanged.
- A specific server/network error survives the subsequent close event. Connection
  establishment has a 10 s response timeout. Local unavailable-server help uses
  `npm.cmd run server`; hosted clients receive a nontechnical retry message. Retry
  reloads the current room request; a host creates a fresh room rather than resuming
  a lost match. Invalid room discovery uses the same modal instead of an ad-hoc row.
- Room sharing works within the existing server's reach. A localhost invite remains
  local to that computer; public hosting and matchmaking are still separate work.
  Captures: `artifacts/online-menu/`. Next step is user review of room entry, waiting
  and error screens; do not start another milestone automatically.
- Validation: `npm run check` passes 458 tests in 69 files; build passes. Nine
  targeted browser scenarios pass, including normal online play, simulated latency,
  cross-map joining, unknown/full rooms, create/join form validation, copy actions,
  unavailable-server retry, actual opponent departure/replacement and a dropped
  connection. Copy API calls are captured by a test clipboard to preserve the OS
  clipboard. Inspected entry/waiting/error/departure captures at DPR 1.25, including
  640x360 containment. A final real two-client duel was rerun after file updates,
  with no concurrent edits, and passes. Tests read codes only after loading finishes.

### Public server preparation (2026-11-08)

- User bought a netcup VPS (Nuernberg, 2 vCores, 4 GB, Ubuntu 24.04) and wants the game online
  on a subdomain; the website stays with its provider and links to it later (another session).
  Domain name and first deployment are still open.
- Server hardening. Measured before the fix: one `GET /%E0%A4` or one WebSocket message `null`
  ended the whole process. Now: bad requests get a status code, bad messages an error;
  socket errors (oversized message, invalid frame) stay with that client; a throwing handler
  costs its connection, a throwing room only that room. Static files moved to
  `staticFiles.ts` (GET/HEAD only, safe folder check).
- Limits (`src/server/limits.ts`, values are decisions, not tuning): 400 connections, 12 per
  address (IPv6 by /64), 100 rooms, 30 bot rooms, 30 create/join/inspect per minute and
  address (also slows code guessing), 200 messages/s per connection (empty input batches
  skipped the old input limit), 60 s without a seat, 15 min idle room, 15 s heartbeat,
  1 MB send queue. `TRUST_PROXY=1` reads the last X-Forwarded-For entry; without a proxy
  localhost is exempt, so dev and e2e behave as before. No gameplay or protocol change.
- `Room.leave(index, peer)`: a late close of a kicked client cannot remove whoever took the seat.
- `npm run roomcost` (no WebSocket/TLS overhead, dev machine; 2 fake clients firing): 0.17-0.80 ms
  CPU per room-second with two people, 0.47-3.07 ms with a Hard bot (Skyline Hotel worst),
  17-19 kB/s per player. So the 100 / 30 room caps stay far below one core. Rerun on the VPS.
- Deployment: `compose.yaml` (game on 127.0.0.1:8787, read-only, no capabilities, 1 GB; Caddy
  with automatic HTTPS, compression, cache headers), `deploy/Caddyfile`, `npm run deploy --
<ssh-host> [commit]` (git archive over SSH, no GitHub needed). German guide for a beginner:
  `docs/VPS-ANLEITUNG.md`.
  - Decision: Caddy in compose with host networking instead of installed on the host (one
    command for everything) and instead of a published port (Docker's IPv6 proxy would show
    all IPv6 visitors with one internal address and break the per-address limits).
  - Decision: Ubuntu's docker.io packages, so automatic security updates cover Docker too.
  - Decision: no access logs, no visitor addresses in logs.
- Validation: `check` 485 tests in 70 files. Full `test:e2e` 99/99 in one run (installed
  Chrome, one worker). Rehearsal without Docker: clean `git archive`, `npm ci`, `same-host`
  build, the Dockerfile's command with `TRUST_PROXY` and `ALLOWED_ORIGINS`: page, assets and
  health answer, bad URL 400, traversal 404, foreign origin 401, an online room with a server
  bot loads in the browser without console errors.
- Not verified, no Docker or server here: the image build on Linux, read-only container, Caddy
  and its certificate, DNS, the guide's commands on a real VPS, real internet latency.

### Imprint and privacy links, live-site check (2026-11-08)

- The game is live at https://recoil.alexgaitanidis.de (VPS, Caddy, compose) and the portfolio
  links to it (no iframe). User request: permanent "Impressum" and "Datenschutz" links
  (https://alexgaitanidis.de/impressum.html, .../datenschutz.html#recoil), new tab with
  `rel="noopener"`, also in the pause menu. Done in `src/ui/legalLinks.ts`: a footer row
  under the lobby in the main menu (grid row 3, so it never covers a button; the column
  scrolls above it, also at 960 x 540) and a line under the pause panel. Storage keys and
  saved data untouched. Tests: unit test, `e2e/legal.spec.ts` (hrefs, new tab, visible without
  scrolling at 1280 x 720 and 960 x 540, pause menu). Needs a deploy to go live.
- User feels the game runs "less clean" since the server. Measured (installed Chrome,
  RTX 3060, headless, 1600 x 900, same build): live site vs local production build show no
  difference. First frame: menu first visit ~1.9-2.0 s (empty cache), later 0.43-0.46 s; game
  0.3-0.6 s; 2-3 frame gaps above 34 ms (worst 0.1-0.4 s) in the first seconds, the same
  locally; then ~200 FPS with the uncapped headless loop. Served: zstd/gzip (JS 477 kB instead
  of 1.27 MB), assets cached for a year, response ~0.1 s. So the server path adds nothing
  measurable. Not measured: frame pacing inside a running match, other browsers and GPUs.
  Likely causes still open: an empty IndexedDB cache on the new address (first visit), the
  load-time hitches above, or changes in the latest commits.

### Fullscreen and pause-menu fixes (2026-11-08)

- User: pressing Play on the portfolio no longer gives fullscreen (the game now opens as a
  plain tab on its own address). The game had no fullscreen of its own. New
  `src/input/fullscreen.ts`, setting `fullscreen` (Video tab, default on, also for saved
  settings), a pause-menu button that also changes the setting. Capturing the mouse asks for
  both in one click. Decisions: default on and no `?fullscreen=1` link parameter, because
  every page load ends fullscreen anyway (main menu -> level, next map), so the game has
  to ask at each start; the pointer lock is requested first because fullscreen uses up
  the click. Keyboard Lock on Escape (Chrome, Edge): Esc only pauses and stays in fullscreen,
  holding it leaves; the page releases the mouse itself, which also avoids Chrome's second of
  refused re-lock after Esc.
- Bug found by the new test, live since 39d77f4 (2026-11-05): the rule lifting settings and
  guide over the pause overlay only applied to `.duel-mode`, so in playground, time trials and
  aim training their clicks reached the backdrop and resumed the game. Now in every mode.
- Pause overlay scrolls in a low window (it was centered and cut off top and bottom), and
  is more compact up to 720 px height.
- Real-browser result (user, 2026-11-08, live site): one Esc press leaves fullscreen and opens
  the pause menu, the next click on play enters fullscreen again; the user is happy with that.
  So the Keyboard Lock hold-Esc behavior described above did not take effect in the user's
  browser (cause not investigated; Playwright's key presses never reach the browser's own
  Esc handling, so the test could not show it). The code stays, it does no harm. Firefox and
  Safari have no Keyboard Lock and were not tested.

### First real online tests: stuck rounds, classes, input fixes (2026-11-08)

- User, playing online: after a rematch and sometimes at a duel start nobody could move, and
  the rematch hung; sometimes one player had no SMG while the other did; the wheel went the
  wrong way; side buttons no longer worked as controls; settings jumped to the top.
- Stuck rounds had two causes, both reproduced first in `src/net/roundStart.test.ts`
  (virtual time; each cause alone makes it fail). Client: `ServerClock` kept extrapolating
  while a host waited, and a rematch restarts the server at tick 0 while the estimate stayed
  on the old round; with 10 % blending the client predicted thousands of ticks ahead, the server
  refused its inputs as "future" and every snapshot replayed thousands of ticks (the hang). So
  it depended on how long the host had waited. Now `start` resyncs the clock, and a measured
  gap above 1 s snaps instead of blending. Server: `TickOrder` and `ack` survived `Room.start`,
  so after a tick reset every input counted as a duplicate; now reset per round.
- Decision: no classes online, everyone has every gun, like offline duels (the user's choice
  for those in v3 M30; PROGRESS said online keeps them "until the online test"). Cause of the
  missing SMG: a guest's seat started the round before its pick arrived (free choice), while
  the host stayed limited to its class. `loadout` message gone, protocol 15 -> 16. The server
  bot still takes one gun per round. Easy to bring back if classes are wanted later.
- Rematch shows "Waiting for your opponent…" after the key press (it needs both players).
- Wheel: with a limited gun set it always stepped forward. Now up = lower number, down =
  higher, wrapping, for every set (`wheelSlot`).
- Side buttons: real browser events (CDP, mouse captured) already worked for held actions, so
  that part was not reproduced. Fixed: one-shot actions (clip, restart, debug) only listened to
  the keyboard, and a quick click on reload could fall between two ticks. Settings are stored per
  address, so bindings made on localhost are not on the live site. A mouse driver that
  sends the browser's back command produces no mouse event at all and cannot be bound.
- Settings: rebuilding the markup reset `.set-body`'s scroll on every chip or key; now kept.

### Hit zones, online clips, kill sounds in the kill cam (2026-11-08)

- User: the sniper killed with a shoulder shot, only the head should; shoulders almost dead,
  less further down. Cause: the head zone was the top 0.35 m of the 0.8 m wide box (from 1.45 m),
  while the robot's head plate sits at 1.56-1.80 m and 0.36 m wide. New `src/sim/hitZones.ts`:
  head = the ray crosses a column of radius 0.22 m in the top 0.25 m (a shot past the ear is
  none); shoulders = the next 0.15 m and beside the head; legs = up to 0.85 m (scaled when
  crouched); else body. Zones use the lag-compensated position the ray hit (the old check
  read the current one). Old configs without the new fields keep the old rule (replays).
- Tuning (user asked for the split; values are my proposal, old -> new, hit points of 100):
  sniper head 150 -> 150, shoulders 150 -> 90, body 80 -> 70, legs 80 -> 50; pistol head 50,
  shoulders 50 -> 40, body 34, legs 34 -> 26; SMG head 22, shoulders 22 -> 18, body 15, legs
  15 -> 11; knife head 80, shoulders 80 -> 65, body 55, legs 55 -> 50. Expected: sniper one-shot
  only on the head, two body hits still kill, the pistol's 3 body hits unchanged.
  Insane aim height 1.5 -> 1.66 m (1.5 is shoulders now; it keeps aiming at the head). Protocol 17.
- `npm run duels` (not the same seeds as earlier entries): exchange mean 7.38 s, 52 % within
  5-15 s; hard vs medium 7.06 s, insane vs hard 5.39 s, 7.2 points per duel. Bot-vs-bot only.
- Online clips: K works online too. Own predicted positions and the interpolated opponent go
  on the tape as drawn; `?online=` is stripped, so watching never connects; label "Online duel".
- Final kill cam plays the kill sound's stages 1-5 at the kills of the killer in view
  (`KillCam.noteKill` counts each fighter's multi-kills like live, a death starts over; the
  stage of a chain begun before the clip is kept). Not audible in tests: needs a listen.

### Friends list without accounts (2026-11-08)

- User: add each other, see who is online, ask for a duel; the room-code menu stays. Decision
  (user): a friend code, no sign-in. SPEC 8 still has no accounts: a browser holds a random
  secret (`kickflip.identity.v1`), the server its SHA-256 hash, plus a code like `7K2M-9PQX`.
  Clearing the browser without a progress file means a new identity.
- Server: `src/server/friends/identityStore.ts` (one JSON file in `DATA_DIR`, written after 2 s
  and on stop, new file then rename; a broken file is kept aside, not overwritten; friendless
  players forgotten after a year; no addresses stored) and `presence.ts` (status, requests).
  Decision: a JSON file over `node:sqlite` (still experimental) or a database: one process,
  small data, no dependency. Not for several servers.
- A friends connection is a second WebSocket on the same port with its own version
  (`src/net/friendsProtocol.ts`), so changes here throw nobody out of a duel. It is on every
  page outside test mode (`src/game/friendsPresence.ts`), absent without a server. The menu counts
  as online, anything else as busy; 3 s grace so a page change is not "offline".
- Duel request: invite (30 s) -> yes -> the inviter opens `?online=create&level=..&invite=..` ->
  `onlineSetup` reports the room code -> the friend opens `?online=<code>`. The request survives
  the inviter's page change for 30 s; a code for a room that does not exist goes nowhere. Rooms
  themselves did not change. Limits: 100 friends, 50 requests, 6 duel requests a minute, one
  open per player, adds share the 30-a-minute budget per address.
- UI: tab Friends in the main menu with a badge (`src/ui/friendsMenu.ts`, names only through
  `textContent`), a request card in the corner (`inviteCard.ts`), delete with a second click.
  Requests reach the main menu only, by design. The progress file now holds the identity too.
- Deployment: volume `recoil_data` at `/data` (`compose.yaml`), guide has a backup section.
  **The privacy page must name this before it goes live** (player name, friend code, friends,
  last activity), which only the user can do.
- Validation: `check` 534 tests, `build`, full `test:e2e` 113 of 113 in one run (installed Chrome, one
  worker). Compose with the volume, Caddy and real players are untested: no Docker here.

### Roadmap v4 (user, 2026-11-11): performance, Battle Royale, online latency

- User asked for better performance without visible loss, a less laggy online mode and a new
  Battle Royale mode (huge map, 30+ bots, loot, shrinking zone, epic end screen). Decisions
  (user): BR offline against bots first; performance first, then BR, online latency last;
  landing = a jump from a sky island with a steerable fall; loot = pistol, SMG, sniper in grey,
  blue and gold, no new guns. Milestones: M32 performance foundation, M33 BR tech and map,
  M34 rules (landing, loot, zone), M35 BR bots, M36 end screen, M37 online latency. One at a
  time, each tested by the user.

### M32 (performance foundation) done, awaiting the user's test

- Measured first (`npm run perf`, new: 11 bot matches with fixed seeds, ms per tick and a
  fingerprint of world hash + kills that only speed changes must leave alone). Sim + bots cost
  0.02-0.29 ms per tick before, far below a frame. In a match on the dev machine's GPU (RTX 3060,
  High, 1600 x 900) the main thread works about 0.5 ms per frame; 1 frame above 20 ms in 15 s.
  So average frame rate was not the problem there. What was: stalls and startup.
- Box grid (`src/sim/grid.ts`): static boxes sorted into 8 m XZ cells once per world; sweeps,
  ground checks and rays test only nearby boxes. Order and tie rules of the old loops are kept
  (first box of equal sweep hits; for rays nearer wins, at equal distance the higher index);
  movers and gates behind the grid are scanned as before. No per-tick allocations: query
  rectangles go through a scratch object (loose double arguments were boxed: 366 -> 2096 KB of
  garbage per 20000 ticks before that fix, 366-846 KB noise after, as before the grid).
  All 11 fingerprints identical. Sum of mean tick cost 1.24 -> 0.38 ms; Skyline Hotel Brawl
  0.285 -> 0.071 ms. `src/levels/boxGrid.test.ts` compares grid and loop on every level
  (1500 rays and sweeps each, also on cell borders); breaking the grid three ways fails it.
- Mistake caught on the way: while moving the sweep loop into a function a `continue` of the
  inner axis loop became `return`. The grid-versus-loop test could not see it (both sides ran
  the same code); the fingerprints did, and 103 existing tests fail on it. Lesson: compare with
  numbers taken before the change, not only with a twin inside the new code.
- First tick of a match: every bot built the same waypoint visibility table twice
  (`Navigator`), up to 240 ms of stall at the start (Skyline Hotel Brawl). Now one shared
  table per waypoint list: worst tick 246 -> 4.8 ms. The grid alone had brought it to 47 ms.
- Shader log checks (`renderer.debug.checkShaderErrors`) only in development: reading the log
  forces a synchronous compile. Warm match start to first frame (median of 6, GPU): Plaza
  462 -> 360 ms, Freighter TDM 519 -> 387 ms, Skyline Hotel Brawl 542 -> 396 ms, menu 414 -> 375 ms;
  long tasks 275-353 -> 176-206 ms. A broken shader would now draw nothing in a build without a
  console error; dev and all tests still check.
- Measured, not changed: first visit 1.5-1.8 s to the first frame (painting and baking, already
  in workers), JS heap 106-120 MB in a match, 36 draw calls on Freighter.
- Decision: no split of level meshes for frustum culling now. With 23-48 draw calls and 0.5 ms of
  main-thread work per frame it buys nothing measurable on today's arenas; it belongs to M33,
  where the BR map needs chunks anyway. No quality preset, tuning value or netcode changed.
- Validation: `check` 550 tests, `build`, full `test:e2e` 113 of 113 in one run (installed Chrome,
  one worker), `bench` mean 0.001 ms per tick.
- Not measured: GPU time per frame (headless Chrome runs capped at 200 FPS, all frames at
  5.0 ms), weak or integrated GPUs, other browsers. Whether it feels smoother is the user's call.

### M33 (Battle Royale tech and map) done, awaiting the user's test

- User (2026-11-11): go on with M33; the map varied, with cool places and easter eggs, 500 to
  1000 m a side, never boring.
- Halcyon Isle (`src/levels/royale/`, level id `royale`): an island about 650 m across on a
  768 m square, built by code on first use (33 ms) and kept. 7365 boxes (1505 hidden colliders
  of trees and roofs), 2455 scenery shapes, 77 lift pads, 315 loot spots (for M34), 21 named
  places. Biomes by position with wavy borders: meadow, snow in the north, dunes in the
  south-west, autumn woods in the south-east, beach around. Ground in 8 m cells (roads are one
  cell), merged into strips per chunk.
- Places: Brightwater (town, plaza with the robot statue and a chess board), Port Halcyon
  (containers, cranes, freighter), Cinder Depot (train), The Old Plaza (the first duel arena
  rebuilt in a stadium), Hollow Fields (farm, windmill), Echo Mesa (terraces, two gorges,
  temple, RECOIL in house-high letters), Frostkeep (castle), Northwatch (observatory, mast),
  Stone Ring, Azure Resort, Dune Bazaar, Oasis, Sandspire (pyramid), Ironworks, Rustyard,
  Skyfield (runway, plane), Timber Roost (tree houses), Ember Chapel, Last Light (lighthouse,
  floating Sky Throne above it), Mirror Lake (stepping stones, giant duck), Crash Site
  (saucer); plus watchtowers, sheds and camps on free ground, a wreck off the quay, a crop
  circle, a sword in a stone, snowmen, a golden skateboard on the pyramid, a door to nowhere.
- Building kit (`kit.ts`, `prefabs.ts`): a frame (origin + quarter turns) maps local boxes,
  scenery, pads, bot nodes and loot onto the map; `building` makes walls with doors and
  windows, floors, roofs; `tower`, trees, rocks, containers, fences. Decision: no step-up in
  the movement, so the way up is a lift pad outside (onto a balcony, a roof, a wall), never
  under a ceiling. `liftSpec` places the pad so far from the rim that from anywhere on the pad
  the body clears the rim and lands behind it; a sim test launches from the middle and the four
  far corners of every pad (77 x 5) and checks the height it lands on.
- Bot graph (`nav.ts`): the places' own nodes plus a 16 m lattice on open ground, linked where
  a body can walk the straight line (checked both ways in the validation's 0.25 m steps), pads
  and drops as one-way jumps; nodes that cannot reach the town and come back are dropped.
  2439 waypoints, 7195 links, built on first use by bots (133 ms).
- Bug found by the pad test: a tower's "below the hole" node sat at 3 x 3.4 - 3.4 =
  6.799999999999999, a hair inside the floor; the chain up the tower broke and no pad of any
  tower had a target. Heights are now built from the same products.
- Decision: a waypoint must be 0.5 m inside a surface, and that surface may be several boxes
  (the four corners of the margin rest on tops). The island's ground is strips; a seam is no
  edge. Arenas pass as before. The validation's ground test goes through 8 m buckets (30 s ->
  0.4 s on the island).
- Rendering (`src/render/chunks.ts`, `LevelDef.chunk`): a chunked level is drawn in 128 m
  chunks, each with its mesh, trims, scenery and baked light (texel x 2: 0.4 m on High), baked
  in up to 4 workers before the game starts and kept as one browser-storage entry per map
  (the store keeps 40 entries; 36 chunks would push out every arena). Haze 150-470 m, chunks
  beyond it hidden, the rest frustum-culled. Vertex arrays leave the JS heap once uploaded.
  Pads of a big map are two meshes, not two each (77 pads were 154 draw calls).
- Bots on big graphs (`navigation.ts`, above 512 waypoints): sight between waypoints cast on
  demand, paths with a binary heap, nearest waypoint from 24 m buckets. Arenas are below the
  limit: all 11 match fingerprints of `npm run perf` unchanged. No perches on a chunked map
  yet (finding them stalled the first tick for 0.3 s); the island's bots are M35.
- Without a fight picked a chunked level is walked alone (`?level=royale`), `&at=<place id>`
  starts at a place, `&mode=brawl&bots=30` fills it with bots. Not in the menu yet (M34).
- Measured (RTX 3060, 1600 x 900, built game): first visit 4.0 s to the first frame on High
  (2.6 s Low), again 1.05 s (0.88 s); draw calls 29-70 over 23 views of the island alone,
  110-121 with 30 robots in a Brawl; frames at the 5.0 ms cap, in a live 30-bot Brawl p99
  8.6 ms, worst 14.6 ms, none above 20 ms in 10 s. Sim + 30 hard bots (`npm run perf`): 0.72 ms per tick
  mean, p99 5.3 ms, worst 121 ms (the first tick). JS heap
  204 MB after a GC (Freighter TDM: 110 MB): 48 MB vertex data until uploaded, 55 MB light.
- Validation: `npm run check` 714 tests, build, e2e 118 of 118 (108 + 10 solo; a background run
  loses its dev server when the assistant's turn ends: run it in the foreground).
- Not done, on purpose: no loot, zone, landing or BR mode (M34), no BR bot behavior (M35), no
  menu entry. From high above the haze hides the island (fog is by distance): the jump from
  the sky island in M34 needs its own fog rule.

### M34 (Battle Royale mode) done, awaiting the user's test

- User (2026-11-12): first the two token savers (short PROGRESS.md, `npm run gpuperf`), then
  M34, quickly. Values below are new (no old ones): proposals the user may change.
- Sim: `EntityState.owned` (bit per gun) and `tiers` (0 grey, 1 blue, 2 gold), not hashed and
  not sent online; `updateGun` only selects carried guns; `tierDamage` and `magazineOf` scale
  damage and magazines. With the defaults (all guns, grey) nothing changes: all 11 match
  fingerprints are identical.
- Mode (`RoyaleMode` extends `BrawlMode`, run by `BrawlMatch` with a mode factory, so the kill
  feed, kill cam, figures and result screen of the Brawl work unchanged): stages sky, drop,
  ground. Bots leave the sky island at rolled times toward a rolled place, everyone left is
  thrown off after 30 s. Gliding is a velocity rule in the mode after each tick (steering 8 %
  of the gap per tick, a cap on the fall speed); a pad launch on the map ends the glide (a glide
  steering past a ledge looped on a pad forever in the first run). Landing on the sky island
  again puts a fighter back to waiting (a recoil jump off and on).
- Decision: pick-up by walking over a gun, no key: bots need no new input and it is quicker to
  play. A new gun is drawn at once if the pistol is in hand.
- Zone (`royaleZone.ts`): circles shrink by 0.55 each, the last to 0; each center is a ground
  waypoint inside the room the last circle leaves. Damage every 0.5 s as pending damage from -1
  (shows as "zone" in the feed). The haze opens with height (far up to 490 m) so the island is
  visible from the sky island.
- Fixed on the way: loot colors went stale after a restart (the tiers are rolled again on every
  reset; the view now recolors on a new roll).
- Measured: three headless matches with 30 hard bots end after 111-131 s, all by kills, before
  the first shrink; 0.48-0.52 ms per tick, worst 14-41 ms. Bots pick up 0-3 guns per match
  (only what lies on their way). Browser: a match on High runs at the 5 ms cap with 42 draw
  calls on the ground.
- Not done: BR bots (M35), victory screen and spectating (M36). The kill heal of the Brawl
  (+50 HP) also applies in Battle Royale.

### M35 (playtest fixes, Battle Royale bots, more fun) done, awaiting the user's test

- User (2026-11-12, after deploying M34): pitched roofs let you walk and shoot through (they were
  tiles over a hidden block in the middle third); the tier difference could be bigger; loot more
  hidden in houses; the loot icons look bad, the gun should lie flat on the floor; more fun; M35.
- Roofs: `pitchedRoof` (prefabs.ts) stacks 0.25 m hidden steps under the tiles, each as wide as
  the roof at its top, plus a ridge beam, fascia boards and a chimney on some. A test shoots every
  house roof from above at five points across and wants a hit within 0.45 m under the tiles.
- Loot: every room has a spot now (403 spots: 34 open, 278 indoors, 91 hidden or high). Ranks
  set the odds: open 80/18/2 % grey/blue/gold, indoors 50/38/12, hidden 20/45/35. Tiers: blue
  1.15 -> 1.25 damage, 1.25 -> 1.5 magazine, new 0.85 reload; gold 1.3 -> 1.5, 1.5 -> 2,
  new 0.65 reload (a gold sniper kills with a body shot: 105). The guns lie on their side as
  their own first-person models (merged, vertex colors, one instanced mesh per gun and tier)
  in grey, blue or gold paint over a soft glow; beams over blue and gold.
- Bots (`royaleBots.ts`, `Bot.errand`): out of a fight an errand takes over the walk (its own
  Navigator; the last 3 m straight). Priorities: into the zone (outside, or outside 85 % of the
  next circle 25 s before it moves), a supply drop within 140 m, a gun it lacks or a better tier
  within 75 m (score: distance - 18 m per tier - 25 m for a new gun), else roam within 70 m.
  Found on the way: (1) bots glided only a fifth of the way (their own fighting keys fought the
  steering): bots now fly straight, the player still steers softly; (2) bots froze: the zone spot
  was rolled again every half second and they turned back and forth; it is kept while it lies
  inside; (3) bots landed on roofs and never stepped off (they refuse edges): on an errand down
  they may; stuck without progress they hop (0.7 s) and replan with another route (2 s).
  `Bot.sightRange` (75 m in Battle Royale) also limits `visibleCombatTarget`.
- Fun: a gold SMG or sniper drops by parachute into the next circle at each shrink (10 s fall,
  gold mark on the minimap); banners for the zone closing, ten left, top five, final three and
  final two.
- `npm run royales` (3 matches, 31 hard bots): 4:56-5:17, 26-29 kills, 1 zone death each,
  36-49 pickups, 2 drops taken, 0.22-0.28 ms per tick. Shorter than the 6-9 min aimed at: with
  a player in the match it ends when the player is out anyway; slower zone or a shorter sight
  range would stretch it.
- All 11 arena fingerprints unchanged; 721 tests, build, 120 browser tests green.

### M36 (end screen, spectating) and the playtest after M35, awaiting the user's test

- User (2026-11-12, after playing M35): the island does not show in the menu (3D backdrop, map
  picker); endless rounds are wrong, ammo must be found; a key (F) to pick up and swap, two
  snipers allowed, everything swappable but the knife (like Fortnite and co.); enemy sounds
  must fade with distance and be silent far away, like good shooters; little action, much is
  samey: more content that makes sense; the ground looks blocky like Minecraft, no transitions.
- Menu: the backdrop bakes and orbits the island over the town (fog 260-480 m); the map picker
  has a Halcyon Isle card in Battle Royale.
- Inventory (`src/sim/inventory.ts`, `EntityState.inventory` and slot fields; off elsewhere, all
  11 fingerprints unchanged): the weapon request is a slot; each slot keeps gun, tier and
  magazine (stored on a switch); reloads take from `reserve` and do not start without it.
  Reserve caps 64 / 150 / 20 (pistol, SMG, sniper), start 16 pistol rounds. Bots ask for the
  best slot holding the gun they want and only consider guns with rounds.
- Loot (`royaleLoot.ts`): per spot a gun (55 %, 70 % with an ammo box beside), ammo (25 %),
  a medkit (10 %) or a shield cell (10 %); 13 % of indoor and hidden spots a chest. Ammo,
  medkits and shields are taken on walking over when they help; guns into a free slot; F swaps
  (with the knife in hand: the worst slot). Fallen fighters drop guns, reserve and shield where
  they fell (snapped to the floor). `Buttons.use` = 512, bound to F ("use").
- Sounds (`audio/hearing.ts`): our own loudness curve (knee and reach per sound: steps 9/30 m,
  pistol 22/170, SMG 20/150, sniper 45/280, knife 5/18) and a low-pass falling with distance;
  the HRTF panner only places. Out of reach: not played at all.
- Ground: `LevelDef.ground` (the 8 m surface grid) becomes two textures; on ground tops the
  level shader reads colors filtered and the surface layer through two octaves of noise warp
  (about 4.5 m): borders run organically; no bevels or edge lines on the ground strips.
- M36: `RoyaleCamera` (spectate behind a fighter, orbit the winner), `RoyaleEnd` (end card,
  confetti), synth `victory` fanfare. The match goes on after the player is out
  (`endOnPlayerDeath` false; `humanSeat` marks seat 0 as a person). Bug found on the way: the
  `hidden` attribute does not hide an element whose CSS sets `display` (the end card was
  always there, empty); explicit `[hidden]` rules.
- `npm run royales` (3 matches): 3:31-4:53, 27-30 kills, 0-1 zone deaths, 107-128 pickups,
  0.32-0.47 ms per tick. Shorter than before: bots are better armed now.
- Not done: online Battle Royale; the death card still shows a respawn hairline for its first
  2.5 s; tents' edges are not solid.

### Battle Royale playtest after M36: bots at range, Skyhaven, map, furniture

- User (2026-11-12): bots should shoot from further away (too easy to kill); white blocks
  "like at the platform"; a cooler, more unusual top platform; a cleaner, cooler glide; bots
  more tactical with many types, like Battle Royale games; menu text for Battle Royale and the
  in-game overlays cleaner and more modern; a map on M, clean like good games; more detail in
  houses and streets, which feel empty, with an eye on performance.
- White blocks: `Frame.slab` took a brightness factor as its last argument, and 18 calls passed
  a color there (millions of times too bright). The colors now go where colors belong (1.5x).
- Bot styles (`royaleBots.ts`), rolled per bot: looter 30 % (searches 1.5x as far, sight 90 m),
  hunter 25 % (armed with two guns it walks to shots heard within 200 m in the last 15 s; 150 m),
  sniper 15 % (with a rifle it holds a high waypoint inside the next circle for 40 s; 230 m),
  camper 18 % (with two guns it holds a house spot inside the next circle; 140 m), rat 12 %
  (waits on the zone's edge until it shrinks, skips drops; 60 m). Any bot answers whoever hurts
  it at any range; `Bot.holdFireRushing` off: no bot holds fire while closing in.
- Skyhaven (`skyIsland.ts`): octagon of meadow round a paved plaza, a beacon with gold rings and
  banners, eight diving boards with gold lights, two waterfalls, roots and rock steps below,
  four drifting rocks. No shadows onto the island.
- Glide: field of view up to +14 degrees with the fall speed, a bank of up to 0.22 rad into the
  sideways motion, the gun stowed, the height in the hint.
- Map (`ui/royaleMap.ts`, key "map" = M): 1024 px picture painted once (blurred ground grid,
  shadowed buildings, roofs, trees, names, an A-H / 1-8 grid); live at 15 fps: the storm outside
  the zone, the next circle dashed, drops, you with heading and a pulse.
- Furniture (`furniture.ts`): per storey of a house with windows a shelf, a sofa (ground) or a
  bed (upstairs), a table with chairs (75 %), a rug, a plant and a lamp, all in corners. Town:
  benches, planters, bins, parked cars (only on free ground, after all houses stand); port:
  barrels and a car. Boxes 7366 -> 8264, scenery slabs 465 -> 2124; draw calls unchanged
  (chunks), first visit 3.3 -> 3.9 s.
- Found on the way: rocks crowded a lift pad (pads now keep 3.5 m, rocks 4 m); a bot link ended
  0.4 m from a wall and failed the validation by 2e-15 m (links now check every step and both
  ends with the validation's own formula).
- `npm run royales`: see PROGRESS for the current numbers.

### Battle Royale playtest 2: supplies, 40 bots, horizon, smoothness

- User (2026-11-12): about 10 more bots; more shields (snipers one-shot from afar); FPS drops
  when supply drops come; spectating lags and smears when the watched player turns; bandages
  and shields applied with good animations; a better background; more zone damage late; the
  green effect on landing, jumping and shooting; a Mario-like (original) win sound; the throw
  off the platform is laggy; recognizable ammo; jumping under a tree puts the head in its crown;
  the gold things at the boards' ends look buggy; "change nothing else".
- Bots 30 -> 40 (`ROYALE_BOTS`, `&bots` up to 60). Zone damage step 3 -> 5 HP/s per phase
  (phase 6: 17 -> 27 HP/s; the first phase unchanged).
- Supplies (`royaleSupplies.ts`, `EntityState.supplies/useItem/useTicks`): bandage +20 HP
  up to 75 (3 s, carry 10), medkit to full (6 s, 3), shield cell +25 (2.5 s, 6), battery +50
  (5 s, 3). Keys heal 5/X, shield 6/V; the bigger one when much is missing. During a use the
  gun is down and the walk is capped at 2.6 m/s; fire, a weapon switch or another supply key
  cancels (nothing used up). Bots use them 4 s after their last hit and 2 s after their last
  shot. Map spots: gun 50 %, ammo 22 %, healing 12 %, shields 16 % (was 55/25/10/10).
- First-person animations (`render/supplyView.ts`): a bandage wound round the forearm, a
  medkit opened and an injector pressed in, a cell's cap twisted and its glow drained, a
  battery slotted in while its bars light. HUD: the pack bottom left, a progress ring under
  the crosshair. Sounds: cloth, latches and spray, a charge, a glassy chime.
- Floor models (`render/lootModels.ts`): pistol box with rounds, two SMG magazines, a sniper
  crate with long rounds, bandage rolls, a medkit case, cells and a battery with glowing cores.
- Supply drop stutter: the loot was placed again every frame while a crate fell, and the crate
  shaders compiled on the first drop; now placed once on landing, crates compiled at start.
- Spectator: the camera rode the raw tick position with a lagging follow; now a boom on the
  interpolated position, yaw smoothed, pulled in by walls.
- Throw off the sky island: a launch from where one stands (up 9 m/s, out fast enough to pass
  the boards) instead of a jump to the edge in one tick; carried out until clear.
- Trees: crowns solid from just above their underside (two boxes per crown). Gold tip lights
  on the boards removed. Dust on the island: the ground cell's color mixed with stone, stone
  off walls (was meadow green everywhere). Victory: an original square-wave jingle.
- Horizon (`render/horizon.ts`): 17 far islands (mountains with snow, green islands, sea
  stacks) and cloud banks 640-1500 m out, baked light, distance haze, one draw call; the
  island's camera reaches 2400 m (sky and sea scaled).

### Battle Royale playtest 3: arms, HUD, boards, bots that answer, minimap

- User (2026-11-12): hands and arms wider (between too thick and too thin), everywhere; the
  gold 1/4 strip under kick/slide and the slots above: one clean display; the result list too
  long, text over edges; rounds too easy on the top difficulty (bots should last longer, react
  better, shoot back more); performance; the minimap should turn more smoothly.
- Arms: cross sections of hands and sleeves x1.2 (`viewArms.ts` `T`), grip points unchanged;
  supply hands nearer (scale 0.6 -> 0.72) and wider.
- HUD (Battle Royale): no slot strip or gun name under kick/slide; the guns as one card with a
  tier stripe on the held row; the shield as a blue bar under the health bar. The HUD builds
  its HTML only when a number in it changed (no strings per frame).
- Boards: result board the top 8 and your own row after a gap (Tab board: top 12), names end
  in an ellipsis, a tall panel scrolls; "41st" instead of "41th"; no map vote after a Battle
  Royale (one island; Rematch).
- Bots: a hit on the shield now counts as a hit (before, a bot with a shield did not notice it
  was shot and did not answer: that is why they were easy). `Bot.alertWhenHit` (Battle Royale
  only): hit by someone unseen, it reacts with attention 0.75 and the distance delay x0.4.
  Insane in a Battle Royale uses the full Insane skill, not the Brawl's milder one. Arena
  fingerprints unchanged. `npm run royales`: 4.4 min mean (was 4.9), 33-38 kills.
- Minimap: drawn at 30 fps north-up round you with a margin; every frame a CSS transform turns
  and slides it (GPU), the arrow and rim stay.
- gpuperf: frame medians 7.0 ms everywhere, the same for the old build on this machine today
  (a 144 Hz display); draw calls unchanged.

### Battle Royale playtest 4: load time, 44 bots, rarer gold, weaker snipers, menu text

- User (2026-11-13): the island loads long (first load, and switching to Battle Royale in the
  menu until its 3D picture shows); 3-4 more players; snipers not quite so strong or gold
  rarer; the line under "Drop in" broke one word onto a second line.
- Load (CPU profile of the first load): the main thread waited ~2.7 s for the light bake and
  spent ~1.2 s on the trims' neighbour checks (every box against all 9000). Now: trims look up
  neighbours in an 8 m grid (same output, hash checked; 1225 -> 42 ms for the island), chunk
  parts are built once per map (they were built for the bake and again for the meshes), up to
  8 bake workers (was 4), biggest chunks first, and the menu bakes the island in the
  background once it is calm (one shared bake if the player clicks meanwhile). First load
  4.7 -> 3.2 s, later loads 1.35 -> 1.0 s; menu switch to Battle Royale 1.9 s -> 0.3 s after
  the background bake.
- Bots 40 -> 44 (45 players). Gold: per spot rank 2 / 12 / 35 % -> 1 / 6 / 15 %, a chest a
  tier above its spot 50 -> 30 %, a chest's gun a tier up 35 -> 20 %. `royaleSniperDamage`
  0.8 (Battle Royale only): head grey 150 -> 120, gold 225 -> 180, so full health and shield
  survive one headshot. Arena fingerprints unchanged. `npm run royales`: 4.1-5.9 min.
- Menu: "Halcyon Isle · 45 players · Medium bots" under Drop in (one line, ellipsis if ever
  too long); the mode card "Last one of 45 standing · about 5 min" (matches last ~5 min).

### Bot milestone: human aim, a plan per gunfight, Battle Royale guns a little weaker (2026-11-13)

User: "bots clearly more human, cleverer, more varied; every gunfight different; on Hard you
sometimes die too fast while bots sometimes miss unrealistically; reward movement, cover and
skill; fairer levels, not too easy" and "weapons a little weaker" (Battle Royale only, gold the
best but rarer; decided 2026-11-13). Branch `bots-balance`.

- Diagnosis (`npm run botfight`, new): the aim error was rolled per 0.35-2.2 s window, so a bot
  hit almost every shot of one window and none of the next (Hard 25 m: 48 % hit, 63 % right after
  a hit); at range it fired only when the shot would truly hit. Strafing barely helped (Hard 25 m
  pistol: standing 48 %, strafing 51 %, sprint-jumping 46 %).
- Aim (`src/bot/fight.ts`, `bot.ts`): the error wanders smoothly (0.3 s), larger right after
  spotting the target, settling at range only. A target moving across the view widens it by its
  angular speed times `trackJitter`; the bot leads a target by a velocity read `readTime` ago, so
  a change of direction fools it; head over cover x1.3; air factor 2 -> 1.3 (the motion term
  covers jumps). At range it fires once its aim had time to settle. SMG aims down sights from 6 m.
  New difficulty fields: `readTime` 0.3 / 0.24 / 0.18 / 0.13 s, `trackJitter` 0.14 / 0.12 /
  0.1 / 0.08 s (easy..insane); `aimError` easy 8 -> 7.5, medium 5.5 -> 4.8.
- Gunfight plans (`src/bot/engage.ts`, `tactics.ts`): each fight rolls trade, push (weak target,
  SMG close: closes in, slides and hops more), peek (shoots 0.6-1.5 s, ducks into cover 0.3-0.7 s,
  holds, comes back), flank (breaks sight, hunts on a flank route), heal (breaks sight, uses
  supplies), leave (a careful bot outgunned). Weighted by style, level, health, distance, guns,
  cover. Battle Royale styles get a caution (rat 0.9, sniper 0.5, looter 0.45, camper 0.35,
  hunter 0.05). Hard: trade 44 %, push 18 %, peek 21 %, flank 5 %, heal 7 %, leave 5 %.
- Battle Royale (`royale.ts`, `royaleBots.ts`): a bot that broke sight to heal starts a supply
  after 1.2 s without a hit; the general wait 4 -> 2.5 s; never outside the zone. Armed looters
  join fights they hear (35 % per choice, 90 m), joiners stop 12-22 m short. A zone run goes on
  while the bot fights (it died in long fights before).
- Guns, Battle Royale only (`rules.royaleFireInterval` 1.08, `royaleSmgDamage` 0.93): pistol
  25 -> 27 ticks, sniper 69 -> 75, SMG body 15 -> 14 (7 -> 8 hits for 100 HP); the same hits to
  kill otherwise. Gold loot odds 1/6/15 -> 0.5/3/8 %, chest tier-ups 30 -> 20 % and 20 -> 12 %;
  gold damage stays 1.5x.
- Measured, before -> after. `botfight` Hard pistol 25 m standing/strafing/moving 47/45/37 ->
  47/37/30 % (16 seeds); hit right after a hit: +15..+38 points over the hit rate -> about 0.
  `royales` 10 hard matches: full-health victims dead within 1 s of the first hit 26 -> 12 %,
  median first hit -> kill 2.1 -> 2.7 s; all victims shot back 51 -> 54 %; 2+ attackers 20 ->
  24 %; zone deaths 2.7 -> 5.1 per match; length 5.0 -> 5.6 min; kills pistol 77 -> 73 %, SMG
  9 -> 15 %. Medium 4 matches: zone deaths 5.8 -> 7.5, length 4.6 -> 6.4 min (bots hit each
  other less while moving). `duels` mean exchange 7.4 -> 6.8 s, 52 % in the 5-15 s target (same).
  `perf` sum of means 0.356 ms (same), island 0.66 -> 0.67 ms; all fingerprints changed.
- Tests: `src/game/botAim.test.ts` (a strafing target is hit < 85 % as often, never hopeless;
  no streaks), BR gun factors in `royale.test.ts`. e2e green except `guidance` (3 tests), which
  fails on `main` too.

## Battle Royale map: start spots and cover (2026-11-13)

User request: players should start at different spots on the start platform; some areas of the
map were too open and empty, so enemies were spotted and shot too easily; more details, cover,
objects and varied areas for more tactical fights. Branch `claude/br-map-cover-b3ea2b`.

- Start spots (`src/game/modes/royaleStart.ts`): every free spot on Skyhaven's top with 1.2 m
  of floor around it and 3.2 m off the beacon, ordered farthest-first; a match takes the first n
  and deals them by its seed. Before: a 7x7 grid, the player always in the same corner, and from
  41 fighters one stood inside the beacon. Now at least 3.5 m between 45 fighters.
- Measuring (`npm run royalecover`, new): walkable ground every 4 m; distance to cover (box at
  least 1 m high, 0.9 m wide); share of spots 20-60 m and 60-150 m away that see a standing
  fighter (eye to chest); share of 16 level sight lines past 100 m; a picture
  (`artifacts/royale-cover.png`) and the most open 32 m squares.
- Cover pass (`cover.ts`, `coverKit.ts`, `coverMap.ts`): every 8 m (jittered), where no cover
  stands within 5.5 m, a piece suiting the ground (meadow: dry-stone walls, hedges, boulders,
  fallen trunks with root plates, cottage ruins, round bales; autumn: autumn hedges; snow:
  boulders, drifts, fallen pines, hunter's hides; beach: rowboats, driftwood, breakwaters; dunes:
  sandstone arches and columns, sunken walls, covered carts; fields: bale stacks; concrete:
  barriers, blast walls, crates, sandbags; paving: planters). Clearances see PROGRESS decisions.
- Landmarks (`landmarks.ts`, `clearing.ts`): Shepherd's Rest (roofless cottage, half-fallen
  barn, walled pen, well), Wreck Cove (a hull broken open on the sand, fallen mast, rowboat),
  Sunken Caravan (sandstone gate, caravan yard walls, wagons, a stall), Frost Camp (two huts,
  ice blocks round a fire, a snowcat, a radio mast); 4 loot spots each (one hard to reach).
- Measured, before -> after. Open ground with cover within 6 m 27 -> 60 % (between places
  15 -> 51 %, in places 40 -> 70 %; meadow 10 -> 52, snow 20 -> 46, beach 9 -> 41, dunes
  18 -> 76, Hollow Fields 38 -> 73, Skyfield 20 -> 67); seen from 20-60 m 66 -> 50 %, from
  60-150 m 33 -> 16 %; sight lines past 100 m 42 -> 27 %; exposed spots (no cover within 6 m,
  seen by 40 %+) 63 -> 15 %. Boxes 8840 -> 10463, scenery +~600; bot graph 2396 -> 2419
  waypoints, 7145 -> 6431 links (-10 %), 392 -> 408 loot spots, 21 -> 25 places.
  `royales` 4 hard matches: length 5.4 -> 5.9 min, zone deaths 4.3 -> 3.3, kill distance median
  24 -> 21 m (p25 17 -> 13), gunfights 5030 -> 5863, supplies used 488 -> 857, full-health
  victims dead within 2 s 37 -> 27 %. `perf`: arena fingerprints unchanged, island
  `db7692f0 k26` -> `a5d1da10 k10` (fewer kills in its 60 s Brawl); island ms/tick the same in
  the quietest runs (0.763 -> 0.768; the machine was busy, runs varied 0.76-2.0). `gpuperf`:
  draw calls per tour stop +0..+1 (max 71), first visit 6.5 -> 4.9-6.5 s, frame times the same.
  Island build 30 -> 130-180 ms.
- Tools: `gpuperf` tour stops faced north (the step's empty input reset the look): fixed, new
  stops at the landmarks and open areas. Shared PNG writer `tools/png.ts`.
- Tests: `royaleStart.test.ts`, `royaleCover.test.ts` (cover share, landmarks, graph whole),
  box limit 9000 -> 11000, reachability timeout 20 s. e2e all green (duel.spec failed once and
  passed on rerun, here and on the base commit).

## Battle Royale HUD and onboarding (2026-11-13, branch `claude/br-hud-tips-8b1b12`)

User's words: medkits and shields with counts clearer in the HUD; shield hits with their own
sound and marker; a short explanation of the key functions on the loading screen, optional.

- Sim (`weapon.ts`, `types.ts`): `SimEventKind.shieldHit` (value: absorbed, other: attacker)
  and `shieldBreak`, emitted in `applyPending` before `damage`. Only when a shield absorbs, so
  nothing changes outside the Battle Royale; protocol 17 unchanged.
- Feedback (`feedback.ts`): own hits on a shielded target: blue split ticks
  (`ui/shieldHits.css`), blue sparks (`hitBurst.ts`), the shield part as a blue damage number;
  `shieldBreak` by us: a hexagon flash and six shards from the crosshair.
- Sounds (`audio/shieldSounds.ts`, building blocks moved from `synth.ts` to `voices.ts`):
  `shieldHit` (short bright tick and inharmonic glass partials, no low thump, louder on a head
  hit), `shieldBreak` (crack, falling ring, shards, low pulse), `shieldHurt` (own shield hit,
  replaces `hurt` while the shield takes the whole hit), `ownShieldBreak` (crack and a falling
  two-note warning). In `?sounds=1` ("Shields", "Shield fight") and `npm run soundcheck`.
- Vitals card (`ui/royaleVitals.ts`, replaces the four loose supply chips, the separate shield
  bar and the generic HP box in the Battle Royale): shield segments (max / cell = 4), health
  bar, the two keys with both supplies each; the one the key would use is outlined
  (`pickSupply`), else Full / Max (bandages at their cap) / None. A supply in use shows its gain
  ahead as a faint fill. Hits flash the bar, a broken shield shakes it.
- Tips (`ui/royaleTips.ts`): seven rows (drop, loot, heal, shield, guns, map, zone) from the
  player's bindings and the rules' numbers; on the loading screen (`main.ts`) and the start card
  (`brawlFlow` `introHtml`). Setting `royaleTips`; tests show them only with `&tips=1`.
- Also: the empty hint line no longer shows as a small pill before its first update.
- Tests: shield events (`damage.test.ts`), sound mapping (`gameAudio.test.ts`), vitals logic
  (`royaleVitals.test.ts`), tips and blocked storage (`royaleTips.test.ts`), e2e "tips while
  loading, vitals card, shield hits" (`royale.spec.ts`). check 737 green, build green, e2e green
  (run in parts; online specs on port 5173).

## Glow-up: island ground, sky, coast, new look as default (2026-11-14, branch `glow-up`)

- User request: push the graphics further without performance problems, above all on the
  Battle Royale island; a modern, more intuitive menu (separate session, branch
  `claude/menu-glowup-0291de`); nothing about the game itself changes.
- Island ground: own 512 px array for natural ground (`groundSurfaces.ts`: grass, sand, snow,
  rock, field; Poly Haven CC0 `coast_sand_01`, `snow_02`, `rocky_terrain_02` downloaded with
  approval), two reads against tiling, broad tone and hue patches; ground map G channel = layer.
- Aerial perspective in level and scenery shaders; sky haze band, sun glow and high clouds in
  the sky shader; soft cloud banks (`mergeVertices`, finer); firmer baked AO curve, warmer sun,
  cooler sky light; sea foam and shallows from the ground grid's land mask.
- `gfxMode()` defaults to `next` (test mode stays classic; `?gfx=classic` remembered).
- Measured: High/Ultra at most +0.13 ms GPU per frame, Low equal or lighter, p99 lower; perf
  fingerprints equal to main. Details and numbers: `docs/GRAFIK-MODERNISIERUNG.md` section 13.
- Not done: wind in trees, own materials for plain trims and signs.

## Main menu glow-up (2026-11-14, branch `claude/menu-glowup-0291de`)

User's words (via the glow-up session): a more intuitive, modern main menu; the island instead
of the dark Plaza behind Battle Royale; nothing about the game may change noticeably.

- Play page (`mainMenu.ts`, `menuParts.ts` `modeTiles`, `menuModes.css`): the mode picker is
  gone; the five modes are picture tiles in their own column (map thumbnail, accent color,
  mark, one line, badge 1v1 / FFA / 4v4 / 45 / Solo; Practice draws a training grid). They
  grow with the window (72-172 px high). Next to them: the map card (round length now on its
  line), the difficulty, Play with its mode's color and an Enter hint, Play with a friend.
- Keys: Enter plays (Practice: the Playground) unless a control reached with the keyboard
  takes it; on the chosen mode tile and on Play it plays. Up/down on a mode tile walk the
  tiles and pick the one reached. Focus rings on every menu control.
- Battle Royale backdrop (`menuIsland.ts`, `menuIsland.css`): measured in the dev menu, the
  island's scene build took 296 ms on the main thread (1252 ms when the menu started in Battle
  Royale, then it was also first in the warm-up list), a first visit's light bake kept the
  backdrop dim ~15 s and the heap went 225 -> 342 MB meanwhile. Now a 1920×1080 picture
  (`src/assets/menu/royale-backdrop.jpg`, 293 KB, its own file) fades in over the arena in
  420 ms and drifts in 70 s (CSS); the arena behind stops drawing (`MenuPreview.paused`). The
  warm-up skips chunked levels; the background light bake of the island stays. Shown 42-50 ms
  after the click in `tools/menushots.ts`.
- `npm run thumbs` also renders the backdrop (`MenuPreview.captureView`, dev hook
  `__menuIsland`): south-east of the town, fog 380-1100 m, camera far 1300 m (beyond it a
  fog-colored plane crossed the sky). `npm run thumbs -- <url> royale` makes only that one.
- Polish (`menuTheme.css`): type scale and spacing tokens (`--fs-*`, `--sp-*`, `--r-*`), pages
  of the main menu fade in and rise 8 px (180-240 ms, again on each open), reduced motion off.
- Settings (`settingsSections.ts`, `settingsMenu.ts`, `menuSettings.css`): each tab in titled
  sections (Controls: Aim, Movement, Hints, Keys; Crosshair: Look, Size, Behavior, On-screen
  info; Video: Graphics, Display, Camera & effects; Audio: Volume). Graphics presets are cards
  with the PC each suits (Auto: picks and steps down; Low: older laptops and office PCs with
  built-in graphics; Medium: everyday laptops and older graphics cards; High: gaming laptops
  and PCs with a mid-range card; Ultra: strong gaming PCs, sharpest on high-resolution
  screens). Same settings, keys and storage.
- Code moves: the pages (settings, guide, locker, profile, clips, online, friends) to
  `menuScreens.ts`, `leaveTo` / `goTo` / `goOnline` to `menuNav.ts`; `mainMenu.ts` 550 -> 483
  lines. `tools/menushots.ts`: Play page (Duel, Battle Royale, Practice) and settings at
  1920×1080 on the GPU.
- Tests: `settingsSections.test.ts` (every option in exactly one section, every preset has a
  line); e2e selectors moved from the picker to the tiles; new e2e "arrow keys switch modes,
  Enter plays, the island is a picture".
- Checks: check 745 green, build green. e2e against a dev server on :5181 (5173 was taken by
  other projects) with `VITE_KICKFLIP_SERVER=ws://localhost:8787` so the online tests reach the
  game server: all menu, mode, map, sweep, Battle Royale and TDM specs green; online, friends
  and clips green on a rerun, the 10 solo specs green one by one. `smoke` fails only on the
  missing favicon (404, as on main); one online-menu spec timed out under parallel load and
  passed alone.
- User feedback on the tiles ("zu viel mit den Tabs ganz links, vorher war es besser"); from
  three sketches the user picked the slim row: back to the one slim column, its first card
  holds the five modes as a segmented row (Duel, Brawl, TDM, Royale, Practice; the chosen one
  raised with a short line in its color, the card's left edge in that color) and the mode line
  with the round length below. Left/right walk the modes. Map card, difficulty and Play as
  before the glow-up. `modeTiles` and the tile CSS are gone. check 745 green, build green; e2e
  menus, sweep, arenaPool, duel, brawl, tdm, royale, online, legal: 57 green.

## Battle Royale menu backdrop in motion (2026-11-14, branch `claude/menu-glowup-0291de`)

User's words: in every mode the map turns behind the menu except Battle Royale; make it move
there too (turn, or a clean camera flight) without lags, it looks sterile otherwise.

- A live island stays out (build 0.3-1.3 s on the main thread, first-visit bake ~15 s). The
  game records a seamless loop itself: `menuCapture.ts` (dev only, moved out of
  `menuPreview.ts` with the picture capture; `MenuPreview.world(level)` hands over the ready
  scene) poses the camera by the clock at 30 frames a second, records the canvas with
  `captureStream` + `MediaRecorder` (VP9, 1.2 Mbit/s) and returns a WebM. `npm run thumbs --
<url> royale` makes picture and loop, `royale-loop` only the loop; `LOOP_*` env overrides.
- Shape: 1.5 s rest on the picture's view (the first frames of a recording were soft; a still
  start lets the encoder sharpen), then 24 s out to -0.4 rad around the town (it moves right,
  away from the menu column) and back, 10 m higher at the far end, eased ends. File 3.7 MB, 25.4 s,
  1920×1080, ~28 frames/s. First and last frame match.
- `menuIsland.ts`: picture first (static now, the CSS drift is gone: the loop starts on the
  picture's exact view), the video under it loads only on the first Battle Royale show, fades
  in when it plays (`moving`), pauses when another mode is picked or a page covers the menu,
  never loads for reduced motion; a refused autoplay keeps the picture.
- Measured with `tools/menushots.ts` (Chrome, real GPU, 6 s windows): live arena renderer CPU
  55-59 %, GPU process 35-57 %, main thread 6-9 %, frames max 15 ms (130-165 ms once each in
  two of six runs: warm-up building the other arenas or first decode); the video 21-30 %,
  10-13 %, 3 %, frames max 5-9 ms, also over a 14 s window across the seam. Video moving 66-75 ms
  after the click (local dev server).
- Note: Playwright's `page.setContent` with a cross-origin video crashed the tab; opening the
  file or playing it in the menu works.
- check 746 green, build green (the loop is its own 3.77 MB file); e2e menus, sweep,
  arenaPool, duel, brawl, tdm, royale, online, legal: 57 green; the menu test checks that the
  video loads only with Battle Royale.
- Before deploying: the game server's static files had no type for `.webm` (sent as
  `application/octet-stream`, with Caddy's `nosniff`); `staticFiles.ts` now knows `.webm`,
  `.webp` (the surface sets were affected too) and `.glb`. Checked with the built game on the
  real server (`main.ts --static dist`): the loop plays 64 ms after the click, also across the
  seam.

## Bots tougher (2026-11-14, branch `claude/bots-tougher-da5b73`)

User after playing the deployed build: won almost every time on Medium, Hard and Insane; bots
should hit more often (not one-shots), movement and positioning are good; not as hard as at
the very start; the last 2-3 bots of a Battle Royale should mostly be the best; low bots should
pull back fast, heal, shield up and fight on.

- Aim (`config.ts`, all modes, Easy unchanged): `aimError` 4.8/3.5/2.6 -> 4.2/3.1/2.35 deg,
  `trackJitter` 0.12/0.1/0.08 -> 0.105/0.088/0.07 s, `settle` 0.6/0.55/0.4 -> 0.52/0.48/0.36 s
  (Medium/Hard/Insane); Brawl/TDM Insane 2.85 -> 2.6 deg, settle 0.44 -> 0.4 s. Reaction, aim
  height (head shots) and turn rate unchanged.
- Battle Royale talent (`src/bot/talent.ts`): -1..1 per bot from match seed and seat
  (triangular, mean 0): aim error x(1 - 0.18 t), tracking error and settle x(1 - 0.15 t),
  reaction x(1 - 0.12 t), tactics + 0.15 t; Insane takes half of the better side. Measured: it
  did not decide who lasted (rank correlation 0.03; 0.12 with double spread; the worst third
  scored 1.08 kills per bot, the best 0.98). So a floor rises as fighters go out (12 left
  -0.4 ... 3 left +0.6, `endgameFloor`): `RoyaleMode.skillFor` gives the bots left a new skill
  when the floor moves (`Bot.setSkill`, a few times per match).
- Mending (`src/bot/mend.ts`, `tactics.ts`, `royale.ts`; Battle Royale only): low = under half
  of health plus shield, under 50 health, or a broken shield under 75 health, with a heal or
  shield that helps. In sight it breaks off with chance (0.6 + 0.4 tactics)(1 - 0.3 aggression)
  (before: tactics(1 - 0.5 aggression), only under 40 health, shield ignored), a second roll
  under 30 health, a nearly dead opponent (under 40 and half its own) is finished first; out of
  sight it mends at once (it waited the 2.5 s quiet time before). Further than 10 m from its
  opponent it turns and sprints for cover, closer it shoots back while backing off and never
  stops or aims down sights. It starts a supply after 0.6 s without a hit (was 1.2 s) and comes
  back once healed and shielded as far as its supplies go (before: health 90 %, shield ignored).
- Tools: `npm run royales` reports finished supplies, low moments (a fighter's hit leaves a bot
  low with a supply at hand: heal started within 5 s, median, died first), the talent of the
  last 3 and the winner, the talent-placement correlation and hit rates over 10 / 5 or fewer
  left (`tools/survivalStats.ts`); `ROYALE_SPREAD=0` turns the talent off.
- Measured, before -> after. `botfight` (16 seeds, mean hit % over guns and 10/25/45 m;
  standing / strafing / moving): Medium 22.2/17.9/12.1 -> 27.4/22.4/15.4, Hard 31.8/26.1/19.7 ->
  35.8/29.4/21.3, Insane 34.8/27.0/21.2 -> 37.6/30.3/23.7, Easy equal. `duels` mean exchange
  6.8 -> 6.0 s, 52 -> 46 % in the 5-15 s target. `royales` (old code vs new, Hard 12, Medium 6,
  Insane 6 matches): heal within 5 s 53/59/54 -> 74/70/70 %, median 2.6/2.7/2.6 -> 1.4/2.2/1.2 s,
  died first 30/26/34 -> 24/19/30 %; Hard hit rate over 10 left 13 -> 16 %, 5 or fewer left 14 ->
  18 % (Insane 13 -> 17 %, Medium 11 -> 11 %); Hard length 6.0 -> 5.6 min, zone deaths 3.8 ->
  3.8; victims that saw their attacker coming 86 -> 75 % (bots sprinting off show their backs).
  `perf` (each alone): sum of means 0.417 -> 0.411 ms, island 0.81 -> 0.81 ms; all fingerprints
  changed (duel-1 `5d671d4c k15` -> `97d14395 k25`, island `a5d1da10 k10` -> `37106ab0 k13`).
- Tests: `botTalent.test.ts` (seeded, spread, Insane cap, floor, Easy unchanged),
  `botMend.test.ts` (when it breaks off and comes back). check 754, build green, e2e green in
  parts (two `onlineMenu` tests failed once under load and passed alone).

## Sharp island loop and current map pictures (2026-11-14, branch `claude/menu-glowup-0291de`)

User's words (relayed): the Halcyon Isle backdrop looks very blurry, few pixels, make it as sharp
as the rest; and change the map pictures to the current maps.

- Cause measured: the loop was 1920×1080 like the user's screen (100 % scaling), so not the size
  but the compression: Chrome's real-time `MediaRecorder` at 1.2 Mbit/s kept 52-86 % of the
  picture's edge detail (mean Laplacian, `tools/sharpness.ts`; the first frame was the worst).
- Now `menuCapture.ts` renders each frame at its own time and hands it to `VideoEncoder` (VP9,
  quality mode, variable 2.6 Mbit/s); `webmWriter.ts` (own minimal WebM writer, unit test) packs
  the chunks with cues. One key frame only, after one second of warm-up frames of the first view
  that are dropped (without it the first frame, shown at every loop start, had 47-74 %). The
  encode is deterministic: the same machine wrote the same bytes twice.
- Tried (edge detail vs the old 0.84 picture, file): VP9 3/5/8 Mbit/s with a key frame every 2 s:
  74-100 / 84-103 / 90-106 %, 9.5 / 15.7 / 25.5 MB; AV1 2/3.5/5 Mbit/s: 48-76 / 61-82 / 61-86 %,
  6.1 / 10.4 / 14.4 MB (Chrome's AV1 encoder is the weaker one here); VP9 2.6 Mbit/s, one key
  frame, warm-up: 89-101 %, 8.3 MB (chosen). Against the new 0.93 picture: 82-92 %.
- Picture JPEG 0.84 -> 0.93 (230 -> 369 KB): more edge detail (5.29 -> 5.78).
- Cost (`tools/menushots.ts`, Chrome on the GPU, same session, other sessions busy): steady
  playback across the seam renderer CPU 12 % (old loop 25 %), GPU process 13 % (11 %), main
  thread 4 % (5 %); frame median 5.0 ms for both, max 40 ms (35 ms). Video moving 332 ms after
  the click (old 250 ms) on the local dev server.
- Map pictures: all eight rendered again with the current look, 480×270 -> 640×360 (the map
  card is 320 px wide at the menu's 1.25 scale: 400 screen px); 16-27 KB -> 24-56 KB each,
  inside the JS bundle. The island's card uses the backdrop's view: `npm run thumbs -- <url> royale`
  writes it with the picture and the loop.

## Sound: subtler slide, better 3D audio (2026-11-14, branch `claude/audio-3d-810d15`)

User after a playtest: the dash (slide) sound grates sometimes, make it different and subtler;
hear the enemies better, better 3D audio, more realistic sounds by distance (tactical shooters
as the reference; sounds stay original synth recipes).

- Slide (`audio/movementSounds.ts`): was one 0.45 s low-passed noise burst with a 1 ms attack.
  Now a rush of air and cloth that swells in over ~26 ms, its top 560-780 Hz (three colors in
  turn, pitch +-12 %, length +-10 %), a quiet band-passed body under it; a slide within 0.25 s
  of the last plays 4 dB softer. `hiss` got an optional attack. The boost whoosh (`recoil`) is
  unchanged.
- Spatial mix (`audio/spatial.ts`): 32 voices built once per audio context: low-pass -> HRTF
  panner (no distance model; our curve gives loudness) -> stereo panner -> effects bus, and a
  room send per voice (gain -> own low-pass -> reverb). `VoiceBook` picks a free voice or the
  quietest playing one if the new sound is 1.5x louder, else drops it. Replaces a new panner,
  filter and `setTimeout` per sound. Per sound: loudness by reach (unchanged curve), air
  low-pass (unchanged), behind: low-pass down to 4.5 kHz straight behind, walls: low-pass
  towards 900 Hz and gain x0.56 for two blocked rays (half for one), room send
  0.8 + 1.7 min(1, d / half the reach), x1.6 behind walls, stereo pan 0.4 x side.
- Occlusion (`audio/occlusion.ts`): two rays from the ear to the sound (and 0.8 m above it;
  steps aim 0.9 m above the feet) through the box grid, stopping 0.35 m short.
- Shots in two layers (`audio/enemyShots.ts`): near (now with a short high click, brighter
  crack) and far (no click, soft-edged thud, long rolling tail); the near share is 1 up to 12 %
  of the reach and 0 from 45 % (pistol: 20 m / 76 m).
- Enemy steps: heel click (band 2.9 kHz), knock, sole scuff, varied per step; reach 30 -> 40 m,
  knee 9 -> 12 m (+2.5 dB at 10 m, +8.7 dB at 20 m). Enemy slides: `Footsteps` plays
  `enemySlide` when another fighter starts one (reach 35 m).
- `?sounds=1`: rows "Movement", "Slides in a run", "Other players in 3D" (sound, then place:
  5/20/60/120 m ahead, 20 m left/right/behind, behind a wall, a runner circling you); the page
  stacks its rows again (the menu pages became flex rows in the glow-up).
- Measured (`npm run soundcheck`, offline, seeded; dB of the whole render):

  | Sound                                    | Before                               | After                                    |
  | ---------------------------------------- | ------------------------------------ | ---------------------------------------- |
  | slide                                    | peak 0.088, -45.3 dB, highs -16.5 dB | peak 0.037, -51.3 dB, highs -18.2 dB     |
  | slide x3 chained (per play)              | -                                    | -53.2 dB                                 |
  | enemy step at 0 m                        | peak 0.33, -34.9 dB                  | peak 0.41, -35.3 dB, highs -20.5 dB      |
  | shot 20 m right, ear difference          | 2.4 dB                               | 6.5 dB (SMG 3.1 -> 6.5, step 4.6 -> 8.7) |
  | shot 20 m behind vs ahead                | HRTF only                            | -3.1 dB, highs cut above 4.5 kHz         |
  | shot 20 m, wall between                  | (not muffled)                        | -5.6 dB, highs -6.7 dB                   |
  | shot tail (after 150 ms) 20 / 60 / 120 m | (same mix at every distance)         | -37 / -19 / -16 dB                       |
  | sniper highs 20 / 120 m                  |                                      | -17.4 / -30.9 dB                         |

- Cost: in a Brawl and a Battle Royale (Playwright, Chrome) the page made 32 panners in all
  while creating ~25 (Brawl) to ~90 (BR landing) sound sources a second; no errors.
- Tests: `spatial.test.ts` (voice pool, occlusion by a high wall, a low wall, a floor),
  `hearing.test.ts` (layers, room share, behind, left/right, shading), `gameAudio.test.ts`
  (enemy slides placed, own not). check 763, build green, e2e green in parts on an own dev
  server port (112 chromium + 10 solo); on the shared 5173 another session's server answered.

## Battle Royale supplies: one key each, quick keys (2026-11-14, branch `claude/br-supplies-17059b`)

User after a playtest: when does it take the small and when the big medkit, and the same for
shields; make it sensible and the controls more intuitive, like a well-known battle royale. The
user chose "one key per supply plus quick keys" over one smart key with a wheel.

- Keys (`src/input/bindings.ts`, rebindable): bandage 5, medkit 6, shield cell 7, battery 8;
  quick heal X, quick shield V (before: 5/X heal, 6/V shield, both a hidden pick). Settings saved
  before move 5 and 6 to bandage and medkit (`migrateSupplyKeys`); a key the player had put on
  another action stays there and the new action goes without.
- Rule of the quick keys unchanged (`pickSupply`): the big one when 50 or more is missing or
  the small one cannot help (bandages stop at 75), else the small one. The bots use it too.
- Behaviour (`src/game/modes/royaleSupplyKeys.ts`, player only): a tap uses one; a key still held
  when a use ends starts the next one while it helps (5 held: bandages up to 75); the same key
  (or the quick key of its pair) during a use cancels it; another key switches to its supply;
  firing or a weapon key cancels as before. A key that would do nothing is refused with a reason
  (`refusalOf`, `quickRefusal`): none carried, health full, bandage cap, shield full.
- Sim input: the chosen supply in `InputCmd.buttons` bits 12-14 (`selectSupplyBits`,
  `requestedSupply`), recordable like every input. Online clients mask the buttons to the 9
  bits the server knows (`ONLINE_BUTTONS`): pick up, heal and shield bits made the server
  refuse the command before.
- HUD (`src/ui/royaleVitals.ts`/`.css`): four slots under the bars (heal pair, a gap, shield
  pair) with key, icon, count and gain ("+20 to 75", "+100", "+25", "+50"); the slot the quick key
  would use carries an X / V tag; ready slots are tinted, ones that would not help dim, empty ones
  grey; the one in use glows. A refused key shakes its slot (or both of its pair) and a line above
  the card says why for 1.8 s. Tips: the item keys on the Heal and Shield lines, "X picks for you".
- Measured: `perf` fingerprints equal (duel-1 `97d14395 k25`, skyline `45305460 k15`, island
  `37106ab0 k13`); `royales` seed 101 (Hard) equal before and after except ms per tick.
- Tests: `royaleSupplyKeys.test.ts` (quick pick table, refusals, item key, hold, cancel, switch,
  refusal once per press, fire), `royaleVitals.test.ts` (slots, tags, gains, texts),
  `royaleTips.test.ts`, `settings.test.ts` (old bindings). e2e `royale.spec.ts`: the four slots
  with keys and tags, the battery key refused ("No batteries"), the real key 6 starts the medkit,
  firing cancels; the settings rows. check 763 tests; e2e green in parts except `sweep` (favicon
  404 in real Chrome, on main too).

### Start stutter (2026-11-15, branch `claude/start-stutter-3fb4a2`)

User after a playtest: "der anfangs Ruckler nervt auch etwas".

- Measured first: `npm run startperf` (new) plays the production build in Chrome on the GPU as a
  player does (load, 2 s on the start card, Fight, 50 s more), first and repeat visit. Battle
  Royale before: frames of 70 ms at the first frame, 45-65 ms at the Fight click and 65-115 ms
  2.1 s later (long task 68-79 ms in every visit), nothing at the throw or the glide. Arenas:
  only the Fight click (35-80 ms). Menu: 40-60 ms once in the first 5 s. The JS profile named
  the causes: the countdown's end is the first sim tick, when 44 bots plan at once (new
  navigators, walk starts over all 2419 waypoints, overlooks with sight rays); the Fight click
  creates the AudioContext and its reverb (`src/audio`, other session). `npm run royalestart`
  (new, sim only) showed the sky island and glide also cost 2.2-4.8 ms per tick with every 10th
  tick at 10-41 ms: high above the island the bucket search for the nearest waypoint failed, so
  every bot scanned all waypoints every tick, and sight rays from 220 m up tested every box under
  them.
- Fixes, all with the same answers (fingerprints of `perf` and `royalestart` unchanged):
  - `src/sim/grid.ts`/`raycast.ts`: each grid cell knows its highest box top; the walk skips the
    boxes of a cell the ray crosses above it. A box hit there sits in another cell where the ray
    is low enough, and the walk can only go further, never stop earlier. `boxGrid.test.ts`
    now also compares 1500 bot-like sight lines per level (eye height, from far above) with the
    loop over all boxes; skipping 1.5 m too early fails 16 of 17 levels.
  - `src/bot/waypointGrid.ts`: one bucket grid per waypoint list, shared by all navigators (each
    bot built three). Nearest waypoint: the 3 x 3 buckets as before, else rings of buckets
    outward with a lower bound per bucket (its box of waypoints), ties to the lowest index as
    the full scan. Walk starts ask it for the nearest beyond a distance; overlook neighbors
    come from it; overlooks are cached per graph. `src/levels/waypointGrid.test.ts` compares it
    with the old code on 3000 points (ground, bucket borders, up to the sky island, over the sea).
  - `src/game/botWarmup.ts`: while the start card and countdown show, 3 ms per frame build the
    shared tables, the first look-around of every fighter and all overlooks (about 90 ms in all).
- Measured after. `royalestart` (fastest of 3 fresh runs per tick, seeds 7 and 8): first tick
  70-146 -> 16-19 ms, sky island 2.4-4.8 -> 0.6 ms mean, sky + throw + glide 2.3-4.5 -> 0.9 ms
  mean, worst later tick 20-41 -> 11 ms. `perf`: island 0.74 -> 0.59 ms, arenas equal.
  `startperf`, main and this branch side by side (two runs each, Battle Royale): long task at
  the countdown's end 68-79 ms -> none; frames over 50 ms per visit 3 / 1 -> 1 / 0 (the one left
  is the Fight click on a first visit, 60-65 ms). Load to the first frame first visit
  3774-4061 -> 3825-3872 ms, repeat 1307-1761 -> 1397-1558 ms (equal within noise); heap
  260-302 -> 240-268 MB. Arenas and menu after: no frame over 50 ms except the menu's 51 ms once.
- Tests: check 756, build green, e2e green in parts against this worktree's own dev server
  (port 5183; another checkout's server on 5173 would have been reused): game modes 16,
  second part 53, third 43 (two `onlineMenu` tests failed under load and passed alone), solo 10.

### Side mouse buttons in Firefox (2026-11-15, branch `claude/mouse-thumb-buttons`)

- User (again): the thumb buttons (Razer) page back or forward and leave or reload the game.
- Reproduced with real Windows input (`SendInput` XBUTTON and VK_BROWSER_BACK on a separate
  Chrome and a fresh Firefox profile, cursor checked to be over the test window first). Chrome:
  the existing code held (mouse events cancelled; driver back caught by the guard). Firefox (the
  default browser on this machine): no mouse event for buttons 4/5 reaches the page (not even with
  the pointer captured), it goes back itself, and the guard pushed at load was skipped (Firefox
  skips entries a page adds before any input), so Mouse 4 left the game for the previous page.
  `mousebutton.4th.enabled=false` stops the navigation but still sends no event.
- `src/input/mouseNav.ts`: after the first pointer or key input, three own entries (low, mid,
  top), the page sits on mid. A step onto low (or the page's own entry) is a back = Mouse 4, onto
  top a forward = Mouse 5; the page steps back to mid and dispatches a synthetic mousedown/mouseup
  (100 ms) for button 3/4, so the bindings, the settings' key capture and the game read it like a
  real press. A real side button event within 600 ms before (Chrome) makes it no second press.
  `pointerup` is cancelled too; `pointerdown` deliberately not (it would suppress the mousedown).
  Always armed now, also in the menu (`blockMouseNavigation()` lost its flag).
- Tests: `mouseNav.test.ts` (history step -> Mouse 4/5 and the step back), e2e: goBack/goForward in a
  match jump with `jump: [Mouse4, Mouse5]`, URL unchanged, two quick backs stay; a forward binds
  "Mouse 5" in the settings. Real-input probes (Firefox and Chrome, game and a probe page): Mouse 4
  and 5 stay on the page and arrive as button 3/4, pointer lock kept.

## Locker, contracts, Bolts and the daily shop (2026-11-15, branch `claude/locker-shop`)

User task: a much cleaner locker with a skin per gun (and for the robot), every contract
rewritten for today's modes and visible with its progress, a points account fed by matches,
wins, kills and contracts, a daily shop with rarities, and many new procedural skins. Plan
approved as proposed (skins owned per gun, currency "Bolts", robot picker moves to the locker,
the proposed values and prices).

- Economy (`src/game/economy/`, all values in `config.ts`, nothing in the sim):
  - `catalog.ts`: 42 gun skins (2 free, 6 common, 13 rare, 11 epic, 6 legendary in the shop,
    4 contract skins made for one gun each) and 14 robot finishes. The twelve old skin ids stay.
  - `wallet.ts`: balance, earned, spent, a 30-line ledger (kills of one match share a line),
    day caps (time trial finishes, aim rounds, first win of the day). `kickflip.wallet.v1`.
  - `loadout.ts`: owned keys (`skin@gun`, `robot:finish`), the skin per gun, the robot finish.
    On first load the old unlock rules (now only in `game/skins.ts`) run once: what was unlocked
    stays on all four guns, the worn skin goes on all four. `kickflip.locker.v1`.
  - `contracts.ts`: one line of four steps per gun and seven mode lines (30 steps). Steps pay
    in order, each once; counters count all the time, so a later step can be done before it
    pays. Duel wins, Insane arenas, gold medals and the Flick best count back from older records.
    The planned "open 15 chests" became "finish in the top 3 three times": a chest opening has
    no hook outside the Battle Royale mode's files (another session's).
  - `rewards.ts`: one entry per event: `noteKill` (gun, head, distance, in the air, from behind,
    read from the world at the kill in `feedback.ts` via `gameHooks.killInfo`), `noteDeath`,
    `noteMatch` (duel, Brawl, TDM, Battle Royale, online), `noteTrial`, `noteAimRound`,
    `welcome` (500, plus 25 per level for players from before). Hooks of 1-3 lines in
    `modeSetup`, `brawlSetup`, `tdmSetup`, `royaleSetup`, `onlineSetup`, `timeTrialController`.
  - `shop.ts`: the day's shop from FNV-1a of the local date and mulberry32: a featured offer
    (legendary 25 %, epic 60 %, rare 15 %), four gun offers (common 45, rare 40, epic 15 %), one
    robot finish. Never what the player owns decides it. Yesterday's featured skin never comes
    straight back (the chain is followed six days back). Over 3650 days: legendary featured
    21-29 %, never a legendary in a regular slot, no repeats.
- Skins (`src/render/skinShader.ts`, `skinGlslLib.ts`, `skinGlslA.ts`, `skinGlslB.ts`): 31
  patterns injected into the gun's three standard materials after the emissive map (albedo,
  roughness, metalness, glow and the lighting normal). Positions and normals are baked per
  vertex in the gun's own space (`skinPos`, `skinNrm`), so a pattern runs over the merged parts
  and moves with the gun. One program per pattern (the part is a uniform), shared clocks for
  time and SMG heat. No new meshes or draw calls; Comic posterizes the lit color instead of an
  outline mesh. Aurora keeps its CPU animation.
- Locker (`src/ui/locker/`): Weapons (gun list, a big preview that can be dragged, grid of real
  pictures rendered one per frame into the corner of the shared canvas and copied before the
  main draw, `MenuStage.snapshot`), Robot (frames by level, finishes), Contracts (cards with
  steps, mode chips, bars, rewards), Shop (featured offer in 3D, countdown, two-step buy, recent
  Bolts). All pattern programs compile in the background when the locker opens
  (`compileAsync`). Bolts in the top bar; Bolts and finished steps on result screens, as toasts
  in a match (Battle Royale gets its Bolts as a toast: its end card belongs to another session).
- Robot finishes: `EntityView.setFinish` (paint, glow, metal), animated glows for three; the
  player's own figure and, in the Battle Royale only, every bot (a new pick each match).
- Tests: check 791 (new `economy.test.ts`, `skinShader.test.ts`), e2e `locker.spec.ts` (all 39
  pistol pictures ready, per-gun equip, contract progress, two-step buy, reload keeps it; a duel
  with a lava pistol and a holo SMG). Draw call budgets unchanged (`menus.spec.ts`).

## Battle Royale island life and an end zone anywhere (2026-11-15, branch `claude/br-island-life`)

User task: more life on the island, things to discover and live through (no new buildings, items,
houses or trees), and an end zone that is not always in the middle. The user picked nine of
twelve proposed experiences.

- End zone: `royaleEndSpots.ts` lists end places on dry land (at least 30 m from water, room to
  fight, reachable by all, centre on walkable ground); `royaleZone.ts` picks one from the match
  seed. Over 300 seeds: 25 places, none above 12 % (before: 13 places, Brightwater 50 %, median
  80 m from the middle). `royales` (4 hard matches after the merge): 6.1 min mean, 3.5 zone deaths,
  ends in Brightwater 75 m, Northwatch 301 m, Ironworks 250 m, Shepherd's Rest 202 m.
- Secrets in the sim (`royaleSecrets.ts`, `royaleFox.ts`, `levels/royale/secrets.ts`): bell (bots
  come to look), three fire bowls -> beacon + gold chest, duck egg after 10 hits, fox trail to a
  buried gold chest, saucer beam lift into a glide (everyone). Only the player's shots and walking
  open rewards. Render and sound: `src/render/island/*`, `islandLife.ts`, `islandStorm.ts`,
  `islandSounds.ts`, `islandAmbience.ts` (all synthesized). The duck and the tower's glow slab
  left the static scenery so they can move; collision and bot paths unchanged.
- Merge check (coordinator session): all `perf` fingerprints equal to main before the merge,
  island brawl included (sum of means 0.379 vs 0.372 ms). `startperf` showed a new single stall
  of 70-165 ms mid-match in 3 of 4 visits: the warm-up's `renderer.compile` skips hidden objects,
  and the island's whales, fox, rain, lightning, beams and egg start hidden. `compileWithHidden`
  (`src/render/compileHidden.ts`) shows them for the compile pass; after it no new shader program
  appears in a 60 s match, and 2 of 10 visits keep one 85-110 ms frame (known issue).
  `gpuperf`: island with 30 bots 95 -> 119 draw calls (locker +9, island life +15), frame times
  unchanged.

## Bots in the endgame (2026-11-15, branch `claude/bots-endgame`)

User: "now and then at the end you wait for the last bot in Royale and it never comes and the
round is over - do they die to the zone? Fix it. Generally the bots still seem a bit dumb at
times; adjust a little, minimally." Since the island-life merge the end zone may close
anywhere on the island (200-400 m from the middle).

- Diagnosis (temporary per-death trace): 65-71 % of zone deaths were bots that moved under
  5 m in their last 10 s, mostly upstairs (3rd floor of the town houses) walking at a ground
  waypoint 2.5 m away behind the wall. The graph is whole; the errand navigator kept an old way
  (planned outside, before a fight or retreat took the bot up the stairs). The old stuck rule
  (0.7 s still on the ground -> hop, 2 s -> new costs) never fired: each hop left the ground
  and reset it. Bots also left for the next circle a fixed 25 s before a shrink (a rat only
  once it shrank), too late for far end zones, and retreats picked cover outside the zone.
- Fixes (Battle Royale only): `src/bot/unstuck.ts` (progress every 0.5 s against the position
  a second before, under 1.5 m = stuck; hop after 1 s, `Navigator.avoid` the next waypoint
  (cost x25) after 2 s, straight at the goal for 2 s with edges allowed after 4 s); the errand
  way is planned again after 30 ticks set aside (`Navigator.replan`); leave when the time left
  < distance into the next circle / 5 m/s + 15 s (rat + 5 s, at least 25 s as before; in the
  last five a rat plays like a looter); retreat cover only inside the zone (the next circle
  when near; `Bot.keepIn`, `Navigator.coverFrom(..., keep)`), none: toward the zone's middle;
  outside the zone and further than 10 m from its opponent a bot turns and sprints in
  (`Bot.zoneHurts`, as the heal retreat).
- Tools: `tools/zoneStats.ts` in `npm run royales`: zone deaths of the last 3, finals decided
  by the zone (with where the loser stood), bots stuck outside the zone per match.
- Measured, old main -> new (Hard 12, Medium 6 then 12, Insane 6 matches): zone deaths per
  match 3.3 / 7.7 / 5.0 -> 0.9 / 1.5 / 0.2; last 3 out to the zone 6 of 24 / 9 of 12 / 5 of 12
  -> 2 of 24 / 2 of 24 / 0 of 12; finals decided by the zone 4 of 12 / 5 of 6 / 3 of 6 -> 1 of
  12 / 2 of 12 / 0 of 6; stuck outside the zone 2.6 / 5.3 / 2.5 -> 0.4 / 0.7 / 0.0 per match;
  longest Hard match 8:42 -> 7:09. Heal stats and fight times about equal. `perf`: every
  fingerprint equal (arenas and island), sum of means 0.40 ms, island 0.58 ms.
- Tests: `botUnstuck.test.ts` (hop, avoid, straight run; pacing is stuck, walking never).
  check 809, build green, e2e royale + brawl green.

## Locker polish and German (2026-11-15, branch `claude/locker-polish`)

User feedback after the locker: the scrollbar sticks to the cards, contracts are hard to read,
the shop should be cleaner and something to look forward to, skin pictures are blurry; then the
whole game in German, switchable. Plan approved with the daily visit bonus.

- Pictures: rendered at their shown size (tiles 232x136, the shop's large one 560x300 CSS px)
  times the pixel ratio (up to 2, never above the canvas), the large one first in the queue.
- Scroll areas: `scrollbar-width: thin`, transparent until hover, a stable gutter and 12 px of
  room, soft fades top and bottom.
- Contracts (`contractsTab.ts`): a list of every line (Almost done, Weapons, Modes) with
  "Step a/b · value/goal" and a thin bar; one line on the right: "Now", the step as one sentence
  with its goal (`{n}` in every step text), where it counts, a big bar, the reward; the other
  steps as a short timeline; the prize picture in the corner. Opens on the line closest to pay.
- Shop (`shopTab.ts`): header with the countdown and the daily visit line, the chosen offer large
  in 3D on a glow of its rarity, six even cards (price pill, Featured, New), the last three
  Bolts lines. Fits 1280x720 without scrolling. `claimDailyVisit` (wallet `visitDay`),
  `seenOffers`/`markSeen`.
- German: `src/i18n/` (`i18n.ts`, `de1-4.ts`, `keys.ts`, test), `tools/i18nmissing.ts`. About 70
  files changed mechanically (text into `t()`); sentences with inline tags are whole
  translations with places. Ordinals in German as "2.", numbers grouped with dots, the HUD's
  KICK/SLIDE labels by CSS for `lang="de"`, the loading screen's first word by `bootProgress`.
- Tests: check 811, build, e2e in parts green (`i18n.spec.ts` new: German menu, locker, guide,
  settings and the switch back; a duel in German), solo 10.

## Crew robots (2026-11-16, branch `claude/robots-v9`)

The user made new robots with Codex ("RECOIL-SCULPT-V9-KI.zip") and asked to replace the old
ones everywhere, adapt every animation and the finishes, keep hit boxes, collisions and the game
feel exactly. The zip held no models: a TypeScript render patch (based on main's render files),
tests, logs and a picture. Plan approved with glowing eyes (variant A).

- Analysis: same technique as before (blocks merged into one mesh per figure, posed in the
  vertex shader); new: two elbow joints, tailored cross-section meshes (`garmentGeometry`),
  beveled boxes, plates, cylinders, a 1024x1024 procedural detail texture and shader code for
  fabric, paint, metal, rubber and glass; three outfits on the six robot ids; no glow at all.
  The patch also changed the first-person guns (left out).
- Code: `crew.ts` (outfits as plain lists), `figureParts.ts` (parts, pivots, block type, gun
  blocks), `figureShapes.ts`, `figureShader.ts` (`posable`, dye uniforms `crewTint`),
  `crewSurfaces.ts` (texture from sine tables: about 5 ms instead of 25), `figures.ts` (build,
  pieces with paint and dye). `robotFinish.ts`: `dyeCrew`, `FINISH_DYE` 0.78. `entities.ts`:
  role/team color as dye, emissive hit flash (`CREW_FLASH` 0.55), pieces in their paint
  (`figureDebris.ts`: 144 pieces, was 72).
- Animation (`figureAnimator.ts`): elbows (aim 0.35 rad, relaxed 0.12, + 0.55 in a sprint, slide
  0.45 on the bracing arm; the upper arm turns back by as much so the gun keeps its aim); the
  landing knee bend uses the fall speed of the frame before touching down (the sim zeroes it on
  landing, so the old bend was always the minimum); a forward lean in fast flight; the body's
  drop on a critically damped spring (22/s); frames over 50 ms count as 50 ms.
- Fixes to the patch: hit flash was invisible (white on white), `setColor` was ignored (Brawl
  and TDM colors lost), no glow (finish glows and animated finishes invisible), cap above 1.8 m,
  sleeves 2 mm past the body's allowance, debris pieces in the figure color instead of paint.
- Measurements: triangles per robot 2400-2650 (were 470-530 plus about 100 of glow), still two
  draw calls each (body, glow). 30 robots in a fan before the camera, Full HD, real GPU (timer
  query, `artifacts/crowd.scratch.ts`, not committed): island 0.72 -> 0.81 ms GPU per frame,
  Foundry 0.39 -> 0.51 ms; draw calls 146 -> 149 and 113 -> 104 (same scene, the count follows
  what is in view). `npm run perf`: all 12 fingerprints equal. `gpuperf --island`: place draw
  calls unchanged, frames at the headless cap (5.0 ms). `startperf ONLY=royale`: first visit worst
  frame 70 -> 60 ms, again 25 -> 30 ms, no frame over 33 ms on the repeat visit either way.
- Tests: check 827 (new `crew.test.ts`: hit box per robot, head plate and eyes, closed garments,
  paint on pieces, finish dye, texture, elbows, landing, frame spikes), build, e2e in parts green
  (119 chromium, solo 10); `locker.spec.ts` clicks "Be the Flip".
- Improvements on the user's word before the merge: six own silhouettes (`OutfitExtra`: the
  Deep Teal jersey gets sleeves, a headset band at 1.8 m and wristbands; the violet jacket a
  backpack and straps; Patch Gold drops the cap for a neck warmer, side pockets and a hip bag
  on a diagonal strap); glowing piping (sole edge on every robot, jersey emblem rim, jacket
  stripe edges and zipper pull, hoodie drawstrings, pack and bag lights); garments shaded
  smooth up to 50 degrees between faces (`toCreasedNormals`, caps stay crisp); standing still,
  a slow weight shift (roll 0.022 rad at 0.55 rad/s) and head drift (0.035 rad at 0.31 rad/s)
  that fade out with speed. Same draw calls; 30 robots before the camera: island 0.81 ms GPU,
  Foundry 0.52 ms (unchanged); perf fingerprints equal; check 829, e2e subsets green.

## Magazine change on reload (2026-11-16, branch `claude/reload-mag-b05d68`)

Playtest feedback: the reload only dipped and tilted the whole gun. Now it is a magazine change.

- `gunModels.ts`: the magazine is its own part on every gun (`ReloadRig` on `GunModel`: magazine
  with rest pose and insert axis, left arm, slide or bolt). Pistol: a steel magazine in the grip
  with the old base plate; the slide with its serrations moves. SMG: the curved magazine with
  plate and ribs. Sniper: new short box magazine (dark body, steel plate and side lines) in front
  of the trigger guard, below the receiver (no effect on the scope); bolt handle and knob turn
  and pull back.
- `viewArms.ts`: one mesh per arm, one shared material (`armMaterial`: vertex colors, `armPbr`
  attribute for roughness, metalness and glow, injected with `onBeforeCompile`), same colors and
  values as before. The left arm is a group pivoting at its hand. The knife's arms use it too.
- `reloadMotion.ts`: shares of the reload: 0-0.12 the gun turns its left side and the well to
  the view, 0.10-0.33 old magazine slides out and falls toward the view's down (tumbling), the
  left hand goes down out of view and comes back with a new one (0.36-0.53), pushes it in, bump
  at 0.60; pistol racks the slide (0.62-0.785), sniper lifts, pulls and closes the bolt
  (0.62-0.84); gun returns from 0.86. The sniper comes up less (its stock filled the view).
- Draw calls per gun in the weapon pass (meshes): pistol 10 -> 10, SMG 8 -> 8, sniper 10 -> 11,
  knife 18 -> 14. `npm run perf`: all 12 fingerprints equal. No allocations per frame.
- Tests: check 829 green, build, e2e `reload` (new: 8 phases per gun to `artifacts/reload-*`,
  draw calls < 100), `weapons`, `aim`, `locker` green.
## Battle Royale: bots spread out on the sky island (2026-11-16, branch `claude/royale-bot-spread-3763aa`)

User: right after the start the bots on the upper platform mostly run to the same spot; they
should go to different places and act randomly.

- Cause: on the sky island a bot had no errand (`RoyaleBots.steer` only runs on the ground), so
  its tactics drove it. All bots see each other up there (protected, but still picked as
  targets), went into fight, retreat and hold modes, and their goals were nodes of the island's
  waypoint graph, which has none on the sky island: the nearest ground node under it (about
  20, 34). Everyone walked to the rim above it (about 13, 29) and stood there; a few walked off.
- Fix (Battle Royale only): `src/game/modes/royaleSkyWait.ts`. While on the sky island a bot
  gets `sightRange` 0 (no fights; reset to its style's range each tick on the ground), and an
  errand to one of the free sky spots (`skySpots`): 8 seeded draws, the one fewest other bots
  chose within 4 m wins; first walk after 0-3 s, stays 2-8 s plus the walk at each spot; 4 s
  before its rolled jump it walks to one of the 5 rim spots facing its landing spot (the throw
  goes out from where it stands, so it also leaves on the right side). `Bot.errandDirect`
  walks straight at the errand without the waypoint graph and stands still within 0.6 m; the
  edge check stays on. No tuning value changed; the ground errands are untouched.
- `npm run royalespread` (new): positions of the fighters on the sky island at 5/10/20/28 s
  and on the ground at 45/60 s (cells, largest group, mean distance). 8 matches, old -> new:
  10 s on the sky: cells 5.4 -> 22.6, largest group within 3 m 22.6 (83 %) -> 3.4 (12 %), mean
  distance 3.0 -> 13.2 m; 20 s: largest group 12.0 (99 %) -> 1.9, mean distance 1.7 -> 14.1 m.
  Ground at 45 s about equal (largest group within 25 m 2.4 -> 2.1, mean distance 253 m both).
- `npm run royales` (new `ROYALE_SEED`), 48 hard matches each (seeds 101-148), old -> new:
  mean length 5.3 -> 5.4 min, longest 7:36 -> 7:34; zone deaths per match 0.85 -> 0.9; last 3
  out to the zone 11 of 96 -> 12 of 97; finals decided by the zone 5 of 48 -> 7 of 48 (first
  24: 2 -> 5, next 24: 3 -> 2: noise of different matches; the cases are the known one of a
  bot upstairs at 6.8 m). Gunfights counted drop by about a third: the sky island's pretend
  fights are gone.
- `npm run perf`: every fingerprint equal (its island entry is a Brawl, no sky island).
  `royalestart` fingerprints change (seed 7: dd0c6b5a k15 -> 32585705 k18; seed 8: d4d795f4
  k20 -> 3506af7c k16); sky island ticks 0.63 -> 0.63 ms mean (seed 7), the machine was busy.
- Tests: `royaleSkyWait.test.ts` (spread, no fights, rim before the jump, same seed same).

## Office PC performance pass (2026-11-16, branch `claude/perf-office-8c44e6`)

- Goal: faster on a weak office PC without any visible change (graphics, textures, gameplay).
- Tool `tools/officeperf.ts` (built game, headless Chrome on the real GPU, 1280x720, Medium,
  `gfx=next`): per frame callback CPU ms (median/p95/p99/max), GPU ms (timer query), frame
  intervals, frames over 20/33 ms, draw calls; `--rate=1,4` CPU throttling (CDP), `--runs`,
  `--views` (fixed island views, sim stopped; `--big` at 4K, `--viewurl`), `--profile`
  (self and inclusive time), `--alloc` (sampled allocations), `--trace` (main-thread events,
  long tasks). Baseline from a detached worktree of 25c0e3b, same tool.
- Findings: the main thread spends about 1 ms per frame unthrottled (Battle Royale, 30 bots),
  about 0.1 ms of it in style, layout and paint (the HUD already writes only changes). Three.js
  `render` is 40-45 % of the JS time (setProgram/uniform uploads 17 %), enemy health bars 3.4 %
  (two rays per bot per frame), figure shadow update 3.5 %. JS garbage is mostly numbers boxed
  inside Three.js uniform setters; our own allocations are small (typed rings, cached arrays).
- Changes: `figureShadows.ts` skips the clear of a map that stayed empty and sets
  `uFigShadowOn` 0 while no stand-in was drawn (the shaders return "lit" at once; an empty map
  gave exactly that). `enemyBar.ts` tests behind/off screen before the sight rays.
  `chunks.ts` compares squared distances (`Math.hypot` per chunk per frame).
- GPU per frame, 4K fixed views, median of 3 runs: island alone Town 1.43 -> 1.30 ms, Port
  1.27 -> 1.10, Castle 1.30 -> 1.12, Meadow 1.25 -> 1.11; with 30 bots Town 2.50 -> 1.78, Castle
  2.46 -> 1.90, Meadow 2.88 -> 2.18, Port 1.55 -> 1.52 (a bot near: the pass runs). Live matches
  at 4x CPU throttling, frame callback p95 (3 runs): Battle Royale 7.3-10.4 -> 3.5-4.8 ms, duel
  3.2-5.3 -> 1.7-2.7 ms, Foundry 4.2-10.0 -> 3.6-5.7 ms. A/B of one frozen frame (clock
  stopped, old logic patched back in): 0 pixels differ. `npm run perf`: fingerprints equal.
## Lobby robot (2026-11-16, branch `claude/lobby-character-31bc56`)

- Asked first: three variants as a throwaway prototype with clips (A robot on a lit platform in
  front of the orbiting map, B on the map with the camera flying to it, C a big close-up, D = A
  with a push-in on hover). The user chose B and asked for a fly-in that never goes through or
  hugs walls on any map; the gun is the one last picked in the locker.
- `render/lobbyFigure.ts`: the crew robot (worn frame, finish dye and glow), the gun model in its
  skin scaled to its length in the hands and laid across the body from the right hand (same arm
  chain as the shader), breathing, head drift, a slow twist; a blob shadow. The figure's own
  block guns are hidden.
- `render/lobbyShot.ts`: solids are the boxes (not the invisible rim), scenery shapes, gates and
  movers' swept boxes. A shot (feet spot, camera direction) is clean when the camera keeps 0.6 m
  from any solid at the angle and both swing ends (0.18 rad), six points of the robot are in
  sight, rays across the frame (7 x 3) meet nothing within 1.8 m, and the fly-in (26 m back,
  rising 0.55 m per m) keeps 0.45 m room every 0.5 m and nothing within 2.5 m of the lens every
  1.5 m. Spots tried: spawn, duel spawns, all bot waypoints, 48 directions each. Among clean shots
  with robot and camera under open sky, the best by vista (frame rays reaching past 12 m; sky 0.6),
  room around the camera and looking toward the arena's middle. Decor props (thin, on walls,
  only the duel arenas) are not counted. `npm run lobbyshots` writes `lobbyShots.ts`.
- Playtest pictures along the way: first shots stood inside the Skyline Hotel and the Hollow Farm
  barn (open sky became a condition), the robot stood dark against sunset light (own light pass),
  and on Hollow Farm and Skyline a wall and a bush swept past the lens mid-flight (lens check along
  the fly-in).
- `render/lobbyStage.ts`: the robot's own scene drawn after the arena with the same camera and
  depth; key light from the camera side, rim in the glow color; program keys carry the arena
  theme (the grade is in the shader chunk), compiled next to each arena and after a look change.
- Start: dressing the robot at menu creation cost a 369 ms task before the first frame; now the
  look is set in an idle moment after the menu is ready and the robot grows in over 0.4 s.
  `startperf` (SECONDS=15, busy machine), menu first visit: first frame 3402 -> 2117 ms, worst
  frame 395 -> 50 ms; repeat visit: 636 -> 535 ms, worst 95 -> 35 ms; heap 200 -> 205 MB. Match
  scenarios unchanged within noise.
- Draw calls in the menu on Foundry with the SMG: 13 per frame in all; the robot is 7 meshes with
  the SMG, 9 with pistol or sniper, 13 with the knife (body, glow, blob, gun parts).
- Locker untouched: the menu notes clicks on the locker's gun buttons in the capture phase (the
  locker redraws its list on the click). Back in the menu the look is read again; a finish or
  skin repaints, a new frame or gun rebuilds.

## Merge round 2026-11-16 (coordinator)

Merged reload-mag, locker-polish, royale-bot-spread, perf-office and lobby-character into main
(doc conflicts kept both sides). check 836 tests green, build green. perf: every fingerprint equal
to the royale-bot-spread branch and to main before (island 37106ab0, sum of means 0.386 ms). e2e:
chromium 98 passed; fx slide and onlineMenu create-room failed once under full load and passed
when re-run alone; solo 10 passed.

## Load freeze (branch claude/load-freeze, 2026-11-16)

User report: right after loading or reloading, the menu map does not turn and nothing reacts for a
few seconds, then the picture jumps. Chrome (`tools/menufreeze.ts`, 3 repeat visits each, kept
profile, clicks every 150 ms) never showed it: worst frame gap after the first frame 1x 59-116 ms,
4x 137-290 ms, main and branch alike. Firefox 160 on this PC (injected probe: rAF gaps, a 20 ms
timer for main-thread lag, every WebGL call over 30 ms with its stack) did, in every run: worst gap
4401-4806 ms right after the first frame. Firefox has no `KHR_parallel_shader_compile`, so three's
`compileAsync` creates the programs and resolves at once; 38 programs (lobby robot 5, locker gun 2,
`GunStage.prewarm` 31) were queued within 70 ms and the robot's first draw (a `bufferData`) waited
4.3 s for the GPU process. Fix: `compilePaced` (per object `renderer.compile(item, camera, scene)`,
wait for the new programs, next frame; `compileAsync` where the extension exists), used by the menu
arenas, the lobby robot and `MenuStage` (locker); no skin prewarm without the extension. After:
worst gap 152-169 ms (3 runs), the robot still appears; the steps of the arena warm-up show as
single 130-160 ms frames 2-10 s in. Chrome unchanged (same calls). `startperf` royale and duel-1:
worst frame after Fight 54-79 ms as before. perf fingerprints equal.

Second round (same day): the user sees it also in Chrome, live and local, and after a round (a page
load: `location.href = pathname`). Chrome at 4x CPU (`RATE=4 npm run startperf`, menu, no input,
main and branch taking turns, 3 rounds): repeat visit longest task after the first frame 154-163 ->
92-95 ms, sum 834-904 -> 356-439 ms, first frame 1108-1120 -> 944-963 ms, heap 206 -> 144 MB; first
visit longest 184-335 -> 118-136 ms, sum 1310-1376 -> 805-859 ms. `menufreeze` (clicks every 150 ms,
so no calm work runs): 4x repeat worst gap 137-166 -> 66-68 ms. Firefox 160 after: worst gap 140-175
ms (3 visits, the 2nd and 3rd reloads). Causes and changes: `crewDetailTexture` (40-60 ms at 1x) now
`prepareCrewDetail` in 128-row slices; `GunStage.prewarm` one pattern per idle step; locker warm-up
after the robot shows; `bakeStore` talks to `storeWorker.ts` (IndexedDB code in `bakeDb.ts`); menu
island bake via `prebakeChunksQuietly` (parts one chunk per calm moment, then `hasEntry`).

## Merge of the load freeze fix (2026-11-17, coordinator)

Merged `claude/load-freeze` (paced shader compiles where the browser cannot compile in parallel,
menu start work spread over frames, browser storage in a worker). check 839 tests, build green, every
`perf` fingerprint equal (island 37106ab0). e2e: chromium 119 passed; smoke failed on a console
error for `/favicon.ico` (404, the page never named an icon; the new menu start timing let the
request land inside the test): `index.html` now names an empty icon (`data:,`). onlineMenu
"opponent leaves" failed once under full load and passed alone; solo 10 passed.

Third round (2026-11-17, branch claude/load-freeze-ff): the user found Chrome very good, Firefox
still with small stutters at the start. Firefox 160 with the page probe (5 visits in one kept
profile, the 2nd-5th are reloads like a return from a round): every frame gap over 33 ms after the
first frame was a single shader program (`getProgramParameter` in `compilePaced`): the lobby robot
(3 programs, 75-155 ms) right after the loading screen, then each other arena in calm moments
(6 programs: about 70, 77, 30, 21, 140, 50 ms) for 2-9 s. Main: 10-30 gaps over 33 ms, worst
228-293 ms before a mode switch at 9 s; branch: 0 (one run 1-2 gaps of 45-60 ms). Mode switch dim:
main 0.09-1.4 s, branch 0.84-1.1 s (first visit 5.6 vs 5.9 s, both mostly the worker's light bake).
First frame about 0.5 s later. Chrome side by side with main (menufreeze, 2 rounds, 3 runs each):
4x repeat worst gap 71/71 vs 72/80 ms, 1x 38-45 vs 34-45 ms. Measuring notes: Firefox throttles a
window it thinks hidden (gaps of exactly 1000/2000/4000 ms); `user.js` with
`widget.windows.window_occlusion_tracking.enabled=false` stops it. Another session's leftover
Firefox probes (modeprobe, port 4199) kept the PC busy during these runs; only side-by-side numbers
are compared.
Re-measured on a clean process list (no foreign Firefox probes), main and branch taking turns,
2 rounds x 5 visits: before the mode switch at 9 s main 17-38 gaps over 33 ms, worst 139-225 ms;
branch 0 on reloads, 1 gap of 67-72 ms on the first visit. First frame on reloads main 1.66-2.05 s,
branch 2.00-2.08 s. Switch dim on reloads main 0.09-0.45 s, branch 0.54-0.55 s; first visit (light
bake in the worker) main 3.6-6.3 s, branch 5.2-5.9 s.
## Battle Royale lobby (2026-11-17, branch `claude/royale-lobby`)

User: the arenas' fly-in to the robot looks good, but Battle Royale still showed the old slow,
soft picture and video loop of the island; it should get the same, without lag. Building the
island in the menu stays out (its build held the main thread 0.3-1.3 s, `menuIsland.ts` history).
Instead `levels/royale/skyLobby.ts` builds Skyhaven alone from `skyIsland(kit)` (the floating
island every match starts on: plaza, beacon, meadow, diving boards, waterfalls), moved so its plaza
is at the origin, and the menu shows it like an arena (light bake in the worker, paced compile,
warm-up with the other modes' first maps). The robot stands on the meadow edge (-14, 0, 2), found
by `npm run lobbyshots` among `floorSpots` (every 2 m where a box top carries the whole body); the
arenas' shots are unchanged. First try in the island's meadow theme: the arena look ringed the map
with hills at ground height, which hung as dark blocks in the air; the noon theme puts floating
islands round it, clouds below. `MenuIsland` is no longer imported (its 8.5 MB video no longer
ships; `royale-backdrop.jpg` stays as the island's map card; `npm run thumbs` still makes both).

Measured, main (ea2aaab) and branch from the same `dist-perf` builds, own ports:
- `menufreeze` Chrome, 3 repeat visits, median: start in Royale 4x repeat boot 2651 -> 1902 ms, worst
  gap 155 -> 125 ms, longest task 151 -> 120 ms; 1x equal (33-46 ms). Duel start equal; the first
  visit at 1x 4349-4595 vs 4292-4979 ms over 3 alternating runs.
- `startperf` menu: 1x equal; 4x first visit worst frame 304 -> 187 ms, repeat 218 -> 109 ms, first
  frame 2294 -> 1673 ms. Royale match start unchanged (no match code touched).
- Mode switch probe (built game in real Chrome and Firefox 160, injected rAF probe that clicks the
  mode tabs, 3 visits per row, kept profile): Chrome worst gap on the switch to Royale main 40-55 ms,
  branch 5-35 ms. Firefox (measured without `claude/load-freeze-ff`, worst gap / sum of gaps over
  50 ms): switch to Royale main 145-170 / 740-780 ms, branch 135-165 / 480-775 ms; first 5 s after
  boot equal (140-175 ms worst). Worse: starting in Royale, then Duel on a repeat visit, 140-150 /
  700-725 -> 140-145 / 1025-1060 ms (main had the last arena built behind the Royale picture; now
  Skyhaven is built first and the duel arena after it).
- e2e: `menus.spec.ts` checks Skyhaven is built and the island never (was: picture and loop);
  `tools/menushots.ts` waits for Skyhaven instead of the video. Menu specs 31 + 1 passed; the online
  room test failed once under load and passed alone (as in earlier merge rounds).

## Merge of the Firefox menu start and the Royale lobby (2026-11-17, coordinator)

Merged `claude/load-freeze-ff` and `claude/royale-lobby`. One code conflict in `src/ui/mainMenu.ts`:
the boot waits for `preview.ready && robotIn` (Firefox branch) without the removed menu island
(Royale branch), and the locker warm stays Firefox-conditional. PROGRESS state entries for the
lobby and the load freeze merged into one each. check 839 tests, build green, every `perf`
fingerprint equal (island 37106ab0). e2e full run: 108 passed, 13 timeouts while the PC was busy
(run took 15.5 instead of 9 min); the failed specs re-run: 45/45 and friends 2/2 passed.

## Stutter pass (2026-11-17, branch `claude/stutter-all`)

User: mini lags after landing in a Battle Royale and now and then in the match, the locker
stutters when opened after a reload, fix stutters everywhere; test mainly in Firefox. New tool
`tools/stutter.ts` (`stutterProbe.ts`): a small server puts a probe into the built page that plays
the scenario like a player (Fight, run, turn, jump, fire; locker: every tab, skins, frames,
finishes, offers; pointer lock faked) in Chrome (Playwright) and Firefox 160 (started on a kept
profile, `user.js` against hidden-window throttling and coarse timers), records every frame over
20/33/50 ms with the WebGL work in it (program, texture, buffer calls), `--profile` the Chrome
samples per slow frame, `--ffprof` Firefox's own profiler (MOZ_PROFILER_STARTUP, written on a
polite close). Builds unminified (same code, names readable), first visit + 3 reloads per row.

Causes found:
- Locker, Firefox: opening it compiled about 30 skin programs for the pictures (one per frame,
  80-350 ms each); each robot frame or finish click built the robot's two programs again (the old
  model was freed first, so three dropped the shared programs); each skin clicked compiles once.
- Locker, Chrome 4x: the robot tab drew before its programs were ready (115-128 ms wait); each
  click redraws the tab (layout 35-50 ms); the menu warmed another arena in one task (60-116 ms).
- Battle Royale, Firefox on this PC (RTX 3060): reloads 0-2 frames over 33 ms in 3 min; the rare
  50-74 ms frames had the page's main thread idle (the GPU process was busy). Chrome 4x: bot sight
  rays bunched in single ticks (50-75 ms frames on the sky island), 44 bots' first steps at once
  2.2 s after Fight (audio nodes + planning, 137-188 ms), Fight's AudioContext (51 ms).
- Firefox compile test (own page): linking a program stills the screen ~200 ms whether its
  result is asked for at once or 0.3/1 s later, so it can only be avoided, not hidden.

Changes: kept skin pictures (`ThumbKeep`, one IndexedDB entry, per build and menu look, `toBlob`),
a keeper material per pattern, robot preview and lobby figure free old parts after the new ones
compiled, robot preview shows a new robot once compiled, menu warm-up builds and compiles an
arena in two calm moments. Tried and dropped: drawing everything once into one pixel behind the
loading screen (A/B in Firefox, 4 visits each: no difference).

Numbers (reloads; frames over 33 ms / over 50 ms / worst ms / sum of frames over 33 ms):
- Firefox locker: 41-42 / 40-41 / 356-363 / 6001-6040 -> 14-18 / 11-14 / 255-276 / 1668-2264
  (first visit unchanged: 42 -> 36 stalls, every picture renders once).
- Firefox back to menu, duel, Brawl, Battle Royale: unchanged code, 0-2 / 0-1 / up to 38-67.
- Chrome 4x (headless) locker: >20 ms 58-63 -> 26, 13-16 -> 13-14 / 6-8 / 88-127 -> 72-93.
  Back to menu: 7-10 -> 6-7 / 6-7 -> 3 / 97-100 -> 70-82 / 505-622 -> 320-396.
- Chrome 1x locker: 0-1 / 0 / 0-45 -> 0 / 0 / 0.
- perf fingerprints equal (island 37106ab0 k13). check 841 tests, build green, e2e 122/122 with
  one worker (with four: pause-menu small window and three onlineMenu tests failed under load).
Measuring notes: a headed Chrome window that gets covered or minimized runs 1 frame per second
(the user was working at the PC); headless Chrome sometimes paces at 24 FPS (41.7 ms frames),
so compare >50 ms and worst there. Firefox sometimes runs whole stretches at 48 FPS (21 ms).

### Merge: stutter pass (2026-11-17)

`claude/stutter-all` merged into main without conflicts. On the merged main: `npm run check`
green (841 tests), build ok, `npm run perf` fingerprints unchanged.
e2e: chromium 119 passed, 2 failed (both `onlineMenu`, a known timing flake under load; 4 of 4
passed when run alone), solo 10 passed.

Second round (same day, user: "ja setzet das gerne um aber ohne das spiel zu beeinflussen"):
the per-arena grade moved from shader literals into a uniform `recoilGrade` that a small wrapper
around the context's `useProgram` sends to each program when it is bound and the grade changed
(three uploads only a material's own uniforms; `toneMappingExposure` was not free: the island's
storm uses it). Theme program keys in the menu and the lobby robot are gone. Firefox `--scen=maps`
(8 switches, reloads): 25 stalls over 33 ms, 1.99 s -> 2, 0.13 s; worst 135-138 -> 87-90 ms
(two arenas still need one program of their own). `--scen=lockeropen` reloads: 2-3 stalls,
0.20 s -> 2-3, 0.16-0.19 s; first visit unchanged (32 stalls, 5.3 s: every skin picture).
`tools/lookdiff.ts` (page clock frozen, dev server, real GPU): 20 pictures before/after, all
identical except the run-to-run noise seen between two "before" runs (at most 1 px of 1-4/255;
one view 1135 px, the same in before/before). perf fingerprints equal, check 843 tests, e2e
menus 20, locker 2, then the whole suite with one worker 122/122. Not done: shipping the locker's pictures. They depend on the shown sky (8
moods), the pixel ratio (1, 1.25, 1.5, 2) and size (grid, shop): 0.73 MB per mood at ratio 1
for the 156 grid pictures, 100+ MB for all; rendering them without the arena's sky would change
how they look.

### Merge: colour grade as a uniform (2026-11-17)

Second round of `claude/stutter-all` merged into main without conflicts (585902c colour grade
as a uniform, 728a0ad stutter scenarios, c931f4a docs). On the merged main: `npm run check`
green (843 tests), build ok, `npm run perf` fingerprints unchanged. e2e: chromium 116 passed,
5 failed under load (fullscreen, menus Royale page, onlineMenu x2, profile); all 27 tests of
those four specs passed when run alone with one worker. Solo 10 passed.
