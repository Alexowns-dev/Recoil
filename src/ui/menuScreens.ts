import { loadSettings, saveSettings } from '../game/settings';
import { startFriends } from '../game/friendsPresence';
import { Guide } from './guide';
import { ClipsMenu } from './clipsMenu';
import { ProfileMenu } from './profileMenu';
import { Locker } from './locker/locker';
import { FriendsMenu } from './friendsMenu';
import { InviteCard } from './inviteCard';
import { OnlineMenu } from './onlineMenu';
import { MenuStage } from './menuStage';
import { SettingsMenu } from './settingsMenu';
import type { MenuPreview } from './menuPreview';
import { goOnline, leaveTo } from './menuNav';
import { t } from '../i18n/i18n';

/** The pages behind the top bar and the lobby's buttons. */
export type MenuPage = 'settings' | 'guide' | 'profile' | 'clips' | 'friends' | 'locker' | 'online';

/** What the pages need from the lobby. */
export interface ScreenDeps {
  root: HTMLElement;
  menu: HTMLElement;
  preview: MenuPreview;
  /** The map a duel with someone starts on (a random pick rolled here) and its name. */
  duelMap: () => { id: string; name: string; random: boolean };
  /** The profile changed (name, card): the top bar's chip follows. */
  onProfile: () => void;
}

/**
 * The main menu's pages (moved out of mainMenu.ts, 2026-11-14): each covers the lobby and
 * hands it back on its Back button. Locker and profile borrow the lobby's canvas.
 */
export class MenuScreens {
  private readonly settings: SettingsMenu;
  private readonly guide: Guide;
  private readonly locker: Locker;
  private readonly profile: ProfileMenu;
  private readonly clips: ClipsMenu;
  private readonly online: OnlineMenu;
  private readonly friends: FriendsMenu | null;

  constructor(private readonly deps: ScreenDeps) {
    const { root, menu, preview } = deps;
    const back = (page: { setVisible(on: boolean): void } | null) => () => {
      page?.setVisible(false);
      menu.hidden = false;
    };
    const makeStage = (canvas: HTMLCanvasElement): MenuStage =>
      new MenuStage(
        canvas,
        preview.renderer,
        () => preview.environment,
        () => preview.lookId,
      );
    this.settings = new SettingsMenu(root, loadSettings(), saveSettings, () =>
      back(this.settings)(),
    );
    this.guide = new Guide(root, () => back(this.guide)());
    this.locker = new Locker(
      root,
      () => {
        deps.onProfile();
        back(this.locker)();
      },
      makeStage,
    );
    this.profile = new ProfileMenu(root, () => {
      deps.onProfile();
      back(this.profile)();
    });
    this.clips = new ClipsMenu(
      root,
      () => back(this.clips)(),
      (clip, download) =>
        leaveTo(`?${clip.query}&clip=${encodeURIComponent(clip.id)}${download ? '&export=1' : ''}`),
    );
    this.online = new OnlineMenu(
      root,
      () => back(this.online)(),
      () => goOnline('create', deps.duelMap().id),
      (code) => goOnline(code),
    );
    const client = startFriends('menu');
    this.friends = client
      ? new FriendsMenu(
          root,
          client,
          () => back(this.friends)(),
          () => {
            const map = deps.duelMap();
            return { id: map.id, name: map.random ? 'a random arena' : map.name };
          },
        )
      : null;
    if (client) {
      const card = new InviteCard(root, client);
      const badge = menu.querySelector<HTMLElement>('.friends-count');
      client.onChange = () => {
        this.friends?.render();
        card.render();
        if (!badge) return;
        badge.hidden = client.incoming.length === 0;
        badge.textContent = String(client.incoming.length);
      };
      client.onOpenRoom = (inviteId, levelId) => goOnline('create', levelId, inviteId);
      client.onJoinRoom = (code) => goOnline(code);
    }
  }

  /** Covers the lobby with `page`. */
  open(page: MenuPage): void {
    this.deps.menu.hidden = true;
    if (page === 'online') {
      const map = this.deps.duelMap();
      this.online.setVisible(true, map.random ? t('Random arena') : map.name);
    } else if (page === 'friends') this.friends?.setVisible(true);
    else this[page].setVisible(true);
  }

  /** The 3D pages get their models ready once the lobby's scene is up. */
  /** Gets the locker's preview ready; resolves once its gun is compiled. */
  warm(): Promise<void> {
    return this.locker.warm();
  }
}
