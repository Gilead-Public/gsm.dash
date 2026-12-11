// @ts-check
// The study time series (#17): ineligibility over time under Eligibility Status.
import { expect, readData, test } from './fixtures/app.js';
import { card } from './fixtures/tiles.js';
import { trackCharts } from './fixtures/charts.js';
import { chartTextFailures, contrastFailures } from './fixtures/contrast.js';
import { chooseAdmin } from './fixtures/controls.js';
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
 * The study line as Chart.js lays it out: each point's position and whether it is drawn, the axis's dates, and the plot
 * area's top and bottom.
 * @param {Page} page
 * @param {string} id
 */
const lineLayout = (page, id) =>
  card(page, id)
    .locator('canvas')
    .evaluate((c) => {
      const chart = /** @type {any} */ (c).chart;
      const line = chart.data.datasets.findIndex((/** @type {any} */ d) => d.purpose === 'highlight');
      return {
        points: chart.getDatasetMeta(line).data.map((/** @type {any} */ p) => ({ x: p.x, y: p.y, drawn: !p.skip })),
        segments: chart.getDatasetMeta(line).dataset.segments.map((/** @type {any} */ s) => [s.start, s.end]),
        dates: [...chart.data.labels],
        top: chart.chartArea.top,
        bottom: chart.chartArea.bottom,
      };
    });

/**
 * What the chart's hover shows with the pointer at (x, y) on its canvas, after it leaves the chart: its title and lines,
 * or null when nothing is hovered.
 * @param {Page} page
 * @param {string} id
 * @param {number} x
 * @param {number} y
 */
const hoverAt = async (page, id, x, y) => {
  const canvas = card(page, id).locator('canvas');
  const box = /** @type {{ x: number, y: number }} */ (await canvas.boundingBox());
  const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.mouse.move(0, 0);
  await frames();
  await page.mouse.move(box.x + x, box.y + y);
  await frames();
  return canvas.evaluate((c) => {
    const tip = /** @type {any} */ (c).chart.tooltip;
    return tip.getActiveElements().length ? [...tip.title, ...tip.body.flatMap((/** @type {any} */ b) => b.lines)] : null;
  });
};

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

