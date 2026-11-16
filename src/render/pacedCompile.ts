import type { Camera, Material, Object3D, Scene, WebGLRenderer } from 'three';

/** Runs one compile step with the state its programs need (grade, tone mapping, theme). */
export type CompileStep = (compile: () => void) => void;

const plain: CompileStep = (compile) => compile();

/** The browser builds shaders off the main thread and says when they are done (Chrome, Edge). */
export function compilesInParallel(renderer: WebGLRenderer): boolean {
  return renderer.extensions.has('KHR_parallel_shader_compile');
}

/** The next frame (or 100 ms in a hidden tab, which runs no frames). */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => setTimeout(resolve, 0));
    }
    setTimeout(resolve, 100);
  });
}

function drawable(o: Object3D): boolean {
  const m = o as Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean };
  return Boolean(
    (m.isMesh || m.isPoints || m.isLine || (o as { isSprite?: boolean }).isSprite) &&
    (o as { material?: unknown }).material,
  );
}

/**
 * `renderer.compileAsync` that never holds the page for long (load freeze, 2026-11-16).
 * Where the browser compiles in parallel it is exactly `compileAsync`. Firefox has no
 * `KHR_parallel_shader_compile`: there `compileAsync` only queues every program and resolves,
 * and the next draw waits for the whole queue (the lobby robot's first draw waited 4.3 s for
 * 38 programs right after the menu showed). Here each object's new programs are built and
 * waited for in a step of their own (about 0.1 s each in Firefox), with a frame in between.
 * `step` wraps every compile call (the state the program keys and sources depend on).
 */
export async function compilePaced(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  step: CompileStep = plain,
): Promise<void> {
  if (compilesInParallel(renderer)) {
    let done: Promise<unknown> = Promise.resolve();
    step(() => {
      done = renderer.compileAsync(scene, camera);
    });
    await done;
    return;
  }
  const items: Object3D[] = [];
  scene.traverse((o) => {
    if (drawable(o)) items.push(o);
  });
  const seen = new Set<Material>();
  const gl = renderer.getContext();
  for (const item of items) {
    const own = (item as Object3D & { material: Material | Material[] }).material;
    if ((Array.isArray(own) ? own : [own]).every((m) => seen.has(m))) continue;
    const programs = renderer.info.programs ?? [];
    const before = programs.length;
    // Only this object (and what hangs below it), in the scene's light and environment.
    step(() => {
      for (const m of renderer.compile(item, camera, scene)) seen.add(m);
    });
    const now = renderer.info.programs ?? [];
    if (now.length === before) continue;
    // Wait for the new programs here, where it is one short step, not in the next draw.
    for (let i = before; i < now.length; i++) {
      gl.getProgramParameter((now[i] as { program: WebGLProgram }).program, gl.LINK_STATUS);
    }
    await nextFrame();
  }
}
