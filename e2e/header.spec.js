// @ts-check
// #24: the reports' headers, and the portfolio's status line below its table.
import { expect, offered, readData, test } from './fixtures/app.js';
import { expectSeen, visibleLines } from './fixtures/visible.js';
import { shownMetrics } from '../test/qual/pooling.js';
import { chooseAdmin, chooseHeatmap, chooseView, control } from './fixtures/controls.js';
/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
/** @type {Array<{ StudyID: string, params: Record<string, string> }>} */
const studies = portfolio.studies;
const metrics = offered(shownMetrics(portfolio.metrics));


/**
 * What a report's header shows: its visible text, one entry per line, and whether its logo is drawn from data inside the
 * report.
 * @param {Page} page
 */
async function header(page) {
  const head = page.locator('header.app');
  const logo = head.locator('img.logo');
  await expect(logo).toHaveCount(1);
  await expectSeen(logo, 'the logo can be seen');
  return {
    text: await visibleLines(head),
    logo: await logo.evaluate((img) => ({
      named: Boolean(img.getAttribute('alt')?.trim()),
      drawn: /** @type {HTMLImageElement} */ (img).complete && /** @type {HTMLImageElement} */ (img).naturalWidth > 0,
      inline: (img.getAttribute('src') ?? '').startsWith('data:image/png;base64,'),
      height: Math.round(img.getBoundingClientRect().height),
    })),
  };
}

/**
 * Opens a report with its document's title set, or left out when `title` is undefined, and waits for its data.
 * @param {any} app
 * @param {Page} page
 * @param {string} name `portfolio` or a StudyID
 * @param {unknown} [title]
 */
async function openTitled(app, page, name, title) {
  const overrides = title === undefined ? undefined : { document: (/** @type {any} */ doc) => void (doc.title = title) };
  await app.openReport(name, overrides);
}

test('24.02: each report\'s header shows the logo and the document\'s title, or "gsm.dash" without one, with no page tag or metadata line, and the browser tab shows the title, after the StudyID on a study report (#24)', async ({ app, page }) => {
  const logo = { named: true, drawn: true, inline: true, height: 32 };
  const study = studies[0].StudyID;
  for (const [title, shown] of /** @type {const} */ ([[undefined, 'gsm.dash'], ['CtQ Dashboard', 'CtQ Dashboard']])) {
    await openTitled(app, page, 'portfolio', title);
    await page.locator('#app > .layout').waitFor();
    // The example configuration's note sits beside the title (#16).
    expect(await header(page), `portfolio, title ${title}`).toEqual({ text: [shown, readData('config.json').note, 'Filters & grouping', 'Config', 'Reset', 'Admin'], logo });
    expect(await page.title(), `portfolio tab, title ${title}`).toBe(shown);
    await openTitled(app, page, study, title);
    await page.locator('#app .tile').first().waitFor();
    expect(await header(page), `study report, title ${title}`).toEqual({ text: [shown, 'Config', 'Reset cards', 'Admin'], logo });
    expect(await page.title(), `study tab, title ${title}`).toBe(`${study} · ${shown}`);
  }
  await expect(page.locator('header.app .tag, #page-tag, #meta')).toHaveCount(0);
});

test('the logo sits on a white circle in the dark theme, Admin\'s or the system\'s, and the header\'s layout is the same in both themes', async ({ app, page }) => {
  await app.open();
  const read = () =>
    page.locator('header.app img.logo').evaluate((img) => {
      const s = getComputedStyle(img);
      const r = img.getBoundingClientRect();
      const title = /** @type {Element} */ (document.querySelector('header.app h1')).getBoundingClientRect();
      return { backing: s.backgroundColor, ring: s.boxShadow, round: s.borderRadius, box: [r.x, r.y, r.width, r.height].map(Math.round), title: Math.round(title.x) };
    });
  await chooseAdmin(page, 'theme', 'light');
  const light = await read();
  expect(light.backing, 'light: no backing').toBe('rgba(0, 0, 0, 0)');
  await chooseAdmin(page, 'theme', 'dark');
  const dark = await read();
  expect([dark.backing, dark.ring, dark.round], 'dark: a white circle').toEqual(['rgb(255, 255, 255)', 'rgb(255, 255, 255) 0px 0px 0px 4px', '50%']);
  expect([dark.box, dark.title], 'the same layout').toEqual([light.box, light.title]);
  await chooseAdmin(page, 'theme', 'auto');
  await page.emulateMedia({ colorScheme: 'dark' });
  expect((await read()).backing, 'Auto, with the system dark').toBe('rgb(255, 255, 255)');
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
  await app.open();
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
      `^${kept.length} / ${studies.length} studies · ${metrics.length - 1} / ${metrics.length} metrics · sorted by ${sortBy.Abbreviation} \\S+ [↑↓]$`,
    ),
  );
});

test('24.02: the status line names every active sort and its direction, marking a sort whose column is hidden (#24)', async ({ app, page }) => {
  await app.open();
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

  await sortBy(shown.MetricID, `${shown.Abbreviation} rate`);
  await chooseHeatmap(page, 'num');
  dir = await arrow(shown.MetricID);
  expect(await named(), 'heatmap Numerator').toBe(`${shown.Abbreviation} numerator ${dir}`);
  await control(page, `input[data-metric="${shown.MetricID}"]`).uncheck();
  expect(await named(), 'metric hidden').toBe(`${shown.Abbreviation} numerator (hidden) ${dir}`);
  await sortBy(other.MetricID, `${other.Abbreviation} numerator`);

  await control(page, 'select[data-groupby]').selectOption('phase');
  await sortBy('label', 'Group');
  dir = await sortBy('meta', 'Studies');
  await control(page, 'select[data-groupby]').selectOption('none');
  expect(await named(), 'ungrouped').toBe(`Studies (hidden) ${dir}`);
});

test('the header\'s buttons, Admin included, stay on the title\'s row at any width; the open filter bar sits beside them when there\'s room and on a row beneath them when there isn\'t; and opening Admin closes Config', async ({ app, page }) => {
  // The example portfolio's note shares the title's row (#16), leaving the open bar no room beside the buttons even on
  // the widest page; without a note it fits there.
  for (const [width, beside, note] of /** @type {Array<[number, boolean, boolean]>} */ ([[1900, true, false], [1900, false, true], [1100, false, true], [700, false, true]])) {
    await page.setViewportSize({ width, height: 600 });
    await page.goto('about:blank');
    await app.open('', note ? undefined : { config: (/** @type {any} */ c) => void delete c.note });
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.locator('#header-controls [data-open="filters"]').click();
    const middle = (/** @type {string} */ s) => page.locator(s).first().evaluate((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; });
    const title = await middle('header.app .logo');
    for (const button of ['[data-open="filters"]', '[data-open="config"]', '[data-reset]', '[data-open="admin"]']) {
      expect(Math.abs((await middle(`#header-controls ${button}`)) - title), `${width}px${note ? ', with the note' : ''}: ${button} level with the title`).toBeLessThanOrEqual(2);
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
