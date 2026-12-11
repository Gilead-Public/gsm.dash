import { describe, it, expect } from 'vitest';
import { distLayout, distModel, quantile, standingOf } from '../src/app/dist-row.js';
import { PortfolioStore, currentParams } from '../src/data/store.js';
import { openingParams } from '../src/app/saved-view.js';
import { EXAMPLE_CONFIG, generatePortfolio } from '../scripts/generate-example-data.mjs';
import { COLUMN_6204, tukey } from './qual/outliers.js';

// #62: the Distribution row's model against independent expectations, its plots, and its settings in the store.
const pct = { MetricID: 'M', Abbreviation: 'M', Display: 'pct' };
const per28 = { MetricID: 'R', Abbreviation: 'R', Display: 'per_28d' };
const close = (/** @type {number} */ a, /** @type {number} */ b) => expect(a).toBeCloseTo(b, 9);
const sides = (/** @type {ReturnType<typeof distModel>} */ model) => ({
  above: model.studies.filter((s) => s.out > 0).map((s) => s.id),
  below: model.studies.filter((s) => s.out < 0).map((s) => s.id),
});

describe('the outlier rule (#62)', () => {
  it('62.04: on the eleven-study column, the quartiles, fences, whiskers, outliers and portfolio line are the hand-worked ones, and the study without a denominator takes no part (#62)', () => {
    const { studies, expected } = COLUMN_6204;
    const rows = studies.map((s) => ({ id: s.id, label: s.id, n: s.numerator, d: s.denominator }));
    const total = studies.reduce((a, s) => [a[0] + s.numerator, a[1] + s.denominator], [0, 0]);
    const model = distModel(pct, rows, total[0] / total[1]);
    for (const key of /** @type {const} */ (['q1', 'q3'])) close(model[key], expected[key]);
    close(model.med, expected.median);
    close(model.lower, expected.lowerFence);
    close(model.upper, expected.upperFence);
    close(/** @type {number} */ (model.wlo), expected.whiskerLow);
    close(/** @type {number} */ (model.whi), expected.whiskerHigh);
    close(/** @type {number} */ (model.pv), expected.portfolio);
    expect(sides(model)).toEqual({ above: expected.above, below: expected.below });
    expect(model.studies.map((s) => s.id)).not.toContain(expected.unmarked[0]);
    expect(model.studies).toHaveLength(10);
  });

  it('62.04: calls a study an outlier only strictly beyond a fence: values on a fence are inside, and end the whiskers (#62)', () => {
    // 2, 2, 2, 2, 8: Q1 = Q3 = 2, so both fences are 2. The four 2s sit on them; only 8 is beyond.
    const rows = [2, 2, 2, 2, 8].map((n, i) => ({ id: `S${i}`, label: `S${i}`, n, d: 100 }));
    const model = distModel(pct, rows, 0.032);
    expect([model.lower, model.upper]).toEqual([2, 2]);
    expect(sides(model)).toEqual({ above: ['S4'], below: [] });
    expect([model.wlo, model.whi]).toEqual([2, 2]);
    const want = tukey(rows.map((r) => ({ id: r.id, value: r.n })));
    expect([want.above, want.below]).toEqual([['S4'], []]);
  });

  it('62.04: with a nonzero IQR, a study on a fence is no outlier and ends its whisker, whatever the rounding of the rates or the unit shown (#62)', () => {
    // Numerators 6, 7, 8, 9, 12 of 1,000: 0.6% to 1.2%. Q1 (h = 2) is 0.7% and Q3 (h = 4) 0.9%, so the IQR is 0.2% and the
    // upper fence 0.9 + 0.3 = 1.2%, where the last study sits. Numerators 8, 11, 12, 13, 14: Q1 1.1%, Q3 1.3%, the lower
    // fence 1.1 − 0.3 = 0.8%, where the first sits. Whiskers as rates.
    for (const [numerators, onFence, whiskers] of /** @type {Array<[number[], string, [number, number]]>} */ ([
      [[6, 7, 8, 9, 12], 'S4', [0.006, 0.012]],
      [[8, 11, 12, 13, 14], 'S0', [0.008, 0.014]],
    ])) {
      const rows = numerators.map((n, i) => ({ id: `S${i}`, label: `S${i}`, n, d: 1000 }));
      for (const metric of [pct, per28]) {
        const model = distModel(metric, rows, null);
        expect(sides(model), `${metric.Display} ${numerators}: ${onFence} on its fence`).toEqual({ above: [], below: [] });
        close(/** @type {number} */ (model.wlo) / model.k, whiskers[0]);
        close(/** @type {number} */ (model.whi) / model.k, whiskers[1]);
      }
      const want = tukey(rows.map((r) => ({ id: r.id, value: r.n / r.d })));
      expect([want.above, want.below], `${numerators}: the independent expectation`).toEqual([[], []]);
      close(want.whiskerLow, whiskers[0]);
      close(want.whiskerHigh, whiskers[1]);
    }
  });

  it('62.04: a study genuinely beyond a fence is an outlier, with the same whiskers, whichever unit the column shows, even for tiny rates (#62)', () => {
    // Rates of 2e-11 four times and 4e-11: the fences are both 2e-11, and 4e-11 is beyond the upper one. Rates of 1, 2, 3,
    // 4 and 10e-11: Q1 2e-11, Q3 4e-11, upper fence 7e-11, and 10e-11 beyond it.
    for (const [numerators, whiskers] of /** @type {Array<[number[], [number, number]]>} */ ([
      [[2, 2, 2, 2, 4], [2e-11, 2e-11]],
      [[1, 2, 3, 4, 10], [1e-11, 4e-11]],
    ])) {
      const rows = numerators.map((n, i) => ({ id: `S${i}`, label: `S${i}`, n, d: 1e11 }));
      for (const metric of [pct, per28]) {
        const model = distModel(metric, rows, null);
        expect(sides(model), `${metric.Display} ${numerators}`).toEqual({ above: ['S4'], below: [] });
        expect(/** @type {number} */ (model.wlo) / model.k, `${metric.Display} ${numerators}: lower whisker`).toBeCloseTo(whiskers[0], 20);
        expect(/** @type {number} */ (model.whi) / model.k, `${metric.Display} ${numerators}: upper whisker`).toBeCloseTo(whiskers[1], 20);
      }
      const want = tukey(rows.map((r) => ({ id: r.id, value: r.n / r.d })));
      expect([want.above, want.below], `${numerators}: the independent expectation`).toEqual([['S4'], []]);
      expect([want.whiskerLow, want.whiskerHigh].map((w, i) => Math.abs(w - whiskers[i]) < 1e-24)).toEqual([true, true]);
    }
  });

  it('62.04: takes quantiles as R\'s quantile(type = 7) does (#62)', () => {
    // R: quantile(c(1, 2, 3, 4), c(.25, .5, .75)) is 1.75, 2.5, 3.25; quantile(c(3, 1, 2), .25) is 1.5.
    expect([0.25, 0.5, 0.75].map((q) => quantile([1, 2, 3, 4], q))).toEqual([1.75, 2.5, 3.25]);
    expect(quantile([1, 2, 3], 0.25)).toBe(1.5);
    expect(quantile([5], 0.75)).toBe(5);
  });

  it('62.03: over every column of the example portfolio, the quartiles, fences, whiskers and outliers equal the independent expectation (#62)', () => {
    const { manifest, summary } = generatePortfolio();
    const cycle = summary.cycle.SnapshotDate;
    for (const m of manifest.metrics.filter((x) => x.GroupLevel === 'Site' && x.Active !== false)) {
      const rows = summary.counts
        .filter((r) => r.MetricID === m.MetricID && r.SnapshotDate === cycle)
        .map((r) => ({ id: r.StudyID, label: r.StudyID, n: r.Numerator, d: r.Denominator }));
      const model = distModel(m, rows, null);
      const scale = m.Display === 'per_28d' ? 28 : 100;
      const want = tukey(rows.filter((r) => r.d > 0).map((r) => ({ id: r.id, value: r.n / r.d })));
      for (const [got, key] of /** @type {const} */ ([[model.q1, 'q1'], [model.med, 'median'], [model.q3, 'q3'], [model.lower, 'lowerFence'], [model.upper, 'upperFence'], [model.wlo, 'whiskerLow'], [model.whi, 'whiskerHigh']])) {
        expect(got, `${m.MetricID} ${key}`).toBeCloseTo(want[key] * scale, 9);
      }
      expect(sides(model), m.MetricID).toEqual({ above: want.above, below: want.below });
    }
  });
});

