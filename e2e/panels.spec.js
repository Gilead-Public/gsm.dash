// @ts-check
// #10's panels: a metric's cards as one panel on the study page, each card a part, laid out as the Admin panel chooses
// (#46). Parts are compared with the cards on their own and with independent pooling; layouts are read from what is
// drawn, and the colour rule is restated here from the issue's Scope.
import { expect, readData, test } from './fixtures/app.js';
import { DISTRIBUTION_CONFIG } from '../src/config/distributions.js';
import { expectedView } from '../test/qual/distributions.js';
import { card, CHARTS, ROOM_FOR_EVERY_BAR, SEPARATE, styleFromStart, TRACKER_CARDS } from './fixtures/tiles.js';
import { chooseAdmin } from './fixtures/controls.js';
import { layout } from './fixtures/card-layout.js';
import { pooled } from '../test/qual/pooling.js';
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {{ top: number, bottom: number, left: number, right: number, width: number, height: number }} Box */

const portfolio = readData('portfolio.json');
const study = portfolio.studies[0];
const snapshot = readData(study.files[study.snapshots.at(-1)]);
/** @param {string} id @returns {any} */
const metricOf = (id) => portfolio.metrics.find((/** @type {any} */ m) => m.ID === id);
const DEATHS = ['premature-deaths-window', 'premature-deaths-eligibility', 'premature-deaths-related'];
const ELIGIBILITY = ['eligibility-status', 'ie-criteria'];
const pct = (/** @type {number} */ x) => `${(x * 100).toFixed(1)}%`;
const int = (/** @type {number} */ x) => x.toLocaleString('en-US');

/**
 * A panel as drawn: its layout, title, value and n / N, its parts' ids, boxes and titles, and how many headers and
 * footers it has.
 * @param {Page} page
 * @param {string} id
 */
const panelShown = (page, id) =>
  page.locator(`.tiles.cards > .card.panel[data-panel="${id}"]`).evaluate((p) => {
    const box = (/** @type {Element} */ e) => {
      const r = e.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
    };
    const parts = [...p.querySelectorAll(':scope > .tile-body > .panel-part')];
    return {
      layout: p.getAttribute('data-layout'),
      title: p.querySelector(':scope > .tile-head .name')?.textContent?.trim(),
      value: p.querySelector(':scope > .tile-head .card-value .big')?.textContent?.trim() ?? null,
      nd: p.querySelector(':scope > .tile-head .card-value .card-nd')?.textContent?.trim() ?? null,
      parts: parts.map((e) => e.getAttribute('data-card')),
      titles: parts.map((e) => e.querySelector(':scope > .part-title')?.textContent?.trim() ?? null),
      boxes: parts.map(box),
      card: box(p),
      heads: p.querySelectorAll('.tile-head').length,
      foots: p.querySelectorAll('.tile-foot').length,
    };
  });

/** @param {Box[]} boxes */
const stacked = (boxes) => boxes.every((b, i) => i === 0 || b.top >= boxes[i - 1].bottom - 1);
/** @param {Box[]} boxes */
const sideBySide = (boxes) => boxes.every((b, i) => i === 0 || (Math.abs(b.top - boxes[0].top) < 1 && b.left >= boxes[i - 1].right - 1));

/**
 * Each of a card's or part's sections as a user reads them: its title and each bar's label and value, from a bar list
 * or from a stacked bar's key.
 * @param {Page} page
 * @param {string} id
 */
const sectionsOf = (page, id) =>
  card(page, id)
    .locator('.dist-sec')
    .evaluateAll((secs) =>
      secs.map((s) => ({
        title: s.querySelector('.sub-h')?.textContent?.trim(),
        rows: [...s.querySelectorAll('.dist-row, .stack-key li')].map((r) => `${r.querySelector('.lbl')?.textContent?.trim()} ${r.querySelector('.v')?.textContent?.replace(/\s+/g, ' ').trim()}`),
      })),
    );

/**
 * A section drawn as one bar: the bar's width and gap, each segment's category, count, width and colour, and the
 * colours the Scope's rule names, resolved in the same place.
 * @param {Page} page
 * @param {string} id
 */
