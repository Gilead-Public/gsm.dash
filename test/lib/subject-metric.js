// @ts-check
// A subject-level metric as a report's data carries it (#72): a catalog entry without results rows, its site-level
// breakdown rows, and the panel and breakdown options that show it. Data only, with no code from src/. The latest
// snapshot's counts are the approved mockup's: 988 participants, 87 at Very High Risk.

export const SUBJECT_METRIC = { MetricID: 'Analysis_end0002', Type: 'Analysis', ID: 'end0002', GroupLevel: 'Subject', Abbreviation: 'PFS', Metric: 'Progression-Free Survival', Numerator: 'Risk Level', Denominator: 'SubjectID', Model: 'Identity', Active: true };
export const SECTION = 'Denominator:risk_level';
export const CATEGORY = 'Very High Risk';
export const WIDGET = 'pfs-censoring-risk';
export const PANEL = {
  id: 'pfs-censoring',
  title: 'PFS (Investigator) Potential Censoring',
  metrics: [{ metric: 'end0002', header: { section: SECTION, category: CATEGORY }, widgets: [{ type: 'distribution', id: WIDGET, title: 'Potential censoring risk', section: SECTION }] }],
};
export const BREAKDOWN = {
  statusVariables: ['risk_level'],
  colours: { 'No Risk': '#3a8f5c', 'Low Risk': '#e0b23a', 'High Risk': '#e07b2c', 'Very High Risk': '#c8102e' },
  sections: { [SECTION]: { title: 'Potential censoring risk', of: 'PFS participants' } },
};

/**
 * The catalog entry the R wrapper writes for the category's share, field for field: an ordinary column whose counts are
 * in the summary. `Share` is the wrapper's own record of what it counted, which the report doesn't read.
 */
export const SHARE_COLUMN = {
  MetricID: 'pfs_vhr',
  GroupLevel: 'Site',
  Abbreviation: 'PFS-VHR',
  Metric: 'PFS Censoring – VHR',
  ShortName: 'PFS Censoring – VHR',
  Numerator: CATEGORY,
  Denominator: 'risk_level total',
  Display: 'count_pct',
  Active: true,
  Share: { metric: SUBJECT_METRIC.MetricID, source: 'Denominator', variable: 'risk_level', category: CATEGORY, base: 'Total' },
};

const LEVELS = ['No Risk', 'Low Risk', 'High Risk', 'Very High Risk'];
// Three sites' participants by risk level. The sites' own shares differ, so their mean isn't the study's share.
const LATEST = [[260, 70, 40, 30], [220, 62, 36, 32], [144, 45, 24, 25]];
const EARLIER = [[130, 35, 20, 9], [110, 31, 18, 12], [72, 22, 12, 4]];

/**
 * The metric's breakdown rows for one snapshot: its first three sites by risk level, and the same counts again as
 * Study-level rows, which a sum over sites must leave out. `uncounted` adds participants to each site's Total that no
 * category row counts, so the Total isn't the sum of the counts.
 * @param {{ StudyID: string, SnapshotDate: string, results: Array<{ GroupID: string, GroupLevel: string }> }} snapshot
 * @param {boolean} latest
 * @param {{ uncounted?: number }} [options]
 */
export function riskRows(snapshot, latest, { uncounted = 0 } = {}) {
  const sites = [...new Set(snapshot.results.filter((r) => r.GroupLevel === 'Site').map((r) => r.GroupID))].sort().slice(0, 3);
  const counts = latest ? LATEST : EARLIER;
  const row = (/** @type {string} */ GroupID, /** @type {string} */ GroupLevel, /** @type {string} */ Category, /** @type {number} */ Count, /** @type {number} */ Total) =>
    ({ GroupID, GroupLevel, MetricID: SUBJECT_METRIC.MetricID, Source: 'Denominator', Variable: 'risk_level', Category, Count, Participants: Count, Total, Percent: Count / Total, StudyID: snapshot.StudyID, SnapshotDate: snapshot.SnapshotDate });
  const total = (/** @type {number[]} */ c) => c.reduce((a, b) => a + b, uncounted);
  const all = counts.reduce((a, c) => a + total(c), 0);
  return [
    ...sites.flatMap((site, i) => LEVELS.map((level, j) => row(site, 'Site', level, counts[i][j], total(counts[i])))),
    ...LEVELS.map((level, j) => row(snapshot.StudyID, 'Study', level, counts.reduce((a, c) => a + c[j], 0), all)),
  ];
}

/**
 * Adds the metric, its panel (first on the page) and its breakdown options to a study document, and, with `rows`, its
 * breakdown rows to every snapshot. Without `header`, the panel's metric entry names none.
 * @param {any} doc
 * @param {{ rows?: boolean, header?: boolean, uncounted?: number }} [options]
 */
export function addSubjectMetric(doc, { rows = true, header = true, uncounted = 0 } = {}) {
  doc.metrics.push({ ...SUBJECT_METRIC });
  const panel = structuredClone(PANEL);
  if (!header) delete (/** @type {any} */ (panel.metrics[0]).header);
  doc.panels.unshift(panel);
  doc.breakdowns[SUBJECT_METRIC.ID] = structuredClone(BREAKDOWN);
  if (!rows) return doc;
  const last = doc.snapshots.map((/** @type {any} */ s) => s.SnapshotDate).sort().at(-1);
  for (const snapshot of doc.snapshots) (snapshot.distributions ??= []).push(...riskRows(snapshot, snapshot.SnapshotDate === last, { uncounted }));
  return doc;
}
