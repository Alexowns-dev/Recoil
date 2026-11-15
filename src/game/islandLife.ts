import { Vector3, type Camera, type Scene } from 'three';
import type { AudioEngine } from '../audio/engine';
import { IslandAmbience } from '../audio/islandAmbience';
import type { SoundName } from '../audio/synth';
import { ISLAND_SECRETS } from '../levels/royale/secrets';
import { SimEventKind, type EntityState, type LevelDef, type ShotEvent } from '../sim/types';
import type { World } from '../sim/world';
import { createDustPool, createLightPool } from '../render/particles';
import type { Atmosphere } from '../render/scene';
import { Beacon } from '../render/island/beacon';
import { Belfry } from '../render/island/belfry';
import { Duck } from '../render/island/duck';
import { FoxView } from '../render/island/fox';
import { Gulls } from '../render/island/gulls';
import { SaucerBeam } from '../render/island/saucer';
import { Whales } from '../render/island/whales';
import type { LootItem } from './modes/royaleLoot';
import type { RoyaleMode } from './modes/royale';
import { FoxStage } from './modes/royaleFox';
import { IslandStorm, stormAmount, stormStart } from './islandStorm';

/** Far layers of shots by `WeaponId` (pistol, sniper, SMG): what rings back off the cliffs. */
const ECHO: readonly SoundName[] = ['enemyShotFar', 'enemySniperFar', 'enemySmgFar'];
/** m: shots this close to the listener echo in the mesa. */
const ECHO_REACH = 140;

export interface IslandLifeDeps {
  level: LevelDef;
  scene: Scene;
  atmosphere: Atmosphere;
  engine: AudioEngine;
  /** Plays a sound placed in the world (the game's 3D mix; clips record it). */
  playAt: (name: SoundName, intensity: number, x: number, y: number, z: number) => void;
  /** The Battle Royale, if this is one (its secrets and its storm). */
  royale: RoyaleMode | null;
  /** Raindrops around the camera (fewer on Low). */
  drops: number;
  /** `?storm=1` forces a storm 5 s in, `?storm=0` none (tests, screenshots). */
  storm: 'auto' | 'on' | 'off';
}

/**
 * Island life on Halcyon Isle (render and sound; the secrets themselves are in the sim):
 * gulls, whales, the chapel's belfry, the fire bowls and the lighthouse's beacon, the big
 * duck and its golden egg, the fox and its trail, the saucer's beam, Echo Mesa's echo and,
 * in some matches, a storm. `observe` after each sim tick, `update` each frame.
 */
export class IslandLife {
  private readonly gulls: Gulls;
  private readonly whales: Whales;
  private readonly belfry: Belfry;
  private readonly beacon: Beacon;
  private readonly duck: Duck;
  private readonly fox: FoxView;
  private readonly saucer: SaucerBeam;
  /** The storm (null outside a Battle Royale or with `?storm=0`); public for tests. */
  readonly storm: IslandStorm | null;
  private readonly ambience: IslandAmbience;
  private readonly light;
  private readonly dust;
  private readonly lit = [false, false, false];
  private now = 0;
  private nearClock = 0;
  private round = -1;
  /** What the render last saw of the secrets (sounds play on changes). */
  private seen = { bell: -1e9, beacon: -1, duck: 0, egg: -1, fox: 0, saucer: 0 };
  private bellTime = -1e9;
  private beaconTime = -1;
  private eggItem: LootItem | null = null;
  private chestItem: LootItem | null = null;
  private stormAt: number | null = null;
  private saucerSince = 0;
  private readonly foxPos = new Vector3();
  private readonly chestPos = new Vector3();
  private readonly cam = new Vector3();

