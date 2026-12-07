import { describe, it, expect } from 'vitest';
import { COLOUR_KEY, colourVars, contrast, readColours, textOn, washesOf, writeColours } from '../src/app/colours.js';

const memory = () => {
  const items = new Map();
  return { getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => void items.set(k, String(v)), removeItem: (k) => void items.delete(k), items };
};

describe("a reader's header and row colours (#46)", () => {
  it('46.14: the text on any colour is black or white, whichever contrasts more, and always reads at 4.5:1 or better (#46)', () => {
    expect([textOn('#0f6b62'), textOn('#67c1b8'), textOn('#ffff00'), textOn('#000080')]).toEqual(['#ffffff', '#000000', '#000000', '#ffffff']);
    for (let i = 0; i < 4096; i++) {
      const hex = `#${[i >> 8, (i >> 4) & 15, i & 15].map((v) => (v * 17).toString(16).padStart(2, '0')).join('')}`;
      expect(contrast(hex, textOn(hex)), hex).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("46.14: Group tint's washes of any row colour keep each theme's inks at 4.5:1 and its group line at 3:1, and the cells Row stripes shares are further from the card than the wash and the stripe (#46)", () => {
    const themes = { light: { panel: '#ffffff', zebra: '#eef2f0', texts: ['#1b2320', '#55605b', '#5f6a65'], line: '#6f7d77' }, dark: { panel: '#1b222c', zebra: '#232c37', texts: ['#eef2f6', '#c8d0da', '#9aa6b3'], line: '#7c8da1' } };
    for (let i = 0; i < 4096; i += 7) {
      const hex = `#${[i >> 8, (i >> 4) & 15, i & 15].map((v) => (v * 17).toString(16).padStart(2, '0')).join('')}`;
      for (const [theme, { panel, zebra, texts, line }] of Object.entries(themes)) {
        const { wash, shared } = washesOf(hex, /** @type {'light' | 'dark'} */ (theme));
        for (const c of [wash, shared]) {
          for (const t of texts) expect(contrast(t, c), `${hex}, ${theme}: ${t} on ${c}`).toBeGreaterThanOrEqual(4.5);
          expect(contrast(line, c), `${hex}, ${theme}: the line on ${c}`).toBeGreaterThanOrEqual(3);
        }
        expect(contrast(panel, shared) >= contrast(panel, zebra) && contrast(panel, shared) > contrast(panel, wash), `${hex}, ${theme}: shared ${shared}, wash ${wash}`).toBe(true);
      }
    }
    expect(washesOf('#cdd7df', 'light'), 'the defaults, as the stylesheet gives them').toEqual({ wash: '#f7f9fa', shared: '#e7ecec' });
    expect(washesOf('#39505f', 'dark')).toEqual({ wash: '#202934', shared: '#283440' });
  });

  it('46.14: a pick sets its colour as picked and the text on it; a header pick also sets the shade away from its text (#46)', () => {
    expect(colourVars({ headers: '#3366cc', rows: '#ffd27f' })).toMatchObject({ '--hdr': '#3366cc', '--on-hdr': '#ffffff', '--hdr-shade': '#000000', '--row': '#ffd27f', '--on-row': '#000000', '--row-wash-light': washesOf('#ffd27f', 'light').wash, '--row-wash-dark': washesOf('#ffd27f', 'dark').wash, '--row-shared-light': washesOf('#ffd27f', 'light').shared, '--row-shared-dark': washesOf('#ffd27f', 'dark').shared });
    expect(colourVars({ headers: null, rows: '#204060' })).toMatchObject({ '--row': '#204060', '--on-row': '#ffffff' });
    expect(colourVars({ headers: 'red', rows: '#12345' }), 'only six-digit hex colours').toEqual({});
  });

  it('46.14: the picks are kept in the browser, read back only when valid, and forgotten when none is left (#46)', () => {
    const storage = memory();
    expect(writeColours(storage, { headers: '#3366cc', rows: null }), 'kept').toBe(true);
    expect(readColours(storage)).toEqual({ headers: '#3366cc', rows: null });
    expect(JSON.parse(storage.items.get(COLOUR_KEY)).vars['--hdr'], 'with the properties they set').toBe('#3366cc');
    storage.setItem(COLOUR_KEY, JSON.stringify({ headers: 'url(x)', rows: '#00ff00' }));
    expect(readColours(storage)).toEqual({ headers: null, rows: '#00ff00' });
    storage.setItem(COLOUR_KEY, '{not json');
    expect(readColours(storage)).toEqual({ headers: null, rows: null });
    writeColours(storage, { headers: null, rows: null });
    expect(storage.items.has(COLOUR_KEY)).toBe(false);
    const refusing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } };
    expect(readColours(refusing)).toEqual({ headers: null, rows: null });
    expect(writeColours(refusing, { headers: '#3366cc', rows: null }), 'refused, and says so').toBe(false);
  });
});
