// @ts-check
// Independent expectation of a summary table (#10, widget 4), for double programming. Written from the issue's rules,
// sharing no code with src/: one pass over the site rows into plain totals, then each cell read off them.

/**
 * @param {Array<{ GroupLevel?: string, Source: string, Variable: string, Category: string | null, Count: number }> | undefined} rows
 *   one metric's distribution rows, or undefined when the snapshot publishes none
 * @param {Array<{ GroupLevel?: string, Numerator: number, Denominator: number }>} results the metric's result rows
 * @param {{ rows: { section: string, categories: string[], labels?: string[] }, columns: Array<{ label: string, total?: { section: string, category: string }, byRow?: string }> }} spec
 * @returns {{ empty: string } | { columns: string[], rows: Array<{ label: string, cells: Array<{ count: number | null, percent: number | null, missing?: string }> }> }}
 */
export function expectedTable(rows, results, spec) {
  if (rows === undefined) return { empty: 'not-published' };
  const sites = results.filter((r) => r.GroupLevel === 'Site');
  const N = sites.length ? sites.reduce((a, r) => a + r.Denominator, 0) : null;
  const deaths = sites.length ? sites.reduce((a, r) => a + r.Numerator, 0) : null;
  /** @type {Record<string, Record<string, number>>} */
  const counts = {};
  for (const r of rows) {
    if (r.GroupLevel !== 'Site') continue;
    const section = `${r.Source}:${r.Variable}`;
    counts[section] ??= {};
    const name = r.Category ?? '';
    counts[section][name] = (counts[section][name] ?? 0) + r.Count;
  }
  const noDeaths = Object.keys(counts).length === 0 && deaths === 0;
  if (Object.keys(counts).length === 0 && !noDeaths) return { empty: 'no-rows' };
  /**
   * A cell: a count with its share of N, or no count and why: 'by-row' when a per-row value has no published source,
   * 'not-published' when the column's own section is missing.
   * @param {string | undefined} section
   * @param {string} category
   * @param {string} why
   */
  const read = (section, category, why) => {
    /** @type {number | null} */
    let n = null;
    if (noDeaths) n = 0;
    else if (section !== undefined && counts[section] !== undefined) n = counts[section][category] ?? 0;
    if (n === null) return { count: null, percent: null, missing: why };
    return { count: n, percent: N === null || N === 0 ? null : n / N };
  };
  const windows = spec.rows.categories;
  const columns = spec.columns.map((c) => {
    let byWindow;
    if (c.byRow !== undefined) byWindow = windows.map((w) => read(c.byRow, w, 'by-row'));
    else if (c.total !== undefined) byWindow = windows.map((w) => read(undefined, w, 'by-row'));
    else byWindow = windows.map((w) => read(spec.rows.section, w, 'not-published'));
    let total;
    if (c.total !== undefined) total = read(c.total.section, c.total.category, 'not-published');
    else {
      // A Total summed from cells that can't all be filled isn't published.
      const filled = byWindow.every((x) => x.count !== null);
      const sum = byWindow.reduce((a, x) => a + (x.count ?? 0), 0);
      total = filled ? { count: sum, percent: N === null || N === 0 ? null : sum / N } : { count: null, percent: null, missing: 'not-published' };
    }
    return { total, byWindow };
  });
  return {
    columns: spec.columns.map((c) => c.label),
    rows: [
      { label: 'Total', cells: columns.map((c) => c.total) },
      ...windows.map((w, i) => ({ label: spec.rows.labels?.[i] ?? w, cells: columns.map((c) => c.byWindow[i]) })),
    ],
  };
}
