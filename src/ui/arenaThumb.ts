import type { LevelDef } from '../sim/types';

/**
 * A small top-down picture of a level for the menu's map tiles (v2 M27): its surfaces
 * from above, higher ones lighter, tinted with the arena's mood color. Drawn once.
 */
export function arenaThumb(level: LevelDef, tint: string, width = 180, height = 96): string {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d');
  if (!g) return '';
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const b of level.boxes) {
    minX = Math.min(minX, b.min.x);
    maxX = Math.max(maxX, b.max.x);
    minZ = Math.min(minZ, b.min.z);
    maxZ = Math.max(maxZ, b.max.z);
    minY = Math.min(minY, b.max.y);
    maxY = Math.max(maxY, b.max.y);
  }
  const scale = Math.min((width - 12) / (maxX - minX), (height - 12) / (maxZ - minZ));
  const ox = (width - (maxX - minX) * scale) / 2;
  const oz = (height - (maxZ - minZ) * scale) / 2;
  const sorted = [...level.boxes].sort((a, b) => a.max.y - b.max.y);
  for (const b of sorted) {
    const k = maxY > minY ? (b.max.y - minY) / (maxY - minY) : 0.5;
    g.globalAlpha = 0.35 + 0.6 * k;
    g.fillStyle = k > 0.6 ? '#f4efe6' : tint;
    g.fillRect(
      ox + (b.min.x - minX) * scale,
      oz + (b.min.z - minZ) * scale,
      Math.max(1, (b.max.x - b.min.x) * scale),
      Math.max(1, (b.max.z - b.min.z) * scale),
    );
  }
  return c.toDataURL();
}
