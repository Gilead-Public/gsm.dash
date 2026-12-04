// @ts-check
// #52: the study page's panels follow a configuration, panel → metrics → widgets, whose default is gsm.roadmap#617's
// widget configuration. The expected default is written out in fixtures/tiles.js, and every value is recomputed here
// from the fixture's rows.
import { expectedView } from '../test/qual/distributions.js';
import { expect, readData, test } from './fixtures/app.js';
import { layout } from './fixtures/card-layout.js';
import { card, DEFAULT_CARDS, DEFAULT_PANELS, ROOM_FOR_EVERY_BAR, SHOWN, styleFromStart, TRACKER_CARDS, valueOf } from './fixtures/tiles.js';

/** The breakdown options every example study document carries (examples/study-view.yaml). */
const BREAKDOWNS = readData('study-view.json').breakdowns;
/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
const study = portfolio.studies[0];
const snapshot = readData(study.files[study.snapshots.at(-1)]);
/** @param {string} id @returns {any} */
const metricOf = (id) => portfolio.metrics.find((/** @type {any} */ m) => m.ID === id);
const pct = (/** @type {number} */ x) => `${(x * 100).toFixed(1)}%`;
const int = (/** @type {number} */ x) => x.toLocaleString('en-US');
const siteRows = (/** @type {string} */ id) => snapshot.results.filter((/** @type {any} */ r) => r.GroupLevel === 'Site' && r.MetricID === metricOf(id).MetricID);

/** The page's panels as drawn: id, title, classes, whether the header has a value, and each metric's block. */
const panelsShown = (/** @type {Page} */ page) =>
  page.locator('.tiles.cards > .card.panel').evaluateAll((els) =>
    els.map((p) => {
      const blocks = [...p.querySelectorAll(':scope > .tile-body > .panel-block')];
      const parts = (/** @type {Element} */ e) => [...e.querySelectorAll(':scope > .panel-part')].map((x) => x.getAttribute('data-card'));
      return {
        id: p.getAttribute('data-panel'),
        title: p.querySelector(':scope > .tile-head .name')?.textContent?.trim(),
        wide: p.classList.contains('wide'),
        headerValue: Boolean(p.querySelector(':scope > .tile-head .card-value')),
        metrics: blocks.length
          ? blocks.map((b) => ({ metric: b.getAttribute('data-metric-id'), name: b.querySelector(':scope > .part-head .name')?.textContent?.trim() ?? null, value: Boolean(b.querySelector(':scope > .part-head .card-value')), widgets: parts(b) }))
          : [{ metric: p.getAttribute('data-metric-id'), name: null, value: false, widgets: parts(/** @type {Element} */ (p.querySelector(':scope > .tile-body'))) }],
      };
    }),
  );

/** What the header or block heading should show for a metric: its pooled rate and n / N (#48). */
function expectedValue(/** @type {string} */ id) {
  const rows = siteRows(id);
  const n = rows.reduce((/** @type {number} */ a, /** @type {any} */ r) => a + r.Numerator, 0);
  const d = rows.reduce((/** @type {number} */ a, /** @type {any} */ r) => a + r.Denominator, 0);
  return metricOf(id).Display === 'per_28d'
    ? { big: ((n / d) * 28).toFixed(2), nd: `${int(n)} / ${(d / 28).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}` }
    : { big: pct(n / d), nd: `${int(n)} / ${int(d)}` };
}

/**
 * A metric's sites at each flag level that has any, as its flag bar's segments' hovers read: red is |flag| 2, amber
 * |flag| 1 and green 0, below expected when negative and above when positive; the rest have no flag.
 */
function expectedFlags(/** @type {string} */ id) {
  const rows = siteRows(id);
  const count = (/** @type {number} */ flag) => rows.filter((/** @type {any} */ r) => r.Flag === flag).length;
  const counts = /** @type {Array<[string, number]>} */ ([
    ['Red, below expected', count(-2)],
    ['Amber, below expected', count(-1)],
    ['Green', count(0)],
    ['Amber, above expected', count(1)],
    ['Red, above expected', count(2)],
  ]);
  const flagged = counts.reduce((a, [, k]) => a + k, 0);
  return [...counts, /** @type {[string, number]} */ (['No flag', rows.length - flagged])]
    .filter(([, k]) => k > 0)
    .map(([label, k]) => `${label} ${k} of ${rows.length} sites (${pct(k / rows.length)})`);
}

/** Each segment of a metric's flag bar, as its hover reads. @param {Page} page @param {string} id */
const flagsOf = (page, id) =>
  card(page, id).locator('.flag-bar [data-flag]').evaluateAll((els) => els.map((i) => (i.getAttribute('data-tip') ?? '').replace(/<br><span class="tip-muted">Click for every flag level<\/span>$/, '').replace(/<br>/g, ' ').replace(/<\/?b>/g, '')));