const barOf = (page, id) =>
  card(page, id)
    .locator('.stack-bar')
    .evaluate((bar) => {
      const resolve = (/** @type {string} */ css) => {
        const probe = document.createElement('i');
        probe.style.background = css;
        bar.append(probe);
        const out = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return out;
      };
      return {
        width: bar.getBoundingClientRect().width,
        gap: Number.parseFloat(getComputedStyle(bar).columnGap) || 0,
        segments: [...bar.children].map((i) => ({ category: i.getAttribute('data-category'), width: i.getBoundingClientRect().width, colour: getComputedStyle(i).backgroundColor })),
        rule: {
          neutral: resolve('var(--na)'),
          shades: ['var(--accent)', 'color-mix(in srgb, var(--accent) 65%, var(--panel))', 'color-mix(in srgb, var(--accent) 55%, var(--ink))'].map(resolve),
          grey: resolve('color-mix(in srgb, var(--ink-3) 70%, var(--panel))'),
        },
      };
    });

/**
 * The segments a card's bar should have, from the fixture and configuration only (test/qual/distributions.js): each
 * bar of its section with a count, named by its category, or by its kind for "+ k more" and Not recorded.
 * @param {string} id
 */
function expectedSegments(id) {
  const c = /** @type {(typeof TRACKER_CARDS)[number]} */ (TRACKER_CARDS.find((x) => x.id === id));
  const rows = snapshot.distributions.filter((/** @type {any} */ d) => d.MetricID === metricOf(c.metric).MetricID && `${d.Source}:${d.Variable}` === c.section);
  const [section] = expectedView(rows, /** @type {any} */ (DISTRIBUTION_CONFIG)[c.metric]);
  return section.bars.filter((/** @type {any} */ b) => b.count > 0 && !(c.exclude ?? []).includes(b.label)).map((/** @type {any} */ b) => ({ category: b.kind === 'category' ? b.label : b.kind, count: b.count }));
}

/**
 * Checks a card's stacked bar: the segments the fixture gives, each as wide as its count's share of the room the gaps
 * leave, in the colours given.
 * @param {Awaited<ReturnType<typeof barOf>>} bar
 * @param {string} id
 * @param {string[]} colours
 */
function expectBar(bar, id, colours) {
  const want = expectedSegments(id);
  expect(bar.segments.map((s) => s.category), `${id}: its segments`).toEqual(want.map((w) => w.category));
  const total = want.reduce((sum, w) => sum + w.count, 0);
  const room = bar.width - bar.gap * (want.length - 1);
  want.forEach((w, i) => expect(Math.abs(bar.segments[i].width - (w.count / total) * room), `${id}: ${w.category}'s width`).toBeLessThan(0.1));
  expect(bar.segments.map((s) => s.colour), `${id}: colours`).toEqual(colours);
}

/** @param {Page} page */
const cardHeights = (page) => page.locator('.tiles.cards > .card').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))]);

test('10.12: by default, premature deaths\' three breakdowns show in one Stacked panel and eligibility\'s two in one Side by side panel, status first; each panel has one header with the metric\'s value and n / N and one footer, and each part\'s bars and values equal the separate card\'s (#10)', async ({ app, page }) => {
  await styleFromStart(page, ROOM_FOR_EVERY_BAR);
  await app.openStudy(study.StudyID, undefined, SEPARATE);
  /** @type {Record<string, any>} */
  const alone = {};
  for (const id of [...DEATHS, ...ELIGIBILITY]) alone[id] = await sectionsOf(page, id);
  const notes = await card(page, 'ie-criteria').locator('.tile-foot .notes').getAttribute('aria-label');

  await page.goto('about:blank');
  await app.openStudy(study.StudyID);
  await expect(page.locator('.tiles.cards > .card.panel'), 'two panels').toHaveCount(2);
  for (const [id, metric, title, ids, kind] of /** @type {const} */ ([['premature-deaths', 'kri0015', 'Premature Deaths', DEATHS, 'stacked'], ['eligibility', 'kri0014', 'Eligibility', ELIGIBILITY, 'wide']])) {
    const p = pooled(readData, [study], metricOf(metric).MetricID, null);
    const seen = await panelShown(page, id);
    expect({ ...seen, boxes: undefined, card: undefined }, id).toEqual({
      layout: kind,
      title,
      value: pct(/** @type {number} */ (p.rate)),
      nd: `${int(p.numerator)} / ${int(p.denominator)}`,
      parts: [...ids],
      titles: ids.map(() => null),
      heads: 1,
      foots: 1,
      boxes: undefined,
      card: undefined,
    });
    expect(kind === 'stacked' ? stacked(seen.boxes) : sideBySide(seen.boxes), `${id}: ${kind}`).toBe(true);
    for (const part of ids) expect(await sectionsOf(page, part), `${part}: as on its own card`).toEqual(alone[part]);
  }
  const foot = page.locator('.card.panel[data-panel="eligibility"] > .tile-foot');
  expect(await foot.locator('.notes').getAttribute('aria-label'), 'the parts\' notes in the panel\'s footer').toContain(String(notes).replace(/^Notes: /, ''));
  await expect(page.locator('.card.panel[data-panel="premature-deaths"] > .tile-foot a.report-link'), 'the metric\'s report link, once').toHaveCount(1);
});

