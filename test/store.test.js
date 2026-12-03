import { describe, it, expect, beforeAll } from 'vitest';
import { PortfolioStore } from '../src/data/store.js';
import { openingParams } from '../src/app/saved-view.js';
import { generatePortfolio } from '../scripts/generate-example-data.mjs';

// Design decision (2026-09-02): site-level metrics are the dashboard's core
// input. Study and portfolio rates are DERIVED by pooling site rows; the
// pipeline's study-level rows are never read. Study-/country-/participant-
// level metrics are held back until a future release adds that plumbing.

let store;
beforeAll(() => {
  store = new PortfolioStore(generatePortfolio());
});

describe('site-level input model', () => {
  it('derives each study value by pooling that study’s site rows', () => {
    const study = store.studies[0];
    const date = store.latestDate(study.StudyID);
    const metricId = 'Analysis_kri0001';
    const sites = store.siteRows(study.StudyID, date, metricId);
    const num = sites.reduce((s, r) => s + r.Numerator, 0);
    const den = sites.reduce((s, r) => s + r.Denominator, 0);
    const derived = store.studyRollup(study.StudyID, date, metricId);
    expect(derived).toMatchObject({ Numerator: num, Denominator: den, NumSites: sites.length });
    expect(derived.Metric).toBeCloseTo(num / den, 10);
  });

  it('pools the portfolio across every contributing site, counting distinct studies', () => {
    const r = store.rollup(store.studies, 'Analysis_kri0001');
    expect(r.NumStudies).toBe(store.studies.length);
    expect(r.NumSites).toBeGreaterThan(store.studies.length);
    expect(r.Rate).toBeCloseTo(r.Numerator / r.Denominator, 10);
    expect(r.flags.total).toBe(r.NumSites);
  });

  it('one-study rollup equals the derived study value', () => {
    const study = store.studies[3];
    const date = store.latestDate(study.StudyID);
    const one = store.rollup([study], 'Analysis_kri0004');
    const derived = store.studyRollup(study.StudyID, date, 'Analysis_kri0004');
    expect(one.Numerator).toBe(derived.Numerator);
    expect(one.Denominator).toBe(derived.Denominator);
  });

  it('holds back non-site-level metrics from every view', () => {
    const qtl = store.metrics.find((m) => m.MetricID === 'Analysis_qtl0001');
    expect(qtl.GroupLevel).toBe('Study');
    expect(store.supportedMetrics().map((m) => m.MetricID)).not.toContain('Analysis_qtl0001');
    expect(store.visibleMetrics().map((m) => m.MetricID)).not.toContain('Analysis_qtl0001');
    // and there is nothing to derive from, so the study value is null rather than wrong
    const s = store.studies[0];
    expect(store.studyRollup(s.StudyID, store.latestDate(s.StudyID), 'Analysis_qtl0001')).toBeNull();
  });
});

describe('study parameters', () => {
  it('follow asOf rather than always reading the newest snapshot', () => {
    const study = store.studies.find((s) => s.snapshots.length > 1);
    const [first] = study.snapshots;
    expect(store.studyParamsAt(study.StudyID, first)).toBe(
      store.snapshotIndex.get(study.StudyID).get(first).groupParams.get(study.StudyID)
    );
  });
});


describe('visit scrubbing via asOf', () => {
  it('an earlier asOf resolves each study to its own snapshot at that date', () => {
    const study = store.studies.find((s) => s.snapshots.length >= 3);
    const earlier = study.snapshots[1];
    store.set('asOf', earlier);
    expect(store.latestDate(study.StudyID)).toBe(earlier);
    // The rollup follows the scrubber, which is what makes the animation work.
    const scrubbed = store.studyRollup(study.StudyID, store.latestDate(study.StudyID), 'Analysis_kri0001');
    store.set('asOf', null);
    const latest = store.studyRollup(study.StudyID, store.latestDate(study.StudyID), 'Analysis_kri0001');
    expect(store.latestDate(study.StudyID)).toBe(study.snapshots.at(-1));
    expect(scrubbed).not.toEqual(latest);
  });

  it('an asOf before every snapshot drops the study rather than guessing', () => {
    const study = store.studies[0];
    store.set('asOf', '2000-01-01');
    expect(store.latestDate(study.StudyID)).toBeNull();
    store.set('asOf', null);
  });
});

