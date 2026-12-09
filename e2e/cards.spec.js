// @ts-check
// #32: every card on the study page is the same size, a Side by side panel twice as wide, with nothing clipped (32.08). Expected values come from
// test/qual/, never from src/.
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('../test/qual/pooling.js').StudyEntry} StudyEntry */
import { expectedView } from '../test/qual/distributions.js';
import { expect, readData, test } from './fixtures/app.js';
import { card, DEFAULT_CARDS, DEFAULT_PANELS, panelOf, SEPARATE, SHOWN, TRACKER_CARDS, valueOf } from './fixtures/tiles.js';
import { layout } from './fixtures/card-layout.js';

/** The breakdown options every example study document carries (examples/study-view.yaml). */
const BREAKDOWNS = readData('study-view.json').breakdowns;

const portfolio = readData('portfolio.json');
/** @type {StudyEntry[]} */
const studies = portfolio.studies;
const study = studies[0];
/** @param {string} id */
const metricOf = (id) => portfolio.metrics.find((/** @type {any} */ m) => m.ID === id);
const CONFIG = /** @type {Record<string, any>} */ (BREAKDOWNS);

/** The panels whose layout the Admin panel can set to Separate (#46). */
const SEPARABLE = ['eligibility', 'premature-deaths'];

/**
 * The panels in page order: as configured, or, with `SEPARATE`, each premature-death and eligibility widget and each
 * metric of a category panel on a panel of its own.
 * @param {boolean} separate
 */
const panelIds = (separate) =>
  DEFAULT_PANELS.flatMap((p) => {
    if (separate && SEPARABLE.includes(p.id)) return p.metrics.flatMap((m) => m.widgets);
    return separate && p.metrics.length > 1 ? p.metrics.map((m) => `${p.id}:${m.metric}`) : [p.id];
  });

/**
 * The panel a widget sits in and the title its value sits beside: its metric's name in a category panel's block or on
 * the metric's own panel, the widget's title on its own panel, and the panel's title otherwise.
 * @param {typeof TRACKER_CARDS[number]} c
 * @param {boolean} separate
 * @param {Record<string, string>} labels The label that stands in for the name of a metric the catalog lacks.
 */
const placed = (c, separate, labels) => {
  const p = /** @type {typeof DEFAULT_PANELS[number]} */ (DEFAULT_PANELS.find((x) => x.id === c.panel));
  const name = labels[c.metric] ?? metricOf(c.metric).Metric;
  if (separate && SEPARABLE.includes(p.id)) return { panel: c.id, title: c.title || name };
  if (p.metrics.length > 1) return { panel: separate ? `${p.id}:${c.metric}` : p.id, title: name };
  return { panel: p.id, title: p.title };
};

/**
 * Each card's box, with the grid's width and column gap.
 * @param {Page} page
 */
const boxes = (page) =>
  page.locator('.study-page .cards').evaluate((grid) => ({
    gap: Number.parseFloat(getComputedStyle(grid).columnGap) || 0,
    width: grid.clientWidth,
    cards: [...grid.querySelectorAll(':scope > .card')].map((c) => {
      const r = c.getBoundingClientRect();
      return { panel: c.getAttribute('data-panel'), wide: c.classList.contains('wide'), width: r.width, height: r.height };
    }),
  }));

/**
 * Every card has one height and one width, except a Side by side panel, which spans two columns and the gap between
 * them where the grid has two.
 * @param {Page} page
 * @param {string} where
 */
async function expectOneSize(page, where) {
  const { gap, width, cards } = await boxes(page);
  const one = /** @type {typeof cards[number]} */ (cards.find((c) => !c.wide));
  expect(one, `${where}: a card one column wide`).toBeTruthy();
  const two = 2 * one.width + gap <= width + 0.5 ? 2 * one.width + gap : one.width;
  for (const c of cards) {
    expect(Math.abs(c.height - one.height), `${where}: ${c.panel}'s height, ${c.height} for ${one.height}`).toBeLessThan(0.5);
    const want = c.wide ? two : one.width;
    expect(Math.abs(c.width - want), `${where}: ${c.panel}'s width, ${c.width} for ${want}`).toBeLessThan(0.5);
  }
}

