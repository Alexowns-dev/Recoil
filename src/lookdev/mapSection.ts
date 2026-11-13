import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector2,
  type BufferAttribute,
  type Object3D,
} from 'three';
import type { LookdevAssets } from './assets';

/** m one concrete texture tile covers (the 1k texture is about 2 m of real floor). */
const TILE = 2;

/**
 * A box whose UVs are in world meters (u, v / TILE), like the game's level boxes, so one
 * material tiles evenly on blocks of any size. Face order of BoxGeometry: +x, -x, +y, -y,
 * +z, -z, four corners each.
 */
function meterBox(w: number, h: number, d: number): BoxGeometry {
  const g = new BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as BufferAttribute;
  const sizes: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let face = 0; face < 6; face++) {
    const [su, sv] = sizes[face] as [number, number];
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      uv.setXY(i, (uv.getX(i) * su) / TILE, (uv.getY(i) * sv) / TILE);
    }
  }
  return g;
}

function shadowed<T extends Object3D>(o: T): T {
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

/**
 * A small arena corner: concrete floor, a back and a side wall, a cover block, a glowing
 * guide strip (game-style accent, shows bloom on Ultra) and a stack of crates.
 * Returns the group and the top of the crate the pistol lies on.
 */
export function buildMapSection(assets: LookdevAssets): { group: Group; pistolSpot: Mesh } {
  const group = new Group();
  const { color, normal, arm } = assets.concrete;
  const concrete = new MeshStandardMaterial({
    map: color,
    normalMap: normal,
    normalScale: new Vector2(1, 1),
    aoMap: arm,
    roughnessMap: arm,
    metalnessMap: arm,
    roughness: 1,
    metalness: 1,
  });
  // A slightly cooler variant for the walls (same textures, one more material).
  const wall = concrete.clone();
  wall.color.setRGB(0.9, 0.93, 1);

  const floorGeo = new PlaneGeometry(90, 90);
  floorGeo.rotateX(-Math.PI / 2);
  const fuv = floorGeo.getAttribute('uv') as BufferAttribute;
  for (let i = 0; i < fuv.count; i++)
    fuv.setXY(i, (fuv.getX(i) * 90) / TILE, (fuv.getY(i) * 90) / TILE);
  const floor = new Mesh(floorGeo, concrete);
  floor.receiveShadow = true;
  group.add(floor);

  const block = (w: number, h: number, d: number, x: number, z: number, m = wall): Mesh => {
    const mesh = shadowed(new Mesh(meterBox(w, h, d), m));
    mesh.position.set(x, h / 2, z);
    group.add(mesh);
    return mesh;
  };
  block(14, 4.5, 0.6, 0, -5.3);
  block(0.6, 4.5, 9, -6.7, -1.1);
  block(2.4, 1.2, 1.2, 2.8, -1.2, concrete);
  block(1.2, 2.4, 1.2, 4.6, -3.6, concrete);

  const strip = new Mesh(
    new BoxGeometry(10, 0.08, 0.04),
    new MeshStandardMaterial({ color: 0x111111, emissive: 0xff7a2a, emissiveIntensity: 4 }),
  );
  strip.position.set(0, 1.4, -4.98);
  group.add(strip);

  // Crate stack beside the side wall: two on the floor, one on top.
  const placeCrate = (x: number, y: number, z: number, yaw: number): Object3D => {
    const c = assets.crate.clone();
    c.position.set(x, y, z);
    c.rotation.y = yaw;
    group.add(c);
    return c;
  };
  placeCrate(-5.2, 0, -3.6, 0.1);
  placeCrate(-5.1, 0, -2.9, -0.05);
  placeCrate(-5.15, 0.26, -3.25, 0.25);
  placeCrate(-3.6, 0, -4.4, 1.4);

  // The spot the pistol lies on: the top of the upper crate.
  const pistolSpot = new Mesh();
  pistolSpot.position.set(-5.1, 0.52, -3.2);
  group.add(pistolSpot);
  return { group, pistolSpot };
}
