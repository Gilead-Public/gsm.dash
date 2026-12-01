// @ts-check
import { registerWidget } from '../registry.js';
import { gsmVizApi } from './adapter.js';
import { renderDistribution } from '../distribution-bar.js';
import { distributionConfig } from '../../config/distributions.js';
import { scopeTotals, sectionKey, sumSitesToStudy } from '../../data/distributions.js';

// gsm.viz metricDistribution (Gilead-Public/gsm.viz#623): one metric's Reporting_Distributions at one group as
// horizontal bars. It sums nothing, so the site rows are first summed to the study (or kept for one site) by
// gsm.dash's qualified `sumSitesToStudy`; the widget is handed those rows, the metric's catalog row and its
// Reporting_Results row for the same group. Labels, status variables and top-N come from the metric's breakdown
// configuration (src/config/distributions.js). A joint-count table (#10) has no gsm.viz equivalent and stays on
// distribution-bar, which is also what any card falls back to when the gsm.viz call throws.

const ratio = (/** @type {number} */ n, /** @type {number} */ d) => (d > 0 && n <= d ? n / d : null);

/**
 * metricDistribution's `{ distributions, metric, result }` and spec for one card, and how many recorded categories
 * its longest section has.
 * @param {{ rows: any[] | undefined, metric: any, study?: any, siteRows?: any[], studyId: string, date: string | null }} data
 * @param {{ config: any, groupId?: string | null, only?: string[] | null, exclude?: string[] | null, include?: string[] | null }} options
 */
export function distributionInputs({ rows, metric, study, siteRows, studyId, date }, { config, groupId = null, only = null, exclude = null, include = null }) {
  const group = groupId == null ? { GroupLevel: 'Study', GroupID: studyId } : { GroupLevel: 'Site', GroupID: groupId };
  const scope = { StudyID: studyId, SnapshotDate: date, MetricID: metric.MetricID, ...group };
  const keep = (/** @type {any} */ c) => (!exclude || !exclude.includes(c.Category)) && (!include || include.includes(c.Category));
  const sections = rows === undefined
    ? []
    : sumSitesToStudy(rows, { groupId: /** @type {any} */ (groupId) })
        .filter((s) => !only || only.includes(sectionKey(s.Source, s.Variable)))
        .sort((a, b) => (a.Source === b.Source ? 0 : a.Source === 'Numerator' ? -1 : 1));
  let longest = 0;
  const distributions = rows === undefined
    ? undefined
    : sections.flatMap((s) => {
        const sc = config.sections?.[sectionKey(s.Source, s.Variable)] ?? {};
        let categories = s.categories.filter(keep);
        // metricDistribution keeps the input order of equal counts, so ordering by name first makes ties alphabetical.
        if (sc.ties === 'alphabetical') categories = [...categories].sort((a, b) => String(a.Category).localeCompare(String(b.Category), 'en'));
        longest = Math.max(longest, categories.filter((c) => c.Category !== null).length);
        return categories.map((c) => ({ ...scope, Source: s.Source, Variable: s.Variable, Category: c.Category, Count: c.Count, Total: s.Total, Percent: ratio(c.Count, s.Total) }));
      });
  const wanted = only ?? sections.map((s) => sectionKey(s.Source, s.Variable));
  const specSections = wanted.map((key) => {
    const at = key.indexOf(':');
    const variable = key.slice(at + 1);
    const sc = config.sections?.[key] ?? {};
    return {
      source: key.slice(0, at),
      variable,
      title: sc.title ?? variable,
      status: (config.statusVariables ?? []).includes(variable),
      ...(Number.isFinite(sc.topN ?? config.topN) && { topN: sc.topN ?? config.topN }),
      ...(sc.of && { labels: { percent: `% of ${sc.of}` } }),
    };
  });
  const totals = scopeTotals({ study, siteRows, groupId: /** @type {any} */ (groupId) });
  const result = totals ? { ...scope, Numerator: totals.Numerator, Denominator: totals.Denominator, Metric: totals.Denominator > 0 ? totals.Numerator / totals.Denominator : null } : undefined;
  return {
    data: { distributions, metric: { MetricID: metric.MetricID, Metric: metric.Metric, Numerator: metric.Numerator, Denominator: metric.Denominator }, result },
    spec: { sections: specSections, colors: config.colours ?? {} },
    longest,
  };
}

