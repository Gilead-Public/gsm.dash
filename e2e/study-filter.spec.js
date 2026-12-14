// @ts-check
// #22: the study filter, the header's filter bar and Reset. Reset returns the page and its address to a fresh load
// under the configured defaults (#16); the study filter is kept in the address like the other filters.
import { expect, readData, test } from './fixtures/app.js';
import { capturePortfolio } from './fixtures/baseline.js';
import { chooseAdmin, chooseView, control } from './fixtures/controls.js';
import { visibleLines } from './fixtures/visible.js';
/** @typedef {import('@playwright/test').Page} Page */

test.describe.configure({ timeout: 90_000 });

/** @type {Array<{ StudyID: string, params: Record<string, string> }>} */
const studies = readData('portfolio.json').studies;
const study = 'STUDY004';
const studyProduct = /** @type {{ params: Record<string, string> }} */ (studies.find((s) => s.StudyID === study)).params.product;
const hidden = 'Analysis_kri0005';
const CONFIG = { ...readData('config.json'), groupBy: 'phase', show: ['den', 'trend'], metrics: ['Analysis_kri0003', 'Analysis_kri0004'] };
/** Every setting the address holds, besides one `filter.<param>` per filter the Controls panel offers. */
const VIEW_KEYS = ['collapse', 'dir', 'group', 'hide', 'show', 'sort', 'view', 'theme', 'perrow', 'cfgpanel', 'combine'];


/** @param {Page} page */
const hashKeys = (page) => [...new Set(new URLSearchParams(new URL(page.url()).hash.slice(1)).keys())].sort();

/**
 * Moves every setting the address holds away from both the built-in and the configured defaults, through the controls.
 * @param {Page} page
 */
async function changeEverySetting(page) {
  await control(page, 'button[data-filter="therapeutic_area"][data-value="Cardiology"]').click();
  await control(page, 'button[data-filter="phase"][data-value="P2"]').click();
  for (const status of ['Active', 'Enrolling']) await control(page, `button[data-filter="status"][data-value="${status}"]`).click();
  await control(page, `input[data-filter="study"][data-value="${study}"]`).check();
  await control(page, `button[data-filter="product"][data-value="${studyProduct}"]`).click();
  await control(page, `input[data-metric="${hidden}"]`).uncheck();
  await control(page, 'select[data-groupby]').selectOption('therapeutic_area');
  await chooseView(page, 'detailed');
  await page.locator('tr[data-bucket="Cardiology"] td.grp').click();
  await page.locator('th[data-sort="Analysis_kri0008"]').click();
  await chooseView(page, 'custom');
  await control(page, 'button[data-show="den"]').click();
  await control(page, 'button[data-show="num"]').click();
  await control(page, 'input[data-group="Data Quality"]').click();
  for (const [key, value] of [['theme', 'light'], ['perrow', '5'], ['cfgpanel', 'side'], ['combine', 'off']]) await chooseAdmin(page, key, value);
}

/** @param {Page} page */
async function settled(page) {
  await page.evaluate(() => /** @type {HTMLElement | null} */ (document.activeElement)?.blur());
  await page.mouse.move(0, 0);
}

