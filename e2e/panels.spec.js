// @ts-check
// #10's panels: the Premature Deaths and Eligibility panels on the study page, each widget a part, laid out as the
// Admin panel chooses (#46). Parts are compared with the widgets on their own and with independent pooling; layouts
// are read from what is drawn, and the colour rule is restated here from the issue's Scope.
import { expect, readData, test } from './fixtures/app.js';
import { expectedView } from '../test/qual/distributions.js';
import { card, panelOf, ROOM_FOR_EVERY_BAR, SEPARATE, SHOWN, styleFromStart, TRACKER_CARDS } from './fixtures/tiles.js';
import { chooseAdmin } from './fixtures/controls.js';
import { layout } from './fixtures/card-layout.js';
import { pooled } from '../test/qual/pooling.js';

/** The breakdown options every example study document carries (examples/study-view.yaml). */
const BREAKDOWNS = readData('study-view.json').breakdowns;
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {{ top: number, bottom: number, left: number, right: number, width: number, height: number }} Box */

const portfolio = readData('portfolio.json');
const study = portfolio.studies[0];
const snapshot = readData(study.files[study.snapshots.at(-1)]);
/** @param {string} id @returns {any} */
const metricOf = (id) => portfolio.metrics.find((/** @type {any} */ m) => m.ID === id);
const TABLE = 'premature-deaths-summary';
const DEATHS = ['premature-deaths-window', 'premature-deaths-eligibility', 'premature-deaths-related'];
const ELIGIBILITY = ['eligibility-status', 'ie-criteria'];
/** The Eligibility panel's parts in page order: its time series sits under Eligibility Status (#17). */
const ELIGIBILITY_PARTS = ['eligibility-status', 'ineligibility-over-time', 'ie-criteria'];
const pct = (/** @type {number} */ x) => `${(x * 100).toFixed(1)}%`;
const int = (/** @type {number} */ x) => x.toLocaleString('en-US');

/**
 * A panel as drawn: its layout, title, value and n / N, its parts' ids, boxes and titles (the flag-status part first,
 * then the breakdowns), and how many headers and footers it has.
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
/** Side by side with a time series under the first part (#17): the first and last parts in columns, the series below the first. @param {Box[]} boxes */
const seriesUnderFirst = ([first, series, other]) => sideBySide([first, other]) && series.top >= first.bottom - 1 && Math.abs(series.left - first.left) < 1 && Math.abs(series.right - first.right) < 1;
/** The first part, the flag bar's, spans the others, which sit in columns below it. @param {Box[]} boxes */
const columnsBelowFlagBar = ([flags, ...columns]) =>
  sideBySide(columns) && columns.every((b) => b.top >= flags.bottom - 1) && Math.abs(flags.left - columns[0].left) < 1 && Math.abs(flags.right - /** @type {Box} */ (columns.at(-1)).right) < 1;

/** The table across the panel, then the breakdowns in columns below it. @param {Box[]} boxes */
const tableThenColumns = ([table, ...columns]) => columnsBelowFlagBar([table, ...columns]);

/**
 * A summary table's rows as a user reads them.
 * @param {Page} page
 * @param {string} id
 */
const tableOf = (page, id) => card(page, id).locator('table tr').evaluateAll((rows) => rows.map((r) => [...r.children].map((c) => c.textContent?.replace(/\s+/g, ' ').trim())));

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
          // Numerator bars' light default, the header's navy, and its two shades (#46); Denominator's the accent's.
          shades: (bar.closest('[data-source]')?.getAttribute('data-source') === 'Numerator'
            ? ['#012e57', '#5a7792', '#a6b6c4']
            : ['var(--accent)', 'color-mix(in srgb, var(--accent) 65%, var(--panel))', 'color-mix(in srgb, var(--accent) 55%, var(--ink))']
          ).map(resolve),
          grey: resolve('color-mix(in srgb, var(--ink-3) 70%, var(--panel))'),
        },
      };
    });

