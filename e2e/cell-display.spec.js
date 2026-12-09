// @ts-check
// #47: the portfolio's Config, with Group rows by first, one Cell display of three presets holding every display
// change, and the columns beside the metrics; grouped rows open by default.
import { BUILT_IN_VIEW, expect, readData, test } from './fixtures/app.js';
import { chooseAdmin, chooseHeatmap, chooseView, closeControls, control } from './fixtures/controls.js';
import { visibleLines } from './fixtures/visible.js';
/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
/** @type {Array<{ StudyID: string, params: Record<string, string> }>} */
const studies = portfolio.studies;
/** @type {Array<{ MetricID: string, GroupLevel: string, Active?: boolean, Abbreviation: string }>} */
const catalog = portfolio.metrics;
const shown = catalog.filter((m) => m.Active !== false && m.GroupLevel === 'Site');
const phases = [...new Set(studies.map((s) => s.params.phase))].sort();
const TABLE = '.portfolio-table table.po';

/** @param {Page} page */
const address = (page) => new URL(page.url()).hash;

/**
 * Config's two sections as they read, each heading then its controls' labels; whether the left one sits left of the
 * right; and whether Config holds a Group rows by control.
 * @param {Page} page
 */
async function configColumns(page) {
  await page.locator('#header-controls [data-open="config"]').click();
  const pop = page.locator('#header-controls [data-pop="config"]');
  const read = async (/** @type {string} */ sec) => [
    (await pop.locator(`[data-sec="${sec}"] > .cfg-sec`).textContent())?.trim(),
    ...(await pop.locator(`[data-sec="${sec}"] > .ctl > label`).allTextContents()),
  ];
  const [left, right] = [await read('cells'), await read('columns')];
  const [l, r] = await Promise.all(['[data-sec="cells"]', '[data-sec="columns"]'].map((s) => pop.locator(s).boundingBox()));
  const groupBy = await pop.locator('select[data-groupby]').count();
  await closeControls(page);
  return { left, right, sideBySide: /** @type {any} */ (l).x + /** @type {any} */ (l).width <= /** @type {any} */ (r).x + 0.5, groupBy };
}

/**
 * What the table shows: folded tiles, open cells, shaded cells, trend lines, and cells stacking counts.
 * @param {Page} page
 */
const tableShows = (page) =>
  page.locator(TABLE).evaluate((table) => ({
    tiles: table.querySelectorAll('tbody .otile').length,
    cells: table.querySelectorAll('tbody td .cell').length,
    shaded: table.querySelectorAll('[class*="hot"]').length,
    trends: table.querySelectorAll('tbody tr:not(.distrow) svg').length,
    stacked: table.querySelectorAll('tbody .cell-nums').length,
  }));

/** @param {Page} page */
const pressed = (page) => control(page, 'button[data-display][aria-pressed="true"]').locator.evaluateAll((els) => els.map((e) => e.getAttribute('data-display')));

