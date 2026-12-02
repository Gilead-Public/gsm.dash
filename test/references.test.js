import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/widgets/index.js';
import { configProblems, noticeHtml, problemHtml, problemText, resolveView, retiredInputs } from '../src/app/references.js';
import { studyCards } from '../src/app/study-cards.js';

const metric = (id, extra = {}) => ({ MetricID: `Analysis_${id}`, ID: id, Abbreviation: id.toUpperCase(), GroupLevel: 'Site', ...extra });
const NONE = { breakdowns: {}, panels: [], detailTabs: [] };
const panelOf = (...metrics) => ({ metrics: metrics.map((m) => ({ metric: m })) });

afterEach(() => vi.restoreAllMocks());

describe('references that fail visibly (#12)', () => {
  it('names the widget, the metric and the reason, and warns once however often the page renders', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const m = metric('kri0007');
    for (let i = 0; i < 3; i++) {
      expect(resolveView('distributon-bar', m)).toEqual({
        def: null,
        problem: { reference: 'Widget "distributon-bar" for KRI0007 (Analysis_kri0007)', reason: 'it is not a registered widget' },
      });
    }
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('[gsm.dash] Widget "distributon-bar" for KRI0007 (Analysis_kri0007): it is not a registered widget.');
    expect(resolveView('kri-summary', m)).toMatchObject({ problem: null });
  });

  it('12.01: lists configuration that no card can show: unknown metric IDs, in the breakdowns and the panels, and options for unknown widgets (#12)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const catalog = [metric('kri0012'), metric('kri0007', { WidgetConfigs: { 'distributon-bar': {}, 'distribution-bar': {} } })];
    const problems = configProblems(catalog, {
      ...NONE,
      breakdowns: { kri0012: {}, kri9999: {} },
      panels: [panelOf('kri0012'), panelOf('kri0O12', 'kri0012')],
      detailTabs: [{ widget: 'viz-bar' }, { widget: 'viz-scater' }],
    });
    expect(problems.map(problemText)).toEqual([
      'Metric "kri9999" in the breakdown configuration: it is not in the metric catalog.',
      'Metric "kri0O12" in the study page\'s panels: it is not in the metric catalog.',
      'Widget "distributon-bar" in the view options of KRI0007 (Analysis_kri0007): it is not a registered widget.',
      'Widget "viz-scater" in the drill-in tabs: it is not a registered widget.',
    ]);
    expect(configProblems([metric('kri0012')], { ...NONE, breakdowns: { kri0012: {} }, panels: [panelOf('kri0012')], detailTabs: [{ widget: 'viz-bar' }] })).toEqual([]);
  });

  it('12.01: lists the catalog inputs the tile pager used: extra views, and a widget or view options naming a retired view (#12)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const catalog = [
      metric('kri0015', { Widget: 'distribution-bar', Widgets: ['link-out', 'flag-dist'], WidgetConfigs: { 'link-out': { label: 'mortality report' } } }),
      metric('kri0006', { Widget: 'scalar-tile', WidgetConfigs: { 'flag-dist': {}, 'bar-outliers': {}, 'trend-mini': {}, 'distribution-bar': {} } }),
      metric('kri0001', { Widgets: [] }),
    ];
    const reason = 'tile views are retired, and each card shows one widget.';
    const expected = [
      `Views "link-out", "flag-dist" in the catalog entry of KRI0015 (Analysis_kri0015): ${reason}`,
      `View options for "link-out" in the catalog entry of KRI0015 (Analysis_kri0015): ${reason}`,
      `Widget "scalar-tile" in the catalog entry of KRI0006 (Analysis_kri0006): ${reason}`,
      `View options for "flag-dist" in the catalog entry of KRI0006 (Analysis_kri0006): ${reason}`,
      `View options for "bar-outliers" in the catalog entry of KRI0006 (Analysis_kri0006): ${reason}`,
      `View options for "trend-mini" in the catalog entry of KRI0006 (Analysis_kri0006): ${reason}`,
    ];
    expect(retiredInputs(catalog).map(problemText)).toEqual(expected);
    expect(configProblems(catalog, NONE).map(problemText)).toEqual(expected);
  });

  it('12.01: lists a catalog widget that is unknown or doesn\'t apply to its metric, whether or not the metric has a card (#12)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const catalog = [
      metric('kri0012', { Widget: 'distribution-bar' }),
      metric('ctq0002', { Widget: 'distributon-bar' }),
      metric('kri0007', { Widget: 'distribution-bar' }),
      metric('ctq0003', { Widget: '' }),
      metric('kri0006', { Widget: 'trend-mini' }),
    ];
    expect(configProblems(catalog, { ...NONE, breakdowns: { kri0012: {} } }).map(problemText)).toEqual([
      'Widget "distributon-bar" in the catalog entry of CTQ0002 (Analysis_ctq0002): it is not a registered widget.',
      'Widget "distribution-bar" in the catalog entry of KRI0007 (Analysis_kri0007): it has no breakdown configuration.',
      'Widget "" in the catalog entry of CTQ0003 (Analysis_ctq0003): it is not a registered widget.',
      'Widget "trend-mini" in the catalog entry of KRI0006 (Analysis_kri0006): tile views are retired, and each card shows one widget.',
    ]);
  });

  it('12.02: the shipped configuration, card list, page layout and drill-in tabs match the shipped catalog and widgets (#12)', async () => {
    const { generatePortfolio } = await import('../scripts/generate-example-data.mjs');
    const { metrics } = generatePortfolio().manifest;
    expect(configProblems(metrics, { page: 'https://example.org/dash/index.html' })).toEqual([]);
    const active = metrics.filter((m) => m.Active !== false);
    const cards = studyCards({ metrics: active, inactive: metrics.filter((m) => m.Active === false), visible: active });
    expect(cards.filter((c) => c.problem).map((c) => problemText(c.problem))).toEqual([]);
    expect(cards.every((c) => c.def)).toBe(true);
  });

  it('escapes what it shows, and shows no notice when nothing is wrong', () => {
    const problem = { reference: 'Widget "<b>x</b>"', reason: 'it is not a registered widget' };
    expect(problemHtml(problem)).toContain('Widget &quot;&lt;b&gt;x&lt;/b&gt;&quot;');
    expect(noticeHtml([])).toBe('');
    expect(noticeHtml([problem])).toMatch(/^<div class="config-notice" role="status"><b>Configuration problems<\/b><ul><li>/);
  });
});

