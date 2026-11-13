import {
  AnimationClip,
  Box3,
  EquirectangularReflectionMapping,
  Group,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type DataTexture,
  type Texture,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

/** The lookdev scene's downloaded assets (public/lookdev, CC0, see LICENSES.md there). */
export interface LookdevAssets {
  pistol: Group;
  /** Stylized gun (Kenney Blaster Kit, blaster-k): one mesh, one palette texture. */
  blaster: Group;
  crate: Group;
  robot: Group;
  robotClips: AnimationClip[];
  sky: DataTexture;
  concrete: { color: Texture; normal: Texture; arm: Texture };
}

const BASE = `${import.meta.env.BASE_URL}lookdev/`;

/** Keeps only the nodes of variant `a` (Poly Haven ships several variants in one file). */
function keepVariant(root: Object3D, keep: (name: string) => boolean): void {
  for (const child of [...root.children]) if (!keep(child.name)) root.remove(child);
}

/** Moves a model so its bounding box's bottom center sits at the origin. */
function groundAndCenter(root: Object3D): Vector3 {
  const box = new Box3().setFromObject(root);
  const size = box.getSize(new Vector3());
  const c = box.getCenter(new Vector3());
  for (const child of root.children) child.position.sub(new Vector3(c.x, box.min.y, c.z));
  return size;
}

function castAll(root: Object3D): void {
  root.traverse((o) => {
    if ((o as Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
}

/** Robots of the scene: Quaternius mechs (CC0, converted from FBX) or the cartoon robot. */
export type RobotKind = 'george' | 'leela' | 'toy';
const ROBOT_FILES: Record<RobotKind, string> = {
  george: 'mech/George.glb',
  leela: 'mech/Leela.glb',
  toy: 'RobotExpressive.glb',
};

export async function loadLookdevAssets(
  anisotropy: number,
  robotKind: RobotKind,
): Promise<LookdevAssets> {
  const gltf = new GLTFLoader();
  const tex = new TextureLoader();
  const [pistolFile, blasterFile, crateFile, robotFile, sky, color, normal, arm] =
    await Promise.all([
      gltf.loadAsync(`${BASE}service_pistol/main.gltf`),
      gltf.loadAsync(`${BASE}blaster/blaster-k.glb`),
      gltf.loadAsync(`${BASE}old_military_crate/main.gltf`),
      gltf.loadAsync(`${BASE}${ROBOT_FILES[robotKind]}`),
      new HDRLoader().loadAsync(`${BASE}sky_1k.hdr`),
      tex.loadAsync(`${BASE}concrete/diff.jpg`),
      tex.loadAsync(`${BASE}concrete/nor_gl.jpg`),
      tex.loadAsync(`${BASE}concrete/arm.jpg`),
    ]);
  sky.mapping = EquirectangularReflectionMapping;
  color.colorSpace = SRGBColorSpace;
  for (const t of [color, normal, arm]) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = anisotropy;
  }

  const pistol = pistolFile.scene;
  // Variant a only; the second set, the spare magazines (laid out beside it) and the round go.
  keepVariant(pistol, (n) => n.endsWith('_a'));
  castAll(pistol);

  const blaster = blasterFile.scene;
  castAll(blaster);
  // A palette texture: colors are flat cells, so no filtering across them; a little gloss
  // on the plastic instead of the file's fully rough default.
  blaster.traverse((o) => {
    const m = (o as Mesh).material as MeshStandardMaterial | undefined;
    if (!m || !(o as Mesh).isMesh) return;
    m.roughness = 0.42;
    m.metalness = 0.15;
    if (m.map) {
      m.map.magFilter = NearestFilter;
      m.map.minFilter = NearestFilter;
      m.map.generateMipmaps = false;
    }
  });

  const crate = crateFile.scene;
  keepVariant(crate, (n) => n.endsWith('_a'));
  groundAndCenter(crate);
  castAll(crate);

  const robot = robotFile.scene;
  castAll(robot);
  // The robot's own materials are flat colors (rough plastic); a little metal on the
  // shell and visor shows how a PBR robot catches the sky. Lookdev only.
  robot.traverse((o) => {
    const m = (o as Mesh).material as MeshStandardMaterial | undefined;
    if (!m || !(o as Mesh).isMesh) return;
    if (m.name === 'Main') {
      m.metalness = 0.55;
      m.roughness = 0.38;
    } else if (m.name === 'Grey') {
      m.metalness = 0.85;
      m.roughness = 0.3;
    } else if (m.name === 'Black') {
      m.roughness = 0.2;
    }
  });
  for (const t of collectTextures(pistol, crate)) t.anisotropy = anisotropy;

  return {
    pistol,
    blaster,
    crate,
    robot,
    robotClips: robotFile.animations,
    sky,
    concrete: { color, normal, arm },
  };
}

function collectTextures(...roots: Object3D[]): Texture[] {
  const out = new Set<Texture>();
  for (const r of roots)
    r.traverse((o) => {
      const m = (o as Mesh).material as MeshStandardMaterial | undefined;
      if (!m || !(o as Mesh).isMesh) return;
      for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap])
        if (t) out.add(t);
    });
  return [...out];
}
