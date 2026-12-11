// @ts-check
// The study page's Config (#59): grips and checkboxes over the study's panels move and hide its cards; each study
// keeps its own arrangement, in its address and in the browser, apart from the portfolio's view; Reset cards returns
// the configured one.
import { expect, readData, test } from './fixtures/app.js';
import { chooseAdmin, closeControls, control } from './fixtures/controls.js';
/** @typedef {import('@playwright/test').Page} Page */

/** @type {Array<{ id: string, title: string }>} */
const PANELS = readData('study-view.json').panels;
const KEYS = PANELS.map((p) => p.id);
const titleOf = (/** @type {string} */ key) => /** @type {{ title: string }} */ (PANELS.find((p) => p.id === key)).title;
const [STUDY, OTHER] = readData('portfolio.json').studies.map((/** @type {any} */ s) => s.StudyID);

const pop = (/** @type {Page} */ page) => page.locator('#header-controls [data-pop="config"]');
/** @param {Page} page */
async function openConfig(page) {
  if (!(await pop(page).isVisible())) await page.locator('#header-controls [data-open="config"]').click();
  await pop(page).evaluate((el) => el.getAnimations().forEach((a) => a.finish()));
}
/** Config's panels, by key, in its order. @param {Page} page */
const listed = (page) => pop(page).locator('[data-row]').evaluateAll((els) => els.map((e) => String(e.getAttribute('data-row')).slice(2)));
/** The ones ticked. @param {Page} page */
const ticked = (page) => pop(page).locator('input[data-card-panel]').evaluateAll((els) => els.filter((e) => /** @type {HTMLInputElement} */ (e).checked).map((e) => e.getAttribute('data-card-panel')));
/** Each card in the grid, by the panel it comes from. @param {Page} page */
const entries = (page) => page.locator('.tiles.cards > .card').evaluateAll((els) => els.map((e) => String(e.getAttribute('data-entry'))));
/** The grid's panels in order, each once: a panel's cards sit together, so a panel seen twice apart shows twice. */
const runs = (/** @type {string[]} */ list) => list.filter((k, i) => k !== list[i - 1]);
const address = (/** @type {Page} */ page) => new URLSearchParams(new URL(page.url()).hash.slice(1));
const arrangementOf = (/** @type {Page} */ page) => [address(page).getAll('cardorder'), address(page).getAll('cardhide')];
const said = (/** @type {Page} */ page) => pop(page).locator('[role="status"]').textContent();
const focused = (/** @type {Page} */ page) => page.evaluate(() => document.activeElement?.getAttribute('data-grip'));
/** @param {Page} page @param {string} key */
const lighting = (page, key) =>
  pop(page).locator(`[data-row="p:${key}"]`).evaluate((el) => el.getAnimations().filter((a) => /** @type {KeyframeEffect} */ (a.effect).getKeyframes().some((k) => 'backgroundColor' in k)).length);
/** Moves a panel by key, `by` places, negative for up. @param {Page} page @param {string} key @param {number} by */
async function nudge(page, key, by) {
  await openConfig(page);
  await pop(page).locator(`[data-grip="p:${key}"]`).focus();
  for (let i = 0; i < Math.abs(by); i++) await page.keyboard.press(by < 0 ? 'ArrowUp' : 'ArrowDown');
}
/** @param {Page} page @param {string} key */
async function toggle(page, key) {
  await openConfig(page);
  await pop(page).locator(`input[data-card-panel="${key}"]`).click();
}
const moved = (/** @type {string[]} */ order, /** @type {string} */ key, /** @type {number} */ to) => {
  const out = order.filter((k) => k !== key);
  out.splice(to, 0, key);
  return out;
};
/** The portfolio's view kept in the browser, every entry that isn't a study's arrangement. @param {Page} page */
const portfolioStorage = (page) => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => !k.startsWith('gsm.dash:cards:'))));

