import { expect, it } from 'vitest';
import { testRoom } from '../levels/testRoom';
import { buildScenery } from './scenery';
import { STYLES } from './style';

it('a flat window produces exactly one quad, not coincident front and rear faces', () => {
  for (const axis of ['x', 'y', 'z'] as const) {
    const max = { x: 2, y: 2, z: 2 };
    max[axis] = 0;
    const meshes = buildScenery(
      { ...testRoom, scenery: [{ kind: 'slab', min: { x: 0, y: 0, z: 0 }, max, color: 0xffffff }] },
      STYLES.isles,
      { near: 40, far: 140 },
    );
    expect(meshes).toHaveLength(1);
    expect(meshes[0]!.geometry.getAttribute('position').count).toBe(6);
    for (const mesh of meshes) mesh.geometry.dispose();
  }
});
