// Reporting_Distributions → the Layout A distribution view model.
// The pipeline publishes site rows only. Summing them to study level is the one piece of dashboard logic
// here, kept in `sumSitesToStudy` so it can be qualified on its own. Everything else is
// presentation: sorting, collapsing and labelling.

export const NOT_RECORDED = 'Not recorded';
export const NEUTRAL_COLOUR = 'var(--na)';

export const sectionKey = (source, variable) => `${source}:${variable}`;

/**
 * A configured name or colour for a category. Only the map's own keys count: the data may send a code such as
 * `constructor`, which every object inherits.
 * @param {Record<string, string> | null | undefined} map
 * @param {string | null} category
 */
export const entryFor = (map, category) => (map != null && category != null && Object.hasOwn(map, category) ? map[category] : undefined);

/**
 * Sum one metric's site rows to study level (or keep one group with `groupId`).
 * Per Source × Variable × Category: Σ Count and Σ Participants. Per Source × Variable: Σ Total, taking each
 * site's Total once (it repeats on every category row). Category order is first appearance. Rows at other group levels
 * (country, study) are left out, so they're never counted as extra sites.
 */
export function sumSitesToStudy(rows, { groupId = null } = {}) {
  const sections = new Map();
  for (const r of rows) {
    if (r.GroupLevel !== 'Site') continue;
    if (groupId != null && r.GroupID !== groupId) continue;
    const key = sectionKey(r.Source, r.Variable);
    let s = sections.get(key);
    if (!s) {
      s = { Source: r.Source, Variable: r.Variable, Total: 0, sites: new Set(), categories: new Map() };
      sections.set(key, s);
    }
    if (!s.sites.has(r.GroupID)) {
      s.sites.add(r.GroupID);
      s.Total += r.Total;
    }
    const c = s.categories.get(r.Category) ?? { Category: r.Category, Count: 0, Participants: 0 };
    c.Count += r.Count;
    c.Participants += r.Participants;
    s.categories.set(r.Category, c);
  }
  return [...sections.values()].map(({ Source, Variable, Total, categories }) => ({ Source, Variable, Total, categories: [...categories.values()] }));
}

/**
 * One category's share of its breakdown at study level (#72): its Count over the breakdown's Total, each summed over
 * the study's sites before dividing. A category no site has rows for counts 0. The blank category is its null and
 * "Not recorded" rows together, as the breakdown draws them in one bar. Null without site rows for the breakdown, or
 * when their Total is 0, so a share is never made up.
 * @param {any[] | undefined} rows One metric's Reporting_Distributions rows.
 * @param {string} section The breakdown, as `Source:Variable`.
 * @param {string} category
 * @returns {{ count: number, total: number, share: number } | null}
 */
export function categoryShare(rows, section, category) {
  const s = sumSitesToStudy(rows ?? []).find((x) => sectionKey(x.Source, x.Variable) === section);
  if (!s || !(s.Total > 0)) return null;
  const named = isBlank(category) ? s.categories.filter((c) => isBlank(c.Category)) : s.categories.filter((c) => c.Category === category);
  const count = named.reduce((a, c) => a + c.Count, 0);
  return { count, total: s.Total, share: count / s.Total };
}

const ratio = (n, d) => (d > 0 ? n / d : null);

// The pipeline sends a blank value as the category "Not recorded" (gsm.core's Input_Rate_Dist); older data as null.
export const isBlank = (category) => category === null || category === NOT_RECORDED;

// Ties keep the rows' order unless a section asks for alphabetical ones (#19), so the top N it shows is stable.
function orderAndCollapse(categories, topN, ties) {
  const recorded = categories.filter((c) => !isBlank(c.Category));
  const blanks = categories.filter((c) => isBlank(c.Category));
  const blank = blanks.length ? { Category: null, Count: blanks.reduce((a, c) => a + c.Count, 0) } : null;
  const byName = (a, b) => (ties === 'alphabetical' ? String(a.c.Category).localeCompare(String(b.c.Category), 'en') : 0);
  const sorted = recorded.map((c, i) => ({ c, i })).sort((a, b) => b.c.Count - a.c.Count || byName(a, b) || a.i - b.i).map(({ c }) => c);
  const shown = Number.isFinite(topN) && sorted.length > topN ? sorted.slice(0, topN) : sorted;
  const rest = sorted.slice(shown.length);
  return { shown, rest, blank: blank && blank.Count > 0 ? blank : null };
}

/** The metric's Numerator and Denominator for the same scope as the distribution rows: the study, or one group. */
export function scopeTotals({ study, siteRows, groupId = null }) {
  if (groupId == null) return study ?? null;
  const row = (siteRows ?? []).find((r) => r.GroupID === groupId);
  return row ? { Numerator: row.Numerator, Denominator: row.Denominator } : null;
}

