// @ts-check
// A summary table of one metric's distributions (#10, widget 4): counts summed over sites with `sumSitesToStudy`, each
// with its share of the metric's study denominator. Kept in one function so it can be qualified as dashboard logic.
import { sectionKey, sumSitesToStudy } from './distributions.js';

/** @typedef {{ section: string, category: string }} TotalSpec */
/** @typedef {{ label: string, total?: TotalSpec, byRow?: string }} ColumnSpec */
/** @typedef {{ section: string, categories: string[], labels?: string[], title?: string, unavailable?: string }} RowsSpec */
/** @typedef {{ rows: RowsSpec, columns: ColumnSpec[], about?: string }} TableSpec */
/** @typedef {'by-row' | 'not-published'} Missing Why a cell has no count: no published per-row source, or its own source unpublished. */
/** @typedef {{ count: number | null, percent: number | null, missing?: Missing }} Cell */
/** @typedef {{ label: string, total: boolean, cells: Cell[] }} Row */
/** @typedef {{ state: 'empty', reason: 'not-published' | 'no-rows' } | { state: 'ok', denominator: number | null, columns: string[], rowTitle: string, rows: Row[] }} Table */

/**
 * The sections a table must find in its metric's breakdown configuration: its rows' and its columns' totals. A `byRow`
 * may name a distribution not yet published, so it isn't one of them.
 * @param {TableSpec} table
 */
export const tableSections = (table) => [...new Set([table.rows.section, ...table.columns.flatMap((c) => (c.total ? [c.total.section] : []))])];

/**
 * Why a well-formed table can't be drawn as configured, or null.
 * @param {TableSpec} table
 */
export function tableProblem(table) {
  const { labels, categories } = table.rows;
  const some = (/** @type {number} */ n, /** @type {string} */ one, /** @type {string} */ many) => `${n} ${n === 1 ? one : many}`;
  return labels && labels.length !== categories.length ? `its rows give ${some(labels.length, 'label', 'labels')} for ${some(categories.length, 'category', 'categories')}` : null;
}

/**
 * The table's rows: a Total row, then one per configured category of `rows.section`, counted over the site rows. A
 * column's per-row cells come from its `byRow` distribution, whose categories are the rows', or, without `byRow` or
 * `total`, from the rows' own counts. Its Total counts its `total` category, or else is the sum of its per-row cells,
 * not published when any of them is missing.
 * A configured category no site reports counts 0; a cell no published section can fill has no count and says why.
 * Percentages are of the study's Denominator; without one, counts stand alone. A metric with no site rows and no
 * numerator has nothing to count: every cell is 0.
 * @param {{ rows: any[] | undefined, study: { Numerator: number, Denominator: number } | null, table: TableSpec }} input
 * @returns {Table}
 */
export function summaryTable({ rows, study, table }) {
  if (rows === undefined) return { state: 'empty', reason: 'not-published' };
  const sites = rows.filter((r) => r.GroupLevel === 'Site');
  const none = sites.length === 0 && study?.Numerator === 0;
  if (sites.length === 0 && !none) return { state: 'empty', reason: 'no-rows' };
  const sections = new Map(sumSitesToStudy(sites).map((s) => [sectionKey(s.Source, s.Variable), s]));
  const N = study?.Denominator ?? null;
  /**
   * @param {string | undefined} key
   * @param {string} category
   * @param {Missing} missing
   * @returns {Cell}
   */
  const count = (key, category, missing) => {
    const s = key ? sections.get(key) : undefined;
    const n = none ? 0 : s ? (s.categories.find((c) => c.Category === category)?.Count ?? 0) : null;
    return n == null ? { count: null, percent: null, missing } : { count: n, percent: N != null && N > 0 ? n / N : null };
  };
  const { categories, labels = [] } = table.rows;
  const perRow = table.columns.map((c) =>
    categories.map((category) => {
      if (c.byRow) return count(c.byRow, category, 'by-row');
      if (c.total) return count(undefined, category, 'by-row');
      return count(table.rows.section, category, 'not-published');
    }),
  );
  const totals = table.columns.map((c, i) => {
    if (c.total) return count(c.total.section, c.total.category, 'not-published');
    if (perRow[i].some((x) => x.count == null)) return /** @type {Cell} */ ({ count: null, percent: null, missing: 'not-published' });
    const n = perRow[i].reduce((a, x) => a + /** @type {number} */ (x.count), 0);
    return { count: n, percent: N != null && N > 0 ? n / N : null };
  });
  /** @type {Row[]} */
  const out = [
    { label: 'Total', total: true, cells: totals },
    ...categories.map((category, r) => ({ label: labels[r] ?? category, total: false, cells: perRow.map((col) => col[r]) })),
  ];
  return { state: 'ok', denominator: N, columns: table.columns.map((c) => c.label), rowTitle: table.rows.title ?? '', rows: out };
}
