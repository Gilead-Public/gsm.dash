// @ts-check
// #16: the portfolio's defaults come from the configuration in its data document. The hash overrides them, and the
// view survives a reload and the trip to a study report and back under any configuration.
import { BUILT_IN_VIEW, expect, offered, readData, shownLabel, test } from './fixtures/app.js';
import { canonicalDom, capturePortfolio } from './fixtures/baseline.js';
import { chooseView, closeControls, control } from './fixtures/controls.js';
import { expectSeen, visibleLines } from './fixtures/visible.js';
import { shownMetrics } from '../test/qual/pooling.js';
import { cardMetrics, withCards } from './fixtures/tiles.js';
/** @typedef {import('@playwright/test').Page} Page */

test.describe.configure({ timeout: 120_000 });

const portfolio = readData('portfolio.json');
/** @type {Array<{ MetricID: string, GroupLevel: string, Active?: boolean, Abbreviation: string, ShortName?: string }>} */
const catalog = portfolio.metrics;
/** @type {Array<{ StudyID: string, params: Record<string, string> }>} */
const studies = portfolio.studies;
const eligible = offered(catalog.filter((m) => m.Active !== false && m.GroupLevel === 'Site')).map((m) => m.MetricID);
// The example data's configuration (its metric groups), with every other key moved from its built-in default.
const CONFIG = { ...readData('config.json'), groupBy: 'phase', show: ['den', 'trend'], metrics: ['Analysis_kri0003', 'Analysis_kri0004'], view: 'custom' };
const study = 'STUDY004';
const studyParams = /** @type {{ params: Record<string, string> }} */ (studies.find((s) => s.StudyID === study)).params;

/** @param {unknown} config */
const configured = (config) => ({ document: (/** @type {any} */ doc) => void (doc.config = config), beside: [study] });


/**
 * The table's markup in the baseline's canonical form, which writes each study link without the hash it carries.
 * @param {Page} page
 */
const tableMarkup = (page) => page.locator('.portfolio-table table.po').evaluate(canonicalDom);

/** @param {Page} page */
async function controls(page) {
  return {
    view: await control(page, 'button[data-display][aria-pressed="true"]').getAttribute('data-display'),
    groupBy: await control(page, 'select[data-groupby]').inputValue(),
    hidden: (await control(page, 'input[data-metric]:not(:checked)').locator.evaluateAll((els) => els.map((e) => e.getAttribute('data-metric')))).sort(),
    shown: (await control(page, 'input[data-metric]:checked').locator.evaluateAll((els) => els.map((e) => e.getAttribute('data-metric')))).sort(),
  };
}

/** The views saved in this browser, as saved. @param {Page} page */
const savedViews = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('gsm.dash:view:')).map((k) => localStorage.getItem(k)));

/**
 * The table under each Cell display (#47), ending in Custom.
 * @param {Page} page
 */
async function allViews(page) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const view of /** @type {const} */ (['compact', 'detailed', 'custom'])) {
    await chooseView(page, view);
    await page.mouse.move(0, 0);
    out[view] = await tableMarkup(page);
  }
  return out;
}

/**
 * The Show in each cell chips, which Config shows under Custom only (#47).
 * @param {Page} page
 */
async function customChips(page) {
  const chips = await control(page, 'button[data-show]').locator.evaluateAll((els) => els.map((e) => [e.getAttribute('data-show'), e.getAttribute('aria-pressed')]));
  return Object.fromEntries(chips);
}

