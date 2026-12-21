// @ts-check
// #72: a subject-level metric has no results rows. A study page shows it by its site-level breakdown rows, its header
// a breakdown category's share, and the portfolio offers no column for it. The reports' data is the example's with the
// metric added (test/lib/subject-metric.js); every expected value is computed in test/qual/ from those rows, never
// from src/.
import { expectedShare } from '../test/qual/category-share.js';
import { expectedView } from '../test/qual/distributions.js';
import { addSubjectMetric, BREAKDOWN, CATEGORY, PANEL, riskRows, SECTION, SHARE_COLUMN, SUBJECT_METRIC, WIDGET } from '../test/lib/subject-metric.js';
import { expect, readData, test } from './fixtures/app.js';
import { card, panelOf, valueOf } from './fixtures/tiles.js';
/** @typedef {import('@playwright/test').Page} Page */

const NOT = 'Not available';
const TABLE = '.portfolio-table table.po';
const portfolio = readData('portfolio.json');
const study = portfolio.studies[0];
const snapshots = [...study.snapshots].sort().map((/** @type {string} */ date) => readData(study.files[date]));
const latest = snapshots.at(-1);
// Participants per site that no category row counts, in the fixture whose Totals aren't the sums of their counts.
const UNCOUNTED = 5;
/** The metric's rows in a snapshot, as the study report carries them. */
const rowsOf = (/** @type {any} */ snapshot, uncounted = 0) => riskRows(snapshot, snapshot === latest, { uncounted });
const share = (/** @type {any} */ snapshot, uncounted = 0) => /** @type {NonNullable<ReturnType<typeof expectedShare>>} */ (expectedShare(rowsOf(snapshot, uncounted), SUBJECT_METRIC.MetricID, SECTION, CATEGORY));

const withRows = { document: (/** @type {any} */ doc) => void addSubjectMetric(doc) };
const withUncounted = { document: (/** @type {any} */ doc) => void addSubjectMetric(doc, { uncounted: UNCOUNTED }) };
const withoutRows = { document: (/** @type {any} */ doc) => void addSubjectMetric(doc, { rows: false }) };
const withoutHeader = { document: (/** @type {any} */ doc) => void addSubjectMetric(doc, { header: false }) };
const withoutHeaderOrRows = { document: (/** @type {any} */ doc) => void addSubjectMetric(doc, { header: false, rows: false }) };
// A header that names a breakdown the snapshot has rows for and the metric's breakdown options don't give.
const OTHER = 'Numerator:pfs_status';
const withUnconfiguredHeader = {
  document: (/** @type {any} */ doc) => {
    addSubjectMetric(doc);
    doc.panels[0].metrics[0].header = { section: OTHER, category: CATEGORY };
    for (const snapshot of doc.snapshots) {
      const rows = snapshot.distributions.filter((/** @type {any} */ r) => r.MetricID === SUBJECT_METRIC.MetricID);
      snapshot.distributions.push(...rows.map((/** @type {any} */ r) => ({ ...r, Source: 'Numerator', Variable: 'pfs_status' })));
    }
  },
};
const unpublished = {
  document: (/** @type {any} */ doc) => {
    addSubjectMetric(doc, { rows: false });
    for (const snapshot of doc.snapshots) delete snapshot.distributions;
  },
};
// The portfolio's share column, as a wrapper writes it: an ordinary column whose counts for the study are the
// category's and the breakdown's total at each snapshot. No other study has counts for it. It takes the place of the
// example's stand-in column in the Endpoints group.
const STAND_IN = 'Analysis_ctq0006';
const withColumn = {
  portfolio: (/** @type {any} */ manifest) => void manifest.metrics.push({ ...SUBJECT_METRIC }, { ...SHARE_COLUMN }),
  config: (/** @type {any} */ config) => {
    const group = config.groups.find((/** @type {any} */ g) => g.metrics.includes(STAND_IN));
    group.metrics = group.metrics.map((/** @type {string} */ id) => (id === STAND_IN ? SHARE_COLUMN.MetricID : id));
    config.exclude = [...(config.exclude ?? []), STAND_IN];
  },
  summary: (/** @type {any} */ summary) => {
    for (const snapshot of snapshots) {
      const { n, N } = share(snapshot);
      summary.counts.push({ StudyID: study.StudyID, SnapshotDate: snapshot.SnapshotDate, MetricID: SHARE_COLUMN.MetricID, Numerator: n, Denominator: N, SiteCount: 3, FlagCounts: { '-2': 0, '-1': 0, 0: 0, 1: 0, 2: 0, NA: 3 } });
    }
  },
};

/**
 * @param {Page} page
 * @param {any} app
 * @param {any} overrides
 * @param {string} [hash]
 */
const openStudy = async (page, app, overrides, hash = '') => {
  await page.goto('about:blank');
  await app.openReport(study.StudyID, overrides, hash);
  await page.locator('#app > .study-page .cards > *').first().waitFor();
};