/** A breakdown's rows as a user reads them, from the fixture and configuration only (test/qual/distributions.js). */
function expectedRows(/** @type {(typeof TRACKER_CARDS)[number]} */ c) {
  const rows = snapshot.distributions.filter((/** @type {any} */ d) => d.MetricID === metricOf(c.metric).MetricID && `${d.Source}:${d.Variable}` === c.section && !(c.exclude ?? []).includes(d.Category));
  const [section] = expectedView(rows, /** @type {any} */ (BREAKDOWNS)[c.metric]);
  return section.bars
    .map((/** @type {any} */ b) => `${b.label} ${section.display === 'percent' ? `${pct(b.percent)} (${int(b.count)})` : int(b.count)}`);
}

const rowsOf = (/** @type {Page} */ page, /** @type {string} */ id) =>
  card(page, id)
    .locator('.dist-row')
    .evaluateAll((rows) => rows.map((r) => `${r.querySelector('.lbl')?.textContent?.trim()} ${r.querySelector('.v')?.textContent?.replace(/\s+/g, ' ').trim()}`));

test('52.01: by default the study page shows the configured panels in order, each with its metrics and each metric\'s widgets in order, its hidden breakdowns when Optional breakdowns shows them (#52)', async ({ app, page }) => {
  const shown = new Set(DEFAULT_CARDS.map((c) => c.id));
  const want = (/** @type {boolean} */ all) =>
    DEFAULT_PANELS.map((p) => ({ id: p.id, title: p.title, wide: p.layout === 'wide', metrics: p.metrics.map((m) => ({ metric: metricOf(m.metric).MetricID, widgets: m.widgets.filter((w) => all || shown.has(w)) })) }));
  const panels = async () => (await panelsShown(page)).map((p) => ({ id: p.id, title: p.title, wide: p.wide, metrics: p.metrics.map((m) => ({ metric: m.metric, widgets: m.widgets })) }));
  await app.openStudy(study.StudyID, undefined, `#${SHOWN}`);
  expect(await panels(), 'Optional breakdowns shown').toEqual(want(true));
  await page.goto('about:blank');
  await app.openStudy(study.StudyID);
  expect(await panels(), 'by default').toEqual(want(false));
  const drawn = await page.locator('.panel-part').evaluateAll((els) => els.map((e) => [e.getAttribute('data-card'), e.querySelector(':scope > .part-body')?.getAttribute('data-state') ?? (e.querySelector('.flag-bar') ? 'ok' : null), e.querySelectorAll('.ref-problem').length]));
  expect(drawn.filter(([, state, problems]) => state !== 'ok' || problems), 'every widget draws').toEqual([]);
  await expect(page.locator('.config-notice'), 'no configuration notice').toHaveCount(0);
});

test('52.02: a panel with one metric shows its title, value and n / N in its header; a panel with several shows its title, and each metric\'s block its name, value and n / N above its widgets (#52)', async ({ app, page }) => {
  await app.openStudy(study.StudyID);
  const seen = await panelsShown(page);
  const shownByDefault = new Set(DEFAULT_CARDS.map((c) => c.id));
  for (const [i, p] of DEFAULT_PANELS.entries()) {
    const several = p.metrics.length > 1;
    expect([seen[i].headerValue, seen[i].metrics.map((m) => [m.name, m.value])], p.id).toEqual([!several, p.metrics.map((m) => (several ? [metricOf(m.metric).Metric, true] : [null, false]))]);
    for (const m of p.metrics) {
      const value = valueOf(page, /** @type {string} */ (m.widgets.find((w) => shownByDefault.has(w))));
      await expect(value, `${m.metric}: one value`).toHaveCount(1);
      const want = expectedValue(m.metric);
      expect([await value.locator('.big').innerText(), await value.locator('.card-nd').innerText()], `${m.metric}: value and n / N`).toEqual([want.big, want.nd]);
      const head = await value.evaluate((v) => /** @type {Element} */ (v.parentElement).getBoundingClientRect().bottom);
      const first = await card(page, /** @type {string} */ (m.widgets.find((w) => shownByDefault.has(w)))).evaluate((e) => e.getBoundingClientRect().top);
      expect(first, `${m.metric}: its widgets below its heading`).toBeGreaterThanOrEqual(head - 1);
    }
  }
});

test('52.03: in every panel, each flag bar\'s counts and shares and each breakdown\'s values equal independent computations from the fixture\'s rows (#52)', async ({ app, page }) => {
  await styleFromStart(page, ROOM_FOR_EVERY_BAR);
  await app.openStudy(study.StudyID, undefined, `#${SHOWN}`);
  for (const c of TRACKER_CARDS) {
    if (c.kind === 'table' || c.kind === 'series') continue;
    if (c.kind === 'kri') {
      expect(await flagsOf(page, c.id), `${c.id}: sites by flag`).toEqual(expectedFlags(c.metric));
    } else {
      expect(await rowsOf(page, c.id), `${c.id}: its rows`).toEqual(expectedRows(c));
    }
  }
});

