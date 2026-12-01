// @ts-check
// Study-report card helpers shared by the browser tests.
/** @typedef {import('@playwright/test').Page} Page */

/**
 * A widget on the study page by its id in the panel configuration: a part of its panel (#10, #32). A flag-status
 * widget's id is its metric's catalog ID.
 * @param {Page} page
 * @param {string} id
 */
export const card = (page, id) => page.locator(`.panel-part[data-card="${id}"]`);

/**
 * The panel a widget sits in: the card that holds its header, its parts and its one footer.
 * @param {Page} page
 * @param {string} id A widget's id.
 */
export const panelOf = (page, id) => page.locator(`.tiles.cards > .card.panel:has(.panel-part[data-card="${id}"])`);

/**
 * The value and n / N shown for a widget's metric: in its metric's block of a panel with several metrics, or in the
 * panel's header otherwise.
 * @param {Page} page
 * @param {string} id A widget's id.
 */
export const valueOf = (page, id) =>
  page.locator(`.panel-block:has(.panel-part[data-card="${id}"]) > .part-head .card-value, .card.panel:not(.category):has(.panel-part[data-card="${id}"]) > .tile-head .card-value`);

/**
 * The address settings that give each premature-death and eligibility widget a card of its own, and each metric of a
 * panel with several a panel of its own (#10, #32, #46).
 */
export const SEPARATE = '#combine=off&deaths=separate&eligibility=separate';

/** The address setting that turns the Charts drill-in on (#46), which is off by default. */
export const CHARTS = 'charts=on';

/**
 * A metric's widgets on the study page, each a part of a panel.
 * @param {Page} page
 * @param {string} metricId
 */
export const tile = (page, metricId) => page.locator(`.panel-part[data-metric-id="${metricId}"]`);

/**
 * The default panels, in page order (gsm.roadmap#617's widget configuration, as #52 gives it): written out here rather
 * than read from the configuration, so a change to it fails the tests. Each metric lists its widgets' ids in order;
 * its flag-status widget takes the metric's own id.
 * @type {Array<{ id: string, title: string, layout: 'stacked' | 'wide', metrics: Array<{ metric: string, widgets: string[] }> }>}
 */
export const DEFAULT_PANELS = [
  { id: 'eligibility', title: 'Eligibility', layout: 'wide', metrics: [{ metric: 'kri0014', widgets: ['kri0014', 'eligibility-status', 'ie-criteria'] }] },
  { id: 'premature-deaths', title: 'Premature Deaths', layout: 'wide', metrics: [{ metric: 'kri0015', widgets: ['kri0015', 'premature-deaths-window', 'premature-deaths-eligibility', 'premature-deaths-related'] }] },
  {
    id: 'ip-treatment',
    title: 'IP and treatment',
    layout: 'wide',
    metrics: [
      { metric: 'kri0019', widgets: ['kri0019', 'ip-status'] },
      { metric: 'kri0007-2', widgets: ['kri0007-2', 'treatment-disposition', 'treatment-discontinuation-reasons'] },
    ],
  },
  { id: 'study-disposition', title: 'Study disposition', layout: 'stacked', metrics: [{ metric: 'kri0006', widgets: ['kri0006', 'study-disposition'] }] },
  { id: 'screening', title: 'Screening', layout: 'stacked', metrics: [{ metric: 'kri0012', widgets: ['kri0012', 'screening-disposition', 'screen-failure-reasons'] }] },
  {
    id: 'protocol-deviations',
    title: 'Protocol deviations',
    layout: 'wide',
    metrics: [
      { metric: 'kri0004', widgets: ['kri0004', 'important-pd-categories'] },
      { metric: 'kri0003', widgets: ['kri0003', 'non-important-pd-categories'] },
    ],
  },
  { id: 'safety', title: 'Safety', layout: 'stacked', metrics: ['kri0001', 'kri0002', 'kri0005'].map((metric) => ({ metric, widgets: [metric] })) },
  { id: 'edc-queries', title: 'EDC and queries', layout: 'stacked', metrics: ['kri0008', 'kri0009', 'kri0010', 'kri0011'].map((metric) => ({ metric, widgets: [metric] })) },
];

