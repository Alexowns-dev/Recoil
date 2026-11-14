import islandUrl from '../assets/menu/royale-backdrop.jpg';
import loopUrl from '../assets/menu/royale-loop.webm';

/** ms of the cross-fade between the live arena and the island picture (see menuIsland.css). */
const FADE_MS = 420;

/**
 * The Battle Royale backdrop of the main menu: Halcyon Isle as a picture, then as a seamless
 * video loop of a slow camera swing over the town (both rendered by the game itself,
 * `npm run thumbs`; the loop's first frame is the picture). The menu does not build the
 * island: measured in the menu, its build held the main thread for 0.3-1.3 s and a first
 * visit's light bake kept the screen dim for ~15 s with a 100 MB heap peak. The video loads
 * only once Battle Royale is shown, plays only while it is, and stays off for reduced motion.
 * While the picture covers the canvas, `onCover(true)` lets the live arena rest.
 */
export class MenuIsland {
  readonly el = document.createElement('div');
  private readonly img = document.createElement('img');
  private readonly video = document.createElement('video');
  private loaded = false;
  private shown = false;
  private resting = false;
  private timer = 0;
  private readonly still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  constructor(private readonly onCover: (covered: boolean) => void) {
    this.el.className = 'mm-island';
    this.el.setAttribute('aria-hidden', 'true');
    this.img.alt = '';
    this.img.decoding = 'async';
    this.img.addEventListener('load', () => {
      this.loaded = true;
      if (this.shown) this.reveal();
    });
    const v = this.video;
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = 'none';
    v.disablePictureInPicture = true;
    v.setAttribute('tabindex', '-1');
    // Its first frame is the picture: the swap only shows once it moves.
    v.addEventListener('playing', () => this.el.classList.add('moving'));
    this.el.append(this.img, v);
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
      this.play();
      return;
    }
    this.video.pause();
    this.onCover(false);
    this.el.classList.remove('on');
  }

  /** The menu is covered by a page (settings, locker, ...): the video waits meanwhile. */
  rest(resting: boolean): void {
    if (resting === this.resting) return;
    this.resting = resting;
    if (resting) this.video.pause();
    else this.play();
  }

  private play(): void {
    if (this.still || !this.shown || this.resting) return;
    if (!this.video.getAttribute('src')) this.video.src = loopUrl;
    void this.video.play().catch(() => {
      // Autoplay refused or the file failed: the picture stays.
    });
  }

  private reveal(): void {
    this.el.classList.add('on');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      if (this.shown) this.onCover(true);
    }, FADE_MS);
  }
}