test('10.13: Side by side is two columns wide with its parts in columns, and one column with its parts stacked when the grid has one; Stacked stacks them (#10)', async ({ app, page }) => {
  await app.openStudy(study.StudyID, undefined, '#deaths=wide&eligibility=stacked');
  const deaths = await panelShown(page, 'premature-deaths');
  const single = await page.locator('.tiles.cards > .card:not(.wide)').first().evaluate((e) => e.getBoundingClientRect().width);
  const gap = await page.locator('.tiles.cards').evaluate((g) => Number.parseFloat(getComputedStyle(g).columnGap));
  expect([deaths.layout, deaths.parts, sideBySide(deaths.boxes)]).toEqual(['wide', DEATHS, true]);
  expect(Math.abs(deaths.card.width - (2 * single + gap)), 'two columns and the gap between them').toBeLessThan(1);
  const eligibility = await panelShown(page, 'eligibility');
  expect([eligibility.layout, eligibility.parts, stacked(eligibility.boxes)]).toEqual(['stacked', ELIGIBILITY, true]);

  await page.setViewportSize({ width: 600, height: 900 });
  const grid = await page.locator('.tiles.cards').evaluate((g) => g.getBoundingClientRect().width);
  const widths = () => page.locator('.tiles.cards > .card').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().width)))]);
  await expect.poll(widths, 'one column: the panel and every card the grid\'s width').toEqual([Math.round(grid)]);
  expect(stacked((await panelShown(page, 'premature-deaths')).boxes), 'its parts stacked in one column').toBe(true);
});

test('10.13: Bars draws each premature-death breakdown, and eligibility\'s status, as one bar, segments as wide as their counts, values beneath as on the separate cards, coloured by section type, configured colours winning (#10)', async ({ app, page }) => {
  await styleFromStart(page, ROOM_FOR_EVERY_BAR);
  await app.openStudy(study.StudyID, undefined, SEPARATE);
  /** @type {Record<string, any>} */
  const alone = {};
  for (const id of [...DEATHS, ...ELIGIBILITY]) alone[id] = await sectionsOf(page, id);

  await page.goto('about:blank');
  await app.openStudy(study.StudyID, undefined, '#deaths=bars&eligibility=bars');
  for (const id of [...DEATHS, ...ELIGIBILITY]) expect(await sectionsOf(page, id), `${id}: its values as on its own card`).toEqual(alone[id]);
  await expect(card(page, 'ie-criteria').locator('.stack-bar'), 'the criteria stay a bar list').toHaveCount(0);
  for (const id of DEATHS) {
    const bar = await barOf(page, id);
    // A reason section: accent shades by size.
    expectBar(bar, id, bar.segments.map((_, i) => bar.rule.shades[Math.min(i, 2)]));
  }
  const status = await barOf(page, 'eligibility-status');
  // A status section: the largest category neutral, the rest accent shades by size.
  expectBar(status, 'eligibility-status', status.segments.map((_, i) => (i === 0 ? status.rule.neutral : status.rule.shades[Math.min(i - 1, 2)])));

  await page.goto('about:blank');
  await app.openStudy(study.StudyID, {
    portfolio: (/** @type {any} */ p) => {
      const meta = p.metrics.find((/** @type {any} */ x) => x.ID === 'kri0014');
      meta.WidgetConfigs = { ...meta.WidgetConfigs, 'distribution-bar': { colours: { Ineligible: 'rgb(46, 125, 50)' } } };
    },
  }, '#eligibility=bars');
  const configured = await barOf(page, 'eligibility-status');
  expect(configured.segments.map((s) => [s.category, s.colour]).slice(0, 2), 'a configured colour wins; the largest, unconfigured, stays neutral').toEqual([['Eligible', configured.rule.neutral], ['Ineligible', 'rgb(46, 125, 50)']]);
});

