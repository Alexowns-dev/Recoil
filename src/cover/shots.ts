import { Vector3 } from 'three';
import { gunSkin, robotFinish } from '../game/economy/catalog';
import { lookOf } from '../game/economy/looks';
import type { RobotId } from '../render/robots';
import { WeaponId } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { AIM, type CoverLook, type CoverPose } from './figure';
import type { Stage } from './main';
import type { TitleAt } from './title';

/** One cover picture: level, camera, what stands in it, how it is framed per size. */
export interface CoverShot {
  id: string;
  level: string;
  /** Camera at 16:9: position, look target, vertical FOV (deg). */
  camera: [number, number, number, number, number, number, number];
  build(stage: Stage, level: LevelDef): void;
  /** Where the look target sits on screen (NDC, -1..1) per aspect. */
  place?: (aspect: number) => [number, number];
  titleAt?: (aspect: number) => TitleAt;
  roll?: number;
  fog?: [number, number];
  seconds?: number;
  /** How much more a narrower-than-16:9 picture opens up vertically (exponent, 0.55). */
  narrow?: number;
}

/** A robot in a finish holding a gun in a skin (ids from the locker catalog). */
function look(robot: RobotId, finish: string, gun: WeaponId, skin: string): CoverLook {
  const f = robotFinish(finish) ?? robotFinish('factory');
  const s = gunSkin(skin) ?? gunSkin('sandstone');
  if (!f || !s) throw new Error('catalog');
  return { robot, finish: f, gun, skin: lookOf(s) };
}

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Where a ray from `a` along `d` meets the plane y = `y`. */
function toFloor(a: Vector3, d: Vector3, y: number): Vector3 {
  const t = (y - a.y) / Math.min(-1e-3, d.y);
  return a.clone().addScaledVector(d, t);
}

/** Aiming two-handed, pitched by `pitch` (rad, + up). */
function aim(pitch: number, extra: CoverPose = {}): CoverPose {
  return { ...AIM, armR: (AIM.armR ?? 0) + pitch, armL: (AIM.armL ?? 0) + pitch, ...extra };
}

/** Rifle across the body, relaxed (the lobby hold). */
const HOLD: CoverPose = {
  torso: 0.03,
  armR: 0.35,
  forearmR: 0.9,
  yawR: 0.75,
  armL: 0.6,
  forearmL: 0.9,
  yawL: -0.85,
  legL: 0.04,
  legR: -0.04,
  gunLocal: [-1, -0.42, -0.35],
};

const wideRight = (a: number): [number, number] =>
  a > 2.6 ? [0.34, -0.08] : a > 1.2 ? [0.26, 0] : [0, 0.18];