/**
 * The view model for one metric. `config` is the metric's distribution configuration (labels, top-N, status
 * variables, colours); without one the metric is "missing". With one but no rows it is "empty": either the
 * snapshot publishes no distributions at all (`rows` undefined: no table, or an empty one), or none
 * for this metric or group. Header and percentages use the same scope as the rows (`groupId` or the study).
 * A card shows the sections `only` names ('Source:Variable' keys), or all of them. `exclude` leaves categories out
 * of a section, each share staying of the section's whole total.
 * @param {{ rows: any[] | undefined, metric: any, study: any, siteRows?: any[], config: any, groupId?: string | null, only?: string[] | null, exclude?: string[] | null }} input
 */
export function buildDistributionModel({ rows, metric, study, siteRows, config, groupId = null, only = null, exclude = null }) {
  if (!config) return { state: 'missing' };
  const totals = scopeTotals({ study, siteRows, groupId });
  if (rows === undefined) return { state: 'empty', reason: 'not-published', header: header(metric, totals) };
  const sections = sumSitesToStudy(rows, { groupId })
    .filter((s) => !only || only.includes(sectionKey(s.Source, s.Variable)))
    .map((s) => (exclude ? { ...s, categories: s.categories.filter((c) => !exclude.includes(c.Category)) } : s));
  if (!sections.length) return { state: 'empty', reason: 'no-rows', header: header(metric, totals) };

  const ordered = [...sections].sort((a, b) => (a.Source === b.Source ? 0 : a.Source === 'Numerator' ? -1 : 1));
  return {
    state: 'ok',
    header: header(metric, totals),
    sections: ordered.map((s) => section(s, { config })),
  };
}

function header(metric, totals) {
  return {
    name: metric?.Metric ?? '',
    percent: totals ? ratio(totals.Numerator, totals.Denominator) : null,
    numerator: totals?.Numerator ?? null,
    denominator: totals?.Denominator ?? null,
  };
}

// Status sections (the metric's denominator) show each category's share of their population and its count (#48);
// reason sections (its numerator) show counts (design follow-up, 2026-11-13). `population` names what the section's
// total counts, as in "% of 366 enrolled" (#48). A section's `labels` name its categories, and `blank` names its blank
// category, which is then shown as a category of its own, still last, and not footnoted (#10).
function section(s, { config }) {
  const sc = config.sections?.[sectionKey(s.Source, s.Variable)] ?? {};
  const isStatus = (config.statusVariables ?? []).includes(s.Variable);
  const colours = config.colours ?? null;
  const display = s.Source === 'Denominator' ? 'percent' : 'count';
  // A section that keeps its top N (#19) shows all of them however small its card; the host grows the cards instead.
  const topN = sc.topN ?? config.topN ?? Infinity;
  const { shown, rest, blank } = orderAndCollapse(s.categories, topN, sc.ties);

  // `key` is what a configured colour is found by: the category as sent, and "Not recorded" for the blank, whose
  // null and "Not recorded" rows are one bar.
  const bar = (c, label, kind, key = c.Category) => ({
    kind,
    category: c.Category,
    key,
    label,
    count: c.Count,
    percent: display === 'percent' ? ratio(c.Count, s.Total) : null,
    colour: kind === 'category' && isStatus ? (entryFor(colours, key) ?? NEUTRAL_COLOUR) : null,
    // Whether the colour is the fallback, which a reader's bar pick replaces (#46), not one the configuration sets.
    fallback: kind === 'category' && isStatus && entryFor(colours, key) == null,
  });

  const bars = shown.map((c) => bar(c, entryFor(sc.labels, c.Category) ?? c.Category, 'category'));
  if (rest.length) {
    const more = { Category: null, Count: rest.reduce((a, c) => a + c.Count, 0) };
    bars.push(bar(more, `+ ${rest.length} more`, 'more'));
  }
  if (blank) bars.push(bar(blank, sc.blank ?? NOT_RECORDED, sc.blank ? 'category' : 'not-recorded', NOT_RECORDED));

  const counted = s.categories.reduce((a, c) => a + c.Count, 0);
  const footnotes = [];
  if (counted > s.Total) footnotes.push('multi');
  if (blank && !sc.blank) footnotes.push('not-recorded');

  return {
    source: s.Source,
    variable: s.Variable,
    title: sc.title ?? s.Variable,
    display,
    population: sc.of ?? null,
    total: s.Total,
    isStatus,
    bars,
    footnotes,
  };
}
