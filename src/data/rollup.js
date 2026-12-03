// @ts-check
// The numeric heart of gsm.dash (design doc §4.3). Pure functions over
// contract-shaped rows; the qualification target for double-programming QC.

/**
 * Pick each study's own latest snapshot date <= asOf. Studies snapshot on
 * independent cadences, so a global max date would silently drop studies —
 * every rollup must go through this selection.
 * @param {Array<{StudyID: string, snapshots: string[]}>} studies
 * @param {string|null} asOf ISO date, or null for "latest available per study"
 * @returns {Map<string, string>} StudyID -> SnapshotDate (studies with none <= asOf omitted)
 */
export function selectLatestSnapshots(studies, asOf = null) {
  const out = new Map();
  for (const study of studies) {
    const eligible = asOf ? study.snapshots.filter((d) => d <= asOf) : study.snapshots;
    if (eligible.length) out.set(study.StudyID, eligible.reduce((a, b) => (a > b ? a : b)));
  }
  return out;
}

/**
 * Pooled rollup: sum numerators / sum denominators across study-level rows.
 * Each study is implicitly weighted by its denominator.
 * @param {Array<{StudyID: string, Numerator: number, Denominator: number}>} rows one per study
 */
export function poolResults(rows) {
  let num = 0;
  let den = 0;
  const studyIDs = new Set();
  for (const r of rows) {
    num += r.Numerator;
    den += r.Denominator;
    studyIDs.add(r.StudyID);
  }
  return { Numerator: num, Denominator: den, Rate: den > 0 ? num / den : null, NumStudies: studyIDs.size };
}

/** The flag levels, from furthest below expected to furthest above, then sites without a flag. */
export const FLAG_LEVELS = /** @type {const} */ (['red-below', 'amber-below', 'green', 'amber-above', 'red-above', 'na']);

/**
 * A metric's sites at each flag level: red is |flag| 2, amber |flag| 1 and green 0, the sign telling below expected
 * from above. A site without a flag can't be evaluated; it is `na`, and counts in the total.
 * @param {Array<{ Flag: number | null }>} siteRows
 * @returns {Record<(typeof FLAG_LEVELS)[number] | 'total', number>}
 */
export function flagLevels(siteRows) {
  const d = { 'red-below': 0, 'amber-below': 0, green: 0, 'amber-above': 0, 'red-above': 0, na: 0, total: siteRows.length };
  for (const { Flag } of siteRows) {
    if (Flag == null) d.na += 1;
    else if (Math.abs(Flag) >= 2) d[Flag < 0 ? 'red-below' : 'red-above'] += 1;
    else if (Math.abs(Flag) >= 1) d[Flag < 0 ? 'amber-below' : 'amber-above'] += 1;
    else d.green += 1;
  }
  return d;
}

/**
 * Sites by |flag| from site counts per flag value (keys -2, -1, 0, 1, 2 and NA), as the portfolio summary stores them.
 * Sites without a flag are their own bucket and count in the flagged share's denominator.
 * @param {Record<string, number>} counts
 */
export function flagDistributionFromCounts(counts) {
  return withShare({ red: counts['-2'] + counts['2'], amber: counts['-1'] + counts['1'], green: counts['0'], na: counts.NA });
}

/** @param {{ red: number, amber: number, green: number, na: number }} d */
function withShare(d) {
  const total = d.red + d.amber + d.green + d.na;
  return { ...d, total, share: total > 0 ? (d.red + d.amber) / total : 0 };
}

/**
 * A study's value for one param (`study` is its StudyID), trimmed, or null when it's missing or blank. Filters, their
 * choices and Group rows by all read values through it, so a blank value is never a choice and never matches.
 * @param {{ StudyID: string, params?: Record<string, unknown> }} study
 * @param {string} param
 * @returns {string | null}
 */
export function studyValue(study, param) {
  const raw = param === 'study' ? study.StudyID : study.params?.[param];
  const text = raw == null ? '' : String(raw).trim();
  return text || null;
}

/**
 * Group filtered studies into buckets by one study param, preserving a stable
 * sorted order. Returns [{value, studies}] plus the full set as `all`.
 */
export function bucketStudies(studies, param) {
  const buckets = new Map();
  for (const study of studies) {
    const value = studyValue(study, param) ?? '(missing)';
    if (!buckets.has(value)) buckets.set(value, []);
    buckets.get(value).push(study);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => String(a).localeCompare(String(b)))
    .map(([value, bucketStudies]) => ({ value, studies: bucketStudies }));
}

/** AND across params, OR within a param; empty selection = no constraint. `study` filters by StudyID. */
export function filterStudies(studies, filters) {
  return studies.filter((study) =>
    Object.entries(filters).every(
      ([param, values]) => values.size === 0 || values.has(studyValue(study, param))
    )
  );
}
