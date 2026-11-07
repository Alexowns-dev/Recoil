import { Group, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { KnifeMotion } from './knifeMotion';

describe('knife motion', () => {
  it.each([false, true])('attack travels forward and recovers (secondary: %s)', (secondary) => {
    const motion = new KnifeMotion();
    const wrist = new Group();
    const flip = new Group();
    const fingers = new Group();
    const root = new Group();
    root.position.set(1, 2, 3);
    root.rotation.y = 0.7;
    const cuff = new Group();
    cuff.position.set(0.02, 0, 0.06);
    wrist.add(cuff);
    const forearm = new Group();
    root.add(wrist, forearm);
    motion.strike(secondary);
    motion.update(0.17, wrist, flip, fingers, cuff, forearm);
    expect(wrist.position.z).toBeLessThan(-0.15);
    expect(Math.abs(wrist.rotation.x)).toBeLessThan(0.6);
    forearm.updateMatrix();
    const elbow = new Vector3(0, -0.5, 0).applyMatrix4(forearm.matrix);
    const top = new Vector3(0, 0.5, 0).applyMatrix4(forearm.matrix);
    expect(elbow.distanceTo(new Vector3(0.34, -0.32, 0.4))).toBeLessThan(1e-8);
    const cuffAt = root.worldToLocal(cuff.getWorldPosition(new Vector3()));
    expect(top.distanceTo(cuffAt)).toBeLessThan(1e-8);
    motion.update(0.3, wrist, flip, fingers);
    expect(wrist.position.length()).toBe(0);
    expect(wrist.quaternion.angleTo(new Group().quaternion)).toBeLessThan(1e-6);
  });

  it('interrupts a flip continuously and closes the fingers before recovery', () => {
    const motion = new KnifeMotion();
    const wrist = new Group();
    const flip = new Group();
    const fingers = new Group();
    motion.draw();
    motion.update(0.32, wrist, flip, fingers);
    const at = wrist.position.clone();
    const angle = flip.quaternion.clone();
    motion.strike(true);
    motion.update(0, wrist, flip, fingers);
    expect(wrist.position.distanceTo(at)).toBeLessThan(1e-9);
    expect(flip.quaternion.angleTo(angle)).toBeLessThan(1e-6);
    motion.update(0.4, wrist, flip, fingers);
    expect(fingers.position.length()).toBe(0);
    expect(wrist.position.length()).toBe(0);
  });
});
