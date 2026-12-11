// @ts-check
import { expect, readData, test } from './fixtures/app.js';

/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
const [STUDY] = portfolio.studies.map((/** @type {any} */ s) => s.StudyID);
const KEYS = readData('study-view.json').panels.map((/** @type {any} */ p) => p.id);
const PORTFOLIO = ['filters', 'config', 'reset', 'admin'];
const STUDY_BUTTONS = ['config', 'reset', 'admin'];
const TABLE = '.portfolio-table table.po';

/** The header's buttons, left to right, by the setting that hides each. @param {Page} page */
const buttons = (page) =>
  page.locator('#header-controls button.hbtn').evaluateAll((els) =>
    els.map((e) => (e.hasAttribute('data-reset') || e.hasAttribute('data-reset-cards') ? 'reset' : String(e.getAttribute('data-open')))),
  );
const address = (/** @type {Page} */ page) => new URLSearchParams(new URL(page.url()).hash.slice(1));

/** @param {Page} page @param {string} what */
async function refused(page, what, message) {
  const alert = page.getByRole('alert');
  await expect(alert.getByRole('heading'), what).toHaveText("This report can't be shown");
  await expect(alert, what).toContainText(message);
}

test('66.02: the portfolio header shows Filters & grouping, Config, Reset and Admin unless its configuration hides one; a hidden button isn\'t drawn, the rest keep their order, Filters & grouping takes its bar with it, and with all four hidden the header has no controls (#66)', async ({ app, page }) => {
  await app.openReport('portfolio');
  expect(await buttons(page), 'the example: all four').toEqual(PORTFOLIO);
  await expect(page.locator('#header-controls .filter-bar')).toHaveCount(1);
  for (const hidden of PORTFOLIO) {
    await page.goto('about:blank');
    await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config.controls = { [hidden]: false }) });
    await expect(page.locator(TABLE)).toBeVisible();
    expect(await buttons(page), `${hidden} hidden`).toEqual(PORTFOLIO.filter((b) => b !== hidden));
    await expect(page.locator('#header-controls .filter-bar'), `${hidden} hidden: the filter bar`).toHaveCount(hidden === 'filters' ? 0 : 1);
  }
  await page.goto('about:blank');
  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config.controls = { filters: true, config: true, reset: true, admin: true }) });
  expect(await buttons(page), 'all set true').toEqual(PORTFOLIO);
  await page.goto('about:blank');
  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config.controls = Object.fromEntries(PORTFOLIO.map((b) => [b, false]))) });
  await expect(page.locator(TABLE)).toBeVisible();
  await expect(page.locator('#header-controls').locator('*'), 'all four hidden').toHaveCount(0);
});

test('66.02: with all four buttons hidden, the portfolio header leaves no empty row beside a long title in a narrow window, at 600px and 1024px (#66)', async ({ app, page }) => {
  const title = 'Clinical trial quality oversight across the whole portfolio';
  for (const width of [600, 1024]) {
    await page.goto('about:blank');
    await page.setViewportSize({ width, height: 900 });
    await app.openReport('portfolio', {
      document: (/** @type {any} */ doc) => {
        doc.title = title;
        doc.config.controls = Object.fromEntries(PORTFOLIO.map((b) => [b, false]));
      },
    });
    await expect(page.locator(TABLE)).toBeVisible();
    await expect(page.locator('header.app h1')).toHaveText(title);
    const [withSlot, without] = await page.evaluate(() => {
      const header = /** @type {HTMLElement} */ (document.querySelector('header.app'));
      const before = header.getBoundingClientRect().height;
      const slot = /** @type {HTMLElement} */ (document.getElementById('header-controls'));
      const after = (slot.remove(), header.getBoundingClientRect().height);
      header.append(slot);
      return [before, after];
    });
    expect(withSlot, `${width}px: the header's height, against its height without the slot`).toBeCloseTo(without, 0);
  }
});

test('66.02: an address\'s controls is dropped: it doesn\'t stand in for the saved view, which still opens and is kept, and a study report drops it from its address and its back link (#66)', async ({ app, page }) => {
  const savedView = () => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('gsm.dash:view:')).map(([, v]) => v));
  await app.open('#filter.phase=P1');
  expect(await savedView(), 'the filter saved').toEqual(['filter.phase=P1']);
  await page.goto('about:blank');
  await app.open('#controls=none&controls=admin&theme=dark');
  expect(await buttons(page), 'the configuration\'s buttons').toEqual(PORTFOLIO);
  expect(address(page).toString(), 'the saved view, with the Admin setting').toBe('filter.phase=P1&theme=dark');
  expect(await savedView(), 'the saved view kept').toEqual(['filter.phase=P1']);
  await page.goto('about:blank');
  await app.openStudy(STUDY, undefined, '#controls=none&filter.phase=P1');
  expect(address(page).has('controls'), 'the study\'s address').toBe(false);
  const back = new URLSearchParams(String(await page.locator('a.back').getAttribute('href')).split('#')[1]);
  expect([back.has('controls'), back.getAll('filter.phase')], 'the back link').toEqual([false, ['P1']]);
});

