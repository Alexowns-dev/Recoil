import {
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  LinearFilter,
  NearestFilter,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import { Group, ShaderMaterial, type BufferAttribute, type Mesh, type Vector3 } from 'three';
import type { Box, LevelDef, SceneryDef, Vec3 } from '../sim/types';
import type { BakeRequest } from './bakeWorker';
import { hasEntry, loadEntry, saveEntry } from './bakeStore';
import { levelTrims } from './decor';
import { createLevelMaterial, type GroundMaps } from './levelMaterial';
import { richLayer } from './groundSurfaces';
import { createBoxMesh, LOOKS, toColored, type ColoredBox } from './levelMesh';
import { lightTexture } from './lightmap';
import { bakeCache, bakeKey } from './prebake';
import { buildScenery } from './scenery';
import { activeStyle, themedStyle, type StyleDef } from './style';

/**
 * Big maps (v4 M33, the Battle Royale island) are drawn in square chunks: each has its own
 * mesh, scenery and baked light, so the renderer skips what is behind the camera or lost in
 * the haze, and a changed corner of the map bakes again alone.
 */

/** Distance haze of a chunked level: wide views, the far side of the island fades out. */
export const CHUNK_FOG = { near: 150, far: 470 };
/** m: the haze never reaches past this (the camera draws to 500 m). */
const MAX_FAR = 490;
/** m around a chunk whose boxes shade it (the tallest thing's shadow at this sun height). */
const SHADE_REACH = 40;
/** Baked light of a big map is coarser than an arena's: there is 100 times the ground. */
const TEXEL_SCALE = 2;
const DEFAULT_SUN: [number, number, number] = [0.45, 1.0, 0.3];

interface Chunk {
  /** Middle of the chunk on the map. */
  x: number;
  z: number;
  drawn: Box[];
  /** Everything within reach: what shades the chunk and decides its trims. */
  near: Box[];
  scenery: SceneryDef[];
}

const layouts = new WeakMap<LevelDef, Chunk[]>();

/** The level's boxes and scenery by chunk (chunks without anything drawn are left out). */
function chunksOf(level: LevelDef): Chunk[] {
  const known = layouts.get(level);
  if (known) return known;
  const size = level.chunk ?? 96;
  const map = new Map<number, Chunk>();
  const at = (cx: number, cz: number): Chunk => {
    const k = cz * 4096 + cx;
    let c = map.get(k);
    if (!c) {
      c = { x: (cx + 0.5) * size, z: (cz + 0.5) * size, drawn: [], near: [], scenery: [] };
      map.set(k, c);
    }
    return c;
  };
  const cell = (v: number): number => Math.floor(v / size);
  for (const b of level.boxes) {
    if (!b.hidden) at(cell((b.min.x + b.max.x) / 2), cell((b.min.z + b.max.z) / 2)).drawn.push(b);
  }
  for (const s of level.scenery ?? []) {
    if (s.kind === 'hills') continue;
    const x = s.kind === 'cylinder' ? s.x : (s.min.x + s.max.x) / 2;
    const z = s.kind === 'cylinder' ? s.z : (s.min.z + s.max.z) / 2;
    at(cell(x), cell(z)).scenery.push(s);
  }
  for (const b of level.boxes) {
    for (let cz = cell(b.min.z - SHADE_REACH); cz <= cell(b.max.z + SHADE_REACH); cz++) {
      for (let cx = cell(b.min.x - SHADE_REACH); cx <= cell(b.max.x + SHADE_REACH); cx++) {
        map.get(cz * 4096 + cx)?.near.push(b);
      }
    }
  }
  const list = [...map.values()];
  layouts.set(level, list);
  return list;
}

interface ChunkParts {
  chunk: Chunk;
  boxes: ColoredBox[];
  key: string;
}

/** A level of only these boxes (never touches the big level's lazy bot graph). */
function part(
  level: LevelDef,
  id: string,
  boxes: readonly Box[],
  scenery: readonly SceneryDef[] = [],
): LevelDef {
  return {
    id,
    version: level.version,
    ...(level.theme ? { theme: level.theme } : {}),
    boxes,
    scenery,
    spawn: level.spawn,
    spawnYaw: level.spawnYaw,
    killY: level.killY,
    dummies: [],
  };
}

const partsCache = new WeakMap<LevelDef, Map<string, ChunkParts[]>>();

/**
 * What each chunk draws (boxes and their trims) and the name of its bake. Worked out once
 * per map, look and texel: the bake and the meshes both need it (v4 M37 playtest: the
 * island loaded slowly; this was done twice per load, the trims' checks the main cost).
 */
function partsOf(level: LevelDef, style: StyleDef, texel: number): ChunkParts[] {
  const sig = `${texel}|${style.sky}|${style.edgeColor}|${style.world ? 1 : 0}|${level.theme ?? ''}`;
  let byLevel = partsCache.get(level);
  if (!byLevel) partsCache.set(level, (byLevel = new Map()));
  const known = byLevel.get(sig);
  if (known) return known;
  const parts = buildParts(level, style, texel);
  byLevel.set(sig, parts);
  return parts;
}

function buildParts(level: LevelDef, style: StyleDef, texel: number): ChunkParts[] {
  return chunksOf(level).map((chunk, i) => buildPart(level, style, texel, chunk, i));
}

function buildPart(
  level: LevelDef,
  style: StyleDef,
  texel: number,
  chunk: ReturnType<typeof chunksOf>[number],
  i: number,
): ChunkParts {
  const sub = part(level, `${level.id}#${i}`, chunk.near);
  const trims = style.world ? levelTrims(sub, style, new Set(chunk.drawn)) : [];
  const boxes = [...toColored(chunk.drawn, style), ...trims];
  const key = bakeKey(sub, texel, style, boxes.length);
  return { chunk, boxes, key };
}

/** The store key of a map's chunk bakes (one entry for the whole map). */
function chunkStoreKey(level: LevelDef, texel: number, parts: ChunkParts[]): string {
  let hash = 2166136261;
  for (const p of parts)
    for (let i = 0; i < p.key.length; i++) hash = Math.imul(hash ^ p.key.charCodeAt(i), 16777619);
  return `chunks:${level.id}:${texel}:${(hash >>> 0).toString(36)}`;
}

/**
 * The menu's background bake of a big map (load freeze, 2026-11-16): its parts are worked out
 * one chunk per `pause` (in one piece 40 ms, 155 ms on a 4x slower CPU), and a bake kept
 * from an earlier visit is only looked up, not read: the menu never draws the map, and Play
 * loads a new page that reads it anyway (reading it cost the menu another 170 ms there).
 */
export async function prebakeChunksQuietly(
  level: LevelDef,
  lightTexel: number,
  pause: () => Promise<void>,
): Promise<void> {
  const style = themedStyle(level);
  const texel = chunkTexel(lightTexel);
  if (texel <= 0 || !style.world || typeof Worker === 'undefined') return;
  const sig = `${texel}|${style.sky}|${style.edgeColor}|${style.world ? 1 : 0}|${level.theme ?? ''}`;
  let byLevel = partsCache.get(level);
  if (!byLevel) partsCache.set(level, (byLevel = new Map()));
  let parts = byLevel.get(sig);
  if (!parts) {
    await pause();
    const chunks = chunksOf(level);
    const built: ChunkParts[] = [];
    for (let i = 0; i < chunks.length; i++) {
      await pause();
      built.push(buildPart(level, style, texel, chunks[i] as (typeof chunks)[number], i));
    }
    parts = byLevel.get(sig) ?? built;
    byLevel.set(sig, parts);
  }
  if (parts.every((p) => bakeCache.has(p.key))) return;
  if (await hasEntry(chunkStoreKey(level, texel, parts))) return;
  await prebakeChunks(level, lightTexel);
}

/** The baked light's texel size on a chunked level for a quality preset's `lightTexel`. */
function chunkTexel(texel: number): number {
  return texel * TEXEL_SCALE;
}

interface StoredChunks {
  saved: number;
  bakes: {
    key: string;
    data: Uint8Array;
    rects: Int32Array;
    texelSize: Float32Array;
    width: number;
    height: number;
  }[];
}

type Reply = StoredChunks['bakes'][number];

function keep(r: Reply): void {
  bakeCache.set(r.key, {
    texture: lightTexture(r.data, r.width, r.height),
    rects: r.rects,
    texelSize: r.texelSize,
    width: r.width,
    height: r.height,
  });
}

/**
 * Makes sure every chunk of `level` has its baked light before the scene is built: from
 * the browser's storage if an earlier visit kept it (one entry for the whole map), else
 * baked in a few workers at once. `progress` gets the share done (0..1).
 */
/** Bakes under way, by map and texel: the menu's background bake and a click share one. */
const baking = new Map<string, Promise<void>>();

export function prebakeChunks(
  level: LevelDef,
  lightTexel: number,
  progress: (share: number) => void = () => {},
): Promise<void> {
  const id = `${level.id}:${lightTexel}`;
  const running = baking.get(id);
  if (running) return running;
  const job = bakeChunks(level, lightTexel, progress).finally(() => baking.delete(id));
  baking.set(id, job);
  return job;
}

async function bakeChunks(
  level: LevelDef,
  lightTexel: number,
  progress: (share: number) => void,
): Promise<void> {
  const style = themedStyle(level);
  const texel = chunkTexel(lightTexel);
  if (texel <= 0 || !style.world || typeof Worker === 'undefined') return;
  const parts = partsOf(level, style, texel);
  if (parts.every((p) => bakeCache.has(p.key))) return;
  const storeKey = chunkStoreKey(level, texel, parts);
  const stored = await loadEntry<StoredChunks>(storeKey);
  if (stored) {
    stored.bakes.forEach(keep);
    if (parts.every((p) => bakeCache.has(p.key))) return;
  }

  const plain = (b: { min: Vec3; max: Vec3 }): { min: Vec3; max: Vec3 } => ({
    min: { ...b.min },
    max: { ...b.max },
  });
  const sun = style.world.sunDir ?? DEFAULT_SUN;
  const queue = parts.filter((p) => !bakeCache.has(p.key));
  // The biggest chunks first (pop takes from the end): no long one left alone at the end.
  queue.sort((x, y) => x.boxes.length - y.boxes.length);
  // Nearest to the spawn first does not matter here: all are done before the game starts.
  const total = queue.length;
  const replies: Reply[] = [];
  // Up to 8 workers (was 4): the island's first bake is the wait before its first frame.
  const workers = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1, total));
  await new Promise<void>((resolve) => {
    let left = total;
    for (let w = 0; w < workers; w++) {
      const worker = new Worker(new URL('./bakeWorker.ts', import.meta.url), { type: 'module' });
      const next = (): void => {
        const p = queue.pop();
        if (!p) {
          worker.terminate();
          return;
        }
        const request: BakeRequest = {
          key: p.key,
          boxes: p.boxes.map(plain),
          occluders: p.chunk.near
            .filter((b) => !b.noShadow)
            .map((b) => ({ ...b, min: { ...b.min }, max: { ...b.max } })),
          sun,
          texel,
        };
        worker.postMessage(request);
      };
      worker.onmessage = (e: MessageEvent<Reply>) => {
        replies.push(e.data);
        keep(e.data);
        progress(1 - --left / total);
        if (left === 0) resolve();
        next();
      };
      worker.onerror = () => {
        // A chunk without baked light is drawn fully lit: better than no map.
        if (--left === 0) resolve();
        next();
      };
      next();
    }
  });
  if (replies.length === total)
    void saveEntry<StoredChunks>(storeKey, { saved: Date.now(), bakes: replies });
}

