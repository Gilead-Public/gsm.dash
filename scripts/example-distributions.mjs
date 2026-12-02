// Simulated Reporting_Distributions (gsm.roadmap#617) for the example data.
//
// Each metric's records are simulated per site from that metric's own Numerator and Denominator, so every
// distribution reconciles with its metric. They are not one coherent cohort across metrics.
// Records are participants, except for protocol deviations, where each record is one deviation.
// A blank value is the category "Not recorded", as gsm.core's Input_Rate_Dist sends it.

const NR = 'Not recorded';

const DISCONTINUATION_REASONS = ['Withdrawal by Participant', 'Lost to Follow-Up', 'Study Discontinuation: Other', 'Death'];
const TREATMENT_REASONS = ['Adverse Event', 'Progressive Disease', 'Physician Decision', 'Withdrawal by Participant', 'Other'];
const IE_CRITERIA = ['IN01', 'IN02', 'IN04', 'IN07', 'EX01', 'EX03', 'EX06', 'EX09'];
const SF_REASONS = ['Inclusion Criteria Not Met', 'Exclusion Criteria Met', 'Withdrawal by Participant', 'Other'];
// drv_drg_completion's codes, and the IP treatment status each dosed participant has with that code (gsm.mapping#198).
const COMPLETION = { N: 'Premature treatment discontinuation', 'Potential No': 'Potential premature treatment discontinuation', Y: 'Treatment complete per protocol', [NR]: 'Treatment ongoing' };
const NON_STARTERS = ['Confirmed IP non-starter', 'Potential IP non-starter - outside window', 'Potential IP non-starter - within window'];
const DEATH_WINDOWS = ['Premature Death (1-30 days)', 'Premature Death (31-90 days)'];
const ELIGIBILITY = ['Eligible', 'Ineligible'];
// drv_treatment_related_death is Y or null (gsm.mapping#193), so a death not related to treatment arrives blank.
const RELATED = 'Y';
const PD_CATEGORIES = ['Informed Consent', 'Eligibility Criteria', 'Investigational Product', 'Study Procedures', 'Visit Schedule', 'Safety Reporting', 'Other'];

function weighted(rand, entries) {
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let x = rand() * total;
  for (const [value, w] of entries) {
    x -= w;
    if (x < 0) return value;
  }
  return entries[entries.length - 1][0];
}

