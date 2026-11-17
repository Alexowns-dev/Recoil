import type { LevelDef, Vec3 } from '../sim/types';

/**
 * Where the lobby robot stands on a map and where the menu camera looks at it from
 * (lobby, 2026-11-16). Found by `findLobbyShot` (`npm run lobbyshots` writes the table in
 * `lobbyShots.ts`); `checkLobbyShot` tells whether a shot is clean on a map.
 */
export interface LobbyShot {
  /** Feet of the robot. */
  x: number;
  y: number;
  z: number;
  /** Direction from the robot to the camera (rad, like yaw: 0 = +Z, pi/2 = +X). */
  angle: number;
}

/** m from the robot to the settled camera, its height over the feet, the point it aims at. */
export const SHOT_DIST = 3.6;
export const SHOT_HEIGHT = 1.45;
export const SHOT_AIM = 1.1;
/** m the aim point shifts to the screen's left (the robot stands right of the menu column). */
export const SHOT_SHIFT = 1.1;
/** rad the settled camera swings to each side, slowly. */
export const SHOT_SWING = 0.18;
/** m of the fly-in: it starts this far back along the shot's line, rising by `FLY_RISE` per m. */
export const FLY_LEN = 26;
export const FLY_RISE = 0.55;
/** rad the robot turns away from the camera (a three-quarter view shows the gun). */
export const ROBOT_TURN = 0.35;

/** m the camera keeps from any solid; the fly-in path a little less. */
const CAMERA_ROOM = 0.6;
const PATH_ROOM = 0.45;
/** m in front of the lens that must be empty across the view. */
const LENS_ROOM = 1.8;
/** m in front of the lens that must stay empty during the fly-in. */
const FLY_LENS = 2.5;

type Aabb = readonly [number, number, number, number, number, number];

/** Everything that blocks the view: boxes (not the invisible rim), scenery, gates, movers. */
export function solids(level: LevelDef): Aabb[] {
  const out: Aabb[] = [];
  const add = (a: Vec3, b: Vec3): void => {
    out.push([a.x, a.y, a.z, b.x, b.y, b.z]);
  };
  for (const b of level.boxes) if (!(b.hidden && b.noShadow)) add(b.min, b.max);
  for (const s of level.scenery ?? []) {
    if (s.kind === 'hills') continue;
    if (s.kind === 'cylinder') out.push([s.x - s.r, s.y0, s.z - s.r, s.x + s.r, s.y1, s.z + s.r]);
    else add(s.min, s.max);
  }
  for (const g of level.gates ?? []) add(g.min, g.max);
  for (const m of level.movers ?? []) {
    out.push([
      Math.min(m.min.x, m.min.x + m.travel.x),
      Math.min(m.min.y, m.min.y + m.travel.y),
      Math.min(m.min.z, m.min.z + m.travel.z),
      Math.max(m.max.x, m.max.x + m.travel.x),
      Math.max(m.max.y, m.max.y + m.travel.y),
      Math.max(m.max.z, m.max.z + m.travel.z),
    ]);
  }
  return out;
}

/** Distance from a point to the nearest solid (0 inside), at most `cap`. */
function room(s: readonly Aabb[], x: number, y: number, z: number, cap: number): number {
  let best = cap;
  for (const b of s) {
    const dx = Math.max(b[0] - x, 0, x - b[3]);
    const dy = Math.max(b[1] - y, 0, y - b[4]);
    const dz = Math.max(b[2] - z, 0, z - b[5]);
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < best) best = d;
  }
  return best;
}

/** Share (0..1) of the segment a->b before it first enters a solid; 1 when clear. */
function reach(
  s: readonly Aabb[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  const d = [bx - ax, by - ay, bz - az];
  const o = [ax, ay, az];
  let best = 1;
  for (const b of s) {
    let t0 = 0;
    let t1 = best;
    let hit = true;
    for (let i = 0; i < 3; i++) {
      const di = d[i] as number;
      const oi = o[i] as number;
      const lo = b[i] as number;
      const hi = b[i + 3] as number;
      if (Math.abs(di) < 1e-9) {
        if (oi < lo || oi > hi) {
          hit = false;
          break;
        }
        continue;
      }
      let ta = (lo - oi) / di;
      let tb = (hi - oi) / di;
      if (ta > tb) [ta, tb] = [tb, ta];
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) {
        hit = false;
        break;
      }
    }
    if (hit && t0 < best) best = t0;
  }
  return best;
}

const clear = (s: readonly Aabb[], a: readonly number[], b: readonly number[]): boolean =>
  reach(
    s,
    a[0] as number,
    a[1] as number,
    a[2] as number,
    b[0] as number,
    b[1] as number,
    b[2] as number,
  ) >= 1;

/** The settled camera of a shot at `angle` (swing included). */
export function cameraAt(shot: LobbyShot, angle: number, out: number[] = [0, 0, 0]): number[] {
  out[0] = shot.x + Math.sin(angle) * SHOT_DIST;
  out[1] = shot.y + SHOT_HEIGHT;
  out[2] = shot.z + Math.cos(angle) * SHOT_DIST;
  return out;
}

