# Progress

Current state, decisions, known issues, next step. The full story milestone by milestone is in
`docs/HISTORY.md` (read it only when the reason behind old code matters).

## State (2026-11-14)

- **Game:** desktop browser FPS, every shot moves you. Modes: playground, time trial with ghost
  (4 courses incl. Spire Run, Rooftops), aim training, duel vs bot, Brawl (free for all),
  Team Deathmatch, online 1v1 (authoritative server, prediction), clips and kill cam, profile with
  XP, robot skins, records, friends list with friend code (no accounts).
- **Arenas:** Plaza (duel-1), Twin Spires (duel-2), Sky Crown (duel-3), Foundry, Freighter,
  Hollow Farm, Skyline Hotel. Guns: pistol, sniper, SMG, knife; hit zones head, shoulders, body,
  legs (`src/sim/hitZones.ts`).
- **Live (from 2026-12-07):** https://recoil.alexgaitanidis.de as static files on netcup webhosting, no online
  server (VPS cancelled, user decision): `npm run webupload` packs `web-upload.zip` (build without
  online entries, no source maps, `deploy/webspace.htaccess` with the Caddy caching), upload and
  extract it in Plesk. Before: (netcup VPS, Docker + Caddy, `npm run deploy -- recoil`,
  guide `docs/VPS-ANLEITUNG.md`). Protocol version 17. Not deployed yet: friends list, hit zones,
  online fixes, M32, M33 (the user deploys; the SSH key has a passphrase).
- **Roadmap v4 (user, 2026-11-11):** M32 performance (done), M33 BR tech and map (done),
  M34 rules: landing from a sky island, loot (pistol/SMG/sniper in grey, blue, gold), shrinking
  zone, the mode; M35 BR bots; M36 victory screen; M37 online latency. One at a time.
- **M32 (performance):** box grid for collision and rays, shared bot visibility table, shader
  checks only in dev. `npm run perf`: 11 bot matches with fingerprints that must stay equal
  (brawl duel-1 `97d14395 k25` ... tdm skyline-hotel `45305460 k15`, island `37106ab0 k13`
  since bots-tougher), sum of means 0.41 ms.
- **M33 (island):** Halcyon Isle (`src/levels/royale/`, id `royale`), about 650 m across,
  21 places, 77 lift pads, 315 loot spots, built on first use. Chunked rendering
  (`src/render/chunks.ts`), bot graph of 2439 waypoints, lazy sight and heap paths above 512
  waypoints. 31 fighters: 0.72 ms per tick. First visit 4.0 s, again 1.05 s; JS heap 204 MB.
- **Battle Royale (M34-M36), awaiting the user's test:** `?level=royale&mode=royale` or the
  menu card (the island now shows in the menu backdrop and map picker). Sky island 220 m up,
  glide, land. Inventory: three gun slots (any gun, two snipers fine) and the knife; reserve
  rounds per gun kind to find; guns go into free slots when walked over, F swaps the held one
  (it drops) or opens a chest. On the map: guns, ammo boxes, medkits (+40 HP), shield cells
  (+50, shield takes damage first), chests (a gun of its tier or better, rounds, healing); the
  fallen drop everything; gold supply drops at each shrink; no kill heal. Out: spectate (Space
  next, Enter results); at the end the camera circles the winner under an end card. Other
  players' sounds fade with distance and go silent at a reach per sound. The island's ground
  blends its surfaces. Since the M36 playtest: bot styles (looter, hunter, sniper, camper, rat;
  60-230 m sight, firing while closing in), Skyhaven (the new sky island), the map on M,
  furniture in every storey and props in the streets, a glide that banks and widens the view,
  a glass-panel HUD; glows no longer blow out to white. Since the second playtest: 40 bots,
  supplies carried and used over time (one key each, X/V pick for you; first-person animations),
  more shields, a harsher late zone, a smooth throw off the sky island, a smooth spectator
  camera, far islands and clouds on the horizon (camera reach 2400 m on the island), ammo and
  supply models, ground-colored dust, a chiptune victory jingle. `npm run royales`: 45 hard
  bots finish in about 5.6 min, 0.37-0.56 ms per tick. `&seed=<n>` replays a match. Code: `src/sim/inventory.ts`,
  `src/game/modes/royale*.ts`, `royaleSetup.ts`, `royaleCamera.ts`, `ui/royaleHud.ts`,
  `ui/royaleEnd.ts`, `render/royaleView.ts`, `audio/hearing.ts`.
- **Graphics modernization (branch `graphics-modernization`, 2026-11-13):** plan in
  `docs/GRAFIK-MODERNISIERUNG.md` (German). Test scene `?lookdev=1` (`src/lookdev/`): Kenney
  blaster, Quaternius mech fitted to the hit box (`&robot=leela|george|toy`, key H), PBR map
  corner. In the game, behind `?gfx=next` (remembered; `?gfx=classic` back): every map mood has its
  own clean Poly Haven sets for the surface layers its maps use (`pbrSurfaceSets.ts`,
  `public/surfaces/sets/`, `tools/surfaces.ts`); same shader, arrays and draw calls. Repeat
  visits load 50-300 ms slower (WebP decode), first visits the same. `gpuperf -- --next`.
  Scenery (roofs, stalls, trees, hills, rocks) takes the same textures (triplanar, `sceneryShader.ts`),
  the island's RECOIL letters are brushed gold; up to ~+0.2 ms GPU on an RTX 3060.
  Figures cast real-time shadows (sun shadow map of the figures only, depth-only stand-ins,
  `figureShadows.ts`) and darken in buildings' shade; blobs stay under the player and on Low.
  Ultra gets bloom on the finished frame (colored light only, `post.ts`, +0.5-0.8 ms); env map
  256 px. At most 16 live shadow casters in their own scene; `tools/spotperf.ts` measures spots. Tools: `tools/lookdevperf.ts` (GPU time), `tools/gfxcompare.ts` (classic/next
  pictures), `tools/fbx2glb.ts`. Since the glow-up (2026-11-14, branch `glow-up`) the new look is
  the default (`?gfx=classic` back, remembered; tests stay classic). The island has its own ground
  layers (grass, sand, snow, rock, field; `groundSurfaces.ts`), aerial perspective, a sky with haze,
  sun glow and high clouds, soft cloud banks, sea foam along the coast; High/Ultra at most
  +0.13 ms GPU, Low equal (section 13 of the plan doc).
- **Bot milestone (branch `bots-balance`, 2026-11-13):** bots aim like a hand (the error
  wanders; moving, strafing and jumping targets are hit less; a change of direction fools them),
  play each gunfight by a rolled plan (trade, push, peek, flank, heal, leave; `src/bot/engage.ts`),
  heal in cover, join fights they hear, run into the zone while fighting. Battle Royale only:
  guns fire 8 % slower, SMG 7 % less damage, gold half as common. `npm run botfight` (bot vs a
  standing/strafing/moving target) and fight statistics in `npm run royales`. Details and
  before/after numbers in HISTORY.
