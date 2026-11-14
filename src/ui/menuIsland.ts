import islandUrl from '../assets/menu/royale-backdrop.jpg';

/** ms of the cross-fade between the live arena and the island picture (see menuIsland.css). */
const FADE_MS = 420;

/**
 * The Battle Royale backdrop of the main menu: a picture of Halcyon Isle, rendered by the
 * game itself (`npm run thumbs`), drifting slowly like a camera flight (CSS only). The menu
 * does not build the island: measured in the menu, its build held the main thread for
 * 0.3-1.3 s and a first visit's light bake kept the screen dim for ~15 s with a 100 MB heap
 * peak. While the picture covers the canvas, `onCover(true)` lets the live arena rest.
 */
export class MenuIsland {
  readonly el = document.createElement('div');
  private readonly img = document.createElement('img');
  private loaded = false;
  private shown = false;
  private timer = 0;

  constructor(private readonly onCover: (covered: boolean) => void) {
    this.el.className = 'mm-island';
    this.el.setAttribute('aria-hidden', 'true');
    this.img.alt = '';
    this.img.decoding = 'async';
    this.img.addEventListener('load', () => {
      this.loaded = true;
      if (this.shown) this.reveal();
    });
    this.el.appendChild(this.img);
  }

  /** Starts loading the picture (idle moment after the menu is up, or on first show). */
  preload(): void {
    if (!this.img.getAttribute('src')) this.img.src = islandUrl;
  }

  /** True once nothing waits on the picture (boot may finish). */
  get ready(): boolean {
    return this.loaded || !this.shown;
  }

  set(show: boolean): void {
    if (show === this.shown) return;
    this.shown = show;
    clearTimeout(this.timer);
    if (show) {
      this.preload();
      if (this.loaded) this.reveal();
      return;
    }
    this.onCover(false);
    this.el.classList.remove('on');
  }

  private reveal(): void {
    this.el.classList.add('on');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      if (this.shown) this.onCover(true);
    }, FADE_MS);
  }
}