test('52.04: a metric the portfolio hides has no block; a panel whose metrics are all hidden isn\'t shown; a panel of several metrics with one left still shows it under its own name (#52)', async ({ app, page }) => {
  const hide = (/** @type {string[]} */ ids) => `#${ids.map((id) => `hide=${metricOf(id).MetricID}`).join('&')}`;
  await app.openStudy(study.StudyID, undefined, hide(['kri0001', 'kri0005', 'kri0014']));
  const seen = await panelsShown(page);
  expect(seen.map((p) => p.id), 'eligibility, its one metric hidden, is gone').toEqual(DEFAULT_PANELS.map((p) => p.id).filter((id) => id !== 'eligibility'));
  const safety = seen.find((p) => p.id === 'safety');
  expect([safety?.headerValue, safety?.metrics], 'safety keeps SAE, named, with its value').toEqual([false, [{ metric: metricOf('kri0002').MetricID, name: metricOf('kri0002').Metric, value: true, widgets: ['kri0002'] }]]);
  for (const id of ['kri0001', 'kri0005', 'kri0014', 'eligibility-status', 'ie-criteria']) await expect(card(page, id), `${id} is not on the page`).toHaveCount(0);

  await page.goto('about:blank');
  await app.openStudy(study.StudyID, undefined, hide(['kri0001', 'kri0002', 'kri0005']));
  expect((await panelsShown(page)).map((p) => p.id), 'safety, all three hidden, is gone').toEqual(DEFAULT_PANELS.map((p) => p.id).filter((id) => id !== 'safety'));
});

test('52.05: each panel takes its configured layout: Side by side spans two columns, or one when the grid has one, and Stacked one; every card has one height and nothing is clipped (#52)', async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.openStudy(study.StudyID);
  const boxes = () => page.locator('.tiles.cards > .card.panel').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-panel'), width: e.getBoundingClientRect().width, height: Math.round(e.getBoundingClientRect().height) })));
  const gap = await page.locator('.tiles.cards').evaluate((g) => Number.parseFloat(getComputedStyle(g).columnGap));
  const at1440 = await boxes();
  const single = Math.min(...at1440.map((b) => b.width));
  for (const [i, p] of DEFAULT_PANELS.entries()) expect(Math.abs(at1440[i].width - (p.layout === 'wide' ? 2 * single + gap : single)), `${p.id}: ${p.layout}`).toBeLessThan(1);
  expect(new Set(at1440.map((b) => b.height)).size, 'one height').toBe(1);
  let seen = await layout(page);
  expect([seen.outside, seen.unseen], 'nothing clipped or unseen at 1440px').toEqual([[], []]);
  // Stacked: a one-metric panel's breakdowns one above another. Side by side: a panel of several puts its metrics side by
  // side (a one-metric panel's breakdowns in columns is 10.13's).
  const tops = (/** @type {string[]} */ ids) => Promise.all(ids.map((id) => card(page, id).evaluate((e) => Math.round(e.getBoundingClientRect().top))));
  const [status, criteria] = await tops(['eligibility-status', 'ie-criteria']);
  expect(criteria, 'eligibility: Stacked, its breakdowns one above another').toBeGreaterThan(status);
  const [ip, treatment] = await tops(['ip-status', 'treatment-disposition']);
  expect(ip, 'IP and treatment: one metric per column').toBe(treatment);

  await page.setViewportSize({ width: 600, height: 900 });
  const grid = await page.locator('.tiles.cards').evaluate((g) => g.getBoundingClientRect().width);
  await expect.poll(async () => [...new Set((await boxes()).map((b) => Math.round(b.width)))], 'one column: every panel the grid\'s width').toEqual([Math.round(grid)]);
  const [status1, criteria1] = await tops(['eligibility-status', 'ie-criteria']);
  expect(criteria1, 'one column: the breakdowns stack').toBeGreaterThan(status1);
  seen = await layout(page);
  expect([seen.outside, seen.unseen], 'nothing clipped or unseen in one column').toEqual([[], []]);
});

test('52.06: the default study page, light and dark, for visual comparison with this issue\'s Scope (visual comparison) (#52)', async ({ app, page, evidence }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const theme of ['light', 'dark']) {
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, `#theme=${theme}`);
    await evidence.shot(page, `${theme}, the default panels`);
  }
});

