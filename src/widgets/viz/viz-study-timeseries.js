// @ts-check
import { registerWidget } from '../registry.js';
import { chartConfig, clone, gsmVizApi, renderChart } from './adapter.js';
import { esc, fmtInt, fmtPct } from '../../util/format.js';

// A metric's study rate at every snapshot (#17), drawn by gsm.viz's timeSeries as one study line.

/** @typedef {{ SnapshotDate: string, Numerator: number | null, Denominator: number | null, Metric: number | null }} SeriesRow */

/**
 * What the widget shows: a note when no snapshot has a usable rate, a note with the value when the study has one
 * snapshot, otherwise the chart, whose unusable snapshots are gaps.
 * @param {SeriesRow[]} series
 * @returns {'none' | 'single' | 'chart'}
 */
export function seriesState(series) {
  if (!series.some((r) => r.Metric != null)) return 'none';
  return series.length === 1 ? 'single' : 'chart';
}

/**
 * The rows gsm.viz plots, its own copies; each rate is the pooled numerator ÷ the pooled denominator (#17).
 * @param {SeriesRow[]} series
 */
export const chartRows = (series) => clone(series);

/**
 * gsm.viz's timeSeries as a single study line: the study's rows selected, no site distribution.
 * @param {any} metric
 * @param {string} studyId
 */
export const chartOptions = (metric, studyId) =>
  chartConfig(metric, { GroupLevel: 'Study', y: 'Metric', selectedGroupIDs: [studyId], distributionDisplay: 'none' });


/**
 * Every snapshot with its counts and rate, "—" where there is none, for screen readers.
 * @param {any} metric
 * @param {SeriesRow[]} series
 */
export function seriesTableHtml(metric, series) {
  const head = ['Snapshot', metric.Numerator ?? 'Numerator', metric.Denominator ?? 'Denominator', metric.Metric ?? 'Rate'];
  const rows = series
    .map((r) => `<tr><th scope="row">${esc(r.SnapshotDate)}</th><td>${fmtInt(r.Numerator)}</td><td>${fmtInt(r.Denominator)}</td><td>${fmtPct(r.Metric)}</td></tr>`)
    .join('');
  return `<table class="sr-only"><caption>${esc(metric.Metric ?? 'Rate')} at each snapshot</caption><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}

/**
 * @param {'none' | 'single'} state
 * @param {SeriesRow[]} series
 */
function noteHtml(state, series) {
  if (state === 'none') return '<p class="ts-note">No rate is available yet.</p>';
  const [row] = series;
  return `<p class="ts-note">One snapshot so far, ${esc(row.SnapshotDate)}: ${fmtPct(row.Metric)} (${fmtInt(row.Numerator)} / ${fmtInt(row.Denominator)}).</p>`;
}

/**
 * The part's heading: its card's title, with what each point is in its hover.
 * @param {any} metric
 * @param {string | undefined} title
 */
function headHtml(metric, title) {
  if (!title) return '';
  const tip = `<b>${esc(title)}</b><br>${esc(metric.Numerator ?? 'Numerator')} ÷ ${esc(metric.Denominator ?? 'Denominator')}, at each snapshot`;
  return `<div class="sec-head ts-head" data-tip="${esc(tip)}"><div class="sub-h">${esc(title)}</div></div>`;
}

/**
 * @param {any} el
 * @param {{ studyId: string, metric: any, series?: SeriesRow[] }} data
 * @param {{ height?: number, title?: string }} [config]
 */
export function renderStudyTimeSeries(el, data, config = {}) {
  const series = data.series ?? [];
  const state = seriesState(series);
  el.dataset.state = 'ok';
  const head = headHtml(data.metric, config.title);
  const table = seriesTableHtml(data.metric, series);
  if (state !== 'chart') {
    el.innerHTML = `<div class="ts-widget" data-state="${state}">${head}${noteHtml(state, series)}${table}</div>`;
    return {};
  }
  el.innerHTML = `<div class="ts-widget" data-state="chart">${head}<div class="ts-chart"></div>${table}</div>`;
  return renderChart(el.querySelector('.ts-chart'), { chartName: 'timeSeries', title: data.metric.Abbreviation, height: config.height ?? 240, caption: false }, (container) =>
    gsmVizApi().timeSeries(container, chartRows(series), chartOptions(data.metric, data.studyId), [], null, null),
  );
}

registerWidget({
  name: 'study-timeseries',
  label: 'Over time (study)',
  version: '0.1.0',
  dataSpec: { series: 'self' },
  render: renderStudyTimeSeries,
  appliesTo: (/** @type {any} */ metric) => (metric?.Display === 'per_28d' ? 'it is reported per 28 days of exposure, and this chart plots proportions' : null),
});