test('16.01: with every setting configured away from its built-in default, the portfolio opens on the configured view (#16)', async ({ app, page }) => {
  // The same view reached through the controls, under the example data's own configuration.
  await app.openReport('portfolio');
  await control(page, 'select[data-groupby]').selectOption('phase');
  await chooseView(page, 'custom');
  for (const part of ['num', 'rate', 'den', 'trend']) await control(page, `button[data-show="${part}"]`).click();
  for (const id of CONFIG.metrics) await control(page, `input[data-metric="${id}"]`).uncheck();
  const reference = await allViews(page);

  // Forget the view the reference left saved, and load afresh, so the configured report can only open on its own
  // defaults: under the sub-path the two reports share an address, and with it a saved view.
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('gsm.dash:view:')) localStorage.removeItem(k); });
  expect(await savedViews(page), 'no saved view before the configured report opens').toEqual([]);
  await page.goto('about:blank');
  await app.openReport('portfolio', configured(CONFIG));
  const shown = await controls(page);
  expect([shown.view, shown.groupBy]).toEqual(['custom', 'phase']);
  await page.mouse.move(0, 0);
  expect(await tableMarkup(page), 'the table opens in Custom').toEqual(reference.custom);
  expect(shown.hidden).toEqual([...CONFIG.metrics].sort());
  expect(shown.shown).toEqual(eligible.filter((id) => !CONFIG.metrics.includes(id)).sort());
  expect(await customChips(page)).toEqual({ num: 'false', den: 'true', rate: 'false', trend: 'true' });
  expect(await allViews(page), 'the table equals the same view set through the controls, under each Cell display').toEqual(reference);

  const table = page.locator('.portfolio-table table.po');
  const phases = [...new Set(studies.map((s) => s.params.phase))].sort((a, b) => a.localeCompare(b));
  expect(phases.length).toBeGreaterThan(1);
  const buckets = await table.locator('tbody tr.bucket td.grp').evaluateAll((tds) =>
    tds.map((td) => {
      const copy = /** @type {Element} */ (td.cloneNode(true));
      for (const e of copy.querySelectorAll('.tri, .nick, .info')) e.remove();
      return (copy.textContent ?? '').trim();
    }),
  );
  expect(buckets, 'grouped by phase').toEqual(phases);
  await chooseView(page, 'compact');
  const columns = await table.locator('thead th.bandh .tlab').allTextContents();
  const named = (/** @type {string} */ id) => shownLabel(/** @type {any} */ (catalog.find((m) => m.MetricID === id)));
  expect(columns.map((c) => c.trim()).sort(), 'every eligible metric but the hidden ones').toEqual(
    eligible.filter((id) => !CONFIG.metrics.includes(id)).map(named).sort(),
  );
});

/**
 * Settings away from the configuration, through the controls. The configuration opens in Custom, where the cell
 * contents are set; each change ends on the Cell display it is checked under.
 * @type {Record<string, (page: Page) => Promise<void>>}
 */
const CHANGES = {
  'as configured': async () => {},
  'changed to other values': async (page) => {
    await control(page, 'select[data-groupby]').selectOption('status');
    for (const part of ['den', 'num']) await control(page, `button[data-show="${part}"]`).click();
    await control(page, 'input[data-metric="Analysis_kri0003"]').check();
    await control(page, 'input[data-metric="Analysis_kri0005"]').uncheck();
    await chooseView(page, 'detailed');
  },
  'changed back to the built-in defaults': async (page) => {
    await control(page, 'select[data-groupby]').selectOption('none');
    for (const part of ['den', 'trend', 'num', 'rate']) await control(page, `button[data-show="${part}"]`).click();
    for (const id of CONFIG.metrics) await control(page, `input[data-metric="${id}"]`).check();
    await chooseView(page, 'compact');
  },
};
/** @type {Record<string, string>} */
const LEFT_IN = { 'as configured': 'custom', 'changed to other values': 'detailed', 'changed back to the built-in defaults': 'compact' };