test('10.13: in Bars at a narrow width, a category label longer than the card wraps within it, its swatch whole and its value on one line beside the label\'s first line (#10)', async ({ app, page }) => {
  const LONG = 'Ineligible after review: INCLUSION_CRITERION_04_ADEQUATE_ORGAN_FUNCTION_AT_SCREENING not met';
  const eligibility = metricOf('kri0014').MetricID;
  await page.setViewportSize({ width: 400, height: 900 });
  await app.openStudy(study.StudyID, {
    snapshot: (/** @type {any} */ snap) => {
      for (const d of snap.distributions ?? []) if (d.MetricID === eligibility && d.Variable === 'eligibility_status' && d.Category === 'Ineligible') d.Category = LONG;
    },
  }, '#deaths=bars&eligibility=bars');
  const seen = await layout(page);
  expect([seen.outside, seen.unseen], 'nothing outside its card or unseen').toEqual([[], []]);
  const item = await card(page, 'eligibility-status').locator('.stack-key li', { hasText: LONG }).evaluate((li) => {
    const lines = (/** @type {Element} */ e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      return [...new Set([...r.getClientRects()].map((x) => Math.round(x.top)))];
    };
    const swatch = /** @type {Element} */ (li.querySelector('i')).getBoundingClientRect();
    return { label: lines(/** @type {Element} */ (li.querySelector('.lbl'))), value: lines(/** @type {Element} */ (li.querySelector('.v'))), swatch: [swatch.width, swatch.height] };
  });
  expect(item.label.length, 'the label wraps').toBeGreaterThan(1);
  expect({ value: item.value, swatch: item.swatch }, 'the value on the label\'s first line, the swatch whole').toEqual({ value: [item.label[0]], swatch: [9, 9] });
});

test('10.13: Separate shows each card on its own; in every layout the cards share one height, grow to fit a panel and clip nothing, and shrink back when the layout changes (#10)', async ({ app, page }) => {
  for (const hash of ['', '#deaths=wide&eligibility=stacked', '#deaths=bars&eligibility=bars', '#deaths=separate&eligibility=separate']) {
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, hash);
    const seen = await layout(page);
    expect([seen.outside, seen.unseen], `${hash || 'default'}: nothing clipped or unseen`).toEqual([[], []]);
    expect(await cardHeights(page), `${hash || 'default'}: one height`).toHaveLength(1);
  }
  await expect(page.locator('.card.panel'), 'Separate: no panel').toHaveCount(0);
  for (const id of [...DEATHS, ...ELIGIBILITY]) await expect(page.locator(`.tiles.cards > .card[data-card="${id}"]`), `${id} on its own`).toHaveCount(1);

  const configured = await page.locator('.tiles.cards').evaluate((g) => Number.parseFloat(getComputedStyle(g).getPropertyValue('--card-h')));
  await page.goto('about:blank');
  await app.openStudy(study.StudyID, undefined, '#deaths=stacked&eligibility=stacked');
  const [tall] = await cardHeights(page);
  expect(tall, 'eligibility stacked needs more than the configured height').toBeGreaterThan(configured + 1);
  await chooseAdmin(page, 'eligibility', 'separate');
  await chooseAdmin(page, 'deaths', 'separate');
  await expect.poll(async () => (await cardHeights(page))[0], 'back to the configured height').toBe(Math.round(configured));
  await chooseAdmin(page, 'eligibility', 'stacked');
  await expect.poll(async () => (await cardHeights(page))[0], 'taller again').toBe(tall);
});