export const SHOTS: CoverShot[] = [
  {
    // The core idea: one shot into the floor throws the robot up and back.
    id: 'kickback',
    level: 'duel-2',
    camera: [1.6, 2.9, 13.4, 1.2, 3.3, 6, 49],
    place: wideRight,
    build(stage) {
      const at = v(2.2, 4.0, 6);
      const f = stage.robot(
        look('scout', 'factory', WeaponId.sniper, 'lava'),
        at,
        Math.PI / 2 - 0.5,
        aim(-1.62, {
          torso: 0.25,
          head: 0.35,
          legL: 0.95,
          shinL: -0.5,
          legR: 0.35,
          shinR: -1.3,
          gunPitch: 0.05,
        }),
        [0.42, 0.08],
      );
      f.noBlob();
      const hit = toFloor(f.muzzle, f.gunDir, 0.02);
      stage.fx.flash(f.muzzle, f.gunDir, 0xffb04a, 1.3);
      stage.fx.beam(f.muzzle, hit, 0xffa13a, 0.025);
      stage.fx.glow(hit, 0xff9a3a, 3.2, 0.9);
      stage.fx.sparks(hit, v(0, 1, 0), 26, 1.6, 0xffc070);
      stage.fx.smoke(hit, v(0.6, 1.6, 0.4), 12, 1.6, 0xe8cfae, 0.7);
      stage.fx.smoke(f.muzzle, v(-0.8, -0.3, 0), 6, 0.35, 0xf2e4d0, 0.35, 21);
      const body = at.clone().add(v(0, 1, 0));
      stage.fx.streaks(body, v(1, 1.1, 0), 14, 1.3, 2.6, 4, 0xfff0d8, 0.28);
      stage.fx.casings(body.clone().add(v(-0.2, 0.3, 0.3)), v(0.3, 0.4, 0.8).normalize(), 3);
      stage.lights(v(30, 22, 30), v(-20, 10, -30), 0xffb36b);
    },
  },
  {
    // Two robots at high noon... at sunset: a duel standoff against the sun on the dock.
    id: 'standoff',
    level: 'freighter',
    camera: [0, 0.75, 37.6, 0, 1.75, 32, 44],
    place: (a) => (a > 1.2 ? [0, -0.12] : [0, -0.2]),
    titleAt: () => 'top',
    narrow: 1.0,
    build(stage) {
      const a = stage.robot(
        look('ronin', 'midnight', WeaponId.pistol, 'engrave'),
        v(-3.1, 0, 32),
        -Math.PI / 2 + 0.3,
        aim(0.02),
      );
      const b = stage.robot(
        look('sentinel', 'nebula', WeaponId.smg, 'glyph'),
        v(3.1, 0, 32),
        Math.PI / 2 - 0.3,
        aim(0.0),
      );
      stage.fx.flash(b.muzzle, b.gunDir, 0x9a8cff, 0.8);
      const miss = a.muzzle.clone().add(v(-0.6, 0.55, -0.4));
      stage.fx.beam(b.muzzle, miss.clone().addScaledVector(b.gunDir, -14), 0x8f7cff, 0.012, 0.9);
      stage.fx.smoke(b.muzzle, v(-0.3, 0.5, 0), 5, 0.3, 0xcfc6e8, 0.25);
      stage.lights(v(-10, 6, 50), v(0, 8, -20), 0xffb066);
    },
  },
  {
    // Sniper on the hotel roof, the city behind, a tracer across the sky.
    id: 'rooftop',
    level: 'skyline-hotel',
    camera: [3.0, 10.6, -14.8, -0.6, 10.9, -20, 40],
    place: (a) => (a > 2.6 ? [0.36, 0] : a > 1.2 ? [0.3, 0] : [0, 0.12]),
    build(stage) {
      const at = v(0, 9.4, -18.6);
      const f = stage.robot(
        look('sentinel', 'cobalt', WeaponId.sniper, 'dragonfire'),
        at,
        0.15,
        aim(0.08, { legL: 0.3, legR: -0.25, torso: 0.1, twist: 0.1 }),
      );
      f.noBlob();
      const far = f.muzzle.clone().addScaledVector(f.gunDir, 160);
      stage.fx.flash(f.muzzle, f.gunDir, 0xffb04a, 0.9);
      stage.fx.beam(f.muzzle, far, 0xff8a3a, 0.02);
      stage.fx.smoke(f.muzzle, v(0.2, 0.6, 0.3), 6, 0.4, 0xf2e4d0, 0.3);
      stage.lights(v(40, 30, 40), v(-20, 15, -30), 0xffb36b);
    },
  },
  {
    // A squad thrown off the sky island, gliding down onto Halcyon Isle.
    id: 'drop',
    level: 'royale',
    camera: [3, 191.5, 189, -1, 166, 140, 50],
    roll: -0.1,
    fog: [700, 2600],
    place: (a) => (a > 2.6 ? [0.42, 0.1] : a > 1.2 ? [0.34, 0.1] : [0, 0.2]),
    build(stage) {
      const glide: CoverPose = {
        armL: 1.2,
        armR: 1.2,
        yawL: 0.9,
        yawR: -0.9,
        forearmL: 0.2,
        forearmR: 0.2,
        legL: 0.15,
        legR: -0.25,
        shinL: -0.3,
        shinR: -0.6,
        head: -0.6,
        torso: -0.1,
      };
      const team: [RobotId, string, number, number, number, number][] = [
        ['scout', 'sunset', 0, 186, 182, 0],
        ['standard', 'cobalt', -5.5, 184.5, 177, 0.15],
        ['ronin', 'toxicglow', 5, 183.5, 175, -0.2],
        ['sentinel', 'chrome', -1.5, 181, 168, 0.1],
      ];
      for (const [robot, finish, x, y, z, roll] of team) {
        const f = stage.robot(look(robot, finish, WeaponId.smg, 'camo'), v(x, y, z), 0, glide, [
          -1.15,
          roll,
        ]);
        f.noBlob();
        stage.fx.streaks(v(x, y + 0.6, z + 0.6), v(0, -0.8, -1), 8, 1.2, 4, x + 30, 0xffffff, 0.22);
      }
      stage.lights(v(30, 260, 260), v(-20, 120, 60), 0xfff1d0);
    },
  },
  {
    // The crew: six robots in their finishes and skins, lined up at sunset.
    id: 'crew',
    level: 'duel-2',
    camera: [-6.5, 1.25, 21.8, -5.5, 1.45, 15, 38],
    place: (a) => (a > 1.2 ? [0, -0.16] : [0, -0.22]),
    titleAt: () => 'top',
    narrow: 0.85,
    build(stage) {
      const crew: [RobotId, string, WeaponId, string, number, number, CoverPose][] = [
        ['sentinel', 'nebula', WeaponId.smg, 'holo', -3.5, 14.6, HOLD],
        ['brute', 'molten', WeaponId.sniper, 'lava', -2.1, 15.1, HOLD],
        ['scout', 'factory', WeaponId.pistol, 'neon', -0.7, 15.6, aim(-0.9)],
        ['standard', 'victor', WeaponId.smg, 'engrave', 0.7, 15.6, HOLD],
        ['ronin', 'spectrum', WeaponId.sniper, 'glyph', 2.1, 15.1, HOLD],
        ['warden', 'chrome', WeaponId.pistol, 'circuit', 3.5, 14.6, aim(-0.9)],
      ];
      for (const [robot, finish, gun, skin, x, z, pose] of crew) {
        stage.robot(look(robot, finish, gun, skin), v(x - 5.5, 0, z), Math.PI - x * 0.09, pose);
      }
      stage.lights(v(-12, 8, 30), v(6, 6, -10), 0xffa860);
    },
  },
];
