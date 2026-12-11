// @ts-check
import { describe, it, expect } from 'vitest';
import { PortfolioStore } from '../src/data/store.js';
import { generatePortfolio } from '../scripts/generate-example-data.mjs';
import { expectedSeries } from './qual/study-series.js';

const { manifest, snapshots } = generatePortfolio();
const STUDY = manifest.studies[0].StudyID;
const metricOf = (/** @type {string} */ id) => /** @type {any} */ (manifest.metrics.find((/** @type {any} */ m) => m.ID === id)).MetricID;
const ELIGIBILITY = metricOf('kri0014');

/**
 * A store over a copy of the example data, without a portfolio summary as a study report builds it, after `change` edits
 * the study's snapshots (in date order) and its manifest entry.
 * @param {(own: any[], entry: any) => void} [change]
 */
function storeWith(change = () => {}) {
  const copy = JSON.parse(JSON.stringify({ manifest, snapshots }));
  const entry = copy.manifest.studies.find((/** @type {any} */ s) => s.StudyID === STUDY);
  change(copy.snapshots.filter((/** @type {any} */ s) => s.StudyID === STUDY).sort((/** @type {any} */ a, /** @type {any} */ b) => a.SnapshotDate.localeCompare(b.SnapshotDate)), entry);
  const own = copy.snapshots.filter((/** @type {any} */ s) => s.StudyID === STUDY && entry.snapshots.includes(s.SnapshotDate));
  return { store: new PortfolioStore(copy), own };
}

const sites = (/** @type {any} */ snap, /** @type {string} */ metricId) => snap.results.filter((/** @type {any} */ r) => r.GroupLevel === 'Site' && r.MetricID === metricId);

describe('the study series behind the time-series widget (#17)', () => {
  it('17.05: each snapshot\'s row pools its site rows as an independent recount does, for any site-level metric, in date order (#17)', () => {
    const { store, own } = storeWith((snaps, entry) => void entry.snapshots.reverse());
    expect(own.length, 'the study has several snapshots').toBeGreaterThan(1);
    const listed = /** @type {any} */ (store.studies.find((s) => s.StudyID === STUDY)).snapshots;
    expect(listed[0] > listed.at(-1), 'the manifest lists its snapshots newest first').toBe(true);
    for (const id of ['kri0014', 'kri0001', 'kri0008']) {
      const series = store.studySeries(STUDY, metricOf(id));
      expect(series, id).toEqual(expectedSeries(own, STUDY, metricOf(id)));
      expect(series.map((r) => r.SnapshotDate), `${id}: every snapshot, in order`).toEqual(own.map((s) => s.SnapshotDate).sort());
      expect(series.every((r) => r.Metric !== null), `${id}: the example data has a rate at every snapshot`).toBe(true);
    }
  });

  it('17.05: every snapshot the study carries is in the series, whichever snapshot the page shows (#17)', () => {
    const { store, own } = storeWith();
    store.state.asOf = own[0].SnapshotDate;
    expect(store.latestDate(STUDY), 'the page shows the first snapshot').toBe(own[0].SnapshotDate);
    expect(store.studySeries(STUDY, ELIGIBILITY)).toEqual(expectedSeries(own, STUDY, ELIGIBILITY));
  });

  it('17.05: a snapshot without the metric\'s site rows keeps its date, with no counts and no rate, its published study row unused (#17)', () => {
    const { store, own } = storeWith((snaps) => {
      snaps[1].results = snaps[1].results.filter((/** @type {any} */ r) => !(r.MetricID === ELIGIBILITY && r.GroupLevel === 'Site'));
    });
    expect(own[1].results.some((/** @type {any} */ r) => r.MetricID === ELIGIBILITY && r.GroupLevel === 'Study' && r.Denominator > 0), 'the published study row stays').toBe(true);
    const series = store.studySeries(STUDY, ELIGIBILITY);
    expect(series[1]).toMatchObject({ SnapshotDate: own[1].SnapshotDate, Numerator: null, Denominator: null, Metric: null });
    expect(series).toEqual(expectedSeries(own, STUDY, ELIGIBILITY));
  });

  it('17.05: a pooled denominator of 0 keeps its numerator and has no rate; none ineligible of some enrolled is a rate of 0 (#17)', () => {
    const { store, own } = storeWith((snaps) => {
      for (const r of sites(snaps[0], ELIGIBILITY)) r.Denominator = 0;
      for (const r of sites(snaps[2], ELIGIBILITY)) r.Numerator = 0;
    });
    const series = store.studySeries(STUDY, ELIGIBILITY);
    const kept = sites(own[0], ELIGIBILITY).reduce((sum, r) => sum + r.Numerator, 0);
    expect(kept, 'the zero-denominator snapshot has ineligible participants').toBeGreaterThan(0);
    expect(series[0]).toMatchObject({ Numerator: kept, Denominator: 0, Metric: null });
    expect(series[2].Metric, 'a real 0%').toBe(0);
    expect(series[2].Denominator).toBeGreaterThan(0);
    expect(series).toEqual(expectedSeries(own, STUDY, ELIGIBILITY));
  });

  it('17.05: every row is a study-level result for the study, with no score or flag (#17)', () => {
    const { store } = storeWith();
    for (const r of store.studySeries(STUDY, ELIGIBILITY)) {
      expect(r).toMatchObject({ GroupID: STUDY, GroupLevel: 'Study', MetricID: ELIGIBILITY, Score: null, Flag: null });
    }
  });

  it('17.05: a study with one snapshot has one row (#17)', () => {
    const { store, own } = storeWith((snaps, entry) => {
      entry.snapshots = [snaps.at(-1).SnapshotDate];
    });
    const series = store.studySeries(STUDY, ELIGIBILITY);
    expect(series).toHaveLength(1);
    expect(series).toEqual(expectedSeries(own, STUDY, ELIGIBILITY));
  });
});
