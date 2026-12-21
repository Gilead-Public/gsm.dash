// @ts-check
import { DAYS_PER_MONTH, esc, fmtInt, fmtPct, fmtRate } from '../util/format.js';
import { categoryShare, entryFor, isBlank, NOT_RECORDED } from '../data/distributions.js';
import { kriSettings } from './kri-groups.js';

const periods = (/** @type {number} */ days) => (days / DAYS_PER_MONTH).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * A card header's value and n / N (#32), from the study's pooled site rows at its latest snapshot (#48). Per 28 days, the rate is
 * n ÷ exposure days × 28 and N is exposure days ÷ 28, both from the unrounded sums.
 * @param {any} metric
 * @param {{ Numerator: number, Denominator: number, Metric: number | null } | null} study
 */
export function cardValue(metric, study) {
  const per28 = metric?.Display === 'per_28d';
  return {
    rate: study ? fmtRate(metric, study.Metric) : '—',
    unit: unitOf(metric),
    n: study ? fmtInt(study.Numerator) : '—',
    N: study ? (per28 ? periods(study.Denominator) : fmtInt(study.Denominator)) : '—',
  };
}

/**
 * The header value's hover (#48): n and N, each beside the catalog's label for what it counts, N in the unit the header
 * shows. Per 28 days, N is 28-day periods of exposure, so it is never named in days; the exposure days follow it.
 * @param {any} metric
 * @param {{ Numerator: number, Denominator: number, Metric: number | null } | null} study
 */
export function cardValueTip(metric, study) {
  if (!study) return null;
  const v = cardValue(metric, study);
  const denominator = metric?.Display === 'per_28d' ? `28-day periods of exposure (${fmtInt(study.Denominator)} exposure days)` : (metric?.Denominator ?? '');
  return `<b>${esc(v.unit ? `${v.rate} ${v.unit}` : v.rate)}</b><br>${esc(v.n)} · ${esc(metric?.Numerator ?? '')}<br>${esc(v.N)} · ${esc(denominator)}`;
}

/**
 * The share a metric's `header` names (#72), from the metric's breakdown rows. None when the metric's breakdown
 * options don't give the header's breakdown, which the page's notice lists: the header then shows no figure for it,
 * whatever rows the snapshot has.
 * @param {any[] | undefined} rows One metric's Reporting_Distributions rows.
 * @param {{ section: string, category: string }} header
 * @param {{ sections?: Record<string, unknown> } | null} [config] The metric's breakdown options.
 */
export const headerShare = (rows, header, config) => (config?.sections && Object.hasOwn(config.sections, header.section) ? categoryShare(rows, header.section, header.category) : null);

/**
 * A card header's value and n / N from a breakdown category's share (#72): the category's count over the breakdown's
 * Total. Null without a share, where the header says the figure isn't available.
 * @param {{ count: number, total: number, share: number } | null} share
 */
export const shareValue = (share) => (share ? { rate: fmtPct(share.share), n: fmtInt(share.count), N: fmtInt(share.total) } : null);

/**
 * That value's hover (#72): n beside the category's name as the breakdown shows it, the blank category's included, N
 * beside what the breakdown's total counts, its `of`, or the breakdown's title where it has none.
 * @param {{ count: number, total: number, share: number } | null} share
 * @param {{ section: string, category: string }} header
 * @param {{ sections?: Record<string, { title?: string, of?: string, labels?: Record<string, string>, blank?: string }> } | null} [config] The metric's breakdown options.
 */
export function shareValueTip(share, header, config) {
  const v = shareValue(share);
  if (!v) return null;
  const sc = config?.sections?.[header.section] ?? {};
  const variable = header.section.slice(header.section.indexOf(':') + 1);
  const name = isBlank(header.category) ? (sc.blank ?? NOT_RECORDED) : (entryFor(sc.labels, header.category) ?? header.category);
  return `<b>${esc(v.rate)}</b><br>${esc(v.n)} · ${esc(name)}<br>${esc(v.N)} · ${esc(sc.of ?? `${sc.title ?? variable}, total`)}`;
}

/**
 * A rate as the header writes it, unit included: "0.86 per 28 days", "3.7%".
 * @param {any} metric
 * @param {number | null} rate
 */
export function cardRate(metric, rate) {
  const unit = unitOf(metric);
  return unit ? `${fmtRate(metric, rate)} ${unit}` : fmtRate(metric, rate);
}

/**
 * The unit after a rate per 28 days, from configuration; none for a proportion.
 * @param {any} metric
 */
const unitOf = (metric) => (metric?.Display === 'per_28d' ? kriSettings(metric).unit : null);
