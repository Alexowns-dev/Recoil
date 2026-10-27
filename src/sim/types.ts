export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type Material = 'floor' | 'wall' | 'platform';

/** Axis-aligned box, the only level geometry primitive. */
export interface Box {
  min: Vec3;
  max: Vec3;
  material: Material;
}

export interface LevelDef {
  id: string;
  version: number;
  boxes: readonly Box[];
  /** Feet position of the player at spawn. */
  spawn: Vec3;
  /** Radians, 0 looks along -Z. */
  spawnYaw: number;
  killY: number;
}
