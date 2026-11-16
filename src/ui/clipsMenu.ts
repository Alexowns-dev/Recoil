import { t } from '../i18n/i18n';
import { deleteClip, listClips, MAX_CLIPS, pinClip, type ClipMeta } from '../game/clipStore';

/** "3 Nov, 14:05". */
function when(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * The clips screen (v3 M29 playtest): every clip saved with K as a card with its picture,
 * map, mode, time and length; watch it, download it as a video, pin it (pinned ones are
 * never dropped) or delete it. The panel opens at once; the list (small: no recordings)
 * fills in a moment later.
 */
export class ClipsMenu {
  private readonly root: HTMLDivElement;
  private readonly grid: HTMLDivElement;
  private readonly count: HTMLElement;
  private clips: ClipMeta[] = [];
  /** A delete waits for a second click on the same card. */
  private confirming = '';

  constructor(
    parent: HTMLElement,
    onBack: () => void,
    private readonly open: (clip: ClipMeta, download: boolean) => void,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'menu-screen clips-menu';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="menu-panel wide clips-panel">
        <div class="set-header">
          <h2>${t('Clips')} <small class="clips-count"></small></h2>
          <button class="menu-button primary set-back" data-click="back">${t('Back')}</button>
        </div>
        <p class="clips-hint">${t('Press <kbd>K</kbd> in a match to keep the last 30 seconds.')}</p>
        <div class="clips-grid"></div>
      </div>`;
    parent.appendChild(this.root);
    this.grid = this.root.querySelector('.clips-grid') as HTMLDivElement;
    this.count = this.root.querySelector('.clips-count') as HTMLElement;
    this.root.addEventListener('click', (e) => {
      e.stopPropagation();
      const el = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!el) return;
      const id = el.closest<HTMLElement>('[data-clip]')?.dataset.clip ?? '';
      const clip = this.clips.find((c) => c.id === id);
      if (el.dataset.click === 'back') onBack();
      else if (!clip) return;
      else if (el.dataset.click === 'watch') this.open(clip, false);
      else if (el.dataset.click === 'download') this.open(clip, true);
      else if (el.dataset.click === 'pin') {
        clip.pinned = !clip.pinned;
        void pinClip(clip.id, clip.pinned);
        this.render();
      } else if (el.dataset.click === 'delete') {
        if (this.confirming !== clip.id) {
          this.confirming = clip.id;
          this.render();
          return;
        }
        this.confirming = '';
        this.clips = this.clips.filter((c) => c !== clip);
        void deleteClip(clip.id);
        this.render();
      }
    });
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  setVisible(on: boolean): void {
    this.root.hidden = !on;
    if (!on) return;
    this.confirming = '';
    void listClips().then((clips) => {
      this.clips = clips;
      this.render();
    });
  }

  private render(): void {
    this.count.textContent = `${this.clips.length} / ${MAX_CLIPS}`;
    if (this.clips.length === 0) {
      this.grid.innerHTML = `<div class="clips-empty">${t('No clips yet.')}</div>`;
      return;
    }
    this.grid.innerHTML = this.clips
      .map(
        (c) => `<article class="clip-card${c.pinned ? ' pinned' : ''}" data-clip="${c.id}">
          <button class="clip-thumb" data-click="watch" aria-label="${t('Watch')}">
            <img src="${c.thumb}" alt="" decoding="async"><span class="clip-len">${c.seconds} s</span>
            <i class="clip-play"></i>
          </button>
          <div class="clip-info">
            <b>${escapeHtml(c.mapName)}</b>
            <small>${escapeHtml(c.modeName)} · ${when(c.createdAt)}</small>
          </div>
          <div class="clip-actions">
            <button class="chip" data-click="watch">${t('Watch')}</button>
            <button class="chip" data-click="download">${t('Download')}</button>
            <button class="chip icon${c.pinned ? ' on' : ''}" data-click="pin" title="${c.pinned ? t('Unpin') : t('Pin: never dropped')}">&#9733;</button>
            <button class="chip icon danger" data-click="delete" title="${t('Delete')}">${this.confirming === c.id ? 'Sure?' : '&#10005;'}</button>
          </div>
        </article>`,
      )
      .join('');
  }
}
