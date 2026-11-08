import { FriendsClient } from '../net/client/friendsClient';
import { gameServerUrl, onlineEnabled } from '../net/client/serverUrl';
import type { OwnStatus } from '../net/friendsProtocol';
import { loadProfile } from './profile';
import { isTestMode } from './testHook';

let client: FriendsClient | null = null;

/**
 * This page's friends connection, null without a game server (a static build) and in test
 * mode. `status`: the menu takes duel requests, any match shows as busy.
 */
export function startFriends(status: OwnStatus): FriendsClient | null {
  if (client || !onlineEnabled() || isTestMode()) return client;
  client = new FriendsClient(gameServerUrl(), () => loadProfile().name, status);
  return client;
}

export function friendsClient(): FriendsClient | null {
  return client;
}