test('47.01: Config\'s left section, Cells, holds Cell display, then Value and percentage only under Detailed and Custom, then Show in each cell and Heatmap only under Custom; its right section, Columns, holds Study columns, then Metrics; Group rows by is in Filters, not Config; configured metric groups start closed behind a caret, a 24px button the keyboard works, and stay as left while Config closes and reopens; with no groups, or one, the list is open (#47)', async ({ app, page }) => {
  await app.open();
  for (const view of /** @type {const} */ (['compact', 'detailed', 'custom'])) {
    await chooseView(page, view);
    const seen = await configColumns(page);
    const custom = view === 'custom' ? ['Show in each cell', 'Heatmap (also drives column sort)'] : [];
    const pct = view === 'compact' ? [] : ['Value and percentage'];
    expect(seen, view).toEqual({ left: ['Cells', 'Cell display', ...pct, ...custom], right: ['Columns', 'Study columns', 'Metrics'], sideBySide: true, groupBy: 0 });
  }
  await page.locator('#header-controls [data-open="config"]').click();
  expect(await page.locator('#header-controls button[data-column]').allTextContents(), 'Study columns holds the table\'s columns').toEqual(['Study name', 'Enrolled', 'Status']);
  await closeControls(page);
  const filters = await page.locator('#header-controls .filter-bar').evaluate((bar) => [...bar.children].map((el) => el.querySelector('select[data-groupby]') ? 'group rows by' : el.textContent?.trim()));
  expect(filters.at(-1), 'Group rows by closes the Filters bar').toBe('group rows by');

  // Each configured group starts closed behind its caret, which opens that group alone; with no groups, the list is open.
  const pop = page.locator('#header-controls [data-pop="config"]');
  const groupsSeen = () =>
    pop.locator('.mgroup').evaluateAll((gs) => gs.map((g) => [g.querySelector('[data-expand]')?.getAttribute('aria-expanded') ?? 'no caret', /** @type {HTMLElement} */ (g.querySelector('.mgroup-body')).hidden]));
  /** @type {string[]} */
  const names = readData('config.json').groups.map((/** @type {{ name: string }} */ g) => g.name);
  await page.locator('#header-controls [data-open="config"]').click();
  expect(await groupsSeen(), 'every configured group closed').toEqual(names.map(() => ['false', true]));
  const heading = await visibleLines(pop.locator('.mgroup').first().locator('.mgroup-head'));
  expect(heading, 'a closed group\'s heading').toEqual([names[0], expect.stringMatching(/^\d+\/\d+ selected$/)]);
  await pop.locator(`[data-expand="${names[1]}"]`).click();
  expect(await groupsSeen(), 'a caret opens its own group').toEqual(names.map((_, i) => (i === 1 ? ['true', false] : ['false', true])));
  await expect(pop.locator('.mgroup').nth(1).locator('input[data-metric]').first()).toBeVisible();
  // The caret is a comfortable target the keyboard works; groups stay as left when Config closes and reopens, and start
  // closed again after a reload.
  const caret = pop.locator(`[data-expand="${names[2]}"]`);
  const target = /** @type {{ width: number, height: number }} */ (await caret.boundingBox());
  expect(Math.min(target.width, target.height), 'the caret\'s target, in px').toBeGreaterThanOrEqual(24);
  await caret.focus();
  await page.keyboard.press('Enter');
  await expect(caret, 'Enter opens it').toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Space');
  await expect(caret, 'Space closes it').toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Space');
  await closeControls(page);
  await page.locator('#header-controls [data-open="config"]').click();
  expect(await groupsSeen(), 'Config closed and reopened: as left').toEqual(names.map((_, i) => (i === 1 || i === 2 ? ['true', false] : ['false', true])));
  await closeControls(page);
  await page.reload();
  await page.locator('#app > .layout').waitFor();
  await page.locator('#header-controls [data-open="config"]').click();
  expect(await groupsSeen(), 'after a reload').toEqual(names.map(() => ['false', true]));
  await closeControls(page);
  for (const [label, config] of /** @type {Array<[string, object]>} */ ([
    ['no groups configured', {}],
    ['a single group', { groups: [{ name: 'All of them', metrics: readData('portfolio.json').metrics.filter((/** @type {any} */ m) => m.GroupLevel === 'Site' && m.Active !== false).map((/** @type {any} */ m) => m.MetricID) }] }],
  ])) {
    await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config = config) });
    await page.locator('#header-controls [data-open="config"]').click();
    expect(await groupsSeen(), label).toEqual([['no caret', false]]);
    await closeControls(page);
  }
});