const FLAGS = { type: 'flag-status' };
/** Opens the study's report with `panels` in its document. */
const openWith = (/** @type {import('./fixtures/app.js').App} */ app, /** @type {any[]} */ panels) => app.openReport(study.StudyID, { document: (/** @type {any} */ doc) => void (doc.panels = panels) });

test('52.07: a study document\'s panels, with no built-in panels behind them: other panels, metrics and widgets render as the document gives them, with their values (#52)', async ({ app, page }) => {
  await styleFromStart(page, ROOM_FOR_EVERY_BAR);
  const criteria = { id: 'criteria-only', title: 'Criteria', metric: 'kri0014', section: 'Numerator:ietestcd' };
  const late = { id: 'late-deaths', title: 'Deaths after day 30', metric: 'kri0015', section: 'Numerator:drv_premature_death_status', exclude: ['Premature Death (1-30 days)'] };
  await openWith(app, [
    {
      id: 'mixed',
      title: 'Safety and eligibility',
      layout: 'wide',
      metrics: [
        { metric: 'kri0002', label: 'SAE', widgets: [FLAGS] },
        { metric: 'kri0014', label: 'Eligibility', widgets: [{ type: 'distribution', id: criteria.id, title: criteria.title, section: criteria.section }, FLAGS] },
      ],
    },
    { id: 'deaths', title: 'Late deaths', metrics: [{ metric: 'kri0015', widgets: [{ type: 'distribution', id: late.id, title: late.title, section: late.section, exclude: late.exclude }] }] },
  ]);
  await page.locator('.tiles.cards > .card.panel').first().waitFor();
  const name = (/** @type {string} */ id) => metricOf(id).Metric;
  const mid = (/** @type {string} */ id) => metricOf(id).MetricID;
  expect(await panelsShown(page)).toEqual([
    {
      id: 'mixed',
      title: 'Safety and eligibility',
      wide: true,
      headerValue: false,
      metrics: [
        { metric: mid('kri0002'), name: name('kri0002'), value: true, widgets: ['kri0002'] },
        { metric: mid('kri0014'), name: name('kri0014'), value: true, widgets: ['criteria-only', 'kri0014'] },
      ],
    },
    { id: 'deaths', title: 'Late deaths', wide: false, headerValue: true, metrics: [{ metric: mid('kri0015'), name: null, value: false, widgets: ['late-deaths'] }] },
  ]);
  for (const id of ['kri0002', 'kri0014']) {
    expect(await flagsOf(page, id), `${id}: sites by flag`).toEqual(expectedFlags(id));
  }
  expect(await rowsOf(page, criteria.id), 'the criteria').toEqual(expectedRows(/** @type {any} */ (criteria)));
  const lateRows = expectedRows(/** @type {any} */ (late));
  expect(lateRows.some((r) => r.startsWith('1–30 days')), 'the excluded category is left out of the expectation').toBe(false);
  expect(await rowsOf(page, late.id), 'late deaths, without the excluded category').toEqual(lateRows);
  const deaths = valueOf(page, late.id);
  expect([await deaths.locator('.big').innerText(), await deaths.locator('.card-nd').innerText()], 'the one-metric panel\'s header value').toEqual(Object.values(expectedValue('kri0015')));
  await expect(page.locator('.config-notice, .ref-problem'), 'nothing to report').toHaveCount(0);
});

