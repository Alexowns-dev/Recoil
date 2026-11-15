import { BufferAttribute, Color, MeshStandardMaterial, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { raycastLevel, rayHit } from '../../sim/raycast';
import type { Box } from '../../sim/types';

const c = new Color();

/**
 * One color over the whole geometry (non-indexed; position and normal kept), so many parts
 * merge into one mesh with the colors in its vertices (like lootModels.ts).
 */
export function paint(source: BufferGeometry, color: number): BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  }
  c.setHex(color);
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

export function merge(parts: BufferGeometry[]): BufferGeometry {
  return mergeGeometries(parts) as BufferGeometry;
}

/** The lit material island life's props share in kind: colors from the vertices. */
export function propMaterial(roughness = 0.75, metalness = 0.05): MeshStandardMaterial {
  return new MeshStandardMaterial({ vertexColors: true, roughness, metalness });
}

const down = { x: 0, y: -1, z: 0 };
const from = { x: 0, y: 0, z: 0 };

/**
 * The top of the first drawn surface under (x, z) looking down from `top` m, or null when
 * the first thing hit is a hidden box (a tree crown or a roof's collider: the drawn shape
 * lies elsewhere) or nothing is there.
 */
export function surfaceAt(boxes: readonly Box[], x: number, z: number, top = 60): number | null {
  from.x = x;
  from.y = top;
  from.z = z;
  if (!raycastLevel(from, down, boxes, top + 5)) return null;
  const box = boxes[rayHit.box];
  if (!box || box.hidden) return null;
  return top - rayHit.t;
}