/** The panel's breakdown rows as a reader sees them: each category's name, percentage and count. */
const shownRows = (/** @type {Page} */ page) =>
  card(page, WIDGET)
    .locator('.dist-row')
    .evaluateAll((rows) => rows.map((r) => `${r.querySelector('.lbl')?.textContent?.trim()} ${r.querySelector('.v')?.textContent?.replace(/\s+/g, ' ').trim()}`));

/** The header's value and n / N. */
const shownHeader = async (/** @type {Page} */ page) => {
  const value = valueOf(page, WIDGET);
  await expect(value, 'one header value').toHaveCount(1);
  return { big: (await value.locator('.big').innerText()).trim(), nd: (await value.locator('.card-nd').allInnerTexts()).map((t) => t.trim()) };
};

/** The header value's hover as the page shows it on hovering, a line per line. */
const hoverLines = async (/** @type {Page} */ page) => {
  const tooltip = page.locator('#gsm-tooltip');
  await page.mouse.move(0, 0);
  await expect(tooltip, 'no hover before the pointer is over the value').toBeHidden();
  await valueOf(page, WIDGET).hover();
  await expect(tooltip).toBeVisible();
  return (await tooltip.innerText()).split('\n').map((line) => line.trim()).filter(Boolean);
};

/** The study's open cell in the share column. */
const shareCell = async (/** @type {Page} */ page) => {
  const i = await page.locator(`${TABLE} thead tr.cols th.metric`).evaluateAll((ths, id) => ths.findIndex((t) => t.getAttribute('data-sort') === id), SHARE_COLUMN.MetricID);
  expect(i, 'a column for the share').toBeGreaterThanOrEqual(0);
  return page.locator(`${TABLE} tbody tr.study[data-hl="${study.StudyID}"] td.metric`).nth(i);
};

test('72.03: a panel that names a subject-level metric with site-level breakdown rows draws its breakdown, each category\'s count and percentage summed over the study\'s sites (#72)', async ({ app, page }) => {
  await openStudy(page, app, withRows);
  const panel = panelOf(page, WIDGET);
  await expect(panel, 'the panel').toHaveCount(1);
  expect(await page.locator('.tiles.cards > .card.panel').first().getAttribute('data-panel'), 'first on the page, as configured').toBe(PANEL.id);
  await expect(panel.locator(':scope > .tile-head .name')).toHaveText(PANEL.title);
  await expect(panel.locator('.ref-problem'), 'no problem in its place').toHaveCount(0);
  await expect(page.locator('.config-notice'), 'no configuration notice').toHaveCount(0);
  const [section] = expectedView(rowsOf(latest), BREAKDOWN);
  const pct = (/** @type {number} */ x) => `${(x * 100).toFixed(1)}%`;
  const want = section.bars.map((/** @type {any} */ b) => `${b.label} ${pct(b.percent)} (${b.count.toLocaleString('en-US')})`);
  expect(want, 'the fixture: four risk levels of 988 participants').toEqual(['No Risk 63.2% (624)', 'Low Risk 17.9% (177)', 'High Risk 10.1% (100)', 'Very High Risk 8.8% (87)']);
  expect(await shownRows(page)).toEqual(want);

  // Each percentage is of the breakdown's Total, which here isn't the sum of the categories' counts.
  await openStudy(page, app, withUncounted);
  const [ragged] = expectedView(rowsOf(latest, UNCOUNTED), BREAKDOWN);
  expect(ragged.Total, 'the fixture: 15 participants no category counts').toBe(988 + 3 * UNCOUNTED);
  const wantRagged = ragged.bars.map((/** @type {any} */ b) => `${b.label} ${pct(b.percent)} (${b.count.toLocaleString('en-US')})`);
  expect(wantRagged, 'other percentages, the same counts').not.toEqual(want);
  expect(await shownRows(page)).toEqual(wantRagged);
});

test('72.04: when the panel configuration names a breakdown category for the header, the header shows its percentage and n / N, its count over the breakdown\'s Total, both summed over the study\'s sites before dividing, and its hover names what each counts (#72)', async ({ app, page }) => {
  await openStudy(page, app, withRows);
  const want = share(latest);
  expect([want.percent, want.nd], 'the fixture, at the latest snapshot').toEqual(['8.8%', '87 / 988']);
  expect(share(snapshots[0]).percent, 'an earlier snapshot has another share').not.toBe(want.percent);
  expect(await shownHeader(page)).toEqual({ big: want.percent, nd: [want.nd] });
  expect(await hoverLines(page)).toEqual([want.percent, `${want.n} · ${CATEGORY}`, `${want.N} · ${BREAKDOWN.sections[SECTION].of}`]);

  // N is the breakdown's Total, which here isn't the sum of the categories' counts.
  await openStudy(page, app, withUncounted);
  const ragged = share(latest, UNCOUNTED);
  expect([ragged.percent, ragged.nd], 'the fixture: 15 participants no category counts').toEqual(['8.7%', '87 / 1,003']);
  expect(await shownHeader(page)).toEqual({ big: ragged.percent, nd: [ragged.nd] });
  expect(await hoverLines(page)).toEqual([ragged.percent, `${ragged.n} · ${CATEGORY}`, `${ragged.N.toLocaleString('en-US')} · ${BREAKDOWN.sections[SECTION].of}`]);
});

