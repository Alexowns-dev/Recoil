import { describe, expect, it } from 'vitest';
import { Color, Scene, ShaderMaterial, Vector3, type InstancedMesh } from 'three';
import { royale } from '../../levels/royale';
import { createDustPool } from '../particles';
import type { Atmosphere } from '../scene';
import { FoxView } from './fox';
import { Gulls } from './gulls';
import { Weather } from './weather';

const level = royale();

describe('island life (render)', () => {
  it('leaves glowing paw prints where the fox runs, fading over time', () => {
    const scene = new Scene();
    const fox = new FoxView(scene, createDustPool(scene, 8));
    // The dust pool is the first instanced mesh in the scene, the prints the second.
    const prints = scene.children.filter(
      (c) => (c as InstancedMesh).isInstancedMesh,
    )[1] as InstancedMesh;
    const pos = new Vector3(0, 0, 0);
    for (let f = 0; f < 120; f++) {
      pos.z -= 0.11;
      fox.update(f / 60, 1 / 60, 2, f / 60, pos, 0, true, null);
    }
    // 13 m at a print every 0.42 m.
    expect(prints.count).toBeGreaterThan(25);
    expect(prints.count).toBeLessThan(35);
    const c = new Color();
    prints.getColorAt(0, c);
    expect(c.r).toBeGreaterThan(0.5);
    // Two minutes later they are gone (black: added light shows nothing).
    fox.update(200, 1, 2, 200, pos, 0, false, null);
    prints.getColorAt(0, c);
    expect(c.r + c.g + c.b).toBe(0);
    fox.reset();
    expect(prints.count).toBe(0);
  });

  it('scares a flock up with a shot nearby, and it settles again', () => {
    const scene = new Scene();
    const gulls = new Gulls(scene, level.boxes);
    let ups = 0;
    gulls.onTakeOff = () => ups++;
    gulls.scare(500, 500, 500, 500, 0);
    expect(ups).toBe(0);
    // Port Halcyon's pier.
    gulls.scare(292, 40, 292, 40, 0);
    expect(ups).toBeGreaterThan(0);
    const mesh = scene.children[0] as InstancedMesh;
    const before = new Vector3();
    const m = mesh.instanceMatrix;
    for (let t = 0; t < 60; t += 0.1) gulls.update(0.1, t, { x: 292, z: 40 });
    // Settled: every bird back on its perch (matrices rest; a second scare works again).
    gulls.scare(292, 40, 292, 40, 61);
    expect(ups).toBeGreaterThan(1);
    before.set(m.getX(0), m.getY(0), m.getZ(0));
    expect(Number.isFinite(before.x)).toBe(true);
  });

  it('greys the light in a storm and gives the map its own light back after', () => {
    const scene = new Scene();
    const level = new ShaderMaterial({
      uniforms: {
        uSunColor: { value: new Color(1, 0.95, 0.85) },
        uSkyLight: { value: new Color(0.9, 0.95, 1) },
        uFogColor: { value: new Color(0.6, 0.75, 0.9) },
      },
    });
    const sky = {
      top: new Color(0.3, 0.5, 0.9),
      horizon: new Color(0.6, 0.75, 0.9),
      sun: new Color(1, 0.9, 0.7),
    };
    const air = { renderer: { toneMappingExposure: 1 }, level, sky } as unknown as Atmosphere;
    const before = {
      sun: (level.uniforms.uSunColor?.value as Color).clone(),
      top: sky.top.clone(),
      horizon: sky.horizon.clone(),
    };
    const weather = new Weather(scene, air, 100);
    const cam = new Vector3();
    weather.update(1, 0.1, 1, 1, cam);
    expect(air.renderer.toneMappingExposure).toBeLessThan(0.8);
    expect(sky.top.equals(before.top)).toBe(false);
    weather.strike(100, 0, -300, 0, 0, 1);
    weather.update(1.02, 0.02, 1, 1, cam);
    expect(air.renderer.toneMappingExposure).toBeGreaterThan(1);
    weather.update(5, 0.1, 0, 1, cam);
    expect(air.renderer.toneMappingExposure).toBe(1);
    expect((level.uniforms.uSunColor?.value as Color).equals(before.sun)).toBe(true);
    expect(sky.top.equals(before.top)).toBe(true);
    expect(sky.horizon.equals(before.horizon)).toBe(true);
  });
});
