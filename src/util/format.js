// Environment-free formatting helpers, shared by widgets and components.
export const esc = (value) =>
  String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const fmtPct = (rate, digits = 1) => (rate == null ? '—' : `${(rate * 100).toFixed(digits)}%`);

export const fmtInt = (value) => (value == null ? '—' : Number(value).toLocaleString('en-US'));

// --- metric display rules (glossary `Display`) ---------------------------------
// The rule is a formatting instruction only: rates are computed (and flagged)
// upstream as Σn / Σd, and the 28-day rescale is a constant factor, so sort
// order and outliers never depend on it.

export const DAYS_PER_MONTH = 28;

const POPULATION_SHORT = { Enrolled: 'enr.', Dosed: 'dosed', Screened: 'scr.' };

/** The rate as the glossary displays it: per 28 days for exposure metrics, else the raw proportion. */
export function displayRate(metric, rate) {
  if (rate == null) return null;
  return metric?.Display === 'per_28d' ? rate * DAYS_PER_MONTH : rate;
}

/** One-number form of a metric's rate: "1.15" (per 28 d) or "12.4%". */
export function fmtRate(metric, rate) {
  if (rate == null) return '—';
  return metric?.Display === 'per_28d' ? displayRate(metric, rate).toFixed(2) : fmtPct(rate);
}

/** Short unit line for headers: "n (% enr.)", "/ 28 d", "% scr.", "%". */
export function metricUnit(metric) {
  const pop = POPULATION_SHORT[metric?.Population];
  switch (metric?.Display) {
    case 'count_pct':
      return pop ? `n (% ${pop})` : 'n (%)';
    case 'per_28d':
      return `/ ${DAYS_PER_MONTH} d`;
    default:
      return pop ? `% ${pop}` : '%';
  }
}

/** @param {string | undefined} name A name, or nothing when it is missing or blank. */
const named = (name) => (typeof name === 'string' && name.trim() ? name : null);

/**
 * A metric's label in the portfolio (#46): its abbreviation, its short name or its full name, falling back to the
 * abbreviation when the catalog has no such name, or a blank one.
 * @param {{ Abbreviation: string, ShortName?: string, Metric?: string }} metric
 * @param {string} [choice] abbr, short or full
 */
export const metricLabel = (metric, choice = 'abbr') =>
  (choice === 'short' ? named(metric.ShortName) : choice === 'full' ? named(metric.Metric) : null) ?? metric.Abbreviation;

/** A name as it reads on the page, its spaces collapsed, so two that look the same compare the same. @param {string} name */
const asRead = (name) => name.trim().replace(/\s+/g, ' ');

/**
 * Of `names`, those that aren't blank and read differently from what is already `shown` and from each other (#46).
 * @param {Array<string | null | undefined>} shown
 * @param {Array<string | null | undefined>} names
 * @returns {string[]}
 */
export const distinctNames = (shown, names) => {
  const seen = new Set(shown.map((n) => named(n ?? undefined)).filter((n) => n != null).map(asRead));
  return /** @type {string[]} */ (names.map((n) => named(n ?? undefined)).filter((n) => {
    if (n == null || seen.has(asRead(n))) return false;
    seen.add(asRead(n));
    return true;
  }));
};

/**
 * A metric's other names, beside its label (#46): of its full name, abbreviation and short name, those that read
 * differently from the label and from each other, so a hover gives each name once and Config never shows one twice.
 * @param {{ Abbreviation: string, ShortName?: string, Metric?: string }} metric
 * @param {string} [choice]
 */
export const otherNames = (metric, choice = 'abbr') =>
  distinctNames([metricLabel(metric, choice)], [metric.Metric, metric.Abbreviation, metric.ShortName]);

/** Long form of the display rule, for tooltips and the glossary. */
export function displayLabel(metric) {
  switch (metric?.Display) {
    case 'count_pct':
      return `count (% of ${(metric.Denominator ?? 'denominator').toLowerCase()})`;
    case 'per_28d':
      return `events per ${DAYS_PER_MONTH} days of exposure (n ÷ d × ${DAYS_PER_MONTH})`;
    default:
      return 'percent (n ÷ d)';
  }
}

/** What a portfolio figure reads when no study contributes a count to it (#73), which isn't a zero. */
export const NOT_AVAILABLE = 'Not available';
/** The same in a Compact tile, which has no room for the words; its hover says them. */
export const NOT_AVAILABLE_SHORT = 'N/A';

/**
 * Whether no study contributes a count to a pooled figure (#73). A zero denominator is data.
 * @param {{ NumStudies?: number } | null | undefined} rollup
 */
export const noData = (rollup) => rollup?.NumStudies === 0;

/**
 * A rollup ({Numerator, Denominator, Rate}) rendered by the metric's display
 * rule. `html` carries markup for the secondary percent; `text` is plain.
 */
export function fmtMetric(metric, rollup = {}) {
  const parts = metricParts(metric, rollup);
  if (!parts) return { html: '<span class="muted">—</span>', text: '—' };
  if (parts.pc) return { html: `${parts.main}<span class="pc">${parts.pc}</span>`, text: `${parts.main}${parts.pc}` };
  return { html: parts.main, text: parts.main };
}

/**
 * What fmtMetric shows, in pieces: nothing when there is no rate, else the main figure and, for n (%) metrics, the
 * secondary percent.
 */
export function metricParts(metric, { Numerator, Denominator, Rate } = {}) {
  const rate = Rate ?? (Denominator ? Numerator / Denominator : null);
  if (rate == null) return null;
  if (metric?.Display === 'count_pct') return { main: fmtInt(Numerator), pc: ` (${fmtPct(rate)})` };
  return { main: fmtRate(metric, rate), pc: null };
}

/** The small n / d line beside a headline: "of 988 enrolled" when the headline already carries the count. */
export function ndLine(metric, row) {
  if (!row) return 'no data';
  if (metric?.Display === 'count_pct') return `of ${fmtInt(row.Denominator)}${metric.Population ? ` ${metric.Population.toLowerCase()}` : ''}`;
  if (metric?.Display === 'per_28d') return `${fmtInt(row.Numerator)} in ${fmtInt(row.Denominator)} days`;
  return `${fmtInt(row.Numerator)} / ${fmtInt(row.Denominator)}`;
}