describe('metrics the configuration excludes', () => {
  const EXCLUDED = 'Analysis_kri0007';
  const portfolio = generatePortfolio();
  const groups = [{ name: 'Some', metrics: ['Analysis_kri0012', EXCLUDED] }];
  const excluding = () => new PortfolioStore({ ...portfolio, config: { exclude: [EXCLUDED], groups } });
  const ids = (/** @type {any[]} */ metrics) => metrics.map((m) => m.MetricID);

  it('16.06: an excluded metric is offered nowhere: not as a column, in a group it is listed in, or in Other (#16)', () => {
    const s = excluding();
    expect(ids(store.supportedMetrics()), 'offered without the setting').toContain(EXCLUDED);
    expect(ids(s.supportedMetrics())).toEqual(ids(store.supportedMetrics()).filter((id) => id !== EXCLUDED));
    expect(ids(s.visibleMetrics())).not.toContain(EXCLUDED);
    const bands = s.metricCategories(s.supportedMetrics());
    expect(bands.map((g) => g.category)).toEqual(['Some', 'Other']);
    expect(bands.flatMap((g) => ids(g.metrics))).not.toContain(EXCLUDED);
  });

  it('16.06: an address that hides, shows or sorts by an excluded metric changes nothing, and Show all leaves it out (#16)', () => {
    const s = excluding();
    s.applyProgramParams(new URLSearchParams(`hide=${EXCLUDED}&hide=Analysis_kri0001&sort=${EXCLUDED}&dir=asc`));
    expect([...s.state.hiddenMetrics]).toEqual(['Analysis_kri0001']);
    expect(s.state.sort).toEqual({ key: null, dir: null });
    expect(s.programParams().getAll('hide')).toEqual(['Analysis_kri0001']);
    s.applyProgramParams(new URLSearchParams('hide='));
    expect(ids(s.visibleMetrics())).not.toContain(EXCLUDED);
  });

  it('16.06: an old address naming only excluded metrics carries no view, so the saved view opens instead; an emptied hide is kept (#16)', () => {
    const s = excluding();
    const saved = new URLSearchParams('filter.phase=P1');
    const open = (/** @type {string} */ hash) => openingParams(new URLSearchParams(hash), saved, (p) => s.currentForm(p)).toString();
    expect(open(`hide=${EXCLUDED}`)).toBe('filter.phase=P1');
    expect(open(`sort=${EXCLUDED}&dir=asc`)).toBe('filter.phase=P1');
    expect(open(`hide=${EXCLUDED}&theme=dark`), 'with an Admin setting').toBe('filter.phase=P1&theme=dark');
    expect(open(`hidebygroup=${EXCLUDED}`), 'an older link\'s hidden group').toBe('filter.phase=P1');
    expect(open(`hide=${EXCLUDED}&hide=Analysis_kri0001`), 'naming another metric too').toBe('hide=Analysis_kri0001');
    expect(open('hide='), 'every metric shown').toBe('hide=');
    expect(open(`hide=${EXCLUDED}&hide=`), 'every metric shown, from a link that also names it').toBe('hide=');
    expect(s.currentForm(new URLSearchParams(`hide=${EXCLUDED}&hide=&sort=Analysis_kri0001&dir=asc&view=overview`)).toString()).toBe('sort=Analysis_kri0001&dir=asc&view=compact&hide=');
  });

  it('16.06: a link that names an excluded metric and shows every metric shows every metric, whatever the configuration hides (#16)', () => {
    const s = new PortfolioStore({ ...portfolio, config: { metrics: ['Analysis_kri0001'], exclude: [EXCLUDED] } });
    s.applyProgramParams(openingParams(new URLSearchParams(`hide=${EXCLUDED}&hide=`), new URLSearchParams('filter.phase=P1'), (p) => s.currentForm(p)));
    expect([...s.state.hiddenMetrics]).toEqual([]);
    expect(s.programParams().toString()).toBe('hide=');
  });

  it('16.06: a metric both hidden and excluded is excluded, so the defaults write no hide (#16)', () => {
    const both = new PortfolioStore({ ...portfolio, config: { metrics: [EXCLUDED], exclude: [EXCLUDED] } });
    both.applyProgramParams(new URLSearchParams(''));
    expect([...both.state.hiddenMetrics]).toEqual([]);
    expect(both.programParams().toString()).toBe('');
    const some = new PortfolioStore({ ...portfolio, config: { metrics: [EXCLUDED, 'Analysis_kri0001'], exclude: [EXCLUDED] } });
    some.applyProgramParams(new URLSearchParams(''));
    expect([...some.state.hiddenMetrics]).toEqual(['Analysis_kri0001']);
    expect(some.programParams().getAll('hide')).toEqual(['Analysis_kri0001']);
  });

  it('16.06: the catalog keeps an excluded metric, so a study report still has it (#16)', () => {
    expect(ids(excluding().metrics)).toContain(EXCLUDED);
  });
});

describe('the configured note', () => {
  const portfolio = generatePortfolio();
  const noteOf = (/** @type {any} */ config) => new PortfolioStore({ ...portfolio, config }).note;

  it('16.07: is the configured text, as written, and none when absent or empty; it is not part of the address (#16)', () => {
    expect(noteOf({ note: 'Only <b>some</b> studies.' })).toBe('Only <b>some</b> studies.');
    expect([noteOf({}), noteOf({ note: '' }), noteOf({ note: '   ' }), noteOf(undefined)]).toEqual([null, null, null, null]);
    const s = new PortfolioStore({ ...portfolio, config: { note: 'A note' } });
    expect(s.programParams().toString()).toBe('');
  });
});