test('59.01: the study header holds Config, Reset cards and Admin; Config, as a popover or a side panel, lists the study\'s panels in order, each with a grip of at least 24px named for its panel and place and a checkbox, with a hint beneath (#59)', async ({ app, page }) => {
  await app.openStudy(STUDY);
  const buttons = () => page.locator('#header-controls .hbtns > *').evaluateAll((els) => els.map((e) => /** @type {HTMLElement} */ (e).innerText.split('\n')[0].trim()));
  expect(await buttons()).toEqual(['Config', 'Reset cards', 'Admin']);
  for (const panel of ['popover', 'side']) {
    await chooseAdmin(page, 'cfgpanel', panel);
    await openConfig(page);
    expect([await pop(page).getAttribute('role'), await pop(page).getAttribute('aria-modal')], panel).toEqual(panel === 'side' ? ['dialog', 'true'] : ['group', null]);
    await expect(page.locator('[data-scrim]'), panel).toHaveCount(panel === 'side' ? 1 : 0);
    expect(await listed(page), panel).toEqual(KEYS);
    expect(await ticked(page), panel).toEqual(KEYS);
    for (const [i, key] of KEYS.entries()) {
      const grip = pop(page).locator(`[data-row="p:${key}"] button[data-grip]`);
      const box = /** @type {{ width: number, height: number }} */ (await grip.boundingBox());
      expect([box.width >= 24, box.height >= 24], `${panel}: ${key}'s grip`).toEqual([true, true]);
      expect(await grip.getAttribute('aria-label')).toBe(`Move ${titleOf(key)}, ${i + 1} of ${KEYS.length} cards`);
      await expect(pop(page).locator(`[data-row="p:${key}"] label`)).toContainText(titleOf(key));
      await expect(pop(page).locator(`[data-row="p:${key}"] label input[type="checkbox"]`), `${panel}: ${key}'s checkbox`).toBeVisible();
    }
    const hint = pop(page).locator('#card-grip-help');
    await expect(hint, panel).toBeVisible();
    await expect(hint).toHaveText('Drag a grip, or focus it and press ↑ or ↓, to move a card. Untick a card to hide it on this study.');
    expect(await pop(page).locator('button[data-grip]').first().getAttribute('aria-describedby')).toBe('card-grip-help');
    const hintTop = /** @type {{ y: number }} */ (await hint.boundingBox()).y;
    const lastRow = /** @type {{ y: number, height: number }} */ (await pop(page).locator('[data-row]').last().boundingBox());
    expect(hintTop, `${panel}: the hint beneath the list`).toBeGreaterThanOrEqual(lastRow.y + lastRow.height);
    await closeControls(page);
  }
});

