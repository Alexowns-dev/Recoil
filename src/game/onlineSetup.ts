import type { Scene } from 'three';
import { friendsClient } from './friendsPresence';
import type { GameAudio } from '../audio/gameAudio';
import { LaggedPipe, lagFromUrl } from '../net/client/laggedPipe';
import { NetClient, OPP } from '../net/client/netClient';
import { gameServerUrl } from '../net/client/serverUrl';
import type { ClientMsg, ServerMsg } from '../net/protocol';
import type { BotLevel } from '../sim/config';
import { EnemyBar } from '../ui/enemyBar';
import type { EntityState, InputCmd, LevelDef } from '../sim/types';
import { vec3 } from '../sim/vec';
import { DuelHud } from '../ui/duelHud';
import type { Hud } from '../ui/hud';
import { OnlineHud } from '../ui/onlineHud';
import type { ModeSetup } from './modeSetup';
import { noteMatch } from './economy/rewards';
import { t } from '../i18n/i18n';

const PING_EVERY_MS = 500;
const BOT_ROOMS: Record<string, BotLevel> = {
  'bot-easy': 'easy',
  'bot-medium': 'medium',
  'bot-hard': 'hard',
  'bot-insane': 'insane',
};

/**
 * Online 1v1 (SPEC M8): connects to the game server, creates or joins a room and lets the
 * NetClient predict the player in step with the server clock. `room`: 'create', a 6-digit
 * code, or 'bot-easy' / 'bot-medium' / 'bot-hard' for a practice room against a server bot.
 * With `?lag=` all traffic is delayed on purpose (testing on one PC).
 */