test('17.03: no usable rate shows a note and no chart; a single snapshot shows a note with its value; a snapshot without results keeps its date, with "—" in the table; a missing or exposure metric shows its placeholder (#17)', async ({ app, page }) => {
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

test('17.07: by default the chart sits in the Eligibility panel directly under Eligibility Status, one column wide, with I/E Criteria beside both, as it does with a flag status anywhere in the panel, every snapshot plotted and no card taller than without it; at one column it follows Status (#17)', async ({ app, page }) => {
  const without = (/** @type {any} */ doc) => {
    for (const p of doc.panels) for (const m of p.metrics) m.widgets = m.widgets.filter((/** @type {any} */ w) => w.type !== 'time-series');
  };
  const heights = () => page.locator('.tiles.cards > .card').evaluateAll((els) => [...new Set(els.map((e) => /** @type {HTMLElement} */ (e).offsetHeight))]);
  // The default page first: a document override stays in place for later loads under the sub-path.
  await app.openStudy(study.StudyID);
  await card(page, SERIES).locator('canvas').waitFor();
  const box = async (/** @type {string} */ id) => /** @type {{ x: number, y: number, width: number, height: number }} */ (await card(page, id).boundingBox());
  const placed = async (/** @type {string} */ what) => {
    const [status, chart, criteria] = [await box('eligibility-status'), await box(SERIES), await box('ie-criteria')];
    expect(await card(page, SERIES).evaluate((e) => e.closest('.card.panel')?.getAttribute('data-panel')), what).toBe('eligibility');
    expect(chart.x, `${what}: in Status's column`).toBeCloseTo(status.x, 0);
    expect(chart.width, `${what}: one column wide`).toBeCloseTo(status.width, 0);
    expect(chart.y, `${what}: directly under Status`).toBeGreaterThanOrEqual(status.y + status.height - 1);
    expect(chart.y - (status.y + status.height), `${what}: with only the grid gap between`).toBeLessThan(24);
    expect(criteria.x, `${what}: Criteria in the other column`).toBeGreaterThan(status.x + status.width);
    expect(criteria.y, `${what}: Criteria level with Status`).toBeCloseTo(status.y, 0);
    const parts = /** @type {{ x: number, width: number }} */ (await page.locator('.card.panel[data-panel="eligibility"] > .panel-parts').boundingBox());
    expect(status.x, `${what}: two columns filling the panel, Status from its left edge`).toBeCloseTo(parts.x, 0);
    expect(criteria.x + criteria.width, `${what}: and Criteria to its right edge`).toBeCloseTo(parts.x + parts.width, 0);
  };
  await placed('by default');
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

  // A flag status shows its value in the card's head, so it leaves the panel's parts where they were.
  for (const at of [0, 1, 2, 3]) {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.goto('about:blank');
    await app.openReport(study.StudyID, { document: (/** @type {any} */ doc) => void doc.panels.find((/** @type {any} */ p) => p.id === 'eligibility').metrics[0].widgets.splice(at, 0, { type: 'flag-status' }) });
    await card(page, SERIES).locator('canvas').waitFor();
    await expect(page.locator('.card.panel[data-panel="eligibility"] > .panel-parts > .panel-part.kri[hidden]'), `flag status at ${at}`).toHaveCount(1);
    await placed(`flag status at ${at}`);
  }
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
      parts: [...el.children].filter((c) => !c.hasAttribute('hidden')).map((c) => ({ id: c.getAttribute('data-card'), kind: c.className, box: c.getBoundingClientRect().toJSON() })),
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

test('17.07: Full chart is offered only once the chart has drawn: a chart that can\'t draw keeps its placeholder and no link, the placeholder\'s text at least 4.5:1 in the light and dark themes (#17)', async ({ app, page }) => {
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
  for (const theme of ['light', 'dark']) {
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, `#theme=${theme}`);
    await expect(card(page, SERIES).locator('.viz-placeholder')).toBeVisible();
    expect((await contrastFailures(page, `.panel-part[data-card="${SERIES}"] .viz-placeholder`)).filter((f) => f.startsWith('text ')), `${theme}: the placeholder's text`).toEqual([]);
  }
});

test('17.03: in one chart, a snapshot without results and one with a pooled denominator of 0 keep their dates as gaps, with no point and nothing to hover, beside usable points, while a rate of 0% is a point with its hover (#17)', async ({ app, page }) => {
  const [noResults, zeroDenominator, zeroRate] = study.snapshots.slice(1, 4);
  await app.openReport(study.StudyID, {
    document: (/** @type {any} */ doc) => {
      for (const snap of doc.snapshots) {
        const site = (/** @type {any} */ r) => r.MetricID === IE.MetricID && r.GroupLevel === 'Site';
        if (snap.SnapshotDate === noResults) snap.results = snap.results.filter((/** @type {any} */ r) => !site(r));
        for (const r of snap.results.filter(site)) {
          if (snap.SnapshotDate === zeroDenominator) r.Denominator = 0;
          if (snap.SnapshotDate === zeroRate) r.Numerator = 0;
        }
      }
    },
  });
  await card(page, SERIES).locator('canvas').waitFor();
  const { points, dates, bottom, segments } = await lineLayout(page, SERIES);
  expect(dates, 'every date on the axis').toEqual(study.snapshots);
  const usable = study.snapshots.map((d) => d !== noResults && d !== zeroDenominator);
  expect(points.map((p) => p.drawn), 'a gap at each unusable rate, a point at every other').toEqual(usable);
  /** @type {number[][]} */
  const runs = [];
  usable.forEach((u, i) => {
    if (!u) return;
    const run = runs.at(-1);
    if (run && run[1] === i - 1) run[1] = i;
    else runs.push([i, i]);
  });
  expect(segments, 'the line stops before each gap and starts again after it').toEqual(runs);
  for (const gap of [noResults, zeroDenominator]) {
    const at = points[study.snapshots.indexOf(gap)];
    expect(await hoverAt(page, SERIES, at.x, bottom), `${gap}: nothing to hover where 0% would be`).toBeNull();
  }
  const zero = points[study.snapshots.indexOf(zeroRate)];
  expect(zero.y, '0% at the foot of the axis').toBeCloseTo(bottom, 0);
  expect((await hoverAt(page, SERIES, zero.x, zero.y))?.slice(0, 3), '0%: a point with its hover').toEqual([`Study ${study.StudyID} on ${zeroRate}`, `${IE.Metric}: 0.0%`, `${IE.Numerator}: 0`]);
  expect((await tableRows(page, SERIES)).find((r) => r[0] === zeroDenominator)?.[3], 'the table gives the 0-denominator snapshot no rate').toBe('—');
});

test('17.06: the chart draws the study line and its points only, the rate in %, with no distribution overlay and no legend, so no flag entry; each point\'s hover gives its snapshot date, the rate, ineligible and enrolled, as an independent recount gives them (#17)', async ({ app, page }) => {
  await app.openStudy(study.StudyID);
  const canvas = card(page, SERIES).locator('canvas');
  await canvas.waitFor();
  const drawn = await canvas.evaluate((c) => {
    const chart = /** @type {any} */ (c).chart;
    return {
      legend: chart.options.plugins.legend.display,
      withData: chart.data.datasets.filter((/** @type {any} */ d) => d.data.length).map((/** @type {any} */ d) => d.purpose ?? d.label),
      ticks: chart.scales.y.ticks.map((/** @type {any} */ t) => t.label),
    };
  });
  expect(drawn.legend, 'no legend').toBe(false);
  expect(drawn.withData, 'the study line alone: no distribution and no flagged points').toEqual(['highlight']);
  expect(drawn.ticks.every((t) => /^\d+\.\d%$/.test(t)), `the rate in %: ${drawn.ticks.join(' ')}`).toBe(true);
  const want = expectedSeries(snapshotsOf(study), study.StudyID, IE.MetricID);
  const { points } = await lineLayout(page, SERIES);
  expect(points.length, 'a point per snapshot').toBe(want.length);
  for (const [i, r] of want.entries()) {
    expect(await hoverAt(page, SERIES, points[i].x, points[i].y), r.SnapshotDate).toEqual([
      `Study ${study.StudyID} on ${r.SnapshotDate}`,
      `${IE.Metric}: ${pct(/** @type {number} */ (r.Metric))}`,
      `${IE.Numerator}: ${int(/** @type {number} */ (r.Numerator))}`,
      `${IE.Denominator}: ${int(/** @type {number} */ (r.Denominator))}`,
    ]);
  }
});

test('17.06: the chart takes the dashboard\'s colours and font in the light and dark themes, its axis text at least 4.5:1 on its card, and is drawn again in the new theme when the system\'s changes under Auto or the Admin panel changes it (#17)', async ({ app, page }) => {
  await page.addInitScript(trackCharts);
  const tokens = () =>
    card(page, SERIES)
      .locator('.ts-chart')
      .evaluate((e) => {
        const css = getComputedStyle(e);
        const v = (/** @type {string} */ name) => css.getPropertyValue(name).trim();
        return { line: v('--accent'), text: v('--ink-2'), grid: v('--line'), tip: v('--ink'), tipText: v('--bg'), font: css.fontFamily };
      });
  const styled = () =>
    card(page, SERIES)
      .locator('canvas')
      .evaluate((c) => {
        const chart = /** @type {any} */ (c).chart;
        const o = chart.options;
        const meta = chart.getDatasetMeta(chart.data.datasets.findIndex((/** @type {any} */ d) => d.purpose === 'highlight'));
        // A chart destroyed for a redraw has no line: read again.
        if (!meta?.dataset) return null;
        return { line: meta.dataset.options.borderColor, points: [...new Set(meta.data.map((/** @type {any} */ p) => p.options.backgroundColor))].join(), text: [o.scales.x.ticks.color, o.scales.y.ticks.color], grid: o.scales.y.grid.color, tip: o.plugins.tooltip.backgroundColor, tipText: o.plugins.tooltip.bodyColor, font: o.scales.y.ticks.font?.family };
      });
  const expected = (/** @type {Awaited<ReturnType<typeof tokens>>} */ t) => ({ line: t.line, points: t.line, text: [t.text, t.text], grid: t.grid, tip: t.tip, tipText: t.tipText, font: t.font });
  const live = () => page.evaluate(() => /** @type {any} */ (window).__liveCharts());

  await page.emulateMedia({ colorScheme: 'light' });
  await app.openStudy(study.StudyID);
  await card(page, SERIES).locator('canvas').waitFor();
  const light = await tokens();
  await expect.poll(styled, 'Auto, a light system').toEqual(expected(light));
  const lightText = await chartTextFailures(page);
  expect([lightText.checked > 0, lightText.failures], 'light: axis text').toEqual([true, []]);

  const charts = await live();
  await page.emulateMedia({ colorScheme: 'dark' });
  const dark = await tokens();
  expect(dark.line, 'the themes differ').not.toBe(light.line);
  await expect.poll(styled, 'Auto, the system turned dark: drawn again in dark').toEqual(expected(dark));
  expect(await live(), 'the light chart destroyed').toBe(charts);
  const darkText = await chartTextFailures(page);
  expect([darkText.checked > 0, darkText.failures], 'dark: axis text').toEqual([true, []]);

  await chooseAdmin(page, 'theme', 'light');
  await expect.poll(styled, 'the Admin panel\'s Light: drawn again in light').toEqual(expected(light));
  expect(await live(), 'still one chart').toBe(charts);
});

test('17.02: the ineligibility-over-time chart on its card and in Full chart, in the light and dark themes, captured for user acceptance (user acceptance) (#17)', async ({ app, page, evidence }) => {
  for (const theme of ['light', 'dark']) {
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, `#theme=${theme}`);
    await card(page, SERIES).locator('canvas').waitFor();
    await evidence.shot(page, `the chart on its card, ${theme}`);
    await card(page, SERIES).locator('.ts-expand').click();
    await expect(page.locator('.chart-dialog[role="dialog"] canvas').first()).toBeVisible();
    await evidence.shot(page, `the chart in Full chart, ${theme}`);
  }
});
