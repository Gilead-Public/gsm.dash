// @ts-check
// #24: the reports' headers, and the portfolio's status line below its table.
import { expect, offered, readData, shownLabel, test } from './fixtures/app.js';
import { expectSeen, visibleLines } from './fixtures/visible.js';
import { shownMetrics } from '../test/qual/pooling.js';
import { chooseView, control } from './fixtures/controls.js';
import { png } from './fixtures/png.js';
/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
/** @type {Array<{ StudyID: string, params: Record<string, string> }>} */
const studies = portfolio.studies;
const metrics = offered(shownMetrics(portfolio.metrics));
/** A logo for a report's document; the templates and the example data carry none (#901). */
const LOGO = { src: png(114, 40, [1, 46, 87]), alt: 'Example logo' };


/**
 * What a report's header shows: its visible text, one entry per line, and its logo's alternative text, null without one.
 * @param {Page} page
 */
async function header(page) {
  const head = page.locator('header.app');
  const logos = head.locator('img');
  for (const logo of await logos.all()) await expectSeen(logo, 'the logo can be seen');
  const alts = await logos.evaluateAll((imgs) => imgs.map((img) => img.getAttribute('alt')));
  expect(alts.length, 'at most one logo').toBeLessThanOrEqual(1);
  return { text: await visibleLines(head), logo: alts[0] ?? null };
}

/**
 * Opens a report with its document's title and logo set, or left out when undefined, and waits for its data.
 * @param {any} app
 * @param {Page} page
 * @param {string} name `portfolio` or a StudyID
 * @param {unknown} [title]
 * @param {unknown} [logo]
 */
async function openTitled(app, page, name, title, logo) {
  const set = Object.entries({ title, logo }).filter(([, v]) => v !== undefined);
  await app.openReport(name, set.length ? { document: (/** @type {any} */ doc) => void Object.assign(doc, Object.fromEntries(set)) } : undefined);
}

test('24.02: each report\'s header shows the document\'s title, or "gsm.dash" without one, after the document\'s logo when it has one, with no page tag or metadata line, the portfolio\'s its buttons too and a study report\'s study bar Config, Reset cards and Admin, and the browser tab shows the title, after the StudyID on a study report (#24)', async ({ app, page }) => {
  const study = studies[0].StudyID;
  for (const [title, logo, shown] of /** @type {Array<[string | undefined, typeof LOGO | undefined, string]>} */ ([[undefined, undefined, 'gsm.dash'], ['CtQ Dashboard', LOGO, 'CtQ Dashboard']])) {
    const what = `title ${title}, ${logo ? 'a' : 'no'} logo`;
    await openTitled(app, page, 'portfolio', title, logo);
    await page.locator('#app > .layout').waitFor();
    await expect(page.locator('header.app img'), `portfolio, ${what}`).toHaveCount(logo ? 1 : 0);
    // The example configuration's note sits beside the title (#16).
    expect(await header(page), `portfolio, ${what}`).toEqual({ text: [shown, readData('config.json').note, 'Filters & grouping', 'Config', 'Reset', 'Admin'], logo: logo?.alt ?? null });
    expect(await page.title(), `portfolio tab, ${what}`).toBe(shown);
    await openTitled(app, page, study, title, logo);
    await page.locator('#app .tile').first().waitFor();
    await expect(page.locator('header.app img'), `study report, ${what}`).toHaveCount(logo ? 1 : 0);
    expect(await header(page), `study report, ${what}`).toEqual({ text: [shown], logo: logo?.alt ?? null });
    expect(await visibleLines(page.locator('#app .study-bar #header-controls')), `study report's study bar, ${what}`).toEqual(['Config', 'Reset cards', 'Admin']);
    expect(await page.title(), `study tab, ${what}`).toBe(`${study} · ${shown}`);
  }
  await expect(page.locator('header.app .tag, #page-tag, #meta')).toHaveCount(0);
});

test('24.02: the portfolio\'s Reset says, when hovered, that it returns the portfolio\'s view to its defaults (#24)', async ({ app, page }) => {
  await app.open();
  await page.locator('#header-controls [data-reset]').hover();
  await expect(page.locator('#gsm-tooltip')).toBeVisible();
  await expect(page.locator('#gsm-tooltip')).toHaveText("Return the portfolio's view to its defaults.");
});

