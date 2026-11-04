import {
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import { Prng } from '../sim/prng';

/**
 * Procedural surface textures (v2 M23), generated once at load, no downloads. Each layer
 * tiles over `TEXTURE_METERS` of world space. `detail` holds per texel: R albedo (0.5 =
 * the surface's own color), G roughness, B cavity (small-scale occlusion: grout, seams,
 * pores); `normal` the tangent-space normal from the layer's height.
 */
export const TEXTURE_METERS = 4;

export const SurfaceLayer = {
  /** Floors seen from above: 1 m stone tiles with grout. */
  tiles: 0,
  /** Walls: 2 x 1 m concrete panels with seams and tie holes. */
  concrete: 1,
  /** Sides of floors and platforms: staggered 1 x 0.5 m stone blocks. */
  blocks: 2,
  /** Platform tops: moss and grass clumps. */
  moss: 3,
  /** Industrial floors (Foundry): 1 m steel tread plates with a diamond pattern and rivets. */
  plates: 4,
  /** Industrial walls: vertical corrugated cladding in 1 x 2 m sheets. */
  cladding: 5,
  /** Bare earth (v3 M31): clods, pebbles and ruts. */
  dirt: 6,
  /** Boards (v3 M31): barns, parquet, desks. */
  planks: 7,
  /** Brick and laid stone (v3 M31): 0.5 x 0.25 m courses with mortar. */
  brick: 8,
  /** Smooth painted plaster (v3 M31 playtest): rooms, not bunkers. */
  plaster: 9,
} as const;
const LAYERS = 10;

export interface SurfaceTextures {
  detail: DataArrayTexture;
  normal: DataArrayTexture;
}

/** Tileable value noise: lattice of `period` cells over the unit square. */
class TileNoise {
  private readonly grid: Float32Array;

  constructor(
    rng: Prng,
    private readonly period: number,
  ) {
    this.grid = new Float32Array(period * period);
    for (let i = 0; i < this.grid.length; i++) this.grid[i] = rng.next();
  }

  /** u, v in [0, 1): smooth noise in [0, 1]. */
  at(u: number, v: number): number {
    const p = this.period;
    const x = u * p;
    const y = v * p;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const g = this.grid;
    const i0 = ((xi % p) + p) % p;
    const j0 = ((yi % p) + p) % p;
    const i1 = (i0 + 1) % p;
    const j1 = (j0 + 1) % p;
    const a = g[j0 * p + i0] as number;
    const b = g[j0 * p + i1] as number;
    const c = g[j1 * p + i0] as number;
    const d = g[j1 * p + i1] as number;
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
}

/** Several octaves of tileable noise (periods 4, 8, 16, ...). */
class Fbm {
  private readonly octaves: TileNoise[] = [];

  constructor(rng: Prng, base: number, count: number) {
    for (let i = 0; i < count; i++) this.octaves.push(new TileNoise(rng, base << i));
  }

  at(u: number, v: number): number {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (const o of this.octaves) {
      sum += o.at(u, v) * amp;
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  }
}

/** One texel of a layer: albedo, roughness, cavity (0..1 each) and height (0..1). */
interface Texel {
  albedo: number;
  rough: number;
  cavity: number;
  height: number;
}

type Painter = (u: number, v: number, out: Texel) => void;

/** Distance (in cell units) to the nearest cell border of a brick pattern, and the cell id. */
function bricks(
  u: number,
  v: number,
  cols: number,
  rows: number,
  stagger: boolean,
): { edge: number; id: number } {
  const y = v * rows;
  const row = Math.floor(y);
  const shift = stagger && row % 2 === 1 ? 0.5 : 0;
  const x = u * cols + shift;
  const col = Math.floor(x);
  const fx = x - col;
  const fy = y - row;
  const edge = Math.min(fx, 1 - fx, (fy * cols) / rows, ((1 - fy) * cols) / rows);
  return { edge, id: (((col % cols) + cols) % cols) * 131 + row * 17 };
}

function hash(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

function painters(rng: Prng): Painter[] {
  const fine = new Fbm(rng, 16, 4);
  const coarse = new Fbm(rng, 4, 3);
  const pores = new Fbm(rng, 64, 2);
  const clumps = new Fbm(rng, 8, 4);
  const blades = new Fbm(rng, 128, 2);
  // Grout widths are fractions of a cell (cells are 1 m tiles, 1 m blocks, 2 m panels).
  const tiles: Painter = (u, v, t) => {
    const { edge, id } = bricks(u, v, TEXTURE_METERS, TEXTURE_METERS, false);
    const grout = 1 - smooth(0.015, 0.035, edge);
    const tint = 0.42 + hash(id) * 0.16 + (fine.at(u, v) - 0.5) * 0.18;
    const wear = coarse.at(u, v);
    t.albedo = mix(tint + (wear - 0.5) * 0.1, 0.28, grout);
    t.rough = mix(0.62 + pores.at(u, v) * 0.2, 0.95, grout);
    t.cavity = 1 - grout * 0.65 - (1 - pores.at(u, v)) * 0.08;
    // Tiles rounded at their rims, a little uneven.
    t.height = (1 - grout) * (0.75 + smooth(0, 0.08, edge) * 0.25) + (fine.at(u, v) - 0.5) * 0.05;
  };
  const concrete: Painter = (u, v, t) => {
    const { edge, id } = bricks(u, v, TEXTURE_METERS / 2, TEXTURE_METERS, false);
    const seam = 1 - smooth(0.006, 0.016, edge);
    // Tie holes near the panel corners.
    const px = (u * (TEXTURE_METERS / 2)) % 1;
    const py = (v * TEXTURE_METERS) % 1;
    let hole = 0;
    for (const [hx, hy] of [
      [0.18, 0.25],
      [0.82, 0.25],
      [0.18, 0.75],
      [0.82, 0.75],
    ] as const) {
      const d = Math.hypot((px - hx) * 2, py - hy);
      hole = Math.max(hole, 1 - smooth(0.018, 0.03, d));
    }
    const stain = coarse.at(u * 0.5 + 0.3, v);
    const tint = 0.5 + (hash(id) - 0.5) * 0.08 + (fine.at(u, v) - 0.5) * 0.1 - (stain - 0.5) * 0.12;
    t.albedo = mix(mix(tint, 0.32, seam), 0.22, hole);
    t.rough = 0.78 + pores.at(u, v) * 0.15;
    t.cavity = 1 - seam * 0.5 - hole * 0.6 - (1 - pores.at(u, v)) * 0.1;
    t.height = 1 - seam * 0.6 - hole * 0.5 + (pores.at(u, v) - 0.5) * 0.06;
  };
  const blocks: Painter = (u, v, t) => {
    const { edge, id } = bricks(u, v, TEXTURE_METERS, TEXTURE_METERS * 2, true);
    const joint = 1 - smooth(0.02, 0.05, edge);
    const chip = fine.at(u, v);
    const tint = 0.44 + hash(id) * 0.14 + (chip - 0.5) * 0.2;
    t.albedo = mix(tint, 0.26, joint);
    t.rough = mix(0.8, 0.95, joint);
    t.cavity = 1 - joint * 0.6 - (1 - chip) * 0.12;
    t.height = (1 - joint) * (0.7 + smooth(0, 0.12, edge) * 0.3) + (chip - 0.5) * 0.12;
  };
  const moss: Painter = (u, v, t) => {
    const c = clumps.at(u, v);
    const b = blades.at(u, v);
    t.albedo = 0.38 + c * 0.22 + (b - 0.5) * 0.14;
    t.rough = 0.9;
    t.cavity = 0.8 + c * 0.2 - (1 - b) * 0.1;
    t.height = c * 0.6 + b * 0.4;
  };
  const plates: Painter = (u, v, t) => {
    const { edge, id } = bricks(u, v, TEXTURE_METERS, TEXTURE_METERS, false);
    const seam = 1 - smooth(0.006, 0.014, edge);
    // Raised diamonds: 8 per meter on a diagonal grid, alternating direction.
    const dx = u * TEXTURE_METERS * 8;
    const dy = v * TEXTURE_METERS * 8;
    const cx = dx - Math.floor(dx) - 0.5;
    const cy = dy - Math.floor(dy) - 0.5;
    const alt = (Math.floor(dx) + Math.floor(dy)) % 2 === 0;
    const a = alt ? cx + cy : cx - cy;
    const b = alt ? cx - cy : cx + cy;
    const diamond = 1 - smooth(0.06, 0.1, Math.abs(a) * 0.35 + Math.abs(b) * 1.6 - 0.12);
    // Rivets at the plate corners.
    const px = (u * TEXTURE_METERS) % 1;
    const py = (v * TEXTURE_METERS) % 1;
    const rx = Math.min(px, 1 - px) - 0.05;
    const ry = Math.min(py, 1 - py) - 0.05;
    const rivet = 1 - smooth(0.012, 0.022, Math.hypot(rx, ry));
    const scuff = coarse.at(u, v);
    const tint =
      0.48 + (hash(id) - 0.5) * 0.1 + (fine.at(u, v) - 0.5) * 0.12 - (scuff - 0.5) * 0.14;
    t.albedo = mix(mix(tint + diamond * 0.06, 0.24, seam), 0.62, rivet);
    // Worn metal: smoother where it is walked on (the diamonds), rough in between.
    t.rough = mix(0.62 - diamond * 0.22 + (pores.at(u, v) - 0.5) * 0.12, 0.9, seam);
    t.cavity = 1 - seam * 0.6 - (1 - diamond) * 0.08;
    t.height = 0.6 + diamond * 0.3 + rivet * 0.35 - seam * 0.5;
  };
  const cladding: Painter = (u, v, t) => {
    const { edge, id } = bricks(u, v, TEXTURE_METERS, TEXTURE_METERS / 2, false);
    const seam = 1 - smooth(0.004, 0.01, edge);
    // Corrugation: 6 ribs per meter across u.
    const rib = 0.5 + 0.5 * Math.cos(u * TEXTURE_METERS * 6 * Math.PI * 2);
    // Rust streaks running down from the sheet tops.
    const streak = smooth(0.55, 0.85, coarse.at(u * 3, v * 0.25)) * (0.6 + fine.at(u, v) * 0.4);
    const tint = 0.5 + (hash(id) - 0.5) * 0.12 + (rib - 0.5) * 0.08 - streak * 0.16;
    t.albedo = mix(tint, 0.26, seam);
    t.rough = 0.5 + streak * 0.35 + (pores.at(u, v) - 0.5) * 0.1;
    t.cavity = 1 - seam * 0.55 - (1 - rib) * 0.18;
    t.height = rib * 0.8 - seam * 0.4;
  };
  const dirt: Painter = (u, v, t) => {
    const big = coarse.at(u, v);
    const small = fine.at(u, v);
    const grit = pores.at(u, v);
    const pebble = smooth(0.72, 0.8, blades.at(u, v));
    t.albedo = 0.4 + (big - 0.5) * 0.3 + (small - 0.5) * 0.28 + pebble * 0.14;
    t.rough = 0.86 + (grit - 0.5) * 0.16;
    t.cavity = 1 - (1 - small) * 0.28;
    t.height = big * 0.45 + small * 0.4 + pebble * 0.25;
  };
  const planks: Painter = (u, v, t) => {
    // Boards 0.25 m wide, staggered butt joints every 2 m.
    const { edge, id } = bricks(u, v, TEXTURE_METERS / 2, TEXTURE_METERS * 4, true);
    const gap = 1 - smooth(0.004, 0.012, edge);
    const grain = Math.sin((v * 90 + fine.at(u * 0.4, v * 3) * 9) * Math.PI);
    const tint = 0.46 + (hash(id) - 0.5) * 0.2 + grain * 0.05 + (coarse.at(u, v) - 0.5) * 0.1;
    t.albedo = mix(tint, 0.18, gap);
    t.rough = 0.6 + (pores.at(u, v) - 0.5) * 0.16;
    t.cavity = 1 - gap * 0.7;
    t.height = (1 - gap) * (0.82 + grain * 0.03);
  };
  const brick: Painter = (u, v, t) => {
    const { edge, id } = bricks(u, v, TEXTURE_METERS * 2, TEXTURE_METERS * 4, true);
    const mortar = 1 - smooth(0.006, 0.016, edge);
    const tint = 0.46 + (hash(id) - 0.5) * 0.22 + (fine.at(u, v) - 0.5) * 0.14;
    t.albedo = mix(tint, 0.62, mortar);
    t.rough = mix(0.78, 0.92, mortar);
    t.cavity = 1 - mortar * 0.5;
    t.height = (1 - mortar) * (0.8 + (fine.at(u, v) - 0.5) * 0.12);
  };
  const plaster: Painter = (u, v, t) => {
    t.albedo = 0.5 + (coarse.at(u, v) - 0.5) * 0.05 + (fine.at(u, v) - 0.5) * 0.025;
    t.rough = 0.84;
    t.cavity = 1;
    t.height = 0.5 + (fine.at(u, v) - 0.5) * 0.015;
  };
  return [tiles, concrete, blocks, moss, plates, cladding, dirt, planks, brick, plaster];
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function arrayTexture(data: Uint8Array, size: number, anisotropy: number): DataArrayTexture {
  const tex = new DataArrayTexture(data, size, size, LAYERS);
  tex.format = RGBAFormat;
  tex.type = UnsignedByteType;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export const SURFACE_LAYERS = LAYERS;
/** Bump when a painter changes: browsers keep painted surfaces (surfacePrep.ts). */
export const SURFACE_VERSION = 3;

/** Painted texels of some layers (RGBA, layer-major), as a worker hands them back. */
export interface SurfacePixels {
  detail: Uint8Array;
  normal: Uint8Array;
}

let cache: { key: string; textures: SurfaceTextures } | null = null;
/** Pixels painted ahead by `prepareSurfaces` (surfacePrep.ts), per size. */
const painted = new Map<number, SurfacePixels>();

export function providePaintedSurfaces(size: number, pixels: SurfacePixels): void {
  painted.set(size, pixels);
}

/** The surface textures at `size` x `size` per layer (cached per size). */
export function surfaceTextures(size: number, anisotropy: number): SurfaceTextures {
  const key = `${size}:${anisotropy}`;
  if (cache?.key === key) return cache.textures;
  const { detail, normal } = painted.get(size) ?? paintLayers(size, 0, LAYERS);
  const textures = {
    detail: arrayTexture(detail, size, anisotropy),
    normal: arrayTexture(normal, size, anisotropy),
  };
  cache = { key, textures };
  return textures;
}

/**
 * Paints layers `from`..`to`-1 (the noise is seeded once, so any range paints the same
 * texels as all at once: workers can share the work).
 */
export function paintLayers(size: number, from: number, to: number): SurfacePixels {
  const rng = new Prng(4242);
  const paint = painters(rng);
  const detail = new Uint8Array(size * size * (to - from) * 4);
  const normal = new Uint8Array(size * size * (to - from) * 4);
  const height = new Float32Array(size * size);
  const t: Texel = { albedo: 0, rough: 0, cavity: 0, height: 0 };
  // Height differences per texel -> normal slope; stronger for coarse surfaces.
  const bump = [5, 3, 6, 2.5, 4, 3.5, 4.5, 2.5, 4.5];
  for (let layer = from; layer < to; layer++) {
    const painter = paint[layer] as Painter;
    const base = (layer - from) * size * size * 4;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        painter((x + 0.5) / size, (y + 0.5) / size, t);
        const o = base + (y * size + x) * 4;
        detail[o] = clamp255(t.albedo);
        detail[o + 1] = clamp255(t.rough);
        detail[o + 2] = clamp255(t.cavity);
        detail[o + 3] = 255;
        height[y * size + x] = t.height;
      }
    }
    // Normals from the height field (wrapping, so they tile too).
    const k = ((bump[layer] as number) * size) / 512;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const l = height[y * size + ((x - 1 + size) % size)] as number;
        const r = height[y * size + ((x + 1) % size)] as number;
        const d = height[((y - 1 + size) % size) * size + x] as number;
        const u = height[((y + 1) % size) * size + x] as number;
        const nx = (l - r) * k;
        const ny = (d - u) * k;
        const len = Math.hypot(nx, ny, 1);
        const o = base + (y * size + x) * 4;
        normal[o] = clamp255((nx / len) * 0.5 + 0.5);
        normal[o + 1] = clamp255((ny / len) * 0.5 + 0.5);
        normal[o + 2] = clamp255((1 / len) * 0.5 + 0.5);
        normal[o + 3] = 255;
      }
    }
  }
  return { detail, normal };
}

function clamp255(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v * 255)));
}