test('59.02: dragging a grip, or ↑ and ↓ on a focused one, moves its panel; the focus stays and the move is announced; the row lights up unless the reader asks for less motion; the grid follows, every card of a panel with it under Separate and with combining off (#59)', async ({ app, page }) => {
  await app.openStudy(STUDY);
  expect(runs(await entries(page))).toEqual(KEYS);
  await nudge(page, 'safety', -1);
  let order = moved(KEYS, 'safety', KEYS.indexOf('safety') - 1);
  expect(await listed(page)).toEqual(order);
  expect([await focused(page), await said(page)]).toEqual(['p:safety', `Safety moved to ${KEYS.indexOf('safety')} of ${KEYS.length} cards`]);
  await expect.poll(() => lighting(page, 'safety'), 'the moved row lights up').toBe(1);
  expect(await pop(page).locator('[data-grip="p:safety"]').getAttribute('aria-label'), 'its name gives its new place').toBe(`Move Safety, ${KEYS.indexOf('safety')} of ${KEYS.length} cards`);
  expect(runs(await entries(page)), 'the grid follows').toEqual(order);
  await pop(page).locator(`[data-grip="p:${order[0]}"]`).focus();
  await page.keyboard.press('ArrowUp');
  expect([await listed(page), await said(page)], 'already first').toEqual([order, `Safety moved to ${KEYS.indexOf('safety')} of ${KEYS.length} cards`]);

  // By mouse: Screening dropped on the top half of Eligibility's row lands first.
  const from = /** @type {{ x: number, y: number, width: number, height: number }} */ (await pop(page).locator('[data-grip="p:screening"]').boundingBox());
  const to = /** @type {{ x: number, y: number, width: number, height: number }} */ (await pop(page).locator(`[data-row="p:${order[0]}"]`).boundingBox());
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 3, { steps: 10 });
  await page.mouse.up();
  order = moved(order, 'screening', 0);
  expect(await listed(page), 'dropped').toEqual(order);
  expect(runs(await entries(page))).toEqual(order);

  // Less motion: the move without the light.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await pop(page).locator('[data-row="p:safety"]').evaluate((el) => el.getAnimations().forEach((a) => a.finish()));
  await pop(page).locator('[data-grip="p:safety"]').focus();
  await page.keyboard.press('ArrowDown');
  order = moved(order, 'safety', order.indexOf('safety') + 1);
  expect([await listed(page), await focused(page)], 'moved down, the focus stays').toEqual([order, 'p:safety']);
  await page.waitForTimeout(100);
  expect(await lighting(page, 'safety')).toBe(0);
  await closeControls(page);

  // With combining off and Eligibility separate, each panel's cards, several now, still move as one.
  for (const [setting, value, key, count] of /** @type {const} */ ([['combine', 'off', 'safety', 3], ['eligibility', 'separate', 'eligibility', 3]])) {
    await chooseAdmin(page, setting, value);
    expect((await entries(page)).filter((k) => k === key), `${setting} ${value}: ${key}'s cards`).toHaveLength(count);
    expect(runs(await entries(page)), `${setting} ${value}`).toEqual(order);
    await nudge(page, key, 1);
    order = moved(order, key, order.indexOf(key) + 1);
    expect(runs(await entries(page)), `${setting} ${value}: moved`).toEqual(order);
    await closeControls(page);
  }
});

test('59.02: cards whose panel and widget ids hold the separators of a joined key each keep their own element and notes through a move (#59)', async ({ app, page }) => {
  await app.openReport(
    STUDY,
    {
      document: (/** @type {any} */ doc) => {
        /** @type {any[]} */
        const panels = readData('study-view.json').panels;
        panels[0].metrics[0].widgets[0].id = 'x|eligibility|x';
        doc.panels = panels.map((p) => (p.id === 'screening' ? { ...p, id: 'eligibility|x', title: 'Screening as eligibility|x' } : p));
      },
    },
    '#eligibility=separate',
  );
  await page.locator('#app .study-page .cards > .card').first().waitFor();
  const grid = page.locator('.tiles.cards > .card');
  const shown = () =>
    grid.evaluateAll((els) =>
      els.map((e) => ({
        now: JSON.stringify([e.getAttribute('data-entry'), e.getAttribute('data-panel')]),
        was: /** @type {any} */ (e).was ?? null,
        notes: e.querySelector(':scope > .tile-foot')?.textContent ?? '',
      })),
    );
  const pair = (/** @type {string} */ entry, /** @type {string} */ panel) => JSON.stringify([entry, panel]);
  expect((await shown()).map((c) => c.now), 'two cards a joined key would mix up').toEqual(expect.arrayContaining([pair('eligibility', 'x|eligibility|x'), pair('eligibility|x', 'eligibility|x')]));
  await grid.evaluateAll((els) => els.forEach((e) => (/** @type {any} */ (e).was = JSON.stringify([e.getAttribute('data-entry'), e.getAttribute('data-panel')]))));
  const notes = Object.fromEntries((await shown()).map((c) => [c.now, c.notes]));
  await nudge(page, 'eligibility|x', -4);
  await closeControls(page);
  const after = await shown();
  expect(after[0].now, 'moved first').toBe(pair('eligibility|x', 'eligibility|x'));
  expect(after.filter((c) => c.was !== c.now), 'every card keeps its own element').toEqual([]);
  expect(Object.fromEntries(after.map((c) => [c.now, c.notes])), 'and its notes').toEqual(notes);
});

