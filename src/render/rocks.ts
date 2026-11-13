import {
  BufferAttribute,
  Color,
  ConeGeometry,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Prng } from '../sim/prng';
import type { Box } from '../sim/types';
import type { StyleDef } from './style';
import { gfxMode } from './gfxMode';
import { surfaceSetup } from './levelMaterial';
import { sceneryFragment, sceneryVertex } from './sceneryShader';
import { figureShadowUniforms } from './figureShadowGlsl';
import { SurfaceLayer, surfaceTextures } from './textures';

function overlapsAny(
  min: { x: number; y: number; z: number },
  max: { x: number; y: number; z: number },
  boxes: readonly Box[],
  skip: Box | null,
): boolean {
  for (const b of boxes) {
    if (b === skip) continue;
    if (
      min.x < b.max.x &&
      max.x > b.min.x &&
      min.y < b.max.y &&
      max.y > b.min.y &&
      min.z < b.max.z &&
      max.z > b.min.z
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Low-poly rocks hanging under slabs (floating island bases, M11). Decoration only: they
 * never collide, and they stay out of every level box, so nothing hides walkable space.
 * All rocks of one builder become one mesh (one draw call).
 */
export class RockBuilder {
  private readonly parts: BufferGeometry[] = [];
  private readonly light: Color;
  private readonly dark: Color;

  constructor(
    private readonly rng: Prng,
    light: number,
    dark: number,
  ) {
    this.light = new Color(light);
    this.dark = new Color(dark);
  }

  /** A rock under `slab` (plus a smaller one beside it on bigger slabs). */
  addUnder(
    slab: { min: Box['min']; max: Box['max'] },
    avoid: readonly Box[] = [],
    self: Box | null = null,
  ): void {
    const hx = (slab.max.x - slab.min.x) / 2;
    const hz = (slab.max.z - slab.min.z) / 2;
    const cx = (slab.min.x + slab.max.x) / 2;
    const cz = (slab.min.z + slab.max.z) / 2;
    const size = Math.min(hx, hz);
    const depth = Math.min(18, Math.max(3, size * 1.3)) * (0.8 + this.rng.next() * 0.4);
    this.addCone(cx, slab.min.y, cz, hx * 1.08, hz * 1.08, depth, avoid, self);
    if (size > 3) {
      const ox = this.rng.spread(0.35) * hx;
      const oz = this.rng.spread(0.35) * hz;
      const r = size * (0.25 + this.rng.next() * 0.15);
      this.addCone(cx + ox, slab.min.y, cz + oz, r, r, depth * 1.25, avoid, self);
    }
  }

  private addCone(
    x: number,
    top: number,
    z: number,
    rx: number,
    rz: number,
    depth: number,
    avoid: readonly Box[],
    self: Box | null,
  ): void {
    // Shorten the rock until it is clear of every other level box (or drop it).
    let h = depth;
    while (
      h > 0.8 &&
      overlapsAny(
        { x: x - rx, y: top - h, z: z - rz },
        { x: x + rx, y: top, z: z + rz },
        avoid,
        self,
      )
    ) {
      h *= 0.6;
    }
    if (h <= 0.8) return;
    const segments = 7 + Math.floor(this.rng.next() * 3);
    const cone = new ConeGeometry(1, 1, segments, 3).toNonIndexed();
    cone.rotateX(Math.PI); // tip down
    cone.translate(0, -0.5, 0); // flat top at y = 0
    const pos = cone.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const c = new Color();
    const v = new Vector3();
    // Same jitter for vertices at the same place, so the facets stay closed.
    const jitter = new Map<string, number>();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
      let j = jitter.get(key);
      if (j === undefined) {
        j = 0.75 + this.rng.next() * 0.5;
        jitter.set(key, j);
      }
      const ring = v.y < -1e-3 ? j : 1; // keep the top ring flush with the slab
      pos.setXYZ(
        i,
        x + v.x * rx * ring,
        top + v.y * h * (v.y < -0.99 ? j : 1),
        z + v.z * rz * ring,
      );
      c.copy(this.light).lerp(this.dark, Math.min(1, -v.y));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    cone.setAttribute('color', new BufferAttribute(colors, 3));
    // Rock faces take the earth layer with the new graphics (sceneryShader.ts).
    cone.setAttribute(
      'aLayer',
      new BufferAttribute(new Float32Array(pos.count).fill(SurfaceLayer.dirt), 1),
    );
    cone.deleteAttribute('normal');
    cone.deleteAttribute('uv');
    this.parts.push(cone);
  }

  build(style: StyleDef, fog: { near: number; far: number }): Mesh | null {
    if (this.parts.length === 0) return null;
    const geometry = mergeGeometries(this.parts);
    for (const p of this.parts) p.dispose();
    if (!geometry) return null;
    const mesh = new Mesh(geometry, rockMaterial(style, fog));
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

/**
 * Low-poly shapes with flat facets, seen from both sides (v3 M31: never see-through). With the
 * new graphics (gfx=next, not Low) the facets also take the map's surface textures.
 */
export function rockMaterial(style: StyleDef, fog: { near: number; far: number }): ShaderMaterial {
  const sun = style.world?.sunDir ?? [0.45, 1, 0.3];
  const setup = surfaceSetup();
  const detail = gfxMode() === 'next' && !setup.lite;
  const textures = detail ? surfaceTextures(setup.textureSize, setup.anisotropy) : null;
  return new ShaderMaterial({
    vertexShader: sceneryVertex,
    fragmentShader: sceneryFragment,
    side: DoubleSide,
    // New graphics: the facets also take the figures' live shadows (figureShadows.ts).
    defines: textures ? { SURFACE_DETAIL: '', FIGURE_SHADOWS: '' } : {},
    uniforms: {
      ...(textures ? figureShadowUniforms : {}),
      uLightDir: { value: new Vector3(...sun).normalize() },
      uShade: { value: new Vector3(...style.shade) },
      uFogColor: { value: new Color(style.sky) },
      uFogNear: { value: fog.near },
      uFogFar: { value: fog.far },
      uDetailTex: { value: textures?.detail ?? null },
      uNormalTex: { value: textures?.normal ?? null },
      // The game's accent orange (the seams of the island's RECOIL letters).
      uAccent: { value: new Color(0xff8a3d) },
    },
  });
}
