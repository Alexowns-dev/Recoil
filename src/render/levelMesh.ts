import { BufferAttribute, BufferGeometry, Color, Mesh, type ShaderMaterial } from 'three';
import type { Box, LevelDef, Material } from '../sim/types';
import { createLevelMaterial } from './levelMaterial';
import { activeStyle } from './style';

// Per face: outward normal, then the two in-plane axes (u, v) as axis indices.
const FACES: readonly { n: [number, number, number]; u: number; v: number }[] = [
  { n: [1, 0, 0], u: 2, v: 1 },
  { n: [-1, 0, 0], u: 2, v: 1 },
  { n: [0, 1, 0], u: 0, v: 2 },
  { n: [0, -1, 0], u: 0, v: 2 },
  { n: [0, 0, 1], u: 0, v: 1 },
  { n: [0, 0, -1], u: 0, v: 1 },
];

/** A box with its colors: `top` for the upward face (moss, sand), `side` for the rest. */
export interface ColoredBox {
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
  side: Color;
  top: Color;
}

function axisValue(b: ColoredBox | Box, which: 'min' | 'max', axis: number): number {
  const p = b[which];
  return axis === 0 ? p.x : axis === 1 ? p.y : p.z;
}

/** Merges boxes into one geometry with the attributes of the level shader. */
export function buildBoxGeometry(boxes: readonly ColoredBox[]): BufferGeometry {
  const faceCount = boxes.length * FACES.length;
  const positions = new Float32Array(faceCount * 4 * 3);
  const normals = new Float32Array(faceCount * 4 * 3);
  const colors = new Float32Array(faceCount * 4 * 3);
  const faceUv = new Float32Array(faceCount * 4 * 2);
  const faceSize = new Float32Array(faceCount * 4 * 2);
  const indices = new Uint32Array(faceCount * 6);

  let vert = 0;
  let idx = 0;
  for (const b of boxes) {
    for (const face of FACES) {
      const color = face.n[1] === 1 ? b.top : b.side;
      const normalAxis = face.n.findIndex((c) => c !== 0);
      const side = face.n[normalAxis] === 1 ? 'max' : 'min';
      const fixed = axisValue(b, side, normalAxis);
      const u0 = axisValue(b, 'min', face.u);
      const u1 = axisValue(b, 'max', face.u);
      const v0 = axisValue(b, 'min', face.v);
      const v1 = axisValue(b, 'max', face.v);
      // Corner order chosen so the winding is counter-clockwise seen from outside.
      // u x v points along -X, -Y and +Z for the axis pairs above; flip the others.
      const flip = face.n[normalAxis] === (normalAxis === 2 ? -1 : 1);
      const corners: [number, number][] = flip
        ? [
            [u0, v0],
            [u0, v1],
            [u1, v1],
            [u1, v0],
          ]
        : [
            [u0, v0],
            [u1, v0],
            [u1, v1],
            [u0, v1],
          ];
      for (const [u, v] of corners) {
        const p = [0, 0, 0];
        p[normalAxis] = fixed;
        p[face.u] = u;
        p[face.v] = v;
        positions.set(p, vert * 3);
        normals.set(face.n, vert * 3);
        colors.set([color.r, color.g, color.b], vert * 3);
        faceUv.set([u - u0, v - v0], vert * 2);
        faceSize.set([u1 - u0, v1 - v0], vert * 2);
        vert++;
      }
      const base = vert - 4;
      indices.set([base, base + 1, base + 2, base, base + 2, base + 3], idx);
      idx += 6;
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('aColor', new BufferAttribute(colors, 3));
  geometry.setAttribute('aFaceUv', new BufferAttribute(faceUv, 2));
  geometry.setAttribute('aFaceSize', new BufferAttribute(faceSize, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

/** One static mesh of boxes (a single draw call). */
export function createBoxMesh(boxes: readonly ColoredBox[], material: ShaderMaterial): Mesh {
  const mesh = new Mesh(buildBoxGeometry(boxes), material);
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/**
 * Merges all level boxes into one mesh, so static geometry costs a single draw call.
 * `decoration` (rock bases) joins the same mesh; it is visual only, never collides.
 */
export function createLevelMesh(level: LevelDef, decoration: readonly ColoredBox[] = []): Mesh {
  // Floors, walls and platforms differ in brightness, not only in hue (docs/DESIGN.md).
  const style = activeStyle();
  const colorOf = (m: Material, top: boolean): Color =>
    new Color((top ? style.topColors?.[m] : undefined) ?? style.materials[m]);
  const boxes = level.boxes.map((b) => ({
    min: b.min,
    max: b.max,
    side: colorOf(b.material, false),
    top: colorOf(b.material, true),
  }));
  return createBoxMesh([...boxes, ...decoration], createLevelMaterial());
}