test('52.07: breakdowns come from the document alone: a metric the example has none for draws from an entry keyed by its MetricID, with the catalog\'s options over it, and a metric whose entry the document leaves out shows why (#52)', async ({ app, page }) => {
  await styleFromStart(page, ROOM_FOR_EVERY_BAR);
  const section = 'Denominator:drv_study_disposition';
  const ae = metricOf('kri0001');
  const ie = metricOf('kri0014');
  const disposition = metricOf('kri0006');
  const breakdown = (/** @type {string} */ id, /** @type {string} */ title, /** @type {string} */ s) => ({ type: 'distribution', id, title, section: s });
  await app.openReport(study.StudyID, {
    document: (/** @type {any} */ doc) => {
      doc.breakdowns[ae.MetricID] = doc.breakdowns.kri0006;
      delete doc.breakdowns.kri0014;
      doc.metrics.find((/** @type {any} */ m) => m.ID === 'kri0001').WidgetConfigs = { 'distribution-bar': { sections: { [section]: { title: 'Disposition, from the catalog', of: 'enrolled' } } } };
      const latest = doc.snapshots.find((/** @type {any} */ x) => x.distributions?.length);
      latest.distributions.push(...latest.distributions.filter((/** @type {any} */ r) => r.MetricID === disposition.MetricID).map((/** @type {any} */ r) => ({ ...r, MetricID: ae.MetricID })));
      doc.panels = [
        { id: 'ae', title: 'AE', metrics: [{ metric: 'kri0001', widgets: [breakdown('ae-disposition', 'AE disposition', section)] }] },
        { id: 'disposition', title: 'Disposition', metrics: [{ metric: 'kri0006', widgets: [breakdown('study-disposition', 'Study disposition', section)] }] },
        { id: 'eligibility', title: 'Eligibility', metrics: [{ metric: 'kri0014', widgets: [breakdown('eligibility-status', 'Eligibility Status', 'Denominator:drv_eligibility_status')] }] },
      ];
    },
  });
  await card(page, 'ae-disposition').locator('.dist-sec').waitFor();
  expect(await rowsOf(page, 'study-disposition'), 'the copied entry\'s own metric draws').not.toEqual([]);
  expect(await rowsOf(page, 'ae-disposition'), 'the same rows as the metric whose entry and rows it copies').toEqual(await rowsOf(page, 'study-disposition'));
  expect(await card(page, 'ae-disposition').locator('.dist-sec .sub-h').textContent(), 'the catalog\'s title over the document\'s').toBe('Disposition, from the catalog');
  expect(await card(page, 'study-disposition').locator('.dist-sec .sub-h').textContent()).toBe(BREAKDOWNS.kri0006.sections[section].title);
  await expect(card(page, 'eligibility-status').locator('.ref-problem'), 'no built-in options behind the document').toContainText(`${ie.Abbreviation} (${ie.MetricID}): it has no breakdown configuration`);
  expect(await page.locator('.config-notice li').allInnerTexts(), 'the widget the panels request, not the catalog\'s, which selects nothing (#12)').toEqual([
    `Widget "eligibility-status" in the study page's panels: ${ie.Abbreviation} (${ie.MetricID}) has no breakdown configuration.`,
  ]);
});

test('52.08: a document without panels or without breakdowns, or with breakdowns not in the configuration\'s shape, is refused: the report shows its error state, naming the block, and no panel (#52)', async ({ app, page }) => {
  for (const [what, change, named] of /** @type {Array<[string, (doc: any) => void, string]>} */ ([
    ['no panels', (doc) => void delete doc.panels, "required property 'panels'"],
    ['no breakdowns', (doc) => void delete doc.breakdowns, "required property 'breakdowns'"],
    ['a section that names no source', (doc) => void (doc.breakdowns.kri0014.sections.drv_eligibility_status = { title: 'Status' }), '/breakdowns'],
    ['an unknown section field', (doc) => void (doc.breakdowns.kri0014.sections['Denominator:drv_eligibility_status'].colour = 'red'), '/breakdowns'],
  ])) {
    await page.goto('about:blank');
    await app.openReport(study.StudyID, { document: change });
    await expect(page.locator('.report-error'), what).toBeVisible();
    await expect(page.locator('.report-error'), `${what}: the error names the block`).toContainText(named);
    await expect(page.locator('.card.panel'), `${what}: no panel`).toHaveCount(0);
  }
});

test('52.09: a metric with breakdowns under both its ID and its MetricID shows why on each of its breakdowns, the notice lists it once, and the rest of the page draws (#52)', async ({ app, page }) => {
  const ie = metricOf('kri0014');
  await app.openReport(study.StudyID, { document: (/** @type {any} */ doc) => void (doc.breakdowns[ie.MetricID] = doc.breakdowns.kri0014) });
  await page.locator('.tiles.cards > .card.panel').first().waitFor();
  const twice = `Breakdowns of ${ie.Abbreviation} (${ie.MetricID})`;
  const why = `they are configured twice, as "kri0014" and "${ie.MetricID}"`;
  for (const id of ['eligibility-status', 'ie-criteria']) {
    const { title } = /** @type {{ title: string }} */ (TRACKER_CARDS.find((c) => c.id === id));
    await expect(card(page, id).locator('.ref-problem'), id).toContainText(`${twice} for the card "${title}": ${why}.`);
  }
  expect(await page.locator('.config-notice li').allInnerTexts()).toEqual([`${twice}: ${why}.`]);
  await expect(card(page, 'study-disposition').locator('.dist-sec').first(), 'another metric\'s breakdown').toBeVisible();
});

