import { describe, it, expect, vi } from 'vitest';
import { generatePortfolio, METRICS } from '../scripts/generate-example-data.mjs';
import { summaryTable } from '../src/data/summary-table.js';
import { renderSummaryTable } from '../src/widgets/summary-table.js';
import '../src/widgets/index.js';
import { studyCards, withoutOptional } from '../src/app/study-cards.js';
import { configProblems } from '../src/app/references.js';
import { expectedTable } from './qual/summary-table.js';
import { readStudyView } from '../scripts/study-view.mjs';

const EXAMPLE = readStudyView();

const { manifest, snapshots } = generatePortfolio();
const latest = manifest.studies.map((s) => snapshots.find((x) => x.StudyID === s.StudyID && x.SnapshotDate === s.snapshots.at(-1)));
const deaths = METRICS.find((m) => m.ID === 'kri0015');
const SPEC = EXAMPLE.panels.flatMap((p) => p.metrics.flatMap((m) => m.widgets)).find((w) => w.type === 'table');
const TABLE = { rows: SPEC.rows, columns: SPEC.columns, about: SPEC.about };
const siteResults = (snap) => snap.results.filter((r) => r.GroupLevel === 'Site' && r.MetricID === deaths.MetricID);
const studyOf = (results) => (results.length ? { Numerator: results.reduce((a, r) => a + r.Numerator, 0), Denominator: results.reduce((a, r) => a + r.Denominator, 0) } : null);
const view = (model) => (model.state === 'ok' ? { columns: model.columns, rows: model.rows.map(({ label, cells }) => ({ label, cells })) } : { empty: model.reason });
const build = (rows, results, table = TABLE) => summaryTable({ rows, study: studyOf(results), table });

const row = (Variable, Category, Count, GroupID = 'S1') => ({ GroupID, GroupLevel: 'Site', MetricID: deaths.MetricID, Source: 'Numerator', Variable, Category, Count, Participants: Count, Total: 0 });
const result = (Numerator, Denominator, GroupID = 'S1') => ({ GroupID, GroupLevel: 'Site', MetricID: deaths.MetricID, Numerator, Denominator });
const W1 = 'Premature Death (1-30 days)';
const W2 = 'Premature Death (31-90 days)';
const sample = [
  row('drv_premature_death_status', W1, 2),
  row('drv_premature_death_status', W2, 3, 'S2'),
  row('drv_premature_death_status', 'Not recorded', 4),
  row('drv_eligibility_status', 'Ineligible', 1),
  row('drv_eligibility_status', 'Eligible', 4, 'S2'),
  row('drv_treatment_related_death', 'Y', 2, 'S2'),
  row('drv_treatment_related_death', 'Not recorded', 3),
];
const counts = (model) => model.rows.map((r) => [r.label, ...r.cells.map((c) => c.count)]);

