// @ts-check
// A metric's breakdown options (#10), from the study document's `breakdowns` (#52): business labels for each
// Source × Variable section (`of` names the population its total counts, as in "% of 366 enrolled", #48), which variables are
// statuses (coloured) rather than reasons (uncoloured), and top-N collapsing. `ties: 'alphabetical'` orders equal counts
// by name (#19). `labels` names categories the pipeline sends as codes, and `blank` the blank category (#10).

/** @typedef {{ title?: string, of?: string, topN?: number, ties?: 'alphabetical', labels?: Record<string, string>, blank?: string }} SectionConfig */
/** @typedef {{ statusVariables?: string[], colours?: Record<string, string>, topN?: number, sections: Record<string, SectionConfig> }} BreakdownConfig */

/**
 * The keys of `breakdowns` that name a metric. A key names the first catalog metric whose ID or MetricID it is, as
 * panels name metrics (#12), so one key never reaches two metrics.
 * @param {Record<string, BreakdownConfig> | null | undefined} breakdowns
 * @param {any} metric
 * @param {any[]} [catalog] Every catalog metric; the metric alone without it.
 * @returns {string[]}
 */
export const breakdownKeys = (breakdowns, metric, catalog = metric ? [metric] : []) =>
  metric ? Object.keys(breakdowns ?? {}).filter((k) => catalog.find((c) => c.ID === k || c.MetricID === k)?.MetricID === metric.MetricID) : [];

/**
 * A metric's breakdown options: its entry in `breakdowns`, with the catalog's options merged over it, their sections
 * added to its own (#12). Null when the metric has no entry, or one under each of its names.
 * @param {any} metric
 * @param {Record<string, BreakdownConfig> | null | undefined} breakdowns
 * @param {Record<string, any>} [override]
 * @param {any[]} [catalog] Every catalog metric, which `breakdowns` keys name (see breakdownKeys).
 * @returns {BreakdownConfig & Record<string, any> | null}
 */
export function distributionConfig(metric, breakdowns, override = {}, catalog = undefined) {
  const keys = breakdownKeys(breakdowns, metric, catalog);
  if (keys.length !== 1) return null;
  const base = /** @type {Record<string, BreakdownConfig>} */ (breakdowns)[keys[0]];
  return { ...base, ...override, sections: { ...base.sections, ...(override.sections ?? {}) } };
}
