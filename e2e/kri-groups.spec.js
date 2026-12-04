// @ts-check
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('../test/qual/pooling.js').StudyEntry} StudyEntry */
/** @typedef {import('../test/qual/pooling.js').MetricMeta} MetricMeta */
/** @typedef {MetricMeta & { ID: string, Metric: string }} Meta */
import { pooled, shownMetrics, signedFlags } from '../test/qual/pooling.js';
import { expect, readData, test } from './fixtures/app.js';
import { card, CHARTS, DEFAULT_CARDS, DEFAULT_PANELS, panelOf, SEPARATE, shownCards, TRACKER_CARDS, valueOf } from './fixtures/tiles.js';

const portfolio = readData('portfolio.json');
/** @type {StudyEntry[]} */
const studies = portfolio.studies;
/** @type {Meta[]} */
const shown = /** @type {Meta[]} */ (shownMetrics(portfolio.metrics));
const KRIS = TRACKER_CARDS.filter((c) => c.kind === 'kri').map((c) => c.metric);
/** Every metric with a widget on the default page. */
const METRICS = [...new Set(TRACKER_CARDS.map((c) => c.metric))];
const study = studies[0];
/** @param {string} id */
const metricOf = (id) => /** @type {Meta} */ (shown.find((m) => m.ID === id));
const int = (/** @type {number} */ x) => x.toLocaleString('en-US');
const one = (/** @type {number} */ x) => x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (/** @type {number} */ x) => `${(x * 100).toFixed(1)}%`;
/** Each flag level as the bar names it, with the flag value it counts: none for na. */
const LEVELS = /** @type {const} */ ([
  ['red-below', '-2', 'Red, below expected'],
  ['amber-below', '-1', 'Amber, below expected'],
  ['green', '0', 'Green'],
  ['amber-above', '1', 'Amber, above expected'],
  ['red-above', '2', 'Red, above expected'],
  ['na', 'na', 'No flag'],
]);
/** Sites by flag value, keyed by level. @param {Record<string, number>} signed */
const byLevel = (signed) => Object.fromEntries(LEVELS.map(([key, value]) => [key, signed[value]]));

/**
 * Per-metric `WidgetConfigs['kri-summary']` overrides, keyed by metric ID.
 * @param {Record<string, Record<string, unknown>>} configs
 */
const configure = (configs) => ({
  portfolio: (/** @type {any} */ p) => {
    for (const [id, config] of Object.entries(configs)) {
      const m = p.metrics.find((/** @type {any} */ x) => x.ID === id);
      m.WidgetConfigs = { ...m.WidgetConfigs, 'kri-summary': config };
    }
  },
});

/**
 * What a user should see in one compact widget, from the fixture's site rows alone.
 * @param {MetricMeta} m
 * @param {StudyEntry} of
 * @param {string | null} asOf
 */
function expectedKri(m, of, asOf) {
  const p = pooled(readData, [of], m.MetricID, asOf);
  const levels = signedFlags(readData, of, m.MetricID, asOf);
  const per28 = m.Display === 'per_28d';
  const total = Object.values(levels).reduce((sum, n) => sum + n, 0);
  return {
    rate: p.rate === null ? '—' : per28 ? (p.rate * 28).toFixed(2) : pct(p.rate),
    unit: per28 ? 'per 28 days' : null,
    nd: `${int(p.numerator)} / ${per28 ? one(p.denominator / 28) : int(p.denominator)}`,
    flags: LEVELS.filter(([, value]) => levels[value] > 0).map(([key, value, label]) => [key, label, String(levels[value]), String(total), pct(levels[value] / total), true]),
    // The card's header gives the rate and n / N; its body only the flag bar.
    body: [],
  };
}


/**
 * What one metric's flag-status widget shows, on its own panel or in its block of a category panel (#32): its value
 * and, for each segment of its flag bar, its level, and its hover's name, count, total and share, and whether a count
 * drawn inside it agrees; the value and the body's other text read from visible elements only.
 * @param {Page} page
 * @param {string} id The metric's catalog ID, which is its flag-status widget's id.
 */
