/** The locker's lists that scroll. */
const SCROLLERS = '.lk-guns, .lk-frames, .lk-grid, .lk-clist, .lk-cdetail, .lk-offers';
const LIST = SCROLLERS.split(', ');

/**
 * Keeps each scrolling list where it was when a click redraws the tab (2026-11-16: picking a
 * skin jumped the grid to the top), as long as the list shows the same content (`key`).
 * Also marks where a list has more to scroll to, so its soft fade never covers a first card.
 */
export class ScrollMemory {
  private readonly lists = new Map<string, { key: string; top: number }>();

  /** Before a redraw: remember where every list is. */
  save(root: HTMLElement): void {
    for (const sel of LIST) {
      const el = root.querySelector(sel);
      const was = this.lists.get(sel);
      if (el && was) was.top = el.scrollTop;
    }
  }

  /** After a redraw: lists with the same content scroll back, others start at the top. */
  restore(root: HTMLElement, keyOf: (sel: string) => string): void {
    for (const sel of LIST) {
      const el = root.querySelector(sel);
      if (!el) continue;
      const key = keyOf(sel);
      const was = this.lists.get(sel);
      if (was && was.key === key) el.scrollTop = was.top;
      else this.lists.set(sel, { key, top: 0 });
    }
  }

  /** Marks a list that can scroll further up or down (its CSS fades only those edges). */
  static edge(target: EventTarget | null): void {
    if (!(target instanceof HTMLElement) || !target.matches(SCROLLERS)) return;
    const top = target.scrollTop;
    target.classList.toggle('lk-more-up', top > 1);
    target.classList.toggle('lk-more-down', top + target.clientHeight < target.scrollHeight - 1);
  }

  static edges(root: HTMLElement): void {
    root.querySelectorAll(SCROLLERS).forEach((el) => ScrollMemory.edge(el));
  }
}
