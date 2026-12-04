// @ts-check
import { registerWidget } from './registry.js';
import { esc, fmtPct } from '../util/format.js';
import { stackedBarHtml } from './stacked-bar.js';
import { flagDistribution } from '../data/rollup.js';

// The compact standard-KRI widget (#32): how the study's sites are flagged at the visit shown.

const FLAGS = /** @type {const} */ ([
  ['red', 'Red'],
  ['amber', 'Amber'],
  ['green', 'Green'],
  ['na', 'No flag'],
]);

/**
 * How the metric's sites are flagged; every percentage is out of all its sites, those without a flag included. The
 * card's header carries the rate and n / N (#32).
 * @param {Array<{ Flag: number | null }>} siteRows
 */
export function kriFlags(siteRows) {
  const f = flagDistribution(siteRows ?? []);
  return FLAGS.map(([key, label]) => ({ key, label, count: f[key], percent: f.total > 0 ? fmtPct(f[key] / f.total) : '—' }));
}

/**
 * The flags as one bar, each segment as wide as its share of the sites, with each flag's share and count beneath, No
 * flag included (#32).
 */
export function renderKriSummary(el, data) {
  const flags = kriFlags(data.siteRows);
  const total = flags.reduce((sum, f) => sum + f.count, 0);
  const segments = flags.map((f) => ({
    key: f.key,
    label: f.label,
    count: f.count,
    cls: `flag-${f.key}`,
    value: `${f.percent} (${f.count})`,
    tip: `<b>${esc(f.label)}</b>: ${f.count} of ${total} sites (${f.percent})`,
  }));
  el.innerHTML = stackedBarHtml(segments, { wrap: 'flag-summary', bar: 'flag-bar', key: 'flag-key', label: 'Sites by flag', name: 'flag' });
}

registerWidget({
  name: 'kri-summary',
  label: 'Summary',
  version: '0.1.0',
  dataSpec: { results: 'self' },
  render: renderKriSummary,
});
