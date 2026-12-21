import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import '../src/widgets/index.js';
import { generatePortfolio, EXAMPLE_CONFIG } from '../scripts/generate-example-data.mjs';
import { buildSummary } from '../scripts/portfolio-summary.mjs';
import { buildStudyDocument, STUDY_DOCUMENT_SCHEMA_VERSION } from '../scripts/study-document.mjs';
import { buildPortfolioDocument, PORTFOLIO_DOCUMENT_SCHEMA_VERSION } from '../scripts/portfolio-document.mjs';
import { readStudyView } from '../scripts/study-view.mjs';
import { readPortfolioDocument, readStudyDocument } from '../src/react/document.js';
import { headerShare, shareValue, shareValueTip } from '../src/app/card-value.js';
import { configProblems } from '../src/app/references.js';
import { arrangePanels, studyCards } from '../src/app/study-cards.js';
import { buildDistributionModel, categoryShare } from '../src/data/distributions.js';
import { PortfolioStore } from '../src/data/store.js';
import { expectedShare } from './qual/category-share.js';
import { addSubjectMetric, BREAKDOWN, CATEGORY, PANEL, riskRows, SECTION, SHARE_COLUMN, SUBJECT_METRIC } from './lib/subject-metric.js';

const schema = (name) => JSON.parse(readFileSync(new URL(`../schemas/${name}.schema.json`, import.meta.url), 'utf8'));
const validator = (name, ...refs) => {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  for (const ref of refs) ajv.addSchema(schema(ref));
  return ajv.compile(schema(name));
};

let example;
let studyDoc;
beforeAll(() => {
  example = generatePortfolio();
  const byPath = new Map(example.snapshots.map((s) => [`studies/${s.StudyID}/${s.SnapshotDate}.json`, s]));
  const { panels, breakdowns } = readStudyView();
  const data = { manifest: example.manifest, read: (path) => byPath.get(path), panels, breakdowns };
  studyDoc = () => addSubjectMetric(structuredClone(buildStudyDocument(data, example.manifest.studies[0].StudyID)));
});

afterEach(() => vi.restoreAllMocks());

