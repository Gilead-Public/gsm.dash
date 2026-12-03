// @ts-check
// The KRI flag bars (#32): six flag levels in order, a tick at the middle of Green, each count inside its segment where
// it fits, and no key.
import { expect, readData, test } from './fixtures/app.js';
import { card, SEPARATE } from './fixtures/tiles.js';
import { contrastFailures } from './fixtures/contrast.js';
/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
const study = portfolio.studies[0];
const ORDER = ['red-below', 'amber-below', 'green', 'amber-above', 'red-above', 'na'];
/** @param {string} id */
const metricId = (id) => portfolio.metrics.find((/** @type {any} */ m) => m.ID === id).MetricID;
const AE = metricId('kri0001');
/** @param {any} snap @param {string} id */
const sitesOf = (snap, id) => snap.results.filter((/** @type {any} */ r) => r.GroupLevel === 'Site' && r.MetricID === metricId(id));

/** kri0001's sites at every flag level: twelve green, and one at each other level. */
const everyLevel = {
  snapshot: (/** @type {any} */ snap) => {
    const flags = [-2, -1, 1, 2, null];
    const rows = snap.results.filter((/** @type {any} */ r) => r.GroupLevel === 'Site' && r.MetricID === AE);
    rows.forEach((/** @type {any} */ r, /** @type {number} */ i) => {
      r.Flag = i < flags.length ? flags[i] : 0;
    });
  },
};

/**
 * Every flag bar as drawn, by widget id: whether a key shows, and each segment's level, box and hover, its count's box
 * and text where one is drawn, how wide its count would be (measured on a probe), and the marks before and after it.
 * @param {Page} page
 */
const barsOf = (page) =>
  page.locator('.panel-part.kri').evaluateAll((parts) =>
    Object.fromEntries(
      parts.map((part) => {
        const box = (/** @type {Element} */ e) => {
          const r = e.getBoundingClientRect();
          return { left: r.left, right: r.right, width: r.width };
        };
        const segments = [...(part.querySelector('.flag-bar')?.children ?? [])].map((seg) => {
          const n = seg.querySelector('.n');
          const shown = Boolean(n?.checkVisibility() && n.getBoundingClientRect().width > 0);
          const probe = seg.appendChild(document.createElement('span'));
          probe.className = 'n';
          probe.textContent = seg.getAttribute('data-count');
          const needs = probe.getBoundingClientRect().width;
          probe.remove();
          const marks = ['::before', '::after'].map((p) => {
            const s = getComputedStyle(seg, p);
            return s.content === 'none' ? null : { centre: Number.parseFloat(s.left) + Number.parseFloat(s.marginLeft) + Number.parseFloat(s.width) / 2, top: s.top, bottom: s.bottom, height: s.height };
          });
          return { level: seg.getAttribute('data-flag'), seg: box(seg), count: n && shown ? { ...box(n), text: n.textContent } : null, needs, tip: seg.getAttribute('data-tip') ?? '', marks };
        });
        return [part.getAttribute('data-card'), { key: part.querySelectorAll('ul, li, .flag-key').length, segments }];
      }),
    ),
  );

/**
 * Checks every bar's counts: one shows exactly where it fits inside its segment with 5px either side, and every
 * segment's hover gives its count. Returns how many counts don't show.
 * @param {Awaited<ReturnType<typeof barsOf>>} bars
 * @param {string} what
 */
const expectCountsFitted = (bars, what) => {
  let hidden = 0;
  for (const [id, bar] of Object.entries(bars)) {
    for (const s of bar.segments) {
      const where = `${what}: ${id} ${s.level}`;
      expect(s.count !== null, `${where}, ${s.needs.toFixed(1)}px count in a ${s.seg.width.toFixed(1)}px segment`).toBe(s.needs + 10 <= s.seg.width + 0.01);
      if (s.count) {
        expect(s.count.left, `${where}: 5px from its left`).toBeGreaterThanOrEqual(s.seg.left + 5 - 0.5);
        expect(s.count.right, `${where}: 5px from its right`).toBeLessThanOrEqual(s.seg.right - 5 + 0.5);
      } else hidden++;
      expect(s.tip, `${where}: its hover gives its count`).toMatch(/<br>\d+ of \d+ sites \(\d+\.\d%\)$/);
    }
  }
  return hidden;
};