describe('the premature deaths summary table (#10)', () => {
  it('10.18: every cell, count and percentage of enrolled, equals an independent recount of each study\'s latest snapshot (#10)', () => {
    let cells = 0;
    for (const snap of latest) {
      const rows = snap.distributions.filter((d) => d.MetricID === deaths.MetricID);
      const results = siteResults(snap);
      const got = view(build(rows, results));
      expect(got, snap.StudyID).toEqual(expectedTable(rows, results, TABLE));
      cells += got.rows?.flatMap((r) => r.cells).filter((c) => c.count != null).length ?? 0;
    }
    expect(cells).toBeGreaterThan(latest.length * 3);
  });

  it('10.18: the table draws its Total row first, each cell its count with its percentage of the population beside it (#10)', () => {
    const el = { innerHTML: '', dataset: {} };
    renderSummaryTable(el, { metric: deaths, distributions: sample, study: studyOf([result(5, 100), result(0, 100, 'S2')]) }, { title: 'Premature deaths summary', table: TABLE });
    const rows = [...el.innerHTML.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map((m) => m[1].replace(/<[^>]+>/g, '|').replace(/\|+/g, '|').replace(/^\||\|$/g, ''));
    expect(rows).toEqual(['Window|All deaths|Ineligible participants|Treatment related', 'Total|5 |(2.5%)|1 |(0.5%)|2 |(1.0%)', '1–30 days|2 |(1.0%)|—|—', '31–90 days|3 |(1.5%)|—|—']);
    expect(el.innerHTML).toContain('n (% of 200 enrolled)');
  });

  it('10.19: a per-window cell without a configured byRow reads "—" with its hover; a configured window or category no site reports counts 0; "Not recorded" never counts (#10)', () => {
    const model = build(sample.filter((r) => r.Category !== W1), [result(5, 100)]);
    expect(counts(model)).toEqual([['Total', 3, 1, 2], ['1–30 days', 0, null, null], ['31–90 days', 3, null, null]]);
    const el = { innerHTML: '', dataset: {} };
    renderSummaryTable(el, { metric: deaths, distributions: sample, study: null }, { table: TABLE });
    expect(el.innerHTML).toMatch(/<td class="na" data-missing="by-row" data-tip="Not available by time window yet\."[^>]*>—<\/td>/);
  });

  it('10.19: with byRow configured, each per-window cell equals that distribution\'s count of its window (#10)', () => {
    const table = { ...TABLE, columns: TABLE.columns.map((c, i) => (i === 1 ? { ...c, byRow: 'Numerator:window_ineligible' } : c)) };
    const rows = [...sample, row('window_ineligible', W2, 1), row('window_ineligible', 'Not applicable', 4)];
    expect(counts(build(rows, [result(5, 100)], table))).toEqual([['Total', 5, 1, 2], ['1–30 days', 2, 0, null], ['31–90 days', 3, 1, null]]);
    expect(view(build(rows, [result(5, 100)], table))).toEqual(expectedTable(rows, [result(5, 100)], table));
  });

  it('10.19: a column whose distribution isn\'t published reads "—" throughout, its Total included (#10)', () => {
    const model = build(sample.filter((r) => r.Variable !== 'drv_eligibility_status'), [result(5, 100)]);
    expect(model.rows.map((r) => r.cells[1].count)).toEqual([null, null, null]);
    expect(model.rows[0].cells.map((c) => c.count)).toEqual([5, null, 2]);
  });

  it('10.19: a study with no premature deaths shows 0 (0.0%) in every cell; without results the counts show alone; a snapshot without the metric\'s rows is empty (#10)', () => {
    const none = build([], [result(0, 40), result(0, 60, 'S2')]);
    expect(none.rows.flatMap((r) => r.cells)).toEqual(Array(9).fill({ count: 0, percent: 0 }));
    expect(build(sample, []).rows.flatMap((r) => r.cells.map((c) => c.percent)).every((p) => p === null)).toBe(true);
    expect(build([], [result(3, 100)])).toEqual({ state: 'empty', reason: 'no-rows' });
    expect(build(undefined, [result(3, 100)])).toEqual({ state: 'empty', reason: 'not-published' });
  });
});

describe('a summary table\'s other shapes and states (#10)', () => {
  const html = (/** @type {any} */ data, /** @type {any} */ config) => {
    const el = { innerHTML: '', dataset: {} };
    renderSummaryTable(el, { metric: deaths, ...data }, config);
    return el.innerHTML;
  };
  const tips = (/** @type {string} */ h) => [...h.matchAll(/<td class="na" data-missing="([^"]+)" data-tip="([^"]+)"/g)].map((m) => [m[1], m[2]]);

  it('10.19: a column with byRow and no total takes its per-row cells from byRow and their sum as its Total (#10)', () => {
    const table = { ...TABLE, columns: [{ label: 'Ineligible', byRow: 'Numerator:window_ineligible' }] };
    const rows = [...sample, row('window_ineligible', W1, 1), row('window_ineligible', W2, 2, 'S2'), row('window_ineligible', 'Not applicable', 5)];
    expect(counts(build(rows, [result(5, 100)], table))).toEqual([['Total', 3], ['1–30 days', 1], ['31–90 days', 2]]);
    expect(view(build(rows, [result(5, 100)], table))).toEqual(expectedTable(rows, [result(5, 100)], table));
    const unpublished = build(sample, [result(5, 100)], table);
    expect(unpublished.rows.map((r) => [r.label, r.cells[0].count, r.cells[0].missing]), 'byRow not published: its Total not published, its windows not available yet').toEqual([['Total', null, 'not-published'], ['1–30 days', null, 'by-row'], ['31–90 days', null, 'by-row']]);
    expect(view(unpublished)).toEqual(expectedTable(sample, [result(5, 100)], table));
  });

  it('10.19: an empty cell says why: a per-row value not available yet, in the table\'s own words or neutral ones, or a source not published in this snapshot, the Total included (#10)', () => {
    const study = studyOf([result(5, 100)]);
    const noEligibility = sample.filter((r) => r.Variable !== 'drv_eligibility_status');
    expect(tips(html({ distributions: noEligibility, study }, { table: TABLE })), 'the unpublished column\'s Total, then the per-window cells').toEqual([
      ['not-published', 'Not published in this snapshot.'],
      ...Array(4).fill(['by-row', 'Not available by time window yet.']),
    ]);
    const noWindows = sample.filter((r) => r.Variable !== 'drv_premature_death_status');
    expect(tips(html({ distributions: noWindows, study }, { table: TABLE })).filter(([why]) => why === 'not-published'), 'All deaths without its section: its Total and both windows').toHaveLength(3);
    const plain = { ...TABLE, rows: { ...TABLE.rows, unavailable: undefined } };
    expect(tips(html({ distributions: sample, study }, { table: plain })).map(([, tip]) => tip)).toEqual(Array(4).fill('Not available per row yet.'));
    expect(view(build(noEligibility, [result(5, 100)]))).toEqual(expectedTable(noEligibility, [result(5, 100)], TABLE));
  });

  it('10.19: without results the cells show counts alone and the heading a plain n; the heading\'s hover says what the table counts (#10)', () => {
    const bare = html({ distributions: sample, study: null }, { title: 'Premature deaths summary', table: TABLE });
    expect(bare).not.toMatch(/class="vn"|%/);
    expect(bare).toMatch(/<div class="dist-cols">n<\/div>/);
    const head = html({ distributions: sample, study: studyOf([result(5, 100)]) }, { title: 'Premature deaths summary', table: TABLE }).match(/class="sec-head" data-tip="([^"]*)"/)?.[1] ?? '';
    expect(head).toContain('n (% of 100 enrolled)');
    expect(head).toContain('counts each death by its time window from enrolment');
  });

  it('10.19: rows at country or study level are not site rows: with none at a site, the table is empty, as its recount says (#10)', () => {
    const country = sample.map((r) => ({ ...r, GroupLevel: 'Country' }));
    expect(build(country, [result(5, 100)])).toEqual({ state: 'empty', reason: 'no-rows' });
    expect(expectedTable(country, [result(5, 100)], TABLE)).toEqual({ empty: 'no-rows' });
    expect(view(build([...country, ...sample], [result(5, 100)]))).toEqual(view(build(sample, [result(5, 100)])));
  });
});

