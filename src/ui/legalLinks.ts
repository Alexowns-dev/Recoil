import { t } from '../i18n/i18n';
/**
 * Imprint and privacy links (shown in the main menu and the pause menu). They live on the
 * portfolio site, not in the game; both open in a new tab and never touch saved data.
 */
export const LEGAL_LINKS = [
  { label: 'Impressum', href: 'https://alexgaitanidis.de/impressum.html' },
  { label: 'Datenschutz', href: 'https://alexgaitanidis.de/datenschutz.html#recoil' },
] as const;

/** The two links as one `<nav>`; `className` places it (menu footer or pause panel). */
export function legalLinksHtml(className: string): string {
  const links = LEGAL_LINKS.map(
    (l) => `<a href="${l.href}" target="_blank" rel="noopener">${l.label}</a>`,
  ).join('');
  return `<nav class="${className}" aria-label="${t('Legal')}">${links}</nav>`;
}
