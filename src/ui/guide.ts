/** A small robot in the game's look, standing on y = 0 (SVG units, 40 tall). */
function robot(cls = ''): string {
  return `<g class="g-robot ${cls}">
    <rect x="-7" y="-40" width="14" height="10" rx="2" class="g-stone"/>
    <rect x="-5" y="-37" width="10" height="2.5" class="g-glow"/>
    <rect x="-10" y="-29" width="20" height="13" rx="2" class="g-stone"/>
    <rect x="-2.5" y="-25" width="5" height="5" class="g-glow"/>
    <rect x="-8" y="-16" width="6" height="16" rx="1.5" class="g-frame"/>
    <rect x="2" y="-16" width="6" height="16" rx="1.5" class="g-frame"/>
  </g>`;
}

const CARDS: [string, string, string][] = [
  [
    'Every shot moves you',
    'Your gun pushes you the other way. Shoot the floor while you jump to fly high, shoot behind you in the air to dash forward.',
    `<svg viewBox="0 0 200 120">
      <rect x="0" y="100" width="200" height="20" class="g-ground"/>
      <g transform="translate(70 100)"><g class="a-launch">${robot()}
        <line x1="0" y1="2" x2="0" y2="22" class="g-beam a-beam"/></g></g>
      <path d="M120 90 L120 30 M112 40 L120 28 L128 40" class="g-arrow"/>
      <text x="134" y="62" class="g-label">recoil</text>
    </svg>`,
  ],
  [
    'Two kick charges',
    'A shot with a charge left gives the big push. Charges refill the moment you touch the ground: watch the two KICK crystals at the bottom right.',
    `<svg viewBox="0 0 200 120">
      <g transform="translate(100 56)">
        <circle r="3" class="g-glow"/>
        <path d="M-18 22 l6 -9 l6 9 l-6 9z" class="g-crystal a-crystal1"/>
        <path d="M6 22 l6 -9 l6 9 l-6 9z" class="g-crystal a-crystal2"/>
      </g>
      <text x="100" y="112" class="g-label" text-anchor="middle">shoot · shoot · land</text>
    </svg>`,
  ],
  [
    'Move clean',
    'Shift (or double-tap W) sprints. Press C while sprinting to slide: a quick burst where your keys point (W, A, D), two in stock. Jump out of it to keep the speed. A and D steer you in the air.',
    `<svg viewBox="0 0 200 120">
      <rect x="0" y="100" width="200" height="20" class="g-ground"/>
      <rect x="120" y="58" width="50" height="18" class="g-block"/>
      <g class="a-slide"><g transform="translate(0 100)">${robot('a-crouch')}</g></g>
      <text x="16" y="24" class="g-key">Shift</text><text x="62" y="24" class="g-key">C</text>
    </svg>`,
  ],
  [
    'Three guns',
    '1 Pistol: precise, the big recoil jump. 2 Sniper: hold right mouse; once the scope is up (0.15 s) the shot is dead on: quickscope. 3 SMG: fast and strong up close; pull the mouse down against the climb.',
    `<svg viewBox="0 0 200 120">
      <circle cx="56" cy="60" r="40" class="g-scope a-scope"/>
      <line x1="16" y1="60" x2="96" y2="60" class="g-hair a-scope"/>
      <line x1="56" y1="20" x2="56" y2="100" class="g-hair a-scope"/>
      <circle cx="56" cy="60" r="2.5" class="g-dot"/>
      <g class="a-spray">
        <circle cx="150" cy="86" r="2.2" class="g-hit"/><circle cx="151" cy="76" r="2.2" class="g-hit"/>
        <circle cx="149" cy="66" r="2.2" class="g-hit"/><circle cx="153" cy="57" r="2.2" class="g-hit"/>
        <circle cx="157" cy="50" r="2.2" class="g-hit"/>
      </g>
      <path d="M176 40 L176 92 M170 82 L176 94 L182 82" class="g-arrow a-pull"/>
      <text x="56" y="116" class="g-label" text-anchor="middle">quickscope</text>
      <text x="158" y="116" class="g-label" text-anchor="middle">pull down</text>
    </svg>`,
  ],
  [
    'Win the duel',
    'Pick a class for the round (pistol with the sniper or the SMG), then 60 seconds, 100 HP. A kill or knocking your opponent off the island scores a point. Hits push them: aim for the edge. R: rematch.',
    `<svg viewBox="0 0 200 120">
      <path d="M0 100 H150 V120 H0Z" class="g-ground"/>
      <path d="M150 100 l-8 20 h8z" class="g-ground-side"/>
      <g transform="translate(40 100)">${robot()}</g>
      <line x1="52" y1="-0" x2="0" y2="0" class="g-beam a-shot" transform="translate(52 76)"/>
      <g class="a-knock"><g transform="translate(130 100)">${robot('g-enemy')}</g></g>
      <text x="176" y="40" class="g-label a-point" text-anchor="middle">+1</text>
    </svg>`,
  ],
];

const KEYS: [string, string][] = [
  ['W A S D', 'Move'],
  ['Mouse', 'Look · left: shoot · right: aim'],
  ['Space', 'Jump'],
  ['Shift / W W', 'Sprint'],
  ['C', 'Crouch · slide while sprinting (two in stock)'],
  ['1 2 3 4', 'Pistol · Sniper · SMG · Knife'],
  ['Wheel · Q', 'Swap gun and knife (in a duel round)'],
  ['R', 'Reload (duel) · restart (practice)'],
  ['Esc', 'Pause'],
];

/**
 * "How to play" (M17): the idea and every feature on one page, each with a small looping
 * SVG animation (CSS only; still for people who prefer reduced motion).
 */
export class Guide {
  private readonly root: HTMLDivElement;

  constructor(parent: HTMLElement, onBack: () => void) {
    this.root = document.createElement('div');
    this.root.className = 'menu-screen guide-menu';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="menu-panel wide guide-panel">
        <div class="set-header">
          <h2>How to play</h2>
          <button class="menu-button primary set-back" data-click="back">Back</button>
        </div>
        <div class="guide-grid">
          ${CARDS.map(
            ([title, text, art], i) => `
            <article class="guide-card">
              <div class="guide-art">${art}</div>
              <h3><span>${i + 1}</span>${title}</h3>
              <p>${text}</p>
            </article>`,
          ).join('')}
          <article class="guide-card guide-keys">
            <h3><span>${CARDS.length + 1}</span>Controls</h3>
            <dl>${KEYS.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
            <p class="guide-hint">Keys can be changed in Settings.</p>
          </article>
        </div>
      </div>`;
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      e.stopPropagation(); // never reach the pause backdrop (which resumes)
      if ((e.target as HTMLElement).closest('[data-click="back"]')) onBack();
    });
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  setVisible(on: boolean): void {
    this.root.hidden = !on;
  }
}