/**
 * Drops a mesh's vertex data from the JS heap once the GPU has it. The island's geometry is
 * about 90 MB of arrays nothing reads again (bounds are computed when it is built).
 */
function releaseAfterUpload(mesh: Mesh): void {
  const free = function (this: BufferAttribute): void {
    (this as { array: unknown }).array = EMPTY;
  };
  const g = mesh.geometry;
  for (const name of Object.keys(g.attributes))
    (g.attributes[name] as BufferAttribute).onUpload(free);
  g.index?.onUpload(free);
}
const EMPTY = new Float32Array(0);

/**
 * The ground grid as two textures (v4 M36): its colors (linearly filtered: neighbors blend)
 * and its surface layers (nearest). Water cells take the color and layer of the nearest
 * land, so the shore blends into sand instead of into black.
 */
function groundMaps(level: LevelDef): GroundMaps | null {
  const g = level.ground;
  if (!g) return null;
  const n = g.count;
  const color = new Uint8Array(n * n * 4);
  const layer = new Uint8Array(n * n * 4);
  const c = new Color();
  for (let i = 0; i < n * n; i++) {
    let k = g.cells[i] as number;
    if (k === 0) k = 3; // water: sand
    const look = g.looks[k] ?? g.looks[1];
    if (!look) continue;
    c.setHex(look.color);
    color.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255], i * 4);
    layer[i * 4] = LOOKS[look.look].top;
    // G: the island ground array's layer plus one (groundSurfaces.ts), 0 for the shared ones.
    layer[i * 4 + 1] = richLayer(k);
    layer[i * 4 + 3] = 255;
  }
  const make = (
    data: Uint8Array,
    filter: typeof LinearFilter | typeof NearestFilter,
  ): DataTexture => {
    const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
    t.magFilter = filter;
    t.minFilter = filter;
    t.wrapS = ClampToEdgeWrapping;
    t.wrapT = ClampToEdgeWrapping;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  };
  return { color: make(color, LinearFilter), layer: make(layer, NearestFilter), half: g.half };
}

