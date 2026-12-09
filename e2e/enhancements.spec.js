// @ts-check
// The portfolio enhancements prototype (src/app/enhancements.js): E01 the status strip, E02 the Distribution view, E03
// the Distribution row and E04 Row 2, each switched on or off in the Admin panel and kept in the address as `enh`. Every
// other spec sees the page with the prototype off and no switches in its header (fixtures/app.js); this one sees it as
// the reports open, all on, with the header's temporary switches.
import { expect, readData, test } from './fixtures/app.js';
import { chooseHeatmap, chooseView, closeControls, control } from './fixtures/controls.js';
/** @typedef {import('@playwright/test').Page} Page */

test.use({ enhDefault: 'all', enhChips: true });

/** @type {Array<{ StudyID: string, params: Record<string, string> }>} */
const studies = readData('portfolio.json').studies;
const P1 = studies.filter((s) => s.params.phase === 'P1');

/** What each enhancement puts on the page, which shows only while it is on. */
const MARKS = {
  E01: '[data-status-strip]',
  E02: '.enh-tabs [data-tab]',
  E03: 'tr.distrow svg.dist',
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
 * Each strip value beside the Portfolio total cell above the same metric's Distribution plot, matched by position.
 * @param {Page} page
 */
const stripVsTotal = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-status-strip] .ss-v[data-ss]')].map((v) => {
      const abbr = v.getAttribute('data-ss') ?? '';
      const plot = [...document.querySelectorAll('tr.distrow svg.dist')].find((s) => (s.getAttribute('aria-label') ?? '').startsWith(`${abbr} across`));
      const cell = plot?.closest('td');
      if (!cell) return { abbr, strip: v.textContent, total: null };
      const box = cell.getBoundingClientRect();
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
  await expect(page.locator('.view-switch, .portfolio-dist, [data-dist], tr.distrow, svg.dist, .oleg, .dist-note, td.oh, td.ol, .em')).toHaveCount(0);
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

/**
 * Each outlier as its cell colours it and as its column's mark does: `study column side`, the column by its position
 * among the metric columns, which the Distribution row's cells share.
 * @param {Page} page
 */
const outliers = (page) =>
  page.evaluate(() => {
    const side = (/** @type {Element} */ el) => (el.classList.contains('oh') ? 'above' : el.classList.contains('ol') ? 'below' : null);
    const cells = [...document.querySelectorAll('tr.study[data-hl]')].flatMap((tr) =>
      [...tr.querySelectorAll('td.metric')].flatMap((td, i) => (side(td) ? [`${tr.getAttribute('data-hl')} ${i} ${side(td)}`] : [])),
    );
    const marks = [...document.querySelectorAll('tr.distrow td.metric')].flatMap((td, i) =>
      [...td.querySelectorAll('.mk')].flatMap((mk) => (side(mk) ? [`${mk.getAttribute('data-hl')} ${i} ${side(mk)}`] : [])),
    );
    return { cells: cells.sort(), marks: marks.sort() };
  });

/**
 * An outlier's mark with no other mark within the plot's 9px reach, so pointing at it means only its study.
 * @param {Page} page
 */
async function loneOutlier(page) {
  const [i, id] = await page.locator('tr.distrow svg.dist').evaluateAll((svgs) => {
    for (const [i, svg] of svgs.entries()) {
      const marks = [...svg.querySelectorAll('[data-hl]')].map((m) => ({ id: m.getAttribute('data-hl'), x: Number(m.getAttribute('data-x')), out: m.matches('.oh, .ol') }));
      const lone = marks.find((m) => m.out && marks.every((o) => o === m || Math.abs(o.x - m.x) > 9));
      if (lone) return [i, lone.id];
    }
    return [-1, null];
  });
  expect(id, 'an outlier on its own').not.toBeNull();
  return { id: /** @type {string} */ (id), mark: page.locator('tr.distrow svg.dist').nth(i).locator(`[data-hl="${id}"]`) };
}

/** @param {Page} page */
const hashParam = (page, /** @type {string} */ key) => new URLSearchParams(new URL(page.url()).hash.slice(1)).get(key);