/**
 * Every card is the same size, but for a Side by side panel's width, and every widget shows its metric's title, value
 * and n / N (unless it can't show its widget) and its body, with every piece of text visible and inside its card.
 * @param {Page} page
 * @param {string} where
 * @param {boolean} [separate] Whether the page was opened with `SEPARATE`, where no panel is Side by side.
 * @param {Record<string, string>} [labels] The label that stands in for the name of a metric the catalog lacks.
 * @param {typeof TRACKER_CARDS} [cards] The widgets shown: with `SEPARATE`, every one; otherwise the default page's.
 */
async function expectFitted(page, where, separate = true, labels = {}, cards = separate ? TRACKER_CARDS : DEFAULT_CARDS) {
  const seen = await layout(page);
  expect(seen.cards, where).toBe(panelIds(separate).length);
  if (separate) expect(seen.sizes, `${where}: one card size`).toHaveLength(1);
  await expectOneSize(page, where);
  expect(seen.unseen, `${where}: text a user can't see`).toEqual([]);
  expect(seen.outside, `${where}: text outside its card or clipped`).toEqual([]);
  expect(seen.parts.map((p) => p.id), where).toEqual(cards.map((c) => c.id));
  for (const [i, c] of cards.entries()) {
    const p = seen.parts[i];
    const want = placed(c, separate, labels);
    expect(p.panel, `${where} ${c.id} panel`).toBe(want.panel);
    expect(p.title, `${where} ${c.id} title`).toBe(want.title);
    // A flag-status widget's part is an empty placeholder; its value is in the head.
    if (c.kind === 'kri' && !p.problem) expect(p.body, `${where} ${c.id} body`).toBeFalsy();
    else expect(p.body, `${where} ${c.id} body`).toBeTruthy();
    if (p.problem) continue;
    expect([p.value, p.nd], `${where} ${c.id} value and n / N`).toEqual([expect.stringMatching(/\S/), expect.stringMatching(/ \/ /)]);
  }
}

/** Each breakdown card's category bars when it has room for its configured top-N, from the fixture. */
const breakdowns = TRACKER_CARDS.filter((c) => c.kind === 'bars').map((c) => {
  const m = metricOf(c.metric);
  const snapshot = readData(study.files[study.snapshots.at(-1) ?? '']);
  const rows = snapshot.distributions.filter((/** @type {any} */ d) => d.MetricID === m.MetricID && `${d.Source}:${d.Variable}` === c.section);
  const [section] = expectedView(rows, CONFIG[m.ID]);
  const own = section.bars.filter((/** @type {any} */ b) => b.kind === 'category' && !(c.exclude ?? []).includes(b.label)).length;
  return { id: c.id, bars: own };
});

/**
 * @param {Page} page
 * @param {string} id
 */
const barsShown = (page, id) => card(page, id).locator('.dist-row[data-kind="category"]').count();