export function createOnlineSetup(
  room: string,
  _scene: Scene,
  root: HTMLElement,
  hud: Hud,
  _audio: GameAudio,
  level: LevelDef,
): ModeSetup {
  const botLevel = BOT_ROOMS[room] ?? null;
  const now = (): number => performance.now();
  const sendNow = (msg: ClientMsg): void => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
  };
  const lag = lagFromUrl(window.location.search);
  const pipe = lag
    ? new LaggedPipe(
        lag.lagMs,
        lag.jitterMs,
        Math.floor(Math.random() * 2 ** 31),
        sendNow,
        (m) => net.receive(m),
        now,
      )
    : null;
  if (pipe) window.setInterval(() => pipe.pump(), 2);
  const net = new NetClient((msg) => (pipe ? pipe.send(msg) : sendNow(msg)), now, level);
  const onlineHud = new OnlineHud(root);
  if (lag)
    onlineHud.pingNote = ` ${t('(simulated +{a}±{b} each way)', { a: lag.lagMs, b: lag.jitterMs })}`;
  const duelHud = new DuelHud(
    root,
    botLevel
      ? `${t('BOT')} · ${t(botLevel.charAt(0).toUpperCase() + botLevel.slice(1)).toUpperCase()}`
      : t('OPPONENT'),
  );
  const bar = new EnemyBar(root);
  const oppPos = vec3();
  const idle: InputCmd = { tick: 0, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 };
  let lastPing = 0;
  const lastScores: [number, number] = [0, 0];
  let ending = false;
  let shownEnd = false;
  hud.showHp(true);
  root.classList.add('duel-mode');
  onlineHud.setStatus({
    kind: 'connecting',
    title: t('Connecting…'),
    detail: t('Opening your private duel. This should only take a moment.'),
  });

  const socket = new WebSocket(gameServerUrl());
  let welcomed = false;
  let transportClosed = false;
  let specificError = false;
  const unavailableDetail = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
    ? t('Could not reach the game server. Start it with npm.cmd run server, then try again.')
    : t('Could not reach the game server. It may be offline. Please try again in a moment.');
  const connectTimer = window.setTimeout(() => {
    if (welcomed || specificError) return;
    specificError = true;
    onlineHud.setStatus({
      kind: 'unreachable',
      title: t('Server not responding'),
      detail: t('The game server did not respond. Try again in a moment.'),
    });
    socket.close();
  }, 10000);
  socket.addEventListener('open', () => {
    if (botLevel) net.create(botLevel);
    else if (room === 'create') net.create();
    else net.join(room);
    net.ping();
  });
  socket.addEventListener('message', (e) => {
    const msg = JSON.parse(String(e.data)) as ServerMsg;
    if (pipe) pipe.receive(msg);
    else net.receive(msg);
  });
  socket.addEventListener('close', () => {
    clearTimeout(connectTimer);
    transportClosed = true;
    net.started = false;
    if (specificError) return;
    onlineHud.setStatus({
      kind: welcomed ? 'disconnected' : 'unreachable',
      title: welcomed ? t('Connection lost') : t('Server unavailable'),
      detail: welcomed
        ? t('Your connection to the game server ended. Try again to rejoin or start a new room.')
        : unavailableDetail,
    });
  });
  socket.addEventListener('error', () => {
    if (specificError) return;
    specificError = true;
    clearTimeout(connectTimer);
    onlineHud.setStatus({
      kind: welcomed ? 'disconnected' : 'unreachable',
      title: welcomed ? t('Connection lost') : t('Server unavailable'),
      detail: welcomed
        ? t('The connection was interrupted. Try again to reconnect.')
        : unavailableDetail,
    });
  });
  let opponentLeft = false;
  let rematchAsked = false;
  const showWaiting = (left = opponentLeft): void =>
    onlineHud.setStatus({
      kind: left ? 'opponent-left' : 'waiting',
      title: left ? t('Your opponent left') : t('Waiting for an opponent…'),
      detail: left
        ? t('Your room is still open. Invite another player to start a fresh duel.')
        : t('Your room is ready. Send the code or invite link to a friend.'),
      code: net.code,
    });
  // A rematch needs both players: say so instead of looking stuck after the key press.
  const endHint = (): string =>
    rematchAsked && !botLevel ? t('Waiting for your opponent…') : t('R: rematch');
  const askRematch = (): void => {
    if (!net.finished) return;
    rematchAsked = true;
    net.rematch();
    if (shownEnd) duelHud.showEnd(net.scores, endHint());
  };
  window.addEventListener('keydown', (e) => {
    if (!e.repeat && e.code === 'KeyR') askRematch();
  });
  net.onWelcome = () => {
    welcomed = true;
    clearTimeout(connectTimer);
    if (!botLevel) showWaiting();
    // A duel a friend accepted: this room's code goes to them, they join on their own.
    const invite = new URLSearchParams(window.location.search).get('invite');
    if (invite) friendsClient()?.roomReady(invite, net.code);
  };
  net.onError = (message) => {
    specificError = true;
    clearTimeout(connectTimer);
    onlineHud.setStatus({
      kind: 'error',
      title: t('Unable to join this duel'),
      detail: t(message),
    });
  };
  net.onOpponentLeft = () => {
    opponentLeft = true;
    showWaiting();
  };

  const setup: ModeSetup = {
    session: net,
    playMode: null,
    trialMode: null,
    trial: null,
    duel: null,
    aim: null,
    onPlayerFacing: null,
    step: (cmd) => net.predict(cmd),
    restart: askRematch,
    attachPauseNote: (el) => onlineHud.mirrorTo(el),
    getOnline: () => ({
      code: net.code,
      started: net.started,
      scores: [...net.scores],
      ticksLeft: net.ticksLeft,
      finished: net.finished,
      rttMs: net.clock.rttMs,
      corrections: net.corrections.length,
      unexplained: net.corrections.filter((c) => c.cause === 'other').length,
    }),
    update: (_alpha, camera) => {
      const opp = net.world.entities[OPP] as EntityState;
      duelHud.update(net.scores, net.ticksLeft, net.player.alive);
      hud.setHp(net.player.hp, net.config.weapon.maxHp);
      hud.setShield(net.player.alive && net.player.invulnerable);
      net.interpolatedPosition(OPP, 1, oppPos);
      bar.update(
        net.started && opp.alive,
        oppPos,
        net.config.body.height,
        opp.hp,
        net.config.weapon.maxHp,
        camera,
        net.world.level.boxes,
      );
      onlineHud.setPing(net.clock.rttMs);
      // A point for a side (v2 M26): the final kill cam marks it.
      if (net.scores[0] > lastScores[0]) setup.onKill?.(0, OPP);
      if (net.scores[1] > lastScores[1]) setup.onKill?.(OPP, 0);
      lastScores[0] = net.scores[0];
      lastScores[1] = net.scores[1];
      if (net.finished && !shownEnd && !ending) {
        ending = true;
        noteMatch({
          mode: 'online',
          won: net.scores[0] > net.scores[1],
          vsHuman: !botLevel,
          botLevel,
        });
        const show = (): void => {
          ending = false;
          shownEnd = true;
          if (net.finished) duelHud.showEnd(net.scores, endHint());
        };
        if (setup.beforeFinish) setup.beforeFinish(show);
        else show();
      }
      if (!net.finished && shownEnd) {
        duelHud.hideEnd();
        shownEnd = false;
        setup.onRematch?.();
      }
    },
    drive: (dt, sample, paused, afterTick) => {
      if (transportClosed) return;
      const now = performance.now();
      if (now - lastPing > PING_EVERY_MS) {
        lastPing = now;
        net.ping();
      }
      for (let n = net.ticksDue(); n > 0; n--) {
        // The server does not pause: while in the menu, stand still and keep looking.
        if (paused || onlineHud.visible) net.predict(idle);
        else {
          const cmd = sample();
          idle.yaw = cmd.yaw;
          idle.pitch = cmd.pitch;
          net.predict(cmd);
        }
        afterTick();
      }
      net.flush();
      net.update(dt);
    },
  };
  net.onStart = () => {
    opponentLeft = false;
    rematchAsked = false;
    onlineHud.setStatus(null);
  };
  net.onSpawn = (yaw) => setup.onPlayerFacing?.(yaw);
  return setup;
}