test('E03 puts a Distribution row under the Portfolio total in place of the heatmap: each type draws every study, its outliers colour their cells and marks alike, and hovering links a study\'s row and marks', async ({ app, page }) => {
  const errors = consoleErrors(page);
  await app.open();
  const row = page.locator('tr.total + tr.distrow');
  await expect(row).toHaveCount(1);
  await expect(row.locator('td.grp')).toHaveText('Distribution');
  await expect(row).toHaveAttribute('data-dist-type', 'box');
  const plots = row.locator('svg.dist');
  const n = await plots.count();
  expect(n).toBe(await page.locator('tr.study').first().locator('td.metric').count());
  expect(await plots.first().evaluate((el) => [el.getAttribute('width'), el.getAttribute('height')])).toEqual(['60', '12']);
  expect(Math.round((await row.boundingBox())?.height ?? 0), 'the row\'s cost: a 12px plot and its padding').toBeLessThanOrEqual(16);

  const marked = await outliers(page);
  expect(marked.cells.length, 'a few outliers').toBeGreaterThan(0);
  expect(marked.cells, 'each coloured cell has its coloured mark, and no other mark is coloured').toEqual(marked.marks);
  await expect(page.locator('table.po th.grp .oleg')).toHaveText('abovebelow');
  await expect(page.locator('table.po .em'), '▲▼ off by default').toHaveCount(0);

  for (const [type, shape] of [['beeswarm', '.axis'], ['strip', '.iqr'], ['box', '.box']]) {
    await control(page, 'select[data-dist-type]').selectOption(type);
    await expect(row).toHaveAttribute('data-dist-type', type);
    await expect(row.locator(`svg.dist ${shape}`), type).toHaveCount(n);
    await expect(plots.first().locator('[data-hl]'), `${type}: a mark per study`).toHaveCount(studies.length);
    expect(hashParam(page, 'dtype')).toBe(type === 'box' ? null : type);
    expect(await outliers(page), type).toEqual(marked);
  }

  await control(page, 'button[data-dist-out="off"]').click();
  await expect(page.locator('td.oh, td.ol, svg.dist .mk.oh, svg.dist .mk.ol, .oleg')).toHaveCount(0);
  expect(hashParam(page, 'dout')).toBe('off');
  await control(page, 'button[data-dist-emph="on"]').click();
  expect(await page.locator('table.po td .em').count(), '▲▼ on').toBeGreaterThan(0);
  await control(page, 'button[data-dist-emph="off"]').click();
  await control(page, 'button[data-dist-out="on"]').click();
  expect(await outliers(page)).toEqual(marked);

  await page.locator('tr.study[data-hl="STUDY005"] td.grp').hover();
  const lit = page.locator('svg.dist .on');
  await expect(lit).toHaveCount(n);
  expect(new Set(await lit.evaluateAll((els) => els.map((e) => e.getAttribute('data-hl'))))).toEqual(new Set(['STUDY005']));
  const { id, mark } = await loneOutlier(page);
  await mark.hover({ force: true });
  await expect(page.locator('tr.study.hl')).toHaveCount(1);
  await expect(page.locator('tr.study.hl')).toHaveAttribute('data-hl', id);
  await page.mouse.move(0, 0);
  await expect(page.locator('tr.study.hl, svg.dist .on')).toHaveCount(0);

  // The header keeps its height, and on a short window the two rows stick beneath it as the table scrolls.
  const head = await page.locator('table.po thead').evaluate((el) => el.getBoundingClientRect().height);
  await page.setViewportSize({ width: 1440, height: 480 });
  await page.locator('.tblwrap').evaluate((el) => el.scrollTo(0, 300));
  const stuck = await page.evaluate(() => {
    const top = (/** @type {string} */ s) => /** @type {Element} */ (document.querySelector(s)).getBoundingClientRect();
    const head = Math.max(...[...document.querySelectorAll('table.po thead th')].map((th) => th.getBoundingClientRect().bottom));
    return { scrolled: /** @type {Element} */ (document.querySelector('.tblwrap')).scrollTop, head, total: top('tr.total td').top, totalBottom: top('tr.total td').bottom, dist: top('tr.distrow td').top };
  });
  expect(stuck.scrolled, 'the table scrolls in its frame').toBeGreaterThan(50);
  expect(Math.abs(stuck.total - stuck.head), 'the total under the header').toBeLessThanOrEqual(1.5);
  expect(Math.abs(stuck.dist - stuck.totalBottom), 'the row under the total').toBeLessThanOrEqual(1.5);
  await page.setViewportSize({ width: 1440, height: 900 });

  await chooseHeatmap(page, 'rate');
  await expect(page.locator('table.po td[class*="hot"]')).toHaveCount(0);
  await enhSwitch(page, 'E03', 'off');
  expect(await page.locator('table.po td[class*="hot"]').count(), 'the heatmap is back with E03 off').toBeGreaterThan(0);
  await chooseView(page, 'detailed');
  expect(await page.locator('table.po thead').evaluate((el) => el.getBoundingClientRect().height), 'no taller for E03').toBe(head);
  expect(errors).toEqual([]);
});

