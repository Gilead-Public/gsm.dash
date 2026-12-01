// @ts-check
import { registerWidget } from '../registry.js';
import { gsmVizApi, renderChart } from './adapter.js';
import { DAYS_PER_MONTH, displayRate, esc } from '../../util/format.js';
import { cardValue } from '../../app/card-value.js';

// gsm.viz metricOverview (Gilead-Public/gsm.viz#622): one metric's value, numerator and denominator for one group. It
// shows the values it is given and recalculates nothing, so the study's pooled site rows (store.studyRollup) become one
// Study-level Reporting_Results row. Per 28 days, the row carries the rate and N already rescaled the way the card
// header shows them (src/app/card-value.js).

const PER_28D_DENOMINATOR = '28-day periods of exposure';

/**
 * metricOverview's `{ results, metric }` and the spec options that format them, for one metric at study level.
 * @param {any} metric The catalog's metric row.
 * @param {{ Numerator: number, Denominator: number, Metric: number | null } | null} study The pooled site rows.
 * @param {{ studyId: string, date: string | null }} scope
 */
export function overviewInputs(metric, study, { studyId, date }) {
  const per28 = metric?.Display === 'per_28d';
  const row = {
    MetricID: metric.MetricID,
    Metric: metric.Metric,
    Numerator: metric.Numerator,
    Denominator: per28 ? PER_28D_DENOMINATOR : metric.Denominator,
  };
  const results = study
    ? [
        {
          StudyID: studyId,
          GroupLevel: 'Study',
          GroupID: studyId,
          MetricID: metric.MetricID,
          SnapshotDate: date,
          Metric: displayRate(metric, study.Metric),
          Numerator: study.Numerator,
          Denominator: per28 ? study.Denominator / DAYS_PER_MONTH : study.Denominator,
        },
      ]
    : [];
  const spec = per28 ? { format: { Metric: ',.2f', Denominator: ',.1f' } } : {};
  return { data: { results, metric: row }, spec };
}

/** The card header's own markup, for a study without rows or a gsm.viz call that fails. */
function nativeCardValue(el, metric, study) {
  const v = cardValue(metric, study);
  el.innerHTML = `<span class="card-rate"><b class="big">${esc(v.rate)}</b>${v.unit ? `<span class="unit">${esc(v.unit)}</span>` : ''}</span><span class="card-nd">${esc(`${v.n} / ${v.N}`)}</span>`;
}

/**
 * A card header's value and n / N (#32, #48), drawn by gsm.viz metricOverview in its header layout. The card's title
 * already names the metric, so the header's name is hidden, and its value and fraction take the card header's classes.
 * @param {HTMLElement} el
 * @param {{ metric: any, study: any, studyId: string, date: string | null }} input
 */
export function renderCardValue(el, { metric, study, studyId, date }) {
  if (!study) return nativeCardValue(el, metric, study);
  try {
    const { data, spec } = overviewInputs(metric, study, { studyId, date });
    el.replaceChildren();
    const root = gsmVizApi().metricOverview(el, data, { ...spec, layout: 'header' });
    const value = root.querySelector('.gsm-metric-header__value');
    const fraction = root.querySelector('.gsm-metric-header__fraction');
    if (!value || !fraction) throw new Error('metricOverview drew no value or fraction');
    const rate = document.createElement('span');
    rate.className = 'card-rate';
    value.replaceWith(rate);
    value.classList.add('big');
    rate.append(value);
    const unit = cardValue(metric, study).unit;
    if (unit) {
      const u = document.createElement('span');
      u.className = 'unit';
      u.textContent = unit;
      rate.append(u);
    }
    fraction.classList.add('card-nd');
    el.dataset.viz = 'metricOverview';
  } catch (err) {
    console.error('[gsm.dash] gsm.viz metricOverview failed in the card header:', err);
    delete el.dataset.viz;
    nativeCardValue(el, metric, study);
  }
}

/** The widget: metricOverview's list layout for the study (or `config.layout: 'header'`). */
export function renderVizMetricOverview(el, data, config = {}) {
  const { metric, study, studyId, date } = data;
  return renderChart(el, { chartName: 'metricOverview', title: metric?.Abbreviation, height: config.height ?? null }, (container) => {
    const { data: input, spec } = overviewInputs(metric, study, { studyId, date });
    gsmVizApi().metricOverview(container, input, { ...spec, layout: config.layout ?? 'list' });
    return null;
  });
}

registerWidget({
  name: 'viz-metric-overview',
  label: 'Metric overview (gsm.viz)',
  version: '0.1.0',
  dataSpec: { results: 'self' },
  render: renderVizMetricOverview,
});
