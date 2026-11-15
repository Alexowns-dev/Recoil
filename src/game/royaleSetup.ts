import type { Camera, Scene } from 'three';
import { botDifficulties, type BotLevel, type GameConfig } from '../sim/config';
import type { EntityState, LevelDef } from '../sim/types';
import { vec3 } from '../sim/vec';
import { RoyaleView } from '../render/royaleView';
import { BrawlHud, type BrawlNames } from '../ui/brawlHud';
import { EnemyBar } from '../ui/enemyBar';
import type { Hud } from '../ui/hud';
import { RoyaleHud } from '../ui/royaleHud';
import { RoyaleEnd } from '../ui/royaleEnd';
import { RoyaleMap } from '../ui/royaleMap';
import { RoyaleCamera } from './royaleCamera';
import type { GameAudio } from '../audio/gameAudio';
import type { BrawlScore } from './modes/brawl';
import { keyLabel } from '../input/bindings';
import { loadSettings } from './settings';
import { GUN_NAMES } from '../ui/weaponHud';
import { BRAWL_NAMES, BrawlMatch } from './brawlMatch';
import { royaleSkillOf } from '../bot/talent';
import { mapNameOf } from './clips';
import type { ModeSetup } from './modeSetup';
import { RoyaleMode } from './modes/royale';
import { loadProfile } from './profile';
import { MatchTally, recordMatch } from './stats';
import { addXp, XP } from './xp';
import { noteMatch } from './economy/rewards';
import { t } from '../i18n/i18n';

/** s the end card shows over the winner's orbit before the results. */
const END_CARD = 6;

/** Bots in a Battle Royale (the player makes 45). */
export const ROYALE_BOTS = 44;
const COLORS = [0xd8423f, 0x3f7fd8, 0x4caf50, 0x9b59d8, 0xe08a2e, 0x2ec4c4, 0xe05aa0, 0xd8c23f];
/** Health bars only over bots this close (30 bars over the whole island help nobody). */
const BAR_RANGE = 70;