test('E03\'s Distribution section in Config, under Cells, shows or hides the row and highlights a study, as a click on its row does, all kept in the address; the study\'s link still opens it', async ({ app, page }) => {
  const errors = consoleErrors(page);
  await app.open();
  await page.locator('#header-controls [data-open="config"]').click();
  const section = page.locator('#header-controls [data-sec="cells"] > [data-sec="distribution"]');
  await expect(section.locator('.cfg-sec')).toHaveText('Distribution');
  await expect(section.locator('.ctl > label')).toHaveText(['Row', 'Type', 'Outlier colours', '▲▼ marks', 'Highlight study']);
  await expect(section.locator('select[data-dist-highlight] option')).toHaveCount(studies.length + 1);
  await closeControls(page);

  await control(page, 'button[data-dist-show="off"]').click();
  await expect(page.locator('tr.distrow')).toHaveCount(0);
  expect(await page.locator('td.oh, td.ol').count(), 'the outliers still colour their cells').toBeGreaterThan(0);
  expect(hashParam(page, 'dist')).toBe('hidden');
  await expect(control(page, 'select[data-dist-type]').locator).toBeDisabled();
  await control(page, 'button[data-dist-show="on"]').click();
  await expect(page.locator('tr.distrow')).toHaveCount(1);
  expect(hashParam(page, 'dist')).toBeNull();

  const n = await page.locator('tr.distrow svg.dist').count();
  const highlighted = async (/** @type {string | null} */ id) => {
    await expect(page.locator('tr.study.sel')).toHaveCount(id ? 1 : 0);
    await expect(page.locator('svg.dist .mk.sel')).toHaveCount(id ? n : 0);
    if (!id) return expect(hashParam(page, 'hl')).toBeNull();
    await expect(page.locator('tr.study.sel')).toHaveAttribute('data-hl', id);
    // A diamond in every plot, drawn over every other mark.
    expect(await page.locator('tr.distrow svg.dist').evaluateAll((svgs) => svgs.map((s) => [...s.querySelectorAll('[data-hl]')].at(-1)?.matches('path.mk.sel')))).toEqual(Array(n).fill(true));
    expect(hashParam(page, 'hl')).toBe(id);
    expect(await control(page, 'select[data-dist-highlight]').inputValue()).toBe(id);
  };
  await control(page, 'select[data-dist-highlight]').selectOption('STUDY007');
  await highlighted('STUDY007');
  // It looks unlike the hover: a diamond, not the hover's gold.
  const fill = (/** @type {string} */ sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).fill);
  await page.locator('tr.study[data-hl="STUDY002"] td.grp').hover();
  expect(await fill('svg.dist .mk.sel')).not.toBe(await fill('svg.dist .on'));
  await page.mouse.move(0, 0);

  await control(page, 'select[data-dist-type]').selectOption('strip');
  await page.reload();
  await page.locator('#app > .layout').waitFor();
  await highlighted('STUDY007');
  await expect(page.locator('tr.distrow')).toHaveAttribute('data-dist-type', 'strip');
  expect(await control(page, 'select[data-dist-type]').inputValue()).toBe('strip');
  await control(page, 'select[data-dist-highlight]').selectOption('');
  await highlighted(null);

  const cell = page.locator('tr.study[data-hl="STUDY002"] td.metric').first();
  await cell.click();
  await highlighted('STUDY002');
  await page.locator('tr.study[data-hl="STUDY009"] td.grp .nick').click();
  await highlighted('STUDY009');
  await page.locator('tr.study[data-hl="STUDY009"] td.grp .nick').click();
  await highlighted(null);
  const { id, mark } = await loneOutlier(page);
  await mark.click({ force: true });
  await highlighted(id);
  await expect(page.locator(`tr.study[data-hl="${id}"]`)).toBeInViewport();

  await enhSwitch(page, 'E03', 'off');
  await expect(page.locator('tr.distrow, [data-dist]')).toHaveCount(0);
  expect(hashParam(page, 'dtype'), 'its settings leave the address with it').toBeNull();
  await page.locator('#header-controls [data-open="config"]').click();
  await expect(page.locator('#header-controls [data-sec="distribution"]')).toHaveCount(0);
  await closeControls(page);
  await enhSwitch(page, 'E03', 'on');
  await expect(page.locator('tr.distrow')).toHaveAttribute('data-dist-type', 'strip');

  await page.locator('tr.study[data-hl="STUDY002"] td.grp a').click();
  await page.waitForURL(/STUDY002\.html/);
  expect(new URL(page.url()).pathname).toMatch(/STUDY002\.html$/);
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
