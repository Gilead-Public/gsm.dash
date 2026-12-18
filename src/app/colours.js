// @ts-check
// A reader's own header, row and breakdown bar colours (#46): each used as picked, in both themes; a header's or row's
// text black or white, whichever contrasts more with it. They are kept in the browser, never in a link; the page's own
// colours stand until picked.

export const COLOUR_KEY = 'gsm.dash:colours';
const LIGHT_TEXT = '#ffffff';
const DARK_TEXT = '#000000';

/** The custom properties a pick sets; the stylesheet gives each theme's defaults. */
const BAR_VARS = ['num', 'den'].flatMap((s) => [`--bar-${s}`, ...['light', 'dark'].flatMap((t) => [`--bar-${s}-1-${t}`, `--bar-${s}-2-${t}`])]);
export const COLOUR_VARS = ['--hdr', '--on-hdr', '--hdr-shade', '--row', '--on-row', '--row-wash-light', '--row-wash-dark', '--row-shared-light', '--row-shared-dark', ...BAR_VARS];

/** Each theme's card and the inks and group line Group tint's wash must keep: text 4.5:1, the line 3:1 (#58). */
const THEMES = {
  light: { panel: '#ffffff', zebra: '#eef2f0', texts: ['#1b2320', '#55605b', '#5f6a65'], line: '#6f7d77' },
  dark: { panel: '#1b222c', zebra: '#232c37', texts: ['#eef2f6', '#c8d0da', '#9aa6b3'], line: '#7c8da1' },
};

/**
 * `numerator` and `denominator` colour a study report's breakdown bars counted from the numerator and shared out of the
 * denominator.
 * @typedef {{ headers: string | null, rows: string | null, numerator: string | null, denominator: string | null }} Colours
 */
export const NO_COLOURS = Object.freeze({ headers: null, rows: null, numerator: null, denominator: null });

const HEX = /^#[0-9a-f]{6}$/i;

