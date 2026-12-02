// @ts-check
// The shape of the study page's panels, as a study document's `panels` gives them (#52). A panel holds one metric or
// several related ones, and each metric lists its widgets in order. A flag-status widget takes its metric's id as its
// own; `bar` marks a breakdown the Bars layout draws as one bar, and `hidden` one left out until the Admin panel's
// Optional breakdowns shows it (#46). A table summarises a metric's breakdowns (#10): its
// rows are a section's categories, each column counting them, or taking per-row values from `byRow` and its Total from
// a `total` category or their sum.

/** @typedef {{ type: 'flag-status' } | { type: 'distribution', id: string, title: string, section: string, exclude?: string[], bar?: boolean, hidden?: boolean } | ({ type: 'table', id: string, title?: string } & import('../data/summary-table.js').TableSpec)} WidgetSpec */
/** @typedef {{ metric: string, label?: string, widgets: WidgetSpec[] }} MetricSpec */
/** @typedef {{ id: string, title: string, layout: 'stacked' | 'wide', metrics: MetricSpec[] }} PanelSpec */
