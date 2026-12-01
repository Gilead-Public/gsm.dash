// @ts-check
// #52: the study page's panels follow a configuration, panel → metrics → widgets, whose default is gsm.roadmap#617's
// widget configuration. The expected default is written out in fixtures/tiles.js, and every value is recomputed here
// from the fixture's rows.
import { DISTRIBUTION_CONFIG } from '../src/config/distributions.js';
import { expectedView } from '../test/qual/distributions.js';
import { expect, readData, test } from './fixtures/app.js';
import { layout } from './fixtures/card-layout.js';
import { card, DEFAULT_PANELS, ROOM_FOR_EVERY_BAR, styleFromStart, TRACKER_CARDS, valueOf } from './fixtures/tiles.js';
/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
const study = portfolio.studies[0];
const snapshot = readData(study.files[study.snapshots.at(-1)]);
/** @param {string} id @returns {any} */
const metricOf = (id) => portfolio.metrics.find((/** @type {any} */ m) => m.ID === id);
const pct = (/** @type {number} */ x) => `${(x * 100).toFixed(1)}%`;
const int = (/** @type {number} */ x) => x.toLocaleString('en-US');
const siteRows = (/** @type {string} */ id) => snapshot.results.filter((/** @type {any} */ r) => r.GroupLevel === 'Site' && r.MetricID === metricOf(id).MetricID);

/** The page's panels as drawn: id, title, classes, whether the header has a value, and each metric's block. */
const panelsShown = (/** @type {Page} */ page) =>
  page.locator('.tiles.cards > .card.panel').evaluateAll((els) =>
    els.map((p) => {
      const blocks = [...p.querySelectorAll(':scope > .tile-body > .panel-block')];
      const parts = (/** @type {Element} */ e) => [...e.querySelectorAll(':scope > .panel-part')].map((x) => x.getAttribute('data-card'));
      return {
        id: p.getAttribute('data-panel'),
        title: p.querySelector(':scope > .tile-head .name')?.textContent?.trim(),
        wide: p.classList.contains('wide'),
        headerValue: Boolean(p.querySelector(':scope > .tile-head .card-value')),
        metrics: blocks.length
          ? blocks.map((b) => ({ metric: b.getAttribute('data-metric-id'), name: b.querySelector(':scope > .part-head .name')?.textContent?.trim() ?? null, value: Boolean(b.querySelector(':scope > .part-head .card-value')), widgets: parts(b) }))
          : [{ metric: p.getAttribute('data-metric-id'), name: null, value: false, widgets: parts(/** @type {Element} */ (p.querySelector(':scope > .tile-body'))) }],
      };
    }),
  );

/** What the header or block heading should show for a metric: its pooled rate and n / N (#48). */
function expectedValue(/** @type {string} */ id) {
  const rows = siteRows(id);
  const n = rows.reduce((/** @type {number} */ a, /** @type {any} */ r) => a + r.Numerator, 0);
  const d = rows.reduce((/** @type {number} */ a, /** @type {any} */ r) => a + r.Denominator, 0);
  return metricOf(id).Display === 'per_28d'
    ? { big: ((n / d) * 28).toFixed(2), nd: `${int(n)} / ${(d / 28).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}` }
    : { big: pct(n / d), nd: `${int(n)} / ${int(d)}` };
}

/** A metric's sites by flag, as the flag bar's key reads: red is |flag| 2, amber |flag| 1, green 0, and the rest have none. */
function expectedFlags(/** @type {string} */ id) {
  const rows = siteRows(id);
  const count = (/** @type {(f: any) => boolean} */ is) => rows.filter((/** @type {any} */ r) => is(r.Flag)).length;
  const counts = [
    ['Red', count((f) => Math.abs(f) === 2)],
    ['Amber', count((f) => Math.abs(f) === 1)],
    ['Green', count((f) => f === 0)],
  ];
  const flagged = counts.reduce((a, [, k]) => a + Number(k), 0);
  return [...counts, ['No flag', rows.length - flagged]].map(([label, k]) => `${label} ${pct(Number(k) / rows.length)} (${k})`);
}