async function readKri(page, id) {
  const part = card(page, id);
  await expect(part.locator('.part-body')).toBeVisible();
  const value = await valueOf(page, id).evaluate((el) => {
    const text = (/** @type {Element | null} */ e) => (e?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ? (e.textContent?.trim() ?? null) : null);
    return { rate: text(el.querySelector('.card-rate .big')), unit: text(el.querySelector('.card-rate .unit')), nd: text(el.querySelector('.card-nd')) };
  });
  const widget = await part.evaluate((el) => {
    const shownEl = (/** @type {Element | null} */ e) => Boolean(e?.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    const text = (/** @type {Element | null} */ e) => (shownEl(e) ? (e?.textContent?.trim() ?? null) : null);
    return {
      flags: [...el.querySelectorAll('.flag-bar [data-flag]')].map((seg) => {
        const [, label, count, total, share] = /^<b>(.*)<\/b><br>(\d+) of (\d+) sites \((\S+)\)<br><span class="tip-muted">Click for every flag level<\/span>$/.exec(seg.getAttribute('data-tip') ?? '') ?? [];
        const inside = text(seg.querySelector('.n'));
        return [seg.getAttribute('data-flag'), label ?? null, count ?? null, total ?? null, share ?? null, inside === null || inside === count];
      }),
      body: [...(el.querySelector('.part-body')?.querySelectorAll('*') ?? [])].filter((e) => !e.closest('.flag-bar') && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim()) && shownEl(e)).map((e) => text(e)),
    };
  });
  return { ...value, ...widget };
}

/**
 * The grid in order: each panel as "id: its widgets' ids", then the expand control if any. One a user can't see is
 * marked "(hidden)".
 * @param {Page} page
 */
const gridOf = (page) =>
  page.locator('.study-page .cards > :not(.detail)').evaluateAll((els) =>
    els.map((t) => {
      const widgets = [...t.querySelectorAll('.panel-part')].map((p) => p.getAttribute('data-card'));
      const name = t.matches('[data-kri-expand]') ? 'expand' : `${t.getAttribute('data-panel') ?? '?'}: ${widgets.join(' ')}`;
      const box = t.getBoundingClientRect();
      const seen = t.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && box.width > 0 && box.height > 0;
      return seen ? name : `${name} (hidden)`;
    }),
  );

/** The panels whose layout the Admin panel can set to Separate (#46). */
const SEPARABLE = ['eligibility', 'premature-deaths'];

/**
 * The grid as `gridOf` should read it, from the default panels less the given metrics: as configured, or, with
 * `SEPARATE`, each premature-death and eligibility widget and each metric of a category panel on a panel of its own.
 * @param {string[]} [out] Metrics left out, by catalog ID.
 * @param {boolean} [separate]
 */
const expectedGrid = (out = [], separate = false) =>
  DEFAULT_PANELS.flatMap((p) => {
    const metrics = p.metrics.filter((m) => !out.includes(m.metric)).map((m) => ({ ...m, widgets: m.widgets.filter((w) => separate || SHOWN_BY_DEFAULT.has(w)) }));
    if (separate && SEPARABLE.includes(p.id)) return metrics.flatMap((m) => m.widgets.map((w) => `${w}: ${w}`));
    if (separate && p.metrics.length > 1) return metrics.map((m) => `${p.id}:${m.metric}: ${m.widgets.join(' ')}`);
    return metrics.length ? [`${p.id}: ${metrics.flatMap((m) => m.widgets).join(' ')}`] : [];
  });

/** The widgets the default page shows; with `SEPARATE` the hidden breakdowns show too (#46). */
const SHOWN_BY_DEFAULT = new Set(DEFAULT_CARDS.map((c) => c.id));

/** The nine standard KRIs, in page order: the metrics of the Protocol deviations, Safety, and EDC and queries panels. */
const STANDARD = ['kri0004', 'kri0003', 'kri0001', 'kri0002', 'kri0005', 'kri0008', 'kri0009', 'kri0010', 'kri0011'];
/** Each page setting the grid is checked under: as configured, and with every widget or metric apart. */
const SETTINGS = /** @type {Array<[string, boolean]>} */ ([['', false], [SEPARATE, true]]);