function css(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

/**
 * Everything a Battle Royale needs around the match (v4 M34): the match itself (a Brawl
 * match with the Battle Royale rules), names and colors, the kill feed, the Battle Royale
 * HUD, loot cases and the zone wall in the world. Returns a ModeSetup like the other modes.
 */
export function createRoyaleSetup(
  level: LevelDef,
  config: GameConfig,
  scene: Scene,
  root: HTMLElement,
  hud: Hud,
  botLevel: BotLevel,
  audio: GameAudio,
): ModeSetup {
  const asked = Number(new URLSearchParams(window.location.search).get('bots'));
  const botCount = asked >= 1 && asked <= 60 ? Math.floor(asked) : ROYALE_BOTS;
  let royale: RoyaleMode | null = null;
  // `&seed=<n>` plays a given match again (tests, bug reports).
  const seed =
    Number(new URLSearchParams(window.location.search).get('seed')) || (Math.random() * 1e9) >>> 0;
  const skillOf = royaleSkillOf(botLevel, seed);
  const match = new BrawlMatch(
    level,
    config,
    // The full skill (v4 M37 playtest: "too easy"): a Battle Royale's fights are one against
    // one or two, not the crowd the Brawl's milder Insane is made for.
    botDifficulties[botLevel],
    botCount,
    seed,
    undefined,
    (arena, s) => {
      royale = new RoyaleMode(arena, s, config.rules);
      // The bots left play better as the field thins out (bots-tougher).
      royale.skillFor = skillOf;
      return royale;
    },
    // Each bot a little better or worse than the level (bots-tougher: "the last 2-3 should
    // mostly be the best").
    skillOf,
  );
  const mode = royale as unknown as RoyaleMode;
  // Tests (?test=1) reach the match itself, e.g. to lay loot in front of the camera.
  if (new URLSearchParams(location.search).has('test')) Object.assign(window, { __royale: mode });
  const session = match.session;
  const first = session.firstBot;
  const names: BrawlNames = {
    name: (e) =>
      e === 0 ? loadProfile().name : (BRAWL_NAMES[e - first] ?? `${t('Bot')} ${e - first + 1}`),
    color: (e) => (e === 0 ? '#ffc94a' : css(COLORS[(e - first) % COLORS.length] as number)),
  };
  root.classList.add('duel-mode', 'royale-mode');
  const feed = new BrawlHud(root, names, 1);
  const royaleHud = new RoyaleHud(root);
  const keys = loadSettings().bindings;
  royaleHud.useKey = keyLabel(keys.use[0] ?? 'KeyF');
  const label = (codes: readonly string[]): string => (codes[0] ? keyLabel(codes[0]) : '');
  royaleHud.vitals.itemKeys = [keys.bandage, keys.medkit, keys.shieldCell, keys.battery].map(label);
  royaleHud.vitals.healKey = label(keys.heal);
  royaleHud.vitals.shieldKey = label(keys.shieldUp);
  royaleHud.maxHp = config.weapon.maxHp;
  const view = new RoyaleView(scene, mode.loot, mode.zone);
  const end = new RoyaleEnd(root);
  // The map on M (v4 M37): toggled by its key, open or not the match goes on.
  const map = new RoyaleMap(root, level);
  const mapKeys = loadSettings().bindings.map;
  map.setKey(keyLabel(mapKeys[0] ?? 'KeyM'));
  window.addEventListener('keydown', (e) => {
    if (e.repeat || !mapKeys.includes(e.code) || concluded) return;
    map.toggle();
  });
  const cam = new RoyaleCamera(session, () => mode.fighters(session));
  /** The results are up (the match may go on behind them). */
  let concluded = false;
  let outAtTick = -1;
  let pickups = 0;
  const bars = Array.from({ length: botCount }, () => new EnemyBar(root));
  const figureColors = new Map<number, number>();
  for (let i = 0; i < botCount; i++)
    figureColors.set(first + i, COLORS[i % COLORS.length] as number);

  const setup: ModeSetup = {
    session,
    playMode: null,
    trialMode: null,
    trial: null,
    duel: null,
    aim: null,
    brawl: match,
    brawlNames: names,
    royale: mode,
    figureColors,
    step: (cmd) => match.tick(cmd),
    restart: () => {
      match.restart();
      feed.reset();
      cam.reset();
      end.hide();
      map.toggle(false);
      root.classList.remove('spectating', 'cinematic');
      concluded = false;
      outAtTick = -1;
      pickups = 0;
    },
    cameraOverride: (camera, now, dt, alpha) => cam.update(camera, now, dt, alpha),
    update: () => undefined,
    onPlayerFacing: null,
  };

  hud.showRingOuts(false);
  hud.showHp(true);
  const tally = new MatchTally();
  const marks: { x: number; z: number }[] = [];
  mode.onMilestone = (alive) => {
    const text =
      alive === 2
        ? t('Final two')
        : alive === 3
          ? t('Final three')
          : alive === 5
            ? t('Top five')
            : t('Ten left');
    if (session.player.alive) royaleHud.announce(text, 'plain', performance.now());
  };
  // Island life: what a secret did, when it was the player's doing (the bell, a hit on the
  // duck and the fox showing up speak for themselves).
  mode.secrets.onSecret = (kind, n) => {
    const now = performance.now();
    if (kind === 'bowl' && n < 3)
      royaleHud.announce(t('Fire bowl lit · {n}/3', { n }), 'plain', now);
    else if (kind === 'beacon')
      royaleHud.announce(t('The beacon burns · gold at Last Light'), 'gold', now);
    else if (kind === 'egg') royaleHud.announce(t('A golden egg!'), 'gold', now);
    else if (kind === 'foxChest') royaleHud.announce(t('The fox dug something up'), 'gold', now);
  };
  setup.dropMarks = () => {
    marks.length = 0;
    for (const item of mode.loot.items) if (item.drop && !item.taken) marks.push(item.pos);
    return marks;
  };
  mode.onSupplyStart = (entity, kind) => {
    if (entity === 0) audio.supplyStart(kind);
  };
  mode.onSupplyDone = (entity, kind) => {
    if (entity === 0) audio.supplyDone(kind);
  };
  mode.onSupplyRefused = (kind, pair, reason) => {
    royaleHud.vitals.refuse(kind, pair, reason, config.rules);
  };
  mode.onLoot = (entity, item) => {
    if (entity !== 0) return;
    pickups++;
    royaleHud.picked(item, performance.now());
  };
  /** XP, the stats and the results screen, once per match. */
  const conclude = (ranking: readonly BrawlScore[]): void => {
    if (concluded) return;
    concluded = true;
    end.hide();
    const place = ranking.findIndex((r) => r.entity === 0);
    addXp(XP.brawlPlayed + (XP.brawlPlace[place] ?? 0));
    noteMatch({ mode: 'royale', place });
    recordMatch(
      'brawl',
      mapNameOf(level),
      place === 0 ? 'win' : 'loss',
      tally,
      `${place + 1}. of ${ranking.length}`,
    );
    tally.reset();
    const show = (): void => setup.onBrawlFinish?.(ranking);
    if (setup.beforeFinish) setup.beforeFinish(show);
    else show();
  };
  // Spectating: Space or the arrows switch, Enter skips to the results.
  window.addEventListener('keydown', (e) => {
    if (concluded || !cam.spectating(performance.now())) return;
    if (e.code === 'Space' || e.code === 'ArrowRight') cam.cycle(1);
    else if (e.code === 'ArrowLeft') cam.cycle(-1);
    else if (e.code === 'Enter') conclude(mode.ranking());
  });
  mode.onScore = (killer, victim, reason) => {
    tally.note(killer, victim);
    const k = killer >= 0 ? (session.world.entities[killer] as EntityState) : null;
    feed.onScore(killer, victim, reason, t(GUN_NAMES[k?.weapon ?? 0] ?? ''));
    setup.onBrawlScore?.(killer, victim, reason);
    if (killer >= 0) setup.onKill?.(killer, victim);
    if (victim === 0) {
      outAtTick = session.world.tick;
      cam.playerOut(killer, performance.now());
    }
  };
  // The end (v4 M36): the camera circles the winner under the end card, then the results.
  mode.onFinish = (ranking) => {
    if (concluded) return;
    const winner = ranking[0]?.entity ?? 0;
    const won = winner === 0;
    const place = ranking.findIndex((r) => r.entity === 0) + 1;
    cam.crown(winner, performance.now());
    root.classList.add('cinematic');
    end.show({
      won,
      place,
      of: ranking.length,
      kills: mode.scoreOf(0)?.kills ?? 0,
      seconds: ((outAtTick >= 0 ? outAtTick : session.world.tick) - startTick) / 60,
      pickups,
      winnerName: names.name(winner),
      winnerColor: names.color(winner),
    });
    if (won) audio.victory();
    window.setTimeout(() => conclude(ranking), END_CARD * 1000);
  };
  const startTick = session.world.tick;

  const pos = vec3();
  let ranking = mode.ranking();
  let rankedAt = -1;
  setup.update = (alpha: number, camera: Camera) => {
    const player = session.player;
    if (rankedAt !== mode.version) {
      rankedAt = mode.version;
      ranking = mode.ranking();
    }
    const now = performance.now();
    feed.update(ranking, 0, true);
    // Spectating: who, and a class that hides the death card meanwhile.
    const watching = !concluded && cam.spectating(now) && cam.target > 0;
    root.classList.toggle('spectating', watching);
    if (watching) {
      end.watching(
        names.name(cam.target),
        names.color(cam.target),
        mode.scoreOf(cam.target)?.kills ?? 0,
        mode.place[0] ?? 0,
      );
    } else end.watching(null, '', 0, 0);
    royaleHud.update(mode, player, session.world.tick, now);
    map.update(mode, player, camera.rotation.y, now);
    view.update(now / 1000, session.world.tick, camera.position);
    hud.setHp(player.hp, config.weapon.maxHp);
    hud.setShield(player.alive && player.invulnerable);
    for (let i = 0; i < botCount; i++) {
      const e = first + i;
      const bot = session.world.entities[e] as EntityState;
      session.interpolatedPosition(e, alpha, pos);
      const near = Math.hypot(pos.x - player.pos.x, pos.z - player.pos.z) < BAR_RANGE;
      (bars[i] as EnemyBar).update(
        bot.alive && near,
        pos,
        config.body.height,
        bot.hp,
        config.weapon.maxHp,
        camera,
        level.boxes,
      );
    }
  };
  return setup;
}
