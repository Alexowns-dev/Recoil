import type { Camera, Object3D, WebGLRenderer } from 'three';

/**
 * `renderer.compile` only builds shaders for visible objects, so anything that starts hidden
 * (island whales, fox, rain, lightning, beacon and saucer beams, the golden egg) would compile
 * on its first frame and stall it (70-165 ms measured with `npm run startperf`). This shows
 * every hidden object for one compile pass and hides it again; nothing is drawn.
 */
export function compileWithHidden(renderer: WebGLRenderer, scene: Object3D, camera: Camera): void {
  const hidden: Object3D[] = [];
  scene.traverse((o) => {
    if (!o.visible) hidden.push(o);
  });
  for (const o of hidden) o.visible = true;
  try {
    renderer.compile(scene, camera);
  } finally {
    for (const o of hidden) o.visible = false;
  }
}
