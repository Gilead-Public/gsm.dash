import { describe, expect, it } from 'vitest';
import { generatePortfolio } from '../scripts/generate-example-data.mjs';
import { poolResults } from '../src/data/rollup.js';
import { studyCards } from '../src/app/study-cards.js';
import '../src/widgets/index.js';
import { cardRate, cardValue } from '../src/app/card-value.js';
import { kriFlags, sitesByFlagHtml } from '../src/widgets/kri-summary.js';
import { pooled, shownMetrics, signedCounts, signedFlags } from './qual/pooling.js';
import { readStudyView } from '../scripts/study-view.mjs';

const EXAMPLE = readStudyView();

const { manifest, snapshots } = generatePortfolio();
const files = new Map(
  manifest.studies.flatMap((s) => Object.entries(s.files).map(([date, path]) => [path, snapshots.find((x) => x.StudyID === s.StudyID && x.SnapshotDate === date)])),
);
const read = (path) => files.get(path);
const shown = shownMetrics(manifest.metrics);
const ids = (list) => list.map((m) => m.ID);
const withConfig = (configs) => shown.map((m) => (configs[m.ID] ? { ...m, WidgetConfigs: { ...m.WidgetConfigs, 'kri-summary': configs[m.ID] } } : m));
const KRIS = ['kri0001', 'kri0002', 'kri0005', 'kri0003', 'kri0004', 'kri0008', 'kri0009', 'kri0010', 'kri0011'];
const siteRowsAt = (snapshot, metric) => snapshot.results.filter((r) => r.GroupLevel === 'Site' && r.MetricID === metric.MetricID);
const dialogRows = (html) =>
  [...html.matchAll(/<div class="dist-row( zero)?" role="listitem" data-flag="([\w-]+)" aria-label="[^"]*"><span class="lbl">([^<]*)<\/span><div class="btrack" aria-hidden="true"><div class="b flag-(\w+)" style="width: ([\d.]+)%"><\/div><\/div><span class="v">(\S+) <span class="vn">\((\d+)\)<\/span><\/span><\/div>/g)]
    .map(([, zero, key, label, colour, width, percent, count]) => ({ key, label, colour, width: Number(width), percent, count: Number(count), zero: Boolean(zero) }));

describe('the study page\'s cards in order (#32)', () => {
  const inactive = manifest.metrics.filter((m) => m.Active === false);
  const cards = (metrics) => studyCards({ metrics, inactive, visible: metrics, ...EXAMPLE });

  it('32.03: by default the cards follow the panel configuration\'s order, a standard KRI\'s flag status then its breakdowns, each once (#32)', () => {
    const all = cards(shown);
    expect(all.map((c) => c.spec.id)).toEqual([
      'eligibility-status', 'ineligibility-over-time', 'ie-criteria',
      'premature-deaths-summary', 'premature-deaths-window', 'premature-deaths-eligibility', 'premature-deaths-related',
      'ip-status', 'treatment-disposition', 'treatment-discontinuation-reasons',
      'study-disposition',
      'screening-disposition', 'screen-failure-reasons',
      'kri0004', 'important-pd-categories', 'kri0003', 'non-important-pd-categories',
      'kri0001', 'kri0002', 'kri0005', 'kri0008', 'kri0009', 'kri0010', 'kri0011',
    ]);
    expect(all.filter((c) => c.kri).map((c) => c.metric.ID).sort(), 'flag status for the standard KRIs only (#11)').toEqual([...KRIS].sort());
    expect(all.every((c) => c.def && !c.problem), 'every configured widget resolves').toBe(true);
  });

  it('32.04: nothing is hidden by default, and a metric configured as hidden marks every one of its cards (#32)', () => {
    expect(cards(shown).some((c) => c.hidden)).toBe(false);
    const marked = cards(withConfig({ kri0002: { hidden: true }, kri0004: { hidden: true } })).filter((c) => c.hidden);
    expect(marked.map((c) => c.spec.id)).toEqual(['kri0004', 'important-pd-categories', 'kri0002']);
  });
});

describe('a KRI card\'s header value and flag counts', () => {
  const kris = KRIS.map((id) => manifest.metrics.find((m) => m.ID === id));
  const expected = (metric, p, levels) => {
    const per28 = metric.Display === 'per_28d';
    const total = Object.values(levels).reduce((a, b) => a + b, 0);
    return {
      rate: p.rate === null ? '—' : per28 ? (p.rate * 28).toFixed(2) : `${(p.rate * 100).toFixed(1)}%`,
      unit: per28 ? 'per 28 days' : null,
      n: p.numerator.toLocaleString('en-US'),
      N: per28 ? (p.denominator / 28).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : p.denominator.toLocaleString('en-US'),
      flags: [['-2', 'Red, below expected'], ['-1', 'Amber, below expected'], ['0', 'Green'], ['1', 'Amber, above expected'], ['2', 'Red, above expected'], ['na', 'No flag']].map(([level, label]) => ({
        label, count: levels[level], percent: total ? `${((levels[level] / total) * 100).toFixed(1)}%` : '—',
      })),
    };
  };

  it('32.01: the rate, n / N and site counts and percentages per flag level equal an independent pooling of the site rows, for every study and KRI at every visit (#32)', () => {
    let compared = 0;
    for (const study of manifest.studies) {
      for (const date of study.snapshots) {
        const snapshot = read(study.files[date]);
        for (const metric of kris) {
          const rows = siteRowsAt(snapshot, metric);
          if (!rows.length) continue;
          const { Numerator, Denominator, Rate } = poolResults(rows);
          const shown = { ...cardValue(metric, { Numerator, Denominator, Metric: Rate }), flags: kriFlags(rows).map(({ label, count, percent }) => ({ label, count, percent })) };
          const want = expected(metric, pooled(read, [study], metric.MetricID, date), signedFlags(read, study, metric.MetricID, date));
          expect(shown, `${study.StudyID} ${date} ${metric.ID}`).toEqual(want);
          expect(dialogRows(sitesByFlagHtml(rows)).map(({ label, count, percent }) => ({ label, count, percent })), `${study.StudyID} ${date} ${metric.ID}: Sites by flag`).toEqual(want.flags);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(500);
  });

  it('32.01: sites without a flag count in every flag percentage, and a flag\'s sign tells below expected from above (#32)', () => {
    const metric = kris[0];
    const flags = kriFlags([{ Flag: 2 }, { Flag: -1 }, { Flag: 0 }, { Flag: null }]);
    expect(flags.map((f) => [f.label, f.count, f.percent])).toEqual([
      ['Red, below expected', 0, '0.0%'], ['Amber, below expected', 1, '25.0%'], ['Green', 1, '25.0%'],
      ['Amber, above expected', 0, '0.0%'], ['Red, above expected', 1, '25.0%'], ['No flag', 1, '25.0%'],
    ]);
    expect(kriFlags([{ Flag: -2 }, { Flag: 1 }, { Flag: 1 }]).map((f) => f.count), 'one below, two above').toEqual([1, 0, 0, 2, 0, 0]);
    const s = cardValue(metric, null);
    expect([s.rate, s.n, s.N]).toEqual(['—', '—', '—']);
  });

  it('32.01: a flag beyond the five standard values, which the study schema allows, counts by its size and sign: 2 or more from zero red, 1 or more amber, less than 1 green (#32)', () => {
    const rows = [-3, -2, -1.5, -1, -0.5, 0, 0.5, 0.999, 1, 1.5, 2, 2.5, null].map((Flag) => ({ Flag }));
    const levels = signedCounts(rows);
    expect(Object.values(levels).reduce((a, b) => a + b, 0), 'the recount places every row').toBe(rows.length);
    expect(kriFlags(rows).map((f) => f.count)).toEqual(['-2', '-1', '0', '1', '2', 'na'].map((v) => levels[v]));
    expect(kriFlags(rows).map((f) => f.count), 'by hand').toEqual([2, 2, 4, 2, 2, 1]);
  });

  it('32.11: Sites by flag lists all six flag levels in order, a level without sites included and dimmed, each as a bar as long as its share of all the sites, with that share and its count, then how many sites are flagged below and above expected (#32)', () => {
    const html = sitesByFlagHtml([{ Flag: 2 }, { Flag: -1 }, { Flag: -1 }, { Flag: 0 }, { Flag: null }]);
    expect(dialogRows(html).map((r) => [r.key, r.label, r.colour, r.width, `${r.percent} (${r.count})`, r.zero])).toEqual([
      ['red-below', 'Red, below expected', 'red', 0, '0.0% (0)', true],
      ['amber-below', 'Amber, below expected', 'amber', 40, '40.0% (2)', false],
      ['green', 'Green', 'green', 20, '20.0% (1)', false],
      ['amber-above', 'Amber, above expected', 'amber', 0, '0.0% (0)', true],
      ['red-above', 'Red, above expected', 'red', 20, '20.0% (1)', false],
      ['na', 'No flag', 'na', 20, '20.0% (1)', false],
    ]);
    expect(html.match(/<div class="dist-row/g), 'every row parsed').toHaveLength(6);
    expect(html.match(/<div class="sites-by-flag-foot">([^<]*)<\/div>/)?.[1]).toBe('3 of 5 sites flagged (60.0%): 2 below expected, 1 above.');
    expect([...html.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1])[1], 'each row\'s accessible name').toBe('Amber, below expected: 40.0%, 2 of 5 sites');
  });

  it('32.02: a rate per 28 days is n ÷ exposure days × 28 and its N is exposure days ÷ 28, both from the unrounded sums, with the configured unit label (#32)', () => {
    const metric = kris.find((m) => m.Display === 'per_28d');
    const s = cardValue(metric, { Numerator: 1, Denominator: 29, Metric: 1 / 29 });
    expect([s.rate, s.N, s.unit]).toEqual(['0.97', '1.0', 'per 28 days']);
    expect(cardRate(metric, 1 / 29)).toBe('0.97 per 28 days');
    const relabelled = { ...metric, WidgetConfigs: { 'kri-summary': { unit: 'per 4 weeks' } } };
    expect(cardValue(relabelled, { Numerator: 1, Denominator: 29, Metric: 1 / 29 }).unit).toBe('per 4 weeks');
    expect(cardRate(relabelled, 1 / 29)).toBe('0.97 per 4 weeks');
    const pct = kris.find((m) => m.Display !== 'per_28d');
    expect(cardValue(pct, { Numerator: 1, Denominator: 29, Metric: 1 / 29 })).toMatchObject({ rate: '3.4%', N: '29', unit: null });
    expect(cardRate(pct, 1 / 29)).toBe('3.4%');
  });
});

describe('pooling site rows into the study value', () => {
  it('32.07: poolResults equals an independent pooling of every study\'s site rows, for every metric at every visit (#32)', () => {
    let compared = 0;
    for (const study of manifest.studies) {
      for (const date of study.snapshots) {
        const snapshot = read(study.files[date]);
        for (const metric of shown) {
          const rows = siteRowsAt(snapshot, metric);
          const p = pooled(read, [study], metric.MetricID, date);
          const r = poolResults(rows);
          expect([r.Numerator, r.Denominator, r.Rate], `${study.StudyID} ${date} ${metric.ID}`).toEqual([p.numerator, p.denominator, p.rate]);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(1000);
  });
});
