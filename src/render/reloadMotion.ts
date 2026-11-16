import { Vector3 } from 'three';
import type { ReloadRig } from './gunModels';

/** What the reload adds to the held gun's pose (view space, radians). */
export interface ReloadPose {
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
  roll: number;
}

/*
 * The magazine change (reload milestone), as shares of the reload (0 = started, 1 = done),
 * the same for every gun so it always fits its reload time:
 *   0.00-0.12  the gun tilts, its underside toward the view
 *   0.10-0.33  the old magazine slides out and falls out of view
 *   0.10-0.36  the left hand goes down out of view and takes a new one
 *   0.36-0.60  hand and magazine come up and push it in, a bump when it seats
 *   0.62-0.84  pistol: the hand racks the slide; sniper: it works the bolt
 *   0.62-0.95  the hand goes back to its grip, from 0.86 the gun returns
 * Visual only and stateless: the pose follows the sim's reload progress alone.
 */
const RELEASE = 0.1;
const DROP = 0.14;
const GONE = 0.33;
const SEAT = 0.6;
/** Model units the old magazine slides out before it falls. */
const SLIDE_OUT = 0.05;
/** How far out of the well the new magazine starts its push. */
const APPROACH = 0.09;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Eased 0..1 between shares `a` and `b`. */
function seg(t: number, a: number, b: number): number {
  const v = clamp01((t - a) / (b - a));
  return v * v * (3 - 2 * v);
}
/** A short decaying bump starting at `at`, `len` long. */
function bump(t: number, at: number, len: number): number {
  if (t < at || t > at + len) return 0;
  const v = (t - at) / len;
  return Math.sin(v * Math.PI) * (1 - v);
}

const hand = new Vector3();
const target = new Vector3();
const pouch = new Vector3();
/** Where the hand takes the new magazine: this far down the view, and back. */
const POUCH_DROP = 0.5;
const POUCH_BACK = new Vector3(-0.04, 0, 0.12);
/** Pistol: the left hand's grip on the back of the slide; sniper: beside the bolt knob. */
const SLIDE_GRIP = new Vector3(-0.08, 0.075, 0.16);
const KNOB_GRIP = new Vector3(0.03, 0.005, 0.025);
/** Bolt knob relative to the bolt's pivot. */
const KNOB_ARM = 0.055;

/** Where the magazine sits when it is `out` model units out of the well. */
function magAt(r: ReloadRig, out: number, to: Vector3): Vector3 {
  return to.copy(r.magRest).addScaledVector(r.magOut, out);
}

/** Puts every reload part at rest. */
export function restReload(r: ReloadRig): void {
  r.mag.position.copy(r.magRest);
  r.mag.rotation.x = r.magTilt;
  r.mag.visible = true;
  r.arm?.position.copy(r.armRest);
  if (r.action) {
    r.action.position.copy(r.actionRest);
    r.action.rotation.z = 0;
  }
}

/**
 * Poses the magazine, left arm and slide or bolt for `reloading` (1 = started .. 0 = done,
 * 0 also when not reloading) and writes what the reload adds to the gun's pose. `down` is
 * the view's down direction in model space (the old magazine falls that way).
 */
export function poseReload(r: ReloadRig, reloading: number, down: Vector3, pose: ReloadPose): void {
  pose.x = pose.y = pose.z = pose.pitch = pose.yaw = pose.roll = 0;
  if (reloading <= 0) {
    restReload(r);
    return;
  }
  const t = 1 - reloading;

  // The gun: tilted while the hands work, small kicks on release, seat and rack.
  const env = seg(t, 0, 0.12) * (1 - seg(t, 0.86, 1));
  // Toward the middle, turned so its left side and the magazine well face the view.
  pose.pitch = -0.12 * env + 0.04 * bump(t, RELEASE, 0.06) + 0.06 * bump(t, SEAT, 0.08);
  pose.yaw = 0.45 * env;
  pose.roll = -0.2 * env;
  pose.x = -0.04 * r.lift * env;
  pose.y = (0.03 * r.lift - 0.02) * env + 0.012 * bump(t, SEAT, 0.08);

  // The left hand: down out of view, back with a new magazine, push it in.
  pouch.copy(r.armRest).addScaledVector(down, POUCH_DROP).add(POUCH_BACK);
  hand.copy(r.armRest).lerp(pouch, seg(t, RELEASE, 0.28));
  magAt(r, APPROACH + r.magLen - 0.01, target);
  hand.lerp(target, seg(t, 0.36, 0.53));
  const push = clamp01((t - 0.53) / (SEAT - 0.53));
  magAt(r, APPROACH * (1 - push * push) + r.magLen - 0.01, target);
  if (t > 0.53) hand.copy(target);

  // The old magazine slides out and falls, tumbling; then the new one rides in the hand.
  if (t < RELEASE) {
    r.mag.position.copy(r.magRest);
    r.mag.rotation.x = r.magTilt;
    r.mag.visible = true;
  } else if (t < GONE) {
    magAt(r, SLIDE_OUT * seg(t, RELEASE, DROP), r.mag.position);
    const fall = Math.max(0, t - DROP);
    r.mag.position.addScaledVector(down, 10 * fall * fall);
    r.mag.position.z += 0.4 * fall;
    r.mag.rotation.x = r.magTilt + 3 * fall;
    r.mag.visible = true;
  } else if (t < SEAT) {
    r.mag.position.copy(hand).addScaledVector(r.magOut, 0.01 - r.magLen);
    r.mag.rotation.x = r.magTilt;
    r.mag.visible = true;
  } else {
    r.mag.position.copy(r.magRest);
    r.mag.rotation.x = r.magTilt;
    r.mag.visible = true;
  }

  // Pistol: the hand racks the slide and lets it snap forward.
  if (r.kind === 'slide' && r.action) {
    const back = 0.06 * seg(t, 0.7, 0.76) * (1 - clamp01((t - 0.765) / 0.02));
    r.action.position.copy(r.actionRest);
    r.action.position.z += back;
    target.copy(SLIDE_GRIP);
    target.z += 0.06 * seg(t, 0.7, 0.76);
    hand.lerp(target, seg(t, 0.62, 0.7));
    pose.pitch += 0.07 * bump(t, 0.765, 0.07);
    pose.z += 0.012 * bump(t, 0.765, 0.07);
  }
  // Sniper: the hand lifts the bolt, pulls it back, pushes it forward and down.
  if (r.kind === 'bolt' && r.action) {
    const lift = 1.1 * seg(t, 0.69, 0.72) * (1 - seg(t, 0.81, 0.84));
    const back = 0.075 * seg(t, 0.72, 0.77) * (1 - seg(t, 0.77, 0.81));
    r.action.position.copy(r.actionRest);
    r.action.position.z += back;
    r.action.rotation.z = lift;
    target.copy(r.actionRest).add(KNOB_GRIP);
    target.x += KNOB_ARM * Math.cos(lift);
    target.y += KNOB_ARM * Math.sin(lift);
    target.z += back;
    hand.lerp(target, seg(t, 0.62, 0.69));
    pose.pitch += 0.03 * bump(t, 0.77, 0.05) + 0.03 * bump(t, 0.81, 0.05);
  }
  // Back to the grip.
  const home = r.kind === 'none' ? 0.62 : r.kind === 'slide' ? 0.78 : 0.84;
  hand.lerp(r.armRest, seg(t, home, home + 0.15));
  r.arm?.position.copy(hand);
}
