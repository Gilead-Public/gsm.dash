// @ts-check
// The study time series (#17): ineligibility over time under Eligibility Status.
import { expect, readData, test } from './fixtures/app.js';
import { card } from './fixtures/tiles.js';
import { trackCharts } from './fixtures/charts.js';
import { expectedSeries } from '../test/qual/study-series.js';
/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
const study = portfolio.studies[0];
/** @param {string} id @returns {any} */
const metricOf = (id) => portfolio.metrics.find((/** @type {any} */ m) => m.ID === id);
const IE = metricOf('kri0014');
const SERIES = 'ineligibility-over-time';
/** @param {any} s */
const snapshotsOf = (s) => s.snapshots.map((/** @type {string} */ d) => readData(s.files[d]));
const pct = (/** @type {number} */ rate) => `${(rate * 100).toFixed(1)}%`;
const int = (/** @type {number} */ n) => n.toLocaleString('en-US');

/**
 * What the drawn chart plots: its study line's points, read from the Chart.js instance gsm.viz leaves on the canvas.
 * @param {Page} page
 * @param {string} id
 */
const plotted = (page, id) =>
  card(page, id)
    .locator('canvas')
    .evaluate((c) => {
      const chart = /** @type {any} */ (c).chart;
      const line = chart.data.datasets.find((/** @type {any} */ d) => d.purpose === 'highlight');
      return line.data.map((/** @type {any} */ p) => [p.x, p.y]);
    });

/**
 * The accessible table's rows: snapshot, numerator, denominator, rate.
 * @param {Page} page
 * @param {string} id
 */
const tableRows = (page, id) =>
  card(page, id)
    .locator('table.sr-only tbody tr')
    .evaluateAll((rows) => rows.map((r) => [...r.children].map((c) => c.textContent?.trim() ?? '')));

/**
 * The expected table: every snapshot with its pooled counts, and the rate or "—".
 * @param {ReturnType<typeof expectedSeries>} series
 */
const expectedTable = (series) =>
  series.map((r) => [r.SnapshotDate, r.Numerator === null ? '—' : int(r.Numerator), r.Denominator === null ? '—' : int(r.Denominator), r.Metric === null ? '—' : pct(r.Metric)]);

test('17.01: the chart plots the study rate at every snapshot, equal to an independent recount of the site results, and its table lists the same (#17)', async ({ app, page }) => {
  for (const s of portfolio.studies.slice(0, 2)) {
    await page.goto('about:blank');
    await app.openStudy(s.StudyID);
    await card(page, SERIES).locator('canvas').waitFor();
    const want = expectedSeries(snapshotsOf(s), s.StudyID, IE.MetricID);
    expect(want.length, `${s.StudyID}: several snapshots`).toBeGreaterThan(1);
    expect(want.every((r) => r.Metric !== null), `${s.StudyID}: a rate at every snapshot`).toBe(true);
    const points = await plotted(page, SERIES);
    expect(points.map(([x]) => x), `${s.StudyID}: every snapshot, in order`).toEqual(want.map((r) => r.SnapshotDate));
    points.forEach(([, y], i) => expect(y, `${s.StudyID} ${want[i].SnapshotDate}`).toBeCloseTo(/** @type {number} */ (want[i].Metric), 12));
    expect(await tableRows(page, SERIES), `${s.StudyID}: the accessible table`).toEqual(expectedTable(want));
  }
});

