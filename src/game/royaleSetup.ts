import type { Camera, Scene } from 'three';
import { botDifficulties, brawlInsane, type BotLevel, type GameConfig } from '../sim/config';
import type { EntityState, LevelDef } from '../sim/types';
import { vec3 } from '../sim/vec';
import { RoyaleView } from '../render/royaleView';
import { BrawlHud, type BrawlNames } from '../ui/brawlHud';
import { EnemyBar } from '../ui/enemyBar';
import type { Hud } from '../ui/hud';
import { RoyaleHud } from '../ui/royaleHud';
import { keyLabel } from '../input/bindings';
import { loadSettings } from './settings';
import { GUN_NAMES } from '../ui/weaponHud';
import { BRAWL_NAMES, BrawlMatch } from './brawlMatch';
import { mapNameOf } from './clips';
import type { ModeSetup } from './modeSetup';
import { RoyaleMode } from './modes/royale';
import { loadProfile } from './profile';
import { MatchTally, recordMatch } from './stats';
import { addXp, XP } from './xp';

/** Bots in a Battle Royale (the player makes 31). */
export const ROYALE_BOTS = 30;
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
): ModeSetup {
  const asked = Number(new URLSearchParams(window.location.search).get('bots'));
  const botCount = asked >= 1 && asked <= 40 ? Math.floor(asked) : ROYALE_BOTS;
  let royale: RoyaleMode | null = null;
  const match = new BrawlMatch(
    level,
    config,
    botLevel === 'insane' ? brawlInsane : botDifficulties[botLevel],
    botCount,
    (Math.random() * 1e9) >>> 0,
    undefined,
    (arena, seed) => (royale = new RoyaleMode(arena, seed, config.rules)),
  );
  const mode = royale as unknown as RoyaleMode;
  const session = match.session;
  const first = session.firstBot;
  const names: BrawlNames = {
    name: (e) =>
      e === 0 ? loadProfile().name : (BRAWL_NAMES[e - first] ?? `Bot ${e - first + 1}`),
    color: (e) => (e === 0 ? '#ffc94a' : css(COLORS[(e - first) % COLORS.length] as number)),
  };
  root.classList.add('duel-mode', 'royale-mode');
  const feed = new BrawlHud(root, names, 1);
  const royaleHud = new RoyaleHud(root);
  royaleHud.useKey = keyLabel(loadSettings().bindings.use[0] ?? 'KeyF');
  const view = new RoyaleView(scene, mode.loot, mode.zone);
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
    },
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
        ? 'Final two'
        : alive === 3
          ? 'Final three'
          : alive === 5
            ? 'Top five'
            : 'Ten left';
    if (session.player.alive) royaleHud.announce(text, 'plain', performance.now());
  };
  setup.dropMarks = () => {
    marks.length = 0;
    for (const item of mode.loot.items) if (item.drop && !item.taken) marks.push(item.pos);
    return marks;
  };
  mode.onLoot = (entity, item) => {
    if (entity === 0) royaleHud.picked(item, performance.now());
  };
  mode.onScore = (killer, victim, reason) => {
    tally.note(killer, victim);
    const k = killer >= 0 ? (session.world.entities[killer] as EntityState) : null;
    feed.onScore(killer, victim, reason, GUN_NAMES[k?.weapon ?? 0] ?? '');
    setup.onBrawlScore?.(killer, victim, reason);
    if (killer >= 0) setup.onKill?.(killer, victim);
  };
  mode.onFinish = (ranking) => {
    const place = ranking.findIndex((r) => r.entity === 0);
    addXp(XP.brawlPlayed + (XP.brawlPlace[place] ?? 0));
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
    royaleHud.update(mode, player, session.world.tick, now);
    view.update(now / 1000, session.world.tick);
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
