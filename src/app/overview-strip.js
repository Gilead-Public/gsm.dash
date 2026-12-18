// @ts-check
// The overview strip above the portfolio table (#61): enrolled participants, then a tile per metric group with each
// visible metric's portfolio value. Every number and hover is the Portfolio total row's, so the strip follows the
// filters, the hidden metrics and the as-of date as the table does.
import { cellTip, popTip } from './portfolio-table.js';
import { metricLabel } from '../util/format.js';

/**
 * The strip's content for the store's state.
 * @param {any} store
 * @param {ReturnType<typeof import('./portfolio-table.js').tableRows>} rows The table's rows, whose total it reads.
 */
export function overviewStrip(store, { filtered, latest, total }) {
  const { labels } = store.state.admin;
  const population = total.population();
  const reported = filtered.filter((/** @type {any} */ s) => latest.has(s.StudyID)).length;
  return {
    enrolled: /** @type {number | null} */ (population.enrolled),
    reported,
    // Every study in the portfolio, off-cycle ones included (#14).
    studies: store.historyStudies.length,
    tip: popTip(total.label, population, reported),
    groups: store.metricCategories().map((/** @type {{ category: string, metrics: any[] }} */ g) => ({
      name: g.category,
      icon: /** @type {string} */ (store.groupIcon(g.category)),
      metrics: g.metrics.map((m) => {
        const rollup = total.rollup(m.MetricID);
        return { metric: m, rollup, tip: cellTip(rollup, m, `${total.label} · ${metricLabel(m, labels)}`, labels) };
      }),
    })),
  };
}