/** @type {Record<string, { title: string, section: string, exclude?: string[] }>} */
const BREAKDOWNS = {
  'eligibility-status': { title: 'Eligibility Status', section: 'Denominator:eligibility_status' },
  'ie-criteria': { title: 'Eligibility I/E Criteria', section: 'Numerator:ietestcd_concat' },
  'premature-deaths-window': { title: 'Premature Deaths – Time Window', section: 'Numerator:death_window' },
  'premature-deaths-eligibility': { title: 'Premature Deaths – Eligibility', section: 'Numerator:eligibility_status' },
  'premature-deaths-related': { title: 'Premature Deaths – Relatedness', section: 'Numerator:treatment_related' },
  'ip-status': { title: 'IP Status', section: 'Denominator:drv_ip_nonstarter_status', exclude: ['Dosed'] },
  'treatment-disposition': { title: 'Treatment Disposition', section: 'Denominator:drv_drg_completion' },
  'treatment-discontinuation-reasons': { title: 'Premature Treatment Discontinuation Reasons', section: 'Numerator:drv_premature_discontinuation_reason' },
  'study-disposition': { title: 'Study Disposition – Enrolled', section: 'Denominator:drv_study_disposition' },
  'screening-disposition': { title: 'Study Disposition – Screening', section: 'Denominator:drv_study_disposition' },
  'screen-failure-reasons': { title: 'Screen Failure Reasons', section: 'Numerator:sf_reason' },
  'important-pd-categories': { title: 'Important Protocol Deviation Categories', section: 'Numerator:dvdecod' },
  'non-important-pd-categories': { title: 'Non-Important Protocol Deviation Categories', section: 'Numerator:dvdecod' },
};

/**
 * Every widget of the default panels, in page order. `kind` is what it shows: `kri` is a flag-status widget (its
 * metric's sites by flag), `bars` a breakdown, with the `section` it shows ('Source:Variable') and any categories it
 * leaves out (`exclude`). `panel` is its panel's id.
 * @type {Array<{ id: string, title: string, metric: string, panel: string, kind: 'bars' | 'kri', section: string, exclude?: string[] }>}
 */
export const TRACKER_CARDS = DEFAULT_PANELS.flatMap((p) =>
  p.metrics.flatMap((m) =>
    m.widgets.map((id) => (id === m.metric ? { id, title: '', metric: m.metric, panel: p.id, kind: /** @type {const} */ ('kri'), section: '' } : { id, metric: m.metric, panel: p.id, kind: /** @type {const} */ ('bars'), ...BREAKDOWNS[id] })),
  ),
);

/**
 * The widgets shown, in page order: id, the title shown above a part that can't draw (otherwise empty), and metric ID.
 * @param {Page} page
 */
export const shownCards = (page) =>
  page.locator('.tiles.cards > .card.panel .panel-part').evaluateAll((els) => els.map((c) => [c.getAttribute('data-card'), (c.querySelector(':scope > .part-title')?.textContent ?? '').trim(), c.getAttribute('data-metric-id')]));

/**
 * The metrics the study page's panels show, each once, sorted by MetricID.
 * @param {Page} page
 */
export const cardMetrics = async (page) => [...new Set(await page.locator('#app .panel-part[data-metric-id]').evaluateAll((els) => els.map((t) => t.getAttribute('data-metric-id') ?? '')))].sort();

/**
 * Of the given metrics, those a default panel shows: what a study report can show of them (#32).
 * @param {Array<string | null>} metricIds
 * @param {any[]} catalog
 */
export const withCards = (metricIds, catalog) => {
  const carded = new Set(TRACKER_CARDS.map((c) => catalog.find((m) => m.ID === c.metric)?.MetricID));
  return metricIds.filter((id) => carded.has(id));
};

/**
 * Adds CSS to every page the test opens from now on, before the report renders.
 * @param {Page} page
 * @param {string} css
 */
export const styleFromStart = (page, css) =>
  page.addInitScript((text) => {
    const add = () => {
      const style = document.createElement('style');
      style.textContent = text;
      document.documentElement.append(style);
    };
    if (document.documentElement) add();
    else {
      new MutationObserver((_, observer) => {
        if (!document.documentElement) return;
        observer.disconnect();
        add();
      }).observe(document, { childList: true });
    }
  }, css);

/**
 * Cards tall enough for every breakdown's configured top-N. How many bars fit a card of the shipped size depends on the
 * platform's fonts, and is 32.08's to check.
 */
export const ROOM_FOR_EVERY_BAR = '.tiles.cards { --card-h: 1600px; }';