test('24.03: a document with a 60-character title shows it in full, in the portfolio and a study report (#24)', async ({ app, page }) => {
  const title = `CtQ Dashboard · ${'x'.repeat(44)}`;
  expect(title).toHaveLength(60);
  for (const name of ['portfolio', studies[0].StudyID]) {
    await openTitled(app, page, name, title);
    await expect(page.getByRole('alert'), name).toHaveCount(0);
    expect((await header(page)).text[0], name).toBe(title);
  }
});

for (const [what, title] of /** @type {Array<[string, unknown]>} */ ([['an empty title', ''], ['a blank title', '   '], ['a 61-character title', 'a'.repeat(61)], ['a title that is a number', 3]])) {
  test(`24.03: a document with ${what} shows the error state, in the portfolio and a study report (#24)`, async ({ app, page }) => {
    for (const name of ['portfolio', studies[0].StudyID]) {
      await openTitled(app, page, name, title);
      await expect(page.getByRole('alert').getByRole('heading'), name).toHaveText("This report can't be shown");
      await expect(page.getByRole('alert'), name).toContainText('title');
      await expect(page.locator('#app .layout, #app .tile'), name).toHaveCount(0);
    }
  });
}

test('24.01: both reports\' headers and the portfolio\'s status line, for visual comparison with this issue\'s Scope (#24)', async ({ app, page, evidence }) => {
  await app.open();
  await page.mouse.move(0, 0);
  await evidence.shot(page, 'portfolio header');
  await page.locator('.portfolio-table .showing').scrollIntoViewIfNeeded();
  await evidence.shot(page, 'portfolio status line');
  await app.openStudy(studies[0].StudyID);
  await page.mouse.move(0, 0);
  await evidence.shot(page, 'study report header');
  for (const [name, what] of [['portfolio', 'portfolio header'], [studies[0].StudyID, 'study report header']]) {
    await openTitled(app, page, name, 'CtQ Dashboard', LOGO);
    await expect(page.locator('header.app img')).toBeVisible();
    await page.mouse.move(0, 0);
    await evidence.shot(page, `${what}, with a logo and a title from its document`);
  }
});

/**
 * The status line's text as a user sees it, and whether it sits below the table.
 * @param {Page} page
 */
async function statusLine(page) {
  const line = page.locator('.portfolio-table .showing');
  await expect(line).toHaveCount(1);
  const [lineBox, tableBox] = await Promise.all([line.boundingBox(), page.locator('.portfolio-table .tblwrap').boundingBox()]);
  return {
    text: (await visibleLines(line)).join(' '),
    below: Boolean(lineBox && tableBox && lineBox.y >= tableBox.y + tableBox.height),
  };
}

test('24.02: the status line sits below the table and reads the studies and metrics shown, then the sort where set (#24)', async ({ app, page }) => {
  // Outlier colours off: their key, #62's, would end the line.
  await app.open('#dout=off');
  expect(await statusLine(page)).toEqual({ text: `${studies.length} / ${studies.length} studies · ${metrics.length} / ${metrics.length} metrics`, below: true });

  const phase = studies[0].params.phase;
  const kept = studies.filter((s) => s.params.phase === phase);
  await control(page, `button[data-filter="phase"][data-value="${phase}"]`).click();
  await control(page, `input[data-metric="${metrics[0].MetricID}"]`).uncheck();
  const sortBy = metrics[1];
  await chooseView(page, 'detailed');
  await page.locator(`th[data-sort="${sortBy.MetricID}"]`).click();
  const { text, below } = await statusLine(page);
  expect(below).toBe(true);
  expect(text).toMatch(
    new RegExp(
      `^${kept.length} / ${studies.length} studies · ${metrics.length - 1} / ${metrics.length} metrics · sorted by ${shownLabel(sortBy)} \\S+ [↑↓]$`,
    ),
  );
});

