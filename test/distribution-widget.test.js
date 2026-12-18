import { describe, it, expect } from 'vitest';
import { generatePortfolio, METRICS } from '../scripts/generate-example-data.mjs';
import { buildDistributionModel, NEUTRAL_COLOUR, NOT_RECORDED, sumSitesToStudy } from '../src/data/distributions.js';
import { distributionConfig } from '../src/config/distributions.js';
import { readStudyView } from '../scripts/study-view.mjs';
import { descriptor, renderDistribution } from '../src/widgets/distribution-bar.js';
import { categoryName, countBy, expectedView, studyTotals } from './qual/distributions.js';

const { manifest, snapshots, records } = generatePortfolio();
const BREAKDOWNS = readStudyView().breakdowns;
/** Draws a breakdown as a card does: its metric's example options, with the card's own merged over them as the catalog's are. */
const renderCard = (el, data, config = {}) => {
  const { only, exclude, bar, ...more } = config;
  return renderDistribution(el, data, { ...distributionConfig(data.metric, BREAKDOWNS, more), only, exclude, bar });
};
const latest = manifest.studies.map((s) => snapshots.find((x) => x.StudyID === s.StudyID && x.SnapshotDate === s.snapshots.at(-1)));
const configured = METRICS.filter((m) => BREAKDOWNS[m.ID]);
const rowsFor = (snap, metric) => snap.distributions.filter((d) => d.MetricID === metric.MetricID);
const studyRow = (snap, metric) => {
  const sites = snap.results.filter((r) => r.GroupLevel === 'Site' && r.MetricID === metric.MetricID);
  return { Numerator: sites.reduce((a, r) => a + r.Numerator, 0), Denominator: sites.reduce((a, r) => a + r.Denominator, 0) };
};

const site = (GroupID, Category, Count, Total, over = {}) => ({
  GroupID, GroupLevel: 'Site', MetricID: 'Analysis_x', Source: 'Numerator', Variable: 'reason', Category, Count, Participants: Count, Total, Percent: Total ? Count / Total : null, ...over,
});
const metric = { ID: 'x', Metric: 'Example Rate' };
const model = (rows, config, study = { Numerator: 10, Denominator: 100 }) => buildDistributionModel({ rows, metric, study, config });
const labels = (section) => section.bars.map((b) => b.label);

/** sumSitesToStudy output in the independent helper's shape, so the two compare as whole structures. */
function asTotals(sections) {
  const out = {};
  for (const s of sections) {
    out[s.Source] ??= {};
    out[s.Source][s.Variable] = {
      Total: s.Total,
      categories: Object.fromEntries(s.categories.map((c) => [categoryName(c.Category), { Count: c.Count, Participants: c.Participants }])),
    };
  }
  return out;
}

function withoutSiteTotals(totals) {
  return Object.fromEntries(Object.entries(totals).map(([source, vars]) => [source, Object.fromEntries(Object.entries(vars).map(([v, { Total, categories }]) => [v, { Total, categories }]))]));
}

const round = (x) => (x == null ? null : Math.round(x * 1e12) / 1e12);
const viewOf = (sections) => sections.map((s) => ({
  Source: s.source, Variable: s.variable, title: s.title, display: s.display,
  bars: s.bars.map((b) => ({ label: b.label, kind: b.kind, count: b.count, percent: round(b.percent), hover: { count: b.count, of: s.total } })),
}));
const expectedOf = (view) => view.map(({ Source, Variable, title, display, bars }) => ({
  Source, Variable, title, display,
  bars: bars.map((b) => ({ ...b, percent: round(b.percent) })),
}));

