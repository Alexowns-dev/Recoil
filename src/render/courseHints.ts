import {
  AdditiveBlending,
  BufferAttribute,
  CanvasTexture,
  Color,
  DoubleSide,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  SRGBColorSpace,
  ShaderMaterial,
  type BufferGeometry,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CourseHint } from '../sim/types';

const KINDS: readonly CourseHint['kind'][] = ['arrow', 'climb', 'slide', 'shoot'];
const CELL = 256;
/** m: floor arrows and wall icons. */
const ARROW_SIZE = 1.5;
const ICON_SIZE = 1.7;
/** m off the surface, so the sign never flickers with it. */
const LIFT = 0.03;

/** The four signs side by side, white on transparent (tinted in the shader). */
function atlas(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = CELL * KINDS.length;
  c.height = CELL;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // Every stroke twice: a wide soft glow, then the sharp line.
  const stroke = (path: () => void, width: number): void => {
    for (const [w, a] of [
      [width * 2.4, 0.22],
      [width, 1],
    ] as const) {
      g.strokeStyle = `rgba(255,255,255,${a})`;
      g.lineWidth = w;
      g.beginPath();
      path();
      g.stroke();
    }
  };
  const label = (text: string, x: number): void => {
    g.fillStyle = '#fff';
    g.font = 'bold 30px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(text, x + CELL / 2, CELL - 18);
  };
  // Arrow: two chevrons pointing up the texture (= forward on the floor).
  let x = 0;
  for (const y of [70, 140]) {
    stroke(() => {
      g.moveTo(x + 52, y + 60);
      g.lineTo(x + 128, y - 6);
      g.lineTo(x + 204, y + 60);
    }, 22);
  }
  // Climb: an arrow straight up from a muzzle burst (shoot down, fly up).
  x = CELL;
  stroke(() => {
    g.moveTo(x + 128, 168);
    g.lineTo(x + 128, 40);
    g.moveTo(x + 82, 86);
    g.lineTo(x + 128, 40);
    g.lineTo(x + 174, 86);
  }, 18);
  stroke(() => {
    for (const [dx, dy] of [
      [-34, 18],
      [0, 26],
      [34, 18],
    ] as const) {
      g.moveTo(x + 128 + dx * 0.4, 186 + dy * 0.2);
      g.lineTo(x + 128 + dx, 186 + dy);
    }
  }, 9);
  label('RECOIL JUMP', x);
  // Slide: a low bar, an arrow dipping under it.
  x = CELL * 2;
  stroke(() => {
    g.moveTo(x + 40, 70);
    g.lineTo(x + 216, 70);
  }, 16);
  stroke(() => {
    g.moveTo(x + 40, 110);
    g.quadraticCurveTo(x + 70, 168, x + 130, 168);
    g.lineTo(x + 208, 168);
    g.moveTo(x + 176, 136);
    g.lineTo(x + 208, 168);
    g.lineTo(x + 176, 200);
  }, 16);
  label('SLIDE', x);
  // Shoot: a crosshair.
  x = CELL * 3;
  stroke(() => {
    g.arc(x + 128, 112, 58, 0, Math.PI * 2);
  }, 14);
  stroke(() => {
    for (const [ax, ay, bx, by] of [
      [128, 26, 128, 76],
      [128, 148, 128, 198],
      [42, 112, 92, 112],
      [164, 112, 214, 112],
    ] as const) {
      g.moveTo(x + ax, ay);
      g.lineTo(x + bx, by);
    }
  }, 12);
  label('SHOOT', x);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

const vertexShader = /* glsl */ `
  attribute float aOrder;
  varying vec2 vUv;
  varying float vOrder;
  void main() {
    vUv = uv;
    vOrder = aOrder;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uTime;
  varying vec2 vUv;
  varying float vOrder;
  void main() {
    float a = texture2D(uMap, vUv).a;
    // A wave runs along the route: each sign lights up a little after the one before.
    float wave = 0.5 + 0.5 * sin(uTime * 3.5 - vOrder * 0.9);
    gl_FragColor = vec4(uColor * a * (0.4 + 0.6 * wave), 1.0);
  }
`;

/** One sign as a quad in place, with its atlas cell and its place in the route. */
function signGeometry(hint: CourseHint, order: number): BufferGeometry {
  const cell = KINDS.indexOf(hint.kind);
  const floor = hint.kind === 'arrow';
  const size = floor ? ARROW_SIZE : ICON_SIZE;
  const g = new PlaneGeometry(size, size);
  const uv = g.getAttribute('uv') as BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (cell + uv.getX(i)) / KINDS.length);
  // A floor arrow lies flat with its tip along -Z; a wall icon faces +Z, toward the runner.
  if (floor) g.rotateX(-Math.PI / 2);
  g.rotateY(hint.yaw);
  const out = floor
    ? { x: 0, y: LIFT, z: 0 }
    : { x: Math.sin(hint.yaw) * LIFT, y: 0, z: Math.cos(hint.yaw) * LIFT };
  g.translate(hint.at.x + out.x, hint.at.y + out.y, hint.at.z + out.z);
  g.setAttribute('aOrder', new BufferAttribute(new Float32Array(uv.count).fill(order), 1));
  return g;
}

/**
 * The route signs of a course (v3 M29 playtest: "make it clear where to go"): glowing
 * arrows on the floor and icons on the walls where the route climbs, ducks under or needs
 * a shot. One mesh, one draw call; a wave of light runs along the route.
 */
export class CourseHints {
  private readonly material: ShaderMaterial | null = null;

  constructor(scene: Scene, hints: readonly CourseHint[]) {
    if (hints.length === 0) return;
    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uMap: { value: atlas() },
        uColor: { value: new Color(0x6ff5dc) },
        uTime: { value: 0 },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const geometry = mergeGeometries(hints.map((h, i) => signGeometry(h, i)));
    const mesh = new Mesh(geometry, this.material);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  update(seconds: number): void {
    if (this.material) (this.material.uniforms.uTime as { value: number }).value = seconds;
  }
}