for (const [configuration, config] of /** @type {const} */ ([['the default configuration', null], ['a non-default configuration', CONFIG]])) {
  test(`22.02: after every setting the address holds is changed, Reset leaves the address and the page equal to a fresh load, under ${configuration} (#22)`, async ({ app, page }) => {
    const overrides = config ? { document: (/** @type {any} */ doc) => void (doc.config = config) } : undefined;
    await app.openReport('portfolio', overrides);
    await page.locator('#app > .layout').waitFor();
    await settled(page);
    const freshUrl = page.url();
    const fresh = await capturePortfolio(page, 'fresh load');

    await changeEverySetting(page);
    const filters = await control(page, '[data-filter]').locator.evaluateAll((els) => els.map((e) => `filter.${e.getAttribute('data-filter')}`));
    expect([...new Set(filters)].sort(), 'the filters the Controls panel offers').toEqual(['filter.phase', 'filter.product', 'filter.status', 'filter.study', 'filter.therapeutic_area']);
    expect(hashKeys(page), 'every setting moved from its default').toEqual([...VIEW_KEYS, ...new Set(filters)].sort());

    // Reset leaves Filters and Config as they were: their open state isn't part of the view (Scope). Config is set to
    // open as a side panel, a modal over the header (#46), so Reset is pressed with Filters open and Config closed, then
    // again, back on the popover, with both open.
    const host = page.locator('#header-controls');
    const opened = () => host.locator('[data-open="filters"], [data-open="config"]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-open'), e.getAttribute('aria-expanded')]));
    if ((await host.locator('[data-open="filters"]').getAttribute('aria-expanded')) !== 'true') await host.locator('[data-open="filters"]').click();
    expect(await opened(), 'before Reset').toEqual([['filters', 'true'], ['config', 'false']]);
    await host.locator('[data-reset]').click();
    expect(await opened(), 'Reset leaves Filters open').toEqual([['filters', 'true'], ['config', 'false']]);
    await settled(page);
    expect(page.url(), 'the address').toBe(freshUrl);
    expect((await capturePortfolio(page, 'fresh load')).text, 'the page').toBe(fresh.text);

    // The capture above closed what it found open.
    await host.locator('[data-open="filters"]').click();
    await host.locator('[data-open="config"]').click();
    expect(await opened(), 'Config open, as a popover after Reset').toEqual([['filters', 'true'], ['config', 'true']]);
    await host.locator('[data-reset]').click();
    expect(await opened(), 'Reset leaves Filters and Config open').toEqual([['filters', 'true'], ['config', 'true']]);
    await expect(host.locator('.filter-bar'), 'the filter bar, after Reset').toBeVisible();
    await expect(host.locator('[data-pop="config"]'), 'Config, after Reset').toBeVisible();
    await settled(page);
    expect(page.url(), 'the address, Reset again').toBe(freshUrl);
    expect((await capturePortfolio(page, 'fresh load')).text, 'the page, with the Controls panel').toBe(fresh.text);
  });
}

test('22.03: the study filter, with studies selected, and the Reset control, for visual comparison with this issue\'s Scope (#22)', async ({ app, page }) => {
  await app.open();
  for (const id of [study, 'STUDY008']) await control(page, `input[data-filter="study"][data-value="${id}"]`).check();
  const options = control(page, 'input[data-filter="study"]').locator;
  await expect(options).toHaveCount(studies.length);
  await expect(control(page, '[data-reset]').locator).toBeVisible();
  await page.locator('#header-controls [data-open="filter:study"]').click();
  await expect(options.first()).toBeVisible();
  await settled(page);
});

test('22.04: a study-filter selection survives a reload and a study link with its back link, and Clear filters clears it with the other filters (#22)', async ({ app, page }) => {
  await app.open();
  for (const id of [study, 'STUDY008']) await control(page, `input[data-filter="study"][data-value="${id}"]`).check();
  await control(page, 'button[data-filter="phase"][data-value="P2"]').click();
  const kept = studies.filter((s) => [study, 'STUDY008'].includes(s.StudyID) && s.params.phase === 'P2').map((s) => s.StudyID);
  expect(kept, 'the selection and the phase filter keep the linked study').toContain(study);
  await expect(page.locator('.portfolio-table tr.study')).toHaveCount(kept.length);
  await settled(page);
  const left = page.url();
  expect(new URLSearchParams(new URL(left).hash.slice(1)).getAll('filter.study').sort()).toEqual([study, 'STUDY008'].sort());
  const before = await capturePortfolio(page, 'filtered');

  await page.reload();
  await page.locator('#app > .layout').waitFor();
  await settled(page);
  expect(page.url(), 'reload').toBe(left);
  expect((await capturePortfolio(page, 'filtered')).text, 'reload').toBe(before.text);

  await page.locator(`#app .portfolio-table a[data-study="${study}"]`).click();
  await page.locator(`#app > [data-study="${study}"] .tile`).first().waitFor();
  await page.locator('#app a.back').click();
  await page.locator('#app > .layout').waitFor();
  await settled(page);
  expect(page.url(), 'back link').toBe(left);
  expect((await capturePortfolio(page, 'filtered')).text, 'back link').toBe(before.text);

  await control(page, '[data-clear]').click();
  await expect(control(page, 'input[data-filter="study"]:checked, button[data-filter].on').locator).toHaveCount(0);
  await expect(page.locator('.portfolio-table tr.study')).toHaveCount(studies.length);
  expect(hashKeys(page).filter((k) => k.startsWith('filter.')), 'no filter left in the address').toEqual([]);
});

