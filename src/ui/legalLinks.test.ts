import { describe, expect, it } from 'vitest';
import { LEGAL_LINKS, legalLinksHtml } from './legalLinks';

describe('legal links', () => {
  it('point at the portfolio site, over https', () => {
    expect(LEGAL_LINKS.map((l) => l.href)).toEqual([
      'https://alexgaitanidis.de/impressum.html',
      'https://alexgaitanidis.de/datenschutz.html#recoil',
    ]);
  });

  it('open in a new tab without handing over the opener', () => {
    const html = legalLinksHtml('x');
    expect(html.match(/target="_blank" rel="noopener"/g)).toHaveLength(2);
    expect(html).toContain('>Impressum</a>');
    expect(html).toContain('>Datenschutz</a>');
    expect(html.startsWith('<nav class="x"')).toBe(true);
  });
});