describe('the study page\'s cards (#12, #32)', () => {
  const ie = metric('kri0014', { Abbreviation: 'IE', Metric: 'Eligibility' });
  const ae = metric('kri0001', { Abbreviation: 'AE', Metric: 'AE Reporting Rate' });
  const sae = metric('kri0002', { Abbreviation: 'SAE', Metric: 'SAE Reporting Rate' });
  const flags = { type: 'flag-status' };
  const breakdown = (id, title, section, more = {}) => ({ type: 'distribution', id, title, section, ...more });
  // One panel per metric entry: [metric, ...widgets].
  const panelsOf = (...entries) => entries.map(([m, ...widgets], i) => ({ id: `p${i}`, title: `P${i}`, layout: 'stacked', metrics: [{ metric: m, widgets }] }));
  const resolve = (panels, { metrics = [ie, ae, sae], inactive = [], visible = metrics } = {}) => studyCards({ metrics, inactive, visible, panels });
  const reasons = (cards) => cards.map((c) => (c.problem ? problemText(c.problem) : null));

  it('12.01: a widget whose metric is unknown or inactive, which doesn\'t apply to its metric, or which names an unknown section shows why, and warns (#12)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const cards = resolve(
      panelsOf(
        ['kri0O14', breakdown('a', 'Typo', 'Denominator:drv_eligibility_status')],
        ['kri0013', breakdown('b', 'Inactive', 'Denominator:drv_eligibility_status')],
        ['kri0001', breakdown('d', 'No breakdown', 'Denominator:drv_eligibility_status')],
        ['kri0014', breakdown('f', 'Misspelt section', 'Denominator:eligibilty_status')],
        ['kri0014', flags],
        ['kri0001', flags],
      ),
      { inactive: [metric('kri0013')] },
    );
    expect(reasons(cards)).toEqual([
      'Metric "kri0O14" for the card "Typo": it is not in the metric catalog.',
      'Metric "kri0013" for the card "Inactive": it is inactive.',
      'Widget "distribution-bar" for AE (Analysis_kri0001): it has no breakdown configuration.',
      'Breakdown "Denominator:eligibilty_status" for the card "Misspelt section": IE (Analysis_kri0014) has no such breakdown configured.',
      null,
      null,
    ]);
    expect(cards.map((c) => Boolean(c.def))).toEqual([false, false, false, false, true, true]);
    expect(warn.mock.calls.map(([text]) => text)).toEqual(reasons(cards).filter(Boolean).map((t) => `[gsm.dash] ${t}`));
  });

  it('52.09: a widget of a reserved type, or whose id is used twice, shows why in place of the widget, and the notice lists both (#52)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const panels = panelsOf(
      ['kri0014', flags, breakdown('status', 'Eligibility Status', 'Denominator:drv_eligibility_status'), { type: 'time-series', id: 'trend', title: 'Ineligibility over time' }],
      ['kri0001', flags, { type: 'time-series', id: 'summary' }],
      ['kri0014', breakdown('status', 'Status again', 'Denominator:drv_eligibility_status')],
    );
    const cards = resolve(panels);
    expect(cards.map((c) => [c.spec.id, Boolean(c.def), c.problem ? problemText(c.problem) : null])).toEqual([
      ['kri0014', true, null],
      ['status', false, 'Widget "status" for the card "Eligibility Status": its id is used more than once in the panel configuration.'],
      ['trend', false, 'Widget "trend" for the card "Ineligibility over time": widgets of type "time-series" are not available yet.'],
      ['kri0001', true, null],
      ['summary', false, 'Widget "summary" for the card "AE Reporting Rate": widgets of type "time-series" are not available yet.'],
      ['status', false, 'Widget "status" for the card "Status again": its id is used more than once in the panel configuration.'],
    ]);
    expect(configProblems([ie, ae, sae], { ...NONE, panels }).map(problemText)).toEqual([
      'Widget "status" in the study page\'s panels: its id is used more than once.',
      'Widget "trend" in the study page\'s panels: widgets of type "time-series" are not available yet.',
      'Widget "summary" in the study page\'s panels: widgets of type "time-series" are not available yet.',
    ]);
  });

  it('52.09: two flag-status widgets for one metric share an id however each names it, and the notice also lists a repeated panel id, an unknown breakdown and a breakdown on a metric without any (#52)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const panels = [
      { id: 'p', title: 'P', metrics: [{ metric: 'kri0014', widgets: [flags, breakdown('nope', 'Nope', 'Numerator:nope')] }] },
      { id: 'p', title: 'P again', metrics: [{ metric: 'Analysis_kri0014', widgets: [flags] }, { metric: 'kri0001', widgets: [breakdown('none', 'None', 'Numerator:x')] }] },
    ];
    const cards = resolve(panels);
    expect(cards.map((c) => [c.spec.id, c.spec.place, Boolean(c.def), c.problem ? problemText(c.problem) : null])).toEqual([
      ['kri0014', '0:0', false, 'Widget "kri0014" for the card "Eligibility": its id is used more than once in the panel configuration.'],
      ['nope', '0:0', false, 'Breakdown "Numerator:nope" for the card "Nope": IE (Analysis_kri0014) has no such breakdown configured.'],
      ['kri0014', '1:0', false, 'Widget "kri0014" for the card "Eligibility": its id is used more than once in the panel configuration.'],
      ['none', '1:1', false, 'Widget "distribution-bar" for AE (Analysis_kri0001): it has no breakdown configuration.'],
    ]);
    expect(configProblems([ie, ae, sae], { ...NONE, panels }).map(problemText)).toEqual([
      'Panel "p" in the study page\'s panels: its id is used more than once.',
      'Widget "kri0014" in the study page\'s panels: its id is used more than once.',
      'Breakdown "Numerator:nope" in the study page\'s panels: IE (Analysis_kri0014) has no such breakdown configured.',
      'Widget "none" in the study page\'s panels: AE (Analysis_kri0001) has no breakdown configuration.',
    ]);
  });

  it('52.09: a section the catalog entry defines through its older `WidgetConfig` is known to the widget, its placeholder check and the notice alike (#52)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const custom = metric('kri0014', { Abbreviation: 'IE', Metric: 'Eligibility', Widget: 'distribution-bar', WidgetConfig: { topN: 2, sections: { 'Numerator:custom_reason': { title: 'Custom reasons' } } } });
    const panels = panelsOf(['kri0014', breakdown('custom', 'Custom', 'Numerator:custom_reason'), breakdown('status', 'Status', 'Denominator:drv_eligibility_status')]);
    const cards = resolve(panels, { metrics: [custom] });
    expect(cards.map((c) => [c.spec.id, Boolean(c.def), c.problem, c.config])).toEqual([
      ['custom', true, null, { topN: 2, sections: { 'Numerator:custom_reason': { title: 'Custom reasons' } }, only: ['Numerator:custom_reason'] }],
      ['status', true, null, { topN: 2, sections: { 'Numerator:custom_reason': { title: 'Custom reasons' } }, only: ['Denominator:drv_eligibility_status'] }],
    ]);
    expect(configProblems([custom], { ...NONE, panels })).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    // Without the entry naming the widget, the older options aren't its own, and the section is unknown everywhere.
    const other = { ...custom, Widget: 'kri-summary' };
    expect(resolve(panels, { metrics: [other] }).map((c) => Boolean(c.def))).toEqual([false, true]);
    expect(configProblems([other], { ...NONE, panels }).map(problemText)).toEqual(['Breakdown "Numerator:custom_reason" in the study page\'s panels: IE (Analysis_kri0014) has no such breakdown configured.']);
  });

  it('12.01: the panel configuration declares a metric\'s widgets: a breakdown draws whatever widget the catalog entry names, or none (#12)', () => {
    const spec = panelsOf(['kri0014', breakdown('a', 'Eligibility Status', 'Denominator:drv_eligibility_status')]);
    for (const Widget of [undefined, 'kri-summary', 'distribution-bar']) {
      expect(reasons(resolve(spec, { metrics: [metric('kri0014', { Abbreviation: 'IE', Widget })] }))).toEqual([null]);
    }
  });

  it('10.10: a valid widget keeps its order and panel, takes its title, and passes exactly its section to the widget, with the metric\'s options and the categories it leaves out (#10)', () => {
    const deaths = metric('kri0015', { Abbreviation: 'DTH90', Metric: 'Early Deaths (90 days)', WidgetConfigs: { 'distribution-bar': { topN: 3 } } });
    const cards = resolve(
      [
        { id: 'first', title: 'First', layout: 'wide', metrics: [{ metric: 'kri0014', widgets: [flags, breakdown('one', 'Eligibility Status', 'Denominator:drv_eligibility_status', { bar: true })] }, { metric: 'kri0002', widgets: [flags] }] },
        { id: 'second', title: 'Second', layout: 'stacked', metrics: [{ metric: 'kri0015', widgets: [breakdown('four', 'Time Window', 'Numerator:drv_premature_death_status', { exclude: ['Premature Death (1-30 days)'] })] }] },
      ],
      { metrics: [ie, ae, sae, deaths] },
    );
    expect(cards.map((c) => [c.spec.id, c.spec.panel, c.title, c.def?.name, c.config, c.spec.bar ?? false])).toEqual([
      ['kri0014', 'first', 'Eligibility', 'kri-summary', undefined, false],
      ['one', 'first', 'Eligibility Status', 'distribution-bar', { only: ['Denominator:drv_eligibility_status'] }, true],
      ['kri0002', 'first', 'SAE Reporting Rate', 'kri-summary', undefined, false],
      ['four', 'second', 'Time Window', 'distribution-bar', { topN: 3, only: ['Numerator:drv_premature_death_status'], exclude: ['Premature Death (1-30 days)'] }, false],
    ]);
  });

  it('12.01: a widget whose metric isn\'t site-level shows why, rather than disappearing (#12)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const study = metric('ctq0001', { Abbreviation: 'SF', GroupLevel: 'Study' });
    const cards = resolve(panelsOf(['ctq0001', breakdown('a', 'Screening', 'Denominator:drv_study_disposition')]), { metrics: [study], visible: [] });
    expect(reasons(cards)).toEqual(['Metric "ctq0001" for the card "Screening": it is a Study-level metric, and the study page shows site-level metrics only.']);
  });

  it('32.03: a widget whose metric the portfolio hides is left out, and a metric configured as hidden by default is marked (#32)', () => {
    const hiddenSae = { ...sae, WidgetConfigs: { 'kri-summary': { hidden: true } } };
    const cards = resolve(panelsOf(['kri0001', flags], ['kri0002', flags], ['kri0014', flags, breakdown('ie', 'Eligibility Status', 'Denominator:drv_eligibility_status')]), { metrics: [ie, ae, hiddenSae], visible: [ae, hiddenSae] });
    expect(cards.map((c) => [c.spec.id, c.hidden])).toEqual([
      ['kri0001', false],
      ['kri0002', true],
    ]);
  });
});
