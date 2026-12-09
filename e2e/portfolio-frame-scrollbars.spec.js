// @ts-check
// #62: the portfolio's one-screen frame in a browser whose scrollbars take space, as on most desktops; the other specs
// run with Chromium's hidden scrollbars.
import { expect, offered, readData, test } from './fixtures/app.js';

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

test('62.12: with scrollbars that take space, a one-study table shows whole without its frame scrolling, in a short window too, and a short window\'s full table leaves about three study rows below the stuck rows (#62)', async ({ app, page }) => {
  /** The frame's horizontal scrollbar, whether it scrolls down, and the room below the stuck rows. */
  const frame = () =>
    page.locator('.portfolio-table .tblwrap').evaluate((node) => {
      const el = /** @type {HTMLElement} */ (node);
      const f = el.getBoundingClientRect();
      const stuck = Math.max(...['thead th.grp', 'tr.total td.grp', 'tr.distrow td.grp'].map((s) => el.querySelector(`table.po ${s}`)?.getBoundingClientRect().bottom ?? 0));
      return { bar: el.offsetHeight - el.clientHeight - el.clientTop * 2, wide: el.scrollWidth > el.clientWidth, scrolls: el.scrollHeight > el.clientHeight, room: f.top + el.clientTop + el.clientHeight - stuck };
    });
  for (const height of [640, 360]) {
    await page.setViewportSize({ width: 1024, height });
    await page.goto('about:blank');
    await app.open('#view=detailed&filter.study=STUDY003');
    const one = await frame();
    expect(one.wide && one.bar > 0, `${height}px, one study: a horizontal scrollbar takes space`).toBe(true);
    expect(one.scrolls, `${height}px, one study: the frame doesn't scroll down`).toBe(false);
  }
  await page.goto('about:blank');
  await app.open('#view=detailed');
  const all = await frame();
  expect(all.bar > 0 && all.scrolls, '360px, every study: a scrollbar takes space, and the frame scrolls').toBe(true);
  expect(all.room, '360px, every study: room below the stuck rows').toBeGreaterThanOrEqual(119.5);
});

test('62.12: resized in place across the width at which a horizontal scrollbar appears, and back, the frame keeps a one-study table whole, with no resize-loop error (#62)', async ({ app, page }) => {
  await page.addInitScript(() => {
    /** @type {any} */ (window).errors = [];
    addEventListener('error', (e) => /** @type {any} */ (window).errors.push(e.message));
  });
  // Six metrics, so the table is narrower than the page at its widest.
  const ids = offered(readData('portfolio.json').metrics.filter((/** @type {any} */ m) => m.GroupLevel === 'Site' && m.Active !== false)).map((/** @type {any} */ m) => m.MetricID);
  await page.setViewportSize({ width: 1200, height: 360 });
  await app.open(`#view=compact&filter.study=STUDY003&${ids.slice(6).map((id) => `hide=${id}`).join('&')}`);
  const table = await page.locator('.portfolio-table table.po').evaluate((t) => t.getBoundingClientRect().width);
  const narrow = Math.floor(table) - 20;
  expect(narrow, 'a width at which the table is wider than its frame').toBeLessThan(1200 - 100);
  for (const width of [narrow, 1200, narrow, 1200]) {
    await page.setViewportSize({ width, height: 360 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const f = await page.locator('.portfolio-table .tblwrap').evaluate((node) => {
      const el = /** @type {HTMLElement} */ (node);
      return { bar: el.offsetHeight - el.clientHeight - el.clientTop * 2, scrolls: el.scrollHeight > el.clientHeight };
    });
    expect(f.bar > 0, `${width}px: a horizontal scrollbar only when the table is wider than the frame`).toBe(width === narrow);
    expect(f.scrolls, `${width}px: the one study whole`).toBe(false);
  }
  expect(await page.evaluate(() => /** @type {any} */ (window).errors), 'no errors').toEqual([]);
});
