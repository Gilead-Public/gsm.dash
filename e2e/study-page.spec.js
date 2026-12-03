// @ts-check
// Characterization of the study page, written against its markup contract (class names and data attributes): the
// panels the configuration lists (#10, #32), the visit scrubber and the chart drill-in.
import { expect, readData, test } from './fixtures/app.js';
import { card, CHARTS, DEFAULT_CARDS, panelOf, SEPARATE, shownCards, TRACKER_CARDS } from './fixtures/tiles.js';
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('../test/qual/pooling.js').StudyEntry} StudyEntry */
/** @typedef {import('../test/qual/pooling.js').MetricMeta & { Metric: string }} MetricMeta */

const portfolio = readData('portfolio.json');
/** @type {StudyEntry[]} */
const studies = portfolio.studies;
/** @type {MetricMeta[]} */
const catalog = portfolio.metrics;
/** @param {string} id */
const metricOf = (id) => /** @type {MetricMeta} */ (catalog.find((m) => /** @type {any} */ (m).ID === id));
// A study that started later than most, so its snapshots are its own rather than the portfolio's dates.
const most = Math.max(...studies.map((s) => s.snapshots.length));
const study = /** @type {StudyEntry} */ (studies.find((s) => s.snapshots.length < most));
/** A shown metric without a card. */
const cardless = metricOf('ctq0002');
/**
 * The widgets as they should read, in page order: each id, no title of its own while it can draw, and its metric. With
 * `SEPARATE`, every configured widget; by default, all but the hidden breakdowns (#46).
 */
const EXPECTED = TRACKER_CARDS.map((c) => [c.id, '', metricOf(c.metric).MetricID]);
const BY_DEFAULT = DEFAULT_CARDS.map((c) => [c.id, '', metricOf(c.metric).MetricID]);

/**
 * The open chart panel's chart: its caption, whether a canvas was painted, and any error placeholder.
 * @param {Page} page
 */
const panelChart = (page) =>
  page.locator('.detail .detail-body').evaluate((body) => {
    const painted = [...body.querySelectorAll('.viz canvas')].some((el) => {
      const c = /** @type {HTMLCanvasElement} */ (el);
      const ctx = c.width && c.height ? c.getContext('2d') : null;
      if (!ctx) return false;
      const px = ctx.getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < px.length; i += 4) if (px[i]) return true;
      return false;
    });
    return {
      caption: (body.querySelector('.viz-cap')?.textContent ?? '').trim(),
      painted,
      placeholder: Boolean(body.querySelector('.viz-placeholder')),
      fallbackNote: Boolean(body.querySelector(':scope > p')),
    };
  });

test.describe('study page behaviour', () => {
  test.beforeEach(async ({ app }) => {
    await app.openStudy(study.StudyID);
  });

  test('12.02: every widget the panel configuration lists shows, with no placeholder and no notice (#12)', async ({ app, page }) => {
    for (const hash of ['', SEPARATE]) {
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, undefined, hash);
      expect(await shownCards(page), hash ? 'each widget or metric on its own panel' : 'by default, as configured').toEqual(hash ? EXPECTED : BY_DEFAULT);
      await expect(page.locator('.config-notice')).toHaveCount(0);
      await expect(page.locator('.ref-problem')).toHaveCount(0);
      for (const c of hash ? TRACKER_CARDS : DEFAULT_CARDS) {
        const body = card(page, c.id).locator('.part-body');
        const shown = { bars: '.dist .dist-row', kri: '.flag-summary .flag-key li', table: '.sum-table tbody tr', series: '.ts-widget canvas' }[c.kind];
        await expect(body.locator(shown).first(), `${hash || 'default'}: ${c.id}`).toBeVisible();
      }
    }
  });

  test('hovering a card\'s title shows its metric\'s definition', async ({ page }) => {
    const metric = metricOf('kri0014');
    // By default, eligibility's cards share a panel (#10), its header naming the metric.
    await page.locator('.card.panel[data-panel="eligibility"] > .tile-head .name').hover();
    const tip = page.locator('#gsm-tooltip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(metric.Metric);
    await expect(tip).toContainText('Definition');
  });

  test('12.02: the chart panel opens across the grid after its metric\'s panel, switches tabs, and closes (#12)', async ({ app, page }) => {
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, `${SEPARATE}&${CHARTS}`);
    const id = metricOf('kri0001').MetricID;
    const more = panelOf(page, 'kri0001').locator('> .tile-foot button[data-detail-metric]');
    await expect(page.locator('.detail')).toHaveCount(0);
    await more.click();
    const panel = page.locator('.cards > .detail');
    await expect(panel).toBeVisible();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(await panel.evaluate((el) => el.previousElementSibling?.getAttribute('data-metric-id')), 'the panel follows its card').toBe(id);
    const [grid, box] = await Promise.all([page.locator('.cards').boundingBox(), panel.boundingBox()]);
    expect(Math.round(box?.width ?? 0), 'the panel spans the grid').toBe(Math.round(grid?.width ?? -1));
    const tabs = panel.locator('.tabs [role="tab"]');
    await expect(tabs).toHaveText(['Bar chart', 'Scatter plot', 'Over time']);
    const abbr = metricOf('kri0001').Abbreviation;
    await expect(panel.locator('.detail-head .abbr')).toHaveText(abbr);
    for (const [label, chart] of [['Bar chart', 'barChart'], ['Scatter plot', 'scatterPlot'], ['Over time', 'timeSeries']]) {
      if (label !== 'Bar chart') await tabs.filter({ hasText: label }).click();
      await expect(page.locator('.detail .tabs [aria-selected="true"]')).toHaveText(label);
      await expect.poll(() => panelChart(page), label).toEqual({ caption: `gsm.viz · ${chart} · ${abbr}`, painted: true, placeholder: false, fallbackNote: false });
    }
    await page.locator('.detail button[data-detail-close]').click();
    await expect(page.locator('.detail')).toHaveCount(0);
    await more.click();
    await expect(page.locator('.detail')).toHaveCount(1);
    await more.click();
    await expect(page.locator('.detail')).toHaveCount(0);
  });
});