describe('breakdowns the panels mark hidden (#46, #52)', () => {
  const resolve = (panels) => studyCards({ metrics: METRICS, inactive: [], visible: METRICS, breakdowns: EXAMPLE.breakdowns, panels });
  const ids = (list) => list.map((c) => c.spec.id);

  it('46.09: Hidden leaves out exactly the breakdowns the panels mark hidden, in any panel, beside a table or not (#46)', () => {
    const cards = resolve(EXAMPLE.panels);
    const marked = cards.filter((c) => c.spec.optional).map((c) => c.spec.id);
    expect(marked, 'the example marks the Premature Deaths breakdowns').toEqual(['premature-deaths-window', 'premature-deaths-eligibility', 'premature-deaths-related']);
    expect(ids(withoutOptional(cards))).toEqual(ids(cards).filter((id) => !marked.includes(id)));
    const unmarked = EXAMPLE.panels.map((p) => ({ ...p, metrics: p.metrics.map((m) => ({ ...m, widgets: m.widgets.map(({ hidden, ...w }) => w) })) }));
    expect(ids(withoutOptional(resolve(unmarked))), 'without the mark, a breakdown beside a table stays').toEqual(ids(resolve(unmarked)));
    const status = { type: 'distribution', id: 'status', title: 'Status', section: 'Denominator:drv_eligibility_status', hidden: true };
    const elsewhere = [{ id: 'eligibility', title: 'Eligibility', metrics: [{ metric: 'kri0014', widgets: [{ type: 'distribution', id: 'criteria', title: 'Criteria', section: 'Numerator:ietestcd' }, status] }] }];
    expect(ids(withoutOptional(resolve(elsewhere))), 'a panel without a table').toEqual(['criteria']);
  });

  it('52.11: a breakdown configured hidden is marked on its card, which keeps its place, its options and any problem; a flag status or table is never marked (#52)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const panels = [{ id: 'eligibility', title: 'Eligibility', metrics: [{ metric: 'kri0014', widgets: [
      { type: 'distribution', id: 'status', title: 'Status', section: 'Denominator:drv_eligibility_status', hidden: true },
      { type: 'distribution', id: 'nope', title: 'Nope', section: 'Numerator:nope', hidden: true },
      { type: 'distribution', id: 'criteria', title: 'Criteria', section: 'Numerator:ietestcd', hidden: false },
    ] }] }];
    const cards = resolve(panels);
    expect(cards.map((c) => [c.spec.id, c.spec.optional ?? false, Boolean(c.def), c.problem?.reason ?? null])).toEqual([
      ['status', true, true, null],
      ['nope', true, false, 'IE (Analysis_kri0014) has no such breakdown configured'],
      ['criteria', false, true, null],
    ]);
    expect(resolve(EXAMPLE.panels).filter((c) => c.spec.type !== 'distribution').every((c) => !c.spec.optional)).toBe(true);
    expect(configProblems(METRICS, { panels, breakdowns: EXAMPLE.breakdowns, page: 'https://example.org/dash/index.html' }).map((p) => p.reference), 'the notice lists a hidden breakdown\'s problem').toEqual(['Breakdown "Numerator:nope" in the study page\'s panels']);
  });

  it('52.11: the notice lists a hidden breakdown whose metric is inactive or not site-level, as its card would, though its section is configured, and still lists an unknown section of one; a shown one\'s card says what the metric is instead (#52)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const breakdowns = { ...EXAMPLE.breakdowns, kri0013: { sections: { 'Numerator:x': {} } }, qtl0001: { sections: { 'Numerator:y': {} } } };
    const widget = (id, section, hidden) => ({ type: 'distribution', id, title: id, section, ...(hidden && { hidden }) });
    const panelsOf = (hidden) => [{ id: 'other', title: 'Other', metrics: [{ metric: 'kri0013', widgets: [widget('inactive', 'Numerator:x', hidden), widget('inactive-typo', 'Numerator:xx', hidden)] }, { metric: 'qtl0001', widgets: [widget('study-level', 'Numerator:y', hidden)] }] }];
    const inactive = METRICS.find((m) => m.ID === 'kri0013');
    const study = METRICS.find((m) => m.ID === 'qtl0001');
    expect([inactive.Active, study.GroupLevel], 'the example catalog').toEqual([false, 'Study']);
    const notice = (hidden) => configProblems(METRICS, { panels: panelsOf(hidden), breakdowns, page: 'https://example.org/dash/index.html' }).map((p) => `${p.reference}: ${p.reason}`);
    const typo = `Breakdown "Numerator:xx" in the study page's panels: ${inactive.Abbreviation} (${inactive.MetricID}) has no such breakdown configured`;
    expect(notice(true)).toEqual([
      `Widget "inactive" in the study page's panels: ${inactive.Abbreviation} (${inactive.MetricID}) is inactive`,
      `Widget "inactive-typo" in the study page's panels: ${inactive.Abbreviation} (${inactive.MetricID}) is inactive`,
      typo,
      `Widget "study-level" in the study page's panels: ${study.Abbreviation} (${study.MetricID}) is a Study-level metric, and the study page shows site-level metrics only`,
    ]);
    expect(notice(false), 'shown, their cards say what the metric is; the unknown section is still listed (#12)').toEqual([typo]);
    const active = METRICS.filter((m) => m.Active !== false);
    const cards = studyCards({ metrics: active, inactive: METRICS.filter((m) => m.Active === false), visible: active, breakdowns, panels: panelsOf(true) });
    expect(cards.map((c) => [c.spec.id, c.spec.optional, c.problem?.reason])).toEqual([
      ['inactive', true, 'it is inactive'],
      ['inactive-typo', true, 'it is inactive'],
      ['study-level', true, 'it is a Study-level metric, and the study page shows site-level metrics only'],
    ]);
  });
});