test('52.11: a hidden breakdown isn\'t on the page by default; with Optional breakdowns Shown it appears in its configured place, in any panel; its configuration problem is in the notice either way, and its placeholder shows only when shown (#52)', async ({ app, page }) => {
  const ie = metricOf('kri0014');
  const breakdown = (/** @type {string} */ id, /** @type {string} */ section, more = {}) => ({ type: 'distribution', id, title: id, section, ...more });
  const panels = [
    { id: 'eligibility', title: 'Eligibility', layout: 'wide', metrics: [{ metric: 'kri0014', widgets: [breakdown('status', 'Denominator:drv_eligibility_status', { hidden: true }), breakdown('criteria', 'Numerator:ietestcd'), breakdown('nope', 'Numerator:nope', { hidden: true })] }] },
    { id: 'safety', title: 'Safety', metrics: [{ metric: 'kri0001', widgets: [FLAGS] }, { metric: 'kri0015', widgets: [breakdown('window', 'Numerator:drv_premature_death_status', { hidden: true })] }] },
    { id: 'other', title: 'Other', metrics: [{ metric: 'kri0013', widgets: [breakdown('inactive', 'Numerator:x', { hidden: true }), breakdown('inactive-typo', 'Numerator:xx', { hidden: true })] }, { metric: 'qtl0001', widgets: [breakdown('study-level', 'Numerator:y', { hidden: true })] }] },
  ];
  const inactive = metricOf('kri0013');
  const studyLevel = metricOf('qtl0001');
  const notice = [
    `Breakdown "Numerator:nope" in the study page's panels: ${ie.Abbreviation} (${ie.MetricID}) has no such breakdown configured.`,
    `Widget "inactive" in the study page's panels: ${inactive.Abbreviation} (${inactive.MetricID}) is inactive.`,
    `Widget "inactive-typo" in the study page's panels: ${inactive.Abbreviation} (${inactive.MetricID}) is inactive.`,
    `Breakdown "Numerator:xx" in the study page's panels: ${inactive.Abbreviation} (${inactive.MetricID}) has no such breakdown configured.`,
    `Widget "study-level" in the study page's panels: ${studyLevel.Abbreviation} (${studyLevel.MetricID}) is a Study-level metric, and the study page shows site-level metrics only.`,
  ];
  const change = (/** @type {any} */ doc) => {
    doc.panels = panels;
    Object.assign(doc.breakdowns, { kri0013: { sections: { 'Numerator:x': {} } }, qtl0001: { sections: { 'Numerator:y': {} } } });
  };
  const parts = () => page.locator('.tiles.cards > .card.panel').evaluateAll((els) => els.map((e) => [e.getAttribute('data-panel'), [...e.querySelectorAll('.panel-part')].map((x) => x.getAttribute('data-card'))]));
  for (const [hash, want] of /** @type {Array<[string, any[]]>} */ ([
    ['', [['eligibility', ['criteria']], ['safety', ['kri0001']]]],
    [`#${SHOWN}`, [['eligibility', ['status', 'criteria', 'nope']], ['safety', ['kri0001', 'window']], ['other', ['inactive', 'inactive-typo', 'study-level']]]],
  ])) {
    const what = hash ? 'shown' : 'by default';
    await page.goto('about:blank');
    await app.openReport(study.StudyID, { document: change }, hash);
    await page.locator('.tiles.cards > .card.panel').first().waitFor();
    expect(await parts(), `${what}: each panel's parts in their configured places`).toEqual(want);
    expect(await page.locator('.config-notice li').allInnerTexts(), `${what}: the notice`).toEqual(notice);
    await expect(page.locator('.ref-problem'), `${what}: the placeholders`).toHaveCount(hash ? 4 : 0);
  }
  await expect(card(page, 'nope').locator('.ref-problem')).toContainText(`Breakdown "Numerator:nope" for the card "nope"`);
  await expect(card(page, 'status').locator('.dist-sec').first(), 'a hidden breakdown draws once shown').toBeVisible();
});

test('52.09: a hidden breakdown naming an unknown section is listed in the notice by default, and shows its placeholder once Optional breakdowns shows it (#52)', async ({ app, page }) => {
  const ie = metricOf('kri0014');
  const change = (/** @type {any} */ doc) => void doc.panels.find((/** @type {any} */ p) => p.id === 'eligibility').metrics[0].widgets.push({ type: 'distribution', id: 'typo', title: 'Typo', section: 'Numerator:ietestcdd', hidden: true });
  const listed = `Breakdown "Numerator:ietestcdd" in the study page's panels: ${ie.Abbreviation} (${ie.MetricID}) has no such breakdown configured.`;
  for (const hash of ['', `#${SHOWN}`]) {
    await page.goto('about:blank');
    await app.openReport(study.StudyID, { document: change }, hash);
    await page.locator('.tiles.cards > .card.panel').first().waitFor();
    expect(await page.locator('.config-notice li').allInnerTexts(), hash || 'by default').toEqual([listed]);
    await expect(card(page, 'typo').locator('.ref-problem'), hash || 'by default').toHaveCount(hash ? 1 : 0);
  }
  await expect(card(page, 'typo').locator('.ref-problem')).toContainText('Breakdown "Numerator:ietestcdd" for the card "Typo"');
});

