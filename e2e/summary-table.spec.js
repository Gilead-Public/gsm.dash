// @ts-check
// The premature deaths summary table (#10, widget 4), its Admin setting (#46) and a study's own table (#52).
import { expect, readData, test } from './fixtures/app.js';
import { card, HIDE, panelOf } from './fixtures/tiles.js';
import { chooseAdmin } from './fixtures/controls.js';
import { generatePortfolio } from '../scripts/generate-example-data.mjs';
import { expectedTable } from '../test/qual/summary-table.js';
/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
const studies = portfolio.studies.slice(0, 2);
/** @param {string} id @returns {any} */
const metricOf = (id) => portfolio.metrics.find((/** @type {any} */ m) => m.ID === id);
const deaths = metricOf('kri0015');
const TABLE = 'premature-deaths-summary';
const BREAKDOWNS = ['premature-deaths-window', 'premature-deaths-eligibility', 'premature-deaths-related'];
const W1 = 'Premature Death (1-30 days)';
const W2 = 'Premature Death (31-90 days)';

/** The default table as #10's Scope gives it: written out here, so a change to the shipped configuration fails. */
const SPEC = {
  rows: { section: 'Numerator:drv_premature_death_status', title: 'Window', categories: [W1, W2], labels: ['1–30 days', '31–90 days'] },
  columns: [
    { label: 'All deaths' },
    { label: 'Ineligible participants', total: { section: 'Numerator:drv_eligibility_status', category: 'Ineligible' } },
    { label: 'Treatment related', total: { section: 'Numerator:drv_treatment_related_death', category: 'Y' } },
  ],
};

/** @param {any} study */
const latest = (study) => readData(study.files[study.snapshots.at(-1)]);

/**
 * The table's rows as a user should read them, from the independent expectation: the header, then each row's label
 * and cells, a count with its percentage beside it, or "—".
 * @param {any} snap
 * @param {{ rows: { section: string, categories: string[], labels?: string[], title?: string }, columns: any[] }} spec
 */
function expectedRows(snap, spec) {
  const want = /** @type {any} */ (expectedTable(snap.distributions.filter((/** @type {any} */ d) => d.MetricID === deaths.MetricID), snap.results.filter((/** @type {any} */ r) => r.MetricID === deaths.MetricID), spec));
  const cell = (/** @type {{ count: number | null, percent: number | null }} */ c) => (c.count === null ? '—' : `${c.count.toLocaleString('en-US')}${c.percent === null ? '' : ` (${(c.percent * 100).toFixed(1)}%)`}`);
  return [[spec.rows.title ?? '', ...want.columns], ...want.rows.map((/** @type {any} */ r) => [r.label, ...r.cells.map(cell)])];
}

/**
 * @param {Page} page
 * @param {string} id
 */
const tableOf = (page, id) => card(page, id).locator('table tr').evaluateAll((rows) => rows.map((r) => [...r.children].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim())));

/** @param {Page} page */
const deathParts = (page) => page.locator('.card.panel[data-panel="premature-deaths"] .panel-part').evaluateAll((els) => els.map((e) => e.getAttribute('data-card')));

/**
 * Each site's deaths in each window among those that are ineligible or treatment related, from the simulated records:
 * the derived distributions upstream could publish (Gilead-BioStats/ctq.wg#88), and their recount.
 * @param {any} study
 */
function derived(study) {
  const { records } = generatePortfolio();
  const prefix = `${study.StudyID}|${study.snapshots.at(-1)}|`;
  /** @type {any[]} */
  const rows = [];
  /** @type {Record<string, Record<string, number>>} */
  const recount = { ineligible: { [W1]: 0, [W2]: 0 }, related: { [W1]: 0, [W2]: 0 } };
  for (const [key, { records: recs }] of records) {
    if (!key.startsWith(prefix) || !key.endsWith(`|${deaths.MetricID}`)) continue;
    const site = key.split('|')[2];
    const died = recs.filter((/** @type {any} */ r) => r.inNumerator);
    for (const [name, qualifies] of /** @type {const} */ ([['ineligible', (/** @type {any} */ v) => v.drv_eligibility_status === 'Ineligible'], ['related', (/** @type {any} */ v) => v.drv_treatment_related_death === 'Y']])) {
      for (const category of [W1, W2, 'Not applicable']) {
        const Count = died.filter((/** @type {any} */ r) => (qualifies(r.values) ? r.values.drv_premature_death_status : 'Not applicable') === category).length;
        if (category !== 'Not applicable') recount[name][category] += Count;
        rows.push({ GroupID: site, GroupLevel: 'Site', MetricID: deaths.MetricID, Source: 'Numerator', Variable: `drv_premature_death_window_${name}`, Category: category, Count, Participants: Count, Total: died.length, Percent: died.length ? +(Count / died.length).toFixed(6) : null, StudyID: study.StudyID, SnapshotDate: study.snapshots.at(-1) });
      }
    }
  }
  return { rows, recount };
}