- **Bots tougher (branch `claude/bots-tougher-da5b73`, 2026-11-14), awaiting the user's test:**
  Medium, Hard and Insane aim about 12 % tighter (Easy unchanged). Battle Royale: each bot has a
  seeded talent around its level (`src/bot/talent.ts`), and the bots left play better as the
  field thins out (talent at least +0.6 by the last three); low bots break off at once, sprint
  for cover, heal and shield up, and come back full (`src/bot/mend.ts`). `npm run royales`
  now also reports quick heals, the talent of the last 3 and hit rates early and late.
- **Bots in the endgame (branch `claude/bots-endgame`, 2026-11-15), awaiting the user's test:**
  the last bot no longer dies to the zone so often (finals the zone decided: Hard 4 -> 1 of 12,
  Medium 5 of 6 -> 2 of 12, Insane 3 -> 0 of 6). Bots get unstuck on errands (`src/bot/unstuck.ts`:
  plan the way again after a break, hop, avoid the waypoint, run straight), leave for a far zone
  by its distance, look for cover inside the zone, sprint in when the zone hurts them. Battle
  Royale only. `npm run royales` reports zone deaths of the last 3 and stuck bots.
- **Battle Royale supplies (branch `claude/br-supplies-17059b`, 2026-11-14), awaiting the
  user's test:** one key per supply: 5 bandage (+20 up to 75), 6 medkit (+100), 7 shield cell
  (+25), 8 battery (+50); X quick heal and V quick shield pick for you (big one when 50+ is
  missing or the small one cannot help: the bots' rule, unchanged). Tap uses one, holding goes
  on with the next while it helps, the same key again cancels, another key switches, firing or
  a weapon key cancels. A key that would do nothing shakes its slot and says why ("Health is
  full", "Bandages heal only up to 75", "Shield is full", "No medkits"). The vitals card shows
  four slots (key, count, gain; X/V tag on the one the quick key would use; dim when it would
  not help). Saved bindings move 5/6 over. Code: `royaleSupplyKeys.ts`, `ui/royaleVitals.ts`.
- **Battle Royale map milestone (merged into main, 2026-11-14):** fighters
  start spread over Skyhaven, dealt anew each match (`src/game/modes/royaleStart.ts`; the player
  had always started in the same corner). A cover pass after the trees (`src/levels/royale/
cover.ts`, pieces in `coverKit.ts`) fills open ground with walls, hedges, boulders, logs, ruins,
  drifts, hides, boats, breakwaters, sandstone ruins, carts, bales, barriers, blast walls and
  crates; four small new places (`landmarks.ts`): Shepherd's Rest, Wreck Cove, Sunken Caravan,
  Frost Camp (25 places, 408 loot spots). `npm run royalecover` measures cover and sight lines:
  open ground with cover within 6 m 27 -> 60 % (between places 15 -> 51 %), exposed spots 63 ->
  15 %. Island 8840 -> 10463 boxes, bot graph 2396 -> 2419 waypoints, 7145 -> 6431 links.
- **Battle Royale HUD (merged into main, 2026-11-14):** one vitals card
  bottom left (shield in four segments of one cell each over the health bar, then the supply
  slots, see below); hits on a shield mark blue and split, spark blue, show blue damage numbers and have
  their own glassy sounds; a broken shield bursts into shards (own cue); your own shield has
  its own hit and break sounds. Key tips on the loading screen and the start card, off with
  "Don't show again" (setting `royaleTips`, back on in Settings > Controls). Code:
  `ui/royaleVitals.ts`, `ui/royaleTips.ts`, `ui/shieldHits.css`, `audio/shieldSounds.ts`.
- **Main menu glow-up (2026-11-14, merged into `main` with the graphics glow-up):** the
  slim lobby column of before; its first card holds the five modes as one row of small buttons
  (`menuParts.ts` `modeSwitch`, `menuModes.css`; big picture tiles were too much for the user),
  then map card, difficulty, Play; Enter plays (Practice: the Playground), left/right walk the
  modes; pages fade in. Battle Royale showed a picture and a video loop of the island
  (`menuIsland.ts`, no longer used since the Royale lobby, 2026-11-17; `royale-backdrop.jpg` is
  still the island's map card) instead of building the island in the menu. Settings: sections in each
  tab, the graphics presets as cards with the kind of PC each suits (`settingsSections.ts`).
  Pages moved to `menuScreens.ts`, navigation to `menuNav.ts`; `tools/menushots.ts` takes
  1920×1080 menu pictures. Nothing in the game changed.
- **Sound: slide and 3D (branch `claude/audio-3d-810d15`, 2026-11-14), awaiting the user's
  ears:** the slide is a soft, varied rush 6 dB quieter (`audio/movementSounds.ts`). Other
  players' sounds go through a pool of 32 HRTF voices (`audio/spatial.ts`): a slight stereo
  widening (left/right 2.4 -> 6.5 dB for a shot at 20 m), a darker filter behind you, muffled
  and 5 dB quieter behind walls (two rays, `audio/occlusion.ts`), more room with distance,
  shots fade from a near layer into a far one (`audio/enemyShots.ts`); enemy steps have a heel
  click and carry 40 m, enemy slides are heard. `?sounds=1` has 3D and slide rows,
  `npm run soundcheck` movement and 3D tables.

- **Start stutter (branch `claude/start-stutter-3fb4a2`, 2026-11-15), awaiting the user's test:**
  the stall 2 s after Fight in a Battle Royale (44 bots planning at once in the first tick,
  65-115 ms frames) is gone, and the sky island and glide cost the bots a third of before.
  Same matches (all fingerprints equal). Shared waypoint grid with exact ring search
  (`src/bot/waypointGrid.ts`), rays skip grid cells they pass high above (`grid.top`),
  overlooks and first sights worked out during the start card and countdown
  (`src/game/botWarmup.ts`). `npm run startperf` (built game in Chrome: frames and long tasks
  from the load on) and `npm run royalestart` (sim ms per tick in a Battle Royale's first 50 s).
- **Side mouse buttons (branch `claude/mouse-thumb-buttons`, merged 2026-11-15), awaiting the user's test:**
  Mouse 4/5 never leave the page in Firefox either, and are bindable there. Cause found with real
  Windows input (SendInput): Firefox never hands side buttons to pages and goes back itself, and
  it skipped the guard entry made at load (no input yet), so back left the game. Now
  `src/input/mouseNav.ts` adds three own entries after the first input and turns a back or
  forward into a short Mouse 4 / Mouse 5 press. Chrome: unchanged (mouse events cancelled).
- **Locker, contracts, Bolts, daily shop (branch `claude/locker-shop`, merged 2026-11-15), awaiting the
  user's test:** the locker has Weapons (a skin per gun, big draggable preview, rendered skin
  pictures), Robot (frame by level, moved from the profile; finishes), Contracts (30 steps for
  today's modes with progress) and Shop (daily offers seeded by the date, rarities, two-step
  buy). Bolts are earned in every fight mode, time trial, aim and contracts (values in
  `src/game/economy/config.ts`), shown in the top bar, on result screens and as match toasts.
  42 gun skins (31 procedural shader patterns, no extra draw calls), 14 robot finishes; Battle
  Royale bots wear finishes. Old unlocks carry over. Code: `src/game/economy/`,
  `src/render/skin*.ts`, `src/ui/locker/`. Details in HISTORY.
- **Locker polish and German (branch `claude/locker-polish`, 2026-11-15), awaiting the user's
  test:** Contracts as a list of lines plus one line large ("Now": one sentence with the goal,
  where it counts, a big bar, the reward); the Shop with the chosen offer large in 3D, six even
  cards, a countdown, "New today" and 50 Bolts for the first visit of a day; skin pictures at
  their shown size x pixel ratio (were 192x112 scaled up); thin scrollbars that keep their
  distance. The whole game in German or English: `t()` in `src/i18n/i18n.ts` (the English text
  is the key, tables `src/i18n/de1-4.ts`, 782 texts), follows the browser, Settings > Controls >
  Language (reload), `?lang=de|en`. `npx tsx tools/i18nmissing.ts` lists texts without German.
- **Battle Royale island life (branch `claude/br-island-life`, merged 2026-11-15), awaiting the
  user's test:** the end zone closes anywhere on the island's dry land (25 places over 300 seeds,
  none above 12 %; before 13 places, Brightwater 50 %), same seed same zones. Secrets the player
  opens with shots or by walking: chapel bell (bots come to look), three fire bowls -> lighthouse
  beam + gold chest, the duck lays a golden egg after 10 hits, a fox leads along glowing paw
  prints to a buried gold chest, the saucer's beam lifts anyone on the dome into a glide. Gulls
  scatter, whales surface, Echo Mesa echoes shots, a storm in about 1 in 6 matches
  (`?storm=1` / `?storm=0`; since storm-quieter rain -8 dB, thunder about -5 dB heard, indoors
  still about 10 dB under outdoors; `npm run soundcheck` has a storm table). Code: `src/game/modes/royaleEndSpots.ts`, `royaleSecrets.ts`,
  `royaleFox.ts`, `src/levels/royale/secrets.ts`, `src/render/island/`, `src/game/islandLife.ts`,
  `islandStorm.ts`, `src/audio/islandSounds.ts`, `islandAmbience.ts`. Details in HISTORY.
- **Crew robots (branch `claude/robots-v9`, merged 2026-11-16), awaiting the user's test:** the
  user's "Recoil Sculpt V9" robots (made with Codex, a render patch) replace the stone plate
  automatons everywhere (player, bots, dummies, kill cam, locker). Six silhouettes: Block
  (jersey) and its long-sleeved headset version, Flip (track jacket) and its backpack version,
  Patch (hoodie and cap) and its cargo version (neck warmer, side pockets, hip bag); elbows
  (parts 13/14), tailored garment meshes with soft shading, one shared 1024 detail texture for
  fabric, paint and metal, a slow weight shift while standing. Eyes, sole edges and piping glow
  in the robot's or finish's color; finishes dye the garment (78 %),
  team and role colors dye it fully; hits flash through emissive. Same body, joints, hit box
  and head plate; sim untouched (perf fingerprints equal). Code: `src/render/crew.ts`,
  `figureParts.ts`, `figureShapes.ts`, `figureShader.ts`, `crewSurfaces.ts`. Details in HISTORY.
- **Battle Royale: bots spread out on the sky island (branch `claude/royale-bot-spread-3763aa`,
  2026-11-16), awaiting the user's test:** before their jump the bots bunched at one rim (they
  saw each other, went into fight modes and walked toward the ground waypoint under the island;
  after 10 s 83 % stood within 3 m of one spot). Now each strolls between free spots of the
  island's top (rolled from the seed, away from spots others picked, stays 2-8 s), does not
  fight up there, and 4 s before its jump walks to the rim on its landing spot's side
  (largest group after 10 s: 23 -> 3 bots). After landing nothing changed. Code:
  `src/game/modes/royaleSkyWait.ts`, `Bot.errandDirect`; `npm run royalespread` measures it.
- **Office PC pass (branch `claude/perf-office-8c44e6`, 2026-11-16), awaiting the user's test:**
  nothing visible changed (A/B of the same frozen frame: 0 pixels differ). The figure shadow
  pass skips its clear and the shaders their four shadow taps while no figure is near (most
  of a Battle Royale): GPU per frame -10 to -29 % in fixed island views. Enemy health bars test
  the screen before their two sight rays (off-screen bots cost no rays). `npx tsx
  tools/officeperf.ts`: built game in Chrome at 1280x720, 1x and 4x CPU throttling, frame CPU and
  GPU ms, long frames, draw calls; `--views` fixed island views, `--profile`, `--alloc`, `--trace`.
- **Lobby robot (merged 2026-11-16, Battle Royale 2026-11-17), awaiting the user's test:**
  the user chose variant B (of A stage / B on the map / C close-up, clips shown): in the main
  menu the camera flies down to the player's robot standing on the shown arena (worn frame and
  finish, holding the gun last picked in the locker in its skin, across the body, breathing),
  then swings slowly. Per arena a spot and camera direction from `npm run lobbyshots`
  (`src/render/lobbyShots.ts`), checked: camera 0.6 m from any solid, robot fully in sight, nothing
  within 1.8 m in front of the lens (2.5 m along the fly-in), robot and camera under open sky.
  The robot draws in its own small scene over the arena (same depth, own key and rim light,
  compiled per arena grade). Code: `render/lobbyFigure.ts`, `lobbyShot.ts`, `lobbyStage.ts`,
  `ui/lobbyLook.ts`. Battle Royale builds Skyhaven alone (`levels/royale/skyLobby.ts`, the sky
  island every match starts on, a few hundred boxes, noon look with floating islands round it),
  robot on its meadow edge with the same checked fly-in; the island picture and video are no
  longer used (`menuIsland.ts`, its CSS and the 8.5 MB video still in the repo: cleanup later).
- **Load freeze (merged 2026-11-17), awaiting the user's test:** the menu hung after loading,
  reloading and coming back from a round (each is a page load). Firefox has no
  `KHR_parallel_shader_compile`: `src/render/pacedCompile.ts` builds one object's programs per
  step there; the robot compiles behind the loading screen, other arenas only bake their light
  ahead and build when chosen (in the dim), the locker's gun compiles when the locker opens.
  Firefox, 9 s after loading: 4.4-4.8 s block, then 17-38 stalls up to 139-225 ms -> 0 (first
  visit 1 of 67-72 ms). Chrome at 4x CPU: robot texture in idle slices, skins one by one, storage
  in a worker (`storeWorker.ts`), island bake only looked up; repeat visit longest task 154-163
  -> 92-95 ms, blocked 834-904 -> 356-439 ms, heap 206 -> 144 MB. `npx tsx tools/menufreeze.ts`,
  `RATE=4 npm run startperf`.
- **Stutter pass (merged 2026-11-17), awaiting the user's test:** measured
  in Firefox (user's focus) and Chrome with `npx tsx tools/stutter.ts` (one page probe plays the
  same scenario in both browsers: Battle Royale 3 min, duel, Brawl, locker after a reload, back to
  the menu; per slow frame the WebGL work, `--profile` Chrome samples, `--ffprof` Firefox's own
  profiler). Locker after a reload, Firefox: 41 stalls over 33 ms (6.0 s) -> 14-18 (1.7-2.3 s):
  skin pictures kept across page loads (`ui/locker/thumbKeep.ts`, IndexedDB, per build and
  menu look), a never-freed material per skin pattern keeps its program, the robot preview and
  lobby robot free old parts only after the new ones are compiled (each frame or finish click
  built its programs again), the robot preview shows a new robot once compiled (Chrome waited
  115-128 ms at 4x CPU). The menu builds a warmed arena in one calm moment, compiles it in the
  next. Battle Royale, duel, Brawl and back-to-menu: unchanged code, Firefox reloads 0-2 frames
  over 33 ms on this PC. Nothing visible changed; sim untouched.
  Second round: the colour grade is a uniform (`render/grading.ts`), so all arenas and the
  lobby robot share programs; Firefox, 8 quick map switches after a reload: 25 stalls (1.99 s)
  -> 2 (0.13 s). Screenshots before/after (10 game views, 8 menu arenas, locker) match within
  run-to-run noise (`npx tsx tools/lookdiff.ts`). Shipping the locker pictures was not done:
  they carry the shown arena's sky reflections and the screen's pixel ratio, about 0.73 MB per
  sky at ratio 1 (156 pictures), 100+ MB for every sky, ratio and size.
- **Measuring:** `npm run perf` (sim), `npm run gpuperf` (built game in Chrome on the real GPU:
  first frame, heap, frame times, draw calls; `-- --island` tours the island with screenshots).
- **Tests:** `npm run check` (about 833 tests). Full e2e: about 13 min, run it in the foreground
  (`PLAYWRIGHT_CHANNEL=chrome npx playwright test --workers=1`, no bundled browser here); a
  background run loses its server when the assistant's turn ends.
- **Open with the user:** test side mouse buttons, locker/shop, island life (merged 2026-11-15), German, locker polish, quieter storm and the bots endgame (merged 2026-11-16), crew robots, magazine reload, locker fixes with English default and v0.37.0, Royale sky-island spread, office perf pass, lobby robot (merged 2026-11-16, second round), menu load freeze fix for Firefox and Chrome, Royale menu on Skyhaven, stutter pass, shared colour grade for quick map switches (merged 2026-11-17); the loading screen still says "Loading" in German mode; privacy page must mention the friends list before deploying it.

## Decisions
- **Stutter pass (2026-11-17):** skin pictures are kept files, not rendered again: in Firefox every
  picture of a pattern not compiled yet costs a program (80-350 ms of still screen). Kept per
  build (the bundle's hashed file name; any code change starts afresh, dev keeps nothing) and per
  menu look (arena, quality, graphics mode: the pictures carry the arena's reflections), at the
  pixel size they were drawn at; one storage entry (the store keeps 40 entries, bakes first).
  Same pictures: `toBlob` gives the WebP `toDataURL` gave, off the main thread. Not done: one
  shader for all 31 patterns (a uniform picks the pattern): one program instead of 31, but one
  long compile and a shader rework of every skin. Drawing everything once behind the loading
  screen (so the GL layer finishes its shaders early) was tried and measured: no change in
  Firefox (A/B, 4 visits each), so not kept.
- **Load freeze (2026-11-16):** the user sees it more in Firefox but also in Chrome, live and
  local, after loading and after a round (a page load). Firefox (page probe and timed WebGL calls,
  no Playwright Firefox here): one `bufferData` in `LobbyStage.draw` waited 4.3 s for 38 queued
  programs. Paced compiling keeps the cost (0.03-0.16 s per program) but spreads it and waits for
  each program in its step; every step runs in a wrapper that sets the grade, tone mapping or robot
  theme again (the grade is a global shader chunk, steps run frames apart). Chrome keeps
  `compileAsync`. Chrome at 4x CPU (no freeze of seconds on this PC): the first frames dressed the
  robot (1024² texture), compiled the locker gun and all 31 skins in one task, and 2 s later the
  menu read the island's kept bake (~170 ms structured clone) though it never draws the island and
  Play loads a new page. Now: texture slices per idle callback (same texels, test), skins one per
  idle step, locker after the robot, IndexedDB in a worker (reads come back transferred, writes are
  copied), island bake only looked up (`count`), its parts worked out one chunk per calm moment.


  Third round (2026-11-17, Firefox still stuttered slightly): every remaining stall over 33 ms
  after the first frame was one shader program (robot 3, each other arena 6). Firefox now compiles
  nothing while the menu turns: the robot before the loading screen fades (boot 0.1-0.3 s later),
  arenas on choice inside the dim (0.54 s instead of 0.09-0.45 s), locker gun on first open. Chosen
  over a uniform-based grade (one program set for all arenas), which would touch every material.
- **Magazine change (2026-11-16):** the first-person reload is a real magazine change
  (`reloadMotion.ts`, stateless from the sim's reload progress, same shares for every gun). To
  keep draw calls, each view arm is now one mesh (vertex colors plus a per-vertex roughness,
  metalness and glow attribute) instead of four per both arms; the left arm is its own group.
  The sniper got a short box magazine under the receiver. Visual only, sim fingerprints equal.
- **Locker polish, language, version (2026-11-16):** previews share one canvas: every draw now
  gives its own camera the canvas shape (`MenuStage.fitAspect`; the shop robot was stretched
  because only the camera drawing at a resize got the new aspect; a ResizeObserver was not
  needed, the draw reads the size every frame). Shop cards use a wide picture (360 x 150) shown
  whole (`contain`). Scroll fades only at edges with more content (`scrollMemory.ts`), lists keep
  their scroll on redraw. Start language is English unless one is saved ('auto' is now saved
  too). Version lives in package.json only (`__APP_VERSION__` via Vite `define`): 0.37.0 =
  still in development (0.x), minor = last milestone M37, patch = fixes after it.
- **Office PC pass (2026-11-16):** only work that leaves every pixel and the sim alone. An
  empty figure shadow map answers "lit" in every lookup, so switching the lookup off then gives
  the same image (checked bit for bit). Not done (would change the look or needs the user):
  instancing the figures (each is two draw calls, 125+ with 30 bots in view; same look but a
  shader rework), dynamic resolution or an auto step down on slow frames, MSAA off on Low.
  The rare 100+ ms frames mid-match were not caught in about 3 min of traces; `npm run perf`'s
  island worst (116 ms) is the cold first tick (11 ms on a second pass).

- **Lobby robot (2026-11-16):** spots are found offline, not hand-placed and not at runtime
  (the search takes 10-160 ms per arena): `lobbyShot.test.ts` fails when an arena change makes a
  stored shot unclean, then `npm run lobbyshots` finds a new one. The locker stays untouched: the
  menu listens for clicks on the locker's gun buttons (`kickflip.lobby.gun`, default SMG). The
  robot gets its own lights in a second pass, not the arena's: in the arena's light it stood
  dark against the sun on sunset maps, and adding a light to the arena scene would recompile
  every arena material.
- **Crew robots (2026-11-16):** the Codex patch's weapon changes (reload animation, gun texture)
  were left out (not part of the robot task; the user may ask for them). Its robot code was
  rewritten as plain block lists (a test compared every block with the patch's output: equal)
  except two fixes so nothing looks bigger than the hit box: the cap is 2 cm lower (ends at
  1.8 m) and sleeves are 0.23 wide (were 0.235). Kept the old glow mesh for the eyes (user chose
  glowing eyes, variant A) so finish glows and animated finishes still show. Team and role colors
  dye the garment fully so TDM sides and the duel opponent stay as easy to tell as before; Factory
  shows the robot's own colors. The locker keeps its list (no group headings).

- **Bots in the endgame (2026-11-15):** two thirds of the zone deaths were bots stuck on one
  spot, mostly upstairs in houses: a fight or retreat had taken them there, and the errand's
  old way still led to a ground waypoint outside the wall (`setGoal` keeps a way while the goal
  is the same). The waypoint graph itself is whole (one piece, every node can get back to the
  ground), so the fix is in the bot: plan again after the errand walk was set aside 0.5 s, and
  a progress check by position (pacing counts as stuck) instead of "standing still on the
  ground" (each hop reset that). Leaving for the zone by distance assumes 5 m/s (sprint 7.4,
  minus detours). In the last five a rat plays the zone like the others. Arena and island
  `perf` fingerprints unchanged (only Battle Royale errands and `me.inventory` paths changed).
- **German (2026-11-15):** the English text stays the key in the code (`t('Get {n} kills with the
  pistol', { n })`), so the code reads as before and a missing entry falls back to English; a
  test fails on any `t('...')` without a German entry, any unused entry and any lost `{place}`.
  Texts that reach `t()` as data (skin names, contract steps, arena blurbs, server messages)
  are listed in `src/i18n/keys.ts`. Changing the language reloads the page: every screen builds
  its text once. Map and island place names, bot names, key names and developer panels (tuning,
  sound test, debug overlay) stay English. Terms: Locker -> Spind, Contracts -> Aufträge,
  Playground -> Übungsplatz, Time Trial -> Zeitrennen, Aim Training -> Zieltraining; Kill,
  Brawl, Battle Royale, Bolts stay (user approved the plan). The server is unchanged: the
  client translates its messages.
- **Locker polish (2026-11-15):** a daily visit bonus (0 -> 50 Bolts, approved) so a look into the
  shop pays every day; "New today" is per day and per offer (`kickflip.shopSeen.v1`).

- **Sound: slide and 3D (2026-11-14):** the HRTF alone gave bass-heavy shots only 2-3 dB
  between the ears at 20 m to the side, so a stereo pan after it (0.4 x how far to the side)
  adds a level difference at all frequencies. Being behind costs no gain of ours (the HRTF
  already takes 3-5 dB there; a threat behind must not go missing), only highs (down to 4.5
  kHz). A full voice pool drops a new sound unless it is 1.5x louder than the quietest playing.
  Occlusion uses the level's static boxes only (gates and movers do not muffle).

- **Battle Royale supplies (2026-11-14):** the user picked "one key per supply plus quick
  keys" (like a hotbar) over a single smart key with a wheel. Unlike the hotbar it borrows from,
  the key uses the item at once (no select-then-click: one step less in a fight). The quick
  keys keep `pickSupply` unchanged so the bots behave the same (`npm run royales` seed 101
  equal before and after apart from timing, `perf` fingerprints equal). The chosen supply
  rides in `InputCmd.buttons` bits 12-14 (recordable); online clients now mask everything
  above bit 8 (F, X, V made a command the server refused). No new sounds for a refused key:
  `src/audio` belongs to another session at the moment.

- **Side mouse buttons (2026-11-15):** a history step counts as a side button only once the page
  has its own entries (after the first click or key): entries added before any input are skipped
  by the browser's back button in Firefox, so nothing earlier can be caught. Once armed, the
  browser's own back and forward buttons are caught too, also in the menu (before, the menu let a
  back through): the user asked that the side buttons never leave the page, and back from the
  menu mostly reloaded the last match. Firefox side buttons are taps (100 ms held): the browser
  reports no release. Label stays "Mouse 4/5" (the menus are English). No default binding
  changed; proposal in the report.

- **Start stutter (2026-11-15):** only work that gives the same answers moved or got faster:
  the bots' tables are deterministic whenever they are filled, so the warm-up during the
  start card changes nothing in the match (`royalestart` fingerprints with and without it).
  Skipping the bots' thinking while they glide would have been cheaper still, but changes
  matches; not done. The warm-up runs only while a start flow holds (3 ms per frame); test
  mode without `flow=1` starts cold as before. The Fight click's 50-65 ms (creating the
  AudioContext and the room reverb in `src/audio/engine.ts`) is left to the audio session
  (note in the shared notes folder).

- **Bots tougher (2026-11-14):** the Battle Royale talent alone did not decide who lasted
  (talent-placement rank correlation 0.03 over 12 hard matches, 0.12 even with double spread;
  the worst third got as many kills as the best): landing spot, loot, the zone and who sees
  whom first decide. So a talent floor rises as fighters go out (from 12 left, -0.4, to 3 left,
  +0.6): the last fights are against the best bots. One constant (`FINAL_FLOOR` in
  `talent.ts`) or `skillFor = null` turns it off. Insane takes half of the better talents, so
  its best bot (2.22 deg) stays at the old too-hard Insane (2.2 deg) and below it in settle
  time. A bot breaking off to heal turns and sprints when its opponent is further than 10 m
  (backing off while shooting it could not sprint, and a third died on the way); closer it
  shoots back. All of it only in the Battle Royale (`me.inventory`): duels, Brawl and TDM
  keep their retreat; their fingerprints changed only through the tighter aim.

- **Menu glow-up (2026-11-14):** the island is never built in the menu. Measured in the dev
  menu: its scene build held the main thread 0.3 s (1.25 s when the menu started in Battle
  Royale), a first visit's light bake kept the backdrop dim for ~15 s and the JS heap rose
  ~115 MB meanwhile. A 1920×1080 picture (230 KB, loaded in an idle moment) shows at once, then
  a VP9 video loop (8.3 MB, 2.6 Mbit/s, loaded only when Battle Royale is picked, paused behind
  pages, off for reduced motion) takes over once it plays (its first frame is the picture); the
  live arena behind stops drawing. The loop is rendered by the game in Chrome frame by frame and
  encoded with WebCodecs VP9 in quality mode, one key frame after a warm-up of the first view,
  packed by `webmWriter.ts` (no new dependency). The first, real-time `MediaRecorder` loop kept
  only 52-86 % of the picture's edge detail and looked blurry to the user; now 89-101 % of the
  old picture (82-92 % of the sharper 0.93 one, `tools/sharpness.ts`). Chrome's AV1 encoder was
  blurrier per MB; 5-8 Mbit/s VP9 adds ~5 % detail for 2-3x the file. 1.5 s rest on the
  picture's view, then 24 s out to 0.4 rad around
  the town and back with eased ends, so the seam is a moment of rest. Measured in Chrome on the
  GPU (`tools/menushots.ts`): live arena renderer CPU 55-59 %, GPU process 35-57 %, main
  thread 6-9 %; the video 21-30 %, 10-13 %, 3 %; frames max 5-9 ms, also across the seam (the
  sharp loop costs the same: renderer 12 %, GPU process 13 % in one session vs 25 %, 11 %). The island's light bake in the background
  stays (faster first game). The capture opens the haze (fog 380-1100 m) and cuts the camera at
  1300 m: beyond it a fog-colored plane crossed the sky (the chunk artifact in the graphics
  notes). Enter plays unless a control reached with the keyboard takes it (inputs, links,
  buttons), except the chosen mode and Play. The first version (picture tiles in their own
  column) was rejected by the user: too much, the slim column was better; from three sketches
  the user picked the mode row.

- **BR map cover (2026-11-13):** cover is placed by a pass after the trees, each grid spot with
  its own seeded PRNG, so existing trees and buildings stay where they were and a change at one
  spot moves no other. Pieces keep 1.5 m from anything built, 2.5 m from loot spots and nodes,
  4 m from pads, off roads and 5 m from the coast, off the nav lattice points, and off walks of
  the bot graph from and to place nodes (checked lazily: the full graph cost 150 ms). Inside the
  places with little cover (port, farm, skyfield, ...) only real boxes keep them off; town,
  plaza, mesa, castle, ring and pyramid were left alone. Cover pieces use material `wall` (low
  tops on the ground; the reachability check skips them). Landmarks may take scattered trees
  and boulders out of their footprint (soft reservations, `clearing.ts`). Start spots on the
  sky island: the farthest-first order of free spots, dealt by the match seed.
- **BR HUD (2026-11-13):** the sim reports `shieldHit` (what the shield absorbed) and
  `shieldBreak` before the `damage` event. Deterministic, hashes and `perf` fingerprints
  unchanged; the online protocol is unchanged too (events go over the wire as generic tuples,
  and shields only exist in the offline Battle Royale). The own-shot marker and sound decide
  "shield" at shot time from the target's shield (one tick before the damage applies). The
  tips stay on the start card instead of a "Click to play" on the loading screen: the
  Battle Royale already waits for Fight there, so no second click. "Don't show again" is a
  setting (stored with the others, safe when storage is blocked).

- **Graphics (2026-11-13):** new graphics ship stage by stage behind `gfxMode()`; since
  2026-11-14 (user: "glow up", plan approved) `next` is the default, classic via `?gfx=classic`. Surfaces: photo layers only where they
  read at least as well as the painted ones; floor tiles, tread plates and cladding stay painted
  (the tile grid helps judge speed and distance). Robots must fill the 0.8 x 1.8 m hit box with
  nothing outside it (M10 rule): wide models are narrowed (`fit=column`), never reshaped part
  by part (the cartoon robot's rigid parts broke when resized). Online play (no worker
  preparation) uses the painted surfaces even with `gfx=next`.
- **External assets (user decision 2026-11-13):** real glTF/GLB models and PBR textures are now
  allowed, overriding SPEC/CLAUDE.md "no external assets". Only reputable sources with clear
  licences (CC0 preferred: Poly Haven, Kenney, Quaternius), each listed in a `LICENSES.md` next
  to the files; every download is approved by the user first (name, source, size). The game must
  keep working if an asset fails to load (fallback to code geometry). The server never loads them.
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
- **M2 wall-kick (removed in M15):** needs a fresh or buffered jump press (held auto-hop never kicks), in the air,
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
- **M7 head hits (user decision 2026-10-28):** 50 damage (2 head hits kill), body 34 (3 hits).
- **M7:** ring-out point always goes to the opponent (no last-hitter tracking). Damage lives in
  the sim (server-authoritative later), score/respawn in the duel mode. Playground dummies are
  invulnerable. No health regeneration, no pickups. Bots do not use recoil jumps or platforms
  yet (ground waypoints only); planned for later if bots feel too static. Bot seeds come from
  Math.random in the game layer (each duel differs), fixed seeds in tests and `npm run duels`.
- **M6:** head hits changed only feedback (marker, sound, sparks), not impulses (superseded in
  M7 by head damage). Sounds are not positional yet (only the local player's own actions and hits are heard).
  Level changes reload the page (`?level=<id>`); R restarts without a reload. Auto-hop is a
  player setting and does not mark runs as tuned. The tuning panel is behind a pause-menu button.
- Collision keeps a 1 mm skin gap; ground probe accepts feet up to 1 cm above a box top.
- Restart (R) resets world tick to 0 and clears the input recording.
- Typing in text fields (tuning panel) does not trigger game keys.
- Config import accepts only own, known keys with matching types (no `__proto__` tricks).
- Debug overlay text and HUD speed only touch the DOM at 10 Hz / on value change (no per-frame
  strings).

- **M8:** the server is authoritative for everything; clients only predict their own movement
  and shots (hits come from the server). Damage and impacts on the own player arrive one round
  trip late, so knockback shows as a smoothed correction. The opponent is not predicted.
- The game config (incl. `autoHop`) comes from the server online; the local auto-hop setting
  and the tuning panel do not apply there (the tuning button is hidden online).
- After a respawn the client faces the nearest spawn point's direction: the snapshot's yaw is
  already overwritten by the last input on the server.
- Online rooms are 1v1 only, in memory, with no accounts or matchmaking.
- **M9:** the server bot reads the server world directly (no network delay for it), exactly
  like offline: its aim and reaction are the offline ones. Only the player sees it 100 ms in
  the past (lag compensation covers shots). Bot rooms are private (nobody can join by code).
- `?lag=` is one-way latency, like the netsim links: ping is about twice the value.
- Playwright runs 4 workers: with 7, software-rendered pages got slow enough to break
  timing-based tests (page load > 5 s, too few frames for a kill in the two-browser test).

- **M10:** figures are visual only; the hit box stays the 0.8 x 1.8 m column. The new figures
  are slimmer than the hit box (fairness check: nothing but thin visors sticks out). Sprinting
  is state-free in the sim (a button per tick), so double-tap lives only in the input layer.
- **v3 M31 second pass:** heal and pierce apply to bots too (same rules for all); no slopes in the
  sim, terrain is low steps; map pictures are files in the project. The kill sound was made
  stronger, the head shot sound kept.
- **v3 M31 TDM map use:** behavior (pushes, deeper fronts) instead of new spawns. Reason: the
  spawns already score sight, distance and the own half and flip when the enemy holds the
  base; a team spawning in the middle would mix the halves toward a free-for-all.
- **v3 M31 bunny hops:** fatigue instead of a cooldown (no hard stop: a chain only sheds the
  speed above sprint and some height), only in fights; practice keeps endless hops.

## Known issues
- Stutter pass (2026-11-17): Firefox builds every new shader program on the GPU process's one
  thread, and the screen stands still for it (80-270 ms) whenever it happens (tested: asking for
  the result later does not help). Left: the first click on each skin not shown in 3D yet in this
  page (once per skin), the shop's 3D offer, the robot tab's first open (~130 ms), the locker's
  gun on first open (~80 ms); a first visit ever still renders every picture (36 stalls, as
  before). Chrome at 4x CPU, Battle Royale: bot sight rays bunch in single ticks (50-75 ms
  frames on the sky island; changing when they run would change matches), 44 bots' first steps
  at once 2.2 s after Fight (audio nodes plus planning, 137-188 ms), the Fight click's
  AudioContext (51 ms). Locker clicks redraw the whole tab (layout 35-50 ms at 4x).
- Load freeze: in Firefox the first frame comes 0.1-0.3 s later (the robot compiles behind the
  loading screen), a switch to an arena not shown yet takes 0.54-0.55 s of dim (its programs compile
  there; Chrome stays instant), the locker's first open stalls ~0.1-0.2 s once. Chrome at 4x CPU:
  60-110 ms per arena prepared in calm moments. Edge, Safari untested; Firefox not CPU-throttled.
- Crew robots: dark finishes (Graphite, Midnight Gold, Molten, Nebula, Spectrum) barely change
  the already dark Patch hoodie; there the finish shows in the glow (eyes, sole edges, piping).
  The cap's brim sits on the left side (as in the concept).
- German: texts built while a module loads (mode cards, settings tables) take the language of
  the page load, which is why switching reloads. A text added later without `t()` stays English
  silently; the scan in `keys.ts` only sees literal `t('...')` calls. In this worktree Vite's
  watcher missed edits more than once (stale modules until a restart with `--force`).

- **Island life (2026-11-15):** with 30 bots on the island 119 draw calls (before the merge 95;
  locker +9, island life +15), frame time unchanged (5.0 ms median, RTX 3060). A rare single
  frame of 85-110 ms mid-match (2 of 10 `startperf` visits; before the merge none in 6) after the
  hidden-object warm-up fix; no new shader programs appear in a match any more. Whales, gulls up
  close, paw prints in real frames and sound levels not looked at yet. A far end zone can make a
  match longer (one of 4 `royales` matches 8:42).
- **Side mouse buttons (2026-11-15):** in Firefox, before the first click or key on a page, a
  side button (or a driver's back command) still goes back; held actions (sprint) on a side
  button only tap in Firefox. Tested with real Windows input in Chrome 2026-11 and Firefox
  2026-11-04 build; Edge, Brave, Opera untested (Chromium: expected like Chrome).
- Locker (2026-11-15): Bolts, owned skins and contracts live in localStorage only (editable by
  anyone, no accounts; the backup file carries them). The shop turns over at local midnight and
  trusts the PC clock. Dead `.robot-card`/`.robot-stage` CSS of the old profile robot tab is
  left in `style.css`. In this worktree Vite's watcher sometimes missed file edits (a `touch`
  helped). Nobody has looked at the skins on a real GPU or played with the new economy yet.

- No favicon: real Chrome asks for `/favicon.ico`, gets a 404 and logs it as a console error,
  so `e2e/sweep.spec.ts` (17 pages) fails with `PLAYWRIGHT_CHANNEL=chrome` (on main too).
- A supply key held while another item key is pressed: the first in order wins (5 before 6),
  the second press is not seen until the first is let go.

- Start stutter: the first click on Fight still gives one frame of 50-65 ms on a first visit
  (audio setup, see Decisions). Headless Chrome on this machine sometimes paces frames at
  24 FPS (41.7 ms) for whole runs, old and new code alike: `startperf` counts frames over
  50 ms for that reason. The machine was busy (another checkout's dev server, TeamViewer):
  compare only runs taken side by side.

- BR map milestone: building the island takes about 130-180 ms instead of 30 ms (cover pass
  with its walk checks; first visit in `gpuperf` 4.9-6.5 s, same range as before). The Skyfield
  runway and the beach strip by the water stay the most open ground (beach 41 % with cover
  within 6 m). `kit.ts` is 318 lines. The island's reachability test takes ~3 s (timeout raised
  to 20 s). `gpuperf` heap numbers swing 110-430 MB between runs of the same build: not usable
  for comparisons here. Nobody has played the new cover yet: bot matches only.
- Menu glow-up: the island loop is 1920×1080 (scaled up on larger screens) and 8.3 MB, loaded
  only when Battle Royale is picked. Map pictures are 640×360 and current as of 2026-11-14: run
  `npm run thumbs -- <dev url>` after changing a map's look (`royale` also redoes the loop; the
  encode is deterministic on one machine).
  `mainMenu.ts` is 480 lines, `menuPreview.ts` 362 (guideline 300). The old mode-picker rules in
  `style.css` are dead. The mode row and the island loop: the user has only seen screenshots.
- BR HUD: the shield sounds and the look of the shield marker are judged by the user (not by
  me). e2e against a dev server on another port than 5173 reaches the game server only with
  `VITE_KICKFLIP_SERVER=ws://localhost:8787` in the dev server's environment (`serverUrl.ts`
  maps only 5173/4173). `smoke` fails on the missing favicon (404).

- e2e with several sessions at once: `reuseExistingServer` makes a run use whatever dev server
  holds 5173, maybe another worktree's (2026-11-14: `smoke` and `royale` failed that way, then
  the server went away and 18 tests got `ERR_CONNECTION_REFUSED`). A local config with its own
  port (`baseURL` and a `vite --port 5194` web server with `VITE_KICKFLIP_SERVER=ws://localhost:8787`)
  ran everything green.
