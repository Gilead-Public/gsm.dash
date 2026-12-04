// @ts-check
// E01, the portfolio status strip (enhancements prototype): the enrolled population, then one tile per metric group
// with each metric's portfolio value. Every value is the table's Portfolio total row, so the strip follows the
// filters and the as-of date as the table does. Tooltip text is HTML for the shared hover tooltip.
import { cellTip, popTip, tableRows } from './portfolio-table.js';

/** Each group's icon by its name, the first match winning; a group no pattern names gets the generic one. */
const ICON_RULES = /** @type {Array<[RegExp, string]>} */ ([
  [/dispos/i, 'disposition'],
  [/\bip\b|investigational|drug|dosing/i, 'ip'],
  [/early|death/i, 'events'],
  [/eligib|integrity|strat/i, 'eligibility'],
  [/endpoint|efficacy/i, 'endpoints'],
  [/deviation/i, 'deviations'],
  [/safety|adverse/i, 'safety'],
  [/data|quer/i, 'data'],
]);

/** @param {string} name A metric group's name. */
export const iconFor = (name) => ICON_RULES.find(([re]) => re.test(name))?.[1] ?? 'group';

/**
 * The strip's content for the store's state.
 * @param {any} store
 */
export function statusStrip(store) {
  const { filtered, latest, total } = tableRows(store);
  const labels = store.state.admin.labels;
  const population = total.population();
  const reported = filtered.filter((/** @type {any} */ s) => latest.has(s.StudyID)).length;
  return {
    population,
    reported,
    studies: store.studies.length,
    popTip: popTip('Portfolio total', population, reported),
    groups: store.metricCategories(store.visibleMetrics()).map((/** @type {any} */ g) => ({
      name: g.category,
      icon: iconFor(g.category),
      metrics: g.metrics.map((/** @type {any} */ m) => {
        const rollup = total.rollup(m.MetricID);
        return { metric: m, rollup, tip: cellTip(rollup, m, `Portfolio total · ${m.Abbreviation}`, labels) };
      }),
    })),
  };
}
