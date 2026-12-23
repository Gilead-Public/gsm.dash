// @ts-check
// #73: a portfolio figure no study contributes a count to reads "Not available", in its cell, tile, the overview strip
// and its hover, and never as a count of zero. A zero denominator is data and keeps its display.
import { expect, readData, shownLabel, test } from './fixtures/app.js';
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').Locator} Locator */

const TABLE = '.portfolio-table table.po';
const NOT = 'Not available';
const SHORT = 'N/A';
const portfolio = readData('portfolio.json');
const metric = (/** @type {string} */ id) => portfolio.metrics.find((/** @type {any} */ m) => m.MetricID === id);

// One study without a metric's counts, a metric without any study's, and a zero denominator at a study's latest snapshot.
const LACKS = { study: 'STUDY002', metric: metric('Analysis_kri0006') };
const NONE = metric('Analysis_ctq0002');
const ZERO = { study: 'STUDY003', metric: metric('Analysis_kri0012') };
const withGaps = {
  summary: (/** @type {any} */ summary) => {
    summary.counts = summary.counts.filter(
      (/** @type {any} */ r) => !(r.StudyID === LACKS.study && r.MetricID === LACKS.metric.MetricID) && r.MetricID !== NONE.MetricID,
    );
    const rows = summary.counts.filter((/** @type {any} */ r) => r.StudyID === ZERO.study && r.MetricID === ZERO.metric.MetricID);
    Object.assign(rows.reduce((/** @type {any} */ a, /** @type {any} */ r) => (r.SnapshotDate > a.SnapshotDate ? r : a)), { Numerator: 0, Denominator: 0 });
  },
};
const studyRow = (/** @type {string} */ id) => `tr.study[data-hl="${id}"]`;

/**
 * The open cell of a row and metric.
 * @param {Page} page
 * @param {string} row
 * @param {string} id
 */
const cellOf = async (page, row, id) => {
  const i = await page.locator(`${TABLE} thead tr.cols th.metric`).evaluateAll((ths, m) => ths.findIndex((t) => t.getAttribute('data-sort') === m), id);
  expect(i, `a column for ${id}`).toBeGreaterThanOrEqual(0);
  return page.locator(`${TABLE} tbody ${row} td.metric`).nth(i);
};

/**
 * A row's folded tile for a metric, found by the metric's label in its hover.
 * @param {Page} page
 * @param {string} row
 * @param {any} m
 */
const tileOf = (page, row, m) => page.locator(`${TABLE} tbody ${row} .otile[data-tip*="· ${shownLabel(m)}</b>"]`);

/** @param {Locator} el A hover's text, a line per line. */
const tipText = (el) =>
  el.evaluate((e) => {
    const d = document.createElement('div');
    d.innerHTML = (e.getAttribute('data-tip') ?? '').replace(/<br\s*\/?>/gi, '\n');
    return d.textContent ?? '';
  });

/**
 * A hover for a figure without data: its row and metric named, "Not available", and no counts, rate or study count.
 * @param {string} tip
 * @param {string} row
 * @param {any} m
 * @param {string} where
 */
const expectNotAvailableTip = (tip, row, m, where) => {
  expect(tip, `${where}: names its row`).toContain(row);
  expect(tip, `${where}: names the metric`).toContain(shownLabel(m));
  expect(tip.trim().split('\n').at(-1), `${where}: says so last`).toBe(NOT);
  expect(tip, `${where}: no counts`).not.toMatch(/\d[\d,]* \/ \d/);
  expect(tip, `${where}: no rate`).not.toMatch(/%|=/);
  expect(tip, `${where}: no study count`).not.toMatch(/snapshot/);
};

/**
 * @param {Page} page
 * @param {any} app
 * @param {string} hash
 * @param {any} [overrides] The gaps by default; null for the example as built.
 */
const reopen = async (page, app, hash, overrides = withGaps) => {
  await page.goto('about:blank');
  await app.open(hash, overrides ?? undefined);
};

test('73.01: a cell whose row has no contributing study reads "Not available" in Detailed and Custom, with no count beside it in Custom, and its Compact tile "N/A" (#73)', async ({ app, page }) => {
  for (const [hash, label] of [
    ['#view=detailed', 'Detailed'],
    ['#view=custom&show=num&show=rate', 'Custom, numerator and rate'],
    ['#view=custom&show=num&show=den&show=rate', 'Custom, both counts and rate'],
    ['#view=custom&show=den', 'Custom, denominator alone'],
  ]) {
    await reopen(page, app, hash);
    await expect(await cellOf(page, studyRow(LACKS.study), LACKS.metric.MetricID), label).toHaveText(NOT);
    await expect(await cellOf(page, studyRow('STUDY001'), LACKS.metric.MetricID), `${label}: a study with data`).toHaveText(/\d/);
  }
  await reopen(page, app, '#view=compact');
  await expect(tileOf(page, studyRow(LACKS.study), LACKS.metric), 'Compact').toHaveText(SHORT);
  await expect(tileOf(page, studyRow('STUDY001'), LACKS.metric), 'Compact: a study with data').toHaveText(/\d/);
});

test('73.02: that cell\'s or tile\'s hover names the study and the metric, says "Not available", and shows no counts, rate or study count (#73)', async ({ app, page }) => {
  await reopen(page, app, '#view=detailed');
  expectNotAvailableTip(await tipText(await cellOf(page, studyRow(LACKS.study), LACKS.metric.MetricID)), LACKS.study, LACKS.metric, 'Detailed');
  await reopen(page, app, '#view=custom&show=num&show=rate');
  expectNotAvailableTip(await tipText(await cellOf(page, studyRow(LACKS.study), LACKS.metric.MetricID)), LACKS.study, LACKS.metric, 'Custom');
  await reopen(page, app, '#view=compact');
  expectNotAvailableTip(await tipText(tileOf(page, studyRow(LACKS.study), LACKS.metric)), LACKS.study, LACKS.metric, 'Compact');
});

