// @ts-check
// Independent expectation of a breakdown category's share at study level (#72), written from the issue and sharing no
// code with src/: over the study's site rows for one breakdown, the category's counts added up, and each site's Total
// taken once and added up, then one divided by the other. A blank value arrives as the category "Not recorded" or, in
// older data, as null; a breakdown shows the two as one category, so the blank category's count is both.

/**
 * @param {Array<{ GroupID: string, GroupLevel: string, MetricID: string, Source: string, Variable: string, Category: string | null, Count: number, Total: number }>} rows A snapshot's breakdown rows.
 * @param {string} metricId
 * @param {string} section The breakdown, as `Source:Variable`.
 * @param {string} category "Not recorded" for the blank category.
 * @returns {{ n: number, N: number, percent: string, nd: string } | null} Null when no site has rows for the breakdown,
 *   or the sites' Totals add up to 0: there is nothing to divide by.
 */
export function expectedShare(rows, metricId, section, category) {
  const colon = section.indexOf(':');
  const [source, variable] = [section.slice(0, colon), section.slice(colon + 1)];
  const wanted = category === 'Not recorded' ? [null, 'Not recorded'] : [category];
  /** @type {Record<string, number>} */
  const totals = {};
  let n = 0;
  for (const r of rows ?? []) {
    if (r.GroupLevel !== 'Site' || r.MetricID !== metricId || r.Source !== source || r.Variable !== variable) continue;
    totals[r.GroupID] = r.Total;
    if (wanted.includes(r.Category)) n += r.Count;
  }
  const perSite = Object.values(totals);
  const N = perSite.reduce((a, b) => a + b, 0);
  if (!perSite.length || N === 0) return null;
  return { n, N, percent: `${((100 * n) / N).toFixed(1)}%`, nd: `${n.toLocaleString('en-US')} / ${N.toLocaleString('en-US')}` };
}
