/** A small robot in the game's look, standing on y = 0 (SVG units, 40 tall). */
function robot(cls = ''): string {
  return `<g class="g-robot ${cls}">
    <rect x="-7" y="-40" width="14" height="10" rx="2" class="g-stone"/>
    <rect x="-5" y="-37" width="10" height="2.5" class="g-glow"/>
    <rect x="-10" y="-29" width="20" height="13" rx="2" class="g-stone"/>
    <rect x="-2.5" y="-25" width="5" height="5" class="g-glow"/>
    <rect x="-8" y="-16" width="6" height="16" rx="1.5" class="g-frame g-leg1"/>
    <rect x="2" y="-16" width="6" height="16" rx="1.5" class="g-frame g-leg2"/>
  </g>`;
}

/** Four dots in a column: a TDM team. */
const team = (x: number, cls: string): string =>
  [-18, -6, 6, 18].map((y) => `<circle cx="${x}" cy="${y}" r="4.5" class="${cls}"/>`).join('');
const svg = (body: string): string => `<svg viewBox="0 0 240 120">${body}</svg>`;
const ground = '<rect x="0" y="100" width="240" height="20" class="g-ground"/>';

/**
 * The looping animations of "How to play" (v3 M29 playtest: "more animation, simpler"),
 * one per page, CSS only (still for people who prefer reduced motion).
 */
export const GUIDE_ART = {
  // Walks, then sprints: the legs speed up and speed lines trail behind.
  move: svg(`${ground}
    <g class="a-run"><g transform="translate(0 100)">${robot('a-legs')}
      <g class="a-lines"><line x1="-16" y1="-30" x2="-34" y2="-30" class="g-speed"/>
      <line x1="-14" y1="-20" x2="-40" y2="-20" class="g-speed"/>
      <line x1="-16" y1="-10" x2="-30" y2="-10" class="g-speed"/></g></g></g>`),
  // Jump, look down, shoot: the beam goes down, the robot flies up; two crystals spend.
  recoil: svg(`${ground}
    <g transform="translate(90 100)"><g class="a-launch">${robot()}
      <line x1="0" y1="2" x2="0" y2="22" class="g-beam a-beam"/></g></g>
    <path d="M140 90 L140 30 M132 40 L140 28 L148 40" class="g-arrow"/>
    <g transform="translate(190 50)">
      <path d="M-14 0 l6 -9 l6 9 l-6 9z" class="g-crystal a-crystal1"/>
      <path d="M4 0 l6 -9 l6 9 l-6 9z" class="g-crystal a-crystal2"/>
    </g>`),
  // Sprint, drop low with a neon streak under the bar, jump out of it.
  slide: svg(`${ground}
    <rect x="132" y="44" width="54" height="30" class="g-block"/>
    <g class="a-neon"><g transform="translate(0 100)">
      <rect x="-60" y="-14" width="56" height="5" rx="2.5" class="g-streak"/>
      ${robot('a-duck')}</g></g>`),
  // Seen from above: the flight curves with A or D held and the mouse turned along.
  air: svg(`<rect x="0" y="0" width="240" height="120" class="g-sky"/>
    <path d="M30 100 C 90 100, 140 90, 200 24" class="g-path a-curve"/>
    <circle r="7" class="g-dot"><animateMotion dur="2.8s" repeatCount="indefinite"
      keyPoints="0;1;1" keyTimes="0;0.75;1" calcMode="linear"
      path="M30 100 C 90 100, 140 90, 200 24"/></circle>
    <g transform="translate(200 92)" class="a-mouse">
      <rect x="-11" y="-16" width="22" height="32" rx="11" class="g-mouse"/>
      <line x1="0" y1="-16" x2="0" y2="-4" class="g-hair"/></g>`),
  // The three guns light up in turn.
  guns: svg(`
    <g class="a-gun1" transform="translate(42 64)"><path d="M-22 -6 h40 v9 h-16 l-4 14 h-10 l3 -14 h-13z" class="g-gun"/></g>
    <g class="a-gun2" transform="translate(120 64)"><path d="M-38 -5 h70 v7 h-34 l-5 12 h-9 l3 -12 h-25z M-6 -12 h18 v6 h-18z" class="g-gun"/></g>
    <g class="a-gun3" transform="translate(198 64)"><path d="M-24 -7 h44 v10 h-14 v14 h-8 v-14 h-6 l-4 12 h-9 l3 -12 h-6z" class="g-gun"/></g>
    <text x="42" y="108" class="g-label" text-anchor="middle">pistol</text>
    <text x="120" y="108" class="g-label" text-anchor="middle">sniper</text>
    <text x="198" y="108" class="g-label" text-anchor="middle">smg</text>`),
  // A hit pushes the enemy back and over the edge: +1.
  knock: svg(`<path d="M0 100 H170 V120 H0Z" class="g-ground"/>
    <path d="M170 100 l-8 20 h8z" class="g-ground-side"/>
    <g transform="translate(50 100)">${robot()}</g>
    <line x1="52" y1="0" x2="0" y2="0" class="g-beam a-shot" transform="translate(62 76)"/>
    <g class="a-knock"><g transform="translate(140 100)">${robot('g-enemy')}</g></g>
    <text x="206" y="40" class="g-label a-point" text-anchor="middle">+1</text>`),
  // Duel, Brawl, TDM: the three tiles light up in turn.
  modes: svg(`
    <g class="a-mode1" transform="translate(42 58)"><rect x="-34" y="-34" width="68" height="68" rx="8" class="g-tile"/>
      <circle cx="-12" cy="0" r="7" class="g-you"/><circle cx="12" cy="0" r="7" class="g-foe"/></g>
    <g class="a-mode2" transform="translate(120 58)"><rect x="-34" y="-34" width="68" height="68" rx="8" class="g-tile"/>
      <circle cx="0" cy="-16" r="6" class="g-you"/><circle cx="-16" cy="4" r="6" class="g-foe"/>
      <circle cx="16" cy="4" r="6" class="g-foe"/><circle cx="0" cy="18" r="6" class="g-foe"/></g>
    <g class="a-mode3" transform="translate(198 58)"><rect x="-34" y="-34" width="68" height="68" rx="8" class="g-tile"/>
      ${team(-15, 'g-you')}${team(15, 'g-foe')}</g>
    <text x="42" y="110" class="g-label" text-anchor="middle">duel</text>
    <text x="120" y="110" class="g-label" text-anchor="middle">brawl</text>
    <text x="198" y="110" class="g-label" text-anchor="middle">tdm</text>`),
} as const;