test('16.03: under a configuration, the portfolio comes back as it was left after a reload and after a study report and its back link, and the study report shows exactly the metrics the portfolio showed (#16)', async ({ app, page }) => {
  for (const [what, change] of Object.entries(CHANGES)) {
    await app.openReport('portfolio', configured(CONFIG));
    // Each change starts from the configured defaults, not from the view the last one left saved in the browser.
    await control(page, '[data-reset]').click();
    await change(page);
    const groupBy = await control(page, 'select[data-groupby]').inputValue();
    // Groups open by default (#47): close one other than the study's, so the study's link stays in view.
    const other = groupBy === 'none' ? null : studies.map((s) => s.params[groupBy]).find((v) => v !== studyParams[groupBy]);
    if (other) await page.locator(`tr[data-bucket="${other}"] td.grp`).click();
    await page.mouse.move(0, 0);
    const left = page.url();
    const before = await capturePortfolio(page, 'before leaving');
    const { shown, view } = await controls(page);
    expect(view, `${what}: the view`).toBe(LEFT_IN[what]);
    if (what === 'changed back to the built-in defaults') expect(shown, `${what}: every metric shown`).toEqual([...eligible].sort());
    else expect(shown.length, what).toBeLessThan(eligible.length);

    await page.reload();
    await page.locator('#app > .layout').waitFor();
    await page.mouse.move(0, 0);
    expect(page.url(), `${what}: reload`).toBe(left);
    expect((await controls(page)).view, `${what}: reload`).toBe(view);
    expect((await capturePortfolio(page, 'before leaving')).text, `${what}: reload`).toBe(before.text);

    await page.locator(`#app .portfolio-table a[data-study="${study}"]`).first().click();
    await page.locator(`#app > [data-study="${study}"] .card`).first().waitFor();
    expect(await cardMetrics(page), `${what}: the study report's metrics`).toEqual(withCards(shown, catalog));

    await page.locator('#app a.back').click();
    await page.locator('#app > .layout').waitFor();
    await page.mouse.move(0, 0);
    expect(page.url(), `${what}: back link`).toBe(left);
    expect((await controls(page)).view, `${what}: back link`).toBe(view);
    expect((await capturePortfolio(page, 'before leaving')).text, `${what}: back link`).toBe(before.text);
  }
});

/** @type {Array<[string, unknown, string]>} */
const REFUSED = [
  ['an unknown key', { colour: 'red' }, 'colour'],
  ['a value outside the Controls panel\'s choices', { view: 'mixed' }, 'view'],
  ['a study-level MetricID', { metrics: [catalog.find((m) => m.Active !== false && m.GroupLevel !== 'Site')?.MetricID] }, 'metrics'],
  ['an inactive MetricID', { metrics: [catalog.find((m) => m.Active === false)?.MetricID] }, 'metrics'],
];

for (const [what, config, key] of REFUSED) {
  test(`16.04: a portfolio document whose configuration has ${what} shows the error state naming the key, not the portfolio (#16)`, async ({ app, page }) => {
    expect(JSON.stringify(config)).not.toContain('null');
    await app.openReport('portfolio', configured(config));
    await expect(page.getByRole('alert').getByRole('heading')).toHaveText("This report can't be shown");
    await expect(page.getByRole('alert')).toContainText(`config.${key}`);
    await expect(page.locator('#app .layout')).toHaveCount(0);
  });
}

const EXCLUDED = 'Analysis_kri0007';

/**
 * Where a metric shows on the portfolio: its Detailed or Custom column, its Compact label, and its Config checkbox.
 * @param {Page} page
 * @param {string} id
 */
async function placesOf(page, id) {
  const abbr = /** @type {{ Abbreviation: string }} */ (catalog.find((m) => m.MetricID === id)).Abbreviation;
  /** @type {Record<string, number>} */
  const found = {};
  for (const view of /** @type {const} */ (['compact', 'detailed', 'custom'])) {
    await chooseView(page, view);
    found[view] = await page.locator(`.portfolio-table thead th[data-sort="${id}"], .portfolio-table thead .tlab[data-abbr="${abbr}"]`).count();
  }
  found.checkbox = await control(page, `input[data-metric="${id}"]`).locator.count();
  await closeControls(page);
  return found;
}