/** The default panels' Premature Deaths entry with `byRow` on the table's last two columns, as a study's own configuration. */
const withByRow = [
  {
    id: 'premature-deaths',
    title: 'Premature Deaths',
    metrics: [
      {
        metric: 'kri0015',
        widgets: [
          { type: 'flag-status' },
          {
            type: 'table',
            id: TABLE,
            title: 'Premature deaths summary',
            rows: SPEC.rows,
            columns: [SPEC.columns[0], { ...SPEC.columns[1], byRow: 'Numerator:drv_premature_death_window_ineligible' }, { ...SPEC.columns[2], byRow: 'Numerator:drv_premature_death_window_related' }],
          },
        ],
      },
    ],
  },
];

test('10.18: by default the Premature Deaths panel shows the summary table, and every cell, a count with its percentage of enrolled, equals an independent recount of the example data, in two studies (#10)', async ({ app, page }) => {
  for (const study of studies) {
    await page.goto('about:blank');
    await app.openStudy(study.StudyID);
    expect(await deathParts(page), `${study.StudyID}: the table, then its breakdowns, with no flag bar (#11)`).toEqual([TABLE, ...BREAKDOWNS]);
    const snap = latest(study);
    expect(await tableOf(page, TABLE), study.StudyID).toEqual(expectedRows(snap, SPEC));
    const enrolled = snap.results.filter((/** @type {any} */ r) => r.GroupLevel === 'Site' && r.MetricID === deaths.MetricID).reduce((/** @type {number} */ a, /** @type {any} */ r) => a + r.Denominator, 0);
    expect(await card(page, TABLE).locator('.sec-head > *').allInnerTexts(), `${study.StudyID}: its title, and what its percentages are of`).toEqual(['PREMATURE DEATHS SUMMARY', `n (% of ${enrolled.toLocaleString('en-US')} enrolled)`]);
    await expect(card(page, TABLE).locator('tbody tr').first().locator('th'), `${study.StudyID}: the Total row first`).toHaveText('Total');
  }
});

test('10.19: a per-window cell without byRow reads "—" and its hover says the value isn\'t available by time window yet; a study\'s own table with byRow fills those cells from the published distributions, each equal to a recount of the simulated death records, and reads "—" where none is published (#10)', async ({ app, page }) => {
  const [study] = studies;
  await app.openStudy(study.StudyID);
  const dash = card(page, TABLE).locator('td.na');
  await expect(dash, 'the four per-window cells of the last two columns').toHaveCount(4);
  await dash.first().hover();
  await expect(page.locator('#gsm-tooltip')).toHaveText('Not available by time window yet.');

  const { rows, recount } = derived(study);
  expect(recount.ineligible[W1] + recount.ineligible[W2] + recount.related[W1] + recount.related[W2], 'the study has qualifying deaths').toBeGreaterThan(0);
  await page.goto('about:blank');
  await app.openReport(study.StudyID, {
    document: (/** @type {any} */ doc) => {
      doc.panels = withByRow;
      for (const snap of doc.snapshots) if (snap.distributions) snap.distributions.push(...rows);
    },
  });
  const filled = await tableOf(page, TABLE);
  expect(filled, 'the published byRow distributions').toEqual(expectedRows({ ...latest(study), distributions: [...latest(study).distributions, ...rows] }, /** @type {any} */ (withByRow[0].metrics[0].widgets[1])));
  const counts = filled.slice(2).map((r) => [r[2], r[3]].map((c) => Number(c.split(' ')[0])));
  expect(counts, 'each window\'s ineligible and related deaths, recounted from the records').toEqual([W1, W2].map((w) => [recount.ineligible[w], recount.related[w]]));
  const total = filled[1].slice(2, 4).map((c) => Number(c.split(' ')[0]));
  expect([counts[0][0] + counts[1][0], counts[0][1] + counts[1][1]], 'each column\'s windows add up to its Total, from the one-way distributions').toEqual(total);
  await expect(card(page, TABLE).locator('td.na'), 'no "—" once published').toHaveCount(0);

  await page.goto('about:blank');
  await app.openReport(study.StudyID, { document: (/** @type {any} */ doc) => void (doc.panels = withByRow) });
  await expect(card(page, TABLE).locator('td.na'), 'byRow configured but not published').toHaveCount(4);
});