test('73.03: the Portfolio total and the overview strip read "Not available" and a folded-category tile "N/A", with 73.02\'s hover, when no study in them has data (#73)', async ({ app, page }) => {
  await reopen(page, app, '#view=detailed');
  const total = await cellOf(page, 'tr.total', NONE.MetricID);
  await expect(total, 'the Portfolio total').toHaveText(NOT);
  const label = (await page.locator(`${TABLE} tbody tr.total th, ${TABLE} tbody tr.total td`).first().textContent())?.trim() ?? '';
  expectNotAvailableTip(await tipText(total), label, NONE, 'the Portfolio total');
  const ids = await page.locator(`${TABLE} tbody tr.study`).evaluateAll((rs) => rs.map((r) => r.getAttribute('data-hl') ?? ''));
  for (const id of ids) await expect(await cellOf(page, studyRow(id), NONE.MetricID), `${id}`).toHaveText(NOT);
  const strip = page.locator(`.ov-m[data-metric="${NONE.MetricID}"]`);
  await expect(strip.locator('.ov-v'), 'the overview strip').toHaveText(NOT);
  expectNotAvailableTip(await tipText(strip), label, NONE, 'the overview strip');

  await reopen(page, app, '#view=compact');
  const tile = tileOf(page, 'tr.total', NONE);
  await expect(tile, 'the Portfolio total\'s tile').toHaveText(SHORT);
  expectNotAvailableTip(await tipText(tile), label, NONE, 'the Portfolio total\'s tile');
});

test('73.03: a tile\'s "N/A" keeps its one 26px line, inside the tile, under every metric label and with ▲▼ marks on or off (#73)', async ({ app, page }) => {
  for (const labels of ['abbr', 'short', 'full']) {
    for (const demph of ['off', 'on']) {
      await reopen(page, app, `#view=compact&labels=${labels}&demph=${demph}`);
      const tiles = await page.locator(`${TABLE} tbody .otile.na`).evaluateAll((els) =>
        els.map((e) => ({ text: e.textContent, height: e.getBoundingClientRect().height, scroll: e.scrollWidth, client: e.clientWidth })),
      );
      const where = `labels ${labels}, ▲▼ ${demph}`;
      expect(tiles.length, `${where}: tiles without data`).toBeGreaterThan(12);
      for (const t of tiles) {
        expect(t.height, `${where}: "${t.text}" keeps the tile's height`).toBe(26);
        expect(t.scroll, `${where}: "${t.text}" stays inside the tile (${t.scroll}px of text, ${t.client}px of tile)`).toBeLessThanOrEqual(t.client);
      }
    }
  }
});

test('73.04: a zero denominator keeps "—" and its counted hover; a study without data sorts last both ways and has no mark in the Distribution row (#73)', async ({ app, page }) => {
  const marks = () =>
    page.locator(`${TABLE} tr.distrow svg.dist[data-metric="${LACKS.metric.MetricID}"] circle.mk`).evaluateAll((cs) => cs.map((c) => c.getAttribute('data-study')).sort());
  // The example as built comes first: once a page has opened a changed document over HTTP, its rewrite stays routed.
  await reopen(page, app, '#view=detailed&dtype=strip', null);
  const before = await marks();
  expect(before, 'marks without the change').toContain(LACKS.study);
  await reopen(page, app, '#view=detailed&dtype=strip');
  expect(await marks(), 'marks with the study\'s counts removed').toEqual(before.filter((s) => s !== LACKS.study));

  await reopen(page, app, '#view=detailed');
  const zero = await cellOf(page, studyRow(ZERO.study), ZERO.metric.MetricID);
  await expect(zero, 'a zero denominator').toHaveText('—');
  const tip = await tipText(zero);
  expect(tip, 'its hover: the counts').toContain('0 / 0');
  expect(tip, 'its hover: the study count').toContain('1 study at its latest snapshot');
  expect(tip, 'its hover: not "Not available"').not.toContain(NOT);

  for (const dir of ['asc', 'desc']) {
    await reopen(page, app, `#view=detailed&sort=${LACKS.metric.MetricID}&dir=${dir}`);
    const order = await page.locator(`${TABLE} tbody tr.study`).evaluateAll((rs) => rs.map((r) => r.getAttribute('data-hl')));
    expect(order.at(-1), `sorted ${dir}: the study without data last`).toBe(LACKS.study);
  }
});

test('73.05: a portfolio where one study lacks a column\'s data, in Detailed, Custom and Compact, at 1440px in light and at 1024px in dark, and Compact with abbreviation labels and ▲▼ marks on, for visual comparison with this issue\'s Scope (#73)', async ({ app, page, evidence }) => {
  for (const { width, theme } of [{ width: 1440, theme: 'light' }, { width: 1024, theme: 'dark' }]) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of ['detailed', 'custom', 'compact']) {
      await reopen(page, app, `#view=${view}&theme=${theme}${view === 'custom' ? '&show=num&show=rate' : ''}`);
      await evidence.shot(page, `Not available, ${view}, ${theme}, ${width}px`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await reopen(page, app, '#view=compact&labels=abbr&demph=on');
  await evidence.shot(page, 'Not available, compact, abbreviation labels, marks on, light, 1440px');
});