test('17.03: no usable rate shows a note and no chart; a single snapshot shows a note with its value; a snapshot without results keeps its date, with "—" in the table; a missing or exposure metric shows the placeholder of #12 (#17)', async ({ app, page }) => {
  const zeroDenominators = (/** @type {any} */ doc) => {
    for (const snap of doc.snapshots) for (const r of snap.results) if (r.MetricID === IE.MetricID && r.GroupLevel === 'Site') r.Denominator = 0;
  };
  await app.openReport(study.StudyID, { document: zeroDenominators });
  await expect(card(page, SERIES).locator('.ts-note'), 'no usable rate').toHaveText('No rate is available yet.');
  await expect(card(page, SERIES).locator('canvas')).toHaveCount(0);
  expect((await tableRows(page, SERIES)).every((r) => r[3] === '—'), 'the table gives no rate').toBe(true);

  const last = study.snapshots.at(-1);
  await page.goto('about:blank');
  await app.openReport(study.StudyID, {
    document: (/** @type {any} */ doc) => {
      doc.snapshots = doc.snapshots.filter((/** @type {any} */ s) => s.SnapshotDate === last);
      doc.study.snapshots = [last];
    },
  });
  const [only] = expectedSeries([readData(study.files[last])], study.StudyID, IE.MetricID);
  await expect(card(page, SERIES).locator('.ts-note'), 'one snapshot').toHaveText(`One snapshot so far, ${last}: ${pct(/** @type {number} */ (only.Metric))} (${int(/** @type {number} */ (only.Numerator))} / ${int(/** @type {number} */ (only.Denominator))}).`);
  await expect(card(page, SERIES).locator('canvas')).toHaveCount(0);

  const gap = study.snapshots[1];
  await page.goto('about:blank');
  await app.openReport(study.StudyID, {
    document: (/** @type {any} */ doc) => {
      const snap = doc.snapshots.find((/** @type {any} */ s) => s.SnapshotDate === gap);
      snap.results = snap.results.filter((/** @type {any} */ r) => !(r.MetricID === IE.MetricID && r.GroupLevel === 'Site'));
    },
  });
  await card(page, SERIES).locator('canvas').waitFor();
  const rows = await tableRows(page, SERIES);
  expect(rows.map((r) => r[0]), 'every date stays').toEqual(study.snapshots);
  expect(rows.find((r) => r[0] === gap), 'the snapshot without results').toEqual([gap, '—', '—', '—']);

  const ae = metricOf('kri0001');
  await page.goto('about:blank');
  await app.openReport(study.StudyID, {
    document: (/** @type {any} */ doc) =>
      void doc.panels.push(
        { id: 'exposure', title: 'Exposure', metrics: [{ metric: 'kri0001', widgets: [{ type: 'time-series', id: 'ae-trend', title: 'AE rate over time' }] }] },
        { id: 'lost', title: 'Lost', metrics: [{ metric: 'kri9999', widgets: [{ type: 'time-series', id: 'lost-trend', title: 'Lost over time' }] }] },
      ),
  });
  await expect(card(page, 'ae-trend').locator('.ref-problem'), 'an exposure metric').toHaveText(`Can't show this card. Widget "study-timeseries" for ${ae.Abbreviation} (${ae.MetricID}): it is reported per 28 days of exposure, and this chart plots proportions.`);
  await expect(card(page, 'lost-trend').locator('.ref-problem'), 'a missing metric').toHaveText(`Can't show this card. Metric "kri9999" for the card "Lost over time": it is not in the metric catalog.`);
  await expect(page.locator('.panel-part canvas'), 'the default chart still draws').toHaveCount(1);
});

test('17.04: a second site-level proportion, strat0001, renders from configuration alone, its values equal to an independent recount (#17)', async ({ app, page }) => {
  const strat = metricOf('strat0001');
  expect(strat.GroupLevel).toBe('Site');
  await app.openReport(study.StudyID, {
    document: (/** @type {any} */ doc) =>
      void doc.panels.push({ id: 'stratification', title: 'Stratification', metrics: [{ metric: 'strat0001', widgets: [{ type: 'time-series', id: 'strat-trend', title: 'Mis-stratification Over Time' }] }] }),
  });
  await card(page, 'strat-trend').locator('canvas').waitFor();
  const want = expectedSeries(snapshotsOf(study), study.StudyID, strat.MetricID);
  const points = await plotted(page, 'strat-trend');
  expect(points.map(([x]) => x)).toEqual(want.map((r) => r.SnapshotDate));
  points.forEach(([, y], i) => expect(y, want[i].SnapshotDate).toBeCloseTo(/** @type {number} */ (want[i].Metric), 12));
  await expect(card(page, 'strat-trend').locator('.sub-h')).toHaveText('Mis-stratification Over Time');
});

