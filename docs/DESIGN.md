# KICKFLIP design concept (M10)

Goal: an own, recognizable look that is **clean and readable** like modern competitive
shooters, not photorealistic. Everything stays procedural (boxes, shader colors, synth
sounds, no asset files), which also keeps the download small for the website.

Three directions. Each can be previewed in the game with `?style=<id>` (playground, duel
arena, menu); screenshots: `artifacts/m10-style-*.png`. The current look stays as `classic`
until one is chosen; M11 then applies the chosen one everywhere.

## Shared rules (all directions)

- **Readability first:** the opponent is the most saturated thing on screen; level surfaces
  stay calm. Floor, walls and platforms differ in brightness, not only hue.
- **Shapes:** boxes and slabs with clear edges (fits the AABB physics: what you see is what
  you collide with). Edges are drawn by the level shader, so corners are readable at speed.
- **Motion is the hero:** speed lines, tracers and the weapon core carry the accent color.
- **No borrowed identity:** no names, logos, silhouettes or color schemes of other games
  (SPEC 11).

## 1. Constructs (`?style=constructs`) - recommended

_You are a combat construct in a training simulation. Every shot is a kinetic pulse._

- **World:** a simulation space: dark slate surfaces floating in a deep blue void, glowing
  cyan edge lines, faint 1 m grid. The void below explains ring-outs, the simulation explains
  respawns.
- **Figures:** androids built from separate blocks (head, torso, arms, legs) with a gap at
  the neck and a glowing core in the chest; the opponent glows magenta, training dummies amber.
- **Weapon:** "pulse driver", graphite body with a cyan core that shows the charges.
- **HUD and menus:** thin lines, monospace numbers, cyan accent on dark glass.
- **Sound direction:** clean synth pulses, a soft hum on charge refill.
- **Why recommended:** it explains the mechanics (recoil = pulse, void = simulation edge),
  it is the cheapest to build well from boxes, and glowing edges keep fast movement readable.

## 2. Kinetic League (`?style=league`)

_Pro athletes of a future sport: arenas are stadiums, every ring-out is a goal._

- **World:** bright stadium courts: white walls, light floors, team-colored edge stripes,
  sky-blue platforms, open daylight sky.
- **Figures:** human athletes in suits with a large helmet and dark visor, shoulder pads and a
  team stripe; own team orange, opponent teal.
- **Weapon:** sporty "launcher" in white and orange.
- **HUD and menus:** bold sports broadcast style, score bug at the top.
- **Sound direction:** crowd swells on kills and ring-outs (synthesized noise), referee-like
  signals at round start and end.
- **Trade-offs:** very friendly and clear; risks looking generic, humans from boxes need care.

## 3. Sky Isles (`?style=isles`)

_Masked wanderers duel on floating stone islands above the clouds._

- **World:** warm sandstone floors and walls, moss-green platforms, a warm hazy sky; the void
  becomes a sea of clouds.
- **Figures:** tall robed beings (a stepped silhouette, wider at the bottom) with a pale mask
  and dark eye slits; the opponent wears crimson, dummies are stone totems.
- **Weapon:** an "artifact" of dark stone with a golden core.
- **HUD and menus:** engraved look, gold accent.
- **Sound direction:** wind, deep drums, chimes on checkpoints.
- **Trade-offs:** the most distinctive; organic shapes (rocks, cloth) are the hardest to do
  convincingly with boxes, so it needs the most work in M11.

## Decision (user, 2026-10-28)

**Sky Isles, but with robots** instead of robed figures, no tower-like stacking, and it must
look catchy: clean graphics, animations and effects. Built in M11:

- World: sky dome with sun, drifting cloud sea, low-poly rock bases under the floors, far
  islands with ruins in the haze, sandstone with subtle variation, moss on platform tops,
  soft light bevels instead of dark outlines.
- Figures: stone-and-frame automatons with a glowing eye slit and chest core, opponent red,
  dummies gray. Animated (walk cycle, lean, aim, jump and slide poses), break apart on a
  kill, materialize in a light beam on a respawn.
- Next (M12): effects, weapon, HUD, menus and sounds in this style.

The other two directions (Constructs, Kinetic League) stay here as history; their
prototypes were removed. `?style=classic` shows the pre-M10 look.
