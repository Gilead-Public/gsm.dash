// @ts-check
import { registerWidget } from './registry.js';
import { esc, fmtPct } from '../util/format.js';
import { flagLevels } from '../data/rollup.js';

// The compact standard-KRI widget (#32): how the study's sites are flagged at the visit shown.

const LEVELS = /** @type {const} */ ([
  ['red-below', 'red', 'Red', 'below expected'],
  ['amber-below', 'amber', 'Amber', 'below expected'],
  ['green', 'green', 'Green', ''],
  ['amber-above', 'amber', 'Amber', 'above expected'],
  ['red-above', 'red', 'Red', 'above expected'],
  ['na', 'na', 'No flag', ''],
]);

/**
 * The metric's sites at each flag level, from furthest below expected to furthest above, then those without a flag.
 * Every percentage is out of all its sites, those without a flag included (#32).
 * @param {Array<{ Flag: number | null }>} siteRows
 */
export function kriFlags(siteRows) {
  const f = flagLevels(siteRows ?? []);
  return LEVELS.map(([key, colour, label, direction]) => ({
    key,
    colour,
    label: direction ? `${label}, ${direction}` : label,
    count: f[key],
    percent: f.total > 0 ? fmtPct(f[key] / f.total) : '—',
  }));
}

/**
 * The flags as one bar, each level with sites a segment as wide as its share of them, in `kriFlags`'s order; a tick
 * marks the middle of Green (#32). A count is drawn inside its segment only where it fits with 5px either side; the
 * segment's hover and the bar's accessible name give every count. The host redraws it when its box changes size. A
 * metric without site results says so in place of the bar.
 * @param {HTMLElement} el
 * @param {{ siteRows?: Array<{ Flag: number | null }> }} data
 */
export function renderKriSummary(el, data) {
  const flags = kriFlags(data.siteRows ?? []);
  const total = flags.reduce((sum, f) => sum + f.count, 0);
  if (!total) {
    el.innerHTML = '<div class="flag-summary"><div class="nd">No sites</div></div>';
    return;
  }
  const shown = flags.filter((f) => f.count > 0);
  const name = `Sites by flag, ${total} sites: ${shown.map((f) => `${f.label} ${f.count}`).join('; ')}`;
  const segments = shown
    .map((f) => `<i class="flag-${f.colour}" data-flag="${f.key}" data-count="${f.count}" style="flex-grow: ${f.count}" data-tip="${esc(`<b>${esc(f.label)}</b><br>${f.count} of ${total} sites (${f.percent})`)}"><span class="n">${f.count}</span></i>`)
    .join('');
  el.innerHTML = `<div class="flag-summary"><div class="flag-bar" role="img" aria-label="${esc(name)}">${segments}</div></div>`;
  for (const seg of el.querySelectorAll?.('.flag-bar > i') ?? []) {
    const count = /** @type {HTMLElement} */ (seg.querySelector('.n'));
    if (count.getBoundingClientRect().width + 10 > seg.getBoundingClientRect().width) count.remove();
  }
}

registerWidget({
  name: 'kri-summary',
  label: 'Summary',
  version: '0.2.0',
  dataSpec: { results: 'self' },
  fits: true,
  render: renderKriSummary,
});