test('17.07: by default the chart sits in the Eligibility panel directly under Eligibility Status, one column wide, with I/E Criteria beside both, every snapshot plotted and no card taller than without it; at one column it follows Status (#17)', async ({ app, page }) => {
  const without = (/** @type {any} */ doc) => {
    for (const p of doc.panels) for (const m of p.metrics) m.widgets = m.widgets.filter((/** @type {any} */ w) => w.type !== 'time-series');
  };
  const heights = () => page.locator('.tiles.cards > .card').evaluateAll((els) => [...new Set(els.map((e) => /** @type {HTMLElement} */ (e).offsetHeight))]);
  // The default page first: a document override stays in place for later loads under the sub-path.
  await app.openStudy(study.StudyID);
  await card(page, SERIES).locator('canvas').waitFor();
  const box = async (/** @type {string} */ id) => /** @type {{ x: number, y: number, width: number, height: number }} */ (await card(page, id).boundingBox());
  const [status, chart, criteria] = [await box('eligibility-status'), await box(SERIES), await box('ie-criteria')];
  expect(await card(page, SERIES).evaluate((e) => e.closest('.card.panel')?.getAttribute('data-panel'))).toBe('eligibility');
  expect(chart.x, 'in Status\'s column').toBeCloseTo(status.x, 0);
  expect(chart.width, 'one column wide').toBeCloseTo(status.width, 0);
  expect(chart.y, 'directly under Status').toBeGreaterThanOrEqual(status.y + status.height - 1);
  expect(chart.y - (status.y + status.height), 'with only the grid gap between').toBeLessThan(24);
  expect(criteria.x, 'Criteria in the other column').toBeGreaterThan(status.x + status.width);
  expect(criteria.y, 'Criteria level with Status').toBeCloseTo(status.y, 0);
  const parts = /** @type {{ x: number, width: number }} */ (await page.locator('.card.panel[data-panel="eligibility"] > .panel-parts').boundingBox());
  expect(status.x, 'two columns filling the panel: Status from its left edge').toBeCloseTo(parts.x, 0);
  expect(criteria.x + criteria.width, 'and Criteria to its right edge').toBeCloseTo(parts.x + parts.width, 0);
  expect((await plotted(page, SERIES)).length, 'every snapshot').toBe(study.snapshots.length);
  const withChart = await heights();

  const size = /** @type {{ width: number, height: number }} */ (page.viewportSize());
  await page.setViewportSize({ width: 600, height: 1000 });
  await page.waitForTimeout(300);
  const order = await page.locator('.card.panel[data-panel="eligibility"] .panel-part').evaluateAll((els) => els.map((e) => [e.getAttribute('data-card'), Math.round(e.getBoundingClientRect().top)]));
  expect(order.map(([id]) => id), 'at one column').toEqual(['eligibility-status', SERIES, 'ie-criteria']);
  expect(order.map(([, top]) => top), 'stacked in that order').toEqual([...order.map(([, top]) => top)].sort((a, b) => Number(a) - Number(b)));

  await page.setViewportSize(size);
  await page.goto('about:blank');
  await app.openReport(study.StudyID, { document: without });
  await page.locator('.tiles.cards > .card.panel').first().waitFor();
  await expect(card(page, SERIES)).toHaveCount(0);
  expect(withChart, 'no card taller than without the chart').toEqual(await heights());
});

test('17.07: a chart that isn\'t between two breakdowns of a Side by side panel takes a row across it: another widget after the chart, a second chart, or flag status and a summary table either side; no parts overlap (#17)', async ({ app, page }) => {
  const extra = { type: 'distribution', id: 'ie-criteria-again', title: 'Criteria again', section: 'Numerator:ietestcd' };
  const second = { type: 'time-series', id: 'second-trend', title: 'Again over time' };
  const widgetsOf = (/** @type {any} */ doc, /** @type {string} */ id) => doc.panels.find((/** @type {any} */ p) => p.id === id).metrics[0].widgets;
  for (const [what, panel, chart, change] of /** @type {Array<[string, string, string, (doc: any) => void]>} */ ([
    ['a breakdown after the chart', 'eligibility', SERIES, (doc) => void widgetsOf(doc, 'eligibility').push(extra)],
    ['a second chart', 'eligibility', SERIES, (doc) => void widgetsOf(doc, 'eligibility').splice(2, 0, second)],
    [
      'flag status, the chart, a summary table',
      'premature-deaths',
      'deaths-trend',
      (doc) => {
        const deaths = doc.panels.find((/** @type {any} */ p) => p.id === 'premature-deaths');
        const table = widgetsOf(doc, 'premature-deaths').find((/** @type {any} */ w) => w.type === 'table');
        deaths.layout = 'wide';
        deaths.metrics[0].widgets = [{ type: 'flag-status' }, { type: 'time-series', id: 'deaths-trend', title: 'Deaths over time' }, table];
      },
    ],
  ])) {
    await page.goto('about:blank');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await app.openReport(study.StudyID, { document: change });
    await card(page, chart).locator('canvas').waitFor();
    const seen = await page.locator(`.card.panel[data-panel="${panel}"] > .panel-parts`).evaluate((el) => ({
      box: el.getBoundingClientRect().toJSON(),
      parts: [...el.children].map((c) => ({ id: c.getAttribute('data-card'), kind: c.className, box: c.getBoundingClientRect().toJSON() })),
    }));
    for (const [i, a] of seen.parts.entries()) {
      for (const b of seen.parts.slice(i + 1)) {
        const apart = a.box.right <= b.box.left + 0.5 || b.box.right <= a.box.left + 0.5 || a.box.bottom <= b.box.top + 0.5 || b.box.bottom <= a.box.top + 0.5;
        expect(apart, `${what}: ${a.id} and ${b.id} apart`).toBe(true);
      }
      if (/series/.test(a.kind)) expect([a.box.left, a.box.right], `${what}: ${a.id} spans the panel`).toEqual([seen.box.left, seen.box.right]);
    }
    if (panel === 'premature-deaths') {
      expect(seen.parts.map((p) => [p.id, p.box.left, p.box.right]), `${what}: each part a row across the panel`).toEqual(seen.parts.map((p) => [p.id, seen.box.left, seen.box.right]));
      expect(seen.parts.map((p) => p.box.top), `${what}: in configured order`).toEqual([...seen.parts.map((p) => p.box.top)].sort((x, y) => x - y));
    }
  }
});

