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

/**
 * Image-based light for the standard materials (v2 M23): the arena's sky (gradient, sun,
 * a warm ground bounce) prefiltered once at load (PMREM). Robots and guns reflect it, so
 * metal reads as metal and shaded sides take the sky's color instead of flat gray.
 */
export function createEnvironment(renderer: WebGLRenderer, size = 256): Texture {
  const style = activeStyle();
  const w = style.world;
  const scene = new Scene();
  const sky = new Mesh(
    new SphereGeometry(10, 32, 16),
    new ShaderMaterial({
      side: BackSide,
      uniforms: {
        uTop: { value: new Color(w?.skyTop ?? 0x9fb3c8) },
        uHorizon: { value: new Color(style.sky) },
        uGround: { value: new Color(w?.rockLight ?? 0x6b6f75).multiplyScalar(0.6) },
        uSun: { value: new Color(w?.sunColor ?? 0xffffff) },
        uSunDir: { value: new Vector3(...(w?.sunDir ?? [0.45, 1, 0.3])).normalize() },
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
    }),
  );
  scene.add(sky);
  const pmrem = new PMREMGenerator(renderer);
  // The sky is smooth already: no extra blur; small sizes are cheap (Low, software GL).
  const target = pmrem.fromScene(scene, 0, 0.1, 100, { size });
  pmrem.dispose();
  sky.geometry.dispose();
  (sky.material as ShaderMaterial).dispose();
  return target.texture;
}
