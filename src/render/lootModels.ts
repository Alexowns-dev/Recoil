import {
  BoxGeometry,
  BufferAttribute,
  Color,
  ConeGeometry,
  CylinderGeometry,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Loot on the floor as small, readable models (v4 M37 playtest: "ammo looks too boxy, make
 * each recognizable"): colors in the vertices, so each kind is one instanced mesh with the
 * shared material. Origin at the floor under the middle; sizes in m.
 *
 * - Pistol rounds: an open card box, a 4 x 3 grid of short brass rounds with copper tips.
 * - SMG rounds: two black magazines side by side, brass on top, an orange band.
 * - Sniper rounds: a long olive crate, lid off, five long rounds on a green stencil stripe.
 * - Bandages: three rolls with a red stripe. Medkit: a white case, red cross, handle.
 * - Shield cell, battery: dark shells; their blue cores are separate meshes (they glow).
 */

const BRASS = 0xd9a441;
const COPPER = 0xb8643a;
const STEEL = 0x8a929a;

const c = new Color();

/** One color over the whole geometry (non-indexed, position and normal kept). */
function paint(source: BufferGeometry, color: number): BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  }
  c.setHex(color);
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: number,
): BufferGeometry {
  return paint(new BoxGeometry(w, h, d).translate(x, y + h / 2, z), color);
}

function rounded(
  w: number,
  h: number,
  d: number,
  r: number,
  x: number,
  y: number,
  z: number,
  color: number,
): BufferGeometry {
  return paint(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y + h / 2, z), color);
}

/** A cartridge standing (case and tip), its foot at y. */
function standingRound(
  x: number,
  y: number,
  z: number,
  r: number,
  len: number,
  tip: number,
): BufferGeometry[] {
  return [
    paint(new CylinderGeometry(r, r, len, 8).translate(x, y + len / 2, z), BRASS),
    paint(new ConeGeometry(r * 0.92, len * 0.45, 8).translate(x, y + len + len * 0.22, z), tip),
  ];
}

/** A cartridge lying along x, its middle at (x, y, z). */
function lyingRound(x: number, y: number, z: number, r: number, len: number): BufferGeometry[] {
  const body = new CylinderGeometry(r, r * 1.05, len, 8).rotateZ(Math.PI / 2).translate(x, y, z);
  const tip = new ConeGeometry(r * 0.85, len * 0.5, 8)
    .rotateZ(-Math.PI / 2)
    .translate(x + len / 2 + len * 0.25, y, z);
  return [paint(body, BRASS), paint(tip, COPPER)];
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  return mergeGeometries(parts) as BufferGeometry;
}

export function pistolAmmo(): BufferGeometry {
  const parts: BufferGeometry[] = [
    box(0.3, 0.02, 0.21, 0, 0, 0, 0x6d5a3a),
    box(0.3, 0.08, 0.012, 0, 0.02, -0.099, 0x7a6644),
    box(0.3, 0.08, 0.012, 0, 0.02, 0.099, 0x7a6644),
    box(0.012, 0.08, 0.21, -0.144, 0.02, 0, 0x7a6644),
    box(0.012, 0.08, 0.21, 0.144, 0.02, 0, 0x7a6644),
    // The label: a yellow band round the front.
    box(0.302, 0.03, 0.214, 0, 0.05, 0, 0xf0c860),
  ];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      parts.push(...standingRound(-0.1 + i * 0.066, 0.02, -0.06 + j * 0.06, 0.016, 0.07, COPPER));
    }
  }
  return merge(parts);
}

export function smgAmmo(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const z of [-0.055, 0.055]) {
    // A magazine lying on its side, slightly curved: two blocks, a base plate, rounds at the lips.
    parts.push(rounded(0.16, 0.05, 0.09, 0.008, -0.05, 0, z, 0x26292d));
    parts.push(rounded(0.12, 0.05, 0.085, 0.008, 0.09, 0.004, z, 0x2e3236));
    parts.push(box(0.03, 0.06, 0.1, -0.14, -0.002, z, 0x3a3f46));
    parts.push(...lyingRound(0.19, 0.03, z, 0.012, 0.04));
    parts.push(box(0.03, 0.052, 0.092, 0.0, 0.001, z, 0xf08a3a));
  }
  return merge(parts);
}

