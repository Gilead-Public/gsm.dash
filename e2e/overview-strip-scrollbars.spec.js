// @ts-check
// #61: the overview strip in a browser whose scrollbars take space, as on most desktops; the other specs run with
// Chromium's hidden scrollbars.
import { expect, test } from './fixtures/app.js';
/** @typedef {import('@playwright/test').Page} Page */

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const STRIP = '.overview-strip';

/**
 * The strip's height, whether its tiles share one line, and whether it scrolls sideways.
 * @param {Page} page
 */
const stripBox = (page) =>
  page.locator(STRIP).evaluate((strip) => ({
    height: strip.getBoundingClientRect().height,
    oneLine: new Set([...strip.querySelectorAll('.ov-tile')].map((t) => Math.round(t.getBoundingClientRect().top))).size === 1,
    scrolls: strip.scrollWidth > strip.clientWidth,
  }));

/** Whether the strip's last tile lies wholly inside the strip's own box. @param {Page} page */
const lastTileInView = (page) =>
  page.locator(STRIP).evaluate((strip) => {
    const box = strip.getBoundingClientRect();
    const last = /** @type {Element} */ (strip.lastElementChild).getBoundingClientRect();
    return last.left >= box.left - 1 && last.right <= box.right + 1;
  });

test('61.06: at 1024px, in a browser whose scrollbars take space, the overflowing strip stays one line at most 52px high, and its last tile can be reached by the keyboard and by the mouse wheel, while Ctrl+wheel is left to the browser\'s zoom (#61)', async ({ app, page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await app.open('#view=detailed');
  const reserved = await page.evaluate(() => {
    const probe = Object.assign(document.createElement('div'), { innerHTML: '<div style="width: 300px; height: 1px"></div>' });
    probe.style.cssText = 'position: absolute; width: 100px; height: 40px; overflow-x: scroll';
    document.body.append(probe);
    const taken = probe.offsetHeight - probe.clientHeight;
    probe.remove();
    return taken;
  });
  expect(reserved, 'this browser\'s scrollbars take space, in px').toBeGreaterThan(0);
  const box = await stripBox(page);
  expect([box.oneLine, box.scrolls], 'one line, overflowing').toEqual([true, true]);
  expect(box.height, 'height').toBeLessThanOrEqual(52);
  expect(await lastTileInView(page), 'the last tile starts out of view').toBe(false);

  const tiles = page.locator(`${STRIP} button.ov-tile`);
  await tiles.first().focus();
  for (let i = 1; i < (await tiles.count()); i++) await page.keyboard.press('Tab');
  await expect(tiles.last(), 'Tab reaches the last tile').toBeFocused();
  expect(await lastTileInView(page), 'focused, the last tile is in view').toBe(true);

  await page.locator(STRIP).evaluate((strip) => void (strip.scrollLeft = 0));
  // A wheel event the strip handles is cancelled and moves it; with Ctrl, the browser's zoom, it is left alone.
  const wheel = (/** @type {boolean} */ ctrlKey) =>
    page.locator(STRIP).evaluate((strip, ctrl) => {
      const before = strip.scrollLeft;
      const uncancelled = strip.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, ctrlKey: ctrl, bubbles: true, cancelable: true }));
      const moved = strip.scrollLeft !== before;
      strip.scrollLeft = before;
      return { uncancelled, moved };
    }, ctrlKey);
  expect(await wheel(false), 'a plain wheel scrolls the strip').toEqual({ uncancelled: false, moved: true });
  expect(await wheel(true), 'Ctrl+wheel is left to the browser').toEqual({ uncancelled: true, moved: false });

  await page.locator(`${STRIP} .ov-pop`).hover();
  await page.mouse.wheel(0, 2000);
  await expect.poll(() => lastTileInView(page), 'the wheel brings the last tile into view').toBe(true);
});
