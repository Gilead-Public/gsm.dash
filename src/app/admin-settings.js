// @ts-check
// The Admin panel's settings (#46), a demo tool. They live in the address only, so a reload and the links between
// reports carry them in any browser; removing the panel means removing this module, AdminPanel.jsx and their CSS.
import { ADMIN_LAYOUTS, DEFAULT_PANELS } from '../config/panels.js';

const NAMES = { stacked: 'Stacked', wide: 'Side by side', bars: 'Bars', separate: 'Separate' };

/**
 * A panel's layouts (#10). The first, the default, is the one its configuration gives, named as the default panels set
 * it; a study's own panels may set another.
 * @param {string} setting
 * @returns {Array<[string, string]>}
 */
const layouts = (setting) => {
  const configured = /** @type {keyof typeof NAMES} */ (DEFAULT_PANELS.find((p) => p.id === ADMIN_LAYOUTS[setting])?.layout ?? 'stacked');
  return [['auto', `Default (${NAMES[configured]})`], ...Object.entries(NAMES)];
};

/** @type {Array<[string, string, Array<[string, string]>]>} [param, default, choices] */
export const ADMIN_SETTINGS = [
  ['theme', 'auto', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']]],
  ['perrow', '4', [['3', '3'], ['4', '4'], ['5', '5']]],
  ['cfgpanel', 'popover', [['popover', 'Popover'], ['side', 'Side panel']]],
  ['legend', 'off', [['off', 'Off'], ['on', 'On']]],
  ['combine', 'on', [['off', 'Off'], ['on', 'On']]],
  ['charts', 'off', [['off', 'Off'], ['on', 'On']]],
  ['deaths', 'auto', layouts('deaths')],
  ['deathparts', 'hidden', [['hidden', 'Hidden'], ['shown', 'Shown']]],
  ['eligibility', 'auto', layouts('eligibility')],
];

/** @type {Record<string, string>} */
export const ADMIN_LABELS = { theme: 'Theme', perrow: 'Study cards per row, at most', cfgpanel: 'Config opens as', legend: 'Heatmap legend', combine: 'Combine similar KRI cards', charts: 'Charts', deaths: 'Premature deaths', deathparts: 'Premature death breakdowns', eligibility: 'Eligibility' };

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
  root.style.setProperty('--per-row', admin.perrow);
}