test('52.08: a panels block that isn\'t in the configuration\'s shape is refused with the document: the report shows its error state and no panel (#52)', async ({ app, page }) => {
  for (const [what, panels] of /** @type {Array<[string, any]>} */ ([
    ['an unknown layout', [{ id: 'one', title: 'One', layout: 'bars', metrics: [{ metric: 'kri0014', widgets: [FLAGS] }] }]],
    ['a breakdown without a section', [{ id: 'one', title: 'One', metrics: [{ metric: 'kri0014', widgets: [{ type: 'distribution', id: 'x', title: 'X' }] }] }]],
    ['an empty list', []],
    ['a hidden that is not a boolean', [{ id: 'one', title: 'One', metrics: [{ metric: 'kri0014', widgets: [{ type: 'distribution', id: 'x', title: 'X', section: 'Denominator:drv_eligibility_status', hidden: 'false' }] }] }]],
  ])) {
    await page.goto('about:blank');
    await openWith(app, panels);
    await expect(page.locator('.report-error'), what).toBeVisible();
    await expect(page.locator('.report-error'), `${what}: the error names the block`).toContainText('/panels');
    await expect(page.locator('.card.panel'), `${what}: no panel`).toHaveCount(0);
  }
});

test('52.09: a well-formed panels block naming an unknown metric, an unknown breakdown, a repeated widget id or a repeated panel id opens: each such widget shows a placeholder naming the reference, the notice lists every one, each panel keeps its own widgets, and every other widget draws (#52)', async ({ app, page }) => {
  const status = { type: 'distribution', title: 'Status', section: 'Denominator:drv_eligibility_status' };
  const ie = metricOf('kri0014');
  await app.openReport(
    study.StudyID,
    {
      document: (/** @type {any} */ doc) =>
        void (doc.panels = [
          { id: 'unknown', title: 'Unknown metric', metrics: [{ metric: 'kri9999', widgets: [FLAGS, { ...status, id: 'lost' }] }] },
          {
            id: 'mixed',
            title: 'Eligibility',
            metrics: [
              {
                metric: 'kri0014',
                widgets: [FLAGS, { ...status, id: 'good' }, { type: 'distribution', id: 'nope', title: 'No such breakdown', section: 'Numerator:nope' }, { type: 'time-series', id: 'trend', title: 'Over time' }, { ...status, id: 'twice' }, { ...status, id: 'twice', title: 'Status again' }],
              },
            ],
          },
          // Two panels with one id, the second repeating the first's metric: each keeps its own widgets.
          { id: 'again', title: 'First', metrics: [{ metric: 'kri0002', widgets: [FLAGS] }, { metric: 'kri0015', widgets: [{ type: 'distribution', id: 'window', section: 'Numerator:drv_premature_death_status' }] }] },
          { id: 'again', title: 'Second', metrics: [{ metric: 'kri0015', widgets: [{ type: 'distribution', id: 'related', title: 'Relatedness', section: 'Numerator:drv_treatment_related_death' }] }] },
          // The same metric as `mixed`, named by its MetricID: a second flag-status widget for it.
          { id: 'alias', title: 'Alias', metrics: [{ metric: ie.MetricID, widgets: [FLAGS] }] },
        ]),
    },
    '#charts=on',
  );
  await page.locator('.tiles.cards > .card.panel').first().waitFor();
  const problems = await page.locator('.panel-part').evaluateAll((els) => els.map((e) => [e.getAttribute('data-card'), e.querySelector(':scope > .part-title')?.textContent?.trim() ?? null, e.querySelector('.ref-problem')?.textContent?.replace(/\s+/g, ' ').trim() ?? null]));
  const cant = (/** @type {string} */ text) => `Can't show this card. ${text}`;
  const twiceFlag = cant(`Widget "kri0014" for the card "${ie.Metric}": its id is used more than once in the panel configuration.`);
  expect(problems).toEqual([
    ['kri9999', 'kri9999', cant('Metric "kri9999" for the card "kri9999": it is not in the metric catalog.')],
    ['lost', 'Status', cant('Metric "kri9999" for the card "Status": it is not in the metric catalog.')],
    ['kri0014', ie.Metric, twiceFlag],
    ['good', null, null],
    ['nope', 'No such breakdown', cant(`Breakdown "Numerator:nope" for the card "No such breakdown": ${ie.Abbreviation} (${ie.MetricID}) has no such breakdown configured.`)],
    ['trend', null, null],
    ['twice', 'Status', cant('Widget "twice" for the card "Status": its id is used more than once in the panel configuration.')],
    ['twice', 'Status again', cant('Widget "twice" for the card "Status again": its id is used more than once in the panel configuration.')],
    ['kri0002', null, null],
    ['window', null, null],
    ['related', null, null],
    ['kri0014', ie.Metric, twiceFlag],
  ]);
  expect(await page.locator('.config-notice li').allInnerTexts(), 'the notice lists every kind').toEqual([
    'Metric "kri9999" in the study page\'s panels: it is not in the metric catalog.',
    'Panel "again" in the study page\'s panels: its id is used more than once.',
    'Widget "twice" in the study page\'s panels: its id is used more than once.',
    'Widget "kri0014" in the study page\'s panels: its id is used more than once.',
    `Breakdown "Numerator:nope" in the study page's panels: ${ie.Abbreviation} (${ie.MetricID}) has no such breakdown configured.`,
  ]);
  const seen = await panelsShown(page);
  expect(seen.filter((p) => p.id === 'again').map((p) => [p.title, p.metrics.map((m) => m.widgets)]), 'two panels with one id each keep their own widgets').toEqual([['First', [['kri0002'], ['window']]], ['Second', [['related']]]]);
  expect(await flagsOf(page, 'kri0002'), 'a valid flag bar draws').toEqual(expectedFlags('kri0002'));
  expect(await rowsOf(page, 'good'), 'the valid breakdown draws').toEqual(expectedRows(/** @type {any} */ ({ metric: 'kri0014', section: status.section })));
  expect(await rowsOf(page, 'window'), 'a breakdown without a title draws').toEqual(expectedRows(/** @type {any} */ ({ metric: 'kri0015', section: 'Numerator:drv_premature_death_status' })));
  const value = valueOf(page, 'good');
  expect([await value.locator('.big').innerText(), await value.locator('.card-nd').innerText()], 'the panel keeps its metric\'s value').toEqual(Object.values(expectedValue('kri0014')));
  await expect(page.locator('.card.panel[data-panel="unknown"] > .tile-head .card-value'), 'no value for the unknown metric').toHaveCount(0);
  // The metric with two flag-status widgets offers no Charts, so no click can open two drill-ins.
  const toggles = page.locator('[data-detail-metric]');
  expect(await toggles.evaluateAll((els) => els.map((e) => e.getAttribute('data-detail-metric'))), 'Charts only for the one valid flag-status widget').toEqual([metricOf('kri0002').MetricID]);
  await toggles.first().click();
  await expect(page.locator('.tiles.cards > .detail'), 'one drill-in').toHaveCount(1);
});

