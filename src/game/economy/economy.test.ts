import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WeaponId } from '../../sim/config';
import { PATTERNS } from '../../render/skinPatterns';
import { GUN_SKINS, gunKey, ROBOT_FINISHES, robotKey } from './catalog';
import { ECONOMY, RARITIES } from './config';
import { ALL_CONTRACTS, stepGiving } from './contracts';
import { emptyContracts, sanitizeContracts, settle } from './contractProgress';
import {
  emptyLoadout,
  equipGunSkin,
  equippedSkin,
  loadLoadout,
  migrateLoadout,
  sanitizeLoadout,
} from './loadout';
import {
  matchBolts,
  noteAimRound,
  noteKill,
  noteMatch,
  noteTrial,
  setRewardClock,
  setRewardMode,
  welcome,
} from './rewards';
import { buy, dailyShop, hashString, msToNextDay, offerOwned, previousDay } from './shop';
import { dayKey } from './store';
import { credit, debit, emptyWallet, loadWallet, sanitizeWallet, updateWallet } from './wallet';
import { loadContracts } from './contractProgress';

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
    get length() {
      return store.size;
    },
    key: (i: number) => [...store.keys()][i] ?? null,
  });
  setRewardClock(() => new Date(2026, 10, 15, 12).getTime());
  setRewardMode(null);
});

const kill = (gun: WeaponId, over: Partial<Parameters<typeof noteKill>[0]> = {}): void =>
  noteKill({ gun, head: false, distance: 10, air: false, behind: false, ...over });

