import { t } from '../i18n/i18n';
import { keyLabel, type Action } from '../input/bindings';
import { loadSettings } from '../game/settings';
import { GUIDE_ART } from './guideArt';

/** A key cap: a bound action (shows the player's own key) or a fixed label. */
type Cap = Action | { label: string };

interface Page {
  title: string;
  /** At most two short sentences. */
  text: string;
  keys: Cap[];
  art: string;
}

const MOUSE_LEFT = { label: t('Mouse L') };
const MOUSE_RIGHT = { label: t('Mouse R') };

const PAGES: Page[] = [
  {
    title: t('Walk and sprint'),
    text: t('Move with the keys, hold Sprint to run faster. Jump with Space.'),
    keys: ['forward', 'left', 'back', 'right', 'sprint', 'jump'],
    art: GUIDE_ART.move,
  },
  {
    title: t('Recoil jump'),
    text: t(
      'Every shot pushes you away from where you aim: jump, look down and shoot to fly up. You get two strong kicks per jump, back when you land.',
    ),
    keys: ['jump', MOUSE_LEFT],
    art: GUIDE_ART.recoil,
  },
  {
    title: t('Neon slide'),
    text: t(
      'While sprinting, press Crouch to slide fast in any direction you hold, two in stock. Jump out of it to keep the speed.',
    ),
    keys: ['sprint', 'crouch', 'jump'],
    art: GUIDE_ART.slide,
  },
  {
    title: t('Air control'),
    text: t(
      'In the air, hold A or D and turn the mouse with it to curve your flight. It steers you, it does not make you faster.',
    ),
    keys: ['left', 'right'],
    art: GUIDE_ART.air,
  },
  {
    title: t('Weapons and classes'),
    text: t(
      'Pistol for big jumps, Sniper for one-shot head shots (aim with the right button), SMG up close. In a duel you pick a class: Pistol + Sniper or Pistol + SMG.',
    ),
    keys: ['weapon1', 'weapon2', 'weapon3', MOUSE_RIGHT],
    art: GUIDE_ART.guns,
  },
  {
    title: t('Knock them out'),
    text: t(
      'Every hit pushes the enemy back. Knock them off the island for a ring-out: it counts as a kill.',
    ),
    keys: [MOUSE_LEFT],
    art: GUIDE_ART.knock,
  },
  {
    title: t('Three ways to fight'),
    text: t(
      'Duel: you against one bot, round by round. Brawl: everyone against everyone; TDM: four against four, first team to 50.',
    ),
    keys: [],
    art: GUIDE_ART.modes,
  },
];

const KEYS: [Cap[], string][] = [
  [['forward', 'left', 'back', 'right'], t('Move')],
  [[MOUSE_LEFT, MOUSE_RIGHT], t('Shoot · aim')],
  [['jump'], t('Jump')],
  [['sprint'], t('Sprint (hold)')],
  [['crouch'], t('Crouch · slide while sprinting')],
  [['weapon1', 'weapon2', 'weapon3', 'weapon4'], t('Pistol · Sniper · SMG · Knife')],
  [['lastWeapon'], t('Last weapon')],
  [['restart'], t('Reload (duel) · restart (practice)')],
  [[{ label: t('Esc') }], t('Pause')],
];

/** The player's key for `cap` (settings may have changed it), as a key cap. */
function cap(c: Cap): string {
  if (typeof c !== 'string') return `<kbd>${c.label}</kbd>`;
  const code = loadSettings().bindings[c][0];
  return `<kbd>${code ? keyLabel(code) : '–'}</kbd>`;
}

/**
 * "How to play" (v3 M29 playtest: "simpler, with more animation, so everyone gets the
 * game and the movement"): short pages, one looping animation each, at most two sentences
 * and the keys as caps. Next / back with the buttons, the dots or the arrow keys; the last
 * page lists every control.
 */
export class Guide {
  private readonly root: HTMLDivElement;
  private readonly stage: HTMLDivElement;
  private readonly dots: HTMLDivElement;
  private readonly prev: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private page = 0;
  private readonly count = PAGES.length + 1;

  constructor(parent: HTMLElement, onBack: () => void) {
    this.root = document.createElement('div');
    this.root.className = 'menu-screen guide-menu';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="menu-panel guide-panel">
        <div class="set-header">
          <h2>${t('How to play')}</h2>
          <button class="menu-button primary set-back" data-click="back">${t('Back')}</button>
        </div>
        <div class="guide-stage"></div>
        <div class="guide-nav">
          <button class="menu-button guide-prev" data-click="prev" aria-label="${t('Previous')}">&larr;</button>
          <div class="guide-dots">${Array.from(
            { length: this.count },
            (_, i) =>
              `<button class="guide-dot" data-page="${i}" aria-label="${t('Page {n}', { n: i + 1 })}"></button>`,
          ).join('')}</div>
          <button class="menu-button primary guide-next" data-click="next">${t('Next')} &rarr;</button>
        </div>
      </div>`;
    parent.appendChild(this.root);
    this.stage = this.root.querySelector('.guide-stage') as HTMLDivElement;
    this.dots = this.root.querySelector('.guide-dots') as HTMLDivElement;
    this.prev = this.root.querySelector('.guide-prev') as HTMLButtonElement;
    this.next = this.root.querySelector('.guide-next') as HTMLButtonElement;
    this.root.addEventListener('click', (e) => {
      e.stopPropagation(); // never reach the pause backdrop (which resumes)
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-click], [data-page]');
      if (!el) return;
      if (el.dataset.page !== undefined) this.show(Number(el.dataset.page));
      else if (el.dataset.click === 'back') onBack();
      else if (el.dataset.click === 'prev') this.show(this.page - 1);
      else if (el.dataset.click === 'next') {
        if (this.page === this.count - 1) onBack();
        else this.show(this.page + 1);
      }
    });
    window.addEventListener('keydown', (e) => {
      if (this.root.hidden) return;
      if (e.code === 'ArrowRight') this.show(this.page + 1);
      else if (e.code === 'ArrowLeft') this.show(this.page - 1);
    });
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  setVisible(on: boolean): void {
    this.root.hidden = !on;
    // Opens on the first page, with the keys as they are bound now.
    if (on) this.show(0, true);
  }

  private show(index: number, fresh = false): void {
    if (index < 0 || index >= this.count || (index === this.page && !fresh)) return;
    const forward = index >= this.page;
    this.page = index;
    const p = PAGES[index];
    this.stage.innerHTML = p
      ? `<article class="guide-page">
          <div class="guide-art">${p.art}</div>
          <h3><span>${index + 1}</span>${p.title}</h3>
          <p>${p.text}</p>
          <div class="guide-caps">${p.keys.map(cap).join('')}</div>
        </article>`
      : `<article class="guide-page guide-keys">
          <h3><span>${index + 1}</span>${t('Controls')}</h3>
          <dl>${KEYS.map(([caps, what]) => `<dt>${caps.map(cap).join('')}</dt><dd>${what}</dd>`).join('')}</dl>
          <p class="guide-hint">${t('Keys can be changed in Settings.')}</p>
        </article>`;
    const page = this.stage.firstElementChild as HTMLElement;
    page.classList.add(fresh ? 'enter' : forward ? 'enter-next' : 'enter-prev');
    this.dots
      .querySelectorAll('.guide-dot')
      .forEach((d, i) => d.classList.toggle('active', i === index));
    this.prev.disabled = index === 0;
    this.next.innerHTML = index === this.count - 1 ? t('Done') : `${t('Next')} &rarr;`;
  }
}
