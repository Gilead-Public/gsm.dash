// @ts-check
// Distribution widget configuration per metric (keyed by gsm metric ID): business labels for each
// Source × Variable section (`of` names the population its total counts, as in "% of 366 enrolled", #48), which variables are
// statuses (coloured) rather than reasons (uncoloured), and top-N collapsing. `ties: 'alphabetical'` orders equal counts
// by name (#19). `labels` names categories the pipeline sends as codes, and `blank` the blank category (#10).
// Variables are gsm.roadmap#617's production columns. Labels never say "Numerator" or "Denominator". Status colours stay
// empty until the colour map is agreed (#18).

/** @typedef {{ title?: string, of?: string, topN?: number, ties?: 'alphabetical', labels?: Record<string, string>, blank?: string }} SectionConfig */
/** @typedef {{ statusVariables?: string[], colours?: Record<string, string>, topN?: number, sections: Record<string, SectionConfig> }} BreakdownConfig */

/** @type {Record<string, BreakdownConfig>} */
export const DISTRIBUTION_CONFIG = {
  kri0006: {
    statusVariables: ['drv_study_disposition'],
    sections: {
      'Denominator:drv_study_disposition': { title: 'Study disposition', of: 'enrolled' },
    },
  },
  'kri0007-2': {
    statusVariables: ['drv_drg_completion'],
    sections: {
      'Numerator:drv_premature_discontinuation_reason': { title: 'Reasons for treatment discontinuation', of: 'discontinued' },
      'Denominator:drv_drg_completion': {
        title: 'Treatment disposition',
        of: 'dosed',
        labels: { Y: 'Treatment complete per protocol', N: 'Premature treatment discontinuation', 'Potential No': 'Potential premature treatment discontinuation' },
        blank: 'Treatment ongoing',
      },
    },
  },
  kri0019: {
    statusVariables: ['ip_treatment_status'],
    sections: {
      'Denominator:ip_treatment_status': { title: 'IP status', of: 'enrolled' },
    },
  },
  kri0014: {
    statusVariables: ['drv_eligibility_status'],
    sections: {
      'Numerator:ietestcd': { title: 'Top I/E criteria not met', of: 'criteria not met', topN: 5 },
      'Denominator:drv_eligibility_status': { title: 'Eligibility status', of: 'enrolled' },
    },
  },
  kri0015: {
    statusVariables: [],
    sections: {
      'Numerator:drv_premature_death_status': {
        title: 'Deaths by time from enrolment',
        of: 'deaths',
        labels: { 'Premature Death (1-30 days)': '1–30 days', 'Premature Death (31-90 days)': '31–90 days' },
      },
      'Numerator:drv_eligibility_status': { title: 'Deaths by eligibility', of: 'deaths' },
      'Numerator:drv_treatment_related_death': { title: 'Deaths by relatedness to treatment', of: 'deaths', labels: { Y: 'Treatment related' } },
    },
  },
  kri0004: {
    statusVariables: [],
    sections: {
      'Numerator:dvdecod': { title: 'Top 5 categories', of: 'deviations', topN: 5, ties: 'alphabetical' },
    },
  },
  kri0003: {
    statusVariables: [],
    sections: {
      'Numerator:dvdecod': { title: 'Top 5 categories', of: 'deviations', topN: 5, ties: 'alphabetical' },
    },
  },
  kri0012: {
    statusVariables: ['drv_study_disposition'],
    sections: {
      'Numerator:sf_reason': { title: 'Screen failure reasons', of: 'screen failures', topN: 5 },
      'Denominator:drv_study_disposition': { title: 'Screening status', of: 'screened' },
    },
  },
};

/** The configuration for a metric (catalog entry with `ID`), merged with any per-metric override. */
export function distributionConfig(metric, override = {}) {
  const base = metric ? DISTRIBUTION_CONFIG[metric.ID] : undefined;
  if (!base) return null;
  return { ...base, ...override, sections: { ...base.sections, ...(override.sections ?? {}) } };
}
