import { ARENAS, arenasFor, type ArenaInfo, type ArenaMode } from '../levels/arenas';
import { MOOD_COLORS } from './menuParts';

/** One choice of the vote: a map in a mode, or a random one. */
export interface VoteOption {
  level: string;
  mode: ArenaMode;
  random: boolean;
}

export const MODE_NAMES: Record<ArenaMode, string> = {
  duel: 'Duel',
  brawl: 'Brawl',
  tdm: 'Team Deathmatch',
};

/** s the "Next: ..." card shows before the next match loads. */
const NEXT_TIME = 3;

function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/**
 * The matches a vote can offer: the mode's maps, or in Quick Play every map in every mode
 * it is made for (v3 M29).
 */
export function playlist(mode: ArenaMode, quick: boolean): VoteOption[] {
  if (!quick) return arenasFor(mode).map((a) => ({ level: a.level.id, mode, random: false }));
  return ARENAS.flatMap((a) => a.modes.map((m) => ({ level: a.level.id, mode: m, random: false })));
}

/**
 * Two matches and Random, like CoD's vote. The match just played is offered only when
 * there is nothing else (Team Deathmatch has two maps so far).
 */
export function voteOptions(current: string, mode: ArenaMode, quick: boolean): VoteOption[] {
  const pool = playlist(mode, quick);
  const others = shuffled(pool.filter((o) => !(o.level === current && o.mode === mode)));
  const picks = others.slice(0, 2);
  if (picks.length < 2) picks.push({ level: current, mode, random: false });
  return [...picks, { level: '', mode, random: true }];
}

/** The match a won Random option stands for (any match of the playlist but the shown ones). */
export function resolveRandom(
  options: readonly VoteOption[],
  mode: ArenaMode,
  quick: boolean,
): VoteOption {
  const pool = playlist(mode, quick);
  const fresh = pool.filter((o) => !options.some((s) => s.level === o.level && s.mode === o.mode));
  const from = fresh.length > 0 ? fresh : pool;
  return from[Math.floor(Math.random() * from.length)] ?? (pool[0] as VoteOption);
}

function arena(level: string): ArenaInfo | undefined {
  return ARENAS.find((a) => a.level.id === level);
}

/**
 * The map vote after a match (v3 M29), like CoD's: two matches and Random as cards under
 * the result, a 15 s clock. The bots vote one by one in the first seconds (their votes
 * show as dots); the player clicks a card and may change its mind (no keys: duels use
 * 1-3 for the weapon pick). Most votes win, a tie is rolled; then "Next: ..." and `onPicked` loads it.
 */
export class MatchVote {
  readonly el: HTMLDivElement;
  private readonly votes: number[];
  private mine = -1;
  private readonly botAt: { at: number; pick: number }[] = [];
  private readonly startedAt = performance.now();
  private timer = 0;
  private decided = false;

  constructor(
    private readonly options: readonly VoteOption[],
    bots: number,
    private readonly seconds: number,
    private readonly onPicked: (option: VoteOption) => void,
    private readonly quick: boolean,
  ) {
    this.votes = options.map(() => 0);
    // Each bot votes once, at a random moment in the first two thirds, Random less often.
    for (let i = 0; i < bots; i++) {
      const r = Math.random();
      const pick = r < 0.42 ? 0 : r < 0.84 ? 1 : 2;
      this.botAt.push({ at: (0.08 + Math.random() * 0.6) * seconds, pick });
    }
    this.el = document.createElement('div');
    this.el.className = 'match-vote';
    this.el.innerHTML = `
      <div class="vote-head"><b>Vote for the next match</b><span class="vote-clock"></span></div>
      <div class="vote-cards">${options.map((o, i) => this.card(o, i)).join('')}</div>
      <i class="vote-bar"><i></i></i>`;
    this.el.addEventListener('click', (e) => {
      e.stopPropagation();
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-vote]');
      if (card) this.vote(Number(card.dataset.vote));
    });
    this.timer = window.setInterval(() => this.tick(), 100);
    this.tick();
  }

  /** Stops the vote (a rematch or the menu was chosen). */
  cancel(): void {
    window.clearInterval(this.timer);
    this.el.remove();
  }

  private card(o: VoteOption, i: number): string {
    if (o.random) {
      return `<button class="vote-card random" data-vote="${i}" style="--mood:#c9c2b2">
        <b>Random</b><small>${this.quick ? 'Any match' : 'Any map'}</small><span class="vote-dots"></span></button>`;
    }
    const a = arena(o.level);
    const mood = MOOD_COLORS[a?.mood ?? ''] ?? '#ffc94a';
    return `<button class="vote-card" data-vote="${i}" style="--mood:${mood}">
      <b>${a?.name ?? o.level}</b><small>${MODE_NAMES[o.mode]} · ${a?.size ?? ''} · ${a?.mood ?? ''}</small><span class="vote-dots"></span></button>`;
  }

  private vote(i: number): void {
    if (this.decided || i < 0 || i >= this.options.length) return;
    this.mine = i;
    this.render();
  }

  private tick(): void {
    const t = (performance.now() - this.startedAt) / 1000;
    for (const b of this.botAt) {
      if (b.at >= 0 && t >= b.at) {
        this.votes[b.pick] = (this.votes[b.pick] ?? 0) + 1;
        b.at = -1;
      }
    }
    const left = Math.max(0, this.seconds - t);
    (this.el.querySelector('.vote-clock') as HTMLElement).textContent = `${Math.ceil(left)}`;
    (this.el.querySelector('.vote-bar i') as HTMLElement).style.transform =
      `scaleX(${left / this.seconds})`;
    this.render();
    if (left <= 0 && !this.decided) this.decide();
  }

  private render(): void {
    this.el.querySelectorAll<HTMLElement>('[data-vote]').forEach((card) => {
      const i = Number(card.dataset.vote);
      const n = (this.votes[i] ?? 0) + (this.mine === i ? 1 : 0);
      card.classList.toggle('mine', this.mine === i);
      const dots = card.querySelector('.vote-dots') as HTMLElement;
      const html = '<i></i>'.repeat(n);
      if (dots.innerHTML !== html) dots.innerHTML = html;
    });
  }

  private decide(): void {
    this.decided = true;
    window.clearInterval(this.timer);
    const totals = this.votes.map((v, i) => v + (this.mine === i ? 1 : 0));
    const best = Math.max(...totals);
    const tied = totals.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0);
    const won = tied[Math.floor(Math.random() * tied.length)] ?? 0;
    let pick = this.options[won] as VoteOption;
    if (pick.random) pick = resolveRandom(this.options, pick.mode, this.quick);
    const a = arena(pick.level);
    this.el.querySelectorAll<HTMLElement>('[data-vote]').forEach((card) => {
      card.classList.toggle('won', Number(card.dataset.vote) === won);
    });
    const head = this.el.querySelector('.vote-head') as HTMLElement;
    head.innerHTML = `<b>Next: ${a?.name ?? pick.level} · ${MODE_NAMES[pick.mode]}</b><span class="vote-clock">…</span>`;
    head.classList.add('next');
    window.setTimeout(() => this.onPicked(pick), NEXT_TIME * 1000);
  }
}