/** A chunked level in a scene. */
export interface ChunkedLevel {
  group: Group;
  /** Shares its fog and camera uniforms with every chunk's material. */
  material: ShaderMaterial;
  /** Per frame: hides the chunks beyond the haze. */
  update(camera: Vector3): void;
}

/** Builds the chunk meshes of `level` in the active style, with the bakes that are ready. */
export function createChunkedLevel(level: LevelDef, lightTexel: number): ChunkedLevel {
  const style = activeStyle();
  const texel = style.world ? chunkTexel(lightTexel) : 0;
  const base = createLevelMaterial(CHUNK_FOG, null, false, groundMaps(level));
  const group = new Group();
  group.matrixAutoUpdate = false;
  const size = level.chunk ?? 96;
  const items: { x: number; z: number; meshes: Mesh[] }[] = [];
  for (const p of partsOf(level, style, texel)) {
    const bake = texel > 0 ? (bakeCache.get(p.key) ?? null) : null;
    const material = bake
      ? new ShaderMaterial({
          defines: base.defines,
          vertexShader: base.vertexShader,
          fragmentShader: base.fragmentShader,
          uniforms: { ...base.uniforms, uBaked: { value: 1 }, uLightMap: { value: bake.texture } },
        })
      : base;
    const meshes = [createBoxMesh(p.boxes, material, bake)];
    if (style.world && p.chunk.scenery.length > 0) {
      meshes.push(...buildScenery(part(level, level.id, [], p.chunk.scenery), style, CHUNK_FOG));
    }
    for (const m of meshes) releaseAfterUpload(m);
    group.add(...meshes);
    items.push({ x: p.chunk.x, z: p.chunk.z, meshes });
  }
  return {
    group,
    material: base,
    update(camera) {
      // High above (the sky island, the glide down) the haze opens: the whole island shows.
      const lift = Math.max(0, camera.y - 30);
      const far = Math.min(MAX_FAR, CHUNK_FOG.far + lift * 1.6);
      const near = Math.min(far - 40, CHUNK_FOG.near + lift);
      const u = base.uniforms;
      if (u.uFogFar) u.uFogFar.value = far;
      if (u.uFogNear) u.uFogNear.value = near;
      const reach = far + size * 0.75;
      const reach2 = reach * reach;
      for (const it of items) {
        // Squared distance: Math.hypot allocates its arguments on every call (per frame).
        const dx = it.x - camera.x;
        const dz = it.z - camera.z;
        const show = dx * dx + dz * dz < reach2;
        for (const m of it.meshes) m.visible = show;
      }
    },
  };
}
