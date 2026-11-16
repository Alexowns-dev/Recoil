import { describe, expect, it, vi } from 'vitest';
import {
  BoxGeometry,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  type Material,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import { compilePaced } from './pacedCompile';

/** A renderer stand-in: one new program per material it has not compiled before. */
function fakeRenderer(parallel: boolean) {
  const programs: { program: object }[] = [];
  const known = new Set<Material>();
  const compiled: Object3D[] = [];
  const waited: object[] = [];
  const renderer = {
    extensions: { has: (name: string) => parallel && name === 'KHR_parallel_shader_compile' },
    info: { programs },
    getContext: () => ({
      LINK_STATUS: 1,
      getProgramParameter: (p: object) => waited.push(p),
    }),
    compile: (object: Object3D) => {
      compiled.push(object);
      const out = new Set<Material>();
      object.traverse((o) => {
        const m = (o as Mesh).material as Material | undefined;
        if (!m) return;
        out.add(m);
        if (!known.has(m)) {
          known.add(m);
          programs.push({ program: {} });
        }
      });
      return out;
    },
    compileAsync: vi.fn(() => Promise.resolve()),
  };
  return { renderer: renderer as unknown as WebGLRenderer, raw: renderer, compiled, waited };
}

function scene(): Scene {
  const s = new Scene();
  const shared = new MeshBasicMaterial();
  const box = new BoxGeometry();
  s.add(new Mesh(box, shared), new Mesh(box, shared), new Mesh(box, new MeshBasicMaterial()));
  return s;
}

describe('compilePaced', () => {
  it('is compileAsync where the browser compiles in parallel', async () => {
    const f = fakeRenderer(true);
    const steps = vi.fn((compile: () => void) => compile());
    await compilePaced(f.renderer, scene(), new PerspectiveCamera(), steps);
    expect(f.raw.compileAsync).toHaveBeenCalledTimes(1);
    expect(steps).toHaveBeenCalledTimes(1);
    expect(f.compiled).toHaveLength(0);
  });

  it('without it compiles object by object and waits for each new program', async () => {
    const f = fakeRenderer(false);
    const steps = vi.fn((compile: () => void) => compile());
    await compilePaced(f.renderer, scene(), new PerspectiveCamera(), steps);
    expect(f.raw.compileAsync).not.toHaveBeenCalled();
    // The second mesh shares the first one's material: skipped.
    expect(f.compiled).toHaveLength(2);
    expect(steps).toHaveBeenCalledTimes(2);
    expect(f.waited).toHaveLength(2);
  });
});
