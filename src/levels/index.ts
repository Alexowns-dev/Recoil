import { aimRange } from './aimRange';
import type { LevelDef } from '../sim/types';
import { course1 } from './course1';
import { duel1 } from './duel1';
import { duel2 } from './duel2';
import { duel3 } from './duel3';
import { foundry } from './foundry';
import { freighter } from './freighter';
import { hollowFarm } from './hollowFarm';
import { skylineHotel } from './skylineHotel';
import { playground } from './playground';
import { rooftops } from './rooftops';
import { royale } from './royale';
import { spireRun } from './spireRun';
import { testRoom } from './testRoom';

/** All levels by id. Selected with `?level=<id>` until the menu exists (M6). */
export const levels: Readonly<Record<string, LevelDef>> = {
  [playground.id]: playground,
  [course1.id]: course1,
  [spireRun.id]: spireRun,
  [rooftops.id]: rooftops,
  [duel1.id]: duel1,
  [duel2.id]: duel2,
  [duel3.id]: duel3,
  [foundry.id]: foundry,
  [freighter.id]: freighter,
  [hollowFarm.id]: hollowFarm,
  [skylineHotel.id]: skylineHotel,
  [testRoom.id]: testRoom,
  [aimRange.id]: aimRange,
};
// The island is big: it builds itself the first time somebody asks for it.
Object.defineProperty(levels, 'royale', { enumerable: true, get: royale });

export const DEFAULT_LEVEL_ID = playground.id;

export function levelById(id: string | null): LevelDef {
  return (id !== null ? levels[id] : undefined) ?? (levels[DEFAULT_LEVEL_ID] as LevelDef);
}
