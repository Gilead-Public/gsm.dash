// @ts-check
// A reader's metric order (#56): grips in Config's metric list move a metric within its group, or a group among the
// groups, by mouse or by key; the table follows, and the address, the saved view and a study report's round trip keep
// the order.
import { expect, readData, shownLabel, test } from './fixtures/app.js';
import { chooseAdmin, chooseView, closeControls, control } from './fixtures/controls.js';
/** @typedef {import('@playwright/test').Page} Page */

const pop = (/** @type {Page} */ page) => page.locator('#header-controls [data-pop="config"]');
/** @param {Page} page */
async function openConfig(page) {
  if (!(await pop(page).isVisible())) await page.locator('#header-controls [data-open="config"]').click();
}
/** @param {Page} page @param {string} name */
async function openGroup(page, name) {
  await openConfig(page);
  const caret = pop(page).locator(`[data-expand="${name}"]`);
  if ((await caret.getAttribute('aria-expanded')) !== 'true') await caret.click();
}
const configGroups = (/** @type {Page} */ page) => pop(page).locator('.mgroup').evaluateAll((gs) => gs.map((g) => g.querySelector('[data-group]')?.getAttribute('data-group') ?? g.querySelector('.mgroup-head span')?.textContent));
const configMetrics = (/** @type {Page} */ page, /** @type {string} */ group) => pop(page).locator(`.mgroup[data-row="g:${group}"] [data-metric]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-metric')));
const configOrder = (/** @type {Page} */ page) => pop(page).locator('[data-metric]').evaluateAll((els) => els.map((e) => String(e.getAttribute('data-metric'))));
const bands = (/** @type {Page} */ page) => page.locator('.portfolio-table thead th.bandh[data-band]').evaluateAll((els) => els.map((e) => e.getAttribute('data-band')));
/** The open table's metric columns, by MetricID. @param {Page} page */
const columns = (page) => page.locator('.portfolio-table thead tr.cols th.metric').evaluateAll((els) => els.map((e) => e.getAttribute('data-sort')));
const tiles = (/** @type {Page} */ page) => page.locator('.portfolio-table thead th.bandh.closed .tlab').evaluateAll((els) => els.map((e) => e.getAttribute('data-abbr')));
const address = (/** @type {Page} */ page) => new URLSearchParams(new URL(page.url()).hash.slice(1));
const said = (/** @type {Page} */ page) => pop(page).locator('[role="status"]').textContent();
/** How many background animations a row is running: a moved row lights up briefly (#56). @param {Page} page @param {string} row */
const lighting = (page, row) =>
  pop(page).locator(`[data-row="${row}"]`).evaluate((el) => el.getAnimations().filter((a) => /** @type {KeyframeEffect} */ (a.effect).getKeyframes().some((k) => 'backgroundColor' in k)).length);
/** The rows a drag marks: the one dragged, dimmed, and the one it would land beside. @param {Page} page */
const marks = (page) =>
  pop(page).locator('[data-drop], [data-dragging]').evaluateAll((els) =>
    els.map((e) => [e.getAttribute('data-row'), e.hasAttribute('data-dragging') ? `dimmed to ${getComputedStyle(e).opacity}` : `line ${e.getAttribute('data-drop')}`]),
  );
const focused = (/** @type {Page} */ page) => page.evaluate(() => document.activeElement?.getAttribute('data-grip'));

/**
 * Drags a grip with the mouse onto the top or bottom half of a row. Config scrolls, so the grip is brought into view.
 * @param {Page} page @param {string} grip The grip's row, `m:<MetricID>` or `g:<group>`. @param {string} target A row.
 * @param {'before' | 'after'} where
 */
async function drag(page, grip, target, where = 'before') {
  await pop(page).locator(`[data-grip="${grip}"]`).scrollIntoViewIfNeeded();
  const from = await pop(page).locator(`[data-grip="${grip}"]`).boundingBox();
  const to = await pop(page).locator(`[data-row="${target}"]`).boundingBox();
  if (!from || !to) throw new Error(`no box for ${grip} or ${target}`);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, where === 'before' ? to.y + 3 : to.y + to.height - 3, { steps: 10 });
  await page.mouse.up();
}

/** @type {() => Array<{ name: string, metrics: string[] }>} */
const groups = () => readData('config.json').groups;
/** @param {string} name */
const groupOf = (name) => /** @type {{ name: string, metrics: string[] }} */ (groups().find((g) => g.name === name)).metrics;
/** @type {(id: string) => any} */
const metric = (id) => readData('portfolio.json').metrics.find((/** @type {any} */ m) => m.MetricID === id);
/** @param {string} id */
const label = (id) => shownLabel(metric(id));

test('56.01: each metric and each group in Config has a grip, a 24px button named for what it moves; dragging moves a metric within its group or a group among the groups, a metric dropped on another group stays, hidden ones move too, and the table follows in Compact and Detailed (#56)', async ({ app, page }) => {
  await app.open();
  const names = groups().map((g) => g.name);
  await openGroup(page, 'Safety');
  const grips = await pop(page).locator('button.grip').evaluateAll((bs) =>
    bs.map((b) => {
      const row = /** @type {HTMLElement} */ (b.closest('[data-row]'));
      const box = b.getBoundingClientRect();
      return { grip: b.getAttribute('data-grip'), row: row.getAttribute('data-row'), label: b.getAttribute('aria-label'), size: box.width ? [box.width, box.height] : null };
    }),
  );
  expect(grips.filter((g) => g.grip?.startsWith('g:')).map((g) => g.label), 'every group\'s grip').toEqual(names.map((n, i) => `Move ${n}, ${i + 1} of ${names.length} groups`));
  const metricGrips = grips.filter((g) => g.grip?.startsWith('m:'));
  expect(metricGrips.map((g) => g.grip), 'every metric\'s grip').toEqual(groups().flatMap((g) => g.metrics.map((id) => `m:${id}`)));
  const safety = /** @type {{ name: string, metrics: string[] }} */ (groups().find((g) => g.name === 'Safety')).metrics;
  expect(metricGrips.filter((g) => safety.includes(String(g.grip).slice(2))).map((g) => g.label)).toEqual(safety.map((id, j) => `Move ${label(id)}, ${j + 1} of ${safety.length} in Safety`));
  expect(grips.every((g) => g.grip === g.row), 'each grip is on the row it moves').toBe(true);
  for (const g of grips.filter((x) => x.size)) expect(g.size, String(g.grip)).toEqual([24, 24]);

  // A metric within its group.
  const [ae, sae, lb] = safety;
  await drag(page, `m:${lb}`, `m:${ae}`, 'before');
  expect(await configMetrics(page, 'Safety')).toEqual([lb, ae, sae]);
  await drag(page, `m:${lb}`, `m:${sae}`, 'after');
  expect(await configMetrics(page, 'Safety')).toEqual([ae, sae, lb]);
  await drag(page, `m:${sae}`, `m:${ae}`, 'before');
  const reordered = [sae, ae, lb];
  expect(await configMetrics(page, 'Safety')).toEqual(reordered);

  // A metric dropped on another group, or among its metrics, moves nothing.
  await openGroup(page, 'Protocol Deviations');
  const before = await configOrder(page);
  const pd = /** @type {{ name: string, metrics: string[] }} */ (groups().find((g) => g.name === 'Protocol Deviations')).metrics;
  await drag(page, `m:${ae}`, `m:${pd[0]}`, 'before');
  await drag(page, `m:${ae}`, `g:${names[0]}`, 'before');
  await drag(page, `m:${ae}`, `g:${names.at(-1)}`, 'after');
  expect(await configOrder(page), 'a metric stays in its group').toEqual(before);
  await pop(page).locator('[data-expand="Protocol Deviations"]').click();

  // A group among the groups, its metrics with it.
  await drag(page, `g:${names.at(-1)}`, `g:${names[0]}`, 'before');
  const moved = [/** @type {string} */ (names.at(-1)), ...names.slice(0, -1)];
  expect(await configGroups(page)).toEqual(moved);

  // A hidden group moves too, and shows in its new place.
  await control(page, `input[data-group="Endpoints"]`).uncheck();
  await openConfig(page);
  await drag(page, 'g:Endpoints', `g:${moved[0]}`, 'before');
  const withEndpoints = ['Endpoints', ...moved.filter((n) => n !== 'Endpoints')];
  expect(await configGroups(page)).toEqual(withEndpoints);
  await closeControls(page);
  expect(await bands(page), 'hidden, it has no band').toEqual(withEndpoints.slice(1));
  await control(page, `input[data-group="Endpoints"]`).check();

  // The table follows, in Detailed and in Compact.
  await closeControls(page);
  const order = groups().map((g) => g.name === 'Safety' ? reordered : g.metrics);
  const expected = withEndpoints.flatMap((n) => order[names.indexOf(n)]);
  await chooseView(page, 'detailed');
  expect([await bands(page), await columns(page)]).toEqual([withEndpoints, expected]);
  await chooseView(page, 'compact');
  expect([await bands(page), await tiles(page)]).toEqual([withEndpoints, expected.map((id) => metric(id).Abbreviation)]);
});

test('56.01: while a grip is dragged its row dims and a line shows where it will land; over a place it can\'t land no line shows, and a grip pressed and released without a drag leaves nothing draggable (#56)', async ({ app, page }) => {
  await app.open();
  const safety = groupOf('Safety');
  const [first, second, last] = safety;
  await openGroup(page, 'Protocol Deviations');
  await openGroup(page, 'Safety');
  /** @param {string} selector @param {number} dy From the top; negative from the bottom. */
  const at = async (selector, dy) => {
    const box = /** @type {{ x: number, y: number, width: number, height: number }} */ (await pop(page).locator(selector).boundingBox());
    return [box.x + box.width / 2, dy < 0 ? box.y + box.height + dy : box.y + dy];
  };
  await pop(page).locator(`[data-grip="m:${last}"]`).scrollIntoViewIfNeeded();
  const [gx, gy] = await at(`[data-grip="m:${last}"]`, 12);
  await page.mouse.move(gx, gy);
  await page.mouse.down();
  const [tx, ty] = await at(`[data-row="m:${first}"]`, 3);
  await page.mouse.move(tx, ty, { steps: 10 });
  expect(await marks(page), 'over a place it can land').toEqual([[`m:${first}`, 'line before'], [`m:${last}`, 'dimmed to 0.45']]);
  for (const elsewhere of [`[data-row="m:${groupOf('Protocol Deviations')[0]}"]`, `[data-row="g:${groups()[0].name}"]`]) {
    const [x, y] = await at(elsewhere, 6);
    await page.mouse.move(x, y, { steps: 10 });
    expect(await marks(page), `over ${elsewhere}`).toEqual([[`m:${last}`, 'dimmed to 0.45']]);
  }
  await page.mouse.up();
  expect([await configMetrics(page, 'Safety'), await marks(page), await pop(page).locator('[draggable]').count()], 'dropped where it can\'t land').toEqual([safety, [], 0]);

  // Pressed and released without a drag: on the grip, and over another row once the list scrolls beneath a still pointer.
  const grip = pop(page).locator(`[data-grip="m:${second}"]`);
  await grip.hover();
  await page.mouse.down();
  await page.mouse.up();
  expect(await pop(page).locator('[draggable]').count(), 'released on the grip').toBe(0);
  await grip.hover();
  await page.mouse.down();
  expect(await pop(page).locator('[draggable]').count(), 'pressed').toBe(1);
  const box = /** @type {{ x: number, y: number, width: number, height: number }} */ (await grip.boundingBox());
  await pop(page).evaluate((el) => void (el.scrollTop += el.scrollTop > 40 ? -40 : 40));
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-row]')?.getAttribute('data-row'), [box.x + box.width / 2, box.y + box.height / 2]);
  expect(under, 'another row is under the pointer').not.toBe(`m:${second}`);
  await page.mouse.up();
  expect([await pop(page).locator('[draggable]').count(), await configMetrics(page, 'Safety')], 'released over another row').toEqual([0, safety]);
});

test('56.01: a row moves only by its grip: a drag of its selected label text moves nothing (#56)', async ({ app, page }) => {
  await app.open();
  const names = groups().map((g) => g.name);
  const safety = groupOf('Safety');
  const [first, , last] = safety;
  await openGroup(page, 'Safety');
  // A browser drags selected text by firing a bubbling dragstart at its text node. Chromium under Playwright never
  // starts such a drag from the mouse, so the events a reader's drag would fire are dispatched as the browser would.
  /** @param {string} selector @param {string} type */
  const fire = (selector, type) =>
    pop(page).locator(selector).evaluate((el, type) => {
      const target = type === 'dragstart' || type === 'dragend' ? /** @type {Node} */ (el.firstChild) : el;
      const box = el.getBoundingClientRect();
      target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: new DataTransfer(), clientX: box.x + 10, clientY: box.y + 3 }));
    }, type);
  for (const [label, target] of [
    [`[data-row="m:${last}"] .mname`, `[data-row="m:${first}"]`],
    ['[data-row="g:Safety"] .mgroup-toggle > span', `[data-row="g:${names[0]}"]`],
  ]) {
    await fire(label, 'dragstart');
    expect(await marks(page), `dragging ${label}`).toEqual([]);
    await fire(target, 'dragover');
    await fire(target, 'drop');
    await fire(label, 'dragend');
    expect([await configGroups(page), await configMetrics(page, 'Safety')], `after dropping ${label}`).toEqual([names, safety]);
  }
});

test('56.01: "Other", the metrics no group lists, starts last and moves like any group (#56)', async ({ app, page }) => {
  await app.open('', { config: (/** @type {any} */ c) => void (c.groups = c.groups.slice(0, -1)) });
  const names = [...groups().slice(0, -1).map((g) => g.name), 'Other'];
  await openConfig(page);
  expect(await configGroups(page)).toEqual(names);
  expect(await pop(page).locator('[data-grip="g:Other"]').getAttribute('aria-label')).toBe(`Move Other, ${names.length} of ${names.length} groups`);
  const others = (await configMetrics(page, 'Other')).sort();
  expect(others, 'the metrics of the group left out').toEqual([...groupOf(/** @type {string} */ (groups().at(-1)?.name))].sort());
  await drag(page, 'g:Other', `g:${names[0]}`, 'before');
  const moved = ['Other', ...names.slice(0, -1)];
  expect([await configGroups(page), (await configMetrics(page, 'Other')).sort()]).toEqual([moved, others]);
  await closeControls(page);
  expect(await bands(page)).toEqual(moved);
});

test('56.02: a focused grip moves its metric or group one place with ↑ and ↓, keeps the focus, and announces the move; at the first or last place nothing moves; the moved row lights up, unless the system asks for less motion (#56)', async ({ app, page }) => {
  await app.open();
  const names = groups().map((g) => g.name);
  const pds = /** @type {{ name: string, metrics: string[] }} */ (groups().find((g) => g.name === 'Protocol Deviations')).metrics;
  await openGroup(page, 'Protocol Deviations');
  const [first, second] = pds;
  await pop(page).locator(`[data-grip="m:${first}"]`).focus();
  await page.keyboard.press('ArrowUp');
  expect([await configMetrics(page, 'Protocol Deviations'), await said(page)], 'already first').toEqual([pds, '']);
  await page.keyboard.press('ArrowDown');
  expect(await configMetrics(page, 'Protocol Deviations')).toEqual([second, first]);
  expect([await focused(page), await said(page)]).toEqual([`m:${first}`, `${label(first)} moved to 2 of 2 in Protocol Deviations`]);
  await expect.poll(() => lighting(page, `m:${first}`), 'the moved row lights up').toBe(1);
  await page.keyboard.press('ArrowDown');
  expect(await configMetrics(page, 'Protocol Deviations'), 'already last').toEqual([second, first]);

  const safety = names.indexOf('Safety');
  await pop(page).locator('[data-grip="g:Safety"]').focus();
  await page.keyboard.press('ArrowUp');
  const up = [...names.slice(0, safety - 1), 'Safety', names[safety - 1], ...names.slice(safety + 1)];
  expect(await configGroups(page)).toEqual(up);
  expect([await focused(page), await said(page)]).toEqual(['g:Safety', `Safety moved to ${safety} of ${names.length} groups`]);
  expect(await pop(page).locator('[data-grip="g:Safety"]').getAttribute('aria-label'), 'its name gives its new place').toBe(`Move Safety, ${safety} of ${names.length} groups`);
  await closeControls(page);
  expect(await bands(page)).toEqual(up);

  // A reader whose system asks for less motion gets the move without the light.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openConfig(page);
  await pop(page).locator('[data-row="g:Safety"]').evaluate((el) => el.getAnimations().forEach((a) => a.finish()));
  expect(await lighting(page, 'g:Safety'), 'the earlier move\'s light is over').toBe(0);
  await pop(page).locator('[data-grip="g:Safety"]').focus();
  await page.keyboard.press('ArrowDown');
  expect([await configGroups(page), await said(page)]).toEqual([names, `Safety moved to ${safety + 1} of ${names.length} groups`]);
  await page.waitForTimeout(100);
  expect(await lighting(page, 'g:Safety')).toBe(0);
});

test('56.03: the address carries the order, every offered metric once, only when it differs from the configured one; it survives a reload, the saved view and a study report and its back link, and Reset returns the configured order (#56)', async ({ app, page }) => {
  await app.open();
  const names = groups().map((g) => g.name);
  const configured = groups().flatMap((g) => g.metrics);
  await openGroup(page, 'Safety');
  await pop(page).locator('[data-grip="g:Safety"]').focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowUp');
  const safety = /** @type {{ name: string, metrics: string[] }} */ (groups().find((g) => g.name === 'Safety')).metrics;
  await pop(page).locator(`[data-grip="m:${safety[0]}"]`).focus();
  await page.keyboard.press('ArrowDown');
  const shown = await configOrder(page);
  expect(address(page).getAll('order')).toEqual(shown);
  expect([...shown].sort(), 'every offered metric, once').toEqual([...configured].sort());
  const view = await bands(page);

  const kept = async (/** @type {string} */ when) => {
    await openConfig(page);
    expect(await configOrder(page), when).toEqual(shown);
    await closeControls(page);
    expect(await bands(page), when).toEqual(view);
  };
  await closeControls(page);
  await page.reload();
  await kept('after a reload');
  const hash = new URL(page.url()).hash;
  await page.goto('about:blank');
  await app.open();
  await kept('from the saved view');
  expect(new URL(page.url()).hash).toBe(hash);

  await page.locator('#app a[data-study]').first().click();
  const back = page.locator('#app a.back');
  await back.waitFor();
  expect(new URLSearchParams(String(await back.getAttribute('href')).split('#')[1]).getAll('order'), 'the back link').toEqual(shown);
  await back.click();
  await page.locator('#app > .layout').waitFor();
  await kept('after a study report and its back link');

  // Moved back, the order is the configured one, and the address leaves it out.
  await openGroup(page, 'Safety');
  await pop(page).locator(`[data-grip="m:${safety[0]}"]`).focus();
  await page.keyboard.press('ArrowUp');
  await pop(page).locator('[data-grip="g:Safety"]').focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown');
  expect([await configOrder(page), address(page).has('order')]).toEqual([configured, false]);

  await page.locator('[data-grip="g:Safety"]').focus();
  await page.keyboard.press('ArrowUp');
  expect(address(page).has('order')).toBe(true);
  await closeControls(page);
  await control(page, 'button[data-reset]').click();
  await openConfig(page);
  expect([await configOrder(page), address(page).has('order')], 'after Reset').toEqual([configured, false]);
  await closeControls(page);
  expect(await bands(page)).toEqual(names);
});

test('56.03: an address whose order names only metrics the portfolio doesn\'t offer opens the saved view, and keeps it (#56)', async ({ app, page }) => {
  await app.open();
  await control(page, 'button[data-filter="phase"][data-value="P1"]').click();
  await openGroup(page, 'Safety');
  await pop(page).locator('[data-grip="g:Safety"]').focus();
  await page.keyboard.press('ArrowUp');
  const saved = address(page).toString();
  expect(saved).toContain('order=');
  for (const hash of ['#order=Analysis_removed', `#order=Analysis_removed&order=${readData('config.json').exclude[0]}`]) {
    await page.goto('about:blank');
    await app.open(hash);
    expect(address(page).toString(), hash).toBe(saved);
  }
  await page.goto('about:blank');
  await app.open();
  expect(address(page).toString(), 'the saved view is kept').toBe(saved);
});