/**
 * Whether a user can see an element: rendered, neither transparent nor invisible (itself or an ancestor), and with a
 * size. Playwright's toBeVisible() ignores opacity.
 * @param {import('@playwright/test').Locator} locator
 */
const userSees = (locator) =>
  locator.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && box.width > 0 && box.height > 0;
  });

/**
 * A metric's flag bar as drawn, on its own panel or in a category panel (#32): its width, the gap between segments,
 * and each segment's flag and width.
 * @param {Page} page
 * @param {string} id The metric's catalog ID.
 */
const barOf = (page, id) =>
  card(page, id).locator('.flag-bar').evaluate((bar) => ({
    width: bar.getBoundingClientRect().width,
    gap: Number.parseFloat(getComputedStyle(bar).columnGap) || 0,
    segments: [...bar.children].map((i) => /** @type {[string, number]} */ ([i.getAttribute('data-flag') ?? '', i.getBoundingClientRect().width])),
  }));

/**
 * The segments a bar of the given width should draw: each flag level with sites, in order, as wide as its share of all
 * the sites of the room the gaps leave.
 * @param {Record<string, number>} flags Sites by level.
 * @param {number} width
 * @param {number} gap
 */
const expectedSegments = (flags, width, gap) => {
  const drawn = LEVELS.map(([key]) => key).filter((k) => flags[k] > 0);
  const total = drawn.reduce((sum, k) => sum + flags[k], 0);
  const room = width - gap * (drawn.length - 1);
  return drawn.map((k) => /** @type {[string, number]} */ ([k, (flags[k] / total) * room]));
};

