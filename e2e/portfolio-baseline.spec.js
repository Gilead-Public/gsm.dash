// @ts-check
// 11.03 regression evidence: the portfolio as it rendered before #11's changes, recorded state by state in
// e2e/__snapshots__/portfolio-baseline.spec.js/, at 69b2240; re-recorded when the Distribution view was removed (#35),
// when View replaced the category folds and row density, when the status line moved below the table (#24), when the
// controls moved into the header (#22), when the study highlight was unwired (#35), when Config gained the group chips
// (#21), when the cells' detailed-report links were removed (#35) and restored (#25), when the column headings were
// centred (#58), when Admin's Colours became Colors (#46), when the overview strip and its Config control were added
// (#61), when the Distribution row, its outlier colours and its Config section were added (#62), when the heatmap was
// removed (#62), when Config gained Highlight study (#62), and when the page became one window high (#62), each time
// with every tooltip, cell background, sparkline and table row unchanged; and when Admin's Header setting was removed
// (#46) and the metric hovers lost their question numbers and tracker notes (#902), with nothing else changed; and when
// the header's buttons gained their minimum width (#16), which changes the computed styles alone. Each state is reached
// through the UI and recorded, with the header's controls, as its canonical DOM and computed styles (by hash), every
// sparkline's points, its accessibility tree (which leaves out hidden elements) and what CSS colours: every table cell's
// background, and any open tooltip. The canonical DOM lets the React page be compared with the same records.
import { readData, test } from './fixtures/app.js';
import { capturePortfolio as capture, expectRecorded } from './fixtures/baseline.js';
import { chooseView, control } from './fixtures/controls.js';
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').TestInfo} TestInfo */

test.describe.configure({ timeout: 60_000 });

const portfolio = readData('portfolio.json');
/** @type {Array<{ StudyID: string, params: Record<string, string> }>} */
const studies = portfolio.studies;

/**
 * Compares one state with its recorded baseline, and keeps going so every changed state is reported.
 * @param {Page} page
 * @param {TestInfo} testInfo
 * @param {string} name
 */
async function expectState(page, testInfo, name) {
  await expectRecorded(testInfo, `${name}.txt`, await capture(page, name));
}


test.describe('the portfolio against its recorded baseline', () => {
  test('11.03: the table matches its baseline under each Cell display and sorted both ways (#11)', async ({ app, page }, testInfo) => {
    await app.open();
    await chooseView(page, 'compact');
    await expectState(page, testInfo, 'table-compact');
    await chooseView(page, 'detailed');
    await expectState(page, testInfo, 'table-detailed');
    const column = await page.locator('th.sortable[data-sort^="Analysis_"]').first().getAttribute('data-sort');
    await page.locator(`th[data-sort="${column}"]`).click();
    await expectState(page, testInfo, 'table-sorted-once');
    await page.locator(`th[data-sort="${column}"]`).click();
    await expectState(page, testInfo, 'table-sorted-twice');
    await chooseView(page, 'custom');
    await expectState(page, testInfo, 'table-custom');
    for (const show of ['num', 'den', 'trend']) await control(page, `button[data-show="${show}"]`).click();
    await expectState(page, testInfo, 'table-custom-cells');
  });

  test('11.03: the table matches its baseline grouped with every group open and with one closed, filtered, and with a metric hidden (#11)', async ({ app, page }, testInfo) => {
    await app.open();
    await chooseView(page, 'compact');
    await control(page, 'select[data-groupby]').selectOption('phase');
    await expectState(page, testInfo, 'rows-grouped');
    await page.locator('tr[data-bucket] td.grp').first().click();
    await expectState(page, testInfo, 'rows-group-closed');
    await control(page, 'select[data-groupby]').selectOption('none');
    const area = studies[0].params.therapeutic_area;
    await control(page, `button[data-filter="therapeutic_area"][data-value="${area}"]`).click();
    await expectState(page, testInfo, 'rows-filtered');
    const first = await control(page, 'input[type="checkbox"][data-metric]').locator.first().getAttribute('data-metric');
    await control(page, `input[data-metric="${first}"]`).uncheck();
    await expectState(page, testInfo, 'rows-metric-hidden');
  });

  test('11.03: tooltips on the table match their baseline (#11)', async ({ app, page }, testInfo) => {
    await app.open();
    await chooseView(page, 'compact');
    await page.locator('#app .otile').first().hover();
    await expectState(page, testInfo, 'tooltip-table-cell');
    await chooseView(page, 'detailed');
    await page.locator('#app thead th[data-sort^="Analysis_"]').first().hover();
    await expectState(page, testInfo, 'tooltip-table-header');
  });
});