describe('subject-level metrics (#72)', () => {
  it('72.01: a study document and a portfolio document whose catalog has a subject-level metric are valid (#72)', () => {
    const study = studyDoc();
    const validateStudy = validator('study-document', 'study-snapshot', 'portfolio');
    expect(validateStudy(study), JSON.stringify(validateStudy.errors)).toBe(true);
    expect(readStudyDocument(JSON.stringify(study)), 'the report reads it').toMatchObject({ ok: true });

    const manifest = { ...example.manifest, metrics: [...example.manifest.metrics, { ...SUBJECT_METRIC }] };
    const portfolio = buildPortfolioDocument({ manifest, summary: example.summary, config: EXAMPLE_CONFIG });
    const validatePortfolio = validator('portfolio-document', 'portfolio', 'portfolio-summary');
    expect(validatePortfolio(portfolio), JSON.stringify(validatePortfolio.errors)).toBe(true);
    expect(readPortfolioDocument(JSON.stringify(portfolio)), 'the report reads it').toMatchObject({ ok: true });
    expect([STUDY_DOCUMENT_SCHEMA_VERSION, study.schemaVersion], 'the study document schema, one addition on from 3.4.0').toEqual(['3.5.0', '3.5.0']);
    expect([PORTFOLIO_DOCUMENT_SCHEMA_VERSION, portfolio.schemaVersion], 'the portfolio document schema, one addition on from 1.2.0').toEqual(['1.3.0', '1.3.0']);

    const other = structuredClone(study);
    other.metrics.at(-1).GroupLevel = 'Participant';
    expect(validateStudy(other), 'a level the contract does not name').toBe(false);
  });

  it('72.02: a snapshot with a subject-level results row or breakdown row is refused (#72)', () => {
    const validate = validator('study-snapshot');
    const snapshot = example.snapshots.find((s) => s.distributions?.length);
    expect(validate(snapshot), JSON.stringify(validate.errors)).toBe(true);
    const site = snapshot.results.find((r) => r.GroupLevel === 'Site');
    const withRow = (key, row) => ({ ...snapshot, [key]: [...snapshot[key], row] });
    for (const [key, row] of [['results', { ...site, GroupID: 'P-0001' }], ['distributions', riskRows(snapshot, true)[0]]]) {
      expect(validate(withRow(key, row)), `${key}: a site-level row`).toBe(true);
      expect(validate(withRow(key, { ...row, GroupLevel: 'Subject' })), `${key}: a subject-level row`).toBe(false);
    }
    const study = studyDoc();
    study.snapshots[0].results.push({ ...site, GroupID: 'P-0001', GroupLevel: 'Subject', StudyID: study.study.StudyID, SnapshotDate: study.snapshots[0].SnapshotDate });
    expect(readStudyDocument(JSON.stringify(study)), 'a study report whose snapshot has one').toMatchObject({ ok: false });
  });

  it('sums a category and its breakdown total over the sites before dividing, as the independent expectation does', () => {
    const snapshot = studyDoc().snapshots.at(-1);
    const rows = snapshot.distributions.filter((r) => r.MetricID === SUBJECT_METRIC.MetricID);
    const share = categoryShare(rows, SECTION, CATEGORY);
    expect(share).toEqual({ count: 87, total: 988, share: 87 / 988 });
    const want = expectedShare(snapshot.distributions, SUBJECT_METRIC.MetricID, SECTION, CATEGORY);
    expect([shareValue(share).rate, `${shareValue(share).n} / ${shareValue(share).N}`]).toEqual([want.percent, want.nd]);
    const sites = rows.filter((r) => r.GroupLevel === 'Site' && r.Category === CATEGORY);
    expect(share.share, 'not the mean of the sites\' shares').not.toBeCloseTo(sites.reduce((a, r) => a + r.Count / r.Total, 0) / sites.length, 3);
  });

  it('counts 0 for a category no site has, and gives no share without site rows or with a total of 0', () => {
    const rows = riskRows(example.snapshots[0], true);
    expect(categoryShare(rows, SECTION, 'Unknown Risk')).toEqual({ count: 0, total: 988, share: 0 });
    expect(categoryShare(rows, 'Numerator:pfs_status', CATEGORY)).toBeNull();
    expect(categoryShare(undefined, SECTION, CATEGORY)).toBeNull();
    expect(categoryShare(rows.filter((r) => r.GroupLevel !== 'Site'), SECTION, CATEGORY), 'study-level rows alone').toBeNull();
    const empty = rows.map((r) => ({ ...r, Count: 0, Total: 0 }));
    expect(categoryShare(empty, SECTION, CATEGORY), 'a total of 0').toBeNull();
    for (const [what, given, section] of /** @type {const} */ ([['a total of 0', empty, SECTION], ['study-level rows alone', rows.filter((r) => r.GroupLevel !== 'Site'), SECTION], ['another breakdown', rows, 'Numerator:pfs_status']])) {
      expect(expectedShare(given, SUBJECT_METRIC.MetricID, section, CATEGORY), `the independent expectation, ${what}`).toBeNull();
    }
    expect(expectedShare(rows, SUBJECT_METRIC.MetricID, SECTION, 'Unknown Risk'), 'the independent expectation, a category no site has').toMatchObject({ n: 0, N: 988, percent: '0.0%' });
    expect(shareValue(null)).toBeNull();
    expect(shareValueTip(null, PANEL.metrics[0].header, BREAKDOWN)).toBeNull();
  });

  it('divides by the breakdown\'s Total, not by the sum of its categories\' counts', () => {
    const snapshot = example.snapshots[0];
    const rows = riskRows(snapshot, true, { uncounted: 5 });
    const counted = rows.filter((r) => r.GroupLevel === 'Site').reduce((a, r) => a + r.Count, 0);
    expect(counted, 'the fixture: 15 participants no category counts').toBe(988);
    const share = categoryShare(rows, SECTION, CATEGORY);
    expect(share).toEqual({ count: 87, total: 1003, share: 87 / 1003 });
    const want = expectedShare(rows, SUBJECT_METRIC.MetricID, SECTION, CATEGORY);
    expect([shareValue(share).rate, `${shareValue(share).n} / ${shareValue(share).N}`]).toEqual([want.percent, want.nd]);
    expect(want.percent, 'another figure than over the counts').not.toBe(`${((100 * 87) / counted).toFixed(1)}%`);
  });

  it('counts the blank category as its null and "Not recorded" rows together, as the breakdown draws them, and names it as the breakdown does', () => {
    const row = (GroupID, Category, Count) => ({ GroupID, GroupLevel: 'Site', MetricID: SUBJECT_METRIC.MetricID, Source: 'Denominator', Variable: 'risk_level', Category, Count, Participants: Count, Total: 50, Percent: Count / 50 });
    const cases = {
      'null only': [row('A', null, 5), row('A', 'Low Risk', 45), row('B', null, 2), row('B', 'Low Risk', 48)],
      'the string only': [row('A', 'Not recorded', 3), row('A', 'Low Risk', 47), row('B', 'Low Risk', 50)],
      mixed: [row('A', null, 5), row('A', 'Low Risk', 45), row('B', 'Not recorded', 3), row('B', 'Low Risk', 47)],
    };
    const header = { section: SECTION, category: 'Not recorded' };
    for (const [what, rows] of Object.entries(cases)) {
      const want = expectedShare(rows, SUBJECT_METRIC.MetricID, SECTION, 'Not recorded');
      const share = categoryShare(rows, SECTION, 'Not recorded');
      expect([shareValue(share).rate, `${shareValue(share).n} / ${shareValue(share).N}`], what).toEqual([want.percent, want.nd]);
      const [section] = buildDistributionModel({ rows, metric: SUBJECT_METRIC, study: null, config: BREAKDOWN }).sections;
      const bar = section.bars.find((b) => b.kind === 'not-recorded');
      expect([bar.count, bar.percent], `${what}: the breakdown's own bar`).toEqual([share.count, share.share]);
    }
    expect(expectedShare(cases.mixed, SUBJECT_METRIC.MetricID, SECTION, 'Not recorded')).toMatchObject({ n: 8, N: 100, percent: '8.0%' });
    const share = categoryShare(cases.mixed, SECTION, 'Not recorded');
    expect(shareValueTip(share, header, BREAKDOWN)).toBe('<b>8.0%</b><br>8 · Not recorded<br>100 · PFS participants');
    const named = { sections: { [SECTION]: { ...BREAKDOWN.sections[SECTION], blank: 'Not assessed', labels: { 'Not recorded': 'unused' } } } };
    expect(shareValueTip(share, header, named), 'a configured blank label').toBe('<b>8.0%</b><br>8 · Not assessed<br>100 · PFS participants');
  });

  it('shows no share for a header whose breakdown the metric\'s options don\'t give, whatever rows the snapshot has', () => {
    const rows = riskRows(example.snapshots[0], true);
    const header = PANEL.metrics[0].header;
    expect(headerShare(rows, header, BREAKDOWN)).toEqual({ count: 87, total: 988, share: 87 / 988 });
    const status = rows.map((r) => ({ ...r, Source: 'Numerator', Variable: 'pfs_status' }));
    const other = { section: 'Numerator:pfs_status', category: CATEGORY };
    expect(categoryShare(status, other.section, other.category), 'the snapshot has rows for it').not.toBeNull();
    expect(headerShare(status, other, BREAKDOWN), 'the options don\'t give it').toBeNull();
    expect(headerShare(rows, header, null), 'no options at all').toBeNull();
    expect(headerShare(rows, { section: 'constructor', category: CATEGORY }, BREAKDOWN), 'only the options\' own sections count').toBeNull();
  });

  it('names what n and N count in the header\'s hover', () => {
    const share = { count: 87, total: 988, share: 87 / 988 };
    const header = PANEL.metrics[0].header;
    expect(shareValueTip(share, header, BREAKDOWN)).toBe('<b>8.8%</b><br>87 · Very High Risk<br>988 · PFS participants');
    expect(shareValueTip(share, header, { sections: { [SECTION]: { title: 'Risk', labels: { [CATEGORY]: 'VHR' } } } })).toBe('<b>8.8%</b><br>87 · VHR<br>988 · Risk, total');
    expect(shareValueTip(share, header, null)).toBe('<b>8.8%</b><br>87 · Very High Risk<br>988 · risk_level, total');
  });

  it('shows a subject-level metric by its breakdowns only, and says "Not available" where they have no rows', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const widgets = [
      PANEL.metrics[0].widgets[0],
      { type: 'flag-status' },
      { type: 'time-series', id: 'pfs-series', title: 'Over time' },
      { type: 'table', id: 'pfs-table', rows: { section: SECTION, categories: [CATEGORY] }, columns: [{ label: 'n' }] },
    ];
    const panels = [{ ...PANEL, metrics: [{ ...PANEL.metrics[0], widgets }] }];
    const metrics = [SUBJECT_METRIC];
    const cards = studyCards({ metrics, inactive: [], visible: metrics, panels, breakdowns: { end0002: BREAKDOWN } });
    expect(cards.map((c) => [c.spec.type, Boolean(c.def), c.problem?.reason ?? null])).toEqual([
      ['distribution', true, null],
      ...['flag-status', 'time-series', 'table'].map((type) => [type, false, 'it is a Subject-level metric, which the study page shows by its breakdowns only']),
    ]);
    expect(cards[0].config).toMatchObject({ only: [SECTION], empty: 'Not available' });
    const [item] = arrangePanels(cards, panels);
    expect(item.blocks[0].header).toEqual({ section: SECTION, category: CATEGORY });
    const site = { ...SUBJECT_METRIC, GroupLevel: 'Site' };
    const [plain] = studyCards({ metrics: [site], inactive: [], visible: [site], panels: [PANEL], breakdowns: { end0002: BREAKDOWN } });
    expect(plain.config.empty, 'a site-level metric keeps its own messages').toBeUndefined();
    const study = { ...SUBJECT_METRIC, GroupLevel: 'Study' };
    const [held] = studyCards({ metrics: [study], inactive: [], visible: [study], panels: [PANEL], breakdowns: { end0002: BREAKDOWN } });
    expect(held.problem?.reason).toBe('it is a Study-level metric, and the study page shows site-level metrics only');
  });

  it('lists a header that names a breakdown its metric has no configuration for', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const sources = (breakdowns, header = PANEL.metrics[0].header) => ({ breakdowns, panels: [{ ...PANEL, metrics: [{ ...PANEL.metrics[0], header }] }], detailTabs: [] });
    expect(configProblems([SUBJECT_METRIC], sources({ end0002: BREAKDOWN }))).toEqual([]);
    expect(configProblems([SUBJECT_METRIC], sources({ end0002: BREAKDOWN }, { section: 'Denominator:risk_band', category: CATEGORY }))).toEqual([
      { reference: 'Header breakdown "Denominator:risk_band" for "end0002" in the study page\'s panels', reason: 'PFS (Analysis_end0002) has no such breakdown configured' },
    ]);
    expect(configProblems([SUBJECT_METRIC], sources({})).map((p) => p.reference)).toContain('Header breakdown "Denominator:risk_level" for "end0002" in the study page\'s panels');
    const hidden = { breakdowns: { end0002: BREAKDOWN }, panels: [{ ...PANEL, metrics: [{ metric: 'end0002', widgets: [{ ...PANEL.metrics[0].widgets[0], hidden: true }] }] }], detailTabs: [] };
    expect(configProblems([SUBJECT_METRIC], hidden), 'a hidden breakdown of a subject-level metric').toEqual([]);
  });

  it('offers no portfolio column for a subject-level metric, and a study page still shows its panel', () => {
    const manifest = { ...example.manifest, metrics: [...example.manifest.metrics, { ...SUBJECT_METRIC }] };
    const summary = buildSummary(manifest, example.snapshots, example.summary.cycle);
    const store = new PortfolioStore({ manifest, snapshots: example.snapshots, summary, config: EXAMPLE_CONFIG });
    const ids = (list) => list.map((m) => m.MetricID);
    expect(ids(store.metrics)).toContain(SUBJECT_METRIC.MetricID);
    expect(ids(store.supportedMetrics())).not.toContain(SUBJECT_METRIC.MetricID);
    expect(ids(store.visibleMetrics())).not.toContain(SUBJECT_METRIC.MetricID);
    expect(ids(store.panelMetrics())).toEqual([...ids(store.visibleMetrics()), SUBJECT_METRIC.MetricID]);
    const withShare = buildPortfolioDocument({ manifest: { ...manifest, metrics: [...manifest.metrics, { ...SHARE_COLUMN }] }, summary, config: EXAMPLE_CONFIG });
    expect(readPortfolioDocument(JSON.stringify(withShare)), "the share's column as the wrapper writes it").toMatchObject({ ok: true });
    const doc = buildPortfolioDocument({ manifest, summary, config: EXAMPLE_CONFIG });
    doc.config = { ...doc.config, groups: [{ name: 'Endpoints', metrics: [SUBJECT_METRIC.MetricID] }] };
    expect(readPortfolioDocument(JSON.stringify(doc)), 'a configuration that asks for the column').toMatchObject({ ok: false });
  });
});