describe('site-to-study summing', () => {
  it('10.03: sumSitesToStudy equals an independent sum, as a whole structure, for every configured metric and study (#10)', () => {
    let compared = 0;
    for (const snap of latest) {
      for (const m of configured) {
        const rows = rowsFor(snap, m);
        expect(rows.length, `${snap.StudyID} ${m.ID}`).toBeGreaterThan(0);
        expect(asTotals(sumSitesToStudy(rows)), `${snap.StudyID} ${m.ID}`).toEqual(withoutSiteTotals(studyTotals(rows)));
        compared++;
      }
    }
    expect(compared).toBe(latest.length * configured.length);
  });

  it('10.03: summing one group equals an independent sum of that site alone, as a whole structure (#10)', () => {
    let compared = 0;
    for (const m of configured) {
      const rows = rowsFor(latest[0], m);
      for (const groupId of [...new Set(rows.map((r) => r.GroupID))].slice(0, 3)) {
        const mine = asTotals(sumSitesToStudy(rows, { groupId }));
        expect(Object.keys(mine).length).toBeGreaterThan(0);
        expect(mine).toEqual(withoutSiteTotals(studyTotals(rows, groupId)));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(configured.length);
  });

  it('10.03: rows at country or study level are left out, never summed as extra sites (#10)', () => {
    const rows = [site('S1', 'x', 2, 10), site('S2', 'x', 3, 20)];
    const other = [site('US', 'x', 5, 30, { GroupLevel: 'Country' }), site('STUDY001', 'x', 5, 30, { GroupLevel: 'Study' })];
    expect(sumSitesToStudy([...rows, ...other])).toEqual(sumSitesToStudy(rows));
    expect(sumSitesToStudy([...rows, ...other])[0]).toMatchObject({ Total: 30, categories: [{ Category: 'x', Count: 5 }] });
    expect(withoutSiteTotals(studyTotals([...rows, ...other]))).toEqual(withoutSiteTotals(studyTotals(rows)));
  });

  it('10.03: each site Total counts once however many categories repeat it (#10)', () => {
    const rows = [site('A', 'x', 1, 5), site('A', 'y', 2, 5), site('B', 'x', 3, 7)];
    expect(sumSitesToStudy(rows)[0]).toMatchObject({ Total: 12 });
  });
});

describe('displayed values in the model', () => {
  it('10.02: every section, bar, percentage, count and hover value, including collapsed bars, equals the independent expectation (#10)', () => {
    let compared = 0;
    for (const snap of latest) {
      for (const m of configured) {
        const rows = rowsFor(snap, m);
        const study = studyRow(snap, m);
        const config = distributionConfig(m, BREAKDOWNS);
        const result = buildDistributionModel({ rows, metric: m, study, config });
        expect(result.state).toBe('ok');
        expect(viewOf(result.sections), `${snap.StudyID} ${m.ID}`).toEqual(expectedOf(expectedView(rows, config)));
        compared++;
      }
    }
    expect(compared).toBe(latest.length * configured.length);
  });

  it('10.02: the header shows the metric numerator, denominator and rate summed from site results (#10)', () => {
    for (const snap of latest) {
      for (const m of configured) {
        const study = studyRow(snap, m);
        const { header } = buildDistributionModel({ rows: rowsFor(snap, m), metric: m, study, config: distributionConfig(m, BREAKDOWNS) });
        expect(header).toEqual({ name: m.Metric, numerator: study.Numerator, denominator: study.Denominator, percent: study.Numerator / study.Denominator });
      }
    }
  });
});

describe('one group', () => {
  const status = { Source: 'Denominator', Variable: 'status' };
  const rows = [site('S1', 'x', 10, 20, status), site('S2', 'x', 30, 40, status)];
  const siteRows = [{ GroupID: 'S1', Numerator: 20, Denominator: 100 }, { GroupID: 'S2', Numerator: 40, Denominator: 100 }];
  const study = { Numerator: 60, Denominator: 200 };

  it('10.02: for one site the header, percentages and hover use that site, not the study rollup (#10)', () => {
    const m = buildDistributionModel({ rows, metric, study, siteRows, config: {}, groupId: 'S1' });
    expect(m.header).toMatchObject({ numerator: 20, denominator: 100, percent: 0.2 });
    expect(m.sections[0]).toMatchObject({ display: 'percent', total: 20 });
    expect(m.sections[0].bars[0]).toMatchObject({ count: 10, percent: 0.5 });
  });

  it('10.02: without a group the same rows use the study totals (#10)', () => {
    const m = buildDistributionModel({ rows, metric, study, siteRows, config: {} });
    expect(m.header).toMatchObject({ numerator: 60, denominator: 200 });
    expect(m.sections[0]).toMatchObject({ display: 'percent', total: 60 });
    expect(m.sections[0].bars[0]).toMatchObject({ count: 40, percent: 40 / 60 });
  });

  it('10.02: a group with no results row shows no header percentage rather than the study one (#10)', () => {
    const m = buildDistributionModel({ rows: [site('S9', 'x', 1, 2, status)], metric, study, siteRows, config: {}, groupId: 'S9' });
    expect(m.header.percent).toBeNull();
  });
});

describe('one value per bar', () => {
  it('10.07: top-N in a status section gives the "+ k more" bar the share of the rest (#10)', () => {
    const status = { Source: 'Denominator', Variable: 'status' };
    const rows = [site('S1', 'a', 5, 20, status), site('S1', 'b', 3, 20, status), site('S1', 'c', 2, 20, status)];
    const [s] = model(rows, { sections: { 'Denominator:status': { topN: 1 } } }).sections;
    expect(s.bars.map((b) => [b.label, b.count, b.percent])).toEqual([['a', 5, 0.25], ['+ 2 more', 5, 0.25]]);
  });

  const rows = [site('S1', 'a', 3, 10), site('S1', 'ok', 6, 30, { Source: 'Denominator', Variable: 'status' })];
  const config = { sections: { 'Denominator:status': { of: 'enrolled' }, 'Numerator:reason': { of: 'ineligible' } } };

  it('10.09: a reason section shows counts with no percentage, and a status section shows percentages, each naming its population and total (#10)', () => {
    const [reason, status] = model(rows, config).sections;
    expect(reason).toMatchObject({ source: 'Numerator', display: 'count', population: 'ineligible' });
    expect(reason.bars[0]).toMatchObject({ count: 3, percent: null });
    expect(descriptor(reason)).toBe('n of 10 ineligible');
    expect(status).toMatchObject({ source: 'Denominator', display: 'percent', population: 'enrolled' });
    expect(status.bars[0]).toMatchObject({ count: 6, percent: 0.2 });
    expect(descriptor(status)).toBe('% of 30 enrolled');
  });

  it('10.09: a section\'s heading shows its unit alone, and its hover names the population and the total (#10)', () => {
    const ie = METRICS.find((m) => m.ID === 'kri0014');
    const ieRows = [
      site('A', 'EX01', 3, 10, { MetricID: ie.MetricID, Variable: 'ietestcd' }),
      site('A', 'Eligible', 6, 30, { MetricID: ie.MetricID, Source: 'Denominator', Variable: 'drv_eligibility_status' }),
    ];
    const el = { innerHTML: '', dataset: {}, removeAttribute() {}, toggleAttribute() {}, isConnected: false, clientHeight: 0, scrollHeight: 0 };
    renderCard(el, { metric: ie, distributions: ieRows, study: null, siteRows: [] }, {});
    expect([...el.innerHTML.matchAll(/<div class="dist-cols">([^<]*)<\/div>/g)].map((m) => m[1])).toEqual(['n', '%']);
    const decode = (t) => t.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const tips = [...el.innerHTML.matchAll(/class="sec-head" data-tip="([^"]*)"/g)].map((m) => decode(m[1]).replace(/<br>/g, '|').replace(/<[^>]+>/g, ''));
    expect(tips).toEqual(['Top I/E criteria not met|n of 10 criteria not met|Each bar: its count', 'Eligibility status|% of 30 enrolled|Each bar: its share, then its count']);
  });
});

describe('status colours', () => {
  const rows = [site('A', 'Ongoing', 3, 10, { Variable: 'status' }), site('A', 'Completed', 7, 10, { Variable: 'status' }), site('A', 'Other reason', 2, 10)];

  it('10.06: status categories take their configured colours (#10)', () => {
    const m = model(rows, { statusVariables: ['status'], colours: { Ongoing: '#2e7d32', Completed: '#1565c0' } });
    const status = m.sections.find((s) => s.variable === 'status');
    expect(Object.fromEntries(status.bars.map((b) => [b.label, b.colour]))).toEqual({ Completed: '#1565c0', Ongoing: '#2e7d32' });
  });

  it('10.06: without a colour map, status categories use the neutral colour (#10)', () => {
    const status = model(rows, { statusVariables: ['status'] }).sections.find((s) => s.variable === 'status');
    expect(status.bars.every((b) => b.colour === NEUTRAL_COLOUR)).toBe(true);
  });

  it('10.06: reason categories are not coloured (#10)', () => {
    const reason = model(rows, { statusVariables: ['status'], colours: { 'Other reason': '#000' } }).sections.find((s) => s.variable === 'reason');
    expect(reason.bars.every((b) => b.colour === null)).toBe(true);
  });

  it('10.06: a status code every object inherits, such as constructor, takes the neutral colour, in a list and in a Bars layout\'s bar (#10)', () => {
    const odd = [site('A', 'constructor', 5, 8, { Variable: 'status' }), site('A', 'toString', 3, 8, { Variable: 'status' })];
    const status = model(odd, { statusVariables: ['status'], colours: { Ongoing: '#2e7d32' } }).sections[0];
    expect(status.bars.map((b) => [b.label, b.colour])).toEqual([['constructor', NEUTRAL_COLOUR], ['toString', NEUTRAL_COLOUR]]);
    const disposition = METRICS.find((m) => m.ID === 'kri0007-2');
    const el = { innerHTML: '', dataset: {}, toggleAttribute() {}, isConnected: false };
    const rows = odd.map((r) => ({ ...r, MetricID: disposition.MetricID, Source: 'Denominator', Variable: 'drv_drg_completion' }));
    renderCard(el, { metric: disposition, distributions: rows, study: null, siteRows: [] }, { only: ['Denominator:drv_drg_completion'], bar: true });
    expect(el.innerHTML).toContain('>constructor<');
    expect(el.innerHTML).not.toMatch(/function|native code/);
  });

  it('10.06: in a Bars layout\'s bar, a status section\'s largest category is neutral and the next takes the first accent shade, even when the largest is a named blank shown last (#10)', () => {
    const disposition = METRICS.find((m) => m.ID === 'kri0007-2');
    const background = (count, rows) => {
      const el = { innerHTML: '', dataset: {}, toggleAttribute() {}, isConnected: false };
      const sent = rows.map(([Category, Count]) => site('A', Category, Count, 100, { MetricID: disposition.MetricID, Source: 'Denominator', Variable: 'drv_drg_completion' }));
      renderCard(el, { metric: disposition, distributions: sent, study: null, siteRows: [] }, { only: ['Denominator:drv_drg_completion'], bar: true });
      return el.innerHTML.match(new RegExp(`data-count="${count}" style="flex-grow: ${count}; background: ([^"]+)"`))?.[1];
    };
    const ongoing = [['Y', 40], [NOT_RECORDED, 60]];
    // The stylesheet gives a source's lead as the neutral colour and its first part after it as the first accent shade.
    expect([background(60, ongoing), background(40, ongoing)]).toEqual(['var(--den-lead)', 'var(--den-after-0)']);
    const complete = [['Y', 60], [NOT_RECORDED, 40]];
    expect([background(60, complete), background(40, complete)]).toEqual(['var(--den-lead)', 'var(--den-after-0)']);
  });

  it('10.06: a named blank takes a colour configured for "Not recorded", in a list and in a Bars layout\'s bar, and the neutral colour without one (#10)', () => {
    const disposition = METRICS.find((m) => m.ID === 'kri0007-2');
    const sent = [['Y', 40], [NOT_RECORDED, 60]].map(([Category, Count]) => site('A', Category, Count, 100, { MetricID: disposition.MetricID, Source: 'Denominator', Variable: 'drv_drg_completion' }));
    const draw = (/** @type {object} */ options) => {
      const el = { innerHTML: '', dataset: {}, toggleAttribute() {}, isConnected: false };
      renderCard(el, { metric: disposition, distributions: sent, study: null, siteRows: [] }, { only: ['Denominator:drv_drg_completion'], ...options });
      return el.innerHTML;
    };
    const ongoing = (/** @type {string} */ html) => html.match(/title="Treatment ongoing: 60 of 100"[\s\S]*?background:([^"]+)"/)?.[1];
    const segment = (/** @type {string} */ html, /** @type {number} */ count) => html.match(new RegExp(`data-count="${count}" style="flex-grow: ${count}; background: ([^"]+)"`))?.[1];
    const colours = { [NOT_RECORDED]: 'rgb(1, 2, 3)' };
    expect(ongoing(draw({ colours })), 'a list, configured').toBe('rgb(1, 2, 3)');
    expect(ongoing(draw({})), 'a list, the fallback: a reader\'s denominator bar colour, if picked (#46), or the neutral one').toBe(`var(--bar-den, ${NEUTRAL_COLOUR})`);
    const configured = draw({ colours, bar: true });
    expect([segment(configured, 60), segment(configured, 40)], 'a Bars layout\'s bar, configured').toEqual(['rgb(1, 2, 3)', 'var(--den-after-0)']);
    const fallback = draw({ bar: true });
    expect([segment(fallback, 60), segment(fallback, 40)], 'a Bars layout\'s bar, the fallback').toEqual(['var(--den-lead)', 'var(--den-after-0)']);
  });

  it('46.14: a category colour the configuration sets keeps its place over a reader\'s bar pick, in a list and in a Bars layout\'s bar, even when it is the neutral colour (#46)', () => {
    const disposition = METRICS.find((m) => m.ID === 'kri0007-2');
    const sent = [['Y', 40], [NOT_RECORDED, 60]].map(([Category, Count]) => site('A', Category, Count, 100, { MetricID: disposition.MetricID, Source: 'Denominator', Variable: 'drv_drg_completion' }));
    const draw = (/** @type {object} */ options) => {
      const el = { innerHTML: '', dataset: {}, toggleAttribute() {}, isConnected: false };
      renderCard(el, { metric: disposition, distributions: sent, study: null, siteRows: [] }, { only: ['Denominator:drv_drg_completion'], ...options });
      return el.innerHTML;
    };
    const ongoing = (/** @type {string} */ html) => html.match(/title="Treatment ongoing: 60 of 100"[\s\S]*?background:([^"]+)"/)?.[1];
    const segment = (/** @type {string} */ html, /** @type {number} */ count) => html.match(new RegExp(`data-count="${count}" style="flex-grow: ${count}; background: ([^"]+)"`))?.[1];
    const colours = { [NOT_RECORDED]: NEUTRAL_COLOUR };
    expect(ongoing(draw({ colours })), 'a list, configured as the neutral colour').toBe(NEUTRAL_COLOUR);
    expect(ongoing(draw({})), 'a list, not configured: the pick, if any').toBe(`var(--bar-den, ${NEUTRAL_COLOUR})`);
    expect(segment(draw({ colours, bar: true }), 60), 'a Bars layout\'s bar, configured as the neutral colour').toBe(NEUTRAL_COLOUR);
  });
});

describe('ordering, collapsing, footnotes and states', () => {
  it('10.07: bars sort by descending count, ties keeping category order (#10)', () => {
    const rows = [site('A', 'b', 2, 20), site('A', 'a', 5, 20), site('A', 'c', 2, 20), site('A', 'd', 9, 20)];
    expect(labels(model(rows, {}).sections[0])).toEqual(['d', 'a', 'b', 'c']);
  });

  it('10.07: "Not recorded" comes last even when it is the largest (#10)', () => {
    const rows = [site('A', null, 50, 60), site('A', 'a', 4, 60), site('A', 'b', 6, 60)];
    expect(labels(model(rows, {}).sections[0])).toEqual(['b', 'a', NOT_RECORDED]);
  });

  it('10.07: a zero "Not recorded" is hidden (#10)', () => {
    const rows = [site('A', 'a', 4, 4), site('A', null, 0, 4)];
    expect(labels(model(rows, {}).sections[0])).toEqual(['a']);
  });

  it('10.07: top-N collapses the rest into one "+ k more" bar holding their sum (#10)', () => {
    const rows = ['a', 'b', 'c', 'd', 'e'].map((c, i) => site('A', c, 10 - i, 40)).concat(site('A', null, 1, 40));
    const s = model(rows, { topN: 2 }).sections[0];
    expect(labels(s)).toEqual(['a', 'b', '+ 3 more', NOT_RECORDED]);
    expect(s.bars[2]).toMatchObject({ kind: 'more', count: 8 + 7 + 6 });
  });

  it('10.07: a footnote explains counts above the total for multi-value variables (#10)', () => {
    const rows = [site('A', 'x', 3, 4), site('A', 'y', 2, 4)];
    expect(model(rows, {}).sections[0].footnotes).toContain('multi');
    expect(model([site('A', 'x', 3, 4), site('A', 'y', 1, 4)], {}).sections[0].footnotes).not.toContain('multi');
  });

  it('10.07: a footnote explains "Not recorded" when it is present (#10)', () => {
    expect(model([site('A', 'x', 3, 4), site('A', null, 1, 4)], {}).sections[0].footnotes).toEqual(['not-recorded']);
  });

  it('10.07: numerator sections come before denominator sections (#10)', () => {
    const rows = [site('A', 'd', 3, 9, { Source: 'Denominator', Variable: 'status' }), site('A', 'n', 1, 1)];
    expect(model(rows, {}).sections.map((s) => s.source)).toEqual(['Numerator', 'Denominator']);
  });

  it('10.07: a configured metric with no rows for it is empty (#10)', () => {
    expect(model([], {})).toMatchObject({ state: 'empty', reason: 'no-rows' });
  });

  it('10.07: a snapshot that publishes no distributions is empty and says so (#10)', () => {
    expect(model(undefined, {})).toMatchObject({ state: 'empty', reason: 'not-published' });
  });

  it('10.07: a metric without a distribution configuration is missing (#10)', () => {
    expect(model([site('A', 'x', 1, 1)], null).state).toBe('missing');
  });
});

describe('category names (#10)', () => {
  const names = { sections: { 'Numerator:reason': { labels: { Y: 'Treatment related', N: 'Not related' } } } };

  it('10.17: a "Not recorded" category from the data is the blank: last, footnoted, and one bar with a null blank (#10)', () => {
    const s = model([site('A', NOT_RECORDED, 30, 40), site('A', 'a', 4, 40), site('B', null, 2, 40), site('B', 'b', 6, 40)], {}).sections[0];
    expect(s.bars.map((b) => [b.label, b.kind, b.count])).toEqual([['b', 'category', 6], ['a', 'category', 4], [NOT_RECORDED, 'not-recorded', 32]]);
    expect(s.footnotes).toEqual(['not-recorded']);
  });

  it('10.17: a section\'s configured names replace its categories on the bars and their hovers, keeping counts and order (#10)', () => {
    const rows = [site('A', 'N', 3, 10), site('A', 'Y', 5, 10), site('A', 'other', 2, 10)];
    const s = model(rows, names).sections[0];
    expect(s.bars.map((b) => [b.label, b.category, b.count])).toEqual([['Treatment related', 'Y', 5], ['Not related', 'N', 3], ['other', 'other', 2]]);
  });

  it('10.17: a code the names don\'t list shows as sent, even one every object inherits, such as constructor (#10)', () => {
    const rows = [site('A', 'constructor', 5, 10), site('A', 'toString', 3, 10), site('A', 'Y', 2, 10)];
    expect(labels(model(rows, names).sections[0])).toEqual(['constructor', 'toString', 'Treatment related']);
  });

  const deaths = METRICS.find((m) => m.ID === 'kri0015');
  const related = [['Y', 5], [NOT_RECORDED, 3]].map(([c, n]) => site('A', c, n, 8, { MetricID: deaths.MetricID, Variable: 'drv_treatment_related_death' }));
  const draw = (config) => {
    const el = { innerHTML: '', dataset: {}, toggleAttribute() {}, isConnected: false };
    renderCard(el, { metric: deaths, distributions: related, study: null, siteRows: [] }, { only: ['Numerator:drv_treatment_related_death'], ...config });
    return el.innerHTML;
  };

  it('10.17: the shipped configuration names a death\'s relatedness code on its bar and hover (#10)', () => {
    expect([...draw({}).matchAll(/class="dist-row [^"]*"[^>]*title="([^"]*)"/g)].map((m) => m[1])).toEqual(['Treatment related: 5 of 8', 'Not recorded: 3 of 8']);
  });

  it('10.17: a named blank shows its name as a category, still last, with no "Not recorded" note (#10)', () => {
    const config = { sections: { 'Numerator:reason': { blank: 'Treatment ongoing' } } };
    const s = model([site('A', NOT_RECORDED, 50, 60), site('A', 'a', 4, 60), site('A', 'b', 6, 60)], config).sections[0];
    expect(s.bars.map((b) => [b.label, b.kind, b.count])).toEqual([['b', 'category', 6], ['a', 'category', 4], ['Treatment ongoing', 'category', 50]]);
    expect(s.footnotes).toEqual([]);
  });

  it('10.17: in a Bars layout, the bar\'s key names its categories as configured (#10)', () => {
    const html = draw({ bar: true });
    const key = html.slice(html.indexOf('class="stack-key"'));
    expect(key).toContain('Treatment related');
    expect(key).not.toMatch(/>Y</);
  });
});

describe('a card\'s one breakdown (#10)', () => {
  const ie = METRICS.find((m) => m.ID === 'kri0014');
  const deaths = METRICS.find((m) => m.ID === 'kri0015');

  it('10.10: a card naming one section gets exactly that section, and a section with no rows is empty (#10)', () => {
    for (const snap of latest) {
      const build = (only) => buildDistributionModel({ rows: rowsFor(snap, ie), metric: ie, study: studyRow(snap, ie), config: distributionConfig(ie, BREAKDOWNS), only });
      for (const key of ['Denominator:drv_eligibility_status', 'Numerator:ietestcd']) {
        const m = build([key]);
        expect(m.sections.map((s) => `${s.source}:${s.variable}`), `${snap.StudyID} ${key}`).toEqual([key]);
      }
      expect(build(['Numerator:nothing'])).toMatchObject({ state: 'empty', reason: 'no-rows' });
    }
  });

  it('10.11: the counts on each of widget 4\'s three breakdowns equal an independent recount of the example data\'s simulated death records, in every study (#10)', () => {
    let bars = 0;
    for (const snap of latest) {
      const sets = [...records].filter(([k]) => k.startsWith(`${snap.StudyID}|${snap.SnapshotDate}|`) && k.endsWith(`|${deaths.MetricID}`)).map(([, v]) => v.records);
      expect(sets.length, snap.StudyID).toBeGreaterThan(0);
      for (const variable of ['drv_premature_death_status', 'drv_eligibility_status', 'drv_treatment_related_death']) {
        const { sections } = buildDistributionModel({ rows: rowsFor(snap, deaths), metric: deaths, study: studyRow(snap, deaths), config: distributionConfig(deaths, BREAKDOWNS), only: [`Numerator:${variable}`] });
        expect(sections, `${snap.StudyID} ${variable}`).toHaveLength(1);
        const shown = sections[0].bars.filter((b) => b.count > 0).map((b) => [b.category ?? NOT_RECORDED, b.count]);
        const want = [...countBy(sets, variable)].map(([category, n]) => [category ?? NOT_RECORDED, n]);
        expect(Object.fromEntries(shown), `${snap.StudyID} ${variable}`).toEqual(Object.fromEntries(want));
        bars += shown.length;
      }
    }
    expect(bars).toBeGreaterThan(20);
  });
});

describe('a breakdown in its card (#32)', () => {
  const ie = METRICS.find((m) => m.ID === 'kri0014');
  const only = ['Numerator:ietestcd'];
  const criteria = ['IN01', 'IN02', 'IN03', 'IN04', 'EX01', 'EX02', 'EX03', 'EX04'];
  const rows = criteria
    .map((c, i) => site('A', c, 20 - i, 50, { MetricID: ie.MetricID, Variable: 'ietestcd' }))
    .concat(site('A', NOT_RECORDED, 2, 50, { MetricID: ie.MetricID, Variable: 'ietestcd' }));
  const data = { metric: ie, distributions: rows, study: { Numerator: 10, Denominator: 50 }, siteRows: [] };
  const shown = (el) => [...el.innerHTML.matchAll(/<span class="lbl">([^<]*)<\/span>/g)].map((m) => m[1]);
  // A laid-out box whose content is 20 px per bar row.
  const box = (clientHeight, isConnected = true) => ({
    dataset: {},
    attributes: new Set(),
    removeAttribute(name) {
      this.attributes.delete(name);
    },
    toggleAttribute(name, on) {
      if (on) this.attributes.add(name);
      else this.attributes.delete(name);
    },
    innerHTML: '',
    isConnected,
    clientHeight,
    get scrollHeight() {
      return (this.innerHTML.match(/class="dist-row /g) ?? []).length * 20;
    },
  });

  it('48.05: a status section\'s bar shows its percentage and its count, and a reason section\'s its count only (#48)', () => {
    const status = ['Eligible', 'Ineligible'].map((c, i) => site('A', c, [40, 10][i], 50, { MetricID: ie.MetricID, Source: 'Denominator', Variable: 'drv_eligibility_status' }));
    const values = (el) => [...el.innerHTML.matchAll(/<span class="v">(.*?)<\/span>\s*<\/div>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
    const statusBox = box(400);
    renderCard(statusBox, { ...data, distributions: status }, { only: ['Denominator:drv_eligibility_status'] });
    expect(values(statusBox)).toEqual(['80.0% (40)', '20.0% (10)']);
    const reasonBox = box(400);
    renderCard(reasonBox, data, { only });
    expect(values(reasonBox)).toEqual(['20', '19', '18', '17', '16', '42', '2']);
  });

  it('48.06: the widget leaves its notes out of the card body and hands them to the card (#48)', () => {
    const el = box(400);
    const { notes } = renderCard(el, data, { only });
    expect(notes).toEqual(['A participant can fall in more than one category, so the counts add up to more than 50.', 'Not recorded: the source value was blank.']);
    expect(el.innerHTML).not.toMatch(/dist-note|participant can fall|source value was blank/);
  });

  it('32.08: a breakdown shows its whole top-N, then "+ k more" and "Not recorded", however little room its box has (#32)', () => {
    for (const el of [box(400), box(100), box(20), box(20, false), box(0)]) {
      renderCard(el, data, { only });
      expect(shown(el)).toEqual(['IN01', 'IN02', 'IN03', 'IN04', 'EX01', '+ 3 more', NOT_RECORDED]);
    }
  });

  it('10.05: the widget has no header of its own: the card\'s header gives the value and n / N (#10)', () => {
    const el = box(400);
    renderCard(el, data, { only });
    expect(el.innerHTML).not.toMatch(/dist-head|dist-pct|dist-nd/);
    expect(el.innerHTML).not.toContain('10 / 50');
  });
});

describe('the top protocol-deviation categories (#19)', () => {
  const pd = METRICS.find((m) => m.ID === 'kri0004');
  const at = (GroupID, Category, Count, Total) => site(GroupID, Category, Count, Total, { MetricID: pd.MetricID, Variable: 'dvdecod' });
  const build = (rows) => buildDistributionModel({ rows, metric: pd, study: { Numerator: 40, Denominator: 4000 }, config: distributionConfig(pd, BREAKDOWNS) });
  const expected = (rows) => expectedView(rows, BREAKDOWNS.kri0004)[0].bars.map((b) => [b.label, b.count]);
  const shown = (model) => model.sections[0].bars.map((b) => [b.label, b.count]);

  it('19.01: the top 5 by count, summed over sites, equal the independent expectation, a tie at the cut going to the alphabetically first category whatever the rows\' order (#19)', () => {
    const rows = [
      at('S1', 'Study Procedures', 5, 30), at('S2', 'Study Procedures', 4, 19),
      at('S1', 'Investigational Product', 8, 30),
      at('S1', 'Eligibility Criteria', 7, 30),
      at('S2', 'Safety Reporting', 6, 19),
      at('S1', 'Visit Schedule', 5, 30),
      at('S2', 'Informed Consent', 5, 19),
      at('S2', 'Other', 2, 19),
    ];
    expect(shown(build(rows))).toEqual(expected(rows));
    expect(shown(build(rows))).toEqual([
      ['Study Procedures', 9], ['Investigational Product', 8], ['Eligibility Criteria', 7], ['Safety Reporting', 6], ['Informed Consent', 5], ['+ 2 more', 7],
    ]);
    expect(shown(build([...rows].reverse()))).toEqual(shown(build(rows)));
  });

  it('19.01: five categories show of six, and fewer categories than five are all shown (#19)', () => {
    const rows = ['A', 'B', 'C', 'D', 'E', 'F'].map((c, i) => at('S1', c, 10 - i, 45));
    expect(build(rows).sections[0].bars.filter((b) => b.kind === 'category')).toHaveLength(5);
    const few = rows.slice(0, 3);
    expect(shown(build(few))).toEqual(expected(few));
    expect(shown(build(few))).toEqual([['A', 10], ['B', 9], ['C', 8]]);
  });
});