test.describe('the flag-status widgets', () => {
  test('32.01: every compact widget\'s rate, n / N and site counts and percentages per flag level equal an independent pooling of the site rows, at the latest snapshot (#32)', async ({ app, page }) => {
    let compared = 0;
    for (const of of [studies[0], studies[3]]) {
      await app.openStudy(of.StudyID);
      for (const id of KRIS) {
        expect(await readKri(page, id), `${of.StudyID} ${id}`).toEqual(expectedKri(metricOf(id), of, null));
        compared++;
      }
    }
    expect(KRIS, 'the standard KRIs, the only metrics with flag status (#11)').toHaveLength(9);
    expect(compared).toBe(2 * KRIS.length);
  });

  test('32.01: each flag bar\'s segments are as wide as their flag levels\' shares of the sites, in a category panel and on a metric\'s own panel, even for one site of 1,000 (#32)', async ({ app, page }) => {
    /** @param {string} what @param {Record<string, Record<string, number>>} flagsById */
    const check = async (what, flagsById) => {
      for (const [id, flags] of Object.entries(flagsById)) {
        const bar = await barOf(page, id);
        const want = expectedSegments(flags, bar.width, bar.gap);
        expect(bar.segments.map(([k]) => k), `${what}: ${id}'s segments`).toEqual(want.map(([k]) => k));
        for (const [i, [k, w]] of bar.segments.entries()) expect(Math.abs(w - want[i][1]), `${what}: ${id} ${k}, ${w.toFixed(3)} px for ${want[i][1].toFixed(3)} px`).toBeLessThan(0.1);
      }
    };
    await app.openStudy(study.StudyID);
    await check('the example data', Object.fromEntries(KRIS.map((id) => [id, byLevel(signedFlags(readData, study, metricOf(id).MetricID, null))])));

    // One red site of 1,000, on kri0005's and kri0001's blocks of a category panel, then on their own panels.
    const uneven = ['kri0005', 'kri0001'];
    const unevenIds = uneven.map((id) => metricOf(id).MetricID);
    const thousand = {
      snapshot: (/** @type {any} */ snap) => {
        for (const id of unevenIds) {
          const site = snap.results.find((/** @type {any} */ r) => r.GroupLevel === 'Site' && r.MetricID === id);
          snap.results = snap.results.filter((/** @type {any} */ r) => !(r.GroupLevel === 'Site' && r.MetricID === id));
          snap.results.push({ ...site, GroupID: 'S-RED', Flag: 2 }, ...Array.from({ length: 999 }, (_, i) => ({ ...site, GroupID: `S-${i}`, Flag: 0 })));
        }
      },
    };
    const want = Object.fromEntries(uneven.map((id) => [id, byLevel({ '-2': 0, '-1': 0, 0: 999, 1: 0, 2: 1, na: 0 })]));
    for (const [hash, where] of [['', '.card.panel.category .panel-block'], [SEPARATE, '.card.panel:not(.category)']]) {
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, thousand, hash);
      for (const id of uneven) await expect(page.locator(`${where}[data-metric-id="${metricOf(id).MetricID}"]:has(.panel-part.kri[data-card="${id}"])`), `${id} in ${where}`).toHaveCount(1);
      await check(`one red site of 1,000, ${hash ? 'own panels' : 'a category panel'}`, want);
    }
  });

  test('32.02: a rate per 28 days shows n ÷ exposure days × 28, its N shows exposure days ÷ 28, and a configured unit label replaces the default (#32)', async ({ app, page }) => {
    const per28 = KRIS.map(metricOf).filter((m) => m.Display === 'per_28d');
    expect(per28.map((m) => m.ID).sort()).toEqual(['kri0001', 'kri0002', 'kri0003', 'kri0004']);
    await app.openStudy(study.StudyID, configure({ kri0002: { unit: 'per 4 weeks' } }));
    for (const m of per28) {
      const p = pooled(readData, [study], m.MetricID, null);
      const seen = await readKri(page, m.ID);
      expect([seen.rate, seen.nd, seen.unit], m.ID).toEqual([
        ((p.numerator / p.denominator) * 28).toFixed(2),
        `${int(p.numerator)} / ${one(p.denominator / 28)}`,
        m.ID === 'kri0002' ? 'per 4 weeks' : 'per 28 days',
      ]);
    }
    for (const m of KRIS.map(metricOf).filter((x) => x.Display !== 'per_28d')) expect((await readKri(page, m.ID)).unit, m.ID).toBeNull();
  });

  test('32.03: the panels follow the configuration\'s order, each widget once, as configured and with each metric on its own panel, with no control to group them (#32)', async ({ app, page }) => {
    for (const [hash, separate] of SETTINGS) {
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, undefined, hash);
      const what = hash || 'default';
      expect(await gridOf(page), what).toEqual(expectedGrid([], separate));
      expect((await shownCards(page)).map(([id]) => id), `${what}: each widget once, in order`).toEqual((separate ? TRACKER_CARDS : DEFAULT_CARDS).map((c) => c.id));
      for (const id of KRIS) await expect(page.locator(`.panel-part.kri[data-metric-id="${metricOf(id).MetricID}"]`), `${what}: ${id}`).toHaveCount(1);
      await expect(page.locator('input[data-group-cat], .dd-row, .kri-group, .rowlab'), what).toHaveCount(0);
      await expect(page.getByText(/group by category/i), what).toHaveCount(0);
    }
  });

  test('32.03: metrics hidden from the portfolio, by hidden metric or hidden group, are left out, and an old address\'s status filter changes nothing (#32)', async ({ app, page }) => {
    const hidden = `statuses=Released&hide=${metricOf('kri0005').MetricID}&hidebygroup=${metricOf('kri0001').MetricID}&hidebygroup=${metricOf('kri0002').MetricID}&hide=${metricOf('kri0003').MetricID}`;
    for (const [hash, separate] of SETTINGS) {
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, undefined, hash ? `${hash}&${hidden}` : `#${hidden}`);
      expect(await gridOf(page), hash || 'default').toEqual(expectedGrid(['kri0001', 'kri0002', 'kri0005', 'kri0003'], separate));
    }
  });

  test('32.04: with the default configuration there is no expand control (#32)', async ({ app, page }) => {
    for (const [hash] of SETTINGS) {
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, undefined, hash);
      await expect(page.locator('.panel-part.kri'), hash || 'default').toHaveCount(KRIS.length);
      await expect(page.locator('[data-kri-expand]'), hash || 'default').toHaveCount(0);
    }
  });

  test('32.04: metrics hidden by default show nothing, their flag bar, value and breakdowns included, until the expand control at the end of the grid is used, which reveals them all in order, and portfolio hiding still applies (#32)', async ({ app, page }) => {
    const byDefault = ['kri0004', 'kri0002', 'kri0005', 'kri0009', 'kri0010'];
    const hidden = `hidebygroup=${metricOf('kri0002').MetricID}&hide=${metricOf('kri0009').MetricID}`;
    for (const [hash, separate] of SETTINGS) {
      const what = hash || 'default';
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, configure(Object.fromEntries(byDefault.map((id) => [id, { hidden: true }]))), hash ? `${hash}&${hidden}` : `#${hidden}`);
      expect(await gridOf(page), what).toEqual([...expectedGrid(byDefault, separate), 'expand']);
      for (const id of byDefault) await expect(page.locator(`.study-page [data-metric-id="${metricOf(id).MetricID}"]`), `${what}: nothing of ${id}`).toHaveCount(0);
      await expect(card(page, 'important-pd-categories'), `${what}: kri0004's breakdown`).toHaveCount(0);
      await expect(page.locator('[data-kri-expand]'), what).toHaveCount(1);
      expect(await userSees(page.locator('[data-kri-expand]')), `${what}: the expand control can be seen`).toBe(true);
      await page.locator('[data-kri-expand]').click();
      expect(await gridOf(page), `${what}: kri0002 stays out by hidden group, kri0009 by hidden metric`).toEqual(expectedGrid(['kri0002', 'kri0009'], separate));
      for (const id of ['kri0004', 'kri0005', 'kri0010']) expect(await readKri(page, id), `${what}: ${id}, revealed, shows its values`).toEqual(expectedKri(metricOf(id), study, null));
      await expect(card(page, 'important-pd-categories').locator('.dist .dist-row').first(), `${what}: kri0004's breakdown, revealed`).toBeVisible();
    }
  });

  test('32.04: with every standard KRI hidden by default, the expand control ends the grid and reveals them all, their breakdowns included (#32)', async ({ app, page }) => {
    await app.openStudy(study.StudyID, configure(Object.fromEntries(STANDARD.map((id) => [id, { hidden: true }]))), SEPARATE);
    expect(await gridOf(page)).toEqual([...expectedGrid(STANDARD, true), 'expand']);
    await page.locator('[data-kri-expand]').click();
    expect(await gridOf(page)).toEqual(expectedGrid([], true));
  });

  test('32.04: with every standard KRI hidden by default and every other metric hidden from the portfolio, only the expand control is shown, and it reveals the standard KRIs with their breakdowns (#32)', async ({ app, page }) => {
    const others = METRICS.filter((id) => !STANDARD.includes(id));
    expect(others).toHaveLength(6);
    const hash = `${SEPARATE}&${others.map((id) => `hide=${metricOf(id).MetricID}`).join('&')}`;
    await app.openStudy(study.StudyID, configure(Object.fromEntries(STANDARD.map((id) => [id, { hidden: true }]))), hash);
    expect(await gridOf(page)).toEqual(['expand']);
    await page.locator('[data-kri-expand]').click();
    expect(await gridOf(page)).toEqual(expectedGrid(others, true));
    expect((await shownCards(page)).map(([id]) => id)).toEqual(TRACKER_CARDS.filter((c) => STANDARD.includes(c.metric)).map((c) => c.id));
    for (const id of STANDARD) expect(await readKri(page, id), `${id}: the revealed widget shows its values`).toEqual(expectedKri(metricOf(id), study, null));
  });

  test('32.06: with Charts on, each metric with a flag-status widget opens the Charts drill-in after its panel, shows a configured detailed-report link and nothing else but notes in its footer, and has no view pager (#32)', async ({ app, page }) => {
    const linked = metricOf('kri0004');
    const withLink = {
      portfolio: (/** @type {any} */ p) => {
        p.metrics.find((/** @type {any} */ x) => x.ID === linked.ID).ReportLink = 'reports/ipd.html';
      },
    };
    const configured = METRICS.filter((id) => id === linked.ID || /** @type {any} */ (metricOf(id)).ReportLink);
    await app.openStudy(study.StudyID, withLink, `${SEPARATE}&${CHARTS}`);
    await expect(page.locator('.panel-part.kri')).toHaveCount(KRIS.length);
    await expect(page.locator('.card.panel :is(.vbtn, .view-name, [data-view-step])')).toHaveCount(0);
    for (const id of KRIS) {
      const foot = panelOf(page, id).locator('> .tile-foot');
      const link = foot.locator('a.report-link');
      if (id === linked.ID) {
        await expect(link, id).toBeVisible();
        expect(await userSees(link), `${id}: the link can be seen`).toBe(true);
        await link.click({ trial: true });
        await expect(link, id).toHaveText('Detailed report ↗');
        expect(await link.evaluate((a) => /** @type {HTMLAnchorElement} */ (a).href), id).toMatch(/\/reports\/ipd\.html$/);
      } else await expect(link, id).toHaveCount(configured.includes(id) ? 1 : 0);
      await expect(foot.locator(':scope > :not(.notes)'), id).toHaveCount(configured.includes(id) ? 2 : 1);
    }
    /** @param {string} what @param {(id: string) => Promise<string | null | undefined>} before What the open chart panel follows, and what it should. */
    const drillIn = async (what, before) => {
      for (const id of KRIS) {
        const m = metricOf(id);
        const charts = panelOf(page, id).locator(`> .tile-foot [data-detail-metric="${m.MetricID}"]`);
        expect(await userSees(charts), `${what} ${id}: the Charts button can be seen`).toBe(true);
        await charts.click();
        const panel = page.locator('.cards > .detail');
        await expect(panel.locator('.detail-title'), id).toHaveText(m.Metric);
        expect(await panel.evaluate((el) => el.previousElementSibling?.getAttribute('data-panel')), `${what} ${id}: the panel follows its card`).toBe(await before(id));
        await expect(panel.locator('[data-detail-tab]'), id).toHaveCount(3);
        await expect(panel.locator('.detail-body'), id).toBeVisible();
        await expect(page.locator('.detail'), id).toHaveCount(1);
        await panel.locator('[data-detail-close]').click();
        await expect(page.locator('.detail'), id).toHaveCount(0);
      }
      await expect(page.locator('[data-detail-metric]'), `${what}: one Charts button per metric`).toHaveCount(KRIS.length);
    };
    await drillIn('own panels', (id) => panelOf(page, id).getAttribute('data-panel'));

    // As configured, a category panel's footer has each of its metrics' Charts button and report link.
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, withLink, `#${CHARTS}`);
    await expect(page.locator('.card.panel :is(.vbtn, .view-name, [data-view-step])')).toHaveCount(0);
    await expect(page.locator('.card.panel a.report-link')).toHaveCount(configured.length);
    for (const id of configured) await expect(page.locator(`.tiles.cards > .card.panel:has(.panel-part[data-metric-id="${metricOf(id).MetricID}"]) > .tile-foot a.report-link`), id).toHaveCount(1);
    const link = panelOf(page, linked.ID).locator(`> .tile-foot a.report-link[data-report-for="${linked.ID}"]`);
    await expect(link).toBeVisible();
    expect(await userSees(link), 'the link can be seen').toBe(true);
    expect(await link.evaluate((a) => /** @type {HTMLAnchorElement} */ (a).href)).toMatch(/\/reports\/ipd\.html$/);
    await drillIn('as configured', async (id) => TRACKER_CARDS.find((c) => c.id === id)?.panel);
  });

  test('32.05: the card grid, with a KRI hidden by default, captured for user acceptance (user acceptance) (#32)', async ({ app, page, evidence }) => {
    await app.openStudy(study.StudyID, configure({ kri0002: { hidden: true } }));
    await expect(page.locator('.cards > [data-kri-expand]')).toBeVisible();
    await expect(page.locator('.card.panel .panel-part.kri'), 'a KRI hidden, the rest in their panels').toHaveCount(KRIS.length - 1);
    await evidence.shot(page, 'the card grid with a KRI hidden by default');
  });
});
