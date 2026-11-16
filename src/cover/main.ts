import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Scene,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { levelById } from '../levels';
import { prebakeChunks } from '../render/chunks';
import { prebakeLevel, restoreBake } from '../render/prebake';
import { prepareSurfaces } from '../render/surfacePrep';
import { prepareGroundSurfaces } from '../render/groundSurfaces';
import { gfxMode } from '../render/gfxMode';
import { QUALITY } from '../render/quality';
import { createRenderContext } from '../render/scene';
import { activeStyle, useLevelTheme } from '../render/style';
import { CoverFx } from './fx';
import { CoverFigure, type CoverLook, type CoverPose } from './figure';
import { compose } from './title';
import { SHOTS, type CoverShot } from './shots';

/** What a shot's builder gets: the stage to fill. */
export interface Stage {
  fx: CoverFx;
  scene: Scene;
  /** Adds a posed robot standing at `at` (feet) facing `yaw` (0: facing -Z... like the sim). */
  robot(
    look: CoverLook,
    at: Vector3,
    yaw: number,
    pose: CoverPose,
    tilt?: [number, number],
  ): CoverFigure;
  /** Moves the key light (sun side) and rim light. */
  lights(key: Vector3, rim: Vector3, rimColor?: number): void;
}

declare global {
  interface Window {
    __cover?: {
      shots: string[];
      capture(w: number, h: number, text: boolean): { png: string; webp: string; jpg: string };
    };
  }
}

const params = new URLSearchParams(window.location.search);

function nums(key: string): number[] | null {
  const v = params.get(key);
  return v ? v.split(',').map(Number) : null;
}

/**
 * The cover picture scene (`?cover=<shot id>`, website hero images; `npm run covers`). The
 * real level in Ultra with bloom, posed crew robots in skins and finishes, flashes and
 * tracers in a scene drawn over it, framed per picture size; `window.__cover.capture`
 * returns the finished picture with or without the title. Not part of any game mode.
 */
export async function startCover(root: HTMLElement, id: string): Promise<void> {
  const shot: CoverShot | undefined = SHOTS.find((s) => s.id === id);
  const levelId = params.get('level') ?? shot?.level ?? 'duel-2';
  const level = levelById(levelId);
  useLevelTheme(level);
  const quality = QUALITY.ultra;
  await Promise.all([
    prepareSurfaces(quality.textureSize, level.theme ?? 'noon'),
    level.ground && gfxMode() === 'next' ? prepareGroundSurfaces(quality.anisotropy) : null,
  ]);
  if (level.chunk) await prebakeChunks(level, quality.lightTexel);
  else if (!(await restoreBake(level, quality.lightTexel)))
    await prebakeLevel(level, quality.lightTexel);

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0;width:100vw;height:100vh;display:block';
  root.innerHTML = '';
  root.appendChild(canvas);
  const ctx = createRenderContext(canvas, level, { quality });
  const far = shot?.fog ?? (level.chunk ? [500, 2000] : [160, 600]);
  ctx.setFog(far[0], far[1]);
  const camera = ctx.camera;
  camera.far = level.chunk ? 2400 : 900;

  // The robots' own light (like the lobby stage): sky fill, a key from the sun, a rim.
  const scene = new Scene();
  scene.environment = ctx.environment;
  const sun = new Vector3(...(activeStyle().world?.sunDir ?? [0.45, 1, 0.3])).normalize();
  const key = new DirectionalLight(0xffe2bd, 2.4);
  const rim = new DirectionalLight(0xffd29a, 2.6);
  scene.add(new HemisphereLight(0xdfe8ff, 0x4a3a30, 0.9), key, rim, key.target, rim.target);
  const fx = new CoverFx();
  scene.add(fx.group);
  const figures: CoverFigure[] = [];
  const stage: Stage = {
    fx,
    scene,
    robot(look, at, yaw, pose, tilt) {
      const f = new CoverFigure(look);
      f.group.position.copy(at);
      f.group.rotation.order = 'YXZ';
      f.group.rotation.set(tilt?.[0] ?? 0, yaw, tilt?.[1] ?? 0);
      f.group.updateMatrixWorld(true);
      f.setPose(pose);
      scene.add(f.group);
      figures.push(f);
      return f;
    },
    lights(k, r, rimColor) {
      key.position.copy(k);
      rim.position.copy(r);
      if (rimColor !== undefined) rim.color = new Color(rimColor);
    },
  };
  // Default lights: key along the sun, rim from the opposite side.
  stage.lights(sun.clone().multiplyScalar(50), sun.clone().multiplyScalar(-50).setY(20));
  const cam = nums('cam') ?? shot?.camera ?? [0, 20, 40, 0, 0, 0, 40];
  shot?.build(stage, level);
  const target = new Vector3(cam[3], cam[4], cam[5]);
  // Figures' and effects' scene drawn after the world into the same picture (same depth).
  const overlay = (r: WebGLRenderer): void => {
    r.render(scene, camera);
  };
  const frame = (w: number, h: number): void => {
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.resize();
    const aspect = w / h;
    const base = (cam[6] ?? 40) * (Math.PI / 180);
    const wide = 16 / 9;
    // Wider than 16:9 shows a little more to the sides; narrower opens up vertically.
    let v: number;
    if (aspect >= wide) {
      const hfov = 2 * Math.atan(Math.tan(base / 2) * wide) * Math.pow(aspect / wide, 0.45);
      v = 2 * Math.atan(Math.tan(hfov / 2) / aspect);
    } else v = base * Math.pow(wide / aspect, shot?.narrow ?? 0.55);
    camera.fov = (v * 180) / Math.PI;
    camera.aspect = aspect;
    camera.position.set(cam[0] as number, cam[1] as number, cam[2] as number);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    if (shot?.roll) camera.rotateZ(shot.roll);
    // Put the subject where the layout wants it (title on the other side).
    const place = shot?.place?.(aspect) ?? (aspect > 1.2 ? [0.2, 0] : [0, 0.1]);
    const bw = canvas.width;
    const bh = canvas.height;
    camera.setViewOffset(bw, bh, (-place[0] * bw) / 2, (place[1] * bh) / 2, bw, bh);
    camera.updateProjectionMatrix();
    ctx.updateScenery(shot?.seconds ?? 12);
    ctx.render([overlay]);
  };
  window.__cover = {
    shots: SHOTS.map((s) => s.id),
    capture(w, h, text) {
      frame(w, h);
      const at = shot?.titleAt?.(w / h) ?? (w / h > 1.2 ? 'left' : 'bottom');
      const out = compose(canvas, w, h, text, at);
      return {
        png: out.toDataURL('image/png'),
        webp: out.toDataURL('image/webp', 0.9),
        jpg: out.toDataURL('image/jpeg', 0.9),
      };
    },
  };
  const loop = (): void => {
    frame(window.innerWidth, window.innerHeight);
  };
  loop();
  window.addEventListener('resize', loop);
}
