// @ts-check
// E04, the Row 2 widgets (enhancements prototype): enrollment over time, participant flow and its reasons, and the
// studies and metric groups by site flags. Each follows the filters, from the counts-only summary: its counts, and
// its optional category counts (summary.distributions) for disposition and reasons. Flag colour stays in these widgets;
// the table shows none.

export const ROW2_METRICS = { SDSC: 'Analysis_kri0006', SF: 'Analysis_kri0012', IPD: 'Analysis_kri0004', PTDSC: 'Analysis_kri0007-2' };

/** Disposition categories that aren't a discontinuation. */
export const NOT_DISCONTINUED = ['Study Completion', 'Ongoing'];

/** @typedef {{ red: number, amber: number, green: number, na: number }} Flags */

/** @returns {Flags} */
const noFlags = () => ({ red: 0, amber: 0, green: 0, na: 0 });

/** @param {Record<string, number>} fc @returns {Flags} */
export const flagsOf = (fc) => ({ red: (fc['-2'] ?? 0) + (fc['2'] ?? 0), amber: (fc['-1'] ?? 0) + (fc['1'] ?? 0), green: fc['0'] ?? 0, na: fc.NA ?? 0 });

/** @param {Flags} a @param {Flags} b */
const addFlags = (a, b) => ({ red: a.red + b.red, amber: a.amber + b.amber, green: a.green + b.green, na: a.na + b.na });

/**
 * A study snapshot's site flags summed over the metrics, or null when it has none of them.
 * @param {any} store
 * @param {string} studyId
 * @param {string} date
 * @param {string[]} metricIds
 * @returns {Flags | null}
 */
export function studyFlags(store, studyId, date, metricIds) {
  /** @type {Flags | null} */
  let out = null;
  for (const id of metricIds) {
    const row = store.summaryRow(studyId, date, id);
    if (row) out = addFlags(out ?? noFlags(), flagsOf(row.FlagCounts));
  }
  return out;
}

/**
 * Category counts summed over studies, largest first.
 * @param {Array<{ Variable: string, Category: string, Count: number }>} rows
 * @param {string} variable
 * @returns {Array<[string, number]>}
 */