test('the study page sits in the app shell: brand, inside the page margins', async ({ app, page }) => {
  await app.openStudy(study.StudyID);
  const header = page.locator('header.app');
  await expect(header.locator('h1')).toHaveText('gsm.dash');
  const shell = await header.boundingBox();
  const content = await page.locator('#app > .study-page').boundingBox();
  expect(shell && content, 'header and study page both laid out').toBeTruthy();
  expect(Math.round(content?.x ?? 0), 'the study page lines up with the header').toBe(Math.round(shell?.x ?? -1));
  expect(content?.x ?? 0, 'inside the page margins').toBeGreaterThanOrEqual(20);
});

/** Counts the gsm.viz charts the page has made and not destroyed, by wrapping the bundle's chart functions as it loads. */
function trackCharts() {
  const live = new Set();
  /** @type {any} */
  let api;
  Object.defineProperty(window, 'gsmViz', {
    configurable: true,
    get: () => api,
    set(value) {
      const charts = value.default;
      for (const [name, make] of Object.entries(charts)) {
        if (typeof make !== 'function') continue;
        charts[name] = (/** @type {any[]} */ ...args) => {
          const chart = make(...args);
          if (typeof chart?.destroy === 'function') {
            live.add(chart);
            const destroy = chart.destroy.bind(chart);
            chart.destroy = () => {
              live.delete(chart);
              return destroy();
            };
          }
          return chart;
        };
      }
      api = value;
    },
  });
  /** @type {any} */ (window).__liveCharts = () => live.size;
}

test('12.02: switching the drill-in between cards and between chart tabs leaves one live gsm.viz chart per chart shown (#12)', async ({ app, page }) => {
  await page.addInitScript(trackCharts);
  await app.openStudy(study.StudyID, undefined, `#${CHARTS}`);
  const charts = () => page.evaluate(() => ({ live: /** @type {any} */ (window).__liveCharts(), shown: document.querySelectorAll('.viz canvas').length }));
  // The page's own gsm.viz charts, the time series (#17), before any drill-in: each drill-in chart adds one.
  await page.locator('.ts-widget canvas').first().waitFor();
  const base = await charts();
  expect(base, 'the time series, live and shown').toEqual({ live: 1, shown: 1 });
  const plus = (/** @type {number} */ n) => ({ live: base.live + n, shown: base.shown + n });
  await page.locator('button[data-detail-metric]').first().click();
  await expect.poll(charts, 'drill-in opened').toEqual(plus(1));
  for (const at of [1, 2, 0]) {
    await page.locator('button[data-detail-metric]').nth(at).click();
    await expect.poll(charts, `the drill-in of KRI card ${at + 1}`).toEqual(plus(1));
  }
  for (const name of ['Scatter plot', 'Over time', 'Bar chart']) {
    await page.locator('.detail').getByRole('tab', { name }).click();
    await expect.poll(charts, name).toEqual(plus(1));
  }
  await page.locator('.detail button[data-detail-close]').click();
  await expect.poll(charts, 'drill-in closed').toEqual(plus(0));
});