/** @param {Page} page @param {string} id */
const chartHeight = (page, id) => card(page, id).locator('.viz').evaluate((e) => Math.round(e.getBoundingClientRect().height));

test('17.07: under Stacked and Bars the chart follows Eligibility Status in one column, and under Separate it is a card of its own after it, 190px tall where it has a column to itself and 240px Side by side (#17)', async ({ app, page }) => {
  await app.openStudy(study.StudyID);
  await card(page, SERIES).locator('canvas').waitFor();
  expect(await chartHeight(page, SERIES), 'Side by side').toBe(240);
  for (const layout of ['stacked', 'bars']) {
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, `#eligibility=${layout}`);
    await card(page, SERIES).locator('canvas').waitFor();
    const parts = await page.locator('.card.panel[data-panel="eligibility"] .panel-part').evaluateAll((els) => els.map((e) => [e.getAttribute('data-card'), Math.round(e.getBoundingClientRect().top)]));
    expect(parts.map(([id]) => id), layout).toEqual(['eligibility-status', SERIES, 'ie-criteria']);
    expect(parts.map(([, top]) => Number(top)), `${layout}: one under another`).toEqual(parts.map(([, top]) => Number(top)).sort((a, b) => a - b));
    expect(await chartHeight(page, SERIES), layout).toBe(190);
  }
  await page.goto('about:blank');
  await app.openStudy(study.StudyID, undefined, '#eligibility=separate');
  await card(page, SERIES).locator('canvas').waitFor();
  const cards = await page.locator('.tiles.cards > .card').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('.panel-part[data-card]')].map((p) => p.getAttribute('data-card')).join(',')));
  expect(cards.indexOf(SERIES), 'Separate: a card of its own after Eligibility Status').toBe(cards.indexOf('eligibility-status') + 1);
  expect(await chartHeight(page, SERIES), 'separate').toBe(190);
});

