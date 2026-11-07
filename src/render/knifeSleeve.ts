import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Group,
} from 'three';

const RINGS = 12;
const SIDES = 16;
const TAU = Math.PI * 2;

/** One uncapped, curved surface extends inside the glove, without a separate wrist seam. */
export class KnifeSleeve {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly positions = new Float32Array((RINGS + 1) * (SIDES + 1) * 3);
  private readonly normals = new Float32Array(this.positions.length);
  private readonly end = new Vector3();
  private readonly elbow = new Vector3();
  private readonly controlA = new Vector3();
  private readonly controlB = new Vector3();
  private readonly handX = new Vector3();
  private readonly handZ = new Vector3();
  private readonly armOffset = new Vector3(-0.04, -0.4, 0.46);
  private readonly armAxis = this.armOffset.clone().normalize();
  private readonly center = new Vector3();
  private readonly tangent = new Vector3();
  private readonly across = new Vector3();
  private readonly up = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly inverse = new Quaternion();

  constructor(
    private readonly root: Group,
    private readonly cuff: Group,
  ) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(this.normals, 3));
    const colors = new Float32Array(this.positions.length);
    const sleeve = new Color(0x3a3f46);
    const glove = new Color(0x2a2e34);
    const color = new Color();
    const indices: number[] = [];
    for (let ring = 0; ring <= RINGS; ring++) {
      color.copy(sleeve).lerp(glove, Math.max(0, (ring / RINGS - 0.75) / 0.25));
      for (let side = 0; side <= SIDES; side++) {
        const at = ring * (SIDES + 1) + side;
        color.toArray(colors, at * 3);
        if (ring < RINGS && side < SIDES) {
          const next = at + SIDES + 1;
          indices.push(at, at + 1, next, at + 1, next + 1, next);
        }
      }
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    this.mesh = new Mesh(
      geometry,
      new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    );
    this.mesh.frustumCulled = false;
    root.add(this.mesh);
  }

  update(): void {
    this.cuff.getWorldPosition(this.end);
    this.root.worldToLocal(this.end);
    this.root.getWorldQuaternion(this.inverse).invert();
    this.cuff.getWorldQuaternion(this.rotation).premultiply(this.inverse);
    this.handX.set(1, 0, 0).applyQuaternion(this.rotation);
    this.handZ.set(0, 0, 1).applyQuaternion(this.rotation);
    this.elbow.copy(this.end).add(this.armOffset);
    // The sleeve follows the shoulder side of the wrist, with limited local flexion.
    this.handZ.multiplyScalar(0.25).addScaledVector(this.armAxis, 0.75).normalize();
    this.controlA.copy(this.elbow).lerp(this.end, 0.4);
    this.controlB.copy(this.end).addScaledVector(this.handZ, 0.07);
    for (let ring = 0; ring <= RINGS; ring++) {
      const t = ring / RINGS;
      const u = 1 - t;
      this.center
        .copy(this.elbow)
        .multiplyScalar(u * u * u)
        .addScaledVector(this.controlA, 3 * u * u * t)
        .addScaledVector(this.controlB, 3 * u * t * t)
        .addScaledVector(this.end, t * t * t);
      this.tangent
        .copy(this.controlA)
        .sub(this.elbow)
        .multiplyScalar(3 * u * u)
        .addScaledVector(this.up.copy(this.controlB).sub(this.controlA), 6 * u * t)
        .addScaledVector(this.up.copy(this.end).sub(this.controlB), 3 * t * t)
        .normalize();
      this.across.copy(this.handX).addScaledVector(this.tangent, -this.handX.dot(this.tangent));
      if (this.across.lengthSq() < 0.001) this.across.set(0, 1, 0).cross(this.tangent);
      this.across.normalize();
      this.up.crossVectors(this.tangent, this.across).normalize();
      const radius = 0.044 + (0.026 - 0.044) * t;
      for (let side = 0; side <= SIDES; side++) {
        const angle = (side / SIDES) * TAU;
        const nx = this.across.x * Math.cos(angle) + this.up.x * Math.sin(angle);
        const ny = this.across.y * Math.cos(angle) + this.up.y * Math.sin(angle);
        const nz = this.across.z * Math.cos(angle) + this.up.z * Math.sin(angle);
        const at = (ring * (SIDES + 1) + side) * 3;
        this.positions[at] = this.center.x + nx * radius;
        this.positions[at + 1] = this.center.y + ny * radius;
        this.positions[at + 2] = this.center.z + nz * radius;
        this.normals[at] = nx;
        this.normals[at + 1] = ny;
        this.normals[at + 2] = nz;
      }
    }
    this.mesh.geometry.getAttribute('position').needsUpdate = true;
    this.mesh.geometry.getAttribute('normal').needsUpdate = true;
  }
}