/**
 * The segments a card's bar should have, from the fixture and configuration only (test/qual/distributions.js): each
 * bar of its section with a count, named by its category (the code a configured name stands for), or by its kind for
 * "+ k more" and Not recorded.
 * @param {string} id
 */
function expectedSegments(id) {
  const c = /** @type {(typeof TRACKER_CARDS)[number]} */ (TRACKER_CARDS.find((x) => x.id === id));
  const rows = snapshot.distributions.filter((/** @type {any} */ d) => d.MetricID === metricOf(c.metric).MetricID && `${d.Source}:${d.Variable}` === c.section);
  const [section] = expectedView(rows, /** @type {any} */ (BREAKDOWNS)[c.metric]);
  const names = Object.entries(/** @type {any} */ (BREAKDOWNS)[c.metric].sections[c.section].labels ?? {});
  const category = (/** @type {string} */ label) => names.find(([, name]) => name === label)?.[0] ?? label;
  return section.bars.filter((/** @type {any} */ b) => b.count > 0).map((/** @type {any} */ b) => ({ category: b.kind === 'category' ? category(b.label) : b.kind, count: b.count }));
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

/**
 * Scope's colours for a card's bar: categories by size, a status section's largest neutral and the rest accent shades,
 * a reason section's all accent shades; "+ k more" and Not recorded grey.
 * @param {Awaited<ReturnType<typeof barOf>>} bar
 * @param {string} id
 * @param {boolean} status
 */
function scopeColours(bar, id, status) {
  const want = expectedSegments(id);
  const out = want.map(() => bar.rule.grey);
  const bySize = want.map((w, i) => ({ w, i })).filter(({ w }) => w.category !== 'more' && w.category !== 'not-recorded').sort((a, b) => b.w.count - a.w.count || a.i - b.i);
  bySize.forEach(({ i }, rank) => {
    out[i] = status && rank === 0 ? bar.rule.neutral : bar.rule.shades[Math.min(status ? rank - 1 : rank, 2)];
  });
  return out;
}

/** @param {Page} page */
const cardHeights = (page) => page.locator('.tiles.cards > .card').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))]);

