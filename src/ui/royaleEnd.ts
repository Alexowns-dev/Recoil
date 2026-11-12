/** Facts for the end card of a Battle Royale (v4 M36). */
export interface RoyaleEndFacts {
  won: boolean;
  place: number;
  of: number;
  kills: number;
  /** s survived (until the end, or until out). */
  seconds: number;
  pickups: number;
  winnerName: string;
  winnerColor: string;
}

/**
 * The end of a Battle Royale (v4 M36): over the camera circling the winner, a big title
 * (your win in gold with confetti, or who won), your place and a few numbers, and a line
 * that the results follow. Spectating: who you watch and how to switch.
 */
export class RoyaleEnd {
  private readonly root: HTMLDivElement;
  private readonly spectate: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'royale-end';
    this.root.hidden = true;
    this.spectate = document.createElement('div');
    this.spectate.className = 'royale-spectate';
    this.spectate.hidden = true;
    parent.append(this.root, this.spectate);
  }

  /** Spectating `name` (null: not spectating). */
  watching(name: string | null, color: string, kills: number, place: number): void {
    if (name === null) {
      this.spectate.hidden = true;
      return;
    }
    const html = `<small>You placed #${place} · spectating</small><b style="color:${color}">${name}</b><span>${kills} kills</span><em><kbd>Space</kbd> next · <kbd>Enter</kbd> results</em>`;
    if (this.spectate.innerHTML !== html) this.spectate.innerHTML = html;
    this.spectate.hidden = false;
  }

  show(f: RoyaleEndFacts): void {
    this.spectate.hidden = true;
    const time = `${Math.floor(f.seconds / 60)}:${String(Math.floor(f.seconds % 60)).padStart(2, '0')}`;
    const confetti = f.won
      ? Array.from({ length: 48 }, (_, i) => {
          const left = (i * 37) % 100;
          const delay = ((i * 13) % 20) / 10;
          const hue = [45, 200, 340, 120, 280][i % 5];
          return `<i style="left:${left}%;animation-delay:${delay}s;background:hsl(${hue} 90% 60%)"></i>`;
        }).join('')
      : '';
    this.root.innerHTML = `
      <div class="re-confetti">${confetti}</div>
      <div class="re-card${f.won ? ' won' : ''}">
        <small>${f.won ? 'Last one standing' : 'Match over'}</small>
        <h1>${f.won ? '#1 Champion' : `<span style="color:${f.winnerColor}">${f.winnerName}</span> wins`}</h1>
        <div class="re-stats">
          <div><b>#${f.place}</b><span>of ${f.of}</span></div>
          <div><b>${f.kills}</b><span>Kills</span></div>
          <div><b>${time}</b><span>Survived</span></div>
          <div><b>${f.pickups}</b><span>Items</span></div>
        </div>
      </div>`;
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
    this.spectate.hidden = true;
  }
}