test('24.02: the status line names every active sort and its direction, marking a sort whose column is hidden (#24)', async ({ app, page }) => {
  await app.open('#dout=off');
  await chooseView(page, 'detailed');
  const [shown, other] = metrics;
  /** The sort the status line names, or null. */
  const named = async () => (await statusLine(page)).text.split(' · sorted by ')[1] ?? null;
  /**
   * The arrow the sorted column's header shows, from its aria-sort.
   * @param {string} key
   */
  const arrow = async (key) => ((await page.locator(`th[data-sort="${key}"]`).getAttribute('aria-sort')) === 'ascending' ? '↑' : '↓');
  /**
   * Clicks a column's header and checks the status line against the header's own direction.
   * @param {string} key
   * @param {string} label
   */
  const sortBy = async (key, label) => {
    await page.locator(`th[data-sort="${key}"]`).click();
    const dir = await arrow(key);
    expect(await named(), key).toBe(`${label} ${dir}`);
    return dir;
  };

  expect(await named(), 'unsorted').toBeNull();
  await sortBy('label', 'Study');
  await sortBy('label', 'Study');
  let dir = await sortBy('enroll', 'Enrolled');
  await control(page, 'button[data-column="enroll"]').click();
  expect(await named(), 'Enrolled hidden').toBe(`Enrolled (hidden) ${dir}`);

  dir = await sortBy(shown.MetricID, `${shownLabel(shown)} rate`);
  await control(page, `input[data-metric="${shown.MetricID}"]`).uncheck();
  expect(await named(), 'metric hidden').toBe(`${shownLabel(shown)} rate (hidden) ${dir}`);
  await sortBy(other.MetricID, `${shownLabel(other)} rate`);

  await control(page, 'select[data-groupby]').selectOption('phase');
  await sortBy('label', 'Group');
  dir = await sortBy('meta', 'Studies');
  await control(page, 'select[data-groupby]').selectOption('none');
  expect(await named(), 'ungrouped').toBe(`Studies (hidden) ${dir}`);
});

test('the header\'s buttons, Admin included, stay on the title\'s row while they fit there and otherwise take a row of their own beneath it, right-aligned; the open filter bar sits beside them when there\'s room and on a row beneath them when there isn\'t; and opening Admin closes Config', async ({ app, page }) => {
  // The example portfolio's note shares the title's row (#16), leaving the open bar no room beside the buttons even on
  // the widest page; with a short title and no note it fits there.
  for (const [width, beside, note] of /** @type {Array<[number, boolean, boolean]>} */ ([[1900, true, false], [1900, false, true], [1100, false, true], [440, false, true]])) {
    await page.setViewportSize({ width, height: 600 });
    await page.goto('about:blank');
    if (note) await app.open();
    else {
      await app.openReport('portfolio', { document: (/** @type {any} */ doc) => Object.assign(doc, { title: 'CtQ' }) && void delete doc.config.note });
      await page.locator('#app > .layout').waitFor();
    }
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.locator('#header-controls [data-open="filters"]').click();
    const middle = (/** @type {string} */ s) => page.locator(s).first().evaluate((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; });
    const title = await middle('header.app h1');
    // At 440px the title, the note and the buttons don't fit on one row.
    const heading = /** @type {{ y: number, height: number }} */ (await page.locator('header.app h1').boundingBox());
    for (const button of ['[data-open="filters"]', '[data-open="config"]', '[data-reset]', '[data-open="admin"]']) {
      if (width > 440) expect(Math.abs((await middle(`#header-controls ${button}`)) - title), `${width}px${note ? ', with the note' : ''}: ${button} level with the title`).toBeLessThanOrEqual(2);
      else expect(/** @type {{ y: number }} */ (await page.locator(`#header-controls ${button}`).boundingBox()).y, `${width}px: ${button} on a row beneath the title`).toBeGreaterThanOrEqual(heading.y + heading.height - 4);
    }
    if (width <= 440) {
      const [b, h] = /** @type {Array<{ x: number, width: number }>} */ (await Promise.all(['#header-controls .hbtns', 'header.app'].map((s) => page.locator(s).boundingBox())));
      expect(Math.abs(b.x + b.width - (h.x + h.width)), `${width}px: the buttons right-aligned`).toBeLessThanOrEqual(2);
    }
    const bar = /** @type {{ y: number }} */ (await page.locator('#header-controls .filter-bar').boundingBox());
    const buttons = /** @type {{ y: number, height: number }} */ (await page.locator('#header-controls .hbtns').boundingBox());
    expect(beside ? Math.abs(bar.y + 0 - buttons.y) <= buttons.height : bar.y >= buttons.y + buttons.height, `${width}px${note ? ', with the note' : ''}: the bar ${beside ? 'beside' : 'beneath'} the buttons`).toBe(true);
  }
  const host = page.locator('#header-controls');
  await host.locator('[data-open="config"]').click();
  await expect(host.locator('[data-pop="config"]')).toBeVisible();
  await host.locator('[data-open="admin"]').click();
  await expect(host.locator('[data-pop="admin"]')).toBeVisible();
  await expect(host.locator('[data-pop="config"]'), 'one popover at a time').toBeHidden();
});