describe('catalog (locker milestone)', () => {
  it('has unique ids, known patterns and the old twelve skins', () => {
    expect(new Set(GUN_SKINS.map((s) => s.id)).size).toBe(GUN_SKINS.length);
    expect(new Set(ROBOT_FINISHES.map((s) => s.id)).size).toBe(ROBOT_FINISHES.length);
    for (const s of GUN_SKINS) expect(PATTERNS).toContain(s.pattern);
    for (const id of [
      'sandstone',
      'carbon',
      'arctic',
      'toxic',
      'oni',
      'circuit',
      'neon',
      'phantom',
      'prime',
      'solar',
      'dragonfire',
      'ascendant',
    ]) {
      expect(GUN_SKINS.some((s) => s.id === id)).toBe(true);
    }
    for (const r of RARITIES) {
      expect(GUN_SKINS.filter((s) => s.source === 'shop' && s.rarity === r).length).toBeGreaterThan(
        3,
      );
    }
  });

  it('gives every contract skin by exactly one contract step of its own gun', () => {
    for (const s of GUN_SKINS.filter((x) => x.source === 'contract')) {
      const giver = stepGiving(s.id);
      expect(giver?.line.gun).toBe(s.only);
    }
    for (const f of ROBOT_FINISHES.filter((x) => x.source === 'contract')) {
      expect(stepGiving(f.id)).not.toBeNull();
    }
    const ids = ALL_CONTRACTS.flatMap((l) => l.steps.map((s) => s.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('wallet', () => {
  it('earns, refuses purchases it cannot cover and survives junk', () => {
    const w = emptyWallet();
    credit(w, 100, 'Duel', 1);
    expect(debit(w, 300, 'x', 2)).toBe(false);
    expect(w.balance).toBe(100);
    expect(debit(w, 60, 'x', 3)).toBe(true);
    expect([w.balance, w.earned, w.spent]).toEqual([40, 100, 60]);
    expect(sanitizeWallet({ balance: -5, ledger: [{ amount: 'x' }, 3] })).toEqual(emptyWallet());
  });

  it('merges kills of the same match into one ledger line', () => {
    const w = emptyWallet();
    credit(w, 5, 'Kills', 1000);
    credit(w, 8, 'Kills', 2000);
    expect(w.ledger).toEqual([{ at: 2000, amount: 13, reason: 'Kills' }]);
  });

  it('pays the welcome credit once, more for players from before', () => {
    welcome(10);
    welcome(10);
    expect(loadWallet().balance).toBe(ECONOMY.welcome + 10 * ECONOMY.welcomePerLevel);
  });
});

describe('loadout', () => {
  it('carries old unlocks over to every gun and wears the old skin on all four', () => {
    const l = migrateLoadout(['oni', 'ascendant'], 'oni');
    expect(l.owned).toContain(gunKey('oni', WeaponId.knife));
    expect(l.owned).toContain(gunKey('ascendant', WeaponId.sniper));
    expect(l.guns).toEqual(['oni', 'oni', 'oni', 'oni']);
    expect(migrateLoadout([], 'oni').guns[0]).toBe('sandstone');
  });

  it('equips per gun, only what is owned and fits', () => {
    const l = emptyLoadout();
    expect(equipGunSkin(l, WeaponId.smg, 'lava')).toBe(false);
    l.owned.push(gunKey('lava', WeaponId.smg));
    expect(equipGunSkin(l, WeaponId.smg, 'lava')).toBe(true);
    expect(equipGunSkin(l, WeaponId.pistol, 'lava')).toBe(false);
    expect(equippedSkin(l, WeaponId.smg).id).toBe('lava');
    expect(equippedSkin(l, WeaponId.pistol).id).toBe('sandstone');
    l.owned.push(gunKey('kickback', WeaponId.smg));
    expect(equipGunSkin(l, WeaponId.smg, 'kickback')).toBe(false);
    expect(sanitizeLoadout({ guns: [1, 'carbon'] }).guns).toEqual([
      'sandstone',
      'carbon',
      'sandstone',
      'sandstone',
    ]);
  });

  it('migrates on first load and is stored after it', () => {
    expect(loadLoadout().guns[0]).toBe('sandstone');
    expect(store.has('kickflip.locker.v1')).toBe(true);
  });
});

describe('daily shop', () => {
  it('is the same for a date and changes from day to day', () => {
    expect(dailyShop('2026-11-15')).toEqual(dailyShop('2026-11-15'));
    expect(dailyShop('2026-11-15')).not.toEqual(dailyShop('2026-11-16'));
    expect(previousDay('2026-03-01')).toBe('2026-02-28');
    expect(hashString('a')).not.toBe(hashString('b'));
  });

  it('keeps its odds over ten years: legendaries only featured, no repeats in a day', () => {
    const counts = { legendary: 0, epic: 0, rare: 0, common: 0 };
    let regularLegendary = 0;
    let repeats = 0;
    let yesterday = '';
    const days = 3650;
    const start = new Date(Date.UTC(2026, 0, 1));
    for (let i = 0; i < days; i++) {
      const day = new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10);
      const shop = dailyShop(day);
      counts[shop.featured.rarity]++;
      const skins = [shop.featured, ...shop.offers].flatMap((o) =>
        o.kind === 'gun' ? [o.skin] : [],
      );
      expect(new Set(skins).size).toBe(skins.length);
      for (const o of shop.offers)
        if (o.kind === 'gun' && o.rarity === 'legendary') regularLegendary++;
      if (shop.featured.kind === 'gun' && shop.featured.skin === yesterday) repeats++;
      yesterday = shop.featured.kind === 'gun' ? shop.featured.skin : '';
      expect(shop.offers.filter((o) => o.kind === 'robot')).toHaveLength(1);
      for (const o of [shop.featured, ...shop.offers]) {
        if (o.kind === 'gun') expect(GUN_SKINS.find((s) => s.id === o.skin)?.source).toBe('shop');
      }
    }
    expect(regularLegendary).toBe(0);
    expect(repeats).toBe(0);
    expect(counts.legendary / days).toBeGreaterThan(0.21);
    expect(counts.legendary / days).toBeLessThan(0.29);
    expect(counts.epic / days).toBeGreaterThan(0.55);
  });

  it("sells today's offers for Bolts, once", () => {
    const day = '2026-11-15';
    const offer = dailyShop(day).offers[0]!;
    expect(buy(offer, day, 1)).toBe('poor');
    updateWallet((w) => credit(w, 5000, 'test', 1));
    expect(buy(offer, day, 2)).toBe('bought');
    expect(offerOwned(offer)).toBe(true);
    expect(buy(offer, day, 3)).toBe('owned');
    expect(loadWallet().balance).toBe(5000 - offer.price);
    expect(buy(dailyShop('2026-11-20').featured, day, 4)).not.toBe('bought');
  });

  it('turns over at local midnight', () => {
    expect(msToNextDay(new Date(2026, 10, 15, 23, 59, 0))).toBe(60000);
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('rewards and contracts', () => {
  it('pays matches by mode and place', () => {
    expect(matchBolts({ mode: 'duel', won: true, botLevel: 'hard' })).toBe(20 + 45);
    expect(matchBolts({ mode: 'brawl', place: 1 })).toBe(20 + 30);
    expect(matchBolts({ mode: 'royale', place: 0 })).toBe(20 + 150);
    expect(matchBolts({ mode: 'royale', place: 6 })).toBe(20 + 40);
    expect(matchBolts({ mode: 'royale', place: 20 })).toBe(20);
    expect(matchBolts({ mode: 'online', won: true, vsHuman: true })).toBe(90);
  });

  it('counts kills only in fight modes and pays the first win of the day once', () => {
    kill(WeaponId.pistol);
    expect(loadWallet().balance).toBe(0);
    setRewardMode('duel');
    kill(WeaponId.pistol, { head: true });
    expect(loadWallet().balance).toBe(8);
    noteMatch({ mode: 'duel', won: true, botLevel: 'easy' });
    noteMatch({ mode: 'duel', won: true, botLevel: 'easy' });
    expect(loadWallet().balance).toBe(8 + 2 * 30 + ECONOMY.firstWinOfDay);
  });

  it('pays a contract step once and in order, and gives its skin', () => {
    setRewardMode('royale');
    for (let i = 0; i < 3; i++) kill(WeaponId.sniper, { air: true });
    // Air kills are counted, but step 4 waits for steps 1-3.
    expect(loadContracts().claimed).toEqual([]);
    for (let i = 0; i < 10; i++) kill(WeaponId.sniper, { distance: 60, head: true });
    expect(loadContracts().claimed).toEqual(['sniper-1', 'sniper-2', 'sniper-3', 'sniper-4']);
    expect(loadLoadout().owned).toContain(gunKey('deadeye', WeaponId.sniper));
    const before = loadWallet().balance;
    kill(WeaponId.sniper);
    expect(loadWallet().balance).toBe(before + ECONOMY.kill);
  });

  it('knows per-match goals: knife double, SMG in one life, pistol placing', () => {
    setRewardMode('royale');
    kill(WeaponId.knife);
    kill(WeaponId.knife);
    expect(loadContracts().counters.knife2).toBe(1);
    for (let i = 0; i < 3; i++) kill(WeaponId.pistol);
    noteMatch({ mode: 'royale', place: 4 });
    expect(loadContracts().counters.pistolPlace).toBe(1);
    expect(loadContracts().counters['royale.top10']).toBe(1);
    setRewardMode('tdm');
    for (let i = 0; i < 8; i++) kill(WeaponId.smg);
    expect(loadContracts().counters['life3.2']).toBe(1);
    noteMatch({ mode: 'tdm', won: true });
    expect(loadContracts().counters.tdmSmg8).toBe(1);
  });

  it('caps time trial and aim earnings per day; medal Bolts once per kind', () => {
    noteTrial('course-1', 'gold');
    noteTrial('course-1', 'gold');
    const medals = ECONOMY.medal.bronze! + ECONOMY.medal.silver! + ECONOMY.medal.gold!;
    expect(loadWallet().balance).toBe(2 * ECONOMY.trialFinish + medals);
    for (let i = 0; i < 30; i++) noteAimRound();
    expect(loadWallet().aimRounds).toBe(ECONOMY.aimRoundsPerDay);
  });

  it('reads counters that older records already know', () => {
    const s = emptyContracts();
    const done = settle(s, { 'duel.hard': 2, 'duel.insane': 1 });
    expect(done.map((d) => d.step.id)).toEqual(['duel-1', 'duel-2']);
    expect(sanitizeContracts({ counters: { a: 2, b: 'x' }, claimed: ['x', 'x'] })).toEqual({
      counters: { a: 2 },
      claimed: ['x'],
      medals: {},
    });
    expect(robotKey('victor')).toBe('robot:victor');
  });
});
