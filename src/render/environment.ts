import {
  BackSide,
  Color,
  Mesh,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { activeStyle } from './style';

/** Per renderer: the sky scene and the generator, kept so their shaders compile once. */
interface EnvKit {
  pmrem: PMREMGenerator;
  scene: Scene;
  sky: ShaderMaterial;
}

const kits = new WeakMap<WebGLRenderer, EnvKit>();

function kitFor(renderer: WebGLRenderer): EnvKit {
  const known = kits.get(renderer);
  if (known) return known;
  const sky = new ShaderMaterial({
    side: BackSide,
    uniforms: {
      uTop: { value: new Color() },
      uHorizon: { value: new Color() },
      uGround: { value: new Color() },
      uSun: { value: new Color() },
      uSunDir: { value: new Vector3() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSun;
      uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = d.y > 0.0
          ? mix(uHorizon, uTop, pow(d.y, 0.6))
          : mix(uHorizon, uGround, pow(-d.y, 0.4));
        float s = max(dot(d, uSunDir), 0.0);
        c += uSun * (pow(s, 400.0) * 12.0 + pow(s, 12.0) * 0.4);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const scene = new Scene();
  scene.add(new Mesh(new SphereGeometry(10, 32, 16), sky));
  const kit = { pmrem: new PMREMGenerator(renderer), scene, sky };
  kits.set(renderer, kit);
  return kit;
}

/**
 * Image-based light for the standard materials (v2 M23): the arena's sky (gradient, sun,
 * a warm ground bounce) prefiltered once at load (PMREM). Robots and guns reflect it, so
 * metal reads as metal and shaded sides take the sky's color instead of flat gray.
 *
 * The generator and the sky stay per renderer (v3 M30 playtest: the menu builds an arena
 * after another, and each new generator compiled its blur shader again, up to 0.3 s).
 */
export function createEnvironment(renderer: WebGLRenderer, size = 256): Texture {
  const style = activeStyle();
  const w = style.world;
  const kit = kitFor(renderer);
  const u = kit.sky.uniforms;
  (u.uTop?.value as Color).set(w?.skyTop ?? 0x9fb3c8);
  (u.uHorizon?.value as Color).set(style.sky);
  (u.uGround?.value as Color).set(w?.rockLight ?? 0x6b6f75).multiplyScalar(0.6);
  (u.uSun?.value as Color).set(w?.sunColor ?? 0xffffff);
  (u.uSunDir?.value as Vector3).set(...(w?.sunDir ?? [0.45, 1, 0.3])).normalize();
  // The sky is smooth already: no extra blur; small sizes are cheap (Low, software GL).
  return kit.pmrem.fromScene(kit.scene, 0, 0.1, 100, { size }).texture;
}
