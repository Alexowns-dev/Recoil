import { DE } from './de';

/** Languages of the game's text (2026-11-15). */
export type Lang = 'en' | 'de';
/** The player's choice: follow the browser, or one language. */
export type LangChoice = 'auto' | Lang;

const KEY = 'kickflip.lang';
/** Nothing saved yet: the game starts in English (user decision 2026-11-16). */
const DEFAULT_CHOICE: LangChoice = 'en';

function stored(): LangChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'de' || v === 'en' || v === 'auto' ? v : DEFAULT_CHOICE;
  } catch {
    return DEFAULT_CHOICE;
  }
}

function browserLang(): Lang {
  const list = typeof window === 'undefined' ? [] : (navigator.languages ?? [navigator.language]);
  return list.some((l) => /^de\b/i.test(l ?? '')) ? 'de' : 'en';
}

function detect(): Lang {
  if (typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search).get('lang');
    if (q === 'de' || q === 'en') return q;
  }
  const choice = stored();
  return choice === 'auto' ? browserLang() : choice;
}

let current: Lang = detect();
if (typeof document !== 'undefined') document.documentElement.lang = current;

export function lang(): Lang {
  return current;
}

export function langChoice(): LangChoice {
  return stored();
}

/** The browser's language (what "Automatic" picks). */
export function browserLanguage(): Lang {
  return browserLang();
}

/** Saves the choice; the page reloads to rebuild every text in the new language. */
export function setLangChoice(choice: LangChoice): void {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    // Storage blocked: the choice lasts for this page.
  }
  current = choice === 'auto' ? browserLang() : choice;
}

/** Tests only. */
export function setLangForTest(l: Lang): void {
  current = l;
}

/**
 * A text in the player's language. The English text is the key (code stays readable); the
 * German table is `de.ts`. `{name}` places take `vars`. Missing entries fall back to English.
 */
export function t(text: string, vars?: Readonly<Record<string, string | number>>): string {
  const s = current === 'de' ? (DE[text] ?? text) : text;
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** A whole number with the language's grouping (1,500 / 1.500). */
export function num(n: number): string {
  return Math.round(n).toLocaleString(current === 'de' ? 'de-DE' : 'en-US');
}