test('16.06: an excluded metric has no column, no Config checkbox and no place in a group or in Other, and no address, saved view or Show all metrics brings it back (#16)', async ({ app, page }) => {
  expect(readData('config.json').exclude, 'the example configuration excludes it').toEqual([EXCLUDED]);
  const nowhere = { compact: 0, detailed: 0, custom: 0, checkbox: 0 };
  const everyOther = [...eligible].sort();
  expect(eligible).not.toContain(EXCLUDED);

  // Without the setting, the metric trails in Other: the check below can fail.
  await app.open('', { config: (/** @type {any} */ c) => void delete c.exclude });
  expect(await placesOf(page, EXCLUDED), 'not excluded').toEqual({ compact: 1, detailed: 1, custom: 1, checkbox: 1 });
  await chooseView(page, 'compact');
  expect((await bandsSeen(page)).at(-1), 'not excluded: in Other').toEqual(['Other', ['TDSC']]);
  await control(page, '[data-reset]').click();
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  // Listed in a group and excluded: the group shows without it.
  await page.goto('about:blank');
  await app.open('#view=compact', { config: (/** @type {any} */ c) => void c.groups[0].metrics.push(EXCLUDED) });
  const first = readData('config.json').groups[0];
  expect((await bandsSeen(page))[0], 'a group that lists it').toEqual([first.name, first.metrics.map((/** @type {string} */ id) => shownLabel(/** @type {any} */ (catalog.find((m) => m.MetricID === id))))]);
  await control(page, '[data-reset]').click();
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  await page.goto('about:blank');
  await app.open();
  expect(await placesOf(page, EXCLUDED), 'as shipped').toEqual(nowhere);
  await chooseView(page, 'compact');
  expect((await bandsSeen(page)).map(([name]) => name), 'no Other band').toEqual(readData('config.json').groups.map((/** @type {{ name: string }} */ g) => g.name));
  expect((await controls(page)).shown, 'every other metric shown').toEqual(everyOther);
  await control(page, '[data-reset]').click();
  const fresh = await tableMarkup(page);

  // An address that hides it, or shows everything, and sorts by it: nothing changes, and the address drops it.
  for (const hash of [`#hide=${EXCLUDED}&sort=${EXCLUDED}&dir=asc`, `#hide=&sort=${EXCLUDED}&dir=desc`]) {
    await page.goto('about:blank');
    await app.open(hash);
    await page.mouse.move(0, 0);
    expect(new URL(page.url()).hash, hash).toBe('');
    expect(await tableMarkup(page), `${hash}: the table as a fresh load`).toEqual(fresh);
    expect(await placesOf(page, EXCLUDED), hash).toEqual(nowhere);
    await control(page, '[data-reset]').click();
  }

  // A saved view naming it.
  await page.evaluate((id) => localStorage.setItem(`gsm.dash:view:${location.pathname.replace(/[^/]*$/, '')}`, `hide=${id}&sort=${id}&dir=asc&filter.phase=P1`), EXCLUDED);
  await page.goto('about:blank');
  await app.open();
  expect(new URL(page.url()).hash, 'a saved view naming it').toBe('#filter.phase=P1');
  expect(await placesOf(page, EXCLUDED), 'a saved view naming it').toEqual(nowhere);
  await control(page, '[data-reset]').click();

  // A view saved in the browser, then an old link that names only it: the saved view opens and is kept. An emptied
  // hide still shows every metric, and so is a view of its own.
  const p1 = studies.filter((s) => s.params.phase === 'P1').length;
  expect(p1).toBeGreaterThan(0);
  expect(p1).toBeLessThan(studies.length);
  await control(page, 'button[data-filter="phase"][data-value="P1"]').click();
  expect(await savedViews(page)).toEqual(['filter.phase=P1']);
  for (const hash of [`#hide=${EXCLUDED}`, `#sort=${EXCLUDED}&dir=asc`, `#hide=${EXCLUDED}&sort=${EXCLUDED}&dir=desc`, `#hidebygroup=${EXCLUDED}`]) {
    await page.goto('about:blank');
    await app.open(hash);
    expect(new URL(page.url()).hash, `${hash}: the saved view`).toBe('#filter.phase=P1');
    await expect(page.locator('.portfolio-table tr.study'), hash).toHaveCount(p1);
    expect(await savedViews(page), `${hash}: kept`).toEqual(['filter.phase=P1']);
  }
  await page.goto('about:blank');
  await app.open('#hide=');
  await expect(page.locator('.portfolio-table tr.study'), 'an emptied hide: its own view').toHaveCount(studies.length);
  await control(page, '[data-reset]').click();
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  // With another metric hidden by default, a link that names it and shows every metric still shows every metric.
  const byDefault = everyOther[0];
  for (const hash of ['#hide=', `#hide=${EXCLUDED}&hide=`]) {
    await page.goto('about:blank');
    await app.open(hash, { config: (/** @type {any} */ c) => void (c.metrics = [byDefault]) });
    expect((await controls(page)).shown, `${hash}: every metric shown`).toEqual(everyOther);
    expect(new URL(page.url()).hash, hash).toBe('#hide=');
    await control(page, '[data-reset]').click();
    expect((await controls(page)).hidden, `${hash}, then Reset`).toEqual([byDefault]);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }

  // Show all metrics, from every metric hidden.
  await page.goto('about:blank');
  await app.open(`#${everyOther.map((id) => `hide=${id}`).join('&')}`);
  await page.locator('[data-empty="metrics"] button').click();
  expect((await controls(page)).shown, 'Show all metrics').toEqual(everyOther);
  expect(await placesOf(page, EXCLUDED), 'Show all metrics').toEqual(nowhere);
});

