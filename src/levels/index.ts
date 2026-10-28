import type { LevelDef } from '../sim/types';
import { playground } from './playground';
import { testRoom } from './testRoom';

/** All levels by id. Selected with `?level=<id>` until the menu exists (M6). */
export const levels: Readonly<Record<string, LevelDef>> = {
  [playground.id]: playground,
  [testRoom.id]: testRoom,
};

export const DEFAULT_LEVEL_ID = playground.id;

export function levelById(id: string | null): LevelDef {
  return (id !== null ? levels[id] : undefined) ?? (levels[DEFAULT_LEVEL_ID] as LevelDef);
}