test('47.02: Cell display has three buttons, one pressed, Compact by default: Compact shows one rate per metric, Detailed the open cells as defined with no trend or shading, Custom its Show and Heatmap choices; columns sort by the active heatmap, otherwise by rate (#47)', async ({ app, page }) => {
  // A configuration that asks for a trend and a heatmap, which only Custom applies.
  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config = { show: ['num', 'trend'], heatmap: 'rate' }) });
  await page.locator('#app > .layout').waitFor();
  expect(await control(page, 'button[data-display]').locator.allTextContents()).toEqual(['Compact', 'Detailed', 'Custom']);
  expect(await pressed(page), 'by default').toEqual(['compact']);
  const rows = await page.locator(`${TABLE} tbody tr:not(.distrow)`).count();
  const compact = await tableShows(page);
  expect(compact, 'Compact: one tile per metric and row, unshaded').toEqual({ tiles: rows * shown.length, cells: 0, shaded: 0, trends: 0, stacked: 0 });
  const tile = page.locator(`${TABLE} tbody tr.total .otile`).first();
  await expect(tile, 'a tile holds one value').toHaveText(/^\s*[\d.,]+%?\s*$/);

  await chooseView(page, 'detailed');
  expect(await pressed(page)).toEqual(['detailed']);
  expect(await tableShows(page), 'Detailed: open cells as defined, no trend, no shading').toEqual({ tiles: 0, cells: rows * shown.length, shaded: 0, trends: 0, stacked: 0 });
  const metric = shown[1];
  await page.locator(`th[data-sort="${metric.MetricID}"]`).click();
  await expect(page.locator('.portfolio-table .showing'), 'Detailed sorts by rate').toContainText(`sorted by ${metric.Abbreviation} rate`);

  await chooseView(page, 'custom');
  expect(await pressed(page)).toEqual(['custom']);
  const custom = await tableShows(page);
  expect([custom.cells, custom.stacked, custom.trends > 0, custom.shaded > 0], 'Custom: the configured cells, trend and heatmap').toEqual([rows * shown.length, rows * shown.length, true, true]);
  await expect(page.locator('.portfolio-table .showing'), 'Custom sorts by the heatmap\'s measure').toContainText(`sorted by ${metric.Abbreviation} rate`);
  await chooseHeatmap(page, 'num');
  await expect(page.locator('.portfolio-table .showing')).toContainText(`sorted by ${metric.Abbreviation} numerator`);
  await chooseView(page, 'detailed');
  await expect(page.locator('.portfolio-table .showing'), 'back in Detailed, by rate').toContainText(`sorted by ${metric.Abbreviation} rate`);
  expect((await tableShows(page)).shaded, 'Detailed with a heatmap set').toBe(0);
});

test('47.03: choosing a grouping opens every group; a click closes or reopens one; closed groups survive a reload, a study link and its back link; a new grouping or Reset opens them all (#47)', async ({ app, page }) => {
  await app.open();
  await control(page, 'select[data-groupby]').selectOption('phase');
  await expect(page.locator(`${TABLE} tr.study.child`), 'every group open').toHaveCount(studies.length);
  const [first, second] = phases;
  await page.locator(`tr[data-bucket="${first}"] td.grp`).click();
  const inFirst = studies.filter((s) => s.params.phase === first).length;
  await expect(page.locator(`${TABLE} tr.study.child`), `${first} closed`).toHaveCount(studies.length - inFirst);
  expect(new URLSearchParams(address(page).slice(1)).getAll('collapse')).toEqual([first]);
  const left = page.url();
  await page.reload();
  await page.locator('#app > .layout').waitFor();
  await expect(page.locator(`${TABLE} tr.study.child`), 'reload').toHaveCount(studies.length - inFirst);
  const linked = /** @type {{ StudyID: string }} */ (studies.find((s) => s.params.phase === second));
  await page.locator(`#app .portfolio-table a[data-study="${linked.StudyID}"]`).click();
  await page.locator(`#app > [data-study="${linked.StudyID}"] .card`).first().waitFor();
  await page.locator('#app a.back').click();
  await page.locator('#app > .layout').waitFor();
  expect(page.url(), 'back link').toBe(left);
  await expect(page.locator(`${TABLE} tr.study.child`), 'back link').toHaveCount(studies.length - inFirst);
  await page.locator(`tr[data-bucket="${first}"] td.grp`).click();
  await expect(page.locator(`${TABLE} tr.study.child`), `${first} reopened`).toHaveCount(studies.length);
  await page.locator(`tr[data-bucket="${first}"] td.grp`).click();

  await control(page, 'select[data-groupby]').selectOption('status');
  await expect(page.locator(`${TABLE} tr.study.child`), 'a new grouping opens every group').toHaveCount(studies.length);
  expect(new URLSearchParams(address(page).slice(1)).has('collapse')).toBe(false);
  await page.locator(`${TABLE} tr[data-bucket] td.grp`).first().click();
  await control(page, '[data-reset]').click();
  await control(page, 'select[data-groupby]').selectOption('phase');
  await expect(page.locator(`${TABLE} tr.study.child`), 'after Reset, every group open').toHaveCount(studies.length);
});