test('16.06: a study report opened from the portfolio shows an excluded metric where its panels put it, leaves out the metrics the portfolio hid, and its back link returns the portfolio as it was (#16)', async ({ app, page }) => {
  const legacy = /** @type {any} */ (catalog.find((m) => m.MetricID === EXCLUDED)).ID;
  const panel = { id: 'legacy-discontinuation', title: 'Legacy discontinuation', metrics: [{ metric: legacy, widgets: [{ type: 'flag-status' }] }] };
  const hidden = /** @type {string} */ (withCards(eligible, catalog)[0]);
  // The study's report with a panel for the excluded metric, and the portfolio beside it.
  const url = await app.openReport(study, { document: (/** @type {any} */ doc) => void doc.panels.push(panel), beside: ['portfolio'] });
  await page.goto(`${url.replace(/[^/]*$/, 'portfolio.html')}#hide=${hidden}`);
  await page.locator('#app > .layout').waitFor();
  const shown = (await controls(page)).shown;
  expect(shown).toEqual(eligible.filter((id) => id !== hidden).sort());
  const left = page.url();

  await page.locator(`#app .portfolio-table a[data-study="${study}"]`).first().click();
  await page.locator(`#app > [data-study="${study}"] .card`).first().waitFor();
  const cards = await cardMetrics(page);
  expect(cards, 'the metrics the portfolio showed that have a card, and the excluded one').toEqual([...withCards(shown, catalog), EXCLUDED].sort());
  expect(cards, 'the metric the portfolio hid').not.toContain(hidden);

  await page.locator('#app a.back').click();
  await page.locator('#app > .layout').waitFor();
  expect(page.url(), 'back link').toBe(left);
  expect((await controls(page)).shown, 'back link').toEqual(shown);
  expect(await placesOf(page, EXCLUDED), 'back link').toEqual({ compact: 0, detailed: 0, custom: 0, checkbox: 0 });
});

for (const [what, id] of /** @type {Array<[string, string | undefined]>} */ ([
  ['a MetricID the catalog doesn\'t have', 'Analysis_nope'],
  ['a study-level MetricID', catalog.find((m) => m.Active !== false && m.GroupLevel !== 'Site')?.MetricID],
  ['an inactive MetricID', catalog.find((m) => m.Active === false)?.MetricID],
])) {
  test(`16.06: a portfolio document whose configuration excludes ${what} shows the error state naming the key, not the portfolio (#16)`, async ({ app, page }) => {
    expect(id).toBeDefined();
    await app.openReport('portfolio', configured({ exclude: [id] }));
    await expect(page.getByRole('alert').getByRole('heading')).toHaveText("This report can't be shown");
    await expect(page.getByRole('alert')).toContainText('config.exclude');
    await expect(page.locator('#app .layout')).toHaveCount(0);
  });
}

