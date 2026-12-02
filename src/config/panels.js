// @ts-check
// The study page's default panels, after gsm.roadmap#617's widget configuration. A panel holds one metric or several
// related ones, and each metric lists its widgets in order; only the standard KRIs show their sites by flag (#11). A
// study document may supply its own list in this shape.
// A flag-status widget takes its metric's id as its own; `bar` marks a breakdown the Bars layout draws as one bar. A
// table summarises a metric's breakdowns (#10): its rows are a section's categories, each column counting them, or
// taking per-row values from `byRow` and its Total from a `total` category or their sum.

/** @typedef {{ type: 'flag-status' } | { type: 'distribution', id: string, title: string, section: string, exclude?: string[], bar?: boolean } | ({ type: 'table', id: string, title?: string } & import('../data/summary-table.js').TableSpec)} WidgetSpec */
/** @typedef {{ metric: string, label?: string, widgets: WidgetSpec[] }} MetricSpec */
/** @typedef {{ id: string, title: string, layout: 'stacked' | 'wide', metrics: MetricSpec[] }} PanelSpec */

const flags = /** @type {WidgetSpec} */ ({ type: 'flag-status' });
/** @returns {WidgetSpec} */
const breakdown = (/** @type {string} */ id, /** @type {string} */ title, /** @type {string} */ section, more = {}) => ({ type: 'distribution', id, title, section, ...more });
/** @returns {MetricSpec} */
const kri = (/** @type {string} */ metric, /** @type {string} */ label) => ({ metric, label, widgets: [flags] });

/** @type {PanelSpec[]} */
export const DEFAULT_PANELS = [
  {
    id: 'eligibility',
    title: 'Eligibility',
    layout: 'wide',
    metrics: [
      {
        metric: 'kri0014',
        widgets: [
          breakdown('eligibility-status', 'Eligibility Status', 'Denominator:drv_eligibility_status', { bar: true }),
          breakdown('ie-criteria', 'Eligibility I/E Criteria', 'Numerator:ietestcd'),
        ],
      },
    ],
  },
  {
    id: 'premature-deaths',
    title: 'Premature Deaths',
    layout: 'stacked',
    metrics: [
      {
        metric: 'kri0015',
        widgets: [
          {
            type: 'table',
            id: 'premature-deaths-summary',
            title: 'Premature deaths summary',
            about: 'All deaths counts each death by its time window from enrolment. The panel\'s n counts deaths by days since randomisation, so the two can differ.',
            rows: {
              section: 'Numerator:drv_premature_death_status',
              title: 'Window',
              unavailable: 'Not available by time window yet.',
              categories: ['Premature Death (1-30 days)', 'Premature Death (31-90 days)'],
              labels: ['1–30 days', '31–90 days'],
            },
            columns: [
              { label: 'All deaths' },
              { label: 'Ineligible participants', total: { section: 'Numerator:drv_eligibility_status', category: 'Ineligible' } },
              { label: 'Treatment related', total: { section: 'Numerator:drv_treatment_related_death', category: 'Y' } },
            ],
          },
          breakdown('premature-deaths-window', 'Premature Deaths – Time Window', 'Numerator:drv_premature_death_status', { bar: true }),
          breakdown('premature-deaths-eligibility', 'Premature Deaths – Eligibility', 'Numerator:drv_eligibility_status', { bar: true }),
          breakdown('premature-deaths-related', 'Premature Deaths – Relatedness', 'Numerator:drv_treatment_related_death', { bar: true }),
        ],
      },
    ],
  },
  {
    id: 'ip-treatment',
    title: 'IP and treatment',
    layout: 'wide',
    metrics: [
      { metric: 'kri0019', label: 'IP status', widgets: [breakdown('ip-status', 'IP Status', 'Denominator:ip_treatment_status')] },
      {
        metric: 'kri0007-2',
        label: 'Treatment',
        widgets: [
          breakdown('treatment-disposition', 'Treatment Disposition', 'Denominator:drv_drg_completion'),
          breakdown('treatment-discontinuation-reasons', 'Premature Treatment Discontinuation Reasons', 'Numerator:drv_premature_discontinuation_reason'),
        ],
      },
    ],
  },
  {
    id: 'study-disposition',
    title: 'Study disposition',
    layout: 'stacked',
    metrics: [{ metric: 'kri0006', widgets: [breakdown('study-disposition', 'Study Disposition – Enrolled', 'Denominator:drv_study_disposition')] }],
  },
  {
    id: 'screening',
    title: 'Screening',
    layout: 'stacked',
    metrics: [
      {
        metric: 'kri0012',
        widgets: [
          breakdown('screening-disposition', 'Study Disposition – Screening', 'Denominator:drv_study_disposition'),
          breakdown('screen-failure-reasons', 'Screen Failure Reasons', 'Numerator:sf_reason'),
        ],
      },
    ],
  },
  {
    id: 'protocol-deviations',
    title: 'Protocol deviations',
    layout: 'wide',
    metrics: [
      { metric: 'kri0004', label: 'Important PD', widgets: [flags, breakdown('important-pd-categories', 'Important Protocol Deviation Categories', 'Numerator:dvdecod')] },
      { metric: 'kri0003', label: 'Non-important PD', widgets: [flags, breakdown('non-important-pd-categories', 'Non-Important Protocol Deviation Categories', 'Numerator:dvdecod')] },
    ],
  },
  { id: 'safety', title: 'Safety', layout: 'stacked', metrics: [kri('kri0001', 'AE'), kri('kri0002', 'SAE'), kri('kri0005', 'Lab abnormalities')] },
  {
    id: 'edc-queries',
    title: 'EDC and queries',
    layout: 'stacked',
    metrics: [kri('kri0008', 'Queries'), kri('kri0009', 'Delayed queries'), kri('kri0010', 'Data entry'), kri('kri0011', 'Data change')],
  },
];

/** The panel each Admin layout setting overrides (#46). @type {Record<string, string>} */
export const ADMIN_LAYOUTS = { deaths: 'premature-deaths', eligibility: 'eligibility' };
