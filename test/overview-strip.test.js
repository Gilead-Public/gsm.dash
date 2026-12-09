import { describe, it, expect } from 'vitest';
import { PortfolioStore } from '../src/data/store.js';
import { configProblems } from '../src/data/portfolio-config.js';
import { overviewStrip } from '../src/app/overview-strip.js';
import { tableRows } from '../src/app/portfolio-table.js';
import { ICON_SHAPES } from '../src/react/GroupIcon.jsx';
import { EXAMPLE_CONFIG, EXAMPLE_GROUPS, generatePortfolio } from '../scripts/generate-example-data.mjs';

// #61: the overview strip above the portfolio table.
const generated = generatePortfolio();
const catalog = generated.manifest.metrics;
const portfolio = { ...generated, config: EXAMPLE_CONFIG };
const ICONS = ['disposition', 'ip', 'events', 'eligibility', 'endpoints', 'deviations', 'safety', 'data', 'group'];
const ALLOWED = `allowed: ${ICONS.join(', ')}`;

describe('the configuration\'s strip and group icons (#61)', () => {
  it('61.05: takes strip as true or false and refuses anything else (#61)', () => {
    expect(configProblems({ strip: true }, catalog)).toEqual([]);
    expect(configProblems({ strip: false }, catalog)).toEqual([]);
    for (const strip of ['false', 'shown', 0, null, []]) {
      expect(configProblems({ strip }, catalog), JSON.stringify(strip)).toEqual([`config.strip: ${JSON.stringify(strip)} is not true or false; allowed: true, false`]);
    }
  });

  it('61.04: takes a group\'s icon as one of the nine names or none, and refuses any other value, naming the group and the allowed values (#61)', () => {
    const withIcon = (/** @type {unknown} */ icon) => ({ groups: EXAMPLE_GROUPS.map((g, i) => (i === 1 ? { ...g, icon } : g)) });
    for (const icon of ICONS) expect(configProblems(withIcon(icon), catalog), icon).toEqual([]);
    expect(configProblems({ groups: EXAMPLE_GROUPS.map(({ icon, ...g }) => g) }, catalog), 'no icons').toEqual([]);
    for (const icon of ['population', 'Disposition', 'shield', '', 3, null, ['ip'], { name: 'ip' }]) {
      expect(configProblems(withIcon(icon), catalog), JSON.stringify(icon)).toEqual([
        `config.groups[1].icon: ${JSON.stringify(icon)} is not a group icon, for group "${EXAMPLE_GROUPS[1].name}"; ${ALLOWED}`,
      ]);
    }
  });

  it('61.04: draws a shape for every icon a group can name, and one for the Population tile (#61)', () => {
    expect(Object.keys(ICON_SHAPES).sort()).toEqual([...ICONS, 'population'].sort());
  });
});

describe('the strip\'s setting in the store (#61)', () => {
  it('61.05: is shown by default, or as configured; the address carries it only away from the default; an unknown value and Reset give the default (#61)', () => {
    const store = new PortfolioStore(portfolio);
    expect(store.state.strip).toBe('shown');
    expect(store.programParams().has('strip')).toBe(false);
    store.set('strip', 'hidden');
    expect(store.programParams().get('strip')).toBe('hidden');
    store.applyProgramParams(new URLSearchParams('strip=off'));
    expect(store.state.strip).toBe('shown');
    store.applyProgramParams(new URLSearchParams('strip=hidden'));
    expect(store.state.strip).toBe('hidden');
    store.reset();
    expect(store.state.strip).toBe('shown');

    const hidden = new PortfolioStore({ ...portfolio, config: { ...EXAMPLE_CONFIG, strip: false } });
    expect([hidden.state.strip, hidden.programParams().has('strip')]).toEqual(['hidden', false]);
    hidden.set('strip', 'shown');
    expect(hidden.programParams().get('strip')).toBe('shown');
    hidden.reset();
    expect(hidden.state.strip).toBe('hidden');
  });

  it('61.04: gives each group its configured icon, and the generic one to a group without one, to Other and to the one band of an unconfigured portfolio (#61)', () => {
    const store = new PortfolioStore({ ...portfolio, config: { ...EXAMPLE_CONFIG, groups: EXAMPLE_GROUPS.map((g, i) => (i === 0 ? { name: g.name, metrics: g.metrics } : g)) } });
    expect(store.metricCategories().map((g) => store.groupIcon(g.category))).toEqual(['group', ...EXAMPLE_GROUPS.slice(1).map((g) => g.icon)]);
    expect(store.groupIcon('Other')).toBe('group');
    const plain = new PortfolioStore({ ...generated, config: undefined });
    expect(plain.metricCategories().map((g) => plain.groupIcon(g.category))).toEqual(['group']);
  });
});