/** One to `max` distinct values, or a blank with probability `blank`. */
function several(rand, values, weights, blank) {
  if (rand() < blank) return [NR];
  const k = weighted(rand, weights);
  const pool = [...values];
  const out = [];
  while (out.length < k && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

const completion = (ctx, rand, done, ongoing) => (rand() < 0.1 + 0.5 * ctx.progress ? done : ongoing);

/**
 * Per metric: which population the records are (`unit`), the variables with their full category grids, and
 * how one record's categories are drawn. `inNumerator` is fixed before `assign` runs, so totals always reconcile.
 * Variables are gsm.roadmap#617's production columns. A variable whose `Total` counts values rather than records
 * (`perValue`) has one row per value upstream, as `ietestcd` has one per criterion not met.
 */
export const DISTRIBUTION_SPECS = [
  {
    id: 'kri0006',
    unit: 'participant',
    variables: [
      { Source: 'Denominator', Variable: 'drv_study_disposition', categories: [...DISCONTINUATION_REASONS, 'Study Completion', 'Ongoing', NR] },
    ],
    assign(rec, rand, ctx) {
      if (rec.inNumerator) {
        return { drv_study_disposition: weighted(rand, [[DISCONTINUATION_REASONS[0], 35], [DISCONTINUATION_REASONS[1], 20], [DISCONTINUATION_REASONS[2], 22], [DISCONTINUATION_REASONS[3], 15], [NR, 8]]) };
      }
      return { drv_study_disposition: completion(ctx, rand, 'Study Completion', 'Ongoing') };
    },
  },
  {
    id: 'kri0007-2',
    unit: 'participant',
    variables: [
      { Source: 'Numerator', Variable: 'drv_premature_discontinuation_reason', categories: [...TREATMENT_REASONS, NR], multi: true },
      { Source: 'Denominator', Variable: 'drv_drg_completion', categories: Object.keys(COMPLETION) },
    ],
    assign(rec, rand, ctx) {
      if (rec.inNumerator) {
        return {
          drv_premature_discontinuation_reason: several(rand, TREATMENT_REASONS, [[1, 70], [2, 30]], 0.07),
          drv_drg_completion: 'N',
        };
      }
      const code = completion(ctx, rand, 'Y', NR);
      return { drv_drg_completion: rec.index - ctx.numerator < ctx.potentialNo ? 'Potential No' : code };
    },
  },
  {
    id: 'kri0019',
    unit: 'participant',
    variables: [
      { Source: 'Denominator', Variable: 'ip_treatment_status', categories: [...NON_STARTERS, ...Object.values(COMPLETION)] },
    ],
    // The numerator is the confirmed and outside-window non-starters; within-window ones follow it, and everyone else
    // is dosed. The dosed take treatment disposition's statuses at the same site, `ctx.dosed` (code → count), so each
    // dosed status equals its code's count; without them they're all ongoing.
    assign(rec, rand, ctx) {
      if (rec.inNumerator) return { ip_treatment_status: rec.index < ctx.confirmed ? NON_STARTERS[0] : NON_STARTERS[1] };
      if (rec.index - ctx.numerator < ctx.withinWindow) return { ip_treatment_status: NON_STARTERS[2] };
      let at = rec.index - ctx.numerator - ctx.withinWindow;
      for (const [code, count] of Object.entries(ctx.dosed ?? {})) {
        if (at < count) return { ip_treatment_status: COMPLETION[code] };
        at -= count;
      }
      return { ip_treatment_status: COMPLETION[NR] };
    },
  },
  {
    id: 'kri0014',
    unit: 'participant',
    variables: [
      { Source: 'Numerator', Variable: 'ietestcd', categories: [...IE_CRITERIA, NR], multi: true, perValue: true },
      { Source: 'Denominator', Variable: 'drv_eligibility_status', categories: ELIGIBILITY },
    ],
    assign(rec, rand) {
      if (rec.inNumerator) {
        const ietestcd = several(rand, IE_CRITERIA, [[1, 60], [2, 30], [3, 10]], 0.05);
        rand(); // One more draw per record, as before, so later metrics' records don't change.
        return { ietestcd, drv_eligibility_status: 'Ineligible' };
      }
      return { drv_eligibility_status: 'Eligible' };
    },
  },
  {
    id: 'kri0015',
    unit: 'participant',
    variables: [
      { Source: 'Numerator', Variable: 'drv_premature_death_status', categories: DEATH_WINDOWS },
      { Source: 'Numerator', Variable: 'drv_eligibility_status', categories: ELIGIBILITY },
      { Source: 'Numerator', Variable: 'drv_treatment_related_death', categories: [RELATED, NR] },
    ],
    assign(rec, rand, ctx) {
      if (!rec.inNumerator) return {};
      return {
        drv_premature_death_status: rec.index < ctx.early ? DEATH_WINDOWS[0] : DEATH_WINDOWS[1],
        drv_eligibility_status: rand() < 0.12 ? 'Ineligible' : 'Eligible',
        drv_treatment_related_death: weighted(rand, [[RELATED, 30], [NR, 70]]),
      };
    },
  },
  {
    id: 'kri0012',
    unit: 'participant',
    variables: [
      { Source: 'Numerator', Variable: 'sf_reason', categories: [...SF_REASONS, NR] },
      { Source: 'Denominator', Variable: 'drv_study_disposition', categories: ['Screen Failure', 'Enrolled', NR] },
    ],
    assign(rec, rand) {
      if (rec.inNumerator) {
        return { sf_reason: weighted(rand, [[SF_REASONS[0], 40], [SF_REASONS[1], 30], [SF_REASONS[2], 15], [SF_REASONS[3], 10], [NR, 5]]), drv_study_disposition: 'Screen Failure' };
      }
      return { drv_study_disposition: 'Enrolled' };
    },
  },
  {
    id: 'kri0004',
    unit: 'deviation',
    variables: [{ Source: 'Numerator', Variable: 'dvdecod', categories: [...PD_CATEGORIES, NR] }],
    assign: (rec, rand) => ({ dvdecod: weighted(rand, [[PD_CATEGORIES[0], 22], [PD_CATEGORIES[1], 20], [PD_CATEGORIES[2], 18], [PD_CATEGORIES[3], 14], [PD_CATEGORIES[4], 8], [PD_CATEGORIES[5], 10], [PD_CATEGORIES[6], 5], [NR, 3]]) }),
  },
  {
    id: 'kri0003',
    unit: 'deviation',
    variables: [{ Source: 'Numerator', Variable: 'dvdecod', categories: [...PD_CATEGORIES, NR] }],
    assign: (rec, rand) => ({ dvdecod: weighted(rand, [[PD_CATEGORIES[0], 6], [PD_CATEGORIES[1], 4], [PD_CATEGORIES[2], 10], [PD_CATEGORIES[3], 28], [PD_CATEGORIES[4], 34], [PD_CATEGORIES[5], 8], [PD_CATEGORIES[6], 7], [NR, 3]]) }),
  },
];

/**
 * Records for one metric at one site. Participant metrics have one record per denominator participant, the
 * first `numerator` of them in the numerator. Deviation metrics have one record per deviation, each owned
 * by one of the site's `participants`.
 */
export function simulateRecords(spec, { numerator, denominator, participants, confirmed = 0, withinWindow = 0, early = 0, progress = 0, potentialNo = 0, dosed = null }, rand) {
  const ctx = { early, progress, numerator, confirmed, withinWindow, potentialNo, dosed };
  const n = spec.unit === 'deviation' ? numerator : denominator;
  return Array.from({ length: n }, (_, index) => {
    const rec = {
      index,
      participant: spec.unit === 'deviation' ? Math.floor(rand() * Math.max(1, participants)) : index,
      inNumerator: spec.unit === 'deviation' || index < numerator,
    };
    return { ...rec, values: spec.assign(rec, rand, ctx) };
  });
}

const valuesOf = (rec, variable) => {
  const v = rec.values[variable];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
};

/** Rows for every variable and every category in its grid, zeros included. */
export function distributionRows(spec, records, { GroupID, MetricID, StudyID, SnapshotDate }) {
  const rows = [];
  for (const { Source, Variable, categories, perValue } of spec.variables) {
    const pool = Source === 'Numerator' ? records.filter((r) => r.inNumerator) : records;
    const Total = perValue ? pool.reduce((a, r) => a + valuesOf(r, Variable).length, 0) : pool.length;
    for (const Category of categories) {
      const hits = pool.filter((r) => valuesOf(r, Variable).includes(Category));
      const Count = hits.length;
      rows.push({
        GroupID, GroupLevel: 'Site', MetricID, Source, Variable, Category, Count,
        Participants: new Set(hits.map((r) => r.participant)).size,
        Total,
        Percent: Total > 0 ? +(Count / Total).toFixed(6) : null,
        StudyID, SnapshotDate,
      });
    }
  }
  return rows;
}

/** FNV-1a, to seed one independent stream per study snapshot without disturbing the main generator. */
export function seedOf(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