test('47.04: a configured Cell display of compact, detailed or custom opens the report in it, any other value is refused, and an old address\'s View and cell mode open the matching preset, rewritten in the new form (#47)', async ({ app, page }) => {
  for (const view of ['compact', 'detailed', 'custom']) {
    await page.goto('about:blank');
    await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config = { view }) });
    await page.locator('#app > .layout').waitFor();
    expect(await pressed(page), `configured ${view}`).toEqual([view]);
  }
  for (const view of ['overview', 'details', 'mixed']) {
    await page.goto('about:blank');
    await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config = { view }) });
    await expect(page.getByRole('alert').getByRole('heading'), `configured ${view}`).toHaveText("This report can't be shown");
    await expect(page.getByRole('alert'), `configured ${view}`).toContainText('config.view');
  }
  // The rewrites are against the built-in Cell display, Compact. Under the sub-path, an override is a route: drop the
  // last one first.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  for (const [old, view, rewritten] of [
    ['#view=overview', 'compact', ''],
    ['#view=details', 'detailed', '#view=detailed'],
    ['#view=details&cell=custom', 'custom', '#view=custom'],
    [`#group=phase&expand=${phases[0]}`, 'compact', '#group=phase'],
  ]) {
    await page.goto('about:blank');
    await app.open(old, BUILT_IN_VIEW);
    expect([await pressed(page), address(page)], old).toEqual([[view], rewritten]);
  }
  await expect(page.locator(`${TABLE} tr.study.child`), 'an old address\'s open groups are ignored: every group open').toHaveCount(studies.length);
});

test('47.05: Config under each Cell display, as a popover and as a side panel, for visual comparison with this issue\'s Scope (#47)', async ({ app, page, evidence }) => {
  await app.open();
  for (const panel of ['popover', 'side']) {
    if (panel === 'side') await chooseAdmin(page, 'cfgpanel', 'side');
    for (const view of /** @type {const} */ (['compact', 'detailed', 'custom'])) {
      await chooseView(page, view);
      await page.locator('#header-controls [data-open="config"]').click();
      await expect(page.locator('#header-controls [data-pop="config"]')).toBeVisible();
      await page.waitForTimeout(250);
      await evidence.shot(page, `Config as a ${panel === 'side' ? 'side panel' : 'popover'}, ${view}`);
      await closeControls(page);
    }
  }
});

test('47.06: Config stays inside the window when it is narrow or zoomed in, at 760 and 480 px wide, and below 640 px its two sections stack (#47)', async ({ app, page }) => {
  for (const width of [760, 480]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('about:blank');
    await app.open();
    await page.locator('#header-controls [data-open="config"]').click();
    const pop = page.locator('#header-controls [data-pop="config"]');
    const box = /** @type {{ x: number, width: number }} */ (await pop.boundingBox());
    expect([Math.round(box.x) >= 0, box.x + box.width <= width + 0.5], `${width}px: inside the window`).toEqual([true, true]);
    const [cells, columns] = /** @type {Array<{ y: number, height: number }>} */ (await Promise.all(['cells', 'columns'].map((s) => pop.locator(`[data-sec="${s}"]`).boundingBox())));
    expect(cells.y + cells.height <= columns.y + 0.5, `${width}px: the sections stacked`).toBe(width < 640);
    await closeControls(page);
  }
});

