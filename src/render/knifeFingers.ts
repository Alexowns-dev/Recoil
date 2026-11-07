import {
  Bone,
  CapsuleGeometry,
  Float32BufferAttribute,
  Group,
  MeshStandardMaterial,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Finger joints share one mesh; index finger and thumb retain the rolling grip. */
export class KnifeFingers extends Group {
  private readonly joints: { bone: Bone; closed: Quaternion; open: Quaternion; release: number }[] =
    [];

  constructor() {
    super();
    const bones: Bone[] = [];
    const pieces: CapsuleGeometry[] = [];
    const digit = (
      at: Vector3,
      lengths: readonly number[],
      radius: number,
      closed: readonly [number, number, number][],
      open: readonly [number, number, number][],
      release: number,
    ): void => {
      let parent: Bone | null = null;
      let distance = 0;
      for (let i = 0; i < lengths.length; i++) {
        const length = lengths[i] as number;
        const bone = new Bone();
        if (parent) {
          bone.position.x = lengths[i - 1] as number;
          parent.add(bone);
        } else {
          bone.position.copy(at);
          this.add(bone);
        }
        const geo = new CapsuleGeometry(radius, Math.max(0.002, length - radius * 2), 3, 8);
        geo.rotateZ(-Math.PI / 2);
        geo.translate(at.x + distance + length / 2, at.y, at.z);
        const count = geo.getAttribute('position').count;
        const indices = new Uint16Array(count * 4);
        const weights = new Float32Array(count * 4);
        for (let v = 0; v < count; v++) {
          indices[v * 4] = bones.length;
          weights[v * 4] = 1;
        }
        geo.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
        geo.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
        pieces.push(geo);
        const c = closed[i] as [number, number, number];
        const o = open[i] as [number, number, number];
        bone.rotation.set(...c);
        const closedRotation = bone.quaternion.clone();
        bone.rotation.set(...o);
        const openRotation = bone.quaternion.clone();
        bone.rotation.set(0, 0, 0);
        this.joints.push({ bone, closed: closedRotation, open: openRotation, release });
        bones.push(bone);
        parent = bone;
        distance += length;
      }
    };
    for (let finger = 0; finger < 4; finger++) {
      digit(
        new Vector3(-0.033, -0.006, -0.032 + finger * 0.021),
        [0.022, 0.026 - finger * 0.001, 0.018],
        0.008,
        [
          [0, 0, -0.85],
          [0, 0, 0.81],
          [0, 0, 1.34],
        ],
        [
          [0, (finger - 1.5) * 0.1, 2.2],
          [0, 0, -0.08],
          [0, 0, -0.08],
        ],
        finger === 0 ? 0.12 : 1 - (finger - 1) * 0.1,
      );
    }
    digit(
      new Vector3(-0.032, 0.024, 0.017),
      [0.047, 0.022],
      0.01,
      [
        [0, 0.92, 0.1],
        [0, -0.25, -0.55],
      ],
      [
        [0, 0.7, 0.25],
        [0, -0.15, -0.25],
      ],
      0.15,
    );
    const geometry = mergeGeometries(pieces);
    for (const piece of pieces) piece.dispose();
    if (geometry) {
      const mesh = new SkinnedMesh(
        geometry,
        new MeshStandardMaterial({ color: 0x2a2e34, roughness: 0.75, metalness: 0.05 }),
      );
      this.add(mesh);
      this.updateMatrixWorld(true);
      mesh.bind(new Skeleton(bones));
      mesh.frustumCulled = false;
    }
    this.setOpen(0);
  }

  setOpen(open: number): void {
    const amount = Math.max(0, Math.min(1, open));
    for (const joint of this.joints) {
      joint.bone.quaternion.slerpQuaternions(joint.closed, joint.open, amount * joint.release);
    }
  }
}
