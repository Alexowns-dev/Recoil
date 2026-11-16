import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three';

/** Side of the detail texture in texels (1024: 4 MiB, about 5.3 MiB with its mipmaps). */
const SIZE = 1024;
let packedDetail: DataTexture | undefined;

/** The texture being filled row by row (`prepareCrewDetail`), with where it stands. */
interface Fill {
  pixels: Uint8Array;
  thread: Float32Array;
  broadX: Float32Array;
  broadY: Float32Array;
  brushed: Float32Array;
  row: number;
  seed: number;
}
let fill: Fill | undefined;

function startFill(): Fill {
  if (fill) return fill;
  const thread = new Float32Array(SIZE);
  const broadX = new Float32Array(SIZE);
  const broadY = new Float32Array(SIZE);
  const brushed = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    thread[i] = Math.sin((i * Math.PI) / 8);
    broadX[i] = Math.sin((i * Math.PI) / 128);
    broadY[i] = Math.sin((i * Math.PI) / 256);
    brushed[i] = Math.sin((i * Math.PI) / 2) * 25 + Math.sin((i * Math.PI) / 32) * 14;
  }
  fill = {
    pixels: new Uint8Array(SIZE * SIZE * 4),
    thread,
    broadX,
    broadY,
    brushed,
    row: 0,
    seed: 0x7265636f,
  };
  return fill;
}

/** Fills the next `rows` rows (in order: the noise runs on from row to row). */
function fillRows(f: Fill, rows: number): void {
  const { pixels, thread, broadX, broadY, brushed } = f;
  let seed = f.seed;
  const last = Math.min(SIZE, f.row + rows);
  for (let y = f.row; y < last; y++) {
    const threadY = thread[y] as number;
    const by = broadY[y] as number;
    const metal = brushed[y] as number;
    for (let x = 0; x < SIZE; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = (seed >>> 24) / 255 - 0.5;
      // Over and under: the weave alternates between the two thread directions.
      const crossing = ((x >> 4) + (y >> 4)) % 2;
      const fibre = crossing ? (thread[x] as number) : threadY;
      const broad = (broadX[x] as number) * by;
      const offset = (y * SIZE + x) * 4;
      pixels[offset] = 128 + fibre * 38 + noise * 13 + broad * 8;
      pixels[offset + 1] = 128 + noise * 40 + broad * 12;
      pixels[offset + 2] = 128 + metal + noise * 8;
      pixels[offset + 3] = 128 + broad * 35 + noise * 12;
    }
  }
  f.seed = seed;
  f.row = last;
}

/**
 * Makes the detail texture a slice at a time, one per idle moment, before the first robot
 * compiles (load freeze, 2026-11-16: in one piece it held the menu 40-60 ms, 150-240 ms on a
 * 4x slower CPU, right after the menu showed). The same texels as `crewDetailTexture`.
 */
export async function prepareCrewDetail(slice: () => Promise<void>): Promise<void> {
  if (packedDetail) return;
  const f = startFill();
  while (f.row < SIZE && !packedDetail) {
    await slice();
    fillRows(f, 128);
  }
}

/**
 * The crew robots' shared material detail (2026-11-16), one texture for all figures: R a
 * woven fabric, G paint grain, B brushed metal, A broad variation. Made once (what
 * `prepareCrewDetail` has not filled yet, at once), deterministic.
 */
export function crewDetailTexture(): DataTexture {
  if (packedDetail) return packedDetail;
  const f = startFill();
  fillRows(f, SIZE);
  packedDetail = new DataTexture(f.pixels, SIZE, SIZE, RGBAFormat, UnsignedByteType);
  fill = undefined;
  packedDetail.name = 'crew detail: fabric, paint, brushed metal';
  packedDetail.anisotropy = 4;
  packedDetail.wrapS = packedDetail.wrapT = RepeatWrapping;
  packedDetail.magFilter = LinearFilter;
  packedDetail.minFilter = LinearMipmapLinearFilter;
  packedDetail.generateMipmaps = true;
  packedDetail.needsUpdate = true;
  return packedDetail;
}

interface SurfaceShader {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
}

