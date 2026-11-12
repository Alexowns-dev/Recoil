import type { ArenaMode } from '../levels/arenas';
import { MatchVote, voteOptions, type VoteOption } from '../ui/matchVote';

/** s of the map vote (CoD uses about this). */
const VOTE_SECONDS = 15;

export interface NextMatch {
  /** After the result screen is up: the vote below it (if this match has one). */
  start(): void;
  /** A rematch or the menu: no vote any more. */
  cancel(): void;
}

/**
 * The way to the next match (v3 M29): after a Brawl or a Team Deathmatch a map vote under
 * the result; the winner loads with the same difficulty (duels keep their rematch). `?vote=<s>` shortens the vote (tests).
 */
export function createNextMatch(
  root: HTMLElement,
  levelId: string,
  mode: ArenaMode | null,
  bots: number,
): NextMatch {
  const params = new URLSearchParams(window.location.search);
  const seconds = Number(params.get('vote')) || VOTE_SECONDS;
  // A Battle Royale has its one island: Rematch, no vote over Brawl maps (v4 M37 playtest).
  const wanted = (mode === 'brawl' || mode === 'tdm') && params.get('mode') !== 'royale';
  let vote: MatchVote | null = null;

  const go = (o: VoteOption): void => {
    const next = new URLSearchParams();
    next.set('level', o.level);
    if (o.mode !== 'duel') next.set('mode', o.mode);
    next.set('bot', params.get('bot') ?? 'medium');
    // Tests keep their switches.
    for (const key of ['test', 'flow', 'vote']) {
      const v = params.get(key);
      if (v !== null) next.set(key, v);
    }
    window.location.href = `?${next.toString()}`;
  };

  return {
    start() {
      if (!wanted || mode === null) return;
      vote?.cancel();
      const panel = root.querySelector<HTMLElement>('.duel-flow .flow-panel.result');
      if (!panel) return;
      vote = new MatchVote(voteOptions(levelId, mode), bots, seconds, go);
      const actions = panel.querySelector('.flow-actions');
      if (actions) actions.before(vote.el);
      else panel.appendChild(vote.el);
    },
    cancel() {
      vote?.cancel();
      vote = null;
    },
  };
}
