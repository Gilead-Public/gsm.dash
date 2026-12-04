// @ts-check
// The portfolio enhancements prototype (src/app/enhancements.js): E01 the status strip, E02 the Distribution view, E03
// the header rugs and E04 Row 2, each switched on or off in the Admin panel and kept in the address as `enh`. Every
// other spec sees the page with the prototype off and no switches in its header (fixtures/app.js); this one sees it as
// the reports open, all on, with the header's temporary switches.
import { expect, readData, test } from './fixtures/app.js';
import { chooseHeatmap, closeControls, control } from './fixtures/controls.js';
/** @typedef {import('@playwright/test').Page} Page */

test.use({ enhDefault: 'all', enhChips: true });

/** @type {Array<{ StudyID: string, params: Record<string, string> }>} */
const studies = readData('portfolio.json').studies;
const P1 = studies.filter((s) => s.params.phase === 'P1');

/** What each enhancement puts on the page, which shows only while it is on. */
const MARKS = {
  E01: '[data-status-strip]',
  E02: '.enh-tabs [data-tab]',
  E03: 'table.po th svg.rug',
  E04: '[data-row2]',
};

/**
 * Opens the Admin panel, whose prototype section renders only while it is open.
 * @param {Page} page
 */
async function openAdmin(page) {
  const opener = page.locator('#header-controls [data-open="admin"]');
  if ((await opener.getAttribute('aria-expanded')) !== 'true') await opener.click();
}

/**
 * Switches one enhancement in the Admin panel, then closes it.
 * @param {Page} page
 * @param {string} id
 * @param {'on' | 'off'} value
 */
async function enhSwitch(page, id, value) {
  await openAdmin(page);
  await page.locator(`#header-controls button[data-enh="${id}"][data-value="${value}"]`).click();
  await closeControls(page);
}

/** @param {Page} page */
const enhParam = (page) => new URLSearchParams(new URL(page.url()).hash.slice(1)).get('enh');

/** @param {Page} page */
const shownMarks = (page) =>
  page.evaluate((marks) => Object.fromEntries(Object.entries(marks).map(([id, sel]) => [id, document.querySelectorAll(sel).length > 0])), MARKS);

/**
 * Fails the test on any console error, on top of the fixture's uncaught ones.
 * @param {Page} page
 */
function consoleErrors(page) {
  /** @type {string[]} */
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return errors;
}

/**
 * Each strip value beside the Portfolio total cell beneath the same metric's heading, matched by position.
 * @param {Page} page
 */
const stripVsTotal = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-status-strip] .ss-v[data-ss]')].map((v) => {
      const abbr = v.getAttribute('data-ss') ?? '';
      const rug = [...document.querySelectorAll('table.po th svg.rug')].find((s) => (s.getAttribute('aria-label') ?? '').startsWith(`${abbr} across`));
      const th = rug?.closest('th');
      if (!th) return { abbr, strip: v.textContent, total: null };
      const box = th.getBoundingClientRect();
      const mid = box.left + box.width / 2;
      const td = [...document.querySelectorAll('tr.total td')].find((c) => {
        const b = c.getBoundingClientRect();
        return b.left <= mid && mid <= b.right;
      });
      return { abbr, strip: v.textContent, total: td?.textContent ?? null };
    }),
  );

