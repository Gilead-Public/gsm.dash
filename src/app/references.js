// @ts-check
// Unknown and inapplicable references fail visibly (#12): no widget is swapped for another. Shared by both study
// page hosts, so the wording and the rules are the same in each.
import { breakdownKeys, distributionConfig } from '../config/distributions.js';
import { esc } from '../util/format.js';
import { levelProblem, repeatedIds, repeatedPanels, widgetOptions } from './panel-widgets.js';
import { reportLinkProblem } from './report-links.js';
import { tableProblem, tableSections } from '../data/summary-table.js';
import { getWidget, resolveWidget } from '../widgets/registry.js';
import { DETAIL_TABS, EXEC_ALLOW_LIST } from './study-page-spec.js';

/** @typedef {{ reference: string, reason: string }} Problem */

/** @param {Problem} problem */
export const problemText = (problem) => `${problem.reference}: ${problem.reason}.`;

const warned = new Set();

/**
 * Logs each problem once per page, however often the page re-renders.
 * @param {Problem} problem
 */
export function warnOnce(problem) {
  const text = problemText(problem);
  if (warned.has(text)) return;
  warned.add(text);
  console.warn(`[gsm.dash] ${text}`);
}

/**
 * A view in a tile or the drill-in panel: the widget to render, or the problem to show in its place.
 * @param {string} name
 * @param {any} [metric]
 * @param {object} [config]
 * @returns {{ def: any, problem: null } | { def: null, problem: Problem }}
 */
export function resolveView(name, metric, config) {
  const { def, reason } = resolveWidget(name, EXEC_ALLOW_LIST, metric, config);
  if (def || reason === null) return { def, problem: null };
  const problem = { reference: metric ? `Widget "${name}" for ${metric.Abbreviation} (${metric.MetricID})` : `Widget "${name}"`, reason };
  warnOnce(problem);
  return { def: null, problem };
}

/** The tile views the pager offered (#35): a catalog entry that still names one is listed in the notice (#12). */
export const RETIRED_VIEWS = ['scalar-tile', 'trend-mini', 'flag-dist', 'bar-outliers', 'link-out'];

/**
 * References in configuration that no card can show: metric IDs the catalog doesn't have, view options for widgets
 * that don't exist, and the catalog inputs the tile pager used (#35). A card's own references are checked where the
 * card shows them. The built-in page widgets and drill-in tabs are code, not runtime configuration, so they are
 * checked here too: a misspelt one fails the shipped-configuration unit test before it can ship. `panels` and
 * `breakdowns` are the study document's (#52). Only the panels select widgets (#12): a catalog `Widget` is listed when
 * it is unknown or retired, and whether a breakdown applies is judged on the widgets the panels request. A hidden
 * breakdown's card isn't on the page until it's shown, so its metric being inactive or of a level its widget can't
 * show is listed too. A metric's `header` must name one of its breakdowns (#72).
 * @param {any[]} catalog Every catalog metric, shown or not.
 * @param {{ breakdowns: Record<string, any>, panels: Array<{ metrics: Array<{ metric: string, header?: { section: string, category: string }, widgets?: Array<{ type: string, id?: string, section?: string, hidden?: boolean, rows?: { section: string }, columns?: any[] }> }>, id?: string }>, detailTabs?: Array<{ widget: string }>, reportBase?: string | null, page?: string, studyId?: string }} sources `studyId` fills the `{StudyID}` in report links.
 * @returns {Problem[]}
 */