test('16.07: a configured note shows in italics in the page header, beside the title with a rule and at least 16px either side of it, or beneath it in a narrow window, as one paragraph of plain text, in every Cell display, grouped, and with no study left; without one, or empty, nothing shows, nor on a study report (#16)', async ({ app, page }) => {
  const note = readData('config.json').note;
  expect(typeof note === 'string' && note.length > 0, 'the example configuration has a note').toBe(true);
  const shown = page.locator('header.app .header-note');
  /** @param {string} what */
  const beside = async (what) => {
    await expectSeen(shown, what);
    expect(await visibleLines(shown), what).toEqual([note]);
    expect(await shown.evaluate((el) => el.previousElementSibling?.tagName), `${what}: right after the title`).toBe('H1');
    const [n, t] = [await shown.boundingBox(), await page.locator('header.app h1').boundingBox()];
    expect(/** @type {any} */ (n).x, `${what}: to the right of the title`).toBeGreaterThanOrEqual(/** @type {any} */ (t).x + /** @type {any} */ (t).width);
    expect(/** @type {any} */ (n).y, `${what}: on the title's row`).toBeLessThan(/** @type {any} */ (t).y + /** @type {any} */ (t).height);
    await expect(page.locator('#app .header-note'), `${what}: not in the page body`).toHaveCount(0);
    const look = await shown.evaluate((el) => {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(el);
      const rule = parseFloat(style.borderLeftWidth);
      const alpha = /rgba\([^)]*,\s*([\d.]+)\)/.exec(style.borderLeftColor);
      return {
        italic: style.fontStyle,
        rule: style.borderLeftStyle !== 'none' && rule >= 1 && style.borderLeftColor !== 'transparent' && (!alpha || Number(alpha[1]) > 0),
        before: box.left - /** @type {Element} */ (el.previousElementSibling).getBoundingClientRect().right,
        after: text.getBoundingClientRect().left - (box.left + rule),
      };
    });
    expect(look.italic, `${what}: in italics`).toBe('italic');
    expect(look.rule, `${what}: a vertical rule between the title and the note`).toBe(true);
    expect(look.before, `${what}: space between the title and the rule`).toBeGreaterThanOrEqual(16);
    expect(look.after, `${what}: space between the rule and the note`).toBeGreaterThanOrEqual(16);
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.open();
  await beside('Detailed');
  for (const view of /** @type {const} */ (['compact', 'custom'])) {
    await chooseView(page, view);
    await beside(view);
  }
  await control(page, 'select[data-groupby]').selectOption('phase');
  await beside('grouped');
  await control(page, 'select[data-groupby]').selectOption('none');
  const other = /** @type {{ StudyID: string }} */ (studies.find((s) => s.params.phase !== 'P1'));
  await control(page, 'button[data-filter="phase"][data-value="P1"]').click();
  await control(page, `input[data-filter="study"][data-value="${other.StudyID}"]`).check();
  await expect(page.locator('[data-empty="studies"]')).toBeVisible();
  await beside('no study left');
  expect(new URL(page.url()).hash, 'the note is not in the address').not.toContain('note');
  await control(page, '[data-reset]').click();

  // Too narrow for the title, the note and the buttons on one row: the note takes a row beneath them, in the header. The
  // buttons stay on the title's row while they fit there (1000px), and otherwise take a row of their own beneath it,
  // right-aligned (440px).
  for (const [width, onRow] of /** @type {Array<[number, boolean]>} */ ([[1000, true], [440, false]])) {
    const what = `${width}px`;
    await page.setViewportSize({ width, height: 900 });
    await expectSeen(shown, what);
    const [n, t, b, h] = /** @type {Array<{ x: number, y: number, width: number, height: number }>} */ (await Promise.all(['header.app .header-note', 'header.app h1', '#header-controls .hbtns', 'header.app'].map((s) => page.locator(s).boundingBox())));
    expect(n.y, `${what}: the note beneath the title`).toBeGreaterThanOrEqual(t.y + t.height);
    expect(n.y, `${what}: and beneath the buttons`).toBeGreaterThanOrEqual(b.y + b.height - 1);
    if (onRow) expect(b.y, `${what}: the buttons on the title's row`).toBeLessThan(t.y + t.height);
    else expect([b.y >= t.y + t.height, Math.abs(b.x + b.width - (h.x + h.width)) <= 2], `${what}: the buttons on a row of their own beneath the title, right-aligned`).toEqual([true, true]);
    expect(n.y + n.height, `${what}: inside the header`).toBeLessThanOrEqual(h.y + h.height);
    expect(await shown.evaluate((el) => getComputedStyle(el).fontStyle), `${what}: in italics`).toBe('italic');
    expect(await shown.evaluate((el) => parseFloat(getComputedStyle(el).borderLeftWidth)), `${what}: no rule beside it`).toBe(0);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  const markup = 'Only <b>these</b> studies & <a href="https://example.org/">no others</a>.';
  await page.goto('about:blank');
  await app.open('', { config: (/** @type {any} */ c) => void (c.note = markup) });
  await expectSeen(shown, 'with markup');
  expect(await visibleLines(shown), 'markup shows as text').toEqual([markup]);
  await expect(shown.locator('b, a')).toHaveCount(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  // Line breaks and repeated spaces collapse: one paragraph, on one line here.
  await page.goto('about:blank');
  await app.open('', { config: (/** @type {any} */ c) => void (c.note = 'Line one\n\nline   two') });
  await expectSeen(shown, 'a multi-line note');
  expect(await shown.evaluate((el) => /** @type {HTMLElement} */ (el).innerText), 'as rendered').toBe('Line one line two');
  const lineHeight = await shown.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.5);
  expect(/** @type {any} */ (await shown.boundingBox()).height, 'one line').toBeLessThan(lineHeight * 1.5 + 8);
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  for (const [what, change] of /** @type {Array<[string, (c: any) => void]>} */ ([
    ['without a note', (c) => void delete c.note],
    ['with an empty note', (c) => void (c.note = '')],
    ['with a blank note', (c) => void (c.note = '   ')],
  ])) {
    await page.goto('about:blank');
    await app.open('', { config: change });
    await expect(page.locator('.header-note'), what).toHaveCount(0);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }

  await page.goto('about:blank');
  await app.openStudy(study);
  await expect(page.locator('.header-note')).toHaveCount(0);
  expect(await page.locator('body').innerText(), 'a study report').not.toContain(note);
});

test('16.07: at any window width the header\'s buttons share the title\'s row only where there is room for both, and otherwise sit beneath it, with a short title and a long one, with a note and without (#16)', async ({ app, page }) => {
  for (const title of ['CtQ', 'Clinical trial quality oversight']) {
    for (const noted of [true, false]) {
      await page.goto('about:blank');
      await app.openReport('portfolio', { document: (/** @type {any} */ doc) => Object.assign(doc, { title }) && (noted || void delete doc.config.note) });
      await page.locator('#app > .layout').waitFor();
      const rows = { beside: 0, beneath: 0 };
      for (let width = 1100; width >= 430; width -= 10) {
        await page.setViewportSize({ width, height: 600 });
        const [t, b] = await page.evaluate(() => ['header.app h1', '#header-controls .hbtns'].map((s) => /** @type {Element} */ (document.querySelector(s)).getBoundingClientRect().toJSON()));
        const beneath = b.top >= t.bottom;
        rows[beneath ? 'beneath' : 'beside']++;
        expect(beneath || b.left >= t.right, `${width}px, "${title}"${noted ? ' and a note' : ''}: the buttons start at ${b.left}px and the title ends at ${t.right}px`).toBe(true);
      }
      expect(Math.min(rows.beside, rows.beneath), `"${title}": both arrangements were seen`).toBeGreaterThan(0);
    }
  }
});

test('16.07: a portfolio document whose note isn\'t text shows the error state naming the key, not the portfolio (#16)', async ({ app, page }) => {
  await app.openReport('portfolio', configured({ note: ['Only some studies'] }));
  await expect(page.getByRole('alert').getByRole('heading')).toHaveText("This report can't be shown");
  await expect(page.getByRole('alert')).toContainText('config.note');
  await expect(page.locator('#app .layout')).toHaveCount(0);
});

test('the example portfolio opens on Detailed with no address, in a browser with no saved view, and Reset returns to it', async ({ app, page }) => {
  expect(readData('config.json').view).toBe('detailed');
  await app.open();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('gsm.dash:view:'))), 'no saved view').toEqual([]);
  expect([(await controls(page)).view, new URL(page.url()).hash]).toEqual(['detailed', '']);
  await expect(page.locator('.portfolio-table thead th[data-sort^="Analysis_"]'), 'a column per metric').toHaveCount(eligible.length);
  await chooseView(page, 'compact');
  expect([(await controls(page)).view, new URL(page.url()).hash]).toEqual(['compact', '#view=compact']);
  await control(page, '[data-reset]').click();
  expect([(await controls(page)).view, new URL(page.url()).hash]).toEqual(['detailed', '']);
  // Without a configured view, the built-in Compact.
  await page.goto('about:blank');
  await app.open('', BUILT_IN_VIEW);
  expect([(await controls(page)).view, new URL(page.url()).hash]).toEqual(['compact', '']);
});