describe('the plots (#62)', () => {
  const rows = COLUMN_6204.studies.map((s) => ({ id: s.id, label: s.id, n: s.numerator, d: s.denominator }));
  const model = distModel(pct, rows, 0.093);

  it('62.02: every type draws the portfolio line; Boxplot + outliers its box, median, whiskers and a dot per outlier; Beeswarm and Strip + IQR a dot per study (#62)', () => {
    for (const type of ['box', 'beeswarm', 'strip']) {
      const { line, marks, shapes } = distLayout(model, type);
      expect(line, type).not.toBeNull();
      const dots = marks.filter((m) => !m.ghost).map((m) => m.s.id).sort();
      expect(dots, type).toEqual(type === 'box' ? ['S01', 'S10'] : rows.slice(0, 10).map((r) => r.id).sort());
      if (type === 'box') expect(shapes.map((s) => s.cls).sort()).toEqual(['box', 'med', 'wh', 'wh', 'wh cap', 'wh cap']);
    }
  });

  it('62.06: draws outliers in their colours only while those are on, and dark for ▲▼ while they are off (#62)', () => {
    const drawn = (/** @type {{ out?: boolean, emph?: boolean }} */ o) =>
      distLayout(model, 'strip', o).marks.filter((m) => m.side || m.em).map((m) => [m.s.id, m.side, m.em]);
    expect(drawn({ out: true, emph: false })).toEqual([['S01', -1, false], ['S10', 1, false]]);
    expect(drawn({ out: false, emph: true })).toEqual([['S01', 0, true], ['S10', 0, true]]);
    expect(drawn({ out: false, emph: false })).toEqual([]);
  });

  it('62.05: gives a study\'s cell its side while outlier colours are on, and its ▲▼ while those are on, and nothing to a study inside the fences (#62)', () => {
    expect(standingOf(model, 'S10', { out: true, emph: false })).toEqual({ side: 1, em: 0 });
    expect(standingOf(model, 'S01', { out: false, emph: true })).toEqual({ side: 0, em: -1 });
    expect(standingOf(model, 'S01', { out: true, emph: true })).toEqual({ side: -1, em: -1 });
    expect(standingOf(model, 'S05', { out: true, emph: true })).toBeNull();
    expect(standingOf(model, 'S10', { out: false, emph: false })).toBeNull();
    expect(standingOf(model, 'S11', { out: true, emph: true })).toBeNull();
  });

  it('62.08: draws the highlighted study last in every type, above the outliers, a mark even inside a boxplot\'s fences, keeping its outlier side (#62)', () => {
    for (const type of ['box', 'beeswarm', 'strip']) {
      for (const sel of ['S05', 'S10']) {
        const { marks } = distLayout(model, type, { sel });
        expect(marks.filter((m) => m.sel).map((m) => m.s.id), `${type}, ${sel}`).toEqual([sel]);
        const last = /** @type {any} */ (marks.at(-1));
        expect([last.s.id, last.ghost, last.side], `${type}, ${sel}: drawn last`).toEqual([sel, false, sel === 'S10' ? 1 : 0]);
      }
      expect(distLayout(model, type).marks.some((m) => m.sel), `${type}: none highlighted`).toBe(false);
    }
  });
});

