import { canSee } from '../src/bot/perception';
import { defaultConfig } from '../src/sim/config';
import type { EntityState, LevelDef } from '../src/sim/types';
import { arenasFor } from '../src/levels/arenas';

/** For each arena: from sampled opponent spots, how many spawns are safe (hidden, >= 12 m)? */
function check(level: LevelDef): void {
  const cfg = defaultConfig;
  const spawns = level.duel?.spawns ?? [];
  const tops = level.boxes;
  const hist = new Array(spawns.length + 1).fill(0);
  let n = 0;
  const foe = { pos: { x: 0, y: 0, z: 0 }, alive: true, crouched: false } as EntityState;
  const probe = { pos: { x: 0, y: 0, z: 0 }, alive: true } as EntityState;
  for (const b of tops) {
    for (let x = b.min.x + 0.5; x < b.max.x; x += 2) {
      for (let z = b.min.z + 0.5; z < b.max.z; z += 2) {
        // Skip points covered by a box standing on this one.
        const y = b.max.y;
        if (
          tops.some(
            (o) =>
              o !== b &&
              x > o.min.x &&
              x < o.max.x &&
              z > o.min.z &&
              z < o.max.z &&
              o.min.y < y + 1.8 &&
              o.max.y > y,
          )
        )
          continue;
        foe.pos.x = x;
        foe.pos.y = y;
        foe.pos.z = z;
        let safe = 0;
        for (const sp of spawns) {
          probe.pos.x = sp.pos.x;
          probe.pos.y = sp.pos.y;
          probe.pos.z = sp.pos.z;
          const d = Math.hypot(sp.pos.x - x, sp.pos.z - z);
          const seen = canSee(foe, probe, 1.6, tops, cfg) || canSee(foe, probe, 1, tops, cfg);
          if (!seen && d >= 12) safe++;
        }
        hist[safe]++;
        n++;
      }
    }
  }
  console.log(
    level.id,
    'spots',
    n,
    'safe-spawn histogram (0,1,2,..):',
    hist.map((h) => ((h / n) * 100).toFixed(0) + '%').join(' '),
  );
}
for (const a of arenasFor('duel')) check(a.level);