/**
 * Where each figure of a metric cell sits: in Detailed, the count and its percentage; in Custom, the counts, the rate
 * and the trend. `beside` and `below` compare the percentage or rate with the count; `line` is the width the count
 * and the percentage or rate take together, with the cell's padding.
 * @param {import('@playwright/test').Locator} cells
 */
const cellLayout = (cells) =>
  cells.evaluateAll((tds) =>
    tds.map((td) => {
      const box = td.getBoundingClientRect();
      const style = getComputedStyle(td);
      const main = td.querySelector('.cell-main');
      const textOf = (/** @type {Element} */ el) => {
        const node = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
        if (!node) return null;
        const r = document.createRange();
        r.selectNodeContents(node);
        return r.getBoundingClientRect();
      };
      const count = main ? textOf(main) : td.querySelector('.cell-nums')?.getBoundingClientRect() ?? null;
      const second = (main ? main.querySelector('.pc') : td.querySelector('.cell-rate'))?.getBoundingClientRect() ?? null;
      const spark = td.querySelector('.spark')?.getBoundingClientRect() ?? null;
      const line = count && second ? Math.max(second.right, count.right) - Math.min(second.left, count.left) : 0;
      return {
        text: /** @type {HTMLElement} */ (td).innerText.replace(/\s+/g, ' ').trim(),
        pair: !!(count && second),
        beside: !!(count && second) && second.top < /** @type {DOMRect} */ (count).bottom - 2 && second.left >= /** @type {DOMRect} */ (count).right - 1,
        below: !!(count && second) && second.top >= /** @type {DOMRect} */ (count).bottom - 1,
        trendBelow: !spark || !count || spark.top >= Math.max(count.bottom, second?.bottom ?? 0) - 1,
        line: line + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
        height: box.height,
      };
    }),
  );