test('22.05: the filters are collapsed on load, after a reload and after a study report\'s back link; Filters shows the number of active filters; opened, a chip per filter in order, Study, Product, Therapeutic area, Phase, Status, each opening its choices and showing how many are selected, then Group rows by, which isn\'t counted and which Clear filters keeps (#22)', async ({ app, page }) => {
  await app.open();
  const host = page.locator('#header-controls');
  const filters = host.locator('[data-open="filters"]');
  const bar = host.locator('.filter-bar');
  /** @param {string} what @param {string} count */
  const collapsed = async (what, count) => {
    await expect(filters, what).toHaveAttribute('aria-expanded', 'false');
    await expect(bar, what).toBeHidden();
    expect(await visibleLines(filters), `${what}: the Filters button`).toEqual(count ? ['Filters & grouping', count] : ['Filters & grouping']);
  };
  await collapsed('on load', '');

  await filters.click();
  await expect(bar).toBeVisible();
  const chips = bar.locator('[data-open^="filter:"]');
  expect(await chips.evaluateAll((els) => els.map((e) => e.getAttribute('data-open'))), 'the chips, in order').toEqual(['filter:study', 'filter:product', 'filter:therapeutic_area', 'filter:phase', 'filter:status']);
  expect(await Promise.all((await chips.all()).map((c) => visibleLines(c).then((l) => l.join(' ')))), 'their labels').toEqual(['Study', 'Product', 'Therapeutic area', 'Phase', 'Status']);
  /** What each filter's choices read, from the data: a study's ID and nickname, or the value. @type {Record<string, string[]>} */
  const labels = {
    study: studies.map((s) => `${s.StudyID} ${s.params.nickname}`),
    product: [...new Set(studies.map((s) => s.params.product))],
    therapeutic_area: [...new Set(studies.map((s) => s.params.therapeutic_area))],
    phase: [...new Set(studies.map((s) => s.params.phase))],
    status: [...new Set(studies.map((s) => s.params.status))],
  };
  for (const [param, want] of Object.entries(labels)) {
    await bar.locator(`[data-open="filter:${param}"]`).click();
    const pop = host.locator(`[data-pop="filter:${param}"]`);
    await expect(pop, param).toBeVisible();
    const choices = await pop.locator(param === 'study' ? 'label.study-opt' : 'button[data-filter]').all();
    const read = await Promise.all(choices.map((c) => visibleLines(c).then((l) => l.join(' '))));
    expect(read.sort(), `${param}: every choice, readable`).toEqual([...want].sort());
    await page.keyboard.press('Escape');
    await expect(pop, `${param}: closed by Escape`).toBeHidden();
  }

  const [a, b] = studies;
  await control(page, `input[data-filter="study"][data-value="${a.StudyID}"]`).check();
  await control(page, `input[data-filter="study"][data-value="${b.StudyID}"]`).check();
  await control(page, `button[data-filter="phase"][data-value="${a.params.phase}"]`).click();
  const chip = (/** @type {string} */ param) => visibleLines(bar.locator(`[data-open="filter:${param}"]`));
  expect(await chip('study'), 'the study chip').toEqual(['Study', '2']);
  expect(await chip('phase'), 'the phase chip').toEqual(['Phase', '1']);
  expect(await chip('status'), 'the status chip').toEqual(['Status']);
  expect(await visibleLines(filters), 'the Filters button').toEqual(['Filters & grouping', '3']);
  const lastInBar = await bar.evaluate((el) => (el.lastElementChild?.querySelector('select[data-groupby]') ? 'group rows by' : el.lastElementChild?.textContent));
  expect(lastInBar, 'Group rows by follows the chips').toBe('group rows by');
  await control(page, 'select[data-groupby]').selectOption('phase');
  expect(await visibleLines(filters), 'Group rows by isn\'t a filter').toEqual(['Filters & grouping', '3']);

  await page.reload();
  await page.locator('#app > .layout').waitFor();
  await collapsed('after a reload', '3');
  await page.locator(`#app .portfolio-table a[data-study="${a.StudyID}"]`).first().click();
  await page.locator(`#app > [data-study="${a.StudyID}"] .tile`).first().waitFor();
  await page.locator('#app a.back').click();
  await page.locator('#app > .layout').waitFor();
  await collapsed('after the back link', '3');
  await control(page, '[data-clear]').click();
  expect([await visibleLines(filters), await control(page, 'select[data-groupby]').locator.inputValue()], 'Clear filters keeps the grouping').toEqual([['Filters & grouping'], 'phase']);
});

