import { BufferAttribute, BufferGeometry, Color, Mesh, Vector3, type ShaderMaterial } from 'three';
import type { Box, LevelDef, Material, BoxLook } from '../sim/types';
import { createLevelMaterial } from './levelMaterial';
import { bakeLight, FACE_AXES, type LightBake } from './lightmap';
import { bakeCache, bakeKey, drawnBoxes, rememberBake, shadowBoxes } from './prebake';
import { activeStyle, type StyleDef } from './style';
import { SurfaceLayer } from './textures';

// Per face: outward normal, then the two in-plane axes (u, v) as axis indices.
const FACES = FACE_AXES;

/**
 * A box with its colors: `top` for the upward face (moss, sand), `side` for the rest, and
 * the surface texture layers (`SurfaceLayer`, default: stone blocks).
 */
export interface ColoredBox {
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
  side: Color;
  top: Color;
  layerTop?: number;
  layerSide?: number;
}

/** Texture layers per level material (v2 M23). */
const LAYERS: Record<Material, { top: number; side: number }> = {
  floor: { top: SurfaceLayer.tiles, side: SurfaceLayer.blocks },
  wall: { top: SurfaceLayer.concrete, side: SurfaceLayer.concrete },
  platform: { top: SurfaceLayer.moss, side: SurfaceLayer.blocks },
};

/** Texture layers per box look (v3 M31): top and side. */
export const LOOKS: Record<BoxLook, { top: number; side: number }> = {
  grass: { top: SurfaceLayer.moss, side: SurfaceLayer.dirt },
  dirt: { top: SurfaceLayer.dirt, side: SurfaceLayer.dirt },
  wood: { top: SurfaceLayer.planks, side: SurfaceLayer.planks },
  parquet: { top: SurfaceLayer.planks, side: SurfaceLayer.plaster },
  brick: { top: SurfaceLayer.concrete, side: SurfaceLayer.brick },
  plaster: { top: SurfaceLayer.plaster, side: SurfaceLayer.plaster },
  stone: { top: SurfaceLayer.tiles, side: SurfaceLayer.plaster },
};

function axisValue(b: ColoredBox | Box, which: 'min' | 'max', axis: number): number {
  const p = b[which];
  return axis === 0 ? p.x : axis === 1 ? p.y : p.z;
}

/**
 * Merges boxes into one geometry with the attributes of the level shader; `bake` (for the
 * same boxes, in order) maps every face into the baked light atlas.
 */
export function buildBoxGeometry(
  boxes: readonly ColoredBox[],
  bake: LightBake | null = null,
): BufferGeometry {
  const faceCount = boxes.length * FACES.length;
  const positions = new Float32Array(faceCount * 4 * 3);
  const normals = new Float32Array(faceCount * 4 * 3);
  const colors = new Float32Array(faceCount * 4 * 3);
  const faceUv = new Float32Array(faceCount * 4 * 2);
  const faceSize = new Float32Array(faceCount * 4 * 2);
  const lightUv = new Float32Array(faceCount * 4 * 2).fill(-1);
  const layers = new Float32Array(faceCount * 4);
  const indices = new Uint32Array(faceCount * 6);

  let vert = 0;
  let idx = 0;
  let faceIndex = 0;
  for (const b of boxes) {
    for (const face of FACES) {
      const isTop = face.n[1] === 1;
      const color = isTop ? b.top : b.side;
      const layer = (isTop ? b.layerTop : b.layerSide) ?? SurfaceLayer.blocks;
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
        layers[vert] = layer;
        if (bake) {
          // Texel centers sit at (i + 0.5) * size: the face edge maps to the rect's edge.
          const r = faceIndex * 4;
          const tu = bake.texelSize[faceIndex * 2] as number;
          const tv = bake.texelSize[faceIndex * 2 + 1] as number;
          lightUv[vert * 2] = ((bake.rects[r] as number) + (u - u0) / tu) / bake.width;
          lightUv[vert * 2 + 1] = ((bake.rects[r + 1] as number) + (v - v0) / tv) / bake.height;
        }
        vert++;
      }
      faceIndex++;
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
  geometry.setAttribute('aLightUv', new BufferAttribute(lightUv, 2));
  geometry.setAttribute('aLayer', new BufferAttribute(layers, 1));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

/** One static mesh of boxes (a single draw call). */
export function createBoxMesh(
  boxes: readonly ColoredBox[],
  material: ShaderMaterial,
  bake: LightBake | null = null,
): Mesh {
  const mesh = new Mesh(buildBoxGeometry(boxes, bake), material);
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/**
 * Merges all level boxes into one mesh, so static geometry costs a single draw call, with
 * sun shadows and ambient occlusion baked at `lightTexel` m per texel (0: no bake).
 * `decoration` joins the same mesh (lit, not baked); it is visual only, never collides.
 */
export function createLevelMesh(
  level: LevelDef,
  lightTexel = 0,
  decoration: readonly ColoredBox[] = [],
): Mesh {
  const style = activeStyle();
  const boxes = toColored(drawnBoxes(level), style);
  const all = [...boxes, ...decoration];
  const sun = new Vector3(...(style.world?.sunDir ?? [0.45, 1.0, 0.3]));
  const key = bakeKey(level, lightTexel, style, decoration.length);
  let bake = lightTexel > 0 ? (bakeCache.get(key) ?? null) : null;
  if (lightTexel > 0 && !bake) {
    bake = bakeLight(all, shadowBoxes(level), sun, lightTexel);
    rememberBake(key, bake);
  }
  return createBoxMesh(
    all,
    createLevelMaterial(undefined, bake?.texture ?? null, level.id === 'hollow-farm'),
    bake,
  );
}

/** Level boxes with their colors and texture layers in `style`. */
export function toColored(list: readonly Box[], style: StyleDef): ColoredBox[] {
  // Floors, walls and platforms differ in brightness, not only in hue (docs/DESIGN.md).
  const colorOf = (m: Material, top: boolean): Color =>
    new Color((top ? style.topColors?.[m] : undefined) ?? style.materials[m]);
  const layersOf = (m: Material): { top: number; side: number } => style.layers?.[m] ?? LAYERS[m];
  // Painted boxes (v3 M28 containers) keep their color on top, a little darker.
  return list.map((b) => ({
    min: b.min,
    max: b.max,
    side: b.color !== undefined ? new Color(b.color) : colorOf(b.material, false),
    top:
      b.topColor !== undefined
        ? new Color(b.topColor)
        : b.color !== undefined
          ? new Color(b.color).multiplyScalar(0.86)
          : colorOf(b.material, true),
    layerTop: (b.look ? LOOKS[b.look] : layersOf(b.material)).top,
    layerSide: (b.look ? LOOKS[b.look] : layersOf(b.material)).side,
  }));
}