test('59.03: unticking a panel hides its cards on this study and the grid closes up, nothing added under Show more; ticking shows them again, a metric that starts hidden under Show more and one the portfolio hides still off the page; under Separate and with combining off every card of it hides (#59)', async ({ app, page }) => {
  // AE is set to start hidden (#32), so Safety's AE card starts under Show more; the portfolio hides SAE (#27), so
  // Safety's SAE card isn't on the page at all.
  const sae = readData('portfolio.json').metrics.find((/** @type {any} */ m) => m.ID === 'kri0002').MetricID;
  await app.openReport(
    STUDY,
    {
      document: (/** @type {any} */ doc) => {
        const m = doc.metrics.find((/** @type {any} */ x) => x.ID === 'kri0001');
        m.WidgetConfigs = { ...m.WidgetConfigs, 'kri-summary': { hidden: true } };
      },
    },
    `#hide=${sae}`,
  );
  await page.locator('#app .study-page .cards > .card').first().waitFor();
  const more = page.locator('.tiles.cards > .kri-more');
  const part = (/** @type {string} */ id) => page.locator(`.tiles.cards .panel-part[data-card="${id}"]`);
  await expect(more, 'Safety\'s AE card under Show more').toHaveCount(1);
  await expect(part('kri0002'), 'SAE, which the portfolio hides, is off the page').toHaveCount(0);
  await toggle(page, 'screening');
  expect(await ticked(page)).toEqual(KEYS.filter((k) => k !== 'screening'));
  expect(runs(await entries(page))).toEqual(KEYS.filter((k) => k !== 'screening'));
  await expect(page.locator('.tiles.cards > *:not(.card):not(.kri-more)'), 'no gap left behind').toHaveCount(0);
  await toggle(page, 'safety');
  expect(runs(await entries(page))).toEqual(KEYS.filter((k) => k !== 'screening' && k !== 'safety'));
  await expect(more, 'a hidden panel leaves nothing under Show more').toHaveCount(0);
  await toggle(page, 'safety');
  await toggle(page, 'screening');
  expect(runs(await entries(page)), 'ticked again').toEqual(KEYS);
  await expect(more, 'a shown panel\'s hidden card goes under Show more again').toHaveCount(1);
  await expect(part('kri0002'), 'SAE stays off the page').toHaveCount(0);
  await closeControls(page);
  await more.click();
  await expect(part('kri0001'), 'Show more brings AE').toHaveCount(1);
  await expect(part('kri0002'), 'but not SAE').toHaveCount(0);

  for (const [setting, value, key] of /** @type {const} */ ([['combine', 'off', 'edc-queries'], ['eligibility', 'separate', 'eligibility']])) {
    await chooseAdmin(page, setting, value);
    expect((await entries(page)).filter((k) => k === key).length, `${setting} ${value}: ${key} has several cards`).toBeGreaterThan(1);
    await toggle(page, key);
    expect(await entries(page), `${setting} ${value}: none of ${key}'s cards`).not.toContain(key);
    await toggle(page, key);
    await closeControls(page);
  }
});