test.describe('the KRI flag bars', () => {
  test('32.10: each flag bar runs red below expected, amber below, green, amber above, red above, then no flag, each level with sites once; a tick marks the middle of green just above and below the bar; and no key shows, as configured and on each metric\'s own panel (#32)', async ({ app, page }) => {
    for (const hash of ['', SEPARATE]) {
      const what = hash ? 'own panels' : 'as configured';
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, everyLevel, hash);
      const bars = await barsOf(page);
      expect(Object.keys(bars).length, `${what}: the standard KRIs' bars`).toBe(9);
      expect(bars.kri0001.segments.map((s) => s.level), `${what}: kri0001, a site at every level`).toEqual(ORDER);
      for (const [id, bar] of Object.entries(bars)) {
        const levels = bar.segments.map((s) => s.level);
        expect(levels, `${what}: ${id}'s levels in order, once each`).toEqual(ORDER.filter((l) => levels.includes(l)));
        expect(bar.key, `${what}: ${id} has no key`).toBe(0);
        for (const s of bar.segments) {
          if (s.level !== 'green') {
            expect(s.marks, `${what}: ${id} ${s.level} has no tick`).toEqual([null, null]);
            continue;
          }
          const [above, below] = s.marks;
          expect([above?.top, above?.height, below?.bottom, below?.height], `${what}: ${id}'s tick, 4px above and below the bar`).toEqual(['-4px', '4px', '-4px', '4px']);
          for (const m of [above, below]) expect(Math.abs((m?.centre ?? 0) - s.seg.width / 2), `${what}: ${id}'s tick at green's middle`).toBeLessThan(0.5);
        }
      }
    }
  });

  test('32.10: a count shows inside its segment only where it fits with 5px either side; a narrower bar leaves the counts that no longer fit to their hovers, and widening it brings them back (#32)', async ({ app, page }) => {
    await app.openStudy(study.StudyID, everyLevel);
    const wide = expectCountsFitted(await barsOf(page), 'as drawn');
    const style = await page.addStyleTag({ content: '.panel-part.kri > .part-body { width: 140px; }' });
    await expect.poll(async () => (await barsOf(page)).kri0001.segments.find((s) => s.level === 'red-below')?.count, 'kri0001\'s 1-site segment leaves its count to the hover').toBeNull();
    const narrow = expectCountsFitted(await barsOf(page), 'at 140px');
    expect(narrow, 'more counts left to the hover at 140px').toBeGreaterThan(wide);
    expect((await barsOf(page)).kri0001.segments.find((s) => s.level === 'green')?.count?.text, 'twelve green sites still show their count').toBe('12');
    await style.evaluate((el) => /** @type {Element} */ (el).remove());
    await expect.poll(async () => Object.values(await barsOf(page)).flatMap((b) => b.segments).filter((s) => !s.count).length, 'the counts come back').toBe(wide);
    expect(expectCountsFitted(await barsOf(page), 'widened again')).toBe(wide);
  });

  test('32.10: every count on a flag bar has at least 4.5:1 contrast with its segment, in the light and dark themes (#32)', async ({ app, page }) => {
    for (const hash of ['#theme=light', '#theme=dark']) {
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, everyLevel, hash);
      const counted = await page.locator('.flag-bar > i .n').evaluateAll((els) => [...new Set(els.map((e) => /** @type {Element} */ (e.parentElement).className))].sort());
      expect(counted, `${hash}: a count on every colour`).toEqual(['flag-amber', 'flag-green', 'flag-na', 'flag-red']);
      expect((await contrastFailures(page, '.flag-bar')).filter((f) => f.startsWith('text ')), hash).toEqual([]);
    }
  });

  test('32.10: a metric with no site results shows "No sites" where its bar would be, while one whose sites all have no flag shows them as a No flag segment with its count (#32)', async ({ app, page }) => {
    const sae = metricId('kri0002');
    await app.openStudy(study.StudyID, {
      snapshot: (/** @type {any} */ snap) => {
        snap.results = snap.results.filter((/** @type {any} */ r) => !(r.GroupLevel === 'Site' && r.MetricID === sae));
        for (const r of sitesOf(snap, 'kri0005')) r.Flag = null;
      },
    });
    await expect(card(page, 'kri0002').locator('.part-body'), 'no site results').toHaveText('No sites');
    await expect(card(page, 'kri0002').locator('.flag-bar'), 'no site results: no bar').toHaveCount(0);
    const unflagged = card(page, 'kri0005');
    await expect(unflagged.locator('.flag-bar > i[data-flag="na"] .n'), 'every site without a flag').toHaveText(String(sitesOf(readData(study.files[study.snapshots.at(-1)]), 'kri0005').length));
    await expect(unflagged.locator('.flag-bar > i'), 'one segment').toHaveCount(1);
    await expect(unflagged, 'sites without a flag are sites').not.toContainText('No sites');
  });

  test('32.10: a bar that widens or narrows across a count\'s fit by less than a pixel is redrawn, so the count shows exactly when it fits (#32)', async ({ app, page }) => {
    await app.openStudy(study.StudyID, { snapshot: (/** @type {any} */ snap) => sitesOf(snap, 'kri0001').forEach((/** @type {any} */ r) => { r.Flag = 0; }) });
    const part = '.panel-part.kri[data-card="kri0001"]';
    const state = () =>
      page.locator(part).evaluate((p) => {
        const s = /** @type {Element} */ (p.querySelector('.flag-bar > i'));
        return { width: s.getBoundingClientRect().width, count: s.querySelector('.n')?.textContent ?? null, box: /** @type {HTMLElement} */ (p.querySelector(':scope > .part-body')).clientWidth };
      });
    const needs = await page.locator(`${part} .flag-bar > i`).evaluate((s) => {
      const probe = s.appendChild(document.createElement('span'));
      probe.className = 'n';
      probe.textContent = s.getAttribute('data-count');
      const w = probe.getBoundingClientRect().width;
      probe.remove();
      return w + 10;
    });
    // The bar is its box less anything around it and a margin, sized so the fit falls between two box widths 0.8px
    // apart that both round to the same whole pixel.
    const css = (/** @type {number} */ width, /** @type {number} */ margin) => `${part} > .part-body { width: ${width}px; } ${part} .flag-bar { margin-right: ${margin}px; }`;
    const tag = await page.addStyleTag({ content: css(Math.ceil(needs) + 40, 0) });
    await expect.poll(async () => (await state()).width).toBeGreaterThan(needs);
    const around = Math.ceil(needs) + 40 - (await state()).width;
    const box = Math.ceil(needs + around) + 1;
    const restyle = (/** @type {number} */ width) => tag.evaluate((el, text) => { el.textContent = text; }, css(width, box - around - needs));
    await restyle(box - 0.4);
    await expect.poll(async () => (await state()).count, 'just too narrow: no count').toBeNull();
    const narrow = await state();
    expect(narrow.width, 'the segment is just narrower than its count needs').toBeLessThan(needs);
    await restyle(box + 0.4);
    await expect.poll(async () => (await state()).count, 'just wide enough: the count').toBe('17');
    const wide = await state();
    expect(wide.width, 'the segment is just as wide as its count needs').toBeGreaterThanOrEqual(needs - 0.02);
    expect(wide.box, 'the box\'s whole-pixel width is unchanged').toBe(narrow.box);
    await restyle(box - 0.4);
    await expect.poll(async () => (await state()).count, 'narrowed again: no count').toBeNull();
  });
});