/**
 * The table's bands as a user reads them (Overview): each band's visible name and its metrics' visible labels.
 * @param {Page} page
 */
async function bandsSeen(page) {
  const bands = [];
  for (const th of await page.locator('.portfolio-table thead th.bandh[data-band]').all()) {
    const [name] = await visibleLines(th);
    const labels = await Promise.all((await th.locator('.tlab').all()).map((t) => visibleLines(t).then((l) => l.join(' '))));
    bands.push([name, labels]);
  }
  return bands;
}

/**
 * What the page shows of the groups, as a user reads them: the bands, Config's group checkboxes (with whether each is
 * ticked) and Config's metric list by group.
 * @param {Page} page
 */
async function groupsShown(page) {
  const bands = await bandsSeen(page);
  const host = page.locator('#header-controls');
  await host.locator('[data-open="config"]').click();
  const checkboxes = await host.locator('input[data-group]').evaluateAll((els) => els.map((i) => [i.getAttribute('data-group'), String(/** @type {HTMLInputElement} */ (i).checked)]));
  const list = [];
  for (const g of await host.locator('.metric-list .mgroup').all()) {
    const [name] = await visibleLines(g.locator('.mgroup-head'));
    list.push([name, await g.locator('input[data-metric]').evaluateAll((els) => els.map((i) => i.getAttribute('data-metric')))]);
  }
  await closeControls(page);
  return { bands, checkboxes, list };
}