- Sound (2026-11-14): nobody has heard the new slide, steps or 3D yet; I measured only. The
  32 idle HRTF voices rely on the browser skipping silent nodes (Chrome does).
- `src/render/entities.ts` is 353 lines (guideline 300) since the figure shadows.
- e2e `sweep` (17 of 18) fails on `main` too (checked 2026-11-13 in a worktree of 24ba564): Chrome logs
  the missing `/favicon.ico` (404) as a console error. Fix idea: a favicon or `<link rel="icon" href="data:,">`.
- Bot milestone: bots hit each other less while moving, so Battle Royale matches on easy and
  medium run longer (medium 4.6 -> 6.4 min) and more end in the zone (medium 5.8 -> 7.5 per
  match). e2e `guidance` (3 tests) fails on `main` too (route sign not found), not looked into.

- Friends: `presence.ts` (~380 lines) and `server.ts` (~320) are over the 300-line guideline. Below
  about 12 FPS an online client cannot keep up (old issue): the friends e2e shrinks its windows.

- Public server: `compose.yaml`, `deploy/Caddyfile` and `docs/VPS-ANLEITUNG.md` have not run on a
  real server yet. The game links to no imprint or privacy page (user to check before going
  public). Client errors such as "server is full" were tested at protocol level only.

- Menu refresh and map-specific round lengths need user playtesting. Fresh High
  builds still need procedural texture/light preparation (Freighter about 3.3 s
  in the local sample); blocked browser storage means fewer persistent-cache gains.
  Browser checks use Chrome; real-device frame pacing and Firefox need user review.

