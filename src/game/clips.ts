import type { GameConfig } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { ARENAS } from '../levels/arenas';
import { ClipRecorder, CLIP_SECONDS } from './clipTape';
import { saveClip, type ClipMeta } from './clipStore';
import type { ViewSession } from './viewSession';
import { t } from '../i18n/i18n';

/** px of the menu's preview picture. */
const THUMB_W = 320;
const THUMB_H = 180;

/** The map's name as the menus show it. */
export function mapNameOf(level: LevelDef): string {
  const arena = ARENAS.find((a) => a.level.id === level.id);
  if (arena) return arena.name;
  if (level.name) return level.name;
  return level.id === 'playground' ? 'Playground' : level.id;
}

/** The mode's name from the game's URL query. */
export function modeNameOf(level: LevelDef, query: URLSearchParams): string {
  const mode = query.get('mode');
  if (query.has('online')) return t('Online duel');
  if (mode === 'brawl') return 'Brawl';
  if (mode === 'tdm') return 'Team Deathmatch';
  if (level.duel) return t('Duel');
  if (level.course) return t('Parkour');
  if (level.aim) return t('Aim training');
  return t('Practice');
}

export interface ClipControl {
  /** After every sim tick. */
  record(): void;
  /** Every sound the game plays; `at`: placed in the world there. */
  noteSound(
    name: string,
    intensity: number,
    pan: number,
    x?: number,
    y?: number,
    z?: number,
    at?: boolean,
  ): void;
  /** K: keeps the last 30 s (the picture is taken after the next frame is drawn). */
  request(): void;
  /** Right after a frame was drawn to `canvas`: takes a waiting picture and saves. */
  afterRender(canvas: HTMLCanvasElement): void;
}

/**
 * Clips (v3 M29 playtest): the recorder runs all the time at almost no cost; K copies its
 * last 30 s, takes a small picture of the current frame and keeps both in the browser
 * (clipStore.ts). A toast says when it is saved.
 */
export function createClips(
  session: ViewSession,
  config: GameConfig,
  root: HTMLElement,
): ClipControl {
  const recorder = new ClipRecorder(session, config);
  const previous = session.onShot;
  session.onShot = (shot) => {
    previous?.(shot);
    recorder.noteShot(shot);
  };
  const toast = document.createElement('div');
  toast.className = 'clip-toast';
  root.appendChild(toast);
  let hideAt = 0;
  const say = (text: string, ok: boolean): void => {
    toast.textContent = text;
    toast.classList.toggle('bad', !ok);
    toast.classList.remove('show');
    void toast.offsetWidth;
    toast.classList.add('show');
    window.clearTimeout(hideAt);
    hideAt = window.setTimeout(() => toast.classList.remove('show'), 2200);
  };
  let pending: ReturnType<ClipRecorder['take']> = null;
  let busy = false;
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = THUMB_W;
  thumbCanvas.height = THUMB_H;

  return {
    record: () => recorder.record(),
    noteSound: (name, intensity, pan, x, y, z, at) =>
      recorder.noteSound(name, intensity, pan, x, y, z, at),
    request: () => {
      if (busy || pending) return;
      pending = recorder.take();
      if (!pending) say(t('Nothing to clip yet'), false);
    },
    afterRender: (canvas) => {
      const track = pending;
      if (!track) return;
      pending = null;
      busy = true;
      // The frame just drawn is still in the canvas: shrink it into the preview.
      const g = thumbCanvas.getContext('2d') as CanvasRenderingContext2D;
      const scale = Math.max(THUMB_W / canvas.width, THUMB_H / canvas.height);
      const w = canvas.width * scale;
      const h = canvas.height * scale;
      g.drawImage(canvas, (THUMB_W - w) / 2, (THUMB_H - h) / 2, w, h);
      const thumb = thumbCanvas.toDataURL('image/jpeg', 0.72);
      const query = new URLSearchParams(window.location.search);
      for (const key of ['test', 'flow', 'vote', 'quality']) query.delete(key);
      const modeName = modeNameOf(session.level, query);
      // Watching a clip never connects anywhere: it is played on the map alone.
      for (const key of ['online', 'invite', 'server', 'lag', 'jitter']) query.delete(key);
      const seconds = Math.round((track.time[track.frames - 1] as number) / 1000);
      const meta: ClipMeta = {
        id: `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
        createdAt: Date.now(),
        levelId: session.level.id,
        query: query.toString(),
        mapName: mapNameOf(session.level),
        modeName,
        seconds,
        thumb,
        pinned: false,
      };
      void saveClip(meta, track)
        .catch(() => false)
        .then((ok) => {
          busy = false;
          say(
            ok
              ? t('Clip saved · {n} s', { n: Math.min(seconds, CLIP_SECONDS) })
              : t('Clip not saved (storage off)'),
            ok,
          );
        });
    },
  };
}
