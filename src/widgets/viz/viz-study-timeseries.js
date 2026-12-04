// @ts-check
import { registerWidget } from '../registry.js';
import { chartConfig, clone, gsmVizApi, renderChart } from './adapter.js';
import { esc, fmtInt, fmtPct } from '../../util/format.js';
import { openOverlay } from '../overlay.js';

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
 * gsm.viz's timeSeries as a single study line in percent: the study's rows selected, no site distribution and no
 * legend, styled by `theme` (#17).
 * @param {any} metric
 * @param {string} studyId
 * @param {object | null} [theme]
 */
export const chartOptions = (metric, studyId, theme = null) =>
  chartConfig(metric, { GroupLevel: 'Study', y: 'Metric', selectedGroupIDs: [studyId], distributionDisplay: 'none', displayLegend: false, metricFormat: '.1%', theme });

/**
 * The dashboard's colours and font where the chart draws, so it follows the light or dark theme (#17). Axis text is
 * --ink-2, which has 4.5:1 on the card in both themes.
 * @param {Element} el
 */
export function chartTheme(el) {
  const css = getComputedStyle(el);
  const v = (/** @type {string} */ name) => css.getPropertyValue(name).trim();
  return {
    lineColor: v('--accent'),
    lineWidth: 2,
    pointColor: v('--accent'),
    pointRadius: 3,
    textColor: v('--ink-2'),
    gridColor: v('--line'),
    fontFamily: css.fontFamily,
    fontSize: 11,
    titleFontSize: 11,
    tooltip: { backgroundColor: v('--ink'), borderColor: v('--ink'), textColor: v('--bg') },
    backgroundColor: 'transparent',
  };
}

/**
 * Calls `redraw` whenever the page's theme changes: the Admin panel's setting, or the system's under Auto. Returns what
 * stops watching.
 * @param {() => void} redraw
 */
function onThemeChange(redraw) {
  if (typeof MutationObserver === 'undefined') return () => {};
  const observer = new MutationObserver(redraw);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const scheme = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  scheme?.addEventListener?.('change', redraw);
  return () => {
    observer.disconnect();
    scheme?.removeEventListener?.('change', redraw);
  };
}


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
 * The part's heading: its card's title, with what each point is in its hover. None for a note without a title; a chart
 * always has one, to hold its Full chart link.
 * @param {any} metric
 * @param {string | undefined} title
 */
function headHtml(metric, title) {
  if (title === undefined) return '';
  const tip = `<b>${esc(title || metric.Metric)}</b><br>${esc(subtitle(metric))}`;
  return `<div class="sec-head ts-head" data-tip="${esc(tip)}"><div class="sub-h">${esc(title)}</div></div>`;
}

/** The full chart's height: up to 420px, less on a short screen, so the dialog fits. */
const fullHeight = () => Math.max(160, Math.min(420, Math.floor(globalThis.innerHeight - 200)));

/** What each point is. @param {any} metric */
const subtitle = (metric) => `${metric.Numerator ?? 'Numerator'} ÷ ${metric.Denominator ?? 'Denominator'}, at each snapshot`;

/**
 * Draws the chart into `container`; returns what to destroy.
 * @param {HTMLElement} container
 * @param {{ studyId: string, metric: any }} data
 * @param {SeriesRow[]} series
 * @param {number} height
 */
const drawChart = (container, data, series, height) =>
  renderChart(container, { chartName: 'timeSeries', title: data.metric.Abbreviation, height, caption: false }, (box) =>
    gsmVizApi().timeSeries(box, chartRows(series), chartOptions(data.metric, data.studyId, chartTheme(box)), null, null, null),
  );

/**
 * Draws the chart, and draws it again whenever the theme changes. What it returns destroys the current chart and stops
 * watching; its chart is null when gsm.viz can't draw it.
 * @param {HTMLElement} container
 * @param {{ studyId: string, metric: any }} data
 * @param {SeriesRow[]} series
 * @param {number} height
 */
function drawThemed(container, data, series, height) {
  let current = drawChart(container, data, series, height);
  if (!current.chart) return current;
  const stop = onThemeChange(() => {
    current.chart?.destroy?.();
    current = drawChart(container, data, series, height);
  });
  return {
    chart: {
      destroy: () => {
        stop();
        current.chart?.destroy?.();
      },
    },
  };
}

/**
 * Draws the series in its part: 240px tall in a Side by side panel, 190px in one column (Stacked, Bars, or a card of its
 * own), unless `config.height` says otherwise. Once it has drawn, a Full chart link opens it at full width over the
 * page; a chart that fails to draw leaves the adapter's placeholder and no link.
 * @param {any} el
 * @param {{ studyId: string, metric: any, series?: SeriesRow[] }} data
 * @param {{ height?: number, title?: string }} [config]
 */
export function renderStudyTimeSeries(el, data, config = {}) {
  const series = data.series ?? [];
  const state = seriesState(series);
  el.dataset.state = 'ok';
  const table = seriesTableHtml(data.metric, series);
  if (state !== 'chart') {
    el.innerHTML = `<div class="ts-widget" data-state="${state}">${headHtml(data.metric, config.title)}${noteHtml(state, series)}${table}</div>`;
    return {};
  }
  el.innerHTML = `<div class="ts-widget" data-state="chart">${headHtml(data.metric, config.title ?? '')}<div class="ts-chart"></div>${table}</div>`;
  const drawn = drawThemed(el.querySelector('.ts-chart'), data, series, config.height ?? (el.closest?.('.card.panel.wide') ? 240 : 190));
  if (!drawn.chart) return drawn;
  el.querySelector('.ts-head').insertAdjacentHTML('beforeend', '<button type="button" class="ts-expand">Full chart ↗</button>');
  el.querySelector('.ts-expand').addEventListener('click', (/** @type {MouseEvent} */ e) =>
    openOverlay({
      title: config.title ?? data.metric.Metric,
      subtitle: subtitle(data.metric),
      opener: /** @type {HTMLElement} */ (e.currentTarget),
      draw: (body) => {
        body.innerHTML = `<div class="ts-chart"></div>${table}`;
        const { chart } = drawThemed(/** @type {HTMLElement} */ (body.querySelector('.ts-chart')), data, series, fullHeight());
        return () => chart?.destroy?.();
      },
    }),
  );
  return drawn;
}

registerWidget({
  name: 'study-timeseries',
  label: 'Over time (study)',
  version: '0.1.0',
  dataSpec: { series: 'self' },
  render: renderStudyTimeSeries,
  appliesTo: (/** @type {any} */ metric) => (metric?.Display === 'per_28d' ? 'it is reported per 28 days of exposure, and this chart plots proportions' : null),
});
