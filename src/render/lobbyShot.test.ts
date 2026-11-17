import { describe, expect, it } from 'vitest';
import { ARENAS } from '../levels/arenas';
import { skyLobby } from '../levels/royale/skyLobby';
import { checkLobbyShot, findLobbyShot } from './lobbyShot';
import { LOBBY_SHOTS } from './lobbyShots';

describe('lobby shots', () => {
  it('every arena has a stored shot that is clean on the arena as it is now', () => {
    for (const a of [...ARENAS, { level: skyLobby() }]) {
      const shot = LOBBY_SHOTS[a.level.id];
      expect(shot, `${a.level.id}: run npm run lobbyshots`).toBeDefined();
      expect(checkLobbyShot(a.level, shot as NonNullable<typeof shot>), a.level.id).toBeNull();
    }
  });

  it('the finder is deterministic and matches the table', () => {
    const a = ARENAS[0] as (typeof ARENAS)[number];
    const found = findLobbyShot(a.level);
    const stored = LOBBY_SHOTS[a.level.id];
    for (const k of ['x', 'y', 'z', 'angle'] as const)
      expect(found?.[k]).toBeCloseTo(stored?.[k] ?? NaN, 2);
  });

  it('rejects a shot with the camera inside a wall', () => {
    const a = ARENAS[0] as (typeof ARENAS)[number];
    const shot = LOBBY_SHOTS[a.level.id] as NonNullable<(typeof LOBBY_SHOTS)[string]>;
    const fault = checkLobbyShot(
      {
        ...a.level,
        boxes: [
          ...a.level.boxes,
          {
            min: { x: -500, y: -1, z: -500 },
            max: { x: 500, y: 0.5, z: 500 },
            material: a.level.boxes[0]!.material,
          },
        ],
      },
      shot,
    );
    expect(fault).not.toBeNull();
  });
});