test('10.14: with Metric panels set to Every metric, each other metric with several cards shows them in one Stacked panel titled with its name, a KRI part keeping its flag bar and Charts button, and no pair of similar KRIs takes a KRI in a panel; by default there are only the two panels (#10)', async ({ app, page }) => {
  await app.openStudy(study.StudyID, undefined, `#panels=all&${CHARTS}`);
  const panels = await page.locator('.tiles.cards > .card.panel').evaluateAll((els) =>
    els.map((e) => [e.getAttribute('data-panel'), e.getAttribute('data-layout'), e.querySelector(':scope > .tile-head .name')?.textContent?.trim(), [...e.querySelectorAll('.panel-part')].map((p) => p.getAttribute('data-card'))]),
  );
  const generic = (/** @type {string} */ id, /** @type {string[]} */ cards) => [metricOf(id).MetricID, 'stacked', metricOf(id).Metric, cards];
  expect(panels).toEqual([
    ['eligibility', 'wide', 'Eligibility', ELIGIBILITY],
    ['premature-deaths', 'stacked', 'Premature Deaths', DEATHS],
    generic('kri0007-2', ['treatment-disposition', 'treatment-discontinuation-reasons']),
    generic('kri0012', ['screening-disposition', 'screen-failure-reasons']),
    generic('kri0004', ['important-pd-categories', 'kri0004']),
    generic('kri0003', ['non-important-pd-categories', 'kri0003']),
  ]);
  const kri = metricOf('kri0004');
  const panel = page.locator(`.card.panel[data-panel="${kri.MetricID}"]`);
  await expect(panel.locator('.panel-part.kri[data-card="kri0004"] .flag-bar'), 'the KRI part\'s flag bar').toBeVisible();
  await expect(panel.locator('.panel-part.kri > .part-title'), 'named by its card\'s title').toHaveText(kri.Metric);
  await panel.locator(`:scope > .tile-foot [data-detail-metric="${kri.MetricID}"]`).click();
  await expect(page.locator('.detail .detail-title'), 'its Charts button opens its charts').toHaveText(kri.Metric);
  const pairs = await page.locator('.card.combined').evaluateAll((els) => els.map((e) => e.getAttribute('data-pair')));
  expect(pairs, 'no pair takes a KRI in a panel').toEqual(['kri0001 kri0002', 'kri0005', 'kri0008 kri0009', 'kri0010 kri0011']);

  await page.goto('about:blank');
  await app.openStudy(study.StudyID);
  await expect(page.locator('.tiles.cards > .card.panel'), 'by default, two panels').toHaveCount(2);
});

test('10.15: in a panel, a part whose breakdown has no rows, or whose card has a configuration problem, shows its card\'s title above its message while the other parts draw, by default and with Every metric (#10)', async ({ app, page }) => {
  const [ie, sf] = [['kri0014', 'ietestcd_concat'], ['kri0012', 'sf_reason']].map(([id, variable]) => ({ metric: metricOf(id).MetricID, variable }));
  const overrides = {
    snapshot: (/** @type {any} */ snap) => {
      snap.distributions = (snap.distributions ?? []).filter((/** @type {any} */ d) => ![ie, sf].some((x) => d.MetricID === x.metric && d.Variable === x.variable));
    },
    portfolio: (/** @type {any} */ p) => {
      p.metrics.find((/** @type {any} */ m) => m.ID === 'kri0015').Widget = 'trend-mini';
    },
  };
  for (const hash of ['', '#panels=all']) {
    const where = hash || 'default';
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, overrides, hash);
    const eligibility = await panelShown(page, 'eligibility');
    expect(eligibility.titles, `${where}: only the part without rows is named`).toEqual([null, 'Eligibility I/E Criteria']);
    await expect(card(page, 'ie-criteria').locator('[data-empty="no-rows"]'), where).toBeVisible();
    await expect(card(page, 'eligibility-status').locator('.dist-row').first(), `${where}: the status part draws`).toBeVisible();

    const deaths = await panelShown(page, 'premature-deaths');
    expect([deaths.parts, deaths.titles, deaths.value], `${where}: every part names its problem, and the header has no value`).toEqual([DEATHS, ['Premature Deaths – Time Window', 'Premature Deaths – Eligibility', 'Premature Deaths – Relatedness'], null]);
    for (const id of DEATHS) await expect(card(page, id).locator('.ref-problem'), `${where}: ${id}`).toContainText('declares the widget "trend-mini"');

    if (hash) {
      const screening = await panelShown(page, metricOf('kri0012').MetricID);
      expect(screening.titles, 'Every metric: the reasons part, without rows, is named').toEqual([null, 'Screen Failure Reasons']);
      await expect(card(page, 'screen-failure-reasons').locator('[data-empty="no-rows"]')).toBeVisible();
    }
  }
});

test('10.16: each panel layout, light and dark, for visual comparison with the 24 Nov combined-widget designs (visual comparison) (#10)', async ({ app, page, evidence }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const theme of ['light', 'dark']) {
    for (const [label, layouts] of [['the defaults: deaths Stacked, eligibility Side by side', ''], ['deaths Side by side, eligibility Stacked', 'deaths=wide&eligibility=stacked'], ['both Bars', 'deaths=bars&eligibility=bars']]) {
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, undefined, `#theme=${theme}${layouts ? `&${layouts}` : ''}`);
      await evidence.shot(page, `${theme}, ${label}`);
    }
  }
});
