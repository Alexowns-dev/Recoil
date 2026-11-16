import './style.css';
import './ui/menuTheme.css';
import { startApp } from './game/app';
import { startFriends } from './game/friendsPresence';
import { isTestMode } from './game/testHook';
import { levelById } from './levels';
import { startMainMenu } from './ui/mainMenu';
import { OnlineHud } from './ui/onlineHud';
import { blockMouseNavigation } from './input/mouseNav';
import { activeStyle, useLevelTheme } from './render/style';
import { arrival } from './levels/places';
import { prebakeChunks } from './render/chunks';
import { prebakeLevel, restoreBake } from './render/prebake';
import { gfxMode } from './render/gfxMode';
import { prepareSurfaces } from './render/surfacePrep';
import { prepareGroundSurfaces } from './render/groundSurfaces';
import { QUALITY } from './render/quality';
import { pickQuality } from './game/graphics';
import { loadSettings } from './game/settings';
import { bootDone, bootProgress, bootTitle } from './ui/boot';
import { royaleTips, showTips, tipsWanted } from './ui/royaleTips';
import { defaultConfig } from './sim/config';
import { startSoundTest } from './ui/soundTest';
import { ARENAS } from './levels/arenas';
import { roomLevel } from './net/client/roomLevel';
import type { LevelDef } from './sim/types';
import { loadClip } from './game/clipStore';
import type { LoadedClip } from './game/clipViewer';
import { t } from './i18n/i18n';

const root = document.getElementById('app');
if (!root) throw new Error('#app element missing');
document.documentElement.style.setProperty('--accent', activeStyle().accent);
// Styles the menus and HUD per look (Sky Isles theme in style.css).
document.documentElement.dataset.look = activeStyle().id;
document.documentElement.style.setProperty('--opponent', activeStyle().opponentText);
const params = new URLSearchParams(window.location.search);
const levelParam = params.get('level');
const online = params.get('online');
// Side mouse buttons may be bound to actions: they never page back or forward (v3 M29).
blockMouseNavigation();
/**
 * The light bake before the game (v3 M29 playtest: "Play takes a while"): from the browser
 * storage when an earlier visit or the menu kept it, else in the worker while the loading
 * screen moves (the page stays responsive), instead of 2-4 s frozen on the main thread.
 */
async function play(level: LevelDef, clip: LoadedClip | null = null): Promise<void> {
  useLevelTheme(level);
  bootTitle(ARENAS.find((a) => a.level.id === level.id)?.name ?? level.name ?? '');
  // Battle Royale: the keys that matter, to read while the island loads (HUD milestone).
  // Tests see them only when they ask (`&tips=1`).
  const boot = document.getElementById('boot');
  const tipsAsked = !isTestMode() || params.get('tips') === '1';
  if (boot && params.get('mode') === 'royale' && tipsAsked && tipsWanted()) {
    showTips(boot, royaleTips(loadSettings().bindings, defaultConfig.rules));
  }
  const quality = QUALITY[pickQuality(loadSettings().quality, isTestMode())];
  const texel = quality.lightTexel;
  bootProgress(0.2, t('Loading map'));
  // Surfaces and light at the same time, each off the main thread.
  const surfaces = Promise.all([
    prepareSurfaces(quality.textureSize, level.theme ?? 'noon'),
    // The island's own ground layers with the new graphics (not on Low).
    level.ground && gfxMode() === 'next' && !quality.lite
      ? prepareGroundSurfaces(quality.anisotropy)
      : null,
  ]).then(() => bootProgress(0.6));
  const light = level.chunk
    ? prebakeChunks(level, texel, (share) =>
        bootProgress(0.3 + share * 0.45, t('Baking light (first time only)')),
      )
    : restoreBake(level, texel).then(async (had) => {
        if (had) return;
        bootProgress(0.3, t('Baking light (first time only)'));
        await prebakeLevel(level, texel);
      });
  await Promise.all([surfaces, light]);
  bootProgress(0.8, t('Building scene'));
  // One frame for the bar to show its state before the build blocks.
  // (A hidden tab runs no frames: the timeout keeps it from waiting forever.)
  await new Promise((resolve) => {
    requestAnimationFrame(resolve);
    setTimeout(resolve, 50);
  });
  startApp(root as HTMLElement, level, null, clip);
}

// Friends see you as busy during any match (the menu starts its own connection).
if (online || levelParam !== null || params.get('clip')) startFriends('busy');

// ?online=create or ?online=<code>: online duel. No level chosen: main menu.
// Test mode always starts a level (default: playground).
if (params.get('lookdev')) {
  // Graphics test scene (glTF/PBR lookdev), loaded only on this URL: not part of any mode.
  bootDone();
  void import('./lookdev/main').then((m) => m.startLookdev(root));
} else if (params.get('cover')) {
  // Website cover pictures (`npm run covers`), loaded only on this URL: not part of any mode.
  bootDone();
  void import('./cover/main').then((m) => m.startCover(root, params.get('cover') ?? ''));
} else if (params.get('sounds')) {
  bootDone();
  startSoundTest(root);
} else if (online) {
  // Online starts at once, as before: waiting for the workers first made both clients'
  // inputs reach the server too late in the two-browser e2e (cause not found yet).
  const selected = ARENAS.find((a) => a.level.id === levelParam)?.level ?? levelById('duel-1');
  if (!/^\d{6}$/.test(online)) {
    useLevelTheme(selected);
    startApp(root, selected, online);
  } else
    void roomLevel(online)
      .then((level) => {
        useLevelTheme(level);
        startApp(root, level, online);
      })
      .catch((error: unknown) => {
        bootDone();
        new OnlineHud(root).setStatus({
          kind: 'error',
          title: t('Unable to join this duel'),
          detail: error instanceof Error ? error.message : t('Unable to join the room.'),
        });
      });
} else if (levelParam === null && !isTestMode()) {
  // The menu paints the same surfaces for its arena backdrop: ready (or kept) first.
  const size = QUALITY[pickQuality(loadSettings().quality, false)].textureSize;
  void prepareSurfaces(size).then(() => startMainMenu(root));
} else if (params.get('clip')) {
  // A saved clip (v3 M29): its map built as for the match, then the clip plays on it.
  void loadClip(params.get('clip') as string).then((clip) => {
    if (clip) void play(levelById(clip.meta.levelId), clip);
    else window.location.href = '?menu=clips';
  });
} else {
  const level = levelById(levelParam);
  // `&at=<place>` starts at a named place of a big map (v4 M33: looking around the island).
  const at = arrival(level, params.get('at') ?? '');
  if (at) Object.assign(level.spawn, at);
  void play(level);
}
