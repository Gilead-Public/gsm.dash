// @ts-check
// The study page's cards (#32), in the order the tracker lists its widgets (gsm.roadmap#617), one per widget: the
// 19 Nov design review split widget 5 into two cards, and the 13 Nov follow-up made widget 4 three standard cards.
// Widgets 10 and 11 are the top protocol-deviation categories (#19). The catalog declares each metric's widget (`Widget`, #12); a
// card names the widget, the metric, its title and, for a breakdown, the one section it shows (`section`), or the
// sections of a joint-count table (`joint`: the rows' section, then one section per column group, whose categories
// read "<row> | <column>"). A standard KRI declares its card by being in a KRI group (src/config/kri-groups.js).
// Widgets 4 and 7 follow #617's current proposal and widget 8 is a reduced interim (#9). A breakdown can leave
// categories out of its section (`exclude`), or lead with categories of another metric's section, as their own
// section (`lead`): after the 24 Nov demo, Dosed moved from IP Status to lead Treatment Disposition.

/** @typedef {{ metric: string, section: string, categories: string[] }} LeadSpec */
/** @typedef {{ id: string, widget: string, metric: string, title?: string, section?: string, exclude?: string[], lead?: LeadSpec, joint?: { rows: string, columns: string[] } }} CardSpec */

/**
 * The widget that draws a card bound to a catalog widget. The catalog, the cards and their checks keep naming
 * `distribution-bar` (the data contract); its cards are drawn by gsm.viz metricDistribution (Gilead-Public/gsm.viz#623),
 * which falls back to distribution-bar if gsm.viz fails.
 * @type {Record<string, string>}
 */
export const CARD_RENDERERS = { 'distribution-bar': 'viz-metric-distribution' };

/** @type {CardSpec[]} */
export const STUDY_CARDS = [
  { id: 'eligibility-status', widget: 'distribution-bar', metric: 'kri0014', title: 'Eligibility Status', section: 'Denominator:eligibility_status' },
  { id: 'ie-criteria', widget: 'distribution-bar', metric: 'kri0014', title: 'Eligibility I/E Criteria', section: 'Numerator:ietestcd_concat' },
  { id: 'premature-deaths-window', widget: 'distribution-bar', metric: 'kri0015', title: 'Premature Deaths – Time Window', section: 'Numerator:death_window' },
  { id: 'premature-deaths-eligibility', widget: 'distribution-bar', metric: 'kri0015', title: 'Premature Deaths – Eligibility', section: 'Numerator:eligibility_status' },
  { id: 'premature-deaths-related', widget: 'distribution-bar', metric: 'kri0015', title: 'Premature Deaths – Relatedness', section: 'Numerator:treatment_related' },
  { id: 'ip-status', widget: 'distribution-bar', metric: 'kri0019', title: 'IP Status', section: 'Denominator:drv_ip_nonstarter_status', exclude: ['Dosed'] },
  {
    id: 'treatment-disposition',
    widget: 'distribution-bar',
    metric: 'kri0007-2',
    title: 'Treatment Disposition',
    section: 'Denominator:drv_drg_completion',
    lead: { metric: 'kri0019', section: 'Denominator:drv_ip_nonstarter_status', categories: ['Dosed'] },
  },
  { id: 'treatment-discontinuation-reasons', widget: 'distribution-bar', metric: 'kri0007-2', title: 'Premature Treatment Discontinuation Reasons', section: 'Numerator:drv_premature_discontinuation_reason' },
  { id: 'study-disposition', widget: 'distribution-bar', metric: 'kri0006', title: 'Study Disposition – Enrolled', section: 'Denominator:drv_study_disposition' },
  { id: 'screening-disposition', widget: 'distribution-bar', metric: 'kri0012', title: 'Study Disposition – Screening', section: 'Denominator:drv_study_disposition' },
  { id: 'screen-failure-reasons', widget: 'distribution-bar', metric: 'kri0012', title: 'Screen Failure Reasons', section: 'Numerator:sf_reason' },
  { id: 'important-pd-categories', widget: 'distribution-bar', metric: 'kri0004', title: 'Important Protocol Deviation Categories', section: 'Numerator:dvdecod' },
  { id: 'non-important-pd-categories', widget: 'distribution-bar', metric: 'kri0003', title: 'Non-Important Protocol Deviation Categories', section: 'Numerator:dvdecod' },
  ...['kri0004', 'kri0003', 'kri0002', 'kri0001', 'kri0005', 'kri0008', 'kri0009', 'kri0010', 'kri0011'].map((metric) => ({ id: metric, widget: 'kri-summary', metric })),
];

/**
 * Similar standard KRIs the Admin panel's demo setting shows in one card, by card id, the top one first, with the
 * card's title.
 */
export const COMBINED_CARDS = [
  { title: 'Protocol deviations', cards: ['kri0004', 'kri0003'] },
  { title: 'Adverse events', cards: ['kri0001', 'kri0002'] },
  { title: 'Queries', cards: ['kri0008', 'kri0009'] },
  { title: 'Data entry and changes', cards: ['kri0010', 'kri0011'] },
];

/** Each combined KRI's name on its Charts toggle. */
export const COMBINED_LABELS = {
  kri0004: 'Important PD',
  kri0003: 'Non-important PD',
  kri0001: 'AE',
  kri0002: 'SAE',
  kri0008: 'Queries',
  kri0009: 'Delayed queries',
  kri0010: 'Data entry',
  kri0011: 'Data change',
};