/** The point the camera aims at: the robot's chest, shifted to the screen's left. */
export function aimAt(shot: LobbyShot, angle: number, out: number[] = [0, 0, 0]): number[] {
  out[0] = shot.x - Math.cos(angle) * SHOT_SHIFT;
  out[1] = shot.y + SHOT_AIM;
  out[2] = shot.z + Math.sin(angle) * SHOT_SHIFT;
  return out;
}

/** The fly-in's camera at `k` (0: far start, 1: settled). */
export function flyAt(shot: LobbyShot, k: number, out: number[] = [0, 0, 0]): number[] {
  const back = (1 - k) * FLY_LEN;
  const d = SHOT_DIST + back;
  out[0] = shot.x + Math.sin(shot.angle) * d;
  out[1] = shot.y + SHOT_HEIGHT + back * FLY_RISE;
  out[2] = shot.z + Math.cos(shot.angle) * d;
  return out;
}

/** Why a view from `angle` is not clean (null: clean). */
function viewFault(s: readonly Aabb[], shot: LobbyShot, angle: number): string | null {
  const cam = cameraAt(shot, angle);
  if (room(s, cam[0] as number, cam[1] as number, cam[2] as number, CAMERA_ROOM) < CAMERA_ROOM)
    return 'camera close to a wall';
  // The whole robot in sight: feet, knees, chest, head, both shoulders, the gun's muzzle side.
  const side = 0.42;
  const sx = Math.cos(angle) * side;
  const sz = -Math.sin(angle) * side;
  const points = [
    [shot.x, shot.y + 0.15, shot.z],
    [shot.x, shot.y + 0.6, shot.z],
    [shot.x, shot.y + 1.1, shot.z],
    [shot.x, shot.y + 1.75, shot.z],
    [shot.x + sx, shot.y + 1.35, shot.z + sz],
    [shot.x - sx, shot.y + 1.35, shot.z - sz],
  ];
  for (const p of points) if (!clear(s, cam, p)) return 'robot hidden';
  return lensFault(s, cam, aimAt(shot, angle), LENS_ROOM);
}

/**
 * Nothing within `reachM` in front of the lens across the whole frame (the left side is under
 * the menu column, still checked: a wall there shows at its edge).
 */
function lensFault(
  s: readonly Aabb[],
  cam: readonly number[],
  aim: readonly number[],
  reachM: number,
): string | null {
  const fx = (aim[0] as number) - (cam[0] as number);
  const fy = (aim[1] as number) - (cam[1] as number);
  const fz = (aim[2] as number) - (cam[2] as number);
  const yaw0 = Math.atan2(fx, fz);
  const pitch0 = Math.atan2(fy, Math.hypot(fx, fz));
  for (const dy of [-0.8, -0.5, -0.25, 0, 0.25, 0.5, 0.8]) {
    for (const dp of [-0.35, 0, 0.35]) {
      const yaw = yaw0 + dy;
      const pitch = pitch0 + dp;
      const p = [
        (cam[0] as number) + Math.sin(yaw) * Math.cos(pitch) * reachM,
        (cam[1] as number) + Math.sin(pitch) * reachM,
        (cam[2] as number) + Math.cos(yaw) * Math.cos(pitch) * reachM,
      ];
      if (!clear(s, cam, p)) return 'something in front of the lens';
    }
  }
  return null;
}

/** Why `shot` is not clean on the map with solids `s` (null: clean). */
export function shotFault(s: readonly Aabb[], shot: LobbyShot): string | null {
  // Room to stand: nothing in the body's box (the floor may touch its soles).
  const r = 0.42;
  for (const b of s) {
    if (
      b[0] < shot.x + r &&
      b[3] > shot.x - r &&
      b[1] < shot.y + 1.9 &&
      b[4] > shot.y + 0.05 &&
      b[2] < shot.z + r &&
      b[5] > shot.z - r
    )
      return 'robot inside a solid';
  }
  for (const a of [shot.angle - SHOT_SWING, shot.angle, shot.angle + SHOT_SWING]) {
    const f = viewFault(s, shot, a);
    if (f) return f;
  }
  // The fly-in comes down the shot's line: every step with room around the camera.
  const p = [0, 0, 0];
  const q = [0, 0, 0];
  const aim = aimAt(shot, shot.angle);
  const steps = Math.ceil(FLY_LEN / 0.5);
  for (let i = 0; i <= steps; i++) {
    flyAt(shot, i / steps, p);
    if (room(s, p[0] as number, p[1] as number, p[2] as number, PATH_ROOM) < PATH_ROOM)
      return 'fly-in passes a wall';
    if (i > 0 && !clear(s, q, p)) return 'fly-in passes a wall';
    // Every 1.5 m of the way: no wall sweeping close past the lens.
    if (i % 3 === 0 && lensFault(s, p, aim, FLY_LENS)) return 'fly-in grazes a wall';
    q[0] = p[0] as number;
    q[1] = p[1] as number;
    q[2] = p[2] as number;
  }
  return null;
}

