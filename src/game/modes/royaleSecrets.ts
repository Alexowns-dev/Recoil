import { ISLAND_SECRETS } from '../../levels/royale/secrets';
import type { World } from '../../sim/world';
import type { Box, EntityState, ShotEvent, Vec3, Waypoint } from '../../sim/types';
import { RoyaleFox } from './royaleFox';
import type { RoyaleLoot } from './royaleLoot';

/** Something a secret did, for the HUD and sounds. */
export type SecretKind = 'bell' | 'bowl' | 'beacon' | 'duck' | 'egg' | 'fox' | 'foxChest';

/** Hits on the duck until it lays its egg. */
export const DUCK_HITS = 10;
/** s between two rings of the bell (a spray rings it once). */
const BELL_REST = 1.2;
/**
 * The saucer's beam (s): first `SAUCER_FIRST` after the match starts, then every
 * `SAUCER_EVERY`; it hums `SAUCER_CHARGE` before it lifts and lifts for `SAUCER_LIFT`.
 */
export const SAUCER_FIRST = 75;
export const SAUCER_EVERY = 70;
export const SAUCER_CHARGE = 3;
export const SAUCER_LIFT = 9;
/** m/s up in the beam; m above the dome where it throws you out; m/s of that throw. */
const BEAM_RISE = 15;
const BEAM_TOP = 30;
const BEAM_THROW = 17;

/** What the secrets need from the match around them. */
export interface SecretsHost {
  /** Seat 0 is a person (only a person's shots and steps open the secrets). */
  human: boolean;
  loot: RoyaleLoot;
  waypoints: readonly Waypoint[];
  /** The map's boxes (the fox keeps to open ground). */
  boxes: readonly Box[];
  /** Entity ids of all fighters. */
  readonly fighters: readonly number[];
  /** A loud noise bots may come to check. */
  noise(x: number, z: number, tick: number): void;
  /** The fighter is alive and on the map (not on the sky island or gliding down). */
  grounded(e: number): boolean;
  /** Throws the fighter into a glide (the saucer's beam lets go). */
  glide(e: number, ent: EntityState): void;
}

/** The point of segment `o`..`e` nearest to sphere `c` is within `r`. */
function shotHits(shot: ShotEvent, c: Vec3, r: number): boolean {
  const o = shot.origin;
  const dx = shot.end.x - o.x;
  const dy = shot.end.y - o.y;
  const dz = shot.end.z - o.z;
  const len2 = dx * dx + dy * dy + dz * dz;
  const t =
    len2 > 0
      ? Math.max(0, Math.min(1, ((c.x - o.x) * dx + (c.y - o.y) * dy + (c.z - o.z) * dz) / len2))
      : 0;
  const px = o.x + dx * t - c.x;
  const py = o.y + dy * t - c.y;
  const pz = o.z + dz * t - c.z;
  return px * px + py * py + pz * pz <= r * r;
}

/**
 * Halcyon Isle's secrets in a Battle Royale (island life): the chapel bell rings when shot
 * (and bots come to look), three fire bowls light when shot and, all three lit, light the
 * lighthouse's beacon and a gold chest by its lamp; the lake's duck lays a golden egg after
 * `DUCK_HITS` hits; a fox leads the player to a buried gold chest (royaleFox.ts); the
 * crashed saucer's beam lifts whoever stands on its dome now and then and throws them into a
 * glide. Only the player's shots and steps open the secrets; the beam takes everyone. Pure
 * and tick-based (render reads the ticks below).
 */
export class RoyaleSecrets {
  /** Off on maps without them. */
  on = false;
  /** Tick of the bell's last ring (-1e9: never) and how often it rang. */
  bellAt = -1e9;
  bellRings = 0;
  /** Tick each bowl was lit, -1 while dark. */
  readonly bowlLit = [-1, -1, -1];
  /** Tick the beacon was lit, -1 while dark. */
  beaconAt = -1;
  duckHits = 0;
  duckHitAt = -1e9;
  /** Tick the egg was laid, -1 before. */
  eggAt = -1;
  readonly fox = new RoyaleFox();
  /** Tick the match started (the saucer's clock). */
  startTick = 0;
  /** The match's seed (render rolls the weather from it). */
  seed = 0;
  /** Goes up with every reset (render starts over). */
  round = 0;
  /** Something happened (HUD, sounds): which, and a count where it matters (bowls lit). */
  onSecret: ((kind: SecretKind, n: number) => void) | null = null;
  /** Per entity: rising in the saucer's beam. */
  private readonly lifted: boolean[] = [];

  /** Per entity: rising in the saucer's beam now (render, sounds). */
  rising(e: number): boolean {
    return this.lifted[e] === true;
  }