- v3 M31 fourth pass: listening approval and real-GPU playtesting are pending. Two hard
  TDM matches per map are a small balance sample. The existing online input catch-up limit
  remains visible below about 12 FPS or after long stalls; smaller software-rendered test
  windows verify the protocol without changing that limit. Protocol 12 needs matching
  client/server builds. The build retains the existing large-chunk warning (JS ~1.23 MB).

- v3 M31 third pass: nobody heard the kill stages. Online duels: a ring-out still plays no
  kill sound (the client only sees the score). Scenery has flat facets and no baked
  shadows on itself. Bots use pads only when their route asks for it, stairs never.

- v3 M31 second pass: nobody heard the new sounds: `?sounds=1` is for the user's ears. After a
  NEW map picture Vitest may not see it (its transform cache is keyed by mapThumbs.ts's
  content): edit that file once. In Brawl all
  bots may carry the rifle, so kills lean to the sniper. Pierce and heal were not played
  online. Insane's hit rate was measured against moving bots, not against a player.

- v3 M31 pass: the multi-kill sounds and the edge glow were checked by unit tests and a
  screenshot, not by ear. Bunny-hop fatigue changes the sim: online clients and servers of
  different builds must not play together. TDM teams still meet in the middle most of the
  time; spawns were left as they were (approach A, behavior).

