// @ts-check
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('../test/qual/pooling.js').StudyEntry} StudyEntry */
/** @typedef {import('../test/qual/pooling.js').MetricMeta} MetricMeta */
/** @typedef {MetricMeta & { ID: string, Metric: string }} Meta */
import { pooled, shownMetrics } from '../test/qual/pooling.js';
import { expect, readData, test } from './fixtures/app.js';
import { CHARTS, SEPARATE, TRACKER_CARDS } from './fixtures/tiles.js';

const portfolio = readData('portfolio.json');
/** @type {StudyEntry[]} */
const studies = portfolio.studies;
/** @type {Meta[]} */
const shown = /** @type {Meta[]} */ (shownMetrics(portfolio.metrics));
const KRIS = TRACKER_CARDS.filter((c) => c.kind === 'kri').map((c) => c.metric);
const study = studies[0];
/** @param {string} id */
const metricOf = (id) => /** @type {Meta} */ (shown.find((m) => m.ID === id));
const int = (/** @type {number} */ x) => x.toLocaleString('en-US');
const one = (/** @type {number} */ x) => x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (/** @type {number} */ x) => `${(x * 100).toFixed(1)}%`;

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
  const per28 = m.Display === 'per_28d';
  const total = p.flags.red + p.flags.amber + p.flags.green + p.flags.na;
  const flags = /** @type {const} */ ([['red', 'Red'], ['amber', 'Amber'], ['green', 'Green'], ['na', 'No flag']]);
  return {
    rate: p.rate === null ? '—' : per28 ? (p.rate * 28).toFixed(2) : pct(p.rate),
    unit: per28 ? 'per 28 days' : null,
    nd: `${int(p.numerator)} / ${per28 ? one(p.denominator / 28) : int(p.denominator)}`,
    flags: flags.map(([key, label]) => [key, label, String(p.flags[key]), total ? pct(p.flags[key] / total) : '—']),
    // The card's header gives the rate and n / N; its body only the flag counts.
    body: [],
  };
}

/**
 * What one KRI shows, on its own card or as its row of a combined card (#32): its value and its flag bar's key, each
 * flag's count and share, read from visible elements only.
 * @param {Page} page
 * @param {string} metricId
 */
async function readKri(page, metricId) {
  const card = page.locator(`.card.kri[data-metric-id="${metricId}"], .card-part[data-metric-id="${metricId}"]`);
  await expect(card.locator('.tile-body, .part-body')).toBeVisible();
  return card.evaluate((el) => {
    const shownEl = (/** @type {Element | null} */ e) => Boolean(e?.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    const text = (/** @type {Element | null} */ e) => (shownEl(e) ? (e?.textContent?.trim() ?? null) : null);
    return {
      rate: text(el.querySelector('.card-value .card-rate .big')),
      unit: text(el.querySelector('.card-value .card-rate .unit')),
      nd: text(el.querySelector('.card-value .card-nd')),
      flags: [...el.querySelectorAll('.flag-key li')].map((li) => {
        const [, share, count] = /^(\S+) \((\d+)\)$/.exec(text(li.querySelector('.v')) ?? '') ?? [];
        return [li.getAttribute('data-flag'), text(li.querySelector('.lbl')), count ?? null, share ?? null];
      }),
      body: [...(el.querySelector('.tile-body, .part-body')?.querySelectorAll('*') ?? [])].filter((e) => !e.closest('.flag-key') && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim()) && shownEl(e)).map((e) => text(e)),
    };
  });
}

/**
 * The grid in order: each card's id, then the expand control if any. One a user can't see is marked "(hidden)".
 * @param {Page} page
 */
const gridOf = (page) =>
  page.locator('.study-page .cards > :not(.detail)').evaluateAll((els) =>
    els.map((t) => {
      const name = t.getAttribute('data-card') ?? (t.matches('[data-kri-expand]') ? 'expand' : '?');
      const box = t.getBoundingClientRect();
      const seen = t.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && box.width > 0 && box.height > 0;
      return seen ? name : `${name} (hidden)`;
    }),
  );

/** The tracker's card ids, less those given. */
const trackerWithout = (/** @type {string[]} */ out) => TRACKER_CARDS.map((c) => c.id).filter((id) => !out.includes(id));
/** The PD category cards (#19), whose metrics are kri0004 and kri0003: hidden with them from the portfolio. */
const PD_CARDS = ['important-pd-categories', 'non-important-pd-categories'];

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
 * A KRI's flag bar as drawn, on its own card or in a combined card (#32): its width, the gap between segments, and each
 * segment's flag and width.
 * @param {Page} page
 * @param {string} metricId
 */