describe('the strip\'s content (#61)', () => {
  it('61.02: is the Portfolio total row\'s: each group\'s visible metrics with their rollups, enrolled, and the studies reported of all (#61)', () => {
    const store = new PortfolioStore(portfolio);
    const check = () => {
      const rows = tableRows(store);
      const strip = overviewStrip(store, rows);
      const { total } = rows;
      expect(strip.enrolled).toBe(total.population().enrolled);
      expect(strip.groups.map((g) => [g.name, g.metrics.map((m) => m.metric.MetricID)])).toEqual(store.metricCategories().map((g) => [g.category, g.metrics.map((m) => m.MetricID)]));
      for (const m of strip.groups.flatMap((g) => g.metrics)) expect(m.rollup, m.metric.MetricID).toEqual(total.rollup(m.metric.MetricID));
      return strip;
    };
    expect(check().studies).toBe(store.studies.length);
    expect(check().reported).toBe(store.studies.length);
    store.toggleFilter('study', store.studies[0].StudyID);
    store.toggleFilter('study', store.studies[3].StudyID);
    expect(check().reported).toBe(2);
    store.set('groupBy', 'phase');
    expect(check().reported).toBe(2);
    const [hidden] = EXAMPLE_GROUPS[0].metrics;
    store.toggleMetric(hidden);
    expect(check().groups[0].metrics.map((m) => m.metric.MetricID)).not.toContain(hidden);
  });

  it('61.02: counts every study in the portfolio, off-cycle ones included, and as reporting only the filtered studies with a snapshot at the as-of date (#61)', () => {
    const stripOf = (/** @type {any} */ store) => overviewStrip(store, tableRows(store));
    const data = generatePortfolio();
    const all = data.manifest.studies.length;
    const off = data.manifest.studies[2];
    const cycle = data.summary.cycle.SnapshotDate;
    off.snapshots = off.snapshots.filter((/** @type {string} */ d) => d !== cycle);
    const inSummary = data.summary.studies.find((/** @type {any} */ s) => s.StudyID === off.StudyID);
    inSummary.snapshots = inSummary.snapshots.filter((/** @type {string} */ d) => d !== cycle);
    data.summary.counts = data.summary.counts.filter((/** @type {any} */ r) => !(r.StudyID === off.StudyID && r.SnapshotDate === cycle));
    const offCycle = new PortfolioStore({ ...data, config: EXAMPLE_CONFIG });
    expect(offCycle.studies.length, 'the off-cycle study is out of the current figures').toBe(all - 1);
    expect([stripOf(offCycle).reported, stripOf(offCycle).studies], 'one study off cycle').toEqual([all - 1, all]);

    // A study whose first snapshot comes after the as-of date has nothing to report then.
    const late = generatePortfolio();
    const starter = late.manifest.studies[4];
    const [first, second] = [...starter.snapshots].sort();
    starter.snapshots = starter.snapshots.filter((/** @type {string} */ d) => d !== first);
    const starterSummary = late.summary.studies.find((/** @type {any} */ s) => s.StudyID === starter.StudyID);
    starterSummary.snapshots = starterSummary.snapshots.filter((/** @type {string} */ d) => d !== first);
    late.summary.counts = late.summary.counts.filter((/** @type {any} */ r) => !(r.StudyID === starter.StudyID && r.SnapshotDate === first));
    const store = new PortfolioStore({ ...late, config: EXAMPLE_CONFIG });
    expect([stripOf(store).reported, stripOf(store).studies], 'at the latest snapshot').toEqual([all, all]);
    store.set('asOf', first);
    expect(store.latestFor(store.filteredStudies()).has(starter.StudyID), `${starter.StudyID} has no snapshot by ${first}`).toBe(false);
    const reporting = (/** @type {string} */ date) => late.manifest.studies.filter((/** @type {any} */ s) => s.snapshots.some((/** @type {string} */ d) => d <= date)).length;
    expect(reporting(first), `fewer studies report by ${first}`).toBeLessThan(all);
    expect([stripOf(store).reported, stripOf(store).studies], `as of ${first}`).toEqual([reporting(first), all]);
    store.toggleFilter('study', starter.StudyID);
    expect(stripOf(store).reported, `as of ${first}, filtered to ${starter.StudyID}`).toBe(0);
    store.set('asOf', second);
    expect(stripOf(store).reported, `as of ${second}`).toBe(1);
  });
});