test('47.07: Value and percentage has two buttons, Side by side by default; Detailed puts a percentage beside its count, beneath it only when its column is too narrow, or beneath it when Stacked, a rate alone and a missing value unchanged; Custom keeps the rate beneath both counts, beside one count when Side by side, the trend beneath, its columns no wider than they need; Compact is unchanged; the choice survives a reload, the saved view and a study report\'s back link, the address carries it only when Stacked, and Reset returns Side by side (#47)', async ({ app, page }) => {
  const [first, second] = studies;
  const sdsc = 'Analysis_kri0006';
  const wc = 'Analysis_ctq0001';
  await app.open('#view=detailed', {
    summary: (/** @type {any} */ summary) => {
      // An oversized pair for the first study's SDSC, and no counts at all for the second study's WC.
      const rows = summary.counts.filter((/** @type {any} */ r) => r.StudyID === first.StudyID && r.MetricID === sdsc);
      Object.assign(rows.reduce((/** @type {any} */ a, /** @type {any} */ r) => (r.SnapshotDate > a.SnapshotDate ? r : a)), { Numerator: 1234567, Denominator: 1234567 });
      summary.counts = summary.counts.filter((/** @type {any} */ r) => !(r.StudyID === second.StudyID && r.MetricID === wc));
    },
  });
  const pressed = () => page.locator('#header-controls button[data-pct]').evaluateAll((bs) => bs.map((b) => [b.textContent?.trim(), b.getAttribute('aria-pressed')]));
  await page.locator('#header-controls [data-open="config"]').click();
  expect(await pressed(), 'two buttons, Side by side pressed').toEqual([['Side by side', 'true'], ['Stacked', 'false']]);
  await closeControls(page);
  expect(address(page), 'Side by side: not in the address').not.toContain('pct');

  const column = async (/** @type {string} */ id) => page.locator(`${TABLE} thead tr.cols th.metric`).evaluateAll((ths, m) => ths.findIndex((t) => t.getAttribute('data-sort') === m), id);
  const rowCells = (/** @type {string} */ study) => page.locator(`${TABLE} tbody tr.study[data-hl="${study}"] td.metric`);
  const detailed = async () => {
    const all = await cellLayout(page.locator(`${TABLE} tbody tr.study td.metric`));
    const big = (await cellLayout(rowCells(first.StudyID)))[await column(sdsc)];
    const missing = (await cellLayout(rowCells(second.StudyID)))[await column(wc)];
    return { all, big, missing };
  };
  const side = await detailed();
  const pairs = side.all.filter((c) => c.pair && c.text !== side.big.text);
  expect(pairs.length, 'count-and-percentage cells').toBeGreaterThan(20);
  expect(pairs.every((c) => c.beside), 'Detailed, Side by side: each percentage beside its count').toBe(true);
  expect([side.big.text, side.big.below], 'Detailed, Side by side: an oversized pair wraps beneath only because its column is too narrow').toEqual(['1,234,567 (100.0%)', true]);
  expect(side.missing.text, 'a missing value').toBe('—');

  await control(page, 'button[data-pct="below"]').click();
  await closeControls(page);
  const stacked = await detailed();
  expect(stacked.all.filter((c) => c.pair).every((c) => c.below), 'Detailed, Stacked: each percentage beneath its count').toBe(true);
  const alone = (/** @type {Awaited<ReturnType<typeof detailed>>} */ d) => d.all.filter((c) => !c.pair).map((c) => [c.text, Math.round(c.height)]);
  expect(alone(stacked).map(([t]) => t), 'Detailed: rates alone and missing values, the same text').toEqual(alone(side).map(([t]) => t));
  expect(side.all.filter((c) => !c.pair).length, 'rates alone and missing values exist').toBeGreaterThan(5);
  expect(address(page), 'Stacked: in the address').toContain('pct=below');

  await page.unrouteAll({ behavior: 'ignoreErrors' });

  // Custom: with both counts the rate stays beneath; with one count it sits beside under Side by side.
  const columnWidths = () => page.locator(`${TABLE} thead tr.cols th.metric`).evaluateAll((ths) => ths.map((t) => t.getBoundingClientRect().width));
  for (const [shows, both] of /** @type {Array<[string, boolean]>} */ ([['show=num&show=den&show=rate&show=trend', true], ['show=num&show=rate&show=trend', false], ['show=den&show=rate&show=trend', false], ['show=num&show=rate', false]])) {
    /** @type {number[]} */
    let stackedWidths = [];
    for (const pct of ['below', 'beside']) {
      await page.goto('about:blank');
      await app.open(`#view=custom&${shows}${pct === 'below' ? '&pct=below' : ''}`);
      const all = await cellLayout(page.locator(`${TABLE} tbody tr:not(.distrow) td.metric`));
      const cells = all.filter((c) => c.pair);
      const widths = await columnWidths();
      if (pct === 'below') stackedWidths = widths;
      const what = `Custom, ${shows}, ${pct === 'below' ? 'Stacked' : 'Side by side'}`;
      expect(cells.length, `${what}: cells`).toBeGreaterThan(20);
      expect(cells.every((c) => (both || pct === 'below' ? c.below : c.beside)), `${what}: the rate ${both || pct === 'below' ? 'beneath' : 'beside'} the count`).toBe(true);
      expect(cells.every((c) => c.trendBelow), `${what}: the trend beneath`).toBe(true);
      // Side by side, a column is as wide as Stacked made it, or its widest count-and-rate line: the trend beneath adds
      // nothing to its width.
      if (!both && pct === 'beside') {
        const lines = widths.map((_, i) => Math.max(0, ...all.filter((_, j) => j % widths.length === i).map((c) => c.line)));
        expect(widths.filter((w, i) => w > Math.max(stackedWidths[i], lines[i]) + 2).length, `${what}: no column wider than Stacked or its widest line`).toBe(0);
      }
    }
  }

  // A single figure, a rate or a count alone, has nothing beside it: it keeps the table's right alignment under both.
  for (const shows of ['show=rate', 'show=num', 'show=rate&show=trend']) {
    const placed = async (/** @type {string} */ pct) => {
      await page.goto('about:blank');
      await app.open(`#view=custom&${shows}${pct}`);
      return page.locator(`${TABLE} tbody tr:not(.distrow) td.metric`).evaluateAll((tds) =>
        tds.map((td) => {
          const edge = td.getBoundingClientRect().right - parseFloat(getComputedStyle(td).paddingRight);
          return Math.round(edge - /** @type {Element} */ (td.querySelector('.cell > span')).getBoundingClientRect().right);
        }),
      );
    };
    const side = await placed('');
    expect(side.every((gap) => Math.abs(gap) <= 1), `Custom, ${shows}, Side by side: each figure at its cell's right edge`).toBe(true);
    expect(side, `Custom, ${shows}: the same under Stacked`).toEqual(await placed('&pct=below'));
  }

  // Compact looks the same under both.
  const compact = async (/** @type {string} */ hash) => {
    await page.goto('about:blank');
    await app.open(hash);
    return page.locator(`${TABLE} tbody tr:not(.distrow) td`).evaluateAll((tds) => tds.map((td) => `${/** @type {HTMLElement} */ (td).innerText.trim()} ${Math.round(td.getBoundingClientRect().width)}x${Math.round(td.getBoundingClientRect().height)}`));
  };
  expect(await compact('#view=compact&pct=below'), 'Compact, Stacked against Side by side').toEqual(await compact('#view=compact'));

  // The choice survives a reload, the saved view and a study report's back link; Reset returns Side by side.
  await page.goto('about:blank');
  await app.open('#view=detailed');
  await control(page, 'button[data-pct="below"]').click();
  await closeControls(page);
  await page.reload();
  await page.locator('#app > .layout').waitFor();
  await page.locator('#header-controls [data-open="config"]').click();
  expect(await pressed(), 'after a reload').toEqual([['Side by side', 'false'], ['Stacked', 'true']]);
  await closeControls(page);
  await page.goto(page.url().split('#')[0]);
  await page.locator('#app > .layout').waitFor();
  expect(address(page), 'the saved view, opened with no address').toContain('pct=below');
  const link = page.locator(`${TABLE} tbody a[data-study="${first.StudyID}"]`);
  expect(await link.getAttribute('href'), 'the study link carries it').toContain('pct=below');
  await link.click();
  await page.locator('#app > .study-page').waitFor();
  expect(await page.locator('#app .back').getAttribute('href'), 'the study report\'s back link carries it').toContain('pct=below');
  await page.locator('#app .back').click();
  await page.locator('#app > .layout').waitFor();
  expect(address(page), 'back from a study report').toContain('pct=below');
  expect((await cellLayout(page.locator(`${TABLE} tbody tr.study td.metric`))).filter((c) => c.pair).every((c) => c.below), 'back from a study report: Stacked').toBe(true);
  await control(page, '[data-reset]').click();
  await page.locator('#header-controls [data-open="config"]').click();
  expect(await pressed(), 'Reset').toEqual([['Side by side', 'true'], ['Stacked', 'false']]);
  await closeControls(page);
  expect(address(page), 'Reset: not in the address').not.toContain('pct');

  // An unknown value in a link carries no view: the saved view, a filter included, opens and is kept.
  const phase = phases[0];
  await control(page, `button[data-filter="phase"][data-value="${phase}"]`).click();
  await closeControls(page);
  expect(address(page), 'a filter saved with the view').toContain(`phase=${phase}`);
  const bare = page.url().split('#')[0];
  await page.goto('about:blank');
  await page.goto(`${bare}#pct=bogus`);
  await page.locator('#app > .layout').waitFor();
  expect(address(page), 'pct=bogus: the saved view opens').toContain(`phase=${phase}`);
  await page.goto('about:blank');
  await page.goto(bare);
  await page.locator('#app > .layout').waitFor();
  expect(address(page), 'and is kept').toContain(`phase=${phase}`);
});