test('17.07: Full chart opens the chart at full width over the page with its data table; Tab moves between the close button and the chart; Escape, the close button or the backdrop close it, destroying its chart, and focus returns to the link (#17)', async ({ app, page }) => {
  await page.addInitScript(trackCharts);
  await app.openStudy(study.StudyID);
  await card(page, SERIES).locator('canvas').waitFor();
  const live = () => page.evaluate(() => /** @type {any} */ (window).__liveCharts());
  expect(await live(), 'the inline chart').toBe(1);
  const link = card(page, SERIES).locator('.ts-expand');
  await expect(link).toHaveText('Full chart ↗');
  const dialog = page.locator('.chart-dialog[role="dialog"][aria-modal="true"]');
  const focused = () => page.evaluate(() => document.activeElement?.className ?? '');
  const want = expectedTable(expectedSeries(snapshotsOf(study), study.StudyID, IE.MetricID));
  for (const how of ['Escape', 'close button', 'backdrop']) {
    await link.click();
    await expect(dialog, how).toBeVisible();
    await expect(dialog.locator('#chart-dialog-title')).toHaveText('Ineligibility Over Time');
    await dialog.locator('canvas').waitFor();
    expect(await live(), `${how}: the full chart is live`).toBe(2);
    const points = await dialog.locator('canvas').evaluate((c) => /** @type {any} */ (c).chart.data.datasets.find((/** @type {any} */ d) => d.purpose === 'highlight').data.length);
    expect(points, 'every snapshot').toBe(study.snapshots.length);
    expect(await dialog.locator('table.sr-only tbody tr').evaluateAll((rows) => rows.map((r) => [...r.children].map((c) => c.textContent?.trim() ?? ''))), 'its data table').toEqual(want);
    const [wide, narrow] = [await dialog.locator('.viz').boundingBox(), await card(page, SERIES).locator('.viz').boundingBox()];
    expect(/** @type {any} */ (wide).width, 'wider than the part').toBeGreaterThan(2 * /** @type {any} */ (narrow).width);
    expect(await focused(), 'focus in the dialog').toBe('chart-dialog-close');
    await page.keyboard.press('Tab');
    expect(await focused(), 'Tab: the chart and its data').toBe('chart-dialog-body');
    await page.keyboard.press('Tab');
    expect(await focused(), 'Tab again: back to the close button').toBe('chart-dialog-close');
    if (how === 'Escape') await page.keyboard.press('Escape');
    else if (how === 'close button') await dialog.locator('.chart-dialog-close').click();
    else await page.mouse.click(5, 5);
    await expect(page.locator('.chart-overlay'), how).toHaveCount(0);
    expect(await focused(), `${how}: focus back on the link`).toBe('ts-expand');
    await expect.poll(live, `${how}: the full chart destroyed`).toBe(1);
  }
});

test('17.07: on a short screen the Full chart dialog fits the viewport, its chart shorter, and what doesn\'t fit scrolls by keyboard (#17)', async ({ app, page }) => {
  await app.openStudy(study.StudyID);
  await card(page, SERIES).locator('canvas').waitFor();
  const dialog = page.locator('.chart-dialog');
  // [viewport height, the full chart's height (420px less on a short screen, 160px at least), whether the dialog overflows]
  for (const [height, chartTall, overflows] of /** @type {Array<[number, number, boolean]>} */ ([[480, 280, false], [360, 160, false], [220, 160, true]])) {
    await page.setViewportSize({ width: 1000, height });
    await card(page, SERIES).locator('.ts-expand').click();
    await dialog.locator('canvas').waitFor();
    expect(await dialog.locator('.viz').evaluate((e) => Math.round(e.getBoundingClientRect().height)), `${height}px: the chart's height`).toBe(chartTall);
    const box = /** @type {{ y: number, height: number }} */ (await dialog.boundingBox());
    expect(box.y, `${height}px: the dialog's top on screen`).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, `${height}px: its bottom on screen`).toBeLessThanOrEqual(height);
    expect((await dialog.evaluate((d) => d.scrollHeight - d.clientHeight)) > 1, `${height}px: overflows`).toBe(overflows);
    if (overflows) {
      await page.keyboard.press('Tab');
      await page.keyboard.press('End');
      await expect.poll(() => dialog.evaluate((d) => Math.round(d.scrollHeight - d.clientHeight - d.scrollTop)), `${height}px: End scrolls to the bottom`).toBeLessThanOrEqual(1);
    }
    const chart = /** @type {{ y: number, height: number }} */ (await dialog.locator('.viz').boundingBox());
    expect(chart.y + chart.height, `${height}px: the chart's foot in view`).toBeLessThanOrEqual(box.y + box.height + 1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.chart-overlay')).toHaveCount(0);
  }
});

test('17.07: Full chart is offered only once the chart has drawn: a chart that can\'t draw keeps its placeholder and no link (#17)', async ({ app, page }) => {
  await page.addInitScript(() => {
    /** @type {any} */
    let api;
    Object.defineProperty(window, 'gsmViz', {
      configurable: true,
      get: () => api,
      set(value) {
        value.default.timeSeries = () => {
          throw new Error('cannot draw here');
        };
        api = value;
      },
    });
  });
  await app.openStudy(study.StudyID);
  await expect(card(page, SERIES).locator('.viz-placeholder'), 'the adapter\'s placeholder').toBeVisible();
  await expect(card(page, SERIES).locator('.ts-expand'), 'no Full chart link').toHaveCount(0);
  await expect(card(page, SERIES).locator('.sub-h'), 'the heading stays').toHaveText('Ineligibility Over Time');
});