/** A breakdown's rows as a user reads them, from the fixture and configuration only (test/qual/distributions.js). */
function expectedRows(/** @type {(typeof TRACKER_CARDS)[number]} */ c) {
  const rows = snapshot.distributions.filter((/** @type {any} */ d) => d.MetricID === metricOf(c.metric).MetricID && `${d.Source}:${d.Variable}` === c.section);
  const [section] = expectedView(rows, /** @type {any} */ (DISTRIBUTION_CONFIG)[c.metric]);
  return section.bars
    .filter((/** @type {any} */ b) => !(b.kind === 'category' && (c.exclude ?? []).includes(b.label)))
    .map((/** @type {any} */ b) => `${b.label} ${section.display === 'percent' ? `${pct(b.percent)} (${int(b.count)})` : int(b.count)}`);
}

const rowsOf = (/** @type {Page} */ page, /** @type {string} */ id) =>
  card(page, id)
    .locator('.dist-row')
    .evaluateAll((rows) => rows.map((r) => `${r.querySelector('.lbl')?.textContent?.trim()} ${r.querySelector('.v')?.textContent?.replace(/\s+/g, ' ').trim()}`));

test('52.01: by default the study page shows the configured panels in order, each with its metrics and each metric\'s widgets in order (#52)', async ({ app, page }) => {
  await app.openStudy(study.StudyID);
  const seen = await panelsShown(page);
  expect(seen.map((p) => ({ id: p.id, title: p.title, wide: p.wide, metrics: p.metrics.map((m) => ({ metric: m.metric, widgets: m.widgets })) }))).toEqual(
    DEFAULT_PANELS.map((p) => ({ id: p.id, title: p.title, wide: p.layout === 'wide', metrics: p.metrics.map((m) => ({ metric: metricOf(m.metric).MetricID, widgets: m.widgets })) })),
  );
  const drawn = await page.locator('.panel-part').evaluateAll((els) => els.map((e) => [e.getAttribute('data-card'), e.querySelector(':scope > .part-body')?.getAttribute('data-state') ?? (e.querySelector('.flag-bar') ? 'ok' : null), e.querySelectorAll('.ref-problem').length]));
  expect(drawn.filter(([, state, problems]) => state !== 'ok' || problems), 'every widget draws').toEqual([]);
  await expect(page.locator('.config-notice'), 'no configuration notice').toHaveCount(0);
});

test('52.02: a panel with one metric shows its title, value and n / N in its header; a panel with several shows its title, and each metric\'s block its name, value and n / N above its widgets (#52)', async ({ app, page }) => {
  await app.openStudy(study.StudyID);
  const seen = await panelsShown(page);
  for (const [i, p] of DEFAULT_PANELS.entries()) {
    const several = p.metrics.length > 1;
    expect([seen[i].headerValue, seen[i].metrics.map((m) => [m.name, m.value])], p.id).toEqual([!several, p.metrics.map((m) => (several ? [metricOf(m.metric).Metric, true] : [null, false]))]);
    for (const m of p.metrics) {
      const value = valueOf(page, m.metric);
      await expect(value, `${m.metric}: one value`).toHaveCount(1);
      const want = expectedValue(m.metric);
      expect([await value.locator('.big').innerText(), await value.locator('.card-nd').innerText()], `${m.metric}: value and n / N`).toEqual([want.big, want.nd]);
      const head = await value.evaluate((v) => /** @type {Element} */ (v.parentElement).getBoundingClientRect().bottom);
      const first = await card(page, m.widgets[0]).evaluate((e) => e.getBoundingClientRect().top);
      expect(first, `${m.metric}: its widgets below its heading`).toBeGreaterThanOrEqual(head - 1);
    }
  }
});

test('52.03: in every panel, each flag bar\'s counts and shares and each breakdown\'s values equal independent computations from the fixture\'s rows (#52)', async ({ app, page }) => {
  await styleFromStart(page, ROOM_FOR_EVERY_BAR);
  await app.openStudy(study.StudyID);
  for (const c of TRACKER_CARDS) {
    if (c.kind === 'kri') {
      const key = await card(page, c.id).locator('.flag-key li').evaluateAll((els) => els.map((li) => li.textContent?.replace(/\s+/g, ' ').trim()));
      expect(key, `${c.id}: sites by flag`).toEqual(expectedFlags(c.metric));
    } else {
      expect(await rowsOf(page, c.id), `${c.id}: its rows`).toEqual(expectedRows(c));
    }
  }
});