test('52.09: a panel that lists one metric twice keeps each entry\'s widgets and links, also after Show more reveals a metric hidden by default ahead of them (#52)', async ({ app, page }) => {
  const [ae, deaths] = [metricOf('kri0001'), metricOf('kri0015')];
  await app.openReport(study.StudyID, {
    document: (/** @type {any} */ doc) => {
      const m = doc.metrics.find((/** @type {any} */ x) => x.ID === 'kri0001');
      m.WidgetConfigs = { ...m.WidgetConfigs, 'kri-summary': { hidden: true } };
      doc.panels = [
        {
          id: 'p',
          title: 'Repeats',
          metrics: [
            { metric: 'kri0001', label: 'AE', widgets: [FLAGS] },
            { metric: 'kri0015', label: 'By window', widgets: [{ type: 'distribution', id: 'window', section: 'Numerator:drv_premature_death_status' }] },
            { metric: 'kri0015', label: 'By relatedness', widgets: [{ type: 'distribution', id: 'related', section: 'Numerator:drv_treatment_related_death' }] },
          ],
        },
      ];
    },
  });
  await page.locator('.tiles.cards > .card.panel').first().waitFor();
  const blocks = () => page.locator('.card.panel[data-panel="p"] .panel-block').evaluateAll((els) => els.map((b) => [b.getAttribute('data-metric-id'), [...b.querySelectorAll('.panel-part')].map((x) => x.getAttribute('data-card'))]));
  const links = () => page.locator('.card.panel[data-panel="p"] > .tile-foot a.report-link').evaluateAll((els) => els.map((a) => a.textContent?.trim()));
  const twice = [[deaths.MetricID, ['window']], [deaths.MetricID, ['related']]];
  expect(deaths.ReportLink, 'the fixture gives the repeated metric a report link').toBeTruthy();
  expect([await blocks(), await links()], 'before: the hidden metric is out, each entry has its block and link').toEqual([twice, ['By window ↗', 'By relatedness ↗']]);
  await page.locator('[data-kri-expand]').click();
  await expect(card(page, 'kri0001').locator('.flag-bar')).toBeVisible();
  expect([await blocks(), await links()], 'after: three blocks in the configured order, and the same two links').toEqual([[[ae.MetricID, ['kri0001']], ...twice], ['By window ↗', 'By relatedness ↗']]);
  expect(await rowsOf(page, 'window')).toEqual(expectedRows(/** @type {any} */ ({ metric: 'kri0015', section: 'Numerator:drv_premature_death_status' })));
  expect(await rowsOf(page, 'related')).toEqual(expectedRows(/** @type {any} */ ({ metric: 'kri0015', section: 'Numerator:drv_treatment_related_death' })));
});