test('59.04: the address carries cardorder and cardhide only where they differ from the configuration; a reload and the browser keep each study\'s own; the links between the reports don\'t carry it, and the portfolio\'s view is unchanged (#59)', async ({ app, page }) => {
  await app.open();
  for (const id of [STUDY, OTHER]) await control(page, `input[data-filter="study"][data-value="${id}"]`).check();
  const view = address(page).toString();
  const saved = await portfolioStorage(page);
  const link = page.locator(`#app a[data-study][href*="${STUDY}.html"]`).first();
  await link.click();
  await page.locator('#app .study-page .cards > .card').first().waitFor();
  expect(arrangementOf(page), 'none by default').toEqual([[], []]);

  await nudge(page, 'safety', -2);
  const order = moved(KEYS, 'safety', KEYS.indexOf('safety') - 2);
  expect(arrangementOf(page), 'moved').toEqual([order, []]);
  await toggle(page, 'screening');
  expect(arrangementOf(page), 'and hidden').toEqual([order, ['screening']]);
  await nudge(page, 'safety', 2);
  expect(arrangementOf(page), 'back in the configured order').toEqual([[], ['screening']]);
  await nudge(page, 'safety', -2);
  await closeControls(page);
  const mine = /** @type {[string[], string[]]} */ ([order, ['screening']]);

  const kept = async (/** @type {string} */ when) => {
    expect(arrangementOf(page), when).toEqual(mine);
    expect(runs(await entries(page)), when).toEqual(order.filter((k) => k !== 'screening'));
  };
  await page.reload();
  await page.locator('#app .study-page .cards > .card').first().waitFor();
  await kept('after a reload');

  // The back link, and the portfolio it opens, carry the view and none of the arrangement.
  const back = page.locator('#app a.back');
  const backHash = new URLSearchParams(String(await back.getAttribute('href')).split('#')[1] ?? '');
  expect([backHash.has('cardorder'), backHash.has('cardhide')], 'the back link').toEqual([false, false]);
  await back.click();
  await page.locator('#app > .layout').waitFor();
  expect([address(page).toString(), await portfolioStorage(page)], 'the portfolio\'s view and saved filters').toEqual([view, saved]);
  expect(await link.getAttribute('href'), 'a study link').not.toMatch(/card(order|hide)/);

  // A second study has its own, and each study restores its own when it opens with none in its address.
  await page.locator(`#app a[data-study][href*="${OTHER}.html"]`).first().click();
  await page.locator('#app .study-page .cards > .card').first().waitFor();
  expect([arrangementOf(page), runs(await entries(page))], 'the other study').toEqual([[[], []], KEYS]);
  await toggle(page, 'eligibility');
  await closeControls(page);
  expect(arrangementOf(page)).toEqual([[], ['eligibility']]);
  await page.goto('about:blank');
  await app.openStudy(STUDY);
  await kept('opened again with none in its address');
  await page.goto('about:blank');
  await app.openStudy(OTHER);
  expect(arrangementOf(page), 'the other study, its own').toEqual([[], ['eligibility']]);
  await page.goto('about:blank');
  await app.open();
  expect(await portfolioStorage(page), 'the saved filters').toEqual(saved);
  await page.goto('about:blank');
  await app.open('#cardorder=safety&cardhide=screening');
  expect([address(page).toString(), await portfolioStorage(page)], 'a portfolio address holding only an arrangement: the saved view, kept').toEqual([view, saved]);

  // An address's cardorder puts the panels it names first, the rest after in their configured order, and is rewritten
  // in full; ids the study lacks are dropped, and an address naming only those opens the kept arrangement.
  await page.goto('about:blank');
  await app.openStudy(STUDY, undefined, '#cardorder=screening&cardorder=gone&cardorder=edc-queries&cardhide=gone');
  const named = ['screening', 'edc-queries', ...KEYS.filter((k) => k !== 'screening' && k !== 'edc-queries')];
  expect([arrangementOf(page), runs(await entries(page))], 'named first').toEqual([[named, []], named]);
  await page.goto('about:blank');
  await app.openStudy(OTHER, undefined, '#cardorder=gone&cardhide=gone-too');
  expect(arrangementOf(page), 'only unknown ids: the kept one').toEqual([[], ['eligibility']]);
});

test('59.04: a later panel with a repeated id is named by its id and ~2, or ~3 when another panel already has that name, and each panel moves and hides on its own, through a reload (#59)', async ({ app, page }) => {
  const panel = (/** @type {string} */ id) => readData('study-view.json').panels.find((/** @type {any} */ p) => p.id === id);
  await app.openReport(STUDY, {
    document: (/** @type {any} */ doc) => {
      doc.panels = [panel('safety'), { ...panel('edc-queries'), id: 'safety', title: 'EDC as a second safety' }, { ...panel('screening'), id: 'safety~2', title: 'Screening as safety~2' }];
    },
  });
  await page.locator('#app .study-page .cards > .card').first().waitFor();
  const keys = ['safety', 'safety~3', 'safety~2'];
  await openConfig(page);
  expect([await listed(page), runs(await entries(page))]).toEqual([keys, keys]);
  await toggle(page, 'safety~3');
  await nudge(page, 'safety~2', -2);
  const order = ['safety~2', 'safety', 'safety~3'];
  const shown = ['safety~2', 'safety'];
  expect([await listed(page), await ticked(page), arrangementOf(page)]).toEqual([order, shown, [order, ['safety~3']]]);
  await closeControls(page);
  expect(runs(await entries(page))).toEqual(shown);
  await page.reload();
  await page.locator('#app .study-page .cards > .card').first().waitFor();
  expect(runs(await entries(page)), 'after a reload').toEqual(shown);
  await openConfig(page);
  expect([await listed(page), await ticked(page)], 'after a reload').toEqual([order, shown]);
});