test('52.04: a metric the portfolio hides has no block; a panel whose metrics are all hidden isn\'t shown; a panel of several metrics with one left still shows it under its own name (#52)', async ({ app, page }) => {
  const hide = (/** @type {string[]} */ ids) => `#${ids.map((id) => `hide=${metricOf(id).MetricID}`).join('&')}`;
  await app.openStudy(study.StudyID, undefined, hide(['kri0001', 'kri0005', 'kri0014']));
  const seen = await panelsShown(page);
  expect(seen.map((p) => p.id), 'eligibility, its one metric hidden, is gone').toEqual(DEFAULT_PANELS.map((p) => p.id).filter((id) => id !== 'eligibility'));
  const safety = seen.find((p) => p.id === 'safety');
  expect([safety?.headerValue, safety?.metrics], 'safety keeps SAE, named, with its value').toEqual([false, [{ metric: metricOf('kri0002').MetricID, name: metricOf('kri0002').Metric, value: true, widgets: ['kri0002'] }]]);
  for (const id of ['kri0001', 'kri0005', 'kri0014', 'eligibility-status', 'ie-criteria']) await expect(card(page, id), `${id} is not on the page`).toHaveCount(0);

  await page.goto('about:blank');
  await app.openStudy(study.StudyID, undefined, hide(['kri0001', 'kri0002', 'kri0005']));
  expect((await panelsShown(page)).map((p) => p.id), 'safety, all three hidden, is gone').toEqual(DEFAULT_PANELS.map((p) => p.id).filter((id) => id !== 'safety'));
});

test('52.05: each panel takes its configured layout: Side by side spans two columns, or one when the grid has one, and Stacked one; every card has one height and nothing is clipped (#52)', async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.openStudy(study.StudyID);
  const boxes = () => page.locator('.tiles.cards > .card.panel').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-panel'), width: e.getBoundingClientRect().width, height: Math.round(e.getBoundingClientRect().height) })));
  const gap = await page.locator('.tiles.cards').evaluate((g) => Number.parseFloat(getComputedStyle(g).columnGap));
  const at1440 = await boxes();
  const single = Math.min(...at1440.map((b) => b.width));
  for (const [i, p] of DEFAULT_PANELS.entries()) expect(Math.abs(at1440[i].width - (p.layout === 'wide' ? 2 * single + gap : single)), `${p.id}: ${p.layout}`).toBeLessThan(1);
  expect(new Set(at1440.map((b) => b.height)).size, 'one height').toBe(1);
  let seen = await layout(page);
  expect([seen.outside, seen.unseen], 'nothing clipped or unseen at 1440px').toEqual([[], []]);
  // Side by side: a one-metric panel's breakdowns share a row under its flag bar; a panel of several puts its metrics side by side.
  const tops = (/** @type {string[]} */ ids) => Promise.all(ids.map((id) => card(page, id).evaluate((e) => Math.round(e.getBoundingClientRect().top))));
  const [flags, status, criteria] = await tops(['kri0014', 'eligibility-status', 'ie-criteria']);
  expect([status === criteria, status > flags], 'eligibility: breakdowns in columns under the flag bar').toEqual([true, true]);
  const [ip, treatment] = await tops(['kri0019', 'kri0007-2']);
  expect(ip, 'IP and treatment: one metric per column').toBe(treatment);

  await page.setViewportSize({ width: 600, height: 900 });
  const grid = await page.locator('.tiles.cards').evaluate((g) => g.getBoundingClientRect().width);
  await expect.poll(async () => [...new Set((await boxes()).map((b) => Math.round(b.width)))], 'one column: every panel the grid\'s width').toEqual([Math.round(grid)]);
  const [status1, criteria1] = await tops(['eligibility-status', 'ie-criteria']);
  expect(criteria1, 'one column: the breakdowns stack').toBeGreaterThan(status1);
  seen = await layout(page);
  expect([seen.outside, seen.unseen], 'nothing clipped or unseen in one column').toEqual([[], []]);
});

test('52.06: the default study page, light and dark, for visual comparison with this issue\'s Scope (visual comparison) (#52)', async ({ app, page, evidence }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const theme of ['light', 'dark']) {
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, `#theme=${theme}`);
    await evidence.shot(page, `${theme}, the default panels`);
  }
});