test('16.05: the table\'s bands and Config\'s group checkboxes and metric list follow the configured groups, a group configured hidden starts hidden, unlisted metrics trail in Other, and without groups, or with an empty list, every metric is in one band, Metrics, with no group checkboxes, and a single group holding every metric is one band under its name, shown even if configured hidden (#16)', async ({ app, page }) => {
  /** @type {any[]} */
  const shown = shownMetrics(portfolio.metrics);
  const abbr = (/** @type {string} */ id) => shownLabel(/** @type {any} */ (catalog.find((m) => m.MetricID === id)));
  const [a, b, c, d, e] = [shown[6].MetricID, shown[1].MetricID, shown[12].MetricID, shown[3].MetricID, shown[0].MetricID];
  const groups = [{ name: 'Safety first', metrics: [a, b] }, { name: 'Parked', metrics: [c, d], hidden: true }, { name: 'Lone', metrics: [e] }];
  const rest = shown.map((m) => m.MetricID).filter((id) => ![a, b, c, d, e].includes(id));

  const all = shown.map((m) => m.MetricID);
  for (const [label, config] of /** @type {Array<[string, object]>} */ ([['without groups', {}], ['with an empty list', { groups: [] }]])) {
    await app.openReport('portfolio', configured(config));
    expect(await groupsShown(page), label).toEqual({ bands: [['Metrics', all.map(abbr)]], checkboxes: [], list: [['Metrics', all]] });
  }
  await app.openReport('portfolio', configured({ groups: [{ name: 'All of them', metrics: all, hidden: true }] }));
  expect(await groupsShown(page), 'a single group holding every metric, configured hidden').toEqual({ bands: [['All of them', all.map(abbr)]], checkboxes: [], list: [['All of them', all]] });

  await app.openReport('portfolio', configured({ groups }));
  expect(await groupsShown(page)).toEqual({
    bands: [['Safety first', [a, b].map(abbr)], ['Lone', [e].map(abbr)], ['Other', rest.map(abbr)]],
    checkboxes: [['Safety first', 'true'], ['Parked', 'false'], ['Lone', 'true'], ['Other', 'true']],
    list: [['Safety first', [a, b]], ['Parked', [c, d]], ['Lone', [e]], ['Other', rest]],
  });
});