test('the four enhancements are on by default, and each Admin switch hides and shows only its own, kept in the address until Reset', async ({ app, page }) => {
  const errors = consoleErrors(page);
  await app.open();
  expect(await shownMarks(page)).toEqual({ E01: true, E02: true, E03: true, E04: true });
  expect(enhParam(page), 'the default leaves no trace in the address').toBeNull();
  await expect(page.locator('#header-controls [data-enh-section]'), 'the section renders only while Admin is open').toHaveCount(0);
  await openAdmin(page);
  const section = page.locator('#header-controls [data-enh-section] .enh-row');
  await expect(section).toHaveCount(4);
  await expect(section).toContainText(['E01', 'E02', 'E03', 'E04']);
  await closeControls(page);

  for (const id of Object.keys(MARKS)) {
    await enhSwitch(page, id, 'off');
    const expected = Object.fromEntries(Object.keys(MARKS).map((k) => [k, k !== id]));
    expect(await shownMarks(page), `${id} off`).toEqual(expected);
    expect(enhParam(page)).toBe(Object.keys(MARKS).filter((k) => k !== id).join(','));
    await page.reload();
    await page.locator('#app > .layout').waitFor();
    expect(await shownMarks(page), `${id} off after a reload`).toEqual(expected);
    await enhSwitch(page, id, 'on');
    expect(await shownMarks(page), `${id} on again`).toEqual({ E01: true, E02: true, E03: true, E04: true });
    expect(enhParam(page)).toBeNull();
  }

  await enhSwitch(page, 'E01', 'off');
  await enhSwitch(page, 'E03', 'off');
  expect(enhParam(page)).toBe('E02,E04');
  await page.locator('#header-controls [data-reset]').click();
  expect(await shownMarks(page), 'Reset switches them all back on').toEqual({ E01: true, E02: true, E03: true, E04: true });
  expect(errors).toEqual([]);
});