test('56.03: an address\'s order puts the metrics it names first in their group, and their groups first, and is rewritten in full (#56)', async ({ app, page }) => {
  const safety = /** @type {{ name: string, metrics: string[] }} */ (groups().find((g) => g.name === 'Safety')).metrics;
  const last = /** @type {string} */ (safety.at(-1));
  await app.open(`#order=${last}&order=Analysis_unknown`);
  const names = groups().map((g) => g.name);
  expect((await bands(page))[0]).toBe('Safety');
  expect(await bands(page)).toEqual(['Safety', ...names.filter((n) => n !== 'Safety')]);
  await openConfig(page);
  expect(await configMetrics(page, 'Safety')).toEqual([last, ...safety.slice(0, -1)]);
  expect(address(page).getAll('order')).toEqual(await configOrder(page));
});

for (const [setup, config] of /** @type {const} */ ([
  ['without groups', (/** @type {any} */ c) => void delete c.groups],
  ['with one group holding every metric', (/** @type {any} */ c) => void (c.groups = [{ name: 'All', metrics: c.groups.flatMap((/** @type {any} */ g) => g.metrics) }])],
])) {
  test(`56.04: ${setup}, the metrics reorder in the one list and no group has a grip (#56)`, async ({ app, page }) => {
    await app.open('', { config });
    await openConfig(page);
    expect(await pop(page).locator('[data-grip^="g:"]').count()).toBe(0);
    const ids = await configOrder(page);
    expect(await pop(page).locator('[data-grip^="m:"]').count()).toBe(ids.length);
    const band = setup === 'without groups' ? 'Metrics' : 'All';
    await pop(page).locator(`[data-grip="m:${ids[1]}"]`).focus();
    await page.keyboard.press('ArrowUp');
    expect(await said(page)).toBe(`${label(ids[1])} moved to 1 of ${ids.length} in ${band}`);
    await closeControls(page);
    await chooseView(page, 'detailed');
    expect((await columns(page)).slice(0, 2)).toEqual([ids[1], ids[0]]);
  });
}