describe('a summary table\'s configuration (#52)', () => {
  it('52.10: a table whose rows give a different number of labels and categories shows a placeholder saying so, which the notice lists (#52)', () => {
    const odd = { ...SPEC, id: 'odd', rows: { ...SPEC.rows, labels: ['only one'] } };
    const panels = [{ id: 'deaths', title: 'Deaths', layout: 'stacked', metrics: [{ metric: 'kri0015', widgets: [odd] }] }];
    const [card] = studyCards({ metrics: METRICS, inactive: [], visible: METRICS, breakdowns: EXAMPLE.breakdowns, panels });
    expect([card.def, card.problem?.reason]).toEqual([null, 'its rows give 1 label for 2 categories']);
    expect(configProblems(METRICS, { panels, breakdowns: EXAMPLE.breakdowns }).map((p) => `${p.reference}: ${p.reason}`)).toContain('Widget "odd" in the study page\'s panels: its rows give 1 label for 2 categories');
    const shapeless = [{ ...panels[0], metrics: [{ metric: 'kri0015', widgets: [{ type: 'table', id: 'bare' }] }] }];
    const [bare] = studyCards({ metrics: METRICS, inactive: [], visible: METRICS, breakdowns: EXAMPLE.breakdowns, panels: /** @type {any} */ (shapeless) });
    expect(bare.problem?.reason, 'a table without rows or columns, from code: its placeholder, not an error').toBe('it has no table configuration');
  });

  it('52.10: a table naming a section the metric has no breakdown for shows a placeholder naming it, which the notice lists; an unpublished byRow is not a problem (#52)', () => {
    const table = { ...SPEC, id: 'custom', columns: [...SPEC.columns.slice(0, 2), { label: 'Odd', total: { section: 'Numerator:nothing_here', category: 'Y' }, byRow: 'Numerator:not_yet' }] };
    const panels = [{ id: 'deaths', title: 'Deaths', layout: 'stacked', metrics: [{ metric: 'kri0015', widgets: [table] }] }];
    const [card] = studyCards({ metrics: METRICS, inactive: [], visible: METRICS, breakdowns: EXAMPLE.breakdowns, panels });
    expect(card.def).toBeNull();
    expect(card.problem?.reference).toBe('Breakdown "Numerator:nothing_here" for the card "Premature deaths summary"');
    const listed = configProblems(METRICS, { panels, breakdowns: EXAMPLE.breakdowns }).map((p) => p.reference);
    expect(listed).toContain('Breakdown "Numerator:nothing_here" in the study page\'s panels');
    expect(listed.some((r) => r.includes('not_yet'))).toBe(false);
    const fine = studyCards({ metrics: METRICS, inactive: [], visible: METRICS, breakdowns: EXAMPLE.breakdowns, panels: [{ ...panels[0], metrics: [{ metric: 'kri0015', widgets: [SPEC] }] }] });
    expect([fine[0].problem, fine[0].def?.name, fine[0].config.table]).toEqual([null, 'summary-table', TABLE]);
  });
});