/** Caps each section's bars at `maxBars`, unless it keeps its top N however small the card (#19). */
const capped = (spec, config, maxBars) => ({
  ...spec,
  sections: spec.sections.map((s) => {
    const sc = config.sections?.[sectionKey(s.source, s.variable)] ?? {};
    if (sc.keepTopN || !Number.isFinite(maxBars)) return s;
    return { ...s, topN: Math.min(s.topN ?? Infinity, maxBars) };
  }),
});

const overflows = (/** @type {HTMLElement} */ el) => el.isConnected && el.clientHeight > 0 && el.scrollHeight > el.clientHeight;

/**
 * A breakdown card drawn by gsm.viz: the lead section of another metric first, if the card has one, then the card's
 * own sections. While it overflows its box each section shows one bar fewer, down to one, as distribution-bar does.
 */
export function renderVizMetricDistribution(el, data, config = {}) {
  const { only = null, joint = null, exclude = null, lead = null, ...options } = /** @type {any} */ (config);
  if (joint) return renderDistribution(el, data, config);
  try {
    const merged = distributionConfig(data.metric, options);
    if (!merged) throw new Error(`${data.metric?.MetricID} has no breakdown configuration`);
    const main = distributionInputs(
      { rows: data.distributions, metric: data.metric, study: data.study, siteRows: data.siteRows, studyId: data.studyId, date: data.date },
      { config: merged, groupId: options.groupId ?? null, only, exclude },
    );
    const { only: _o, joint: _j, ...leadOptions } = lead?.config ?? {};
    const leadConfig = lead && data.leadMetric ? distributionConfig(data.leadMetric, leadOptions) : null;
    const first = lead && leadConfig && data.leadDistributions?.length
      ? distributionInputs({ rows: data.leadDistributions, metric: data.leadMetric, studyId: data.studyId, date: data.date }, { config: leadConfig, only: [lead.section], include: lead.categories })
      : null;
    const api = gsmVizApi();
    el.removeAttribute('data-tight');
    el.replaceChildren();
    const leadBox = first ? el.appendChild(Object.assign(document.createElement('div'), { className: 'viz-dist-lead' })) : null;
    const mainBox = el.appendChild(Object.assign(document.createElement('div'), { className: 'viz-dist-main' }));
    /** @type {HTMLElement | null} */
    let root = null;
    const draw = (/** @type {number} */ maxBars) => {
      if (leadBox && first && leadConfig) api.metricDistribution(leadBox, first.data, capped(first.spec, leadConfig, maxBars));
      root = api.metricDistribution(mainBox, main.data, capped(main.spec, merged, maxBars));
    };
    draw(Infinity);
    for (let bars = Math.max(main.longest, first?.longest ?? 0) - 1; bars >= 1 && overflows(el); bars--) draw(bars);
    el.dataset.state = /** @type {HTMLElement | null} */ (root)?.dataset.state ?? 'ok';
    el.dataset.viz = 'metricDistribution';
    el.toggleAttribute('data-fits', !overflows(el));
    return { notes: [] };
  } catch (err) {
    console.error('[gsm.dash] gsm.viz metricDistribution failed; showing distribution-bar instead:', err);
    delete el.dataset.viz;
    el.replaceChildren();
    return renderDistribution(el, data, config);
  }
}

registerWidget({
  name: 'viz-metric-distribution',
  label: 'Breakdowns (gsm.viz)',
  version: '0.1.0',
  dataSpec: { results: 'self', distributions: 'self' },
  fits: true,
  appliesTo: (metric, config) => (distributionConfig(metric, config) ? null : 'it has no breakdown configuration'),
  render: renderVizMetricDistribution,
});
