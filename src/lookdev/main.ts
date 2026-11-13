import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  AnimationMixer,
  Box3,
  DirectionalLight,
  Fog,
  HalfFloatType,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Timer,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type AnimationAction,
  type ToneMapping,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadLookdevAssets, type RobotKind } from './assets';
import { buildMapSection } from './mapSection';
import { FirstPersonGun, gunSetup } from './firstPerson';
import { fitRobotToHitbox } from './robotFit';
import { lookdevPreset } from './presets';
import { GpuTimer, spread } from './gpuTimer';
import { createLookdevHud } from './hud';
import { gpuName } from '../render/quality';

/** Camera shots: position, target. `fp` is the first-person view with the gun pass. */
const SHOTS = {
  overview: [new Vector3(6.5, 3.4, 7.5), new Vector3(-1, 1, -2.5)],
  weapon: [new Vector3(-4.8, 0.8, -2.86), new Vector3(-5.1, 0.56, -3.2)],
  robot: [new Vector3(1.9, 1.5, 2.2), new Vector3(0.4, 0.95, -1.4)],
  fp: [new Vector3(0.6, 1.62, 4.2), new Vector3(0.2, 1.2, -1.5)],
} as const;
type ShotId = keyof typeof SHOTS;
/** Clips shown in turn, 4 s each, where the model has them (mech and cartoon names). */
const ROBOT_CYCLE = [
  'Idle',
  'Walk',
  'Walking',
  'Run',
  'Running',
  'Shoot',
  'Punch',
  'Jump',
  'HitRecieve_1',
  'Wave',
];
const TONES: Record<string, ToneMapping> = {
  aces: ACESFilmicToneMapping,
  agx: AgXToneMapping,
  neutral: NeutralToneMapping,
};

/**
 * Lookdev test scene (`?lookdev=1`): one glTF weapon, one animated glTF robot and a map
 * section with PBR textures, lit by an HDRI and a shadowing sun. Not part of any game
 * mode; nothing of the game's renderer is used or changed. URL options: `&preset=`
 * low|medium|high|ultra, `&shot=` overview|weapon|robot|fp, `&tone=` aces|agx|neutral,
 * `&hud=0`. Keys 1-4 switch shots.
 */
