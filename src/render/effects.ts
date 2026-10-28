import {
  BufferAttribute,
  BufferGeometry,
  Color,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  Vector3,
  type Scene,
} from 'three';
import type { Vec3 } from '../sim/types';

const MAX_TRACERS = 16;
const TRACER_LIFE = 0.12;
const MAX_MARKERS = 24;
const MARKER_LIFE = 0.9;
const MARKER_SIZE = 0.35;
const LEVEL_HIT = new Color(0xffffff);
const ENTITY_HIT = new Color(0xffd23d);
const FORWARD = new Vector3(0, 0, 1);

/**
 * Pooled shot effects: all tracers are one LineSegments, all impact markers one
 * InstancedMesh (two draw calls total, no allocations per frame).
 */
export class Effects {
  private readonly tracerPos = new Float32Array(MAX_TRACERS * 2 * 3);
  private readonly tracerColor = new Float32Array(MAX_TRACERS * 2 * 4);
  private readonly tracerAge = new Float32Array(MAX_TRACERS).fill(Infinity);
  private readonly tracers: LineSegments;
  private nextTracer = 0;

  private readonly markers: InstancedMesh;
  private readonly markerAge = new Float32Array(MAX_MARKERS).fill(Infinity);
  private readonly markerPos: Vector3[] = [];
  private readonly markerRot: Quaternion[] = [];
  private nextMarker = 0;

  private readonly matrix = new Matrix4();
  private readonly scale = new Vector3();
  private readonly normal = new Vector3();

  constructor(scene: Scene) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.tracerPos, 3));
    geometry.setAttribute('color', new BufferAttribute(this.tracerColor, 4));
    this.tracers = new LineSegments(
      geometry,
      new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
    );
    this.tracers.frustumCulled = false;
    scene.add(this.tracers);

    this.markers = new InstancedMesh(
      new RingGeometry(0.18, 0.5, 16),
      new MeshBasicMaterial({ depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
      MAX_MARKERS,
    );
    this.markers.frustumCulled = false;
    for (let i = 0; i < MAX_MARKERS; i++) {
      this.markerPos.push(new Vector3());
      this.markerRot.push(new Quaternion());
      this.markers.setMatrixAt(i, this.matrix.makeScale(0, 0, 0));
      this.markers.setColorAt(i, LEVEL_HIT);
    }
    scene.add(this.markers);
  }

  spawnTracer(start: Readonly<Vec3>, end: Readonly<Vec3>): void {
    const i = this.nextTracer;
    this.nextTracer = (i + 1) % MAX_TRACERS;
    this.tracerPos.set([start.x, start.y, start.z, end.x, end.y, end.z], i * 6);
    this.tracerAge[i] = 0;
  }

  spawnMarker(point: Readonly<Vec3>, normal: Readonly<Vec3>, onEntity: boolean): void {
    const i = this.nextMarker;
    this.nextMarker = (i + 1) % MAX_MARKERS;
    this.normal.set(normal.x, normal.y, normal.z);
    (this.markerPos[i] as Vector3)
      .set(point.x, point.y, point.z)
      .addScaledVector(this.normal, 0.01);
    (this.markerRot[i] as Quaternion).setFromUnitVectors(FORWARD, this.normal);
    this.markers.setColorAt(i, onEntity ? ENTITY_HIT : LEVEL_HIT);
    if (this.markers.instanceColor) this.markers.instanceColor.needsUpdate = true;
    this.markerAge[i] = 0;
  }

  update(dtSeconds: number): void {
    for (let i = 0; i < MAX_TRACERS; i++) {
      const age = (this.tracerAge[i] as number) + dtSeconds;
      this.tracerAge[i] = age;
      const alpha = Math.max(0, 1 - age / TRACER_LIFE);
      // Faint at the muzzle, bright at the end of the shot (RGBA per vertex).
      const c = this.tracerColor;
      const o = i * 8;
      c[o] = 0.6;
      c[o + 1] = 0.95;
      c[o + 2] = 1;
      c[o + 3] = alpha * 0.35;
      c[o + 4] = 0.85;
      c[o + 5] = 1;
      c[o + 6] = 1;
      c[o + 7] = alpha;
    }
    const tracerGeometry = this.tracers.geometry;
    (tracerGeometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (tracerGeometry.getAttribute('color') as BufferAttribute).needsUpdate = true;

    for (let i = 0; i < MAX_MARKERS; i++) {
      const age = (this.markerAge[i] as number) + dtSeconds;
      this.markerAge[i] = age;
      const life = Math.max(0, 1 - age / MARKER_LIFE);
      const size = life > 0 ? MARKER_SIZE * (0.4 + 0.6 * life) : 0;
      this.scale.set(size, size, size);
      this.matrix.compose(
        this.markerPos[i] as Vector3,
        this.markerRot[i] as Quaternion,
        this.scale,
      );
      this.markers.setMatrixAt(i, this.matrix);
    }
    this.markers.instanceMatrix.needsUpdate = true;
  }
}
