import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PortfolioStore } from '../src/data/store.js';
import { indexSummary } from '../src/data/summary.js';
import { ENH_PARAM, enhDefault, enhOn, parseEnh, readEnh, withEnh, writeEnh } from '../src/app/enhancements.js';
import { statusStrip } from '../src/app/status-strip.js';
import { DIST_DEFAULTS, DIST_TYPES, distLayout, distModel, distModels, emphasisLevel, quantile, readDist, standingOf, writeDist } from '../src/app/dist-row.js';
import { categoryTotals, row2Model, topK } from '../src/app/portfolio-row2.js';
import { tableRows } from '../src/app/portfolio-table.js';
import { EXAMPLE_GROUPS, generatePortfolio } from '../scripts/generate-example-data.mjs';

// The portfolio enhancements prototype (E01–E04, src/app/enhancements.js).

const portfolio = { ...generatePortfolio(), config: { groups: EXAMPLE_GROUPS } };
/** @type {any} */
let store;
beforeEach(() => {
  store = new PortfolioStore(portfolio);
});
afterEach(() => {
  delete (/** @type {any} */ (globalThis).__GSM_DASH_ENH_DEFAULT__);
});
const P1 = () => store.toggleFilter('phase', 'P1');

describe('the enhancement switches', () => {
  it('reads all, none or a list of IDs in any case and order, and nothing it knows as the default', () => {
    expect(parseEnh('ALL')).toBe('all');
    expect(parseEnh(' none ')).toBe('none');
    expect(parseEnh('e03,E01')).toBe('E01,E03');
    expect(parseEnh('E04,E03,E02,E01')).toBe('all');
    expect(parseEnh('E09,x')).toBeNull();
    expect(parseEnh(null)).toBeNull();
    expect(readEnh(new URLSearchParams('enh=bogus'))).toBe('E01,E03');
  });

  it('defaults to E01 and E03 on, or to a harness override, and leaves the default out of the address', () => {
    expect(enhDefault()).toBe('E01,E03');
    expect(['E01', 'E02', 'E03', 'E04'].map((id) => store.enhanced(id))).toEqual([true, false, true, false]);
    expect(writeEnh(new URLSearchParams(), 'E01,E03').has(ENH_PARAM)).toBe(false);
    expect(writeEnh(new URLSearchParams(), 'all').get(ENH_PARAM)).toBe('all');
    expect(writeEnh(new URLSearchParams(), 'none').get(ENH_PARAM)).toBe('none');
    /** @type {any} */ (globalThis).__GSM_DASH_ENH_DEFAULT__ = 'none';
    expect(readEnh(new URLSearchParams())).toBe('none');
    expect(writeEnh(new URLSearchParams(), 'none').has(ENH_PARAM)).toBe(false);
  });

  it('switches one at a time', () => {
    expect(withEnh('all', 'E02', false)).toBe('E01,E03,E04');
    expect(withEnh('E01', 'E01', false)).toBe('none');
    expect(withEnh('none', 'E03', true)).toBe('E03');
    expect(['E01', 'E02', 'E03', 'E04'].map((id) => enhOn('E01,E03', id))).toEqual([true, false, true, false]);
  });

  it('travels in the store\'s address, apart from the Admin settings, and Reset goes back to E01 and E03', () => {
    expect(store.enhanced('E02')).toBe(false);
    store.setEnh('E02', true);
    expect(store.programParams().get('enh')).toBe('E01,E02,E03');
    const other = new PortfolioStore(portfolio);
    other.applyProgramParams(new URLSearchParams(store.programParams().toString()));
    expect(other.enhanced('E02')).toBe(true);
    other.reset();
    expect(['E01', 'E02', 'E03', 'E04'].map((id) => other.enhanced(id))).toEqual([true, false, true, false]);
    expect(other.programParams().has('enh')).toBe(false);
  });

  it('clears the highlighted study once none of the views that set one is on', () => {
    store.highlight(store.studies[0].StudyID);
    store.setEnh('E02', false);
    store.setEnh('E04', false);
    expect(store.state.highlightStudy).not.toBeNull();
    store.setEnh('E03', false);
    expect(store.state.highlightStudy).toBeNull();
  });

  it('takes a whole value at once, as a hand-edited address gives it, and tells its listeners', () => {
    let calls = 0;
    store.addEventListener('change', () => calls++);
    store.highlight(store.studies[0].StudyID);
    store.setEnhValue('E01');
    expect(['E01', 'E02', 'E03', 'E04'].map((id) => store.enhanced(id))).toEqual([true, false, false, false]);
    expect(store.state.highlightStudy).toBeNull();
    expect(store.programParams().get('enh')).toBe('E01');
    expect(calls).toBeGreaterThan(0);
  });
});