const barOf = (page, metricId) =>
  page.locator(`.card.kri[data-metric-id="${metricId}"] .flag-bar, .card-part[data-metric-id="${metricId}"] .flag-bar`).evaluate((bar) => ({
    width: bar.getBoundingClientRect().width,
    gap: Number.parseFloat(getComputedStyle(bar).columnGap) || 0,
    segments: [...bar.children].map((i) => /** @type {[string, number]} */ ([i.getAttribute('data-flag') ?? '', i.getBoundingClientRect().width])),
  }));

/**
 * The segments a bar of the given width should draw: each flag with sites, in order, as wide as its share of all the
 * sites of the room the gaps leave.
 * @param {{ red: number, amber: number, green: number, na: number }} flags
 * @param {number} width
 * @param {number} gap
 */
const expectedSegments = (flags, width, gap) => {
  const drawn = /** @type {const} */ (['red', 'amber', 'green', 'na']).filter((k) => flags[k] > 0);
  const total = drawn.reduce((sum, k) => sum + flags[k], 0);
  const room = width - gap * (drawn.length - 1);
  return drawn.map((k) => /** @type {[string, number]} */ ([k, (flags[k] / total) * room]));
};

test.describe('the standard KRIs\' cards', () => {
  test('32.01: every compact widget\'s rate, n / N and site counts and percentages per flag equal an independent pooling of the site rows, at the latest snapshot (#32)', async ({ app, page }) => {
    let compared = 0;
    for (const of of [studies[0], studies[3]]) {
      await app.openStudy(of.StudyID);
      for (const id of KRIS) {
        const m = metricOf(id);
        expect(await readKri(page, m.MetricID), `${of.StudyID} ${id}`).toEqual(expectedKri(m, of, null));
        compared++;
      }
    }
    expect(compared).toBe(2 * KRIS.length);
  });

  test('32.01: each flag bar\'s segments are as wide as their flags\' shares of the sites, in a combined card and on a KRI\'s own card, even for one site of 1,000 (#32)', async ({ app, page }) => {
    /** @param {string} what @param {Record<string, { red: number, amber: number, green: number, na: number }>} flagsById */
    const check = async (what, flagsById) => {
      for (const [metricId, flags] of Object.entries(flagsById)) {
        const bar = await barOf(page, metricId);
        const want = expectedSegments(flags, bar.width, bar.gap);
        expect(bar.segments.map(([k]) => k), `${what}: ${metricId}'s segments`).toEqual(want.map(([k]) => k));
        for (const [i, [k, w]] of bar.segments.entries()) expect(Math.abs(w - want[i][1]), `${what}: ${metricId} ${k}, ${w.toFixed(3)} px for ${want[i][1].toFixed(3)} px`).toBeLessThan(0.1);
      }
    };
    await app.openStudy(study.StudyID);
    await check('the example data', Object.fromEntries(KRIS.map((id) => {
      const m = metricOf(id);
      return [m.MetricID, pooled(readData, [study], m.MetricID, null).flags];
    })));

    // One red site of 1,000, on kri0005's and kri0001's rows of combined cards, then on their own cards.
    const uneven = ['kri0005', 'kri0001'].map((id) => metricOf(id).MetricID);
    const thousand = {
      snapshot: (/** @type {any} */ snap) => {
        for (const id of uneven) {
          const site = snap.results.find((/** @type {any} */ r) => r.GroupLevel === 'Site' && r.MetricID === id);
          snap.results = snap.results.filter((/** @type {any} */ r) => !(r.GroupLevel === 'Site' && r.MetricID === id));
          snap.results.push({ ...site, GroupID: 'S-RED', Flag: 2 }, ...Array.from({ length: 999 }, (_, i) => ({ ...site, GroupID: `S-${i}`, Flag: 0 })));
        }
      },
    };
    const want = Object.fromEntries(uneven.map((id) => [id, { red: 1, amber: 0, green: 999, na: 0 }]));
    for (const [hash, where] of [['', '.card-part'], [SEPARATE, '.card.kri']]) {
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, thousand, hash);
      for (const id of uneven) await expect(page.locator(`${where}[data-metric-id="${id}"]`), `${id} in ${where}`).toHaveCount(1);
      await check(`one red site of 1,000, ${hash ? 'own cards' : 'combined'}`, want);
    }
  });

  test('32.02: a rate per 28 days shows n ÷ exposure days × 28, its N shows exposure days ÷ 28, and a configured unit label replaces the default (#32)', async ({ app, page }) => {
    const per28 = KRIS.map(metricOf).filter((m) => m.Display === 'per_28d');
    expect(per28.map((m) => m.ID).sort()).toEqual(['kri0001', 'kri0002', 'kri0003', 'kri0004']);
    await app.openStudy(study.StudyID, configure({ kri0002: { unit: 'per 4 weeks' } }));
    for (const m of per28) {
      const p = pooled(readData, [study], m.MetricID, null);
      const seen = await readKri(page, m.MetricID);
      expect([seen.rate, seen.nd, seen.unit], m.ID).toEqual([
        ((p.numerator / p.denominator) * 28).toFixed(2),
        `${int(p.numerator)} / ${one(p.denominator / 28)}`,
        m.ID === 'kri0002' ? 'per 4 weeks' : 'per 28 days',
      ]);
    }
    for (const m of KRIS.map(metricOf).filter((x) => x.Display !== 'per_28d')) expect((await readKri(page, m.MetricID)).unit, m.ID).toBeNull();
  });

  test('32.03: the cards follow tracker order, the breakdowns then the standard KRIs, each once, with no control to group them (#32)', async ({ app, page }) => {
    await app.openStudy(study.StudyID, undefined, SEPARATE);
    expect(await gridOf(page)).toEqual(TRACKER_CARDS.map((c) => c.id));
    for (const m of KRIS.map(metricOf)) await expect(page.locator(`.card.kri[data-metric-id="${m.MetricID}"]`), m.ID).toHaveCount(1);
    await expect(page.locator('input[data-group-cat], .dd-row, .kri-group, .rowlab')).toHaveCount(0);
    await expect(page.getByText(/group by category/i)).toHaveCount(0);
  });

  test('32.03: KRIs hidden from the portfolio, by hidden metric or hidden group, are left out, and an old address\'s status filter changes nothing (#32)', async ({ app, page }) => {
    const hash = `${SEPARATE}&statuses=Released&hide=${metricOf('kri0005').MetricID}&hidebygroup=${metricOf('kri0001').MetricID}&hidebygroup=${metricOf('kri0002').MetricID}`;
    await app.openStudy(study.StudyID, undefined, hash);
    expect(await gridOf(page)).toEqual(trackerWithout(['kri0001', 'kri0002', 'kri0005']));
  });

  test('32.04: with the default configuration there is no expand control (#32)', async ({ app, page }) => {
    await app.openStudy(study.StudyID, undefined, SEPARATE);
    await expect(page.locator('.card.kri')).toHaveCount(KRIS.length);
    await expect(page.locator('[data-kri-expand]')).toHaveCount(0);
  });

  test('32.04: KRIs hidden by default appear only after the expand control after the last KRI card is used, which reveals them all in order, and portfolio hiding still applies (#32)', async ({ app, page }) => {
    const hash = `${SEPARATE}&hidebygroup=${metricOf('kri0002').MetricID}&hide=${metricOf('kri0009').MetricID}`;
    await app.openStudy(study.StudyID, configure({ kri0002: { hidden: true }, kri0005: { hidden: true }, kri0009: { hidden: true }, kri0010: { hidden: true } }), hash);
    expect(await gridOf(page)).toEqual([...trackerWithout(['kri0002', 'kri0005', 'kri0009', 'kri0010']), 'expand']);
    await expect(page.locator('[data-kri-expand]')).toHaveCount(1);
    await page.locator('[data-kri-expand]').click();
    expect(await gridOf(page), 'kri0002 stays out by hidden group, kri0009 by hidden metric').toEqual(trackerWithout(['kri0002', 'kri0009']));
    for (const id of ['kri0005', 'kri0010']) expect(await readKri(page, metricOf(id).MetricID), `${id}: the revealed card shows its values`).toEqual(expectedKri(metricOf(id), study, null));
  });

  test('32.04: with every KRI hidden by default, the expand control ends the grid and reveals them all (#32)', async ({ app, page }) => {
    await app.openStudy(study.StudyID, configure(Object.fromEntries(KRIS.map((id) => [id, { hidden: true }]))), SEPARATE);
    expect(await gridOf(page)).toEqual([...trackerWithout(KRIS), 'expand']);
    await page.locator('[data-kri-expand]').click();
    expect(await gridOf(page)).toEqual(TRACKER_CARDS.map((c) => c.id));
  });

  test('32.04: with every KRI hidden by default and every other breakdown card\'s metric hidden from the portfolio, only the PD category cards, whose metrics are KRIs, and the expand control are shown, and it reveals the KRIs (#32)', async ({ app, page }) => {
    const ctqMetrics = [...new Set(TRACKER_CARDS.filter((c) => c.kind !== 'kri' && !KRIS.includes(c.metric)).map((c) => c.metric))];
    expect(ctqMetrics).toHaveLength(6);
    const pd = TRACKER_CARDS.filter((c) => c.kind !== 'kri' && KRIS.includes(c.metric)).map((c) => c.id);
    expect(pd).toEqual(['important-pd-categories', 'non-important-pd-categories']);
    const hash = `${SEPARATE}&${ctqMetrics.map((id) => `hide=${metricOf(id).MetricID}`).join('&')}`;
    await app.openStudy(study.StudyID, configure(Object.fromEntries(KRIS.map((id) => [id, { hidden: true }]))), hash);
    expect(await gridOf(page)).toEqual([...pd, 'expand']);
    await page.locator('[data-kri-expand]').click();
    expect(await gridOf(page)).toEqual([...pd, ...KRIS]);
    for (const id of KRIS) expect(await readKri(page, metricOf(id).MetricID), `${id}: the revealed card shows its values`).toEqual(expectedKri(metricOf(id), study, null));
  });

  test('32.06: each compact widget opens the Charts drill-in after its card, shows a configured detailed-report link and nothing else in its footer, and has no view pager (#32)', async ({ app, page }) => {
    const linked = metricOf('kri0004');
    await app.openStudy(study.StudyID, {
      portfolio: (p) => {
        p.metrics.find((/** @type {any} */ x) => x.ID === linked.ID).ReportLink = 'reports/ipd.html';
      },
    }, `${SEPARATE}&${CHARTS}`);
    const kris = page.locator('.card.kri');
    await expect(kris).toHaveCount(KRIS.length);
    await expect(page.locator('.card.kri :is(.vbtn, .view-name, [data-view-step])')).toHaveCount(0);
    for (const id of KRIS) {
      const m = metricOf(id);
      const foot = page.locator(`.card.kri[data-metric-id="${m.MetricID}"] .tile-foot`);
      const link = foot.locator('a.report-link');
      if (id === linked.ID) {
        await expect(link, id).toBeVisible();
        expect(await userSees(link), `${id}: the link can be seen`).toBe(true);
        await link.click({ trial: true });
        await expect(link, id).toHaveText('Detailed report ↗');
        expect(await link.evaluate((a) => /** @type {HTMLAnchorElement} */ (a).href), id).toMatch(/\/reports\/ipd\.html$/);
      } else await expect(link, id).toHaveCount(0);
      await expect(foot.locator(':scope > *'), id).toHaveCount(id === linked.ID ? 2 : 1);
    }
    for (const id of KRIS) {
      const m = metricOf(id);
      const charts = page.locator(`[data-detail-metric="${m.MetricID}"]`);
      expect(await userSees(charts), `${id}: the Charts button can be seen`).toBe(true);
      await charts.click();
      const panel = page.locator('.cards > .detail');
      await expect(panel.locator('.detail-title'), id).toHaveText(m.Metric);
      expect(await panel.evaluate((el) => el.previousElementSibling?.getAttribute('data-metric-id')), `${id}: the panel follows its card`).toBe(m.MetricID);
      await expect(panel.locator('[data-detail-tab]'), id).toHaveCount(3);
      await expect(panel.locator('.detail-body'), id).toBeVisible();
      await expect(page.locator('.detail'), id).toHaveCount(1);
      await panel.locator('[data-detail-close]').click();
      await expect(page.locator('.detail'), id).toHaveCount(0);
    }
  });

  test('32.05: the card grid, with a KRI hidden by default, captured for user acceptance (user acceptance) (#32)', async ({ app, page, evidence }) => {
    await app.openStudy(study.StudyID, configure({ kri0002: { hidden: true } }));
    await expect(page.locator('.cards > [data-kri-expand]')).toBeVisible();
    await expect(page.locator('.card.kri:not(.combined), .card.combined .card-part'), 'a KRI hidden, the rest on their cards or combined').toHaveCount(KRIS.length - 1);
    await evidence.shot(page, 'the card grid with a KRI hidden by default');
  });
});