test('22.07: Filters offer only values some study has: a field missing or blank in every study has no chip; one blank in some studies offers only the others\' values, a selection leaves the blank ones out, and Group rows by puts them under (missing) (#22)', async ({ app, page }) => {
  const host = page.locator('#header-controls');
  const chipIds = () => host.locator('.filter-bar [data-open^="filter:"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-open')));
  const rows = () => page.locator('.portfolio-table tr.study a[data-study]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('data-study')))]);
  /** Every study's product, as `value` gives it for the study's place; undefined leaves the field out. @param {(i: number) => string | undefined} value */
  const withProducts = (value) => ({
    portfolio: (/** @type {any} */ manifest) => {
      manifest.studies = manifest.studies.map((/** @type {any} */ s, /** @type {number} */ i) => {
        const params = { ...s.params };
        const v = value(i);
        if (v === undefined) delete params.product;
        else params.product = v;
        return { ...s, params };
      });
    },
  });
  for (const [what, value] of /** @type {Array<[string, (i: number) => string | undefined]>} */ ([['omitted', () => undefined], ['empty or spaces', (i) => (i % 2 ? '' : '   ')]])) {
    await page.goto('about:blank');
    await app.open('', withProducts(value));
    expect(await chipIds(), what).toEqual(['filter:study', 'filter:therapeutic_area', 'filter:phase', 'filter:status']);
  }

  const kept = studies.slice(0, 4);
  const products = [...new Set(kept.map((s) => s.params.product))].sort();
  await page.goto('about:blank');
  await app.open('', withProducts((i) => (i < kept.length ? ` ${studies[i].params.product} ` : i % 2 ? '' : undefined)));
  expect(await chipIds(), 'partly blank').toEqual(['filter:study', 'filter:product', 'filter:therapeutic_area', 'filter:phase', 'filter:status']);
  const choices = await host.locator('[data-pop="filter:product"] button[data-filter="product"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-value')));
  expect(choices, 'only the others\' values, trimmed').toEqual(products);
  await control(page, `button[data-filter="product"][data-value="${products[0]}"]`).click();
  expect(await rows(), 'a selection leaves the blank ones out').toEqual(kept.filter((s) => s.params.product === products[0]).map((s) => s.StudyID));
  await control(page, '[data-clear]').click();
  await control(page, 'select[data-groupby]').selectOption('product');
  const buckets = await page.locator('.portfolio-table tr[data-bucket]').evaluateAll((trs) => trs.map((tr) => tr.getAttribute('data-bucket')));
  expect(buckets, 'Group rows by Product').toEqual(['(missing)', ...products]);
});

test('22.08: when no study passes the filters, the page says so, apart from hidden metrics, and its Clear filters brings every study back (#22)', async ({ app, page }) => {
  const products = [...new Set(studies.map((s) => s.params.product))];
  const areas = [...new Set(studies.map((s) => s.params.therapeutic_area))];
  const pair = products.flatMap((p) => areas.map((a) => [p, a])).find(([p, a]) => !studies.some((s) => s.params.product === p && s.params.therapeutic_area === a));
  expect(pair, 'a product and an area no study shares').toBeDefined();
  const [product, area] = /** @type {string[]} */ (pair);
  await app.open();
  await control(page, `button[data-filter="product"][data-value="${product}"]`).click();
  await control(page, `button[data-filter="therapeutic_area"][data-value="${area}"]`).click();
  await expect(page.locator('[data-empty="studies"]')).toHaveText('No studies match these filters. Clear filters');
  await expect(page.locator('[data-empty="metrics"]'), 'not mistaken for hidden metrics').toHaveCount(0);
  await expect(page.locator('.portfolio-table tr.study')).toHaveCount(0);
  await page.locator('[data-empty="studies"] button').click();
  await expect(page.locator('[data-empty]')).toHaveCount(0);
  await expect(page.locator('.portfolio-table tr.study')).toHaveCount(studies.length);
});

