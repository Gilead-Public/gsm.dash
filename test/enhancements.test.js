import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PortfolioStore } from '../src/data/store.js';
import { indexSummary } from '../src/data/summary.js';
import { ENH_PARAM, enhDefault, enhOn, parseEnh, readEnh, withEnh, writeEnh } from '../src/app/enhancements.js';
import { statusStrip } from '../src/app/status-strip.js';
import { emphasisLevel, emphasisOf, headerRugs, rugModel, rugPoints } from '../src/app/header-rug.js';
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
    expect(readEnh(new URLSearchParams('enh=bogus'))).toBe('all');
  });

  it('defaults to all on, or to a harness override, and leaves the default out of the address', () => {
    expect(enhDefault()).toBe('all');
    expect(writeEnh(new URLSearchParams(), 'all').has(ENH_PARAM)).toBe(false);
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

  it('travels in the store\'s address, apart from the Admin settings, and Reset switches every one back on', () => {
    expect(store.enhanced('E02')).toBe(true);
    store.setEnh('E02', false);
    expect(store.programParams().get('enh')).toBe('E01,E03,E04');
    const other = new PortfolioStore(portfolio);
    other.applyProgramParams(new URLSearchParams(store.programParams().toString()));
    expect(other.enhanced('E02')).toBe(false);
    other.reset();
    expect(other.enhanced('E02')).toBe(true);
  });

  it('clears the highlighted study once neither view that sets one is on', () => {
    store.highlight(store.studies[0].StudyID);
    store.setEnh('E02', false);
    expect(store.state.highlightStudy).not.toBeNull();
    store.setEnh('E04', false);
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

describe('E03 the header rugs', () => {
  it('marks a study only when it is both statistically and materially away from the portfolio', () => {
    expect(emphasisLevel(2.5, 1.3)).toBe(1);
    expect(emphasisLevel(-3.2, 0.6)).toBe(2);
    expect(emphasisLevel(1.9, 2), 'not statistically').toBe(0);
    expect(emphasisLevel(5, 1.1), 'not materially').toBe(0);
  });

  it('scales z for overdispersion, and leaves out studies with no denominator', () => {
    const rows = [
      { id: 'A', n: 10, d: 100 },
      { id: 'B', n: 12, d: 100 },
      { id: 'C', n: 40, d: 100 },
      { id: 'D', n: 0, d: 0 },
    ];
    const rug = rugModel({ Display: 'percent' }, rows);
    expect(rug.studies.map((s) => s.id)).toEqual(['A', 'B', 'C']);
    expect(rug.p0).toBeCloseTo(62 / 300);
    expect(rug.phi).toBeGreaterThan(1);
    for (const s of rug.studies) expect(s.z).toBeCloseTo(s.z0 / Math.sqrt(rug.phi));
    expect(rug.lo).toBeLessThan(10);
    expect(rug.hi).toBeGreaterThan(40);
    expect(emphasisOf(rug, 'D')).toBeNull();
  });

  it('stacks dots that would overlap, and keeps every dot inside the strip', () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({ id: `S${i}`, n: 20 + (i % 2), d: 100 }));
    const { points, line } = rugPoints(rugModel({}, rows));
    expect(new Set(points.map((p) => p.y)).size).toBeGreaterThan(1);
    for (const p of points) expect(p.x).toBeGreaterThanOrEqual(0);
    expect(line).not.toBeNull();
  });

  it('marks a handful of the example portfolio\'s cells, as the design does', () => {
    const { filtered, latest } = tableRows(store);
    const metrics = store.visibleMetrics();
    const rugs = headerRugs(store, metrics, filtered, latest);
    const marked = [...rugs.values()].flatMap((r) => r.studies.filter((s) => s.level).map((s) => `${s.id} ${r.metric.Abbreviation} ${s.dir > 0 ? '▲' : '▼'}`));
    expect(marked.length).toBeGreaterThan(0);
    expect(marked.length).toBeLessThanOrEqual(Math.ceil(0.05 * metrics.length * filtered.length));
    expect(marked).toContain('STUDY005 SDSC ▲');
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