const FLAG_MARKS = '.flags, .fbar, .fcounts, .hbar, .kri-flags, [data-flag], [class*="flag-"]';
const FLAG_VIEW_TEXT = /Outlier sites|Flag distribution|Sites by flag|\b\d+R·\d+A·\d+G/;

/**
 * What shows site-flag counts outside the flag-status widgets: flag bars, flag counts and flag views' rows.
 * @param {Page} page
 */
const strayFlagMarks = (page) => page.locator('.tiles.cards > .card').locator(FLAG_MARKS).evaluateAll((els) => els.filter((e) => !e.closest('.panel-part.kri')).map((e) => e.outerHTML.slice(0, 80)));

/**
 * The text of every panel outside its flag-status widgets.
 * @param {Page} page
 */
const otherText = (page) =>
  page.locator('.tiles.cards > .card').evaluateAll((els) =>
    els
      .map((e) => {
        const copy = /** @type {Element} */ (e.cloneNode(true));
        for (const k of copy.querySelectorAll('.panel-part.kri')) k.remove();
        return (copy.textContent ?? '').replace(/\s+/g, ' ');
      })
      .join(' | '),
  );

test.describe('site-flag counts on the study view', () => {
  test('11.01: a metric shows its sites by flag only in its flag-status widget, one per metric the configuration gives one, and no panel shows a flag view, by default and when a catalog entry names flag views, which the notice lists (#11)', async ({ app, page }) => {
    const kris = TRACKER_CARDS.filter((c) => c.kind === 'kri');
    /** @param {string} what */
    const expectFlagStatusOnly = async (what) => {
      await expect(page.locator('.card.panel .panel-part:not(.kri)'), `${what}: every breakdown and table`).toHaveCount(DEFAULT_CARDS.length - kris.length);
      await expect(page.locator('.card.panel .panel-part.kri'), `${what}: every flag-status widget`).toHaveCount(kris.length);
      for (const c of kris) {
        await expect(card(page, c.id).locator('.flag-bar'), `${what}: ${c.id}'s one flag bar`).toHaveCount(1);
        await expect(card(page, c.id).locator('.flag-key li[data-flag]').first(), `${what}: ${c.id}'s flag counts`).toBeVisible();
      }
      expect(await strayFlagMarks(page), `${what}: flag counts outside a flag-status widget`).toEqual([]);
      expect(await otherText(page), what).not.toMatch(FLAG_VIEW_TEXT);
    };
    await app.openStudy(study.StudyID);
    await expectFlagStatusOnly('default');

    const metric = metricOf('kri0014');
    await app.openStudy(study.StudyID, {
      portfolio: (p) => {
        const meta = p.metrics.find((/** @type {any} */ x) => x.ID === 'kri0014');
        meta.Widgets = ['bar-outliers', 'flag-dist'];
        meta.WidgetConfigs = { ...meta.WidgetConfigs, 'scalar-tile': { flags: true }, 'flag-dist': {} };
        p.metrics.find((/** @type {any} */ x) => x.MetricID === cardless.MetricID).Widget = 'bar-outliers';
      },
    });
    await expect(card(page, 'eligibility-status').locator('.dist .dist-row').first()).toBeVisible();
    await expectFlagStatusOnly('catalog entries naming flag views');
    const where = `${metric.Abbreviation} (${metric.MetricID})`;
    const reason = 'tile views are retired, and each card shows one widget.';
    await expect(page.locator('.config-notice li')).toHaveText([
      `Widget "bar-outliers" in the catalog entry of ${cardless.Abbreviation} (${cardless.MetricID}): ${reason}`,
      `Views "bar-outliers", "flag-dist" in the catalog entry of ${where}: ${reason}`,
      `View options for "scalar-tile" in the catalog entry of ${where}: ${reason}`,
      `View options for "flag-dist" in the catalog entry of ${where}: ${reason}`,
    ]);
  });

  test('11.04: the default study view, for visual comparison with the default its Scope describes (#11)', async ({ app, page }) => {
    await app.openStudy(study.StudyID);
    expect(await shownCards(page), 'every widget of the default panels (#32)').toEqual(BY_DEFAULT);
    expect(await strayFlagMarks(page)).toEqual([]);
  });
});
