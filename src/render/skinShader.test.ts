import { describe, expect, it } from 'vitest';
import { Mesh, type BufferAttribute } from 'three';
import { WeaponId } from '../sim/config';
import { createGunModel } from './gunModels';
import { PATTERNS } from './skinPatterns';
import { hasShader } from './skinShader';

describe('skin shaders (locker milestone)', () => {
  it('bake the painted parts in the gun space, normals of unit length', () => {
    for (const id of [WeaponId.pistol, WeaponId.sniper, WeaponId.smg, WeaponId.knife]) {
      const gun = createGunModel(id, { light: 1, dark: 2, metal: 3, core: 4 }, false);
      let painted = 0;
      gun.group.traverse((o) => {
        if (!(o instanceof Mesh) || o.material !== gun.parts.stone) return;
        painted++;
        const p = o.geometry.getAttribute('skinPos') as BufferAttribute | undefined;
        const n = o.geometry.getAttribute('skinNrm') as BufferAttribute | undefined;
        expect(p?.count).toBe(o.geometry.getAttribute('position').count);
        expect(Math.hypot(n!.getX(0), n!.getY(0), n!.getZ(0))).toBeCloseTo(1, 4);
      });
      expect(painted).toBeGreaterThan(0);
    }
  });

  it('have code for every pattern but the plain and the CPU-animated one', () => {
    const without = PATTERNS.filter((p) => !hasShader(p));
    expect(without).toEqual(['none', 'aurora']);
  });
});