  constructor(private readonly d: IslandLifeDeps) {
    const { scene, level } = d;
    this.light = createLightPool(scene, 320);
    this.dust = createDustPool(scene, 260);
    this.gulls = new Gulls(scene, level.boxes);
    this.gulls.onTakeOff = (x, y, z) => {
      d.playAt('gullFlap', 1, x, y, z);
      d.playAt('gullCry', 1, x, y + 3, z);
    };
    this.gulls.onCry = (x, y, z) => d.playAt('gullCry', 0.8, x, y, z);
    this.whales = new Whales(
      scene,
      level.ground ?? { half: 1, cell: 1, count: 0, cells: new Uint8Array(0), looks: [] },
      level.water ?? -1.3,
      this.dust,
    );
    this.whales.onSong = (x, y, z) => d.playAt('whaleSong', 1, x, y, z);
    this.whales.onSpout = (x, y, z) => d.playAt('whaleSpout', 1, x, y, z);
    this.whales.onSplash = (x, y, z) => d.playAt('splash', 1, x, y, z);
    this.belfry = new Belfry(scene);
    this.beacon = new Beacon(scene, this.light, this.dust);
    this.duck = new Duck(scene, this.dust, this.light);
    this.fox = new FoxView(scene, this.dust);
    this.saucer = new SaucerBeam(scene, this.light);
    this.ambience = new IslandAmbience(d.engine);
    this.storm =
      d.royale && d.storm !== 'off'
        ? new IslandStorm(scene, d.atmosphere, d.drops, level.boxes, level.ground, (x, y, z, k) =>
            d.playAt('thunder', k, x, y, z),
          )
        : null;
  }

  /** After each sim tick: shots and landings scare gulls; shots echo in the mesa. */
  observe(world: World): void {
    const ear = this.d.engine.ear;
    for (let i = 0; i < world.shotCount; i++) {
      const s = world.shots[i] as ShotEvent;
      if (s.pierced) continue;
      this.gulls.scare(s.origin.x, s.origin.z, s.end.x, s.end.z, this.now);
      const name = ECHO[s.weapon];
      if (!name) continue;
      const dist = Math.hypot(s.origin.x - ear.x, s.origin.z - ear.z);
      if (dist < ECHO_REACH)
        this.ambience.echo(name, s.shooter === 0 ? 0.9 : Math.max(0.2, 1 - dist / ECHO_REACH));
    }
    for (let i = 0; i < world.eventCount; i++) {
      const e = world.events[i];
      if (!e || e.kind !== SimEventKind.land || e.value < 8) continue;
      const ent = world.entities[e.entity] as EntityState;
      this.gulls.scare(ent.pos.x, ent.pos.z, ent.pos.x, ent.pos.z, this.now);
    }
  }

  update(dt: number, now: number, camera: Camera, world: World): void {
    this.now = now;
    const c = camera.position;
    this.cam.copy(c);
    const yaw = camera.rotation.y;
    // Walking up to a flock: a few times a second, for everyone alive.
    this.nearClock -= dt;
    if (this.nearClock <= 0) {
      this.nearClock = 0.25;
      for (const ent of world.entities) if (ent.alive) this.gulls.near(ent.pos.x, ent.pos.z, now);
    }
    this.gulls.update(dt, now, c);
    this.whales.update(now, c, yaw);
    this.secrets(now, dt, world);
    const m = ISLAND_SECRETS.mesa;
    const inMesa =
      1 - Math.min(1, Math.max(0, (Math.hypot(c.x - m.x, c.z - m.z) - (m.r - 22)) / 22));
    const r = this.d.royale;
    let amount = 0;
    if (this.storm && r) {
      const t = (world.tick - r.secrets.startTick) / 60;
      amount = stormAmount(this.stormAt, t);
      this.storm.update(now, dt, amount, this.cam, yaw);
    }
    const outdoors = this.storm?.outdoors ?? 1;
    this.ambience.update(dt, amount * (0.35 + 0.65 * outdoors), outdoors < 0.5, inMesa);
    this.light.update(dt, camera);
    this.dust.update(dt, camera);
  }

