// @ts-check
// The widgets a panel configuration lists (#52), flattened to one card each.

/** @typedef {import('../config/panels.js').PanelSpec} PanelSpec */
/** @typedef {{ id: string, widget: string | null, type: string, metric: string, panel: string, place: string, title?: string, label?: string, section?: string, exclude?: string[], bar?: boolean, optional?: boolean, table?: import('../data/summary-table.js').TableSpec }} CardSpec */

/** The widget each configured type draws; a type without one is reserved for later. @type {Record<string, string>} */
const WIDGETS = { 'flag-status': 'kri-summary', distribution: 'distribution-bar', table: 'summary-table', 'time-series': 'study-timeseries' };

const byId = (/** @type {any[]} */ list, /** @type {string} */ id) => list.find((m) => m.ID === id || m.MetricID === id);

/**
 * Every widget the panels list, in page order, as a card. `place` is the configured entry it belongs to, its panel's
 * and its metric's positions, so two entries that name the same panel id or metric stay apart. A flag-status widget
 * takes its metric's id: the catalog's ID where the catalog has the metric, however the entry names it. A breakdown
 * configured `hidden` is `optional`, since a card's own `hidden` means its metric starts hidden (#32).
 * @param {PanelSpec[]} panels
 * @param {any[]} [catalog]
 * @returns {CardSpec[]}
 */
export const panelCards = (panels, catalog = []) =>
  panels.flatMap((p, pi) =>
    p.metrics.flatMap((m, mi) =>
      (m.widgets ?? []).map((/** @type {any} */ w) => {
        const base = { widget: WIDGETS[w.type] ?? null, type: w.type, metric: m.metric, panel: p.id, place: `${pi}:${mi}`, ...(m.label && { label: m.label }) };
        if (w.type === 'flag-status') return { ...base, id: byId(catalog, m.metric)?.ID ?? m.metric };
        if (w.type === 'table') return { ...base, id: w.id, ...(w.title && { title: w.title }), table: { rows: w.rows, columns: w.columns, ...(w.about && { about: w.about }) } };
        return { ...base, id: w.id, ...(w.title && { title: w.title }), ...(w.section && { section: w.section }), ...(w.exclude && { exclude: w.exclude }), ...(w.bar && { bar: true }), ...(w.hidden && { optional: true }) };
      }),
    ),
  );

/**
 * Why a widget of this type can't show a metric of its group level, or null when it can. The study page pools
 * site-level results; a subject-level metric has none, and shows by its site-level breakdowns alone (#72).
 * @param {{ GroupLevel?: string }} metric
 * @param {string} type The configured widget type.
 */
export function levelProblem(metric, type) {
  if (metric.GroupLevel === 'Site') return null;
  if (metric.GroupLevel !== 'Subject') return `a ${metric.GroupLevel ?? 'non-site'}-level metric, and the study page shows site-level metrics only`;
  return type === 'distribution' ? null : 'a Subject-level metric, which the study page shows by its breakdowns only';
}

/**
 * Widget ids the panels use more than once. Two flag-status widgets for one catalog metric share an id.
 * @param {PanelSpec[]} panels
 * @param {any[]} [catalog]
 */
export function repeatedIds(panels, catalog = []) {
  const ids = panelCards(panels, catalog).map((c) => c.id);
  return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
}

/**
 * Panel ids the configuration uses more than once.
 * @param {Array<{ id?: string }>} panels
 */
export function repeatedPanels(panels) {
  const ids = panels.map((p) => p.id);
  return [...new Set(ids.filter((id, i) => id != null && ids.indexOf(id) !== i))];
}

/**
 * Each configured panel's key, by which a reader's arrangement names it (#59): its id, and for a later panel with the
 * same id, its id and `~2`, or `~3` and so on when another panel already has that name, so no two keys are the same.
 * @param {Array<{ id: string }>} panels
 */
export function panelKeys(panels) {
  const ids = new Set(panels.map((p) => p.id));
  /** @type {Set<string>} */
  const used = new Set();
  return panels.map((p) => {
    let key = p.id;
    // A made-up name never takes another panel's id, so every id stays free for its own panel.
    for (let n = 2; used.has(key) || (key !== p.id && ids.has(key)); n++) key = `${p.id}~${n}`;
    used.add(key);
    return key;
  });
}

/**
 * The options a metric's catalog entry gives a widget: its `WidgetConfigs` entry, or the older `WidgetConfig` when the
 * entry's `Widget` names that widget.
 * @param {any} metric
 * @param {string | null} widget
 * @returns {Record<string, any> | undefined}
 */
export const widgetOptions = (metric, widget) => (widget == null ? undefined : (metric?.WidgetConfigs?.[widget] ?? (widget === metric?.Widget ? metric.WidgetConfig : undefined)));