describe('E01 the status strip', () => {
  it('reads the Portfolio total row, so it follows the filters', () => {
    for (const filter of [() => {}, P1]) {
      filter();
      const strip = statusStrip(store);
      const { total } = tableRows(store);
      for (const g of strip.groups) for (const { metric, rollup } of g.metrics) expect(rollup).toEqual(total.rollup(metric.MetricID));
    }
  });

  it('counts the enrolled: 8,874 across the portfolio and 2,719 in phase P1', () => {
    expect(statusStrip(store).population.enrolled).toBe(8874);
    P1();
    const strip = statusStrip(store);
    expect(strip.population.enrolled).toBe(2719);
    expect(strip.reported).toBe(4);
  });
});

describe('E03 the Distribution row', () => {
  /** Ten studies near 20%, one far above and one far below: the boxplot rule's outliers. */
  const rows = [18, 19, 19, 20, 20, 20, 21, 21, 22, 22, 60, 1].map((n, i) => ({ id: `S${i}`, n, d: 100 }));
  const model = () => distModel({ Abbreviation: 'X', Display: 'percent' }, rows);

  it('marks ▲▼ only when a study is both statistically and materially away from the portfolio', () => {
    expect(emphasisLevel(2.5, 1.3)).toBe(1);
    expect(emphasisLevel(-3.2, 0.6)).toBe(2);
    expect(emphasisLevel(1.9, 2), 'not statistically').toBe(0);
    expect(emphasisLevel(5, 1.1), 'not materially').toBe(0);
  });

  it('takes quartiles as R does, and calls a study beyond 1.5×IQR of them an outlier, above or below', () => {
    expect(quantile([1, 2, 3, 4], 0.25)).toBeCloseTo(1.75);
    const m = model();
    expect(m.med).toBeCloseTo(20);
    expect(m.iqr).toBeCloseTo(m.q3 - m.q1);
    expect(m.studies.filter((s) => s.out).map((s) => `${s.id} ${s.out}`)).toEqual(['S10 1', 'S11 -1']);
    expect(m.wlo).toBeGreaterThanOrEqual(m.q1 - 1.5 * m.iqr);
    expect(m.whi).toBeLessThanOrEqual(m.q3 + 1.5 * m.iqr);
    const none = distModel({}, [...rows, { id: 'Z', n: 0, d: 0 }]);
    expect(none.studies.map((s) => s.id), 'leaves out a study with no denominator').not.toContain('Z');
  });

  it('draws each type inside its plot, a mark per study, coloured marks and then the highlighted study last', () => {
    const m = model();
    for (const [type] of DIST_TYPES) {
      const { shapes, line, marks } = distLayout(m, type, { sel: 'S3' });
      expect(marks, type).toHaveLength(rows.length);
      expect(line, type).not.toBeNull();
      expect(shapes.length, type).toBeGreaterThan(0);
      for (const mk of marks) {
        expect(mk.x).toBeGreaterThanOrEqual(0);
        expect(mk.x).toBeLessThanOrEqual(60);
        expect(mk.y - mk.r, `${type} ${mk.s.id}`).toBeGreaterThanOrEqual(-0.5);
        expect(mk.y + mk.r, `${type} ${mk.s.id}`).toBeLessThanOrEqual(12.5);
      }
      expect(marks.at(-1)?.s.id).toBe('S3');
      expect(marks.at(-1)?.sel).toBe(true);
      expect(marks.filter((mk) => mk.side).map((mk) => mk.s.id).sort()).toEqual(['S10', 'S11']);
    }
    const box = distLayout(m, 'box', { sel: 'S3' }).marks;
    expect(box.filter((mk) => !mk.ghost).map((mk) => mk.s.id).sort(), 'a boxplot draws its outliers and the highlighted study').toEqual(['S10', 'S11', 'S3']);
    expect(distLayout(m, 'box', { out: false }).marks.every((mk) => !mk.side), 'outlier colours off').toBe(true);
    const swarm = distLayout(m, 'beeswarm').marks;
    expect(new Set(swarm.map((mk) => mk.y)).size, 'a beeswarm dodges close values').toBeGreaterThan(1);
  });

  it('gives a study its standing in a column: its outlier side, and its ▲▼ only while that is on', () => {
    const m = model();
    expect(standingOf(m, 'S10', DIST_DEFAULTS)).toEqual({ side: 1, em: null });
    expect(standingOf(m, 'S11', { out: false, emph: false })).toBeNull();
    expect(standingOf(m, 'S3', DIST_DEFAULTS)).toBeNull();
    expect(standingOf(m, 'S10', { out: true, emph: true })?.em).toMatchObject({ dir: 1 });
  });

  it('finds a few outliers in the example portfolio\'s columns', () => {
    const { filtered, latest } = tableRows(store);
    const metrics = store.visibleMetrics();
    const models = distModels(store, metrics, filtered, latest);
    const outliers = [...models.values()].flatMap((m) => m.studies.filter((s) => s.out));
    expect(outliers.length).toBeGreaterThan(0);
    expect(outliers.length).toBeLessThanOrEqual(Math.ceil(0.15 * metrics.length * filtered.length));
  });

  it('keeps its settings in the address, only where they differ from the defaults, and only while it is on', () => {
    expect(writeDist(new URLSearchParams(), DIST_DEFAULTS).toString()).toBe('');
    const set = { show: false, type: 'strip', out: false, emph: true };
    expect(readDist(writeDist(new URLSearchParams(), set))).toEqual(set);
    expect(readDist(new URLSearchParams('dtype=violin'))).toEqual(DIST_DEFAULTS);

    store.setDist('type', 'beeswarm');
    store.setDist('emph', true);
    const id = store.studies[3].StudyID;
    store.highlight(id);
    const params = store.programParams();
    expect(params.get('dtype')).toBe('beeswarm');
    expect(params.get('demph')).toBe('on');
    expect(params.get('hl')).toBe(id);
    const other = new PortfolioStore(portfolio);
    other.applyProgramParams(new URLSearchParams(params.toString()));
    expect(other.state.dist).toEqual({ ...DIST_DEFAULTS, type: 'beeswarm', emph: true });
    expect(other.state.highlightStudy).toBe(id);
    other.applyProgramParams(new URLSearchParams('hl=NOPE'));
    expect(other.state.highlightStudy, 'an unknown study').toBeNull();

    store.setEnhValue('E01,E02');
    expect(store.programParams().has('dtype'), 'E03 off').toBe(false);
    expect(store.programParams().get('hl'), 'E02 still highlights').toBe(id);
    store.setEnhValue('E01');
    expect(store.state.highlightStudy).toBeNull();
    store.highlight(id);
    expect(store.programParams().has('hl'), 'none on that highlights').toBe(false);
  });
});