  /** The secrets' props follow the sim's state; their sounds play when it changes. */
  private secrets(now: number, dt: number, world: World): void {
    const r = this.d.royale;
    const s = r?.secrets;
    const play = this.d.playAt;
    const tick = world.tick;
    if (s && s.round !== this.round) {
      this.round = s.round;
      this.seen = { bell: s.bellAt, beacon: -1, duck: 0, egg: -1, fox: 0, saucer: 0 };
      this.lit.fill(false);
      this.eggItem = null;
      this.chestItem = null;
      this.bellTime = -1e9;
      this.beaconTime = -1;
      this.fox.reset();
      this.stormAt = this.d.storm === 'on' ? 5 : this.d.storm === 'off' ? null : stormStart(s.seed);
    }
    const on = s?.on ?? false;
    // The bell.
    if (s && s.bellAt !== this.seen.bell) {
      this.seen.bell = s.bellAt;
      this.bellTime = now - (tick - s.bellAt) / 60;
      const b = ISLAND_SECRETS.bell;
      play('bell', 1, b.x, b.y, b.z);
    }
    this.belfry.update(now, this.bellTime);
    // Bowls and the beacon.
    for (let i = 0; i < this.lit.length; i++) {
      const lit = on && (s?.bowlLit[i] ?? -1) >= 0;
      const b = ISLAND_SECRETS.bowls[i];
      if (lit && !this.lit[i] && b) play('fireLight', 1, b.x, b.y, b.z);
      this.lit[i] = lit;
    }
    if (s && s.beaconAt >= 0 && this.seen.beacon < 0) {
      this.beaconTime = now;
      const l = ISLAND_SECRETS.lamp;
      play('beacon', 1, l.x, l.y, l.z);
    }
    this.seen.beacon = s?.beaconAt ?? -1;
    this.beacon.update(
      now,
      dt,
      this.lit,
      this.beaconTime >= 0 ? now - this.beaconTime : -1,
      this.cam,
    );
    // The duck and its egg.
    const hits = s?.duckHits ?? 0;
    if (hits > this.seen.duck) {
      const h = ISLAND_SECRETS.duck.head;
      play('quack', 1, h.x, h.y, h.z);
      play('splash', 0.7, h.x, 0, h.z);
    }
    this.seen.duck = hits;
    if (s && s.eggAt >= 0 && this.seen.egg < 0) {
      const e = ISLAND_SECRETS.duck.egg;
      play('eggPop', 1, e.x, e.y, e.z);
      this.eggItem = r?.loot.items.find((i) => i.look === 'egg') ?? null;
    }
    this.seen.egg = s?.eggAt ?? -1;
    this.duck.update(now, dt, hits, this.eggItem !== null && !this.eggItem.taken);
    // The fox.
    const f = s?.fox;
    const stage = f?.stage ?? FoxStage.waiting;
    if (f && stage !== this.seen.fox) {
      if (stage === FoxStage.sitting || stage === FoxStage.running)
        play('foxYip', 1, f.pos.x, f.pos.y + 0.5, f.pos.z);
      if (stage === FoxStage.digging) play('dig', 1, f.pos.x, f.pos.y, f.pos.z);
      if (stage === FoxStage.leaving)
        this.chestItem = r?.loot.items.find((i) => i.look === 'buried') ?? null;
    }
    this.seen.fox = stage;
    if (f) this.foxPos.set(f.pos.x, f.pos.y, f.pos.z);
    const chest = this.chestItem;
    if (chest) this.chestPos.set(chest.pos.x, chest.pos.y, chest.pos.z);
    this.fox.update(
      now,
      dt,
      stage,
      f ? (tick - f.since) / 60 : 0,
      this.foxPos,
      f?.yaw ?? 0,
      f?.moving ?? false,
      chest && !chest.taken ? this.chestPos : null,
    );
    // The saucer.
    const state = on && s ? s.saucerState(tick) : 0;
    if (state !== this.seen.saucer) {
      this.saucerSince = now;
      const u = ISLAND_SECRETS.saucer;
      if (state === 1) play('saucerHum', 1, u.x, u.y, u.z);
      if (state === 2) play('saucerLift', 1, u.x, u.y + 2, u.z);
    }
    this.seen.saucer = state;
    const u = ISLAND_SECRETS.saucer;
    this.saucer.update(
      now,
      dt,
      state,
      now - this.saucerSince,
      Math.hypot(u.x - this.cam.x, u.z - this.cam.z) < 260,
    );
  }
}