- v3 M29 fourth pass: a clip shows what the figures did, not the HUD; sounds in the video
  are the replayed shots only (no footsteps or announcer). Watching a clip of a match
  rebuilds that match's scene (bots included) and ignores its flow screens. Clips are
  local to the browser. The Rooftops finale was checked against the reach limits, not
  run by a player or a bot.

- v3 M29 third pass: the game now builds after the page loads (it waits for the workers),
  so e2e tests must wait for the game before pressing keys. The IndexedDB cache holds up
  to 24 entries (surfaces at 1024 px are ~50 MB); a private window bakes every time. The
  route signs were placed from the geometry, not from real runs: a playtest may want more
  or fewer. Load times are SwiftShader numbers; a real GPU compiles shaders faster.
  Online games start at once, without the worker preparation: with it, the two-browser
  e2e showed both clients' inputs reaching the server too late (the server repeated the
  last input; one player ran off the arena). Cause not found; it looks like the known
  "late inputs after a stall" issue below.

- v3 M29: TDM is offline only. Going to the next match reloads the page (shaders compile
  again, ~1-2 s) and asks for a click to lock the mouse. Bots never climb onto the ship's
  deck, the gantries or the wagons (their graph is ground only). Real-GPU frame time on Freighter: user test.

- v2 M26: the final kill cam online is untested end to end (the online e2e does not play
  a round to the end). It shows the killer with the local player's weapon skin. A round
  that ends on a kill continues for 1 s (the clip's after-part) before the kill cam.

- v2 M25: mover phase runs from the session start (tick 0), not from the start gate, so a
  ghost's run saw the platforms in a slightly different phase. Movers carry riders but do
  not hand their speed over on a jump (slow platforms, max ~5 m/s). Gates and movers are
  not part of the online snapshot (courses are offline only). No bot has completed the
  new courses; only reachability, pad flights and the lift were checked in the sim.

- `e2e/world.spec.ts` (robot break-apart) failed once under full-suite load and passes
  alone, with and without the v2 M24 polish: a flaky timing, watch it.

- **v2 M22:** spawn kills (dead within 3 s of a respawn) rose with the better aim: insane
  vs hard 16-22 %, hard vs hard 6-12 %. The `solo` e2e project only runs when all other
  tests passed.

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
- The online opponent does not see your skin; skins are local only.
- The guide text and all menus are in English.
- Course 1 has not been completed by a real player or a bot yet; only geometry plausibility,
  checkpoint logic and replays are tested. The intended line may need tuning after playtests.
- Real-hardware FPS and input feel are not measured by me (user tests).
- On this machine PowerShell blocks `npm.ps1` (execution policy); use `npm.cmd run dev` or cmd.exe.
- Online play is tested over simulated links and on localhost only; no real internet test yet.
- The online opponent looks like the bot (violet with a visor); no own player look yet.
- The two-browser e2e takes ~20 s under load (two SwiftShader pages); its timeout is 60 s.
- Bots sometimes knock themselves off the arena with recoil (ring-out point for the opponent),
  online and offline. Bots do not avoid edges yet.
- Robots are 0.5 m deep at the chest and slimmer at the legs, the hit box is 0.8 x 0.8 m: from
  the side a shot can still hit just next to the figure.
- Particles are billboards without soft depth fade: puffs start 0.3 m above the floor so
  they do not cut into it; very close to walls they can still show a hard edge.
- Frame-time measurements in the app's browser pane are too noisy to compare looks (18-51 ms
  for forced frames); real FPS on the laptop: user test.
