import { arenasFor } from '../../levels/arenas';
import type { LevelDef } from '../../sim/types';
import { PROTOCOL_VERSION, type ServerMsg } from '../protocol';
import { gameServerUrl } from './serverUrl';
import { t } from '../../i18n/i18n';

/** Discover a room's map before building its scene, without occupying a player seat. */
export function roomLevel(code: string): Promise<LevelDef> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(gameServerUrl());
    let settled = false;
    const finish = (level: LevelDef | null, message = t('Could not read the room map.')): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.close();
      if (level) resolve(level);
      else reject(new Error(message));
    };
    const timer = setTimeout(() => finish(null, t('The game server did not respond.')), 10000);
    socket.addEventListener('open', () =>
      socket.send(JSON.stringify({ t: 'inspect', v: PROTOCOL_VERSION, code })),
    );
    socket.addEventListener('message', (e) => {
      const msg = JSON.parse(String(e.data)) as ServerMsg;
      if (msg.t === 'error') finish(null, msg.message);
      if (msg.t === 'roomInfo')
        finish(arenasFor('duel').find((a) => a.level.id === msg.levelId)?.level ?? null);
    });
    socket.addEventListener('error', () => finish(null, t('Cannot reach the game server.')));
    socket.addEventListener('close', () => finish(null));
  });
}
