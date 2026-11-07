import { expect, it } from 'vitest';
import { onlineInviteHref, onlineMenuHref } from './onlineLinks';

it('shares the room and explicit server without leaking test, clip or lag parameters', () => {
  const href =
    'https://example.com/games/recoil/?online=create&server=wss%3A%2F%2Fplay.example.com&test=1&lag=80&clip=local#view';
  const invite = new URL(onlineInviteHref(href, '123456'));
  expect(invite.pathname).toBe('/games/recoil/');
  expect([...invite.searchParams.entries()]).toEqual([
    ['server', 'wss://play.example.com'],
    ['online', '123456'],
  ]);
  expect(invite.hash).toBe('');
  expect(onlineMenuHref(invite.href)).toBe(
    'https://example.com/games/recoil/?server=wss%3A%2F%2Fplay.example.com',
  );
});