- e2e takes ~2.3 min now: software WebGL renders the cloud and sky shaders slowly. The
  online e2e renders the classic look (it tests the netcode).
- After pulling new sim changes, the local game server (`npm run server`) must be restarted.
- After a long stall (hidden tab) the client catches up 5 ticks per frame and its inputs reach
  the server too late for a while: visible as "late" corrections. A jump-ahead like at the
  round start would be cleaner.

## Next step

- Crew robots (merged into `main` 2026-11-16, not deployed): the user plays a duel, a Brawl, a
  TDM and a Battle Royale and looks at the locker (all six robots, a few finishes).

- Bots in the endgame (`claude/bots-endgame`): the user plays a few Battle Royales to the end
  (does the last bot come and fight?). Merge into `main` on the user's word. Left: a bot
  upstairs when the last circles pass over it can still be too slow to get down (2 of 12 Medium
  finals).

- Merged into `main` (2026-11-15): bots tougher, sharp island loop and map pictures, subtler
  slide and 3D audio, one key per Battle Royale supply, no stutter at the start of a Battle
  Royale. check, build and e2e green (the two `onlineMenu` tests that fail only in a batch
  pass alone). Deploy from the main checkout with `npm.cmd run deploy -- recoil` (client and
  server together: the bots run on the server online). Then the user plays: Battle Royale on
  Medium/Hard/Insane (bots, heal retreat, last fights, the start after Fight), 5-8 and X/V for
  supplies, headphones for enemy direction and distance (`?sounds=1` rows "Slides in a run"
  and "Other players in 3D"), the menu loop and map cards.