test('59.04: with the browser refusing storage, a shared study address alone gives the arrangement, kept through a move and a reload, and the study opened without one shows its configured cards (#59)', async ({ app, page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage is disabled', 'SecurityError');
      },
    }),
  );
  await app.openStudy(STUDY, undefined, '#cardorder=safety&cardhide=screening');
  const shared = ['safety', ...KEYS.filter((k) => k !== 'safety')];
  expect([arrangementOf(page), runs(await entries(page))], 'from the address').toEqual([[shared, ['screening']], shared.filter((k) => k !== 'screening')]);
  await nudge(page, 'edc-queries', -1);
  await closeControls(page);
  const order = moved(shared, 'edc-queries', shared.indexOf('edc-queries') - 1);
  expect(arrangementOf(page)).toEqual([order, ['screening']]);
  await page.reload();
  await page.locator('#app .study-page .cards > .card').first().waitFor();
  expect(runs(await entries(page)), 'after a reload').toEqual(order.filter((k) => k !== 'screening'));
  await page.goto('about:blank');
  await app.openStudy(STUDY);
  expect([arrangementOf(page), runs(await entries(page))], 'opened without one: nothing was kept').toEqual([[[], []], KEYS]);
});

test('a move reorders the cards without redrawing their widgets, breakdowns, tables and Bars included', async ({ app, page }) => {
  await page.addInitScript(() => document.addEventListener('widget-drawn', () => (/** @type {any} */ (window).__draws = (/** @type {any} */ (window).__draws ?? 0) + 1), true));
  // Premature deaths' breakdowns marked for Bars are optional, so Optional breakdowns shows them.
  await app.openStudy(STUDY, undefined, '#deaths=bars&optional=shown');
  await expect(page.locator('.card.panel[data-panel="premature-deaths"][data-layout="bars"] .panel-part[data-card="premature-deaths-window"]'), 'Premature deaths as Bars, its breakdowns shown').toHaveCount(1);
  const draws = () => page.evaluate(() => /** @type {any} */ (window).__draws ?? 0);
  // The page's own draws are let finish first.
  let settled = -1;
  await expect.poll(async () => {
    const was = settled;
    settled = await draws();
    return settled > 0 && settled === was;
  }, { intervals: [300] }).toBe(true);
  await nudge(page, 'premature-deaths', 2);
  await nudge(page, 'eligibility', 3);
  await nudge(page, 'safety', -2);
  await closeControls(page);
  let order = moved(KEYS, 'premature-deaths', KEYS.indexOf('premature-deaths') + 2);
  order = moved(order, 'eligibility', order.indexOf('eligibility') + 3);
  order = moved(order, 'safety', order.indexOf('safety') - 2);
  expect(runs(await entries(page)), 'moved').toEqual(order);
  await page.waitForTimeout(500);
  expect(await draws(), 'no widget redrawn').toBe(settled);
});