/** @param {string} hex */
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** @param {string} hex */
const luminance = (hex) => {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * WCAG's contrast ratio of two colours.
 * @param {string} a
 * @param {string} b
 */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The text that reads best on a colour: white or black. One of the two always reaches about 4.6:1.
 * @param {string} hex
 */
export const textOn = (hex) => (contrast(hex, LIGHT_TEXT) >= contrast(hex, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT);

/**
 * @param {string} a
 * @param {string} b
 * @param {number} t How much of `a`.
 */
const mix = (a, b, t) => `#${channels(a).map((v, i) => Math.round(v * t + channels(b)[i] * (1 - t)).toString(16).padStart(2, '0')).join('')}`;

/**
 * Group tint's washes of a row colour on a theme's card (#58): `shared`, for the cells Row stripes also tints, the
 * stripe's colour with as much as 22% of the row colour, so it is further from the card than the stripe; and `wash`,
 * for the other tinted cells, as much as 16% of it on the card, held nearer the card than `shared`. Each is weaker where
 * the theme's inks or group line would no longer read on it.
 * @param {string} row
 * @param {keyof typeof THEMES} theme
 */
export function washesOf(row, theme) {
  const { panel, zebra, texts, line } = THEMES[theme];
  const reads = (/** @type {string} */ c) => texts.every((t) => contrast(t, c) >= 4.5) && contrast(line, c) >= 3;
  const apart = (/** @type {string} */ c) => contrast(panel, c);
  let s = 22;
  while (s > 0 && !reads(mix(row, zebra, s / 100))) s--;
  // A row colour nearer the card than the stripe adds nothing to it.
  const shared = apart(mix(row, zebra, s / 100)) > apart(zebra) ? mix(row, zebra, s / 100) : zebra;
  let w = 16;
  while (w > 0 && (!reads(mix(row, panel, w / 100)) || apart(mix(row, panel, w / 100)) >= apart(shared))) w--;
  return { wash: mix(row, panel, w / 100), shared };
}

/**
 * @param {string} row
 * @param {keyof typeof THEMES} theme
 */
export const washOf = (row, theme) => washesOf(row, theme).wash;

/** How far apart a split bar's pick and its two shades are kept: a luminance contrast of at least this. */
const SHADE_APART = 1.3;

/**
 * The two shades a Bars layout's split bar takes after a reader's pick, on a theme's card (#46): a lighter one toward the
 * card and a darker one toward the ink, as the page's own are, or, where the pick leaves no room one way, both the
 * other way, so the pick and each shade stay apart.
 * @param {string} pick
 * @param {keyof typeof THEMES} theme
 * @returns {[string, string]}
 */
export function shadesOf(pick, theme) {
  const { panel, texts: [ink] } = THEMES[theme];
  /** @type {string[]} */
  const out = [];
  for (const c of [mix(pick, panel, 0.65), mix(pick, ink, 0.55), mix(pick, panel, 0.35), mix(pick, ink, 0.3), mix(pick, panel, 0.1), mix(pick, ink, 0.1)]) {
    if (out.length < 2 && [pick, ...out].every((o) => contrast(c, o) >= SHADE_APART)) out.push(c);
  }
  return [out[0], out[1]];
}

/**
 * The custom properties for a reader's picks: each picked colour, the text that reads on a header or row colour, for
 * the headers the colour a shade moves towards, away from their text, and for a bar pick its split bars' shades.
 * @param {Partial<Colours>} colours
 * @returns {Record<string, string>}
 */
export function colourVars({ headers, rows, numerator, denominator }) {
  /** @type {Record<string, string>} */
  const out = {};
  if (headers && HEX.test(headers)) {
    out['--hdr'] = headers;
    out['--on-hdr'] = textOn(headers);
    out['--hdr-shade'] = out['--on-hdr'] === LIGHT_TEXT ? '#000000' : '#ffffff';
  }
  if (rows && HEX.test(rows)) {
    out['--row'] = rows;
    out['--on-row'] = textOn(rows);
    for (const theme of /** @type {const} */ (['light', 'dark'])) {
      const { wash, shared } = washesOf(rows, theme);
      out[`--row-wash-${theme}`] = wash;
      out[`--row-shared-${theme}`] = shared;
    }
  }
  for (const [s, pick] of /** @type {const} */ ([['num', numerator], ['den', denominator]])) {
    if (!pick || !HEX.test(pick)) continue;
    out[`--bar-${s}`] = pick;
    for (const theme of /** @type {const} */ (['light', 'dark'])) {
      const [one, two] = shadesOf(pick, theme);
      out[`--bar-${s}-1-${theme}`] = one;
      out[`--bar-${s}-2-${theme}`] = two;
    }
  }
  return out;
}

/**
 * @param {Storage | null} storage
 * @returns {Colours}
 */
export function readColours(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(COLOUR_KEY) ?? 'null');
    const valid = (/** @type {unknown} */ v) => (typeof v === 'string' && HEX.test(v) ? v : null);
    return { headers: valid(saved?.headers), rows: valid(saved?.rows), numerator: valid(saved?.numerator), denominator: valid(saved?.denominator) };
  } catch {
    return { ...NO_COLOURS };
  }
}

/**
 * Keeps the picks, with the properties they set, so the page can apply them before it draws; forgets them when none is
 * left. Says whether the browser kept them.
 * @param {Storage | null} storage
 * @param {Colours} colours
 * @returns {boolean}
 */
export function writeColours(storage, colours) {
  try {
    if (!storage) return false;
    if (!Object.values(colours).some(Boolean)) storage.removeItem(COLOUR_KEY);
    else storage.setItem(COLOUR_KEY, JSON.stringify({ ...colours, vars: colourVars(colours) }));
    return true;
  } catch {
    // Storage refused or full: the picks last until the page closes.
    return false;
  }
}

/**
 * Sets the picks' properties on the page, clearing any it no longer has. A bar pick also marks the page
 * (`data-bar-num`, `data-bar-den`), so its bars are drawn solid and a split bar's shades are made from it.
 * @param {Colours} colours
 */
export function applyColours(colours) {
  const root = document.documentElement;
  const vars = colourVars(colours);
  for (const key of COLOUR_VARS) root.style.removeProperty(key);
  for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
  for (const key of ['--bar-num', '--bar-den']) root.toggleAttribute(`data-${key.slice(2)}`, key in vars);
}