test('56.05: Config\'s metric list with its grips, in the light and dark themes, as a popover and as a side panel, with a moved row lit up and during a drag, for visual comparison with this issue\'s Scope (#56)', async ({ app, page, evidence }) => {
  await app.open();
  const safety = groupOf('Safety');
  const [first, , last] = safety;
  for (const theme of ['light', 'dark']) {
    await chooseAdmin(page, 'theme', theme);
    for (const panel of ['popover', 'side']) {
      const where = `${theme} theme, Config as a ${panel === 'side' ? 'side panel' : 'popover'}`;
      await chooseAdmin(page, 'cfgpanel', panel);
      await openGroup(page, 'Safety');
      // The side panel slides in; it is put in place before anything is measured.
      await pop(page).evaluate((el) => el.getAnimations().forEach((a) => a.finish()));
      await pop(page).locator(`[data-grip="m:${first}"]`).focus();
      await page.keyboard.press('ArrowDown');
      await expect.poll(() => lighting(page, `m:${first}`)).toBe(1);
      // The light lasts 600 ms; it is held a third of the way through for the capture, then let finish.
      const hold = (/** @type {boolean} */ on) =>
        pop(page).locator(`[data-row="m:${first}"]`).evaluate((el, on) => el.getAnimations().forEach((a) => (on ? (a.pause(), (a.currentTime = 200)) : a.finish())), on);
      await hold(true);
      await evidence.shot(page, `${where}: ${label(first)} moved down by key, its grip focused and its row lit up`);
      await hold(false);
      await page.keyboard.press('ArrowUp');
      await expect.poll(() => lighting(page, `m:${first}`)).toBe(1);
      await hold(false);

      const from = /** @type {{ x: number, y: number, width: number, height: number }} */ (await pop(page).locator(`[data-grip="m:${last}"]`).boundingBox());
      const to = /** @type {{ x: number, y: number, width: number, height: number }} */ (await pop(page).locator(`[data-row="m:${first}"]`).boundingBox());
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x + to.width / 2, to.y + 3, { steps: 10 });
      expect(await marks(page), where).toEqual([[`m:${first}`, 'line before'], [`m:${last}`, 'dimmed to 0.45']]);
      await evidence.shot(page, `${where}: ${label(last)} dragged over the top of ${label(first)}: its row dims, and a line shows where it will land`);
      // Back over its own row, so the drop moves nothing.
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2, { steps: 10 });
      await page.mouse.up();
      expect(await configMetrics(page, 'Safety')).toEqual(safety);
      await closeControls(page);
    }
  }
});