export function sniperAmmo(): BufferGeometry {
  const parts: BufferGeometry[] = [
    rounded(0.52, 0.1, 0.2, 0.012, 0, 0, 0, 0x4a5536),
    box(0.5, 0.012, 0.18, 0, 0.096, 0, 0x2f3624),
    // The green stencil stripe and two steel latches.
    box(0.08, 0.104, 0.204, -0.17, -0.002, 0, 0x8fd070),
    box(0.03, 0.04, 0.01, 0.12, 0.05, 0.103, STEEL),
    box(0.03, 0.04, 0.01, -0.06, 0.05, 0.103, STEEL),
  ];
  for (let i = 0; i < 5; i++)
    parts.push(...lyingRound(0.02, 0.125, -0.07 + i * 0.035, 0.013, 0.16));
  return merge(parts);
}

export function bandages(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const at: [number, number, number][] = [
    [-0.07, 0, 0],
    [0.07, 0, 0],
    [0, 0.09, 0],
  ];
  for (const [x, y, z] of at) {
    parts.push(
      paint(
        new CylinderGeometry(0.045, 0.045, 0.1, 14).rotateX(Math.PI / 2).translate(x, y + 0.045, z),
        0xefe4cc,
      ),
    );
    parts.push(
      paint(
        new CylinderGeometry(0.046, 0.046, 0.018, 14)
          .rotateX(Math.PI / 2)
          .translate(x, y + 0.045, z),
        0xd8524a,
      ),
    );
  }
  return merge(parts);
}

export function medkit(): BufferGeometry {
  return merge([
    rounded(0.44, 0.16, 0.3, 0.02, 0, 0, 0, 0xf2efe8),
    box(0.446, 0.02, 0.306, 0, 0.1, 0, 0xd8d2c4),
    box(0.2, 0.012, 0.06, 0, 0.16, 0, 0xd8423f),
    box(0.06, 0.012, 0.2, 0, 0.16, 0, 0xd8423f),
    box(0.03, 0.04, 0.02, -0.06, 0.16, -0.12, 0x3a3f46),
    box(0.03, 0.04, 0.02, 0.06, 0.16, -0.12, 0x3a3f46),
    box(0.15, 0.02, 0.02, 0, 0.2, -0.12, 0x3a3f46),
  ]);
}

/** Two small canisters, standing: shells (the cores go in `cellCores`). */
export function cells(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const x of [-0.06, 0.06]) {
    parts.push(
      paint(new CylinderGeometry(0.045, 0.045, 0.03, 14).translate(x, 0.015, 0), 0x2c3540),
    );
    parts.push(
      paint(new CylinderGeometry(0.045, 0.045, 0.03, 14).translate(x, 0.135, 0), 0x2c3540),
    );
    parts.push(paint(new CylinderGeometry(0.036, 0.045, 0.03, 14).translate(x, 0.165, 0), STEEL));
  }
  return merge(parts);
}

export function cellCores(): BufferGeometry {
  return merge(
    [-0.06, 0.06].map((x) =>
      paint(new CylinderGeometry(0.04, 0.04, 0.09, 14).translate(x, 0.075, 0), 0xffffff),
    ),
  );
}

/** A shield battery lying flat: shell, plug; its bars go in `batteryCores`. */
export function battery(): BufferGeometry {
  return merge([
    rounded(0.3, 0.12, 0.2, 0.02, 0, 0, 0, 0x24303c),
    box(0.1, 0.05, 0.08, 0.17, 0.035, 0, STEEL),
    box(0.304, 0.02, 0.204, 0, 0.05, 0, 0x3a4a5a),
  ]);
}

export function batteryCores(): BufferGeometry {
  return merge(
    [-0.08, 0, 0.08].map((x) =>
      paint(new BoxGeometry(0.06, 0.006, 0.12).translate(x, 0.123, 0), 0xffffff),
    ),
  );
}