test('22.09: hovering or focusing a filter value says what clicking it does, Show only, Also show, Stop showing or Stop filtering on, and how many studies then pass the filters, also as its accessible description, as the status line counts them after the click; the study filter\'s values too; a value reads as text (#22)', async ({ app, page }) => {
  const total = studies.length;
  /**
   * How many studies pass these selections: a field's values with "or", the fields with "and", an empty field no filter.
   * @param {Record<string, string[]>} picks
   */
  const passing = (picks) => studies.filter((s) => Object.entries(picks).every(([param, values]) => !values.length || values.includes(param === 'study' ? s.StudyID : s.params[param]))).length;
  const host = page.locator('#header-controls');
  const tip = page.locator('#gsm-tooltip');
  /** @param {string} param @param {string} value */
  const chip = (param, value) => host.locator(`button[data-filter="${param}"][data-value="${value}"]`);
  /** Opens a filter's choices, closing any other filter's first, as they can cover its chip. @param {string} param */
  const open = async (param) => {
    const opener = host.locator(`[data-open="filter:${param}"]`);
    if ((await opener.getAttribute('aria-expanded')) === 'true') return;
    await page.keyboard.press('Escape');
    const bar = host.locator('[data-open="filters"]');
    if ((await bar.getAttribute('aria-expanded')) !== 'true') await bar.click();
    await opener.click();
  };
  /** The hover's lines, the pointer arriving afresh. @param {import('@playwright/test').Locator} target */
  const hover = async (target) => {
    await page.mouse.move(0, 0);
    await target.hover();
    await expect(tip).toBeVisible();
    return (await tip.innerText()).split('\n');
  };
  const counted = async () => (await page.locator('.portfolio-table .showing').innerText()).split(' · ')[0];

  await app.open();
  await host.locator('[data-open="filters"]').click();
  await open('product');
  const [a, b] = [...new Set(studies.map((s) => s.params.product))].sort();
  expect(await hover(chip('product', a)), 'none of its filter selected').toEqual([`Show only ${a} studies`, `${passing({ product: [a] })} of ${total} studies`]);
  await chip('product', a).click();
  await expect(tip, 'hidden once clicked, so it never shows what the click already did').toBeHidden();
  expect(await counted(), 'the status line counts what the hover said').toBe(`${passing({ product: [a] })} / ${total} studies`);
  expect(await hover(chip('product', b)), 'another of its filter selected').toEqual([`Also show ${b} studies`, `${passing({ product: [a, b] })} of ${total} studies`]);
  expect(await hover(chip('product', a)), 'the only one selected').toEqual([`Stop filtering on ${a}`, `${total} of ${total} studies`]);
  await chip('product', b).click();
  expect(await counted()).toBe(`${passing({ product: [a, b] })} / ${total} studies`);
  expect(await hover(chip('product', a)), 'selected with another').toEqual([`Stop showing ${a} studies`, `${passing({ product: [b] })} of ${total} studies`]);

  // With a phase selected too, each count keeps to that phase's studies.
  await open('phase');
  const phase = /** @type {string} */ (studies.find((s) => [a, b].includes(s.params.product))?.params.phase);
  await chip('phase', phase).click();
  expect(await counted()).toBe(`${passing({ product: [a, b], phase: [phase] })} / ${total} studies`);
  await open('product');
  expect(await hover(chip('product', b)), 'with a phase selected').toEqual([`Stop showing ${b} studies`, `${passing({ product: [a], phase: [phase] })} of ${total} studies`]);
  await page.mouse.move(0, 0);
  await chip('product', b).focus();
  await expect(tip, 'keyboard focus shows the same').toHaveText(`Stop showing ${b} studies${passing({ product: [a], phase: [phase] })} of ${total} studies`);
  await expect(chip('product', b), 'and describes it to a screen reader').toHaveAccessibleDescription(`Stop showing ${b} studies. ${passing({ product: [a], phase: [phase] })} of ${total} studies`);

  await open('study');
  for (const s of [studies[0], studies.at(-1)]) {
    const id = /** @type {{ StudyID: string }} */ (s).StudyID;
    const count = passing({ product: [a, b], phase: [phase], study: [id] });
    expect(await hover(host.locator(`label.study-opt:has(input[data-value="${id}"])`)), `the study filter's ${id}`).toEqual([`Show only ${id}`, `${count} of ${total} studies`]);
    await expect(host.locator(`input[data-filter="study"][data-value="${id}"]`), `the study filter's ${id}, described`).toHaveAccessibleDescription(`Show only ${id}. ${count} of ${total} studies`);
  }

  // A value is shown as text, whatever it holds.
  const ODD = 'A <b>&</b> B';
  await page.goto('about:blank');
  // An address of its own, so the saved view doesn't bring back the selections above.
  await app.open('#group=none', { portfolio: (/** @type {any} */ p) => void (p.studies[0].params.product = ODD) });
  await host.locator('[data-open="filters"]').click();
  await open('product');
  expect(await hover(host.locator('button[data-filter="product"]').filter({ hasText: ODD })), 'an odd value').toEqual([`Show only ${ODD} studies`, `1 of ${total} studies`]);
  await expect(tip.locator('b'), 'no markup from the value').toHaveCount(1);
});