test('72.05: in a study without breakdown rows for the metric, the panel\'s header and body show "Not available", with no zeros (#72)', async ({ app, page }) => {
  for (const [what, overrides] of /** @type {const} */ ([['no rows for the metric', withoutRows], ['no breakdowns in the snapshot', unpublished], ['no rows, and a panel without a header category', withoutHeaderOrRows]])) {
    await openStudy(page, app, overrides);
    const panel = panelOf(page, WIDGET);
    await expect(panel, `${what}: the panel`).toHaveCount(1);
    expect(await shownHeader(page), `${what}: its header`).toEqual({ big: NOT, nd: [] });
    await expect(card(page, WIDGET).locator('.part-body'), `${what}: its body`).toHaveText(NOT);
    await expect(card(page, WIDGET).locator('.dist-row'), `${what}: no bars`).toHaveCount(0);
    expect(await panel.innerText(), `${what}: no figure anywhere in the panel`).not.toMatch(/\d/);
    await expect(panel.locator('.ref-problem'), `${what}: not a configuration problem`).toHaveCount(0);
    await expect(valueOf(page, WIDGET), `${what}: no hover to offer`).not.toHaveAttribute('data-tip');
  }
});

test('72.08: without a header category, the header of a subject-level metric\'s panel shows the panel\'s title alone, with no value or n / N (#72)', async ({ app, page }) => {
  await openStudy(page, app, withoutHeader);
  const panel = panelOf(page, WIDGET);
  await expect(card(page, WIDGET).locator('.dist-row'), 'its breakdown').toHaveCount(4);
  await expect(valueOf(page, WIDGET), 'no value or n / N').toHaveCount(0);
  expect((await panel.locator(':scope > .tile-head').innerText()).trim(), 'its header: the title alone').toBe(PANEL.title);
  await expect(page.locator('.config-notice'), 'no configuration notice').toHaveCount(0);
});

test('72.09: a header category whose breakdown the metric has no breakdown options for shows "Not available" in the header, whatever rows the snapshot has, and the configuration notice lists it (#72)', async ({ app, page }) => {
  await openStudy(page, app, withUnconfiguredHeader);
  expect(await shownHeader(page)).toEqual({ big: NOT, nd: [] });
  await expect(page.locator('.config-notice')).toContainText(`Header breakdown "${OTHER}" for "${PANEL.metrics[0].metric}" in the study page's panels: ${SUBJECT_METRIC.Abbreviation} (${SUBJECT_METRIC.MetricID}) has no such breakdown configured.`);
  await expect(card(page, WIDGET).locator('.dist-row'), 'its configured breakdown still draws').toHaveCount(4);
});

test('72.06: the portfolio doesn\'t offer the subject-level metric as a column, and its share column shows the same count and percentage for a study as that study\'s panel header, from the same snapshot (#72)', async ({ app, page }) => {
  await app.open('#view=detailed', withColumn);
  const columns = await page.locator(`${TABLE} thead tr.cols th.metric`).evaluateAll((ths) => ths.map((t) => t.getAttribute('data-sort')));
  expect(columns, 'no column for the metric').not.toContain(SUBJECT_METRIC.MetricID);
  await expect(page.locator(`input[data-metric="${SUBJECT_METRIC.MetricID}"]`), 'not among the metrics to show or hide').toHaveCount(0);
  await expect(page.locator(`input[data-metric="${SHARE_COLUMN.MetricID}"]`), 'its share is').toHaveCount(1);
  const want = share(latest);
  const cell = await shareCell(page);
  const text = (await cell.innerText()).replace(/\s+/g, ' ').trim();
  expect(text, 'the share column: count and percentage').toContain(`${want.n} (${want.percent})`);

  await openStudy(page, app, withRows);
  const header = await shownHeader(page);
  expect(header, 'the study\'s panel header').toEqual({ big: want.percent, nd: [want.nd] });
  expect(text, 'the same count and percentage').toContain(`${header.nd[0].split(' / ')[0]} (${header.big})`);
});

test('72.07: the PFS (Investigator) Potential Censoring panel and the PFS Censoring – VHR column, with and without data, in light and dark themes, for visual comparison with the approved mockup (#72)', async ({ app, page, evidence }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const theme of ['light', 'dark']) {
    await openStudy(page, app, withRows, `#theme=${theme}`);
    await expect(card(page, WIDGET).locator('.dist-row')).toHaveCount(4);
    await evidence.shot(page, `PFS panel, with data, ${theme}`);
    await openStudy(page, app, withoutRows, `#theme=${theme}`);
    await expect(card(page, WIDGET).locator('.part-body')).toHaveText(NOT);
    await evidence.shot(page, `PFS panel, without data, ${theme}`);
    for (const view of ['detailed', 'compact']) {
      await page.goto('about:blank');
      await app.open(`#view=${view}&theme=${theme}`, withColumn);
      await evidence.shot(page, `PFS Censoring – VHR column, ${view}, ${theme}`);
    }
  }
});