describe('the Distribution row\'s settings (#62)', () => {
  const portfolio = { ...generatePortfolio(), config: EXAMPLE_CONFIG };
  const p = (/** @type {string} */ s) => new URLSearchParams(s);

  it('62.11: Row, Type, Size, Outlier colors and ▲▼ marks start Shown, Boxplot, Medium, On and Off; the address carries each only away from its default; Reset restores them (#62)', () => {
    const store = new PortfolioStore(portfolio);
    expect([store.state.dist, store.state.dtype, store.state.dsize, store.state.dout, store.state.demph]).toEqual(['shown', 'box', 'medium', 'on', 'off']);
    expect(store.programParams().toString()).not.toMatch(/dist|dtype|dsize|dout|demph/);
    store.set('dist', 'hidden');
    store.set('dtype', 'beeswarm');
    store.set('dsize', 'small');
    store.set('dout', 'off');
    store.set('demph', 'on');
    const params = store.programParams();
    expect(['dist', 'dtype', 'dsize', 'dout', 'demph'].map((k) => params.get(k))).toEqual(['hidden', 'beeswarm', 'small', 'off', 'on']);
    store.reset();
    expect([store.state.dist, store.state.dtype, store.state.dsize, store.state.dout, store.state.demph]).toEqual(['shown', 'box', 'medium', 'on', 'off']);
    store.applyProgramParams(p('dtype=strip&dist=bogus&dout=nope&dsize=huge'));
    expect([store.state.dist, store.state.dtype, store.state.dout, store.state.dsize]).toEqual(['shown', 'strip', 'on', 'medium']);
    store.applyProgramParams(p('dsize=large'));
    expect(store.state.dsize).toBe('large');
  });

  it('62.15: the box plot scales with its Size, its box less than the row: 8, 12 and 16px tall in rows of 12, 24 and 36px, its dots and strokes by 1, 1.5 and 2; Beeswarm and Strip keep their dots (#62)', () => {
    const model = /** @type {any} */ ({ lo: 0, hi: 10, pv: 5, q1: 3, med: 5, q3: 7, wlo: 1, whi: 9, metric: { MetricID: 'M' }, studies: [{ id: 'a', v: 1, out: 0 }, { id: 'b', v: 5, out: 0 }, { id: 'c', v: 10, out: 1 }] });
    for (const [H, k] of [[12, 1], [24, 1.5], [36, 2]]) {
      const box = distLayout(model, 'box', { height: H });
      const rect = box.shapes.find((sh) => sh.kind === 'rect' && sh.cls === 'box');
      expect([box.k, rect && rect.h, rect && rect.y], `${H}px`).toEqual([k, 8 * k, H / 2 - 4 * k]);
      expect(box.marks.find((m) => m.s.id === 'c')?.r, `${H}px: an outlier's dot`).toBeCloseTo(2.2 * k, 6);
      for (const type of ['beeswarm', 'strip']) expect(distLayout(model, type, { height: H }).k, `${H}px: ${type}`).toBe(1);
      const xs = box.marks.map((m) => [m.x - m.r, m.x + m.r]);
      if (k === 1) expect(box.marks.find((m) => m.s.id === 'a')?.x, 'Small: the scale 2px in from each edge, as always').toBeCloseTo(2 + 0.1 * 56, 6);
      else expect(xs.every(([l, r]) => l >= 0.65 && r <= 60 - 0.65), `${H}px: every dot, stroke included, inside the plot`).toBe(true);
    }
  });

  it('62.11: an unknown Distribution setting in the address carries no view, so the saved view opens; a known one does (#62)', () => {
    const saved = p('filter.phase=P1&dtype=strip');
    for (const bad of ['dist=bogus', 'dtype=violin', 'dsize=huge', 'dout=maybe', 'demph=yes']) {
      expect(openingParams(p(bad), saved, currentParams).toString(), bad).toBe('filter.phase=P1&dtype=strip');
    }
    expect(openingParams(p('dtype=beeswarm'), saved, currentParams).toString()).toBe('dtype=beeswarm');
  });
});
