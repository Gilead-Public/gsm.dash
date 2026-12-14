// @ts-check
// The Admin panel's settings (#46), a demo tool. They live in the address only, so a reload and the links between
// reports carry them in any browser; removing the panel means removing this module, AdminPanel.jsx and their CSS.
/** @typedef {import('../config/panels.js').PanelSpec} PanelSpec */
/** @typedef {[string, string, Array<[string, string]>]} Setting [param, default, choices] */

/** The panel each layout setting overrides (#46, #10), by its id in the study's panels. @type {Record<string, string>} */
export const ADMIN_LAYOUTS = { deaths: 'premature-deaths', eligibility: 'eligibility' };

const NAMES = { stacked: 'Stacked', wide: 'Side by side', bars: 'Bars', separate: 'Separate' };
/** @type {Array<[string, string]>} */
const LAYOUTS = [['auto', 'Default'], ...Object.entries(NAMES)];

/** @type {Setting[]} */
export const ADMIN_SETTINGS = [
  ['theme', 'auto', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']]],
  ['header', 'word', [['word', 'COD wordmark'], ['mark', 'Fish mark'], ['full', 'Full logo']]],
  ['perrow', '4', [['3', '3'], ['4', '4'], ['5', '5']]],
  ['cfgpanel', 'popover', [['popover', 'Popover'], ['side', 'Side panel']]],
  ['units', 'hidden', [['hidden', 'Hidden'], ['shown', 'Shown']]],
  ['labels', 'short', [['abbr', 'Abbreviation'], ['short', 'Short name'], ['full', 'Full name']]],
  ['grouptint', 'off', [['off', 'Off'], ['on', 'On']]],
  ['stripes', 'off', [['off', 'Off'], ['on', 'On']]],
  ['cycle', 'shown', [['shown', 'Shown'], ['hidden', 'Hidden']]],
  ['combine', 'on', [['off', 'Off'], ['on', 'On']]],
  ['charts', 'off', [['off', 'Off'], ['on', 'On']]],
  ['deaths', 'auto', LAYOUTS],
  ['optional', 'shown', [['shown', 'Shown'], ['hidden', 'Hidden']]],
  ['eligibility', 'auto', LAYOUTS],
  ['eyebrow', 'above', [['band', 'In the band'], ['above', 'Above the card']]],
  ['eyebrows', 'combined', [['combined', 'Combined cards'], ['every', 'Every card']]],
];

/** Admin parameters no longer read (#46): neither a setting nor part of the portfolio's view. */
export const RETIRED_ADMIN_KEYS = ['deathparts', 'heads'];

/** @type {Record<string, string>} */
export const ADMIN_LABELS = { theme: 'Theme', header: 'Header', perrow: 'Study cards per row, at most', cfgpanel: 'Config opens as', units: 'Column units', labels: 'Metric labels', grouptint: 'Group tint', stripes: 'Row stripes', cycle: 'Cycle notice', combine: 'Combine similar KRI cards', charts: 'Charts', deaths: 'Premature deaths', optional: 'Optional breakdowns', eligibility: 'Eligibility', eyebrow: 'Eyebrow', eyebrows: 'Eyebrow on' };

/** Whether the panels mark any breakdown hidden (#52). @param {PanelSpec[] | null | undefined} panels */
const hidesBreakdowns = (panels) => (panels ?? []).some((p) => p.metrics.some((m) => (m.widgets ?? []).some((w) => w.type === 'distribution' && w.hidden)));

/**
 * The settings the Admin panel shows. A layout setting shows only when the study's panels include its panel, its
 * default named for that panel's layout (the first's, when two share the id), and Optional breakdowns only when they
 * mark a breakdown hidden; the portfolio, which has no panels, shows none of the three. Cycle notice shows only on the
 * portfolio, the one report with a cycle notice (#14). The address keeps a setting's value either way.
 * @param {PanelSpec[] | null | undefined} panels
 * @returns {Setting[]}
 */
export function shownSettings(panels) {
  return ADMIN_SETTINGS.flatMap(([key, fallback, choices]) => {
    if (key === 'optional') return hidesBreakdowns(panels) ? [[key, fallback, choices]] : [];
    if (key === 'cycle') return panels == null ? [[key, fallback, choices]] : [];
    if (key === 'eyebrow' || key === 'eyebrows') return panels?.length ? [[key, fallback, choices]] : [];
    if (!Object.hasOwn(ADMIN_LAYOUTS, key)) return [[key, fallback, choices]];
    const panel = panels?.find((p) => p.id === ADMIN_LAYOUTS[key]);
    if (!panel) return [];
    const named = /** @type {Array<[string, string]>} */ (choices.map(([value, label]) => [value, value === 'auto' ? `Default (${NAMES[panel.layout ?? 'stacked']})` : label]));
    return [[key, fallback, named]];
  });
}

/**
 * The settings an address holds; a missing or unknown value is the setting's default.
 * @param {URLSearchParams} params
 * @returns {Record<string, string>}
 */
export function readAdmin(params) {
  return Object.fromEntries(
    ADMIN_SETTINGS.map(([key, fallback, choices]) => {
      const value = params.get(key) ?? '';
      return [key, choices.some(([choice]) => choice === value) ? value : fallback];
    }),
  );
}

/**
 * Writes each setting that differs from its default into `params`, and removes the others. Every other param is left
 * as it is.
 * @param {URLSearchParams} params
 * @param {Record<string, string>} admin
 */
export function writeAdmin(params, admin) {
  for (const [key, fallback] of ADMIN_SETTINGS) {
    if (admin[key] !== fallback) params.set(key, admin[key]);
    else params.delete(key);
  }
  return params;
}

/**
 * Applies the settings that act on the page as a whole: the theme, and the study grid's cards per row.
 * @param {Record<string, string>} admin
 */
export function applyAdmin(admin) {
  const root = document.documentElement;
  if (admin.theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = admin.theme;
  if (admin.header === 'word') delete root.dataset.header;
  else root.dataset.header = admin.header;
  if (admin.eyebrow === 'above') root.dataset.eyebrow = 'above';
  else delete root.dataset.eyebrow;
  root.style.setProperty('--per-row', admin.perrow);
}