test('59.07: Fill gaps is ticked by default, so a later, narrower card moves up into a gap a wider one leaves; unticked, the cards read in their order with the gap left; the address carries cardfill=off only then, a reload keeps it, another study keeps its own, and Reset cards ticks it again (#59)', async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Stacked, Eligibility is one column wide, which leaves a gap in the first row at three to a row.
  const GAP = '#perrow=3&eligibility=stacked';
  /** The grid's cards in reading order, by their places in the page, and their order in it. */
  const layout = () =>
    page.locator('.tiles.cards > .card').evaluateAll((els) => {
      const boxes = els.map((e, i) => ({ i, r: e.getBoundingClientRect(), wide: e.classList.contains('wide') }));
      const reading = [...boxes].sort((a, b) => (Math.abs(a.r.top - b.r.top) > 1 ? a.r.top - b.r.top : a.r.left - b.r.left)).map((x) => x.i);
      const grid = /** @type {Element} */ (els[0].parentElement).getBoundingClientRect();
      const top = boxes.filter((b) => Math.abs(b.r.top - boxes[0].r.top) <= 1);
      const used = top.reduce((n, b) => n + b.r.width, 0) + (top.length - 1) * 16;
      return { reading, firstRowFull: used >= grid.width - 40 };
    });
  const filled = () => page.locator('#header-controls input[data-card-fill]');
  await app.openStudy(STUDY, undefined, GAP);
  await openConfig(page);
  await expect(filled(), 'ticked by default').toBeChecked();
  const on = await layout();
  expect([on.firstRowFull, on.reading.join() !== [...on.reading].sort((a, b) => a - b).join()], 'by default: the first row filled, a later card moved up').toEqual([true, true]);
  expect(runs(await entries(page)), 'its order in the page unchanged').toEqual(KEYS);
  await filled().click();
  const off = await layout();
  expect([off.firstRowFull, off.reading], 'unticked: the cards in their order, the gap left').toEqual([false, [...off.reading].sort((a, b) => a - b)]);
  expect(address(page).get('cardfill'), 'in the address').toBe('off');
  await closeControls(page);
  await page.reload();
  await page.locator('#app .study-page .cards > .card').first().waitFor();
  expect((await layout()).firstRowFull, 'after a reload').toBe(false);

  await page.goto('about:blank');
  await app.openStudy(OTHER, undefined, GAP);
  expect([address(page).has('cardfill'), (await layout()).firstRowFull], 'another study keeps its own').toEqual([false, true]);
  await page.goto('about:blank');
  await app.openStudy(STUDY, undefined, GAP);
  expect(address(page).get('cardfill'), 'restored from the browser').toBe('off');
  await page.locator('#header-controls [data-reset-cards]').click();
  expect([address(page).has('cardfill'), (await layout()).firstRowFull], 'after Reset cards').toEqual([false, true]);
});

test('32.04: with Fill gaps on, Show more stays after the cards, even where a gap it would fit is left above them (#32)', async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Two single-width panels then two Side by side ones, three to a row: the first row has an empty place.
  await app.openReport(
    STUDY,
    {
      document: (/** @type {any} */ doc) => {
        const m = doc.metrics.find((/** @type {any} */ x) => x.ID === 'kri0001');
        m.WidgetConfigs = { ...m.WidgetConfigs, 'kri-summary': { hidden: true } };
        const panel = (/** @type {string} */ id) => doc.panels.find((/** @type {any} */ p) => p.id === id);
        doc.panels = [panel('safety'), panel('study-disposition'), panel('ip-treatment'), panel('protocol-deviations')];
      },
    },
    '#perrow=3',
  );
  await page.locator('#app .study-page .cards > .card').first().waitFor();
  await expect(page.locator('.tiles.cards[data-fill]'), 'Fill gaps on').toHaveCount(1);
  const [more, lowest] = await page.locator('.tiles.cards').evaluate((g) => [
    /** @type {Element} */ (g.querySelector(':scope > .kri-more')).getBoundingClientRect().top,
    Math.max(...[...g.querySelectorAll(':scope > .card')].map((c) => c.getBoundingClientRect().bottom)),
  ]);
  expect(more, 'Show more below every card').toBeGreaterThanOrEqual(lowest - 1);
});

