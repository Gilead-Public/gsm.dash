// @ts-check
import { describe, it, expect } from 'vitest';
import { PortfolioStore } from '../src/data/store.js';
import { resolveData } from '../src/widgets/resolve.js';
import { missingLayers } from '../src/widgets/registry.js';
import { EXEC_ALLOW_LIST } from '../src/app/study-page-spec.js';
import { chartOptions, chartRows, renderStudyTimeSeries, seriesState, seriesTableHtml } from '../src/widgets/viz/viz-study-timeseries.js';
import { generatePortfolio } from '../scripts/generate-example-data.mjs';

const { manifest, snapshots } = generatePortfolio();
const STUDY = manifest.studies[0].StudyID;
/** @param {string} id */
const metricById = (id) => /** @type {any} */ (manifest.metrics.find((/** @type {any} */ m) => m.ID === id));
const ELIGIBILITY = metricById('kri0014');
const PER_28D = /** @type {any} */ (manifest.metrics.find((/** @type {any} */ m) => m.Display === 'per_28d' && m.GroupLevel === 'Site'));

const row = (/** @type {string} */ date, /** @type {number | null} */ n, /** @type {number | null} */ d) => ({
  GroupID: STUDY, GroupLevel: 'Study', MetricID: ELIGIBILITY.MetricID, SnapshotDate: date,
  Numerator: n, Denominator: d, Metric: n !== null && d ? n / d : null, Score: null, Flag: null,
});

describe('the study time-series widget (#17)', () => {
  it('shows a note when no snapshot has a rate, a note with the value for a single snapshot, and the chart otherwise', () => {
    expect(seriesState([]), 'no snapshots').toBe('none');
    expect(seriesState([row('2026-01-31', null, null)]), 'one snapshot without data').toBe('none');
    expect(seriesState([row('2026-01-31', 0, 0), row('2026-02-28', null, null)]), 'no usable rate in two').toBe('none');
    expect(seriesState([row('2026-01-31', 37, 988)]), 'one snapshot with a rate').toBe('single');
    expect(seriesState([row('2026-01-31', null, null), row('2026-02-28', 3, 40)]), 'two, one usable').toBe('chart');
    expect(seriesState([row('2026-01-31', null, null), row('2026-02-28', 0, 12)]), 'a real 0% is the only rate').toBe('chart');
    expect(seriesState([row('2026-01-31', 0, 12)]), 'one snapshot at 0%').toBe('single');
  });

  it('draws the notes with the value as the card header formats it', () => {
    const el = { innerHTML: '', dataset: {} };
    renderStudyTimeSeries(el, { studyId: STUDY, metric: ELIGIBILITY, series: [row('2026-06-30', 37, 988)] });
    expect(el.innerHTML).toContain('data-state="single"');
    expect(el.innerHTML).toContain('One snapshot so far, 2026-06-30: 3.7% (37 / 988).');
    renderStudyTimeSeries(el, { studyId: STUDY, metric: ELIGIBILITY, series: [row('2026-06-30', 0, 0)] });
    expect(el.innerHTML).toContain('data-state="none"');
    expect(el.innerHTML).toContain('No rate is available yet.');
  });

  it('lists every snapshot for screen readers, its counts kept and "—" where there is no rate', () => {
    const html = seriesTableHtml(ELIGIBILITY, [row('2026-01-31', null, null), row('2026-02-28', 2, 0), row('2026-03-31', 0, 40), row('2026-04-30', 37, 988)]);
    const cells = [...html.matchAll(/<tr><th scope="row">([^<]*)<\/th><td>([^<]*)<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g)].map((m) => m.slice(1));
    expect(cells).toEqual([
      ['2026-01-31', '—', '—', '—'],
      ['2026-02-28', '2', '0', '—'],
      ['2026-03-31', '0', '40', '0.0%'],
      ['2026-04-30', '37', '988', '3.7%'],
    ]);
    expect(html).toContain('class="sr-only"');
    expect(html).toContain(`<th scope="col">${ELIGIBILITY.Numerator}</th><th scope="col">${ELIGIBILITY.Denominator}</th>`);
  });

  it('gives gsm.viz one study line with no site distribution, and its own copies of the rows', () => {
    expect(chartOptions(ELIGIBILITY, STUDY)).toMatchObject({ MetricID: ELIGIBILITY.MetricID, GroupLevel: 'Study', y: 'Metric', selectedGroupIDs: [STUDY], distributionDisplay: 'none' });
    const series = [row('2026-01-31', null, null), row('2026-02-28', 3, 40)];
    const rows = chartRows(series);
    expect(rows).toEqual(series);
    expect(rows[1]).not.toBe(series[1]);
  });

  it('plots, notes and lists every metric\'s rate as pooled n ÷ pooled d in percent, with no conversion, as the widget\'s contract gives it', () => {
    expect(PER_28D, 'the example catalog has a per-28-day site metric').toBeTruthy();
    const series = [{ ...row('2026-01-31', 10, 1400), MetricID: PER_28D.MetricID }];
    expect(chartRows(series)[0].Metric).toBe(10 / 1400);
    const el = { innerHTML: '', dataset: {} };
    renderStudyTimeSeries(el, { studyId: STUDY, metric: PER_28D, series });
    expect(el.innerHTML).toContain('One snapshot so far, 2026-01-31: 0.7% (10 / 1,400).');
    expect(seriesTableHtml(PER_28D, series)).toContain('<td>10</td><td>1,400</td><td>0.7%</td>');
  });

  it('reads the study series as a host-allowed data layer', () => {
    expect(missingLayers({ series: 'self' }, EXEC_ALLOW_LIST)).toEqual([]);
    const store = new PortfolioStore(JSON.parse(JSON.stringify({ manifest, snapshots })));
    const data = resolveData({ series: 'self' }, { store, studyId: STUDY, metricId: ELIGIBILITY.MetricID });
    expect(data.metric?.MetricID).toBe(ELIGIBILITY.MetricID);
    expect(data.series).toEqual(store.studySeries(STUDY, ELIGIBILITY.MetricID));
    expect(data.series?.length).toBe(manifest.studies[0].snapshots.length);
  });
});