- All branches are merged into `main` (2026-11-14) and the main checkout is on `main`: deploy
  with `npm.cmd run deploy -- recoil` from there (island fingerprint changed: client and server
  go together, which deploy does). Then the user plays the new cover, start spots and HUD and
  listens to the shield sounds (`?sounds=1`, "Shields" and "Shield fight").
- Glow-up (graphics and menu) is merged into `main` (2026-11-14): deploy, then the user plays the
  island (laptop too) and looks at the new Play page and settings. Open: wind in trees, plain trims.
  Later: the mech robots in the game, the stylized weapons; the user decides. The menu backdrop uses noon's sets for every arena.
- Bot milestone: user playtest of Battle Royale on Hard and Medium (questions in the report).
  Bots and graphics are merged into `main` (2026-11-13): deploy client and server together.
- The second Battle Royale playtest round is done: the user plays again (supplies and their
  animations, 40 bots, shields, the horizon, the throw off the sky island, spectating). Then M37 (online latency) or more Battle
  Royale, the user decides.
- User follows `docs/VPS-ANLEITUNG.md` step by step, then a real online duel over the internet.
  Fix what comes up; run `npm run roomcost` on the VPS. Afterwards: portfolio link (other session).
- Still open from before: review of creating/joining rooms, copying a code/link and retrying
  after an unavailable server or dropped connection. No further gameplay, graphics or tuning
  changes without the user's next task.
- Tuning proposals from v2 M22 (not applied): see the milestone report.
- Still open from v1: website upload (`docs/DEPLOY.md`), the game server when the user
  decides, weapon tuning after real duels, course-1 medal times from real runs.