export function configProblems(
  catalog,
  {
    breakdowns,
    panels,
    detailTabs = DETAIL_TABS,
    reportBase = null,
    page = globalThis.location?.href ?? '',
    studyId = '',
  },
) {
  const ids = new Set(catalog.flatMap((m) => [m.ID, m.MetricID]));
  /** @type {Problem[]} */
  const problems = [];
  for (const id of Object.keys(breakdowns)) {
    if (!ids.has(id)) problems.push({ reference: `Metric "${id}" in the breakdown configuration`, reason: 'it is not in the metric catalog' });
  }
  const twice = new Set();
  for (const m of catalog) {
    const keys = breakdownKeys(breakdowns, m, catalog);
    if (keys.length < 2) continue;
    twice.add(m);
    problems.push({ reference: `Breakdowns of ${m.Abbreviation} (${m.MetricID})`, reason: `they are configured twice, as ${keys.map((k) => `"${k}"`).join(' and ')}` });
  }
  for (const metric of new Set(panels.flatMap((p) => p.metrics.map((m) => m.metric)))) {
    if (!ids.has(metric)) problems.push({ reference: `Metric "${metric}" in the study page's panels`, reason: 'it is not in the metric catalog' });
  }
  for (const id of repeatedPanels(panels)) problems.push({ reference: `Panel "${id}" in the study page's panels`, reason: 'its id is used more than once' });
  for (const id of repeatedIds(/** @type {any} */ (panels), catalog)) problems.push({ reference: `Widget "${id}" in the study page's panels`, reason: 'its id is used more than once' });
  for (const m of panels.flatMap((p) => p.metrics)) {
    const metric = catalog.find((c) => c.ID === m.metric || c.MetricID === m.metric);
    if (m.header && metric && !twice.has(metric)) {
      const sections = distributionConfig(metric, breakdowns, widgetOptions(metric, 'distribution-bar') ?? {}, catalog)?.sections;
      if (!sections || !Object.hasOwn(sections, m.header.section)) {
        problems.push({
          reference: `Header breakdown "${m.header.section}" for "${m.metric}" in the study page's panels`,
          reason: `${metric.Abbreviation} (${metric.MetricID}) has no ${sections ? 'such breakdown configured' : 'breakdown configuration'}`,
        });
      }
    }
    for (const w of m.widgets ?? []) {
      const reference = `Widget "${w.id}" in the study page's panels`;
      if (!['flag-status', 'distribution', 'table', 'time-series'].includes(w.type)) problems.push({ reference, reason: `widgets of type "${w.type}" are not available yet` });
      if (!['distribution', 'table'].includes(w.type) || !metric) continue;
      const level = levelProblem(metric, w.type);
      if (w.hidden && (metric.Active === false || level)) {
        const why = metric.Active === false ? 'is inactive' : `is ${level}`;
        problems.push({ reference, reason: `${metric.Abbreviation} (${metric.MetricID}) ${why}` });
      }
      const sections = distributionConfig(metric, breakdowns, widgetOptions(metric, 'distribution-bar') ?? {}, catalog)?.sections;
      const named = w.type === 'table' ? tableSections(/** @type {any} */ (w)) : [w.section];
      const misshapen = w.type === 'table' ? tableProblem(/** @type {any} */ (w)) : null;
      if (misshapen) problems.push({ reference, reason: misshapen });
      if (twice.has(metric)) continue;
      if (!sections) problems.push({ reference, reason: `${metric.Abbreviation} (${metric.MetricID}) has no breakdown configuration` });
      else for (const key of named) if (!Object.hasOwn(sections, String(key))) problems.push({ reference: `Breakdown "${key}" in the study page's panels`, reason: `${metric.Abbreviation} (${metric.MetricID}) has no such breakdown configured` });
    }
  }
  for (const m of catalog) {
    if (m.Widget == null || RETIRED_VIEWS.includes(m.Widget)) continue;
    const { reason } = resolveWidget(m.Widget, EXEC_ALLOW_LIST);
    if (reason) problems.push({ reference: `Widget "${m.Widget}" in the catalog entry of ${m.Abbreviation} (${m.MetricID})`, reason });
  }
  for (const m of catalog) {
    for (const name of Object.keys(m.WidgetConfigs ?? {})) {
      if (!getWidget(name) && !RETIRED_VIEWS.includes(name)) problems.push({ reference: `Widget "${name}" in the view options of ${m.Abbreviation} (${m.MetricID})`, reason: 'it is not a registered widget' });
    }
  }
  problems.push(...retiredInputs(catalog));
  for (const m of catalog) {
    const reason = reportLinkProblem(m, reportBase, page, studyId);
    if (reason) problems.push({ reference: `Report link "${m.ReportLink}" for ${m.Abbreviation} (${m.MetricID})`, reason });
  }
  for (const { widget } of detailTabs) {
    if (!getWidget(widget)) problems.push({ reference: `Widget "${widget}" in the drill-in tabs`, reason: 'it is not a registered widget' });
  }
  for (const problem of problems) warnOnce(problem);
  return problems;
}

/**
 * Catalog inputs the tile pager used, which no longer have an effect (#12, #35): a metric's `Widgets`, and a `Widget`
 * or `WidgetConfigs` entry naming a retired view.
 * @param {any[]} catalog
 * @returns {Problem[]}
 */
export function retiredInputs(catalog) {
  /** @type {Problem[]} */
  const problems = [];
  const reason = 'tile views are retired, and each card shows one widget';
  for (const m of catalog) {
    const where = `${m.Abbreviation} (${m.MetricID})`;
    if (Array.isArray(m.Widgets) && m.Widgets.length) problems.push({ reference: `Views ${m.Widgets.map((/** @type {string} */ w) => `"${w}"`).join(', ')} in the catalog entry of ${where}`, reason });
    if (RETIRED_VIEWS.includes(m.Widget)) problems.push({ reference: `Widget "${m.Widget}" in the catalog entry of ${where}`, reason });
    for (const name of Object.keys(m.WidgetConfigs ?? {})) {
      if (RETIRED_VIEWS.includes(name)) problems.push({ reference: `View options for "${name}" in the catalog entry of ${where}`, reason });
    }
  }
  return problems;
}

/** @param {Problem} problem */
export const problemHtml = (problem) => `<div class="ref-problem" role="note"><b>Can't show this view.</b> ${esc(problemText(problem))}</div>`;

/** @param {Problem[]} problems */
export const noticeHtml = (problems) =>
  problems.length
    ? `<div class="config-notice" role="status"><b>Configuration problems</b><ul>${problems.map((p) => `<li>${esc(problemText(p))}</li>`).join('')}</ul></div>`
    : '';