test('32.06: with Fill gaps on, a Charts panel opens directly after its card, even where its card would fill a gap above a wider one (#32)', async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Two single-width panels, a Side by side one, then a KRI card, three to a row: the KRI card could fill the first row.
  await app.openReport(
    STUDY,
    { document: (/** @type {any} */ doc) => { const panel = (/** @type {string} */ id) => doc.panels.find((/** @type {any} */ p) => p.id === id); doc.panels = [panel('eligibility'), panel('premature-deaths'), panel('ip-treatment'), panel('safety')]; } },
    '#perrow=3&charts=on',
  );
  await page.locator('#app .study-page .cards > .card').first().waitFor();
  await page.locator('.tiles.cards > .card[data-panel="safety"] [data-detail-metric]').first().click();
  await expect(page.locator('.tiles.cards > .detail')).toHaveCount(1);
  const gap = await page.locator('.tiles.cards').evaluate((g) => {
    const card = /** @type {Element} */ (g.querySelector(':scope > .card[data-panel="safety"]')).getBoundingClientRect();
    const detail = /** @type {Element} */ (g.querySelector(':scope > .detail')).getBoundingClientRect();
    const between = [...g.querySelectorAll(':scope > .card')].map((c) => c.getBoundingClientRect()).filter((r) => r.top > card.top + 1 && r.bottom <= detail.top + 1);
    return { below: detail.top >= card.bottom - 1, between: between.length };
  });
  expect(gap, 'the panel directly after its card, no card between').toEqual({ below: true, between: 0 });
});

test('59.05: Reset cards returns this study\'s cards to their configured order, all shown, and its address to none; its hover says so; another study\'s arrangement and the portfolio\'s view are unchanged (#59)', async ({ app, page }) => {
  await app.open();
  for (const id of [STUDY, OTHER]) await control(page, `input[data-filter="study"][data-value="${id}"]`).check();
  const saved = await portfolioStorage(page);
  await page.goto('about:blank');
  await app.openStudy(OTHER);
  await toggle(page, 'safety');
  await closeControls(page);
  await page.goto('about:blank');
  await app.openStudy(STUDY);
  await nudge(page, 'edc-queries', -3);
  await toggle(page, 'eligibility');
  await closeControls(page);
  expect(arrangementOf(page)[1]).toEqual(['eligibility']);

  const reset = page.locator('#header-controls [data-reset-cards]');
  await reset.hover();
  await expect(page.locator('#gsm-tooltip')).toBeVisible();
  await expect(page.locator('#gsm-tooltip')).toHaveText("Return this study's cards to their configured order and show them all.");
  await reset.click();
  expect(arrangementOf(page), 'none in the address').toEqual([[], []]);
  expect(runs(await entries(page)), 'the configured order, all shown').toEqual(KEYS);
  await openConfig(page);
  expect([await listed(page), await ticked(page)]).toEqual([KEYS, KEYS]);
  await closeControls(page);
  await page.reload();
  await page.locator('#app .study-page .cards > .card').first().waitFor();
  expect(runs(await entries(page)), 'and after a reload').toEqual(KEYS);

  await page.goto('about:blank');
  await app.openStudy(OTHER);
  expect(arrangementOf(page), 'the other study keeps its own').toEqual([[], ['safety']]);
  expect(await portfolioStorage(page), 'the portfolio\'s saved view').toEqual(saved);
});

test('59.06: the study page\'s Config, as a popover and as a side panel, in the light and dark themes, after a panel is moved and another hidden, for visual comparison with this issue\'s Scope (#59)', async ({ app, page, evidence }) => {
  await app.openStudy(STUDY);
  await nudge(page, 'safety', -5);
  await toggle(page, 'screening');
  await closeControls(page);
  for (const theme of ['light', 'dark']) {
    await chooseAdmin(page, 'theme', theme);
    for (const panel of ['popover', 'side']) {
      await chooseAdmin(page, 'cfgpanel', panel);
      const hold = (/** @type {boolean} */ on) =>
        pop(page).locator('[data-row="p:safety"]').evaluate((el, on) => el.getAnimations().forEach((a) => (on ? (a.pause(), (a.currentTime = 200)) : a.finish())), on);
      // Earlier moves' lights are let finish, so the one captured is this move's.
      await hold(false);
      await nudge(page, 'safety', -1);
      await expect.poll(() => lighting(page, 'safety')).toBe(1);
      await hold(true);
      await evidence.shot(page, `${theme} theme, Config as a ${panel === 'side' ? 'side panel' : 'popover'}: Safety moved up by key, its row lit up, and Screening hidden`);
      await hold(false);
      await nudge(page, 'safety', 1);
      await hold(false);
      await closeControls(page);
    }
  }
});
