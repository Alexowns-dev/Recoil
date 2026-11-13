import { levels } from '../src/levels';
import { findPerches } from '../src/bot/perches';
for (const l of Object.values(levels)) {
  if (!l.duel) continue;
  const ps = findPerches(l, l.duel.waypoints, 1.6);
  console.log(
    l.id,
    ps.length,
    ps
      .map(
        (p) =>
          `${p.top}@(${p.stand.x.toFixed(0)},${p.stand.z.toFixed(0)}) ov${p.overlook.toFixed(2)}`,
      )
      .join(' '),
  );
}