test('the address chooses the enhancements, and with none on the page is the page without the prototype', async ({ app, page, context }) => {
  const errors = consoleErrors(page);
  await app.open('#enh=e03,E01');
  expect(await shownMarks(page)).toEqual({ E01: true, E02: false, E03: true, E04: false });
  await openAdmin(page);
  await expect(page.locator('#header-controls button[data-enh="E02"][data-value="off"]')).toHaveAttribute('aria-pressed', 'true');
  await closeControls(page);

  // A change to the hash alone isn't a navigation: leave the page first.
  await page.goto('about:blank');
  await app.open('#enh=none');
  expect(await shownMarks(page)).toEqual({ E01: false, E02: false, E03: false, E04: false });
  const off = await page.locator('#app > .layout').evaluate((el) => el.outerHTML);
  // The default the other specs see: the reports as they were before the prototype.
  await context.addInitScript(() => {
    /** @type {any} */ (globalThis).__GSM_DASH_ENH_DEFAULT__ = 'none';
  });
  await page.goto('about:blank');
  await app.open();
  const before = await page.locator('#app > .layout').evaluate((el) => el.outerHTML);
  // The links carry the address's `enh` on to the study reports, as they do the Admin settings.
  expect(off.replace(/(#|&amp;)enh=none(?=["&])/g, '')).toBe(before);
  await expect(page.locator('.view-switch, .portfolio-dist, .heat-legend ~ [data-rug], svg.rug, .em, .rug-note')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('E01 and E04 follow the filters: the strip reads the Portfolio total row, and Row 2 pools the same studies', async ({ app, page }) => {
  const errors = consoleErrors(page);
  await app.open();
  const pop = page.locator('[data-ss="population"]');
  await expect(pop).toHaveText('8,874');
  await expect(page.locator('[data-ss="studies"]')).toHaveText(String(studies.length));
  await expect(page.locator('[data-r2="enr-now"]')).toHaveAttribute('data-n', '8874');
  for (const { abbr, strip, total } of await stripVsTotal(page)) {
    expect(total, `${abbr}: a Portfolio total beneath its heading`).not.toBeNull();
    expect(total, `${abbr}: the strip reads the total row`).toContain(strip);
  }
  await expect(page.locator('[data-row2] [data-w="studies"] [data-study]')).toHaveCount(studies.length);

  await control(page, 'button[data-filter="phase"][data-value="P1"]').click();
  await expect(pop).toHaveText('2,719');
  await expect(page.locator('[data-ss="studies"]')).toHaveText(String(P1.length));
  await expect(page.locator('[data-r2="enr-now"]')).toHaveAttribute('data-n', '2719');
  await expect(page.locator('[data-row2] [data-w="studies"] [data-study]')).toHaveCount(P1.length);
  for (const { abbr, strip, total } of await stripVsTotal(page)) expect(total, `${abbr} under P1`).toContain(strip);

  // The panels' a/b switches swap widgets in place: the row keeps its height.
  const row = page.locator('[data-row2] .r2');
  expect(Math.round((await row.boundingBox())?.height ?? 0)).toBe(216);
  for (const [panel, w] of [['2', 'reasons'], ['3', 'composition']]) {
    await page.locator(`[data-row2] [data-ab="${panel}"][data-k="b"]`).click();
    await expect(page.locator(`[data-row2] .w.on[data-w="${w}"]`)).toBeVisible();
    expect(Math.round((await row.boundingBox())?.height ?? 0)).toBe(216);
  }
  await page.locator('[data-row2] [data-ab="3"][data-k="a"]').click();
  const pick = P1[0].StudyID;
  await page.locator(`[data-row2] [data-w="studies"] [data-study="${pick}"]`).click();
  await expect(page.locator(`tr.study.sel[data-hl="${pick}"]`)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('E02 switches the table for the Distribution view, a dot per study for each metric, which follows the filters', async ({ app, page }) => {
  const errors = consoleErrors(page);
  await app.open();
  await page.locator('.enh-tabs [data-tab="dist"]').click();
  await expect(page.locator('.portfolio-dist')).toBeVisible();
  await expect(page.locator('table.po')).toHaveCount(0);
  const dots = page.locator('.portfolio-dist .mrow').first().locator('.pt');
  await expect(dots).toHaveCount(studies.length);
  await control(page, 'button[data-filter="phase"][data-value="P1"]').click();
  await expect(dots).toHaveCount(P1.length);
  // A strip tile jumps to its group in whichever view shows; Row 2's flag composition returns to the table's band.
  const last = page.locator('[data-status-strip] [data-ss-group]').last();
  const group = /** @type {string} */ (await last.getAttribute('data-ss-group'));
  await last.click();
  await expect(page.locator(`.portfolio-dist [data-band="${group}"]`)).toBeInViewport();
  await page.locator('[data-row2] [data-ab="3"][data-k="b"]').click();
  await page.locator(`[data-row2] [data-w="composition"] [data-band="${group}"]`).click();
  await expect(page.locator('table.po')).toBeVisible();
  await expect(page.locator('.enh-tabs [data-tab="table"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(`table.po th[data-band="${group}"]`)).toBeInViewport();
  expect(errors).toEqual([]);
});

test('E03 replaces the heatmap with a rug in each metric heading: hovering a study lights its dots, hovering a dot lights its study, and only outliers are marked', async ({ app, page }) => {
  const errors = consoleErrors(page);
  await app.open();
  const rugs = page.locator('table.po th svg.rug');
  const n = await rugs.count();
  expect(n).toBeGreaterThan(0);
  await expect(rugs.first().locator('circle')).toHaveCount(studies.length);

  const marked = await page.locator('table.po td .em').count();
  expect(marked, 'a few cells').toBeGreaterThan(0);
  expect(marked, 'at most 5% of the cells').toBeLessThanOrEqual(Math.ceil(0.05 * n * studies.length));
  expect(marked, 'a marked cell for each marked dot').toBe(await page.locator('table.po th svg.rug circle.em').count());

  await page.locator('tr.study[data-hl="STUDY005"] td.grp').hover();
  const lit = page.locator('svg.rug circle.on');
  await expect(lit).toHaveCount(n);
  expect(new Set(await lit.evaluateAll((els) => els.map((e) => e.getAttribute('data-hl'))))).toEqual(new Set(['STUDY005']));

  await rugs.nth(1).locator('circle[data-hl="STUDY006"]').hover({ force: true });
  await expect(page.locator('tr.study.hl')).toHaveCount(1);
  await expect(page.locator('tr.study.hl')).toHaveAttribute('data-hl', 'STUDY006');
  await page.mouse.move(0, 0);
  await expect(page.locator('tr.study.hl, svg.rug circle.on')).toHaveCount(0);

  await chooseHeatmap(page, 'rate');
  await expect(page.locator('table.po td[class*="hot"]')).toHaveCount(0);
  await enhSwitch(page, 'E03', 'off');
  expect(await page.locator('table.po td[class*="hot"]').count(), 'the heatmap is back with E03 off').toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('the header carries temporary Prototype switches, beside its buttons without adding height, which drive the same state as Admin, live', async ({ app, page }) => {
  const errors = consoleErrors(page);
  await app.open();
  const group = page.locator('#header-controls .hbtns > [data-enh-chips]');
  await expect(group).toBeVisible();
  await expect(group.locator('.enh-chips-tag')).toHaveText('Prototype');
  const chip = (/** @type {string} */ id) => group.locator(`button[data-enh-chip="${id}"]`);
  await expect(group.locator('button[data-enh-chip]')).toHaveText(Object.keys(MARKS));
  await expect(chip('E01')).toHaveAttribute('title', /^E01 Status strip/);
  for (const id of Object.keys(MARKS)) await expect(chip(id)).toHaveAttribute('aria-pressed', 'true');
  expect(await page.locator('#header-controls .hbtns > *').first().getAttribute('data-enh-chips'), 'first, before Filters & grouping').not.toBeNull();

  for (const width of [1600, 1440, 1280, 1100, 900, 700]) {
    await page.setViewportSize({ width, height: 900 });
    const measure = () =>
      page.evaluate(() => {
        const mid = (/** @type {Element | null} */ el) => {
          const b = /** @type {Element} */ (el).getBoundingClientRect();
          return b.top + b.height / 2;
        };
        const chips = document.querySelector('[data-enh-chips]');
        const note = /** @type {HTMLElement} */ (document.querySelector('header.app .header-note'));
        const beside = chips && note.getBoundingClientRect().top < chips.getBoundingClientRect().bottom;
        return {
          header: Math.round(document.querySelector('header.app')?.getBoundingClientRect().height ?? 0),
          level: chips ? Math.abs(mid(chips) - mid(document.querySelector('#header-controls [data-open="admin"]'))) : 0,
          // On the title's row the note ends before the switches start, and its text fits its box.
          clear: !beside || (note.getBoundingClientRect().right <= chips.getBoundingClientRect().left && note.scrollWidth <= note.clientWidth),
        };
      });
    const shown = await measure();
    expect(shown.level, `${width}px: level with Admin`).toBeLessThanOrEqual(1);
    expect(shown.clear, `${width}px: clear of the note`).toBe(true);
    const hide = await page.addStyleTag({ content: '[data-enh-chips] { display: none !important; }' });
    const hidden = await measure();
    await hide.evaluate((el) => /** @type {Element} */ (el).remove());
    // Between 1041 and about 1150px the note beside the title wraps to make room: a line taller, and only there.
    if (width === 1100) expect(shown.header - hidden.header, `${width}px: at most the note's second line`).toBeLessThanOrEqual(10);
    else expect(shown.header, `${width}px: no taller than without the switches`).toBe(hidden.header);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // No reload: the page keeps what only lives in it.
  await page.evaluate(() => {
    /** @type {any} */ (window).__stay = true;
  });
  await chip('E03').click();
  expect(await shownMarks(page)).toEqual({ E01: true, E02: true, E03: false, E04: true });
  await expect(chip('E03')).toHaveAttribute('aria-pressed', 'false');
  expect(enhParam(page)).toBe('E01,E02,E04');
  await openAdmin(page);
  await expect(page.locator('#header-controls button[data-enh="E03"][data-value="off"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#header-controls button[data-enh="E01"][data-value="off"]').click();
  await expect(chip('E01'), 'Admin moves the switch').toHaveAttribute('aria-pressed', 'false');
  await closeControls(page);
  expect(enhParam(page)).toBe('E02,E04');

  // Editing the address's `enh` by hand applies at once too.
  await page.evaluate(() => {
    location.hash = 'enh=E01';
  });
  await expect(chip('E01')).toHaveAttribute('aria-pressed', 'true');
  expect(await shownMarks(page)).toEqual({ E01: true, E02: false, E03: false, E04: false });
  for (const id of ['E02', 'E03', 'E04']) await expect(chip(id)).toHaveAttribute('aria-pressed', 'false');
  await chip('E04').click();
  expect(await shownMarks(page)).toEqual({ E01: true, E02: false, E03: false, E04: true });
  expect(enhParam(page)).toBe('E01,E04');

  await page.locator('#header-controls [data-reset]').click();
  expect(await shownMarks(page), 'Reset switches them all back on').toEqual({ E01: true, E02: true, E03: true, E04: true });
  for (const id of Object.keys(MARKS)) await expect(chip(id)).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => /** @type {any} */ (window).__stay)).toBe(true);
  expect(errors).toEqual([]);
});