/** Uses rest-space coordinates so the material texture stays attached to articulated parts. */
export function applyCrewSurfaces(shader: SurfaceShader): void {
  shader.uniforms.uCrewDetail = { value: crewDetailTexture() };
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      attribute float aSurface;
      attribute vec3 aCrewLocal;
      varying vec3 vCrewLocal;
      attribute float aEdge;
      varying float vCrewEdge;
      varying float vCrewSurface;
      varying vec3 vCrewRestPosition;
      varying vec3 vCrewRestNormal;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vCrewSurface = aSurface;
      vCrewLocal = aCrewLocal;
      vCrewEdge = aEdge;
      vCrewRestPosition = position;
      vCrewRestNormal = normal;`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform sampler2D uCrewDetail;
      varying vec3 vCrewLocal;
      varying float vCrewEdge;
      varying float vCrewSurface;
      varying vec3 vCrewRestPosition;
      varying vec3 vCrewRestNormal;
      vec3 crewDetail() {
        vec3 weights = pow(abs(normalize(vCrewRestNormal)), vec3(4.0));
        weights /= max(dot(weights, vec3(1.0)), 0.0001);
        vec3 p = vCrewRestPosition * 1.5;
        return texture2D(uCrewDetail, p.yz).rgb * weights.x
             + texture2D(uCrewDetail, p.xz).rgb * weights.y
             + texture2D(uCrewDetail, p.xy).rgb * weights.z;
      }`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 crewGrain = vec3(0.5);
      if (vCrewSurface > 0.5) {
        crewGrain = crewDetail();
        float grain = vCrewSurface < 1.5 ? crewGrain.r : crewGrain.g;
        float contrast = vCrewSurface < 1.5 ? 0.55 : 0.14;
        diffuseColor.rgb *= 1.0 + (grain - 0.5) * contrast;
        if (vCrewSurface < 1.5) {
          vec3 axis = abs(normalize(vCrewRestNormal));
          vec2 panelUV = axis.z > axis.x && axis.z > axis.y ? vCrewLocal.xy : (axis.x > axis.y ? vCrewLocal.zy : vCrewLocal.xz);
          float border = max(abs(panelUV.x), abs(panelUV.y));
          float seam = 1.0 - smoothstep(0.008, 0.025, abs(border - 0.435));
          float along = abs(panelUV.x) > abs(panelUV.y) ? panelUV.y : panelUV.x;
          float aa = max(fwidth(along * 44.0), 0.06);
          float stitch = 1.0 - smoothstep(0.26-aa, 0.26+aa, abs(fract(along * 44.0)-0.5));
          diffuseColor.rgb *= 1.0 - seam * 0.14;
          diffuseColor.rgb += vec3(seam * stitch * 0.028);
        }
        if (vCrewSurface > 1.5 && vCrewSurface < 2.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.9 + vec3(0.075), vCrewEdge * 0.35);
        }
      }`,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      if (vCrewSurface > 0.5 && vCrewSurface < 1.5) roughnessFactor = max(roughnessFactor, 0.88 + crewGrain.r * 0.10);
      else if (vCrewSurface < 2.5 && vCrewSurface > 1.5) roughnessFactor = mix(roughnessFactor, 0.62 + crewGrain.g * 0.15, 0.90);
      else if (vCrewSurface < 3.5 && vCrewSurface > 2.5) roughnessFactor = 0.30 + crewGrain.b * 0.22;
      else if (vCrewSurface < 4.5 && vCrewSurface > 3.5) roughnessFactor = 0.94;
      else if (vCrewSurface > 4.5) roughnessFactor = 0.14;`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      if (vCrewSurface > 0.5 && vCrewSurface < 3.5) {
        float detailHeight = vCrewSurface < 1.5 ? crewGrain.r * 0.0007 : (vCrewSurface > 2.5 ? crewGrain.b * 0.00012 : crewGrain.g * 0.00006);
        vec3 tangentX = dFdx(-vViewPosition);
        vec3 tangentY = dFdy(-vViewPosition);
        vec3 crossX = cross(tangentY, normal);
        vec3 crossY = cross(normal, tangentX);
        float determinant = dot(tangentX, crossX);
        vec3 gradient = sign(determinant) * (dFdx(detailHeight) * crossX + dFdy(detailHeight) * crossY);
        if (abs(determinant) > 0.00000001) normal = normalize(abs(determinant) * normal - gradient);
      }`,
    )
    .replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>
      if (vCrewSurface > 0.5 && vCrewSurface < 1.5) metalnessFactor = 0.0;
      else if (vCrewSurface > 1.5 && vCrewSurface < 2.5) metalnessFactor = min(metalnessFactor, 0.12);
      else if (vCrewSurface > 2.5 && vCrewSurface < 3.5) metalnessFactor = max(metalnessFactor, 0.78);
      else if (vCrewSurface > 3.5 && vCrewSurface < 4.5) metalnessFactor = 0.0;`,
    );
}
