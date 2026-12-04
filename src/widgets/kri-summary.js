// @ts-check
import { registerWidget } from './registry.js';
import { esc, fmtPct } from '../util/format.js';
import { flagLevels } from '../data/rollup.js';
import { openOverlay } from './overlay.js';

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
 * segment's hover and the bar's accessible name give every count; the host refits them when its box changes size. A
 * metric without site results says so in place of the bar. A click on the bar opens Sites by flag.
 * @param {HTMLElement} el
 * @param {{ metric?: any, date?: string | null, siteRows?: Array<{ Flag: number | null }> }} data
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
    .map((f) => `<i class="flag-${f.colour}" data-flag="${f.key}" data-count="${f.count}" style="flex-grow: ${f.count}" data-tip="${esc(`<b>${esc(f.label)}</b><br>${f.count} of ${total} sites (${f.percent})<br><span class="tip-muted">Click for every flag level</span>`)}"><span class="n">${f.count}</span></i>`)
    .join('');
  el.innerHTML = `<div class="flag-summary"><div class="flag-bar" role="img" aria-label="${esc(name)}">${segments}</div></div>`;
  fitCounts(el);
  el.querySelector?.('.flag-bar')?.addEventListener('click', () => {
    const opener = /** @type {HTMLElement | null} */ (el.closest('.panel-block, .tile')?.querySelector('.flag-open') ?? null);
    openSitesByFlag({ metric: data.metric, siteRows: data.siteRows ?? [], date: data.date ?? null, opener });
  });
}

/**
 * Shows each segment's count inside it only where it fits with 5px either side, putting back one that now fits (#32).
 * @param {HTMLElement} el
 */
export function fitCounts(el) {
  for (const seg of el.querySelectorAll?.('.flag-bar > i') ?? []) {
    let count = /** @type {HTMLElement | null} */ (seg.querySelector('.n'));
    if (!count) {
      count = document.createElement('span');
      count.className = 'n';
      count.textContent = seg.getAttribute('data-count');
      seg.append(count);
    }
    if (count.getBoundingClientRect().width + 10 > seg.getBoundingClientRect().width) count.remove();
  }
}

/**
 * Sites by flag's body: every flag level in `kriFlags`'s order, a level without sites included and dimmed, each its own
 * bar as long as its share of all the metric's sites, with that share and its count; then how many sites are flagged,
 * below and above expected (#32).
 * @param {Array<{ Flag: number | null }>} siteRows
 */
export function sitesByFlagHtml(siteRows) {
  const flags = kriFlags(siteRows);
  const total = siteRows.length;
  const count = (/** @type {string[]} */ keys) => flags.filter((f) => keys.includes(f.key)).reduce((sum, f) => sum + f.count, 0);
  const below = count(['red-below', 'amber-below']);
  const above = count(['amber-above', 'red-above']);
  const rows = flags
    .map((f) => `<div class="dist-row${f.count ? '' : ' zero'}" role="listitem" data-flag="${f.key}" aria-label="${esc(`${f.label}: ${f.percent}, ${f.count} of ${total} sites`)}"><span class="lbl">${esc(f.label)}</span><div class="btrack" aria-hidden="true"><div class="b flag-${f.colour}" style="width: ${total ? (100 * f.count) / total : 0}%"></div></div><span class="v">${f.percent} <span class="vn">(${f.count})</span></span></div>`)
    .join('');
  const share = total ? fmtPct((below + above) / total) : '—';
  return `<div class="dist-bars sites-by-flag" role="list">${rows}</div><div class="sites-by-flag-foot">${below + above} of ${total} sites flagged (${share}): ${below} below expected, ${above} above.</div>`;
}

/**
 * Opens Sites by flag for a metric's sites at `date`; closing it returns focus to `opener` (#32).
 * @param {{ metric: any, siteRows: Array<{ Flag: number | null }>, date: string | null, opener?: HTMLElement | null }} options
 */
export function openSitesByFlag({ metric, siteRows, date, opener = null }) {
  const total = siteRows.length;
  openOverlay({
    title: `${metric?.Metric ?? 'Metric'}: sites by flag`,
    subtitle: `${total} sites at ${date ?? '—'}. Each bar is a share of all ${total} sites, those without a flag included.`,
    label: 'Sites at each flag level',
    narrow: true,
    opener,
    draw: (body) => {
      body.innerHTML = sitesByFlagHtml(siteRows);
    },
  });
}

registerWidget({
  name: 'kri-summary',
  label: 'Summary',
  version: '0.2.0',
  dataSpec: { results: 'self' },
  refit: fitCounts,
  render: renderKriSummary,
});