test('46.09: by default every breakdown the panels mark hidden is shown in its configured place, in any panel, as are the others; Optional breakdowns Hidden removes the hidden ones and the address keeps it, and Shown adds them again (#46)', async ({ app, page }) => {
  const [study] = studies;
  await app.openStudy(study.StudyID);
  expect(await deathParts(page), 'by default').toEqual([TABLE, ...BREAKDOWNS]);
  const tops = await page.locator('.card.panel[data-panel="premature-deaths"] .panel-part').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  expect(tops.every((t, i) => i === 0 || t > tops[i - 1]), 'each below the one before, the breakdowns below the table').toBe(true);
  await chooseAdmin(page, 'optional', 'hidden');
  await expect.poll(() => deathParts(page), 'hidden').toEqual([TABLE]);
  expect(new URL(page.url()).hash).toContain(HIDE);
  await page.reload();
  await expect.poll(() => deathParts(page), 'after a reload').toEqual([TABLE]);
  await chooseAdmin(page, 'optional', 'shown');
  await expect.poll(() => deathParts(page), 'shown again').toEqual([TABLE, ...BREAKDOWNS]);
  expect(new URL(page.url()).hash).not.toContain('optional');

  const breakdown = (/** @type {string} */ id, /** @type {string} */ section, more = {}) => ({ type: 'distribution', id, title: id, section, ...more });
  const panels = [
    { id: 'premature-deaths', title: 'Premature Deaths', metrics: [{ metric: 'kri0015', widgets: [{ type: 'table', id: TABLE, title: 'Summary', ...SPEC }, breakdown('window', SPEC.rows.section)] }] },
    { id: 'eligibility', title: 'Eligibility', layout: 'wide', metrics: [{ metric: 'kri0014', widgets: [breakdown('status', 'Denominator:drv_eligibility_status', { hidden: true }), breakdown('criteria', 'Numerator:ietestcd')] }] },
  ];
  const partsOf = (/** @type {string} */ id) => page.locator(`.card.panel[data-panel="${id}"] .panel-part`).evaluateAll((els) => els.map((e) => e.getAttribute('data-card')));
  for (const [hash, eligibility] of /** @type {Array<[string, string[]]>} */ ([['', ['status', 'criteria']], [`#${HIDE}`, ['criteria']]])) {
    await page.goto('about:blank');
    await app.openReport(study.StudyID, { document: (/** @type {any} */ doc) => void (doc.panels = panels) }, hash);
    expect(await deathParts(page), `${hash || 'by default'}: a breakdown beside a table, not marked, shows`).toEqual([TABLE, 'window']);
    expect(await partsOf('eligibility'), `${hash || 'by default'}: a hidden breakdown in another panel`).toEqual(eligibility);
  }
});

test('52.10: a study document\'s panels may hold a summary table, which draws from that configuration; one naming an unknown section shows a placeholder naming it, which the notice lists (#52)', async ({ app, page }) => {
  const [study] = studies;
  const own = { type: 'table', id: 'own-table', title: 'Deaths by window', rows: { section: SPEC.rows.section, categories: [W2, W1], labels: ['Later', 'Earlier'] }, columns: [{ label: 'Deaths' }] };
  const odd = { ...own, id: 'odd-table', title: 'Odd table', columns: [{ label: 'Odd', total: { section: 'Numerator:nothing_here', category: 'Y' } }] };
  await app.openReport(study.StudyID, { document: (/** @type {any} */ doc) => void (doc.panels = [{ id: 'mine', title: 'Mine', metrics: [{ metric: 'kri0015', widgets: [own, odd] }] }]) });
  expect(await tableOf(page, 'own-table'), 'rows, labels and columns from the document').toEqual(expectedRows(latest(study), /** @type {any} */ (own)));
  await expect(card(page, 'odd-table').locator('.ref-problem'), 'a placeholder naming the section').toContainText('Breakdown "Numerator:nothing_here"');
  await expect(page.locator('.config-notice'), 'the notice lists it').toContainText('Breakdown "Numerator:nothing_here" in the study page\'s panels');
});

test('10.20: the Premature Deaths panel, light and dark, with the table alone and with its breakdowns shown, for visual comparison with the 1 Dec summary-table designs (visual comparison) (#10)', async ({ app, page, evidence }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const theme of ['light', 'dark']) {
    for (const [label, more] of [['the table alone, with Optional breakdowns Hidden', `&${HIDE}`], ['with its breakdowns shown, the default', '']]) {
      await page.goto('about:blank');
      await app.openStudy(studies[0].StudyID, undefined, `#theme=${theme}${more}`);
      await expect(card(page, TABLE).locator('table')).toBeVisible();
      await panelOf(page, TABLE).scrollIntoViewIfNeeded();
      await evidence.shot(page, `${theme}, ${label}`);
    }
  }
});