test('66.05: with Filters & grouping, Config and Admin hidden on the portfolio, the address\'s filter, Config and Admin settings still apply and stay in the address, which carries nothing for the buttons (#66)', async ({ app, page }) => {
  const p1 = portfolio.studies.filter((/** @type {any} */ s) => s.params.phase === 'P1').map((/** @type {any} */ s) => s.StudyID);
  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config.controls = { filters: false, config: false, admin: false }) }, '#filter.phase=P1&strip=hidden&view=compact&theme=dark');
  await expect(page.locator(TABLE)).toBeVisible();
  expect(await buttons(page)).toEqual(['reset']);
  const rows = await page.locator(`${TABLE} tr.study a[data-study]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-study')));
  expect(rows.length, 'filtered to P1').toBeGreaterThan(0);
  expect(rows.every((id) => p1.includes(id)), `${rows} are P1 studies`).toBe(true);
  await expect(page.locator('.overview-strip'), 'Config\'s strip setting').toHaveCount(0);
  await expect(page.locator(`${TABLE} thead tr.band th.closed`).first(), 'Config\'s Cell display: Compact').toBeVisible();
  await expect(page.locator(`${TABLE} thead tr.band th.open`)).toHaveCount(0);
  await expect(page.locator('html'), 'Admin\'s theme').toHaveAttribute('data-theme', 'dark');
  const kept = address(page);
  expect([kept.get('filter.phase'), kept.get('strip'), kept.get('view'), kept.get('theme')]).toEqual(['P1', 'hidden', 'compact', 'dark']);
  expect([...kept.keys()].filter((k) => /controls|filters|admin|config/.test(k)), 'nothing for the buttons').toEqual([]);
});

test('66.04: a study report\'s header shows Config, Reset cards and Admin unless its study view hides one; a hidden button isn\'t drawn and the rest keep their order, and with all three hidden the header has no controls (#66)', async ({ app, page }) => {
  await app.openReport(STUDY);
  expect(await buttons(page), 'the example: all three').toEqual(STUDY_BUTTONS);
  for (const hidden of STUDY_BUTTONS) {
    await page.goto('about:blank');
    await app.openReport(STUDY, { document: (/** @type {any} */ doc) => void (doc.controls = { [hidden]: false }) });
    await expect(page.locator('#app .study-page .cards > .card').first()).toBeVisible();
    expect(await buttons(page), `${hidden} hidden`).toEqual(STUDY_BUTTONS.filter((b) => b !== hidden));
  }
  await page.goto('about:blank');
  await app.openReport(STUDY, { document: (/** @type {any} */ doc) => void (doc.controls = { config: false, reset: false, admin: false }) });
  await expect(page.locator('#app .study-page .cards > .card').first()).toBeVisible();
  await expect(page.locator('#header-controls').locator('*'), 'all three hidden').toHaveCount(0);
});

test('66.04: a study report with no Portfolio link and every button hidden leaves no blank row in its bar: at 600px and 1440px its study line sits at the bar\'s top (#66)', async ({ app, page }) => {
  for (const width of [600, 1440]) {
    await page.goto('about:blank');
    await page.setViewportSize({ width, height: 900 });
    await app.openReport(STUDY, {
      document: (/** @type {any} */ doc) => {
        doc.portfolio = false;
        doc.controls = { config: false, reset: false, admin: false };
      },
    });
    await expect(page.locator('#app .study-page .cards > .card').first()).toBeVisible();
    await expect(page.locator('.study-bar > a.back'), `${width}px: no Portfolio link`).toHaveCount(0);
    const gaps = await page.locator('.study-bar').evaluate((bar) => {
      const b = bar.getBoundingClientRect();
      const h = /** @type {HTMLElement} */ (bar.querySelector(':scope > .dd-head')).getBoundingClientRect();
      const cs = getComputedStyle(bar);
      const px = (/** @type {string} */ v) => parseFloat(v);
      return [h.top - b.top - px(cs.borderTopWidth) - px(cs.paddingTop), b.bottom - h.bottom - px(cs.borderBottomWidth) - px(cs.paddingBottom)];
    });
    expect(gaps[0], `${width}px: above the study line`).toBeCloseTo(0, 0);
    expect(gaps[1], `${width}px: beneath it`).toBeCloseTo(0, 0);
  }
});

test('66.05: with Config and Admin hidden on a study report, the address\'s arrangement and Admin settings still apply and stay in the address (#66)', async ({ app, page }) => {
  const [first, second] = KEYS;
  await app.openReport(STUDY, { document: (/** @type {any} */ doc) => void (doc.controls = { config: false, admin: false }) }, `#cardhide=${first}&theme=dark`);
  await expect(page.locator('#app .study-page .cards > .card').first()).toBeVisible();
  expect(await buttons(page)).toEqual(['reset']);
  const panels = await page.locator('.tiles.cards > .card').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-entry')))]);
  expect(panels.includes(first), `${first} hidden by the address`).toBe(false);
  expect(panels.includes(second), `${second} shown`).toBe(true);
  await expect(page.locator('html'), 'Admin\'s theme').toHaveAttribute('data-theme', 'dark');
  expect([address(page).getAll('cardhide'), address(page).get('theme')]).toEqual([[first], 'dark']);
});

test('66.01: a portfolio whose configuration names a button it doesn\'t have, or sets one to anything but true or false, shows its error state naming the key, the value and the allowed values (#66)', async ({ app, page }) => {
  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config.controls = { admin: 'no' }) });
  await refused(page, 'admin "no"', 'config.controls.admin: "no" is not true or false; allowed: true, false');
  await page.goto('about:blank');
  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config.controls = { export: false }) });
  await refused(page, 'export', 'config.controls.export: false is under a key that is not a header button; allowed: filters, config, reset, admin');
});

test('66.03: a study report whose document names a button it doesn\'t have, or sets one to anything but true or false, shows its error state naming the place (#66)', async ({ app, page }) => {
  await app.openReport(STUDY, { document: (/** @type {any} */ doc) => void (doc.controls = { filters: false }) });
  await refused(page, 'filters', '/controls must NOT have additional properties');
  await page.goto('about:blank');
  await app.openReport(STUDY, { document: (/** @type {any} */ doc) => void (doc.controls = { admin: 'no' }) });
  await refused(page, 'admin "no"', '/controls/admin must be boolean');
});