export function categoryTotals(rows, variable) {
  /** @type {Map<string, number>} */
  const out = new Map();
  for (const r of rows) if (r.Variable === variable) out.set(r.Category, (out.get(r.Category) ?? 0) + r.Count);
  return [...out].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/**
 * The top `k` entries, and the rest as one: the number of entries and their sum.
 * @param {Array<[string, number]>} entries
 * @param {number} k
 */
export function topK(entries, k) {
  const rest = entries.slice(k);
  return { shown: entries.slice(0, k), rest: rest.length ? { n: rest.length, count: rest.reduce((a, [, v]) => a + v, 0), entries: rest } : null };
}

/**
 * Every figure Row 2 shows, for the store's state.
 * @param {any} store
 */
export function row2Model(store) {
  const filtered = store.filteredStudies();
  const latest = /** @type {Map<string, string>} */ (store.latestFor(filtered));
  const studies = filtered.filter((/** @type {any} */ s) => latest.has(s.StudyID));
  const groups = store.metricCategories();
  const metricIds = groups.flatMap((/** @type {any} */ g) => g.metrics.map((/** @type {any} */ m) => m.MetricID));
  const asOf = store.state.asOf;
  let cur = store.cycle?.SnapshotDate ?? [...latest.values()].sort().at(-1) ?? null;
  if (asOf && cur && asOf < cur) cur = asOf;
  const dates = [...new Set(studies.flatMap((/** @type {any} */ s) => s.snapshots))].filter((d) => !cur || d <= cur).sort();
  const prev = dates.length > 1 ? dates[dates.length - 2] : null;

  // 1 Enrollment: the SDSC denominator (enrolled participants) at each snapshot, a proxy until the summary carries
  // populations per snapshot.
  const enrollment = dates.map((date) => {
    let n = 0;
    let nStudies = 0;
    for (const s of studies) {
      const row = s.snapshots.includes(date) ? store.summaryRow(s.StudyID, date, ROW2_METRICS.SDSC) : null;
      if (row) {
        n += row.Denominator;
        nStudies += 1;
      }
    }
    return { date, n, nStudies };
  });
  const gainers = prev
    ? studies
        .map((/** @type {any} */ s) => {
          const date = /** @type {string} */ (latest.get(s.StudyID));
          const a = store.summaryRow(s.StudyID, date, ROW2_METRICS.SDSC);
          const b = store.summaryRow(s.StudyID, prev, ROW2_METRICS.SDSC);
          return a && b && date !== prev ? { study: s, gain: a.Denominator - b.Denominator, n: a.Denominator } : null;
        })
        .filter((/** @type {any} */ x) => x != null)
        .sort((/** @type {any} */ x, /** @type {any} */ y) => y.gain - x.gain || x.study.StudyID.localeCompare(y.study.StudyID))
    : [];

  // 2 Flow and reasons: populations from the summary's studies, categories from its distributions at each study's
  // latest snapshot.
  /** @type {any[]} */
  const distRows = [];
  let covered = 0;
  let available = false;
  for (const s of studies) {
    const d = store.summaryDistributions(s.StudyID, latest.get(s.StudyID));
    available = d.available;
    if (d.rows.length) covered += 1;
    distRows.push(...d.rows);
  }
  const numerator = (/** @type {string} */ id) => (studies.length ? store.rollup(studies, id).Numerator : 0);
  const disposition = categoryTotals(distRows, 'drv_study_disposition');
  const completed = disposition.find(([k]) => k === 'Study Completion')?.[1] ?? 0;
  const ongoing = disposition.find(([k]) => k === 'Ongoing')?.[1] ?? 0;
  const discontinued = disposition.filter(([k]) => !NOT_DISCONTINUED.includes(k));
  const discTotal = discontinued.reduce((a, [, v]) => a + v, 0);

  // 3 Flags: each study's red and amber site results over the shown metrics, and each group's composition.
  const perStudy = studies
    .map((/** @type {any} */ s) => {
      const date = /** @type {string} */ (latest.get(s.StudyID));
      const now = studyFlags(store, s.StudyID, date, metricIds) ?? noFlags();
      const before = prev && date !== prev && s.snapshots.includes(prev) ? studyFlags(store, s.StudyID, prev, metricIds) : null;
      return { study: s, now, before, change: before ? now.red - before.red : null };
    })
    .sort((/** @type {any} */ a, /** @type {any} */ b) => b.now.red - a.now.red || b.now.amber - a.now.amber || a.study.StudyID.localeCompare(b.study.StudyID));
  const composition = [
    { name: 'All metrics', all: true, metrics: metricIds },
    ...groups.map((/** @type {any} */ g) => ({ name: g.category, all: false, metrics: g.metrics.map((/** @type {any} */ m) => m.MetricID) })),
  ].map((g) => ({
    ...g,
    flags: g.metrics.reduce((/** @type {Flags} */ o, /** @type {string} */ id) => {
      if (!studies.length) return o;
      const f = store.rollup(studies, id).flags;
      return addFlags(o, f);
    }, noFlags()),
  }));

  return {
    studies,
    cur,
    prev,
    enrollment,
    gainers,
    population: store.population(studies),
    distributions: { available, covered },
    disposition: { completed, ongoing, discontinued, discTotal, total: completed + ongoing + discTotal },
    reasons: {
      sf: categoryTotals(distRows, 'sf_reason'),
      ipd: categoryTotals(distRows, 'dvdecod'),
      ptdsc: categoryTotals(distRows, 'drv_premature_discontinuation_reason'),
    },
    numerators: { sdsc: numerator(ROW2_METRICS.SDSC), sf: numerator(ROW2_METRICS.SF), ipd: numerator(ROW2_METRICS.IPD), ptdsc: numerator(ROW2_METRICS.PTDSC) },
    perStudy,
    composition,
    highlight: store.state.highlightStudy,
  };
}