test('10.12: by default the Premature Deaths panel is Stacked with its summary table and then its three breakdowns, and the Eligibility panel Side by side with its breakdowns in columns, status first; neither shows a flag bar; each panel has one header with the metric\'s value and n / N and one footer, and each widget equals the same widget on its own card (#10)', async ({ app, page }) => {
  await styleFromStart(page, ROOM_FOR_EVERY_BAR);
  await app.openStudy(study.StudyID, undefined, SEPARATE);
  /** @type {Record<string, any>} */
  const alone = {};
  for (const id of [...ELIGIBILITY, ...DEATHS]) {
    alone[id] = await sectionsOf(page, id);
    await expect(panelOf(page, id).locator('.panel-part'), `${id}: on its own card`).toHaveCount(1);
  }
  await expect(panelOf(page, TABLE).locator('.panel-part'), 'the table: on its own card').toHaveCount(1);
  const table = await tableOf(page, TABLE);
  const notes = await panelOf(page, 'ie-criteria').locator(':scope > .tile-foot .notes').getAttribute('aria-label');

  await page.goto('about:blank');
  await app.openStudy(study.StudyID);
  for (const [id, metric, title, layout, ids] of /** @type {const} */ ([['premature-deaths', 'kri0015', 'Premature Deaths', 'stacked', [TABLE, ...DEATHS]], ['eligibility', 'kri0014', 'Eligibility', 'wide', ELIGIBILITY_PARTS]])) {
    const p = pooled(readData, [study], metricOf(metric).MetricID, null);
    await expect(page.locator(`.tiles.cards > .card.panel[data-panel="${id}"]`), `${id}: one panel`).toHaveCount(1);
    const seen = await panelShown(page, id);
    expect({ ...seen, boxes: undefined, card: undefined }, id).toEqual({
      layout,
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
    await expect(page.locator(`.card.panel[data-panel="${id}"] .flag-bar`), `${id}: no flag bar (#11)`).toHaveCount(0);
    if (layout === 'wide') expect(seriesUnderFirst(seen.boxes), `${id}: its breakdowns in columns, the time series under the first`).toBe(true);
    else expect(stacked(seen.boxes), `${id}: its parts one above another`).toBe(true);
  }
  expect(await tableOf(page, TABLE), 'the table, as on its own card').toEqual(table);
  for (const part of [...ELIGIBILITY, ...DEATHS]) expect(await sectionsOf(page, part), `${part}: as on its own card`).toEqual(alone[part]);
  const foot = page.locator('.card.panel[data-panel="eligibility"] > .tile-foot');
  expect(await foot.locator('.notes').getAttribute('aria-label'), 'the parts\' notes in the panel\'s footer').toContain(String(notes).replace(/^Notes: /, ''));
  await expect(page.locator('.card.panel[data-panel="premature-deaths"] > .tile-foot a.report-link'), 'the metric\'s report link, once').toHaveCount(1);
});

test('10.13: Side by side is two columns wide, a summary table across it and its breakdowns in columns below, and one column with its parts stacked when the grid has one; Stacked stacks them (#10)', async ({ app, page }) => {
  await app.openStudy(study.StudyID, undefined, `#deaths=wide&${SHOWN}&eligibility=stacked`);
  const deaths = await panelShown(page, 'premature-deaths');
  const single = await page.locator('.tiles.cards > .card:not(.wide)').first().evaluate((e) => e.getBoundingClientRect().width);
  const gap = await page.locator('.tiles.cards').evaluate((g) => Number.parseFloat(getComputedStyle(g).columnGap));
  expect([deaths.layout, deaths.parts, tableThenColumns(deaths.boxes)]).toEqual(['wide', [TABLE, ...DEATHS], true]);
  expect(Math.abs(deaths.card.width - (2 * single + gap)), 'two columns and the gap between them').toBeLessThan(1);
  const eligibility = await panelShown(page, 'eligibility');
  expect([eligibility.layout, eligibility.parts, stacked(eligibility.boxes)]).toEqual(['stacked', ELIGIBILITY_PARTS, true]);
  expect(Math.abs(eligibility.card.width - single), 'Stacked: one column wide').toBeLessThan(1);

  await page.goto('about:blank');
  await app.openStudy(study.StudyID, undefined, `#deaths=stacked&${SHOWN}&eligibility=wide`);
  const [stackedDeaths, wideEligibility] = [await panelShown(page, 'premature-deaths'), await panelShown(page, 'eligibility')];
  expect([stackedDeaths.layout, stackedDeaths.parts, stacked(stackedDeaths.boxes)], 'each layout applies to either panel').toEqual(['stacked', [TABLE, ...DEATHS], true]);
  expect([wideEligibility.layout, seriesUnderFirst(wideEligibility.boxes)], 'each layout applies to either panel').toEqual(['wide', true]);

  await page.setViewportSize({ width: 600, height: 900 });
  const grid = await page.locator('.tiles.cards').evaluate((g) => g.getBoundingClientRect().width);
  const widths = () => page.locator('.tiles.cards > .card').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().width)))]);
  await expect.poll(widths, 'one column: the panel and every card the grid\'s width').toEqual([Math.round(grid)]);
  expect(stacked((await panelShown(page, 'eligibility')).boxes), 'its parts stacked in one column').toBe(true);
});

