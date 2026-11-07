/** Keep an explicitly configured game server when leaving or sharing an online room. */
export function onlineMenuHref(href: string): string {
  const url = new URL(href);
  const server = url.searchParams.get('server');
  url.search = '';
  url.hash = '';
  if (server) url.searchParams.set('server', server);
  return url.href;
}

export function onlineInviteHref(href: string, code: string): string {
  const url = new URL(onlineMenuHref(href));
  url.searchParams.set('online', code);
  return url.href;
}

/** Clipboard may be blocked; the code remains selectable. */
export async function copyOnlineText(text: string, feedback: HTMLElement): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    feedback.textContent = 'Copied';
  } catch {
    feedback.textContent = 'Copy unavailable. Select the code or use the address bar.';
  }
}