export async function startLookdev(root: HTMLElement): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const preset = lookdevPreset(params.get('preset'));
  let shot: ShotId = (params.get('shot') as ShotId | null) ?? 'overview';
  if (!(shot in SHOTS)) shot = 'overview';

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  root.replaceChildren(canvas);
  const renderer = new WebGLRenderer({
    canvas,
    antialias: !preset.post,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.maxPixelRatio));
  renderer.toneMapping = TONES[params.get('tone') ?? 'aces'] ?? ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = preset.shadowSize > 0;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.autoClear = false;
  renderer.info.autoReset = false;

  const robotKind: RobotKind =
    (['george', 'leela', 'toy'] as const).find((k) => k === params.get('robot')) ?? 'leela';
  const assets = await loadLookdevAssets(
    Math.min(preset.anisotropy, renderer.capabilities.getMaxAnisotropy()),
    robotKind,
  );
  const pmrem = new PMREMGenerator(renderer);
  const environment = pmrem.fromEquirectangular(assets.sky).texture;
  pmrem.dispose();

  const scene = new Scene();
  scene.environment = environment;
  scene.background = assets.sky;
  scene.environmentIntensity = 0.6;
  // Haze toward the horizon: the floor fades into the sky instead of ending at an edge.
  scene.fog = new Fog(0xb9c6d6, 22, 75);
  const sun = new DirectionalLight(0xffe8c8, 3.8);
  sun.position.set(-7, 9, 5);
  sun.castShadow = preset.shadowSize > 0;
  if (sun.castShadow) {
    sun.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
    sun.shadow.radius = preset.shadowRadius;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    const c = sun.shadow.camera;
    c.left = c.bottom = -11;
    c.right = c.top = 11;
    c.near = 1;
    c.far = 40;
  }
  scene.add(sun, sun.target);

  const map = buildMapSection(assets);
  scene.add(map.group);
  const gunKind = params.get('gun') === 'pistol' ? 'pistol' : 'blaster';
  const setup = gunSetup(gunKind, assets.blaster, assets.pistol);
  // On the crate: lying on its side, its grip toward the camera, tilted up a little on a
  // magazine-sized wedge so it reads as a solid object, not a flat cut-out.
  const shown = setup.model.clone();
  shown.scale.setScalar(setup.scale);
  shown.rotation.order = 'YXZ';
  if (gunKind === 'pistol') shown.rotation.set(-Math.PI / 2 + 0.35, 0.6, 0);
  else shown.rotation.set(0, 0.9, Math.PI / 2 - 0.35);
  shown.updateMatrixWorld(true);
  const lift = new Box3().setFromObject(shown).min.y;
  shown.position.copy(map.pistolSpot.position);
  shown.position.y -= lift;
  scene.add(shown);

  const robot = assets.robot;
  scene.add(robot);
  const mixer = new AnimationMixer(robot);
  const actions = new Map<string, AnimationAction>();
  for (const clip of assets.robotClips) actions.set(clip.name, mixer.clipAction(clip));
  const cycleClips = ROBOT_CYCLE.filter((n) => actions.has(n));
  const fixedAnim = params.get('anim');
  let current = actions.get(fixedAnim ?? 'Idle') ?? actions.get('Idle');
  current?.play();
  mixer.update(0);
  // Fitted to the sim's hit box in the idle pose (`&fit=column|even|height`, see robotFit).
  const fitMode = (['column', 'even', 'height'] as const).find((f) => f === params.get('fit'));
  const fit = fitRobotToHitbox(robot, fitMode ?? 'column');
  robot.position.set(0.4, 0, -1.4);
  robot.rotation.y = 0.35;
  // The sim's hit box around the robot (key H toggles, `&hitbox=0` hides it).
  fit.hitbox.position.copy(robot.position);
  fit.hitbox.visible = params.get('hitbox') !== '0';
  scene.add(fit.hitbox);
  let cycle = 0;

  const fp = new FirstPersonGun(setup, environment);
  scene.add(fp.worldLight);

  const camera = new PerspectiveCamera(62, 1, 0.05, 400);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  const setShot = (id: ShotId): void => {
    shot = id;
    const [pos, target] = SHOTS[id];
    camera.position.copy(pos);
    controls.target.copy(target);
    controls.enabled = id !== 'fp';
    camera.lookAt(target);
    controls.update();
  };
  setShot(shot);
  window.addEventListener('keydown', (e) => {
    const ids = Object.keys(SHOTS) as ShotId[];
    if (e.key === 'h') fit.hitbox.visible = !fit.hitbox.visible;
    const i = Number(e.key) - 1;
    if (ids[i]) setShot(ids[i]);
  });

  // Ultra: HDR render target with MSAA, the gun pass, light bloom, then tone mapping.
  let composer: EffectComposer | null = null;
  if (preset.post) {
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    const gunPass = new RenderPass(fp.scene, fp.camera);
    gunPass.clear = false;
    gunPass.clearDepth = true;
    composer.addPass(gunPass);
    composer.addPass(new UnrealBloomPass(new Vector2(256, 256), 0.22, 0.4, 1.4));
    composer.addPass(new OutputPass());
  }

  const resize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    composer?.setPixelRatio(renderer.getPixelRatio());
    composer?.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fp.setAspect(w / h);
  };
  window.addEventListener('resize', resize);
  resize();

  const gpu = new GpuTimer(renderer.getContext() as WebGL2RenderingContext);
  const frameMs: number[] = [];
  const gl = renderer.getContext();
  const hud = params.get('hud') === '0' ? null : createLookdevHud(root);
  const timer = new Timer();
  let last = performance.now();
  let calls = 0;
  let triangles = 0;
  let hudAt = 0;

  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    timer.update(now);
    const dt = Math.min(timer.getDelta(), 0.1);
    const seconds = timer.getElapsed();
    frameMs.push(now - last);
    if (frameMs.length > 240) frameMs.shift();
    last = now;

    if (!fixedAnim && Math.floor(seconds / 4) !== cycle) {
      cycle = Math.floor(seconds / 4);
      const next = actions.get(cycleClips[cycle % cycleClips.length] as string);
      if (next && next !== current) {
        next.reset().play();
        if (current) next.crossFadeFrom(current, 0.3, true);
        current = next;
      }
    }
    mixer.update(dt);
    if (shot !== 'fp') controls.update();
    fp.update(shot === 'fp' ? seconds : 0.5, camera);

    renderer.info.reset();
    gpu.begin();
    if (composer) {
      (composer.passes[1] as RenderPass).enabled = shot === 'fp';
      composer.render(dt);
    } else {
      renderer.setRenderTarget(null);
      renderer.clear();
      renderer.render(scene, camera);
      if (shot === 'fp') {
        renderer.clearDepth();
        renderer.render(fp.scene, fp.camera);
      }
    }
    gpu.end();
    calls = renderer.info.render.calls;
    triangles = renderer.info.render.triangles;

    if (hud && now - hudAt > 250) {
      hudAt = now;
      const f = spread(frameMs);
      const g = spread(gpu.samples);
      hud.set(
        `${preset.id.toUpperCase()}  shot ${shot}  [1-4]\n` +
          `frame ${f.med.toFixed(1)} ms (p99 ${f.p99.toFixed(1)})  ` +
          `GPU ${gpu.supported ? `${g.med.toFixed(2)} ms` : 'n/a'}\n` +
          `draw calls ${calls}  triangles ${(triangles / 1000).toFixed(0)}k  ` +
          `${renderer.domElement.width}x${renderer.domElement.height}
` +
          `robot ${fit.size.x.toFixed(2)} x ${fit.size.y.toFixed(2)} x ${fit.size.z.toFixed(2)} m, ` +
          `hit box 0.80 x 1.80 x 0.80  [H]`,
      );
    }
  };
  requestAnimationFrame(frame);

  (window as unknown as { __lookdev: unknown }).__lookdev = {
    ready: true,
    setShot,
    /** Frame and GPU times collected over `ms`, draw calls of the last frame. */
    async sample(ms: number) {
      frameMs.length = 0;
      gpu.samples.length = 0;
      await new Promise((r) => setTimeout(r, ms));
      return {
        frame: spread(frameMs),
        gpu: gpu.supported ? spread(gpu.samples) : null,
        gpuName: gpuName(gl),
        robot: fit.size.toArray(),
        calls,
        triangles,
        width: renderer.domElement.width,
        height: renderer.domElement.height,
      };
    },
  };
}
