import { Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { KnifeMotion } from './knifeMotion';
import { KnifeFingers } from './knifeFingers';
import { KnifeSleeve } from './knifeSleeve';
import { createGunModels } from './gunModels';

describe('knife motion', () => {
  it('rolls the blade beside the sleeve with a fixed finger contact point', () => {
    const model = createGunModels([
      {
        colors: { light: 0x555555, dark: 0x222222, metal: 0xaaaaaa, core: 0xffcc00 },
        pattern: 'none',
      },
    ])[3]!;
    const motion = new KnifeMotion();
    let blade: Mesh | undefined;
    model.knifeFlip!.traverse((o) => {
      if (o instanceof Mesh && o.geometry.type === 'ExtrudeGeometry') blade = o;
    });
    const pivot = model.knifeFlip!.position.clone();
    const vertices = blade!.geometry.getAttribute('position');
    const sleeve = model.knifeSleeve!.mesh.geometry.getAttribute('position');
    const center = new Vector3();
    const point = new Vector3();
    motion.draw();
    for (let frame = 0; frame < 90; frame++) {
      motion.update(
        0.01,
        model.knifeWrist!,
        model.knifeFlip!,
        model.knifeFingers!,
        model.knifeSleeve,
      );
      expect(model.knifeFlip!.position.distanceTo(pivot)).toBe(0);
      model.group.updateMatrixWorld(true);
      // The last two tube rings are inside the glove and may touch the handle.
      for (let ring = 0; ring < 10; ring++) {
        center.set(0, 0, 0);
        for (let side = 0; side < 16; side++)
          center.add(point.fromBufferAttribute(sleeve, ring * 17 + side));
        center.multiplyScalar(1 / 16);
        const radius = 0.044 + ((0.026 - 0.044) * ring) / 12;
        for (let v = 0; v < vertices.count; v++) {
          point.fromBufferAttribute(vertices, v).applyMatrix4(blade!.matrixWorld);
          model.group.worldToLocal(point);
          expect(point.distanceTo(center)).toBeGreaterThan(radius);
        }
      }
    }
  });

  it('keeps the open end of the sleeve outside the view throughout every action', () => {
    const model = createGunModels([
      {
        colors: { light: 0x555555, dark: 0x222222, metal: 0xaaaaaa, core: 0xffcc00 },
        pattern: 'none',
      },
    ])[3]!;
    const root = new Group();
    root.position.set(0.19, -0.165, -0.55);
    root.rotation.y = 0.07;
    root.scale.setScalar(0.66);
    root.add(model.group);
    const camera = new PerspectiveCamera(60, 16 / 9, 0.01, 5);
    const vertices = model.knifeSleeve!.mesh.geometry.getAttribute('position');
    const base = new Vector3();
    const point = new Vector3();
    const motion = new KnifeMotion();
    for (const action of ['draw', 'slash', 'stab']) {
      if (action === 'draw') motion.draw();
      else motion.strike(action === 'stab');
      for (let frame = 0; frame < 100; frame++) {
        motion.update(
          0.01,
          model.knifeWrist!,
          model.knifeFlip!,
          model.knifeFingers!,
          model.knifeSleeve,
        );
        root.updateMatrixWorld(true);
        base.set(0, 0, 0);
        for (let side = 0; side < 16; side++) base.add(point.fromBufferAttribute(vertices, side));
        base
          .multiplyScalar(1 / 16)
          .applyMatrix4(model.group.matrixWorld)
          .project(camera);
        expect(base.y < -1 || Math.abs(base.x) > 1 || base.z > 1, action + ' ' + frame).toBe(true);
      }
    }
  });

  it.each([false, true])('attack travels forward and recovers (secondary: %s)', (secondary) => {
    const motion = new KnifeMotion();
    const wrist = new Group();
    const flip = new Group();
    const fingers = new KnifeFingers();
    const root = new Group();
    root.position.set(1, 2, 3);
    root.rotation.y = 0.7;
    const cuff = new Group();
    cuff.position.set(0.02, 0, 0.06);
    wrist.add(cuff);
    root.add(wrist);
    const sleeve = new KnifeSleeve(root, cuff);
    motion.strike(secondary);
    motion.update(0.17, wrist, flip, fingers, sleeve);
    expect(wrist.position.z).toBeLessThan(-0.15);
    expect(wrist.quaternion.length()).toBeCloseTo(1, 8);
    expect(wrist.quaternion.angleTo(new Group().quaternion)).toBeLessThan(Math.PI / 2);
    expect(Math.abs(wrist.position.x)).toBeLessThan(0.25);
    const vertices = sleeve.mesh.geometry.getAttribute('position');
    const top = new Vector3();
    for (let i = vertices.count - 17; i < vertices.count - 1; i++) {
      top.add(new Vector3().fromBufferAttribute(vertices, i));
    }
    top.multiplyScalar(1 / 16);
    const cuffAt = root.worldToLocal(cuff.getWorldPosition(new Vector3()));
    expect(top.distanceTo(cuffAt)).toBeLessThan(1e-7);
    motion.update(1, wrist, flip, fingers);
    expect(wrist.position.length()).toBe(0);
    expect(wrist.quaternion.angleTo(new Group().quaternion)).toBeLessThan(1e-6);
  });

  it('interrupts a flip continuously and closes the fingers before recovery', () => {
    const motion = new KnifeMotion();
    const wrist = new Group();
    const flip = new Group();
    const fingers = new KnifeFingers();
    motion.draw();
    motion.update(0.32, wrist, flip, fingers);
    const at = wrist.position.clone();
    const angle = flip.quaternion.clone();
    motion.strike(true);
    motion.update(0, wrist, flip, fingers);
    expect(wrist.position.distanceTo(at)).toBeLessThan(1e-9);
    expect(flip.quaternion.angleTo(angle)).toBeLessThan(1e-6);
    motion.update(1, wrist, flip, fingers);
    expect(fingers.position.length()).toBe(0);
    expect(wrist.position.length()).toBe(0);
  });
});