test('10.13: Bars draws each premature-death breakdown, and eligibility\'s status, as one bar, segments as wide as their counts, values beneath as on the separate cards, coloured by section type, configured colours winning (#10)', async ({ app, page }) => {
  await styleFromStart(page, ROOM_FOR_EVERY_BAR);
  await app.openStudy(study.StudyID, undefined, SEPARATE);
  /** @type {Record<string, any>} */
  const alone = {};
  for (const id of [...DEATHS, ...ELIGIBILITY]) alone[id] = await sectionsOf(page, id);

  const table = await tableOf(page, TABLE);
  await page.goto('about:blank');
  await app.openStudy(study.StudyID, undefined, `#deaths=bars&${SHOWN}&eligibility=bars`);
  for (const id of [...DEATHS, ...ELIGIBILITY]) expect(await sectionsOf(page, id), `${id}: its values as on its own card`).toEqual(alone[id]);
  expect(await tableOf(page, TABLE), 'the summary table stays a table').toEqual(table);
  await expect(card(page, TABLE).locator('.stack-bar'), 'no bar in the table').toHaveCount(0);
  await expect(card(page, 'ie-criteria').locator('.stack-bar'), 'the criteria stay a bar list').toHaveCount(0);
  for (const id of DEATHS) {
    const bar = await barOf(page, id);
    expectBar(bar, id, scopeColours(bar, id, false));
  }
  const status = await barOf(page, 'eligibility-status');
  expectBar(status, 'eligibility-status', scopeColours(status, 'eligibility-status', true));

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
      for (const d of snap.distributions ?? []) if (d.MetricID === eligibility && d.Variable === 'drv_eligibility_status' && d.Category === 'Ineligible') d.Category = LONG;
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

test('10.13: Separate shows each widget of the two panels in a panel of its own; in every layout the cards share one height, grow to fit a panel and clip nothing, and shrink back when the layout changes (#10)', async ({ app, page }) => {
  // Criteria names long enough to wrap make the stacked Eligibility panel the tallest, whatever the other panels hold.
  const criteria = metricOf('kri0014').MetricID;
  const longNames = {
    snapshot: (/** @type {any} */ snap) => {
      for (const d of snap.distributions ?? []) if (d.MetricID === criteria && d.Variable === 'ietestcd' && d.Category !== 'Not recorded') d.Category = `${d.Category}: ${'a criterion whose name wraps over lines '.repeat(6)}`;
    },
  };
  let apart = 0;
  for (const hash of ['', `#deaths=stacked&${SHOWN}&eligibility=stacked`, `#deaths=wide&${SHOWN}&eligibility=wide`, `#deaths=bars&${SHOWN}&eligibility=bars`, `#deaths=separate&${SHOWN}&eligibility=separate`]) {
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, longNames, hash);
    const seen = await layout(page);
    expect([seen.outside, seen.unseen], `${hash || 'default'}: nothing clipped or unseen`).toEqual([[], []]);
    const heights = await cardHeights(page);
    expect(heights, `${hash || 'default'}: one height`).toHaveLength(1);
    [apart] = heights;
  }
  await expect(page.locator('.card.panel[data-panel="premature-deaths"], .card.panel[data-panel="eligibility"]'), 'Separate: neither panel').toHaveCount(0);
  for (const [metric, ids] of /** @type {const} */ ([['kri0015', [TABLE, ...DEATHS]], ['kri0014', ELIGIBILITY_PARTS]])) {
    const p = pooled(readData, [study], metricOf(metric).MetricID, null);
    for (const id of ids) {
      const own = await panelShown(page, id);
      expect({ parts: own.parts, title: own.title, value: own.value, nd: own.nd, heads: own.heads, foots: own.foots }, `${id} on its own`).toEqual({
        parts: [id],
        title: TRACKER_CARDS.find((c) => c.id === id)?.title,
        value: pct(/** @type {number} */ (p.rate)),
        nd: `${int(p.numerator)} / ${int(p.denominator)}`,
        heads: 1,
        foots: 1,
      });
    }
  }

  await page.goto('about:blank');
  await app.openStudy(study.StudyID, longNames, `#deaths=stacked&${SHOWN}&eligibility=stacked`);
  const [tall] = await cardHeights(page);
  expect(tall, 'eligibility stacked needs more than the cards need apart').toBeGreaterThan(apart + 1);
  await chooseAdmin(page, 'eligibility', 'separate');
  await chooseAdmin(page, 'deaths', 'separate');
  await expect.poll(async () => (await cardHeights(page))[0], 'back to the height they have apart').toBe(apart);
  await chooseAdmin(page, 'eligibility', 'stacked');
  await expect.poll(async () => (await cardHeights(page))[0], 'taller again').toBe(tall);
});

test('10.15: in a panel, a part whose breakdown has no rows, or which has a configuration problem, shows its title above its message while the other parts draw (#10)', async ({ app, page }) => {
  const [ie, sf] = [['kri0014', 'ietestcd'], ['kri0012', 'sf_reason']].map(([id, variable]) => ({ metric: metricOf(id).MetricID, variable }));
  const overrides = {
    snapshot: (/** @type {any} */ snap) => {
      snap.distributions = (snap.distributions ?? []).filter((/** @type {any} */ d) => ![ie, sf].some((x) => d.MetricID === x.metric && d.Variable === x.variable));
    },
    portfolio: (/** @type {any} */ p) => {
      p.metrics.find((/** @type {any} */ m) => m.ID === 'kri0015').GroupLevel = 'Country';
    },
  };
  await app.openStudy(study.StudyID, overrides, `#${SHOWN}`);
  const eligibility = await panelShown(page, 'eligibility');
  expect(eligibility.titles, 'only the part without rows is named').toEqual([null, null, 'Eligibility I/E Criteria']);
  await expect(card(page, 'ie-criteria').locator('[data-empty="no-rows"]')).toBeVisible();
  await expect(card(page, 'eligibility-status').locator('.dist-row').first(), 'the status part draws').toBeVisible();

  const deaths = await panelShown(page, 'premature-deaths');
  expect([deaths.parts, deaths.titles, deaths.value], 'every part names its problem, and the header has no value').toEqual([[TABLE, ...DEATHS], ['Premature deaths summary', 'Premature Deaths – Time Window', 'Premature Deaths – Eligibility', 'Premature Deaths – Relatedness'], null]);
  for (const id of [TABLE, ...DEATHS]) await expect(card(page, id).locator('.ref-problem'), id).toContainText('the study page shows site-level metrics only');

  const screening = await panelShown(page, 'screening');
  expect(screening.titles, 'another panel: the reasons part, without rows, is named').toEqual([null, 'Screen Failure Reasons']);
  await expect(card(page, 'screen-failure-reasons').locator('[data-empty="no-rows"]')).toBeVisible();
  await expect(card(page, 'screening-disposition').locator('.dist-row').first(), 'its other breakdown draws').toBeVisible();
});

test('10.16: each panel layout, light and dark, for visual comparison with the 24 Nov combined-widget designs (visual comparison) (#10)', async ({ app, page, evidence }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const theme of ['light', 'dark']) {
    for (const [label, layouts] of [
      ['the defaults: Premature Deaths Stacked with its table, Eligibility Side by side', ''],
      ['both Stacked, Optional breakdowns shown', `deaths=stacked&${SHOWN}&eligibility=stacked`],
      ['both Side by side, Optional breakdowns shown', `deaths=wide&${SHOWN}&eligibility=wide`],
      ['both Bars, Optional breakdowns shown', `deaths=bars&${SHOWN}&eligibility=bars`],
      ['both Separate, Optional breakdowns shown', `deaths=separate&${SHOWN}&eligibility=separate`],
    ]) {
      await page.goto('about:blank');
      await app.openStudy(study.StudyID, undefined, `#theme=${theme}${layouts ? `&${layouts}` : ''}`);
      await evidence.shot(page, `${theme}, ${label}`);
    }
  }
});