describe('E04 Row 2', () => {
  it('pools the filtered studies: enrolled at each snapshot, the flow, and the studies by red flags', () => {
    const all = row2Model(store);
    expect(all.enrollment.at(-1)?.n).toBe(8874);
    expect(all.population).toMatchObject({ screened: 11645, enrolled: 8874, dosed: 8409 });
    expect(all.perStudy).toHaveLength(12);
    P1();
    const p1 = row2Model(store);
    expect(p1.enrollment.at(-1)?.n).toBe(2719);
    expect(p1.perStudy).toHaveLength(4);
    const allRed = all.composition.find((g) => g.all)?.flags.red ?? 0;
    expect(p1.composition.find((g) => g.all)?.flags.red).toBeLessThan(allRed);
  });

  it('reads disposition and reasons from the summary\'s category counts, which the KRI numerators bound', () => {
    const m = row2Model(store);
    expect(m.distributions.available).toBe(true);
    const sum = (/** @type {Array<[string, number]>} */ e) => e.reduce((a, [, v]) => a + v, 0);
    expect(sum(m.reasons.sf)).toBe(m.numerators.sf);
    expect(m.disposition.discTotal).toBe(m.numerators.sdsc);
  });

  it('totals categories largest first and folds the rest into one', () => {
    const rows = [
      { Variable: 'x', Category: 'b', Count: 2 },
      { Variable: 'x', Category: 'a', Count: 2 },
      { Variable: 'x', Category: 'c', Count: 5 },
      { Variable: 'x', Category: 'a', Count: 1 },
      { Variable: 'y', Category: 'z', Count: 9 },
    ];
    const totals = categoryTotals(rows, 'x');
    expect(totals).toEqual([['c', 5], ['a', 3], ['b', 2]]);
    expect(topK(totals, 2).rest).toMatchObject({ n: 1, count: 2 });
    expect(topK(totals, 3).rest).toBeNull();
  });

  it('indexes the summary\'s optional category counts by study and snapshot', () => {
    const study = portfolio.summary.distributions[0];
    const index = indexSummary(portfolio.summary, portfolio.manifest.studies);
    expect(index.hasDistributions).toBe(true);
    expect(index.distributions(study.StudyID, study.SnapshotDate).length).toBeGreaterThan(0);
    expect(indexSummary({ ...portfolio.summary, distributions: undefined }, portfolio.manifest.studies).hasDistributions).toBe(false);
  });
});