export function checkLobbyShot(level: LevelDef, shot: LobbyShot): string | null {
  return shotFault(solids(level), shot);
}

/** m a view ray is followed; nearer than `NEAR` it sees a wall, not the map. */
const VISTA = 60;
const NEAR = 12;

/**
 * How good a clean shot looks: how much of the map the view shows (rays across the frame that
 * reach far, sky counts a little less, a near wall nothing), room around the camera, the camera
 * looking toward the map's middle, the camera under open sky (not in a room).
 */
function score(s: readonly Aabb[], shot: LobbyShot, center: Vec3): number {
  const cam = cameraAt(shot, shot.angle);
  const cx = cam[0] as number;
  const cy = cam[1] as number;
  const cz = cam[2] as number;
  const aim = aimAt(shot, shot.angle);
  const yaw0 = Math.atan2((aim[0] as number) - cx, (aim[2] as number) - cz);
  let vista = 0;
  let rays = 0;
  // The right two thirds of the frame (the left is under the menu column).
  for (const dy of [-0.45, -0.25, -0.05, 0.15, 0.35]) {
    for (const pitch of [-0.12, 0.02, 0.16]) {
      const yaw = yaw0 + dy;
      const d =
        reach(
          s,
          cx,
          cy,
          cz,
          cx + Math.sin(yaw) * Math.cos(pitch) * VISTA,
          cy + Math.sin(pitch) * VISTA,
          cz + Math.cos(yaw) * Math.cos(pitch) * VISTA,
        ) * VISTA;
      vista += d >= VISTA ? 0.6 : d < NEAR ? 0 : 1;
      rays++;
    }
  }
  const air = room(s, cx, cy, cz, 2.5);
  const toMid = Math.atan2(center.x - shot.x, center.z - shot.z);
  const facing = Math.cos(toMid - (shot.angle + Math.PI));
  return (vista / rays) * 24 + air * 2 + facing * 4;
}

/** Robot and camera both under open sky (out on the map, not in a room or under a roof). */
function outdoors(s: readonly Aabb[], shot: LobbyShot): boolean {
  const cam = cameraAt(shot, shot.angle);
  const cx = cam[0] as number;
  const cy = cam[1] as number;
  const cz = cam[2] as number;
  return (
    reach(s, cx, cy, cz, cx, cy + 60, cz) >= 1 &&
    reach(s, shot.x, shot.y + 1.9, shot.z, shot.x, shot.y + 60, shot.z) >= 1
  );
}

/** Feet spots worth trying: spawns and the bots' waypoints. */
function spots(level: LevelDef, extra: readonly Vec3[]): Vec3[] {
  const out: Vec3[] = [level.spawn, ...extra];
  for (const sp of level.duel?.spawns ?? []) out.push(sp.pos);
  for (const w of level.duel?.waypoints ?? []) out.push(w.pos);
  return out;
}

/**
 * Standing spots on a map without bots' waypoints (the sky lobby): every `step` m where a box
 * top lies at height `y` under the whole body (half a metre of floor around the feet).
 */
export function floorSpots(level: LevelDef, y: number, reachM: number, step = 2): Vec3[] {
  const out: Vec3[] = [];
  for (let x = -reachM; x <= reachM; x += step) {
    for (let z = -reachM; z <= reachM; z += step) {
      const floor = level.boxes.some(
        (b) =>
          Math.abs(b.max.y - y) < 0.05 &&
          b.min.x <= x - 0.5 &&
          b.max.x >= x + 0.5 &&
          b.min.z <= z - 0.5 &&
          b.max.z >= z + 0.5,
      );
      if (floor) out.push({ x, y, z });
    }
  }
  return out;
}

/** The best clean shot on a map (null if none is clean). Slow: offline only. */
export function findLobbyShot(
  level: LevelDef,
  angles = 48,
  extra: readonly Vec3[] = [],
): LobbyShot | null {
  const s = solids(level);
  const center = level.spawn;
  let mid = { x: 0, y: center.y, z: 0 };
  if (level.duel?.spawns.length) {
    const n = level.duel.spawns.length;
    mid = {
      x: level.duel.spawns.reduce((a, p) => a + p.pos.x, 0) / n,
      y: center.y,
      z: level.duel.spawns.reduce((a, p) => a + p.pos.z, 0) / n,
    };
  }
  // Out in the open if any clean shot is; under a roof only on a map without one.
  for (const open of [true, false]) {
    let best: LobbyShot | null = null;
    let bestScore = -Infinity;
    for (const p of spots(level, extra)) {
      for (let i = 0; i < angles; i++) {
        const shot = { x: p.x, y: p.y, z: p.z, angle: (i / angles) * Math.PI * 2 - Math.PI };
        if (open && !outdoors(s, shot)) continue;
        const sc = score(s, shot, mid);
        if (sc <= bestScore) continue;
        if (shotFault(s, shot)) continue;
        best = shot;
        bestScore = sc;
      }
    }
    if (best) return best;
  }
  return null;
}