  reset(on: boolean, seed: number, tick: number): void {
    this.on = on;
    this.seed = seed;
    this.round++;
    this.startTick = tick;
    this.bellAt = -1e9;
    this.bellRings = 0;
    this.bowlLit.fill(-1);
    this.beaconAt = -1;
    this.duckHits = 0;
    this.duckHitAt = -1e9;
    this.eggAt = -1;
    this.fox.reset(seed);
    this.lifted.length = 0;
  }

  /** 0 idle, 1 charging (humming, lights), 2 lifting, at `tick`. */
  saucerState(tick: number): number {
    const t = tick - this.startTick - SAUCER_FIRST * 60;
    if (t < 0) return 0;
    const into = t % (SAUCER_EVERY * 60);
    if (into < SAUCER_CHARGE * 60) return 1;
    return into < (SAUCER_CHARGE + SAUCER_LIFT) * 60 ? 2 : 0;
  }

  afterTick(world: World, host: SecretsHost): void {
    if (!this.on) return;
    const tick = world.tick;
    if (host.human) {
      for (let i = 0; i < world.shotCount; i++) {
        const shot = world.shots[i] as ShotEvent;
        if (shot.shooter === 0 && !shot.pierced) this.shot(shot, tick, host);
      }
      const me = world.entities[0] as EntityState;
      const chest = this.fox.tick(
        tick,
        host.grounded(0) ? me.pos : null,
        host.waypoints,
        host.boxes,
      );
      if (chest) {
        host.loot.add('chest', chest, -1, 2, 0).look = 'buried';
        this.onSecret?.('foxChest', 0);
      } else if (this.fox.stage === 1 && this.fox.since === tick) this.onSecret?.('fox', 0);
    }
    this.beam(world, host);
  }

  private shot(shot: ShotEvent, tick: number, host: SecretsHost): void {
    const s = ISLAND_SECRETS;
    if (shotHits(shot, s.bell, 0.9) && tick - this.bellAt >= BELL_REST * 60) {
      this.bellAt = tick;
      this.bellRings++;
      host.noise(s.bell.x, s.bell.z, tick);
      this.onSecret?.('bell', this.bellRings);
    }
    for (let i = 0; i < s.bowls.length; i++) {
      if (this.bowlLit[i] !== -1 || !shotHits(shot, s.bowls[i] as Vec3, 0.6)) continue;
      this.bowlLit[i] = tick;
      let lit = 0;
      for (const t of this.bowlLit) if (t >= 0) lit++;
      this.onSecret?.('bowl', lit);
      if (lit === s.bowls.length) {
        this.beaconAt = tick;
        host.loot.add('chest', s.beaconChest, -1, 2, 0);
        this.onSecret?.('beacon', lit);
      }
    }
    const duck = s.duck;
    if (
      this.eggAt < 0 &&
      (shotHits(shot, duck.body, duck.body.r) || shotHits(shot, duck.head, duck.head.r))
    ) {
      this.duckHits++;
      this.duckHitAt = tick;
      this.onSecret?.('duck', this.duckHits);
      if (this.duckHits >= DUCK_HITS) {
        this.eggAt = tick;
        host.loot.add('chest', duck.egg, -1, 2, 0).look = 'egg';
        this.onSecret?.('egg', 0);
      }
    }
  }

  /** The saucer's beam: lifts fighters on the dome, throws them out at the top. */
  private beam(world: World, host: SecretsHost): void {
    const u = ISLAND_SECRETS.saucer;
    const lifting = this.saucerState(world.tick) === 2;
    for (const e of host.fighters) {
      const ent = world.entities[e] as EntityState;
      if (!this.lifted[e]) {
        if (!lifting || !host.grounded(e)) continue;
        if (ent.pos.y < u.y - 0.3 || ent.pos.y > u.y + 2) continue;
        if (Math.hypot(ent.pos.x - u.x, ent.pos.z - u.z) > u.r) continue;
        this.lifted[e] = true;
      }
      if (!ent.alive) {
        this.lifted[e] = false;
        continue;
      }
      if (ent.pos.y < u.y + BEAM_TOP) {
        // Up the beam, drawn to its middle.
        ent.vel.y = BEAM_RISE;
        ent.vel.x = (u.x - ent.pos.x) * 2;
        ent.vel.z = (u.z - ent.pos.z) * 2;
        ent.onGround = false;
        continue;
      }
      // Out at the top, the way it looks, into a glide.
      this.lifted[e] = false;
      ent.vel.x = -Math.sin(ent.yaw) * BEAM_THROW;
      ent.vel.z = -Math.cos(ent.yaw) * BEAM_THROW;
      // Not upward: the glide would take that for a pad's throw and end at once.
      ent.vel.y = -0.1;
      host.glide(e, ent);
    }
  }
}