test.describe('cards of one size, with nothing clipped', () => {
  test('32.08: every card has the same height and, except a Side by side panel, the same width, and no text is clipped or outside its card, as configured and with each widget or metric on its own card, as the window narrows and widens (#32)', async ({ app, page }) => {
    for (const [hash, separate] of /** @type {Array<[string, boolean]>} */ ([['', false], [SEPARATE, true]])) {
      const what = hash ? 'own cards' : 'as configured';
      await page.goto('about:blank');
      await page.setViewportSize({ width: 1280, height: 720 });
      await app.openStudy(study.StudyID, undefined, hash);
      await expectFitted(page, `${what}, default window`, separate);
      // From wider cards to narrower ones (1000 px to 1400 px), each breakdown must fit itself again.
      for (const width of [1000, 1400, 700, 1600, 1920, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await expect.poll(async () => (await layout(page)).outside, `${what}, ${width} px`).toEqual([]);
        await expectFitted(page, `${what}, ${width} px`, separate);
      }
    }
  });

  test('32.08: with breakdowns\' empty messages, and in another study, no text is clipped (#32)', async ({ app, page }) => {
    const empty = ['kri0014', 'kri0019'].map((id) => metricOf(id).MetricID);
    await app.openStudy(study.StudyID, {
      snapshot: (/** @type {any} */ snap) => {
        snap.distributions = (snap.distributions ?? []).filter((/** @type {any} */ r) => !empty.includes(r.MetricID));
      },
    }, SEPARATE);
    for (const id of ['eligibility-status', 'ip-status']) await expect(card(page, id).locator('[data-empty="no-rows"]'), id).toBeVisible();
    await expectFitted(page, 'with empty breakdowns');
    await app.openStudy(studies[1].StudyID, undefined, SEPARATE);
    await expectFitted(page, studies[1].StudyID);
  });

  test('32.08: with the category panels, as by default, long KRI titles and a placeholder included, every card keeps one height and, except a Side by side panel, one width, each stacked panel\'s metrics stack closely, ruled apart unless the panel holds KRIs alone, and no text is clipped, at any width (#32)', async ({ app, page }) => {
    // Names long enough that a category panel needs more than the configured height, for its first KRI and a later one.
    const long = ' — a much longer name for this rate that wraps over several lines of the card header'.repeat(6);
    await app.openStudy(study.StudyID, {
      portfolio: (/** @type {any} */ p) => {
        for (const m of p.metrics) if (['kri0004', 'kri0002', 'kri0011'].includes(m.ID)) m.Metric += long;
        p.metrics = p.metrics.filter((/** @type {any} */ m) => m.ID !== 'kri0009');
      },
    });
    await expect(card(page, 'kri0009').locator('.ref-problem')).toBeVisible();
    const several = DEFAULT_PANELS.filter((p) => p.metrics.length > 1);
    // Each metric only its flag status; kri0009's placeholder is a part of its own.
    const kriAlone = (/** @type {typeof several[number]} */ p) => p.metrics.every((m) => m.widgets.every((w) => w === m.metric && w !== 'kri0009'));
    expect(several.map((p) => [p.id, p.layout]), 'the category panels: two Side by side, two stacked').toEqual([['ip-treatment', 'wide'], ['protocol-deviations', 'wide'], ['safety', 'stacked'], ['edc-queries', 'stacked']]);
    await expect(page.locator('.card.panel.category')).toHaveCount(several.length);
    for (const width of [1280, 1000, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(async () => (await layout(page)).outside, `${width} px`).toEqual([]);
      const seen = await layout(page);
      expect(seen.cards, `${width} px: one card per panel`).toBe(DEFAULT_PANELS.length);
      await expectOneSize(page, `${width} px`);
      expect(seen.category, `${width} px: each stacked metric close under the one before, ruled apart unless the panel holds KRIs alone`).toEqual(several.map((p) => ({ panel: p.id, blocks: p.metrics.length, stacked: p.layout === 'stacked', close: true, ruled: p.layout !== 'stacked' || !kriAlone(p) })));
      expect(seen.unseen, `${width} px: text a user can't see`).toEqual([]);
    }
  });

  test('32.08: a card that can\'t show its widget keeps the same size and shows its whole message (#32)', async ({ app, page }) => {
    await app.openStudy(study.StudyID, {
      portfolio: (/** @type {any} */ p) => {
        p.metrics = p.metrics.filter((/** @type {any} */ m) => m.ID !== 'kri0019');
      },
    }, SEPARATE);
    await expect(card(page, 'ip-status').locator('.ref-problem')).toBeVisible();
    await expectFitted(page, 'with a placeholder', true, { kri0019: 'IP status' });
    expect((await layout(page)).parts.find((p) => p.id === 'ip-status')?.problem).toBe(true);
  });

  test('32.08: when a card\'s content needs more than the configured height, as the important-PD breakdown with long category labels, every card grows with it, at any width, shrinks back without them, and keeps its configured size when no card needs more (#32)', async ({ app, page }) => {
    const pd = metricOf('kri0004').MetricID;
    const long = ' — a long description of the deviation category that wraps over several lines in a card of the shipped size';
    await app.openStudy(study.StudyID, {
      snapshot: (/** @type {any} */ snap) => {
        for (const r of snap.distributions ?? []) if (r.MetricID === pd && r.Variable === 'dvdecod' && r.Category !== null) r.Category += long + long;
      },
    }, SEPARATE);
    await expect(card(page, 'important-pd-categories').locator('.dist-row[data-kind="category"]')).toHaveCount(5);
    const configured = Number.parseFloat(await page.locator('.tiles.cards').evaluate((g) => getComputedStyle(g).getPropertyValue('--card-h')));
    const height = () => panelOf(page, 'kri0001').evaluate((c) => c.getBoundingClientRect().height);
    expect(configured).toBeGreaterThan(0);
    await expectFitted(page, 'with long category labels');
    const grown = await height();
    expect(grown, 'every card grew').toBeGreaterThan(configured + 1);
    for (const width of [1400, 700, 1920, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(async () => (await layout(page)).outside, `${width} px`).toEqual([]);
      await expectFitted(page, `${width} px`);
    }
    // Under the sub-path, an override is a route: drop it to open the report as shipped.
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, SEPARATE);
    await expect.poll(height, 'the cards need less room without the long labels').toBeLessThan(grown - 1);
    await expectFitted(page, 'without the long labels');
    // Each metric left has only its value, or Premature Deaths' table, which the configured size holds. Eligibility's
    // criteria breakdown no longer fits it with #58's row spacing, so it goes too.
    const tall = TRACKER_CARDS.filter((c) => c.kind === 'bars' && (!SEPARABLE.includes(c.panel) || c.panel === 'eligibility')).map((c) => metricOf(c.metric).MetricID);
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, `${SEPARATE}&${[...new Set(tall)].map((id) => `hide=${id}`).join('&')}`);
    await expect(valueOf(page, 'kri0001')).toBeVisible();
    await expect.poll(height, 'no card needs more room than the configured size').toBeCloseTo(configured, 0);
    const small = await layout(page);
    expect([small.sizes.length, small.unseen, small.outside], 'cards of the configured size').toEqual([1, [], []]);
  });

  test('32.08: a breakdown shows its whole top-N however much room its labels take: every card grows to fit, as configured and with each widget or metric on its own card, and nothing is clipped (#32)', async ({ app, page }) => {
    // Long reason labels wrap over several lines, so some breakdown needs more than a card of the configured height.
    const long = ' — a long description of the reason that wraps over several lines in a card of the shipped size, and goes on for a few lines more';
    const reasons = ['Numerator:ietestcd', 'Numerator:sf_reason', 'Numerator:drv_premature_discontinuation_reason'];
    const longer = {
      snapshot: (/** @type {any} */ snap) => {
        for (const r of snap.distributions ?? []) if (reasons.includes(`${r.Source}:${r.Variable}`) && r.Category !== null && r.Category !== 'Not recorded') r.Category += long;
      },
    };
    for (const [hash, separate] of /** @type {Array<[string, boolean]>} */ ([[`#${SHOWN}`, false], [SEPARATE, true]])) {
      const what = separate ? 'own cards' : 'as configured, Optional breakdowns shown';
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, undefined, hash);
      await expect(valueOf(page, 'kri0001')).toBeVisible();
      const usual = await panelOf(page, 'kri0001').evaluate((c) => c.getBoundingClientRect().height);
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, longer, hash);
      expect(breakdowns.some((b) => b.bars > 1), 'some breakdown has several bars').toBe(true);
      for (const b of breakdowns) {
        expect(b.bars, b.id).toBeGreaterThan(0);
        await expect.poll(() => barsShown(page, b.id), `${what}: ${b.id}`).toBe(b.bars);
      }
      await expect.poll(() => panelOf(page, 'kri0001').evaluate((c) => c.getBoundingClientRect().height), `${what}: every card grew`).toBeGreaterThan(usual + 1);
      await expectFitted(page, what, separate, {}, TRACKER_CARDS);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
  });
});
