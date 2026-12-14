// @ts-check
// #21: the portfolio table's optional columns (study name, Enrolled, Status), Enrolled against its target, and its View,
// Overview or Details, which replaced the row density. Defaults come from the configuration (#16); choices travel in the
// address and Reset restores them.
import { BUILT_IN_VIEW, expect, readData, shownLabel, test } from './fixtures/app.js';
import { chooseView, control } from './fixtures/controls.js';
import { visibleLines } from './fixtures/visible.js';
import { cardMetrics, withCards } from './fixtures/tiles.js';
import { countText, shownMetrics } from '../test/qual/pooling.js';
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').Locator} Locator */

/** @type {Array<{ StudyID: string, params: Record<string, any> }>} */
const studies = readData('portfolio.json').studies;
/** @type {Array<{ StudyID: string, ParticipantCount?: number }>} */
const counted = readData('summary.json').studies;
const enrolled = (/** @type {string} */ id) => /** @type {number} */ (counted.find((s) => s.StudyID === id)?.ParticipantCount);

/** @param {Page} page */
const chip = (page, /** @type {string} */ column) => control(page, `button[data-column="${column}"]`);
const seenText = async (/** @type {Locator} */ el) => (await visibleLines(el)).join(' ');
/** @param {Page} page */
const headers = async (page) =>
  Promise.all((await page.locator('table.po thead tr.cols th.pop, table.po thead th.status-col').all()).map(async (th) => (await seenText(th)).replace(/\s+/g, '')));
/**
 * The text a user sees in a study row's optional columns: its name, its status and its population cells. An absent
 * column is null.
 * @param {Page} page
 * @param {string} id
 */
async function rowParts(page, id) {
  const tr = page.locator(`tbody tr[data-hl="${id}"]`);
  const optional = async (/** @type {Locator} */ el) => ((await el.count()) ? seenText(el) : null);
  return {
    name: await optional(tr.locator('.nick')),
    status: await optional(tr.locator('td.status-col')),
    pop: await Promise.all((await tr.locator('td.pop').all()).map(seenText)),
  };
}

/**
 * How the table shows its categories, read from the table itself: 'folded' (Compact, #47) is every category folded to
 * headline tiles; 'open' (Detailed and Custom) is them all open, with a header per metric. Null when it is neither.
 * @param {Page} page
 */
async function shownView(page) {
  const table = page.locator('table.po');
  const [tiles, closed, open, heads] = await Promise.all(
    ['.otile', 'thead th.bandh.closed', 'thead th.bandh.open', 'thead th[data-sort^="Analysis_"]'].map((s) => table.locator(s).count()),
  );
  if (tiles && closed && !open && !heads) return 'folded';
  if (!tiles && !closed && open && heads) return 'open';
  return null;
}

/** The Cell display pressed in Config (#47). @param {Page} page */
const viewControl = async (page) => control(page, 'button[data-display][aria-pressed="true"]').getAttribute('data-display');

/**
 * Opens the portfolio with its document changed, then waits for the table.
 * @param {any} app
 * @param {Page} page
 * @param {(doc: any) => void} change
 * @param {string} [hash]
 */
async function openWith(app, page, change, hash = '') {
  await app.openReport('portfolio', { document: change }, hash);
  await page.locator('#app > .layout').waitFor();
}

test.describe('table columns and view', () => {
  test('21.01: each optional column toggles, the built-in defaults apply, and the choice survives a reload until Reset (#21)', async ({ app, page }) => {
    await app.open();
    const [first] = studies;
    expect(await headers(page)).toEqual(['Enrolled']);
    for (const [column, pressed] of [['name', 'true'], ['enroll', 'true'], ['status', 'false']]) await expect(chip(page, column).locator).toHaveAttribute('aria-pressed', pressed);
    expect(await rowParts(page, first.StudyID)).toEqual({ name: first.params.nickname, status: null, pop: [countText(enrolled(first.StudyID))] });

    await chip(page, 'status').click();
    await chip(page, 'name').click();
    expect(await headers(page)).toEqual(['Status', 'Enrolled']);
    for (const s of studies) {
      expect(await rowParts(page, s.StudyID), s.StudyID).toEqual({ name: null, status: s.params.status, pop: [countText(enrolled(s.StudyID))] });
    }
    await expect(page.locator('tbody tr.total td.status-col')).toHaveText('');
    await chip(page, 'enroll').click();
    expect(await headers(page), 'Enrolled hidden: no Population band').toEqual(['Status']);
    await expect(page.locator('table.po thead th.bandh.pop')).toHaveCount(0);
    expect((await rowParts(page, first.StudyID)).pop).toEqual([]);

    await page.reload();
    await page.locator('#app > .layout').waitFor();
    expect(await headers(page)).toEqual(['Status']);
    expect((await rowParts(page, first.StudyID)).name).toBeNull();

    await control(page, '[data-reset]').click();
    expect(await headers(page)).toEqual(['Enrolled']);
    expect((await rowParts(page, first.StudyID)).name).toBe(first.params.nickname);
    expect(new URL(page.url()).hash).toBe('');
  });

  test('21.01: the table is folded under Compact, the default, and open under Detailed and Custom, and the choice survives a reload until Reset (#21)', async ({ app, page }) => {
    await app.open('', BUILT_IN_VIEW);
    expect([await viewControl(page), await shownView(page)]).toEqual(['compact', 'folded']);
    await chooseView(page, 'detailed');
    expect([await viewControl(page), await shownView(page)]).toEqual(['detailed', 'open']);
    await chooseView(page, 'custom');
    expect([await viewControl(page), await shownView(page)]).toEqual(['custom', 'open']);
    await page.reload();
    await page.locator('#app > .layout').waitFor();
    expect([await viewControl(page), await shownView(page)]).toEqual(['custom', 'open']);
    await control(page, '[data-reset]').click();
    expect([await viewControl(page), await shownView(page)]).toEqual(['compact', 'folded']);
    expect(new URL(page.url()).hash).toBe('');
  });

  test('21.01: configured columns and View are the defaults, and Reset returns to them (#21)', async ({ app, page }) => {
    await openWith(app, page, (doc) => void (doc.config = { columns: ['enroll', 'status'], view: 'detailed' }));
    expect(await headers(page)).toEqual(['Status', 'Enrolled']);
    expect((await rowParts(page, studies[0].StudyID)).name).toBeNull();
    expect([await viewControl(page), await shownView(page)]).toEqual(['detailed', 'open']);
    await chip(page, 'status').click();
    await chooseView(page, 'compact');
    expect(await headers(page)).toEqual(['Enrolled']);
    expect(await shownView(page)).toBe('folded');
    await control(page, '[data-reset]').click();
    expect(await headers(page)).toEqual(['Status', 'Enrolled']);
    expect([await viewControl(page), await shownView(page)]).toEqual(['detailed', 'open']);
  });

  test('21.02: Enrolled reads n / expected for a study with a target, as a number or text, and the count alone otherwise (#21)', async ({ app, page }) => {
    const [a, b, c, d] = studies;
    await openWith(
      app,
      page,
      (doc) => {
        const params = (/** @type {string} */ id) => doc.studies.find((/** @type {any} */ s) => s.StudyID === id).params;
        params(a.StudyID).ParticipantTarget = 1500;
        params(b.StudyID).ParticipantTarget = '2400';
        params(c.StudyID).ParticipantTarget = '0';
        delete params(d.StudyID).ParticipantTarget;
      },
    );
    const enrolledCell = async (/** @type {string} */ id) => (await rowParts(page, id)).pop[0];
    expect(await enrolledCell(a.StudyID)).toBe(`${countText(enrolled(a.StudyID))} / 1,500`);
    expect(await enrolledCell(b.StudyID)).toBe(`${countText(enrolled(b.StudyID))} / 2,400`);
    expect(await enrolledCell(c.StudyID)).toBe(countText(enrolled(c.StudyID)));
    expect(await enrolledCell(d.StudyID)).toBe(countText(enrolled(d.StudyID)));
    const total = counted.reduce((n, s) => n + (s.ParticipantCount ?? 0), 0);
    expect(await seenText(page.locator('tbody tr.total td.pop').first())).toBe(countText(total));
  });

  test('21.03: the table in Compact and Detailed, and Config with its Cell display, group checkboxes, Study columns and metric checkboxes, for visual comparison (#21)', async ({ app, page, evidence }) => {
    await app.open();
    await chooseView(page, 'compact');
    expect(await shownView(page)).toBe('folded');
    await evidence.shot(page, 'Compact');
    await chooseView(page, 'detailed');
    expect(await shownView(page)).toBe('open');
    await evidence.shot(page, 'Detailed');
    await page.locator('#header-controls [data-open="config"]').click();
    await expect(page.locator('#header-controls [data-pop="config"]')).toBeVisible();
    await evidence.shot(page, 'Config open');
  });
});

test('21.04: each group\'s checkbox is ticked when all its metrics are on, half-ticked when some are, clear when none are; clicking it switches them all on, or off when all are on; a band shows while any of its metrics is on; a group configured hidden starts with its metrics off; the choice survives a reload and a study report\'s back link, and Reset restores the configured defaults (#21)', async ({ app, page }) => {
  /** @type {any[]} */
  const catalog = readData('portfolio.json').metrics;
  const shown = shownMetrics(catalog);
  const ids = shown.map((m) => m.MetricID);
  const groups = [{ name: 'Alpha', metrics: ids.slice(0, 4) }, { name: 'Beta', metrics: ids.slice(4, 8), hidden: true }, { name: 'Gamma', metrics: ids.slice(8, 12) }];
  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config = { groups }), beside: [studies[0].StudyID] });
  await page.locator('#app > .layout').waitFor();
  const bands = async () => {
    const out = [];
    for (const th of await page.locator('.portfolio-table thead th.bandh[data-band]').all()) {
      const [name] = await visibleLines(th);
      out.push([name, await Promise.all((await th.locator('.tlab').all()).map((t) => visibleLines(t).then((l) => l.join(' '))))]);
    }
    return out;
  };
  const abbr = (/** @type {string} */ id) => shownLabel(/** @type {any} */ (catalog.find((m) => m.MetricID === id)));
  const band = (/** @type {string} */ name, /** @type {string[]} */ list) => [name, list.map(abbr)];
  const rest = ids.slice(12);
  const box = (/** @type {string} */ name) => control(page, `input[data-group="${name}"]`);
  /** Each group's checkbox as it reads: ticked, half (indeterminate) or clear. */
  const boxes = () =>
    page.locator('#header-controls input[data-group]').evaluateAll((els) =>
      els.map((e) => { const i = /** @type {HTMLInputElement} */ (e); return [i.dataset.group, i.indeterminate ? 'half' : i.checked ? 'ticked' : 'clear']; }),
    );

  expect(await bands(), 'Beta configured hidden').toEqual([band('Alpha', ids.slice(0, 4)), band('Gamma', ids.slice(8, 12)), band('Other', rest)]);
  expect(await boxes()).toEqual([['Alpha', 'ticked'], ['Beta', 'clear'], ['Gamma', 'ticked'], ['Other', 'ticked']]);
  await page.locator('#header-controls [data-open="config"]').click();
  const labels = await Promise.all((await page.locator('#header-controls .mgroup-toggle').all()).map((c) => visibleLines(c).then((l) => l.join(' '))));
  expect(labels, 'the group checkboxes, readable').toEqual(['Alpha', 'Beta', 'Gamma', 'Other']);
  await page.keyboard.press('Escape');

  await box('Gamma').click();
  expect(await bands(), 'Gamma switched off: only its band goes').toEqual([band('Alpha', ids.slice(0, 4)), band('Other', rest)]);
  await control(page, `input[data-metric="${ids[9]}"]`).check();
  expect(await bands(), 'one of Gamma\'s metrics on: its band, with that metric').toEqual([band('Alpha', ids.slice(0, 4)), band('Gamma', [ids[9]]), band('Other', rest)]);
  expect((await boxes())[2], 'some on').toEqual(['Gamma', 'half']);
  await box('Gamma').click();
  expect((await boxes())[2], 'half: all on').toEqual(['Gamma', 'ticked']);
  await control(page, `input[data-metric="${ids[9]}"]`).uncheck();
  await box('Beta').click();
  await box('Alpha').click();
  const left = [band('Beta', ids.slice(4, 8)), band('Gamma', [ids[8], ids[10], ids[11]]), band('Other', rest)];
  expect(await bands(), 'Beta on, Alpha off').toEqual(left);

  await page.reload();
  await page.locator('#app > .layout').waitFor();
  expect(await bands(), 'after a reload').toEqual(left);
  const first = studies[0].StudyID;
  await page.locator(`#app .portfolio-table a[data-study="${first}"]`).first().click();
  await page.locator(`#app > [data-study="${first}"] .card`).first().waitFor();
  expect(await cardMetrics(page), 'the study report\'s cards show exactly the portfolio\'s metrics that have one (16.03)').toEqual(withCards([...ids.slice(4, 8), ids[8], ids[10], ids[11], ...rest].sort(), catalog));
  await page.locator('#app a.back').click();
  await page.locator('#app > .layout').waitFor();
  expect(await bands(), 'after a study report and its back link').toEqual(left);

  await page.locator('#header-controls [data-reset]').click();
  expect(await bands(), 'after Reset').toEqual([band('Alpha', ids.slice(0, 4)), band('Gamma', ids.slice(8, 12)), band('Other', rest)]);
  expect((await boxes())[1]).toEqual(['Beta', 'clear']);
});


test('21.05: a group\'s heading counts its metrics selected, "n/total selected", closed or open; with every metric hidden, the page says so, not that no study matches, and Show all metrics switches every metric on (#21)', async ({ app, page }) => {
  /** @type {Array<{ name: string, metrics: string[] }>} */
  const groups = readData('config.json').groups;
  const dq = /** @type {{ name: string, metrics: string[] }} */ (groups.find((g) => g.name === 'Data Quality'));
  const n = dq.metrics.length;
  const host = page.locator('#header-controls');
  const head = (/** @type {string} */ name) => host.locator('.mgroup').filter({ has: page.locator(`[data-expand="${name}"]`) }).locator('.mgroup-head');
  await app.open();

  await control(page, `input[data-metric="${dq.metrics[0]}"]`).uncheck();
  await host.locator('[data-open="config"]').click();
  expect(await visibleLines(head('Data Quality')), 'one off').toEqual(['Data Quality', `${n - 1}/${n} selected`]);
  await page.keyboard.press('Escape');
  await control(page, 'input[data-group="Data Quality"]').click();
  await control(page, 'input[data-group="Data Quality"]').click();
  await host.locator('[data-open="config"]').click();
  expect(await visibleLines(head('Data Quality')), 'all off').toEqual(['Data Quality', `0/${n} selected`]);
  await page.keyboard.press('Escape');
  await expect(page.locator(`.portfolio-table th[data-band="Data Quality"]`), 'no band').toHaveCount(0);

  await expect(page.locator('[data-empty]')).toHaveCount(0);
  for (const g of groups.filter((g) => g.name !== 'Data Quality')) await control(page, `input[data-group="${g.name}"]`).click();
  await expect(page.locator('[data-empty="metrics"]')).toHaveText('All metrics are hidden. Show all metrics');
  await expect(page.locator('[data-empty="studies"]'), 'not mistaken for no studies').toHaveCount(0);
  await page.locator('[data-empty="metrics"] button').click();
  await expect(page.locator('[data-empty]')).toHaveCount(0);
  await expect(page.locator('.portfolio-table th[data-band]')).toHaveCount(groups.length);
  await host.locator('[data-open="config"]').click();
  await expect(host.locator('input[data-metric]:not(:checked), input[data-group]:not(:checked)'), 'every group and metric ticked').toHaveCount(0);
});


test('in Compact, each band\'s label sits at the top of the header, level with POPULATION, and its abbreviations at its foot, level with the column heads, with Column units hidden or shown, which Compact never shows', async ({ app, page }) => {
  for (const hash of ['#view=compact', '#view=compact&units=shown']) {
    await page.goto('about:blank');
    await app.open(hash);
    const head = page.locator('.portfolio-table thead');
    /** The top of a header cell's own text, its first text node, and the bottom of an element in it. */
    const textTop = (/** @type {import('@playwright/test').Locator} */ th) =>
      th.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(/** @type {Node} */ (el.querySelector('.btitle') ?? [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())));
        return range.getBoundingClientRect().top;
      });
    const population = await textTop(head.locator('th.bandh.pop'));
    // The column heads' foot: the bottom of the first one's content.
    const footOf = await head.locator('tr.cols th').first().evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().bottom;
    });
    await expect(head.locator('tr.cols th .u'), `${hash}: no unit in Compact`).toHaveCount(0);
    const closed = await head.locator('th.bandh.closed').all();
    expect(closed.length).toBeGreaterThan(1);
    for (const th of closed) {
      const name = await th.getAttribute('data-band');
      expect(Math.abs((await textTop(th)) - population), `${hash} ${name}: the label, level with POPULATION`).toBeLessThanOrEqual(2);
      const tiles = /** @type {{ y: number, height: number }} */ (await th.locator('.otiles').boundingBox());
      expect(Math.abs(tiles.y + tiles.height - footOf), `${hash} ${name}: the abbreviations, level with the column heads' foot`).toBeLessThanOrEqual(3);
    }
  }
});

test('21.06: in Detailed each metric column is only as wide as its heading and values need, up to 104px, at 1440 and 1000px, never breaking a word or number that fits and never widened by a band title, a table too wide for the window scrolling in its own frame, a longer label wrapping onto more lines, a band shown in part and an oversized band title included, a band title wrapping between its words only, a word too wide for it tightened and then ending in an ellipsis with its full name on hover, a long value wrapping between its count and percentage, and a value\'s word or count too long on its own breaking; and the table is only as wide as its columns, so a few metrics don\'t stretch across the page (#21)', async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  /** Each metric column's width, its padding included, and its heading's height. */
  const columns = () =>
    page.locator('.portfolio-table thead tr.cols th.metric').evaluateAll((els) => els.map((e) => ({ width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height })));
  /** The words and numbers in the band titles, metric headings and Detailed cells that the browser broke across lines. */
  const broken = () =>
    page.locator('.portfolio-table th.bandh.open, .portfolio-table th.metric, .portfolio-table td.metric').evaluateAll((cells) =>
      cells.flatMap((cell) => {
        const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        const out = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node.textContent ?? '';
          // A line may break after a hyphen, so each part up to one is a word of its own.
          for (const m of text.matchAll(/[^\s-]+-?/g)) {
            const range = document.createRange();
            range.setStart(node, m.index ?? 0);
            range.setEnd(node, (m.index ?? 0) + m[0].length);
            if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) out.push(m[0]);
          }
        }
        return out;
      }),
    );
  const groups = readData('config.json').groups;
  const few = groups.slice(2).flatMap((/** @type {{ metrics: string[] }} */ g) => g.metrics).map((/** @type {string} */ id) => `hide=${id}`).join('&');
  for (const labels of ['abbr', 'short', 'full']) {
    for (const width of [1440, 1000]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('about:blank');
      await app.open(`#view=detailed&labels=${labels}`);
      const seen = await columns();
      expect(seen.length, labels).toBeGreaterThan(10);
      for (const [i, c] of seen.entries()) expect(c.width, `${labels}, ${width}px: column ${i + 1}`).toBeLessThanOrEqual(105);
      if (labels === 'abbr') {
        // #62's Distribution row gives every column a 60px plot: with it shown, the narrowest column is the plot's.
        expect(Math.min(...seen.map((c) => c.width)), `${labels}, ${width}px: a column as narrow as its plot needs`).toBeLessThanOrEqual(60 + 16 + 1);
        await page.goto('about:blank');
        await app.open(`#view=detailed&labels=${labels}&dist=hidden`);
        expect(Math.min(...(await columns()).map((c) => c.width)), `${labels}, ${width}px, row hidden: a column as narrow as it needs`).toBeLessThan(70);
        await page.goto('about:blank');
        await app.open(`#view=detailed&labels=${labels}`);
      }
      if (labels === 'full') expect(Math.max(...seen.map((c) => c.height)), 'full names wrap onto more lines').toBeGreaterThan(50);
      expect(await broken(), `${labels}, ${width}px: no word or number broken`).toEqual([]);
      if (width === 1000) {
        // Too wide for the window, the table scrolls in its own frame, far enough to show its last metric; the page doesn't.
        const scroll = await page.locator('.portfolio-table .tblwrap').evaluate((wrap) => {
          const overflows = wrap.scrollWidth > wrap.clientWidth + 1;
          // Script can scroll a clipped frame too; a reader only one that scrolls.
          const scrollable = ['auto', 'scroll'].includes(getComputedStyle(wrap).overflowX);
          wrap.scrollLeft = wrap.scrollWidth;
          const frame = wrap.getBoundingClientRect();
          const last = /** @type {Element} */ ([...wrap.querySelectorAll('th.metric')].at(-1)).getBoundingClientRect();
          const page = /** @type {Element} */ (document.scrollingElement);
          return { overflows, scrollable, lastShown: last.left >= frame.left - 1 && last.right <= frame.right + 1, pageScrolls: page.scrollWidth > page.clientWidth + 1 };
        });
        expect(scroll, `${labels}: the table scrolls to its last metric`).toEqual({ overflows: true, scrollable: true, lastShown: true, pageScrolls: false });
      }
      // A band's title wraps rather than widen its columns past what their headings and values need.
      const style = await page.addStyleTag({ content: '.portfolio-table th.bandh.open .btitle { display: none; }' });
      const without = await columns();
      await style.evaluate((el) => /** @type {Element} */ (el).remove());
      expect(seen.map((c) => Math.round(c.width)), `${labels}, ${width}px: the same widths without the band titles`).toEqual(without.map((c) => Math.round(c.width)));
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // A band with one of its metrics shown, its title over one column, and a name with a word longer than a column.
  const band = groups.find((/** @type {{ name: string, metrics: string[] }} */ g) => g.name === 'Eligibility & Integrity');
  const [keep, ...drop] = band.metrics;
  const LONG = 'Supercalifragilisticexpialidocious';
  for (const labels of ['abbr', 'short']) {
    await page.goto('about:blank');
    await app.open(`#view=detailed&labels=${labels}&${drop.map((/** @type {string} */ id) => `hide=${id}`).join('&')}`, {
      portfolio: (/** @type {any} */ p) => void (p.metrics.find((/** @type {any} */ m) => m.MetricID === keep).ShortName = LONG),
    });
    const th = page.locator(`.portfolio-table thead tr.cols th[data-sort="${keep}"]`);
    expect(/** @type {any} */ (await th.boundingBox()).width, `${labels}: a band shown in part keeps its column at most 104px`).toBeLessThanOrEqual(105);
    const spill = await page.locator('.portfolio-table thead th.bandh, .portfolio-table thead th.metric').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(spill, `${labels}: no heading or band title spills out of its cell`).toEqual([]);
    for (const [i, c] of (await columns()).entries()) expect(c.width, `${labels}, a band shown in part: column ${i + 1}`).toBeLessThanOrEqual(105);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }

  // Eligibility & Integrity over one narrow column, the Distribution row hidden: its title wraps between its words only,
  // ELIGIBILITY's letter-spacing tightened rather than the word broken.
  await page.goto('about:blank');
  await app.open(`#view=detailed&dist=hidden&${drop.map((/** @type {string} */ id) => `hide=${id}`).join('&')}`);
  const titleWords = () =>
    page.locator(`.portfolio-table thead th.bandh[data-band="${band.name}"] .btitle`).evaluate((b) => {
      const node = /** @type {Node} */ (b.firstChild);
      const cut = [...(node.textContent ?? '').matchAll(/\S+/g)].filter((m) => {
        const r = document.createRange();
        r.setStart(node, m.index ?? 0);
        r.setEnd(node, (m.index ?? 0) + m[0].length);
        return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1;
      });
      const fit = /** @type {HTMLElement} */ (b).dataset.fit ?? '';
      return { cut: cut.map((m) => m[0]), fit, spacing: Number.parseFloat(getComputedStyle(b).letterSpacing) || 0, spill: fit !== 'clip' && b.scrollWidth > b.clientWidth + 0.5, tip: b.getAttribute('data-tip') };
    });
  expect(await titleWords(), 'one narrow column: whole words, tightened, nothing spilling').toEqual({ cut: [], fit: 'tight', spacing: 0, spill: false, tip: null });
  expect(await broken(), 'one narrow column: no word broken anywhere in the headings').toEqual([]);
  // Narrowed through CSS alone, with no render, the title is fitted again when the table resizes (as when fonts load).
  await page.addStyleTag({ content: 'table.po thead tr.band th.bandh.open .btitle { min-width: 0 !important; width: 40px !important; max-width: 40px !important; } table.po thead tr.cols th.metric { padding-right: 24px !important; }' });
  await expect.poll(async () => (await titleWords()).fit, 'narrowed without a render: fitted again, to one line').toBe('clip');

  // In Compact, the title wraps within its tiles' width, never widening the band: under one tile it keeps whole words,
  // tightened, or one line ending in "…" with its full name on hover.
  for (const labels of ['abbr', 'short', 'full']) {
    await page.goto('about:blank');
    await app.open(`#view=compact&dist=hidden&labels=${labels}&${drop.map((/** @type {string} */ id) => `hide=${id}`).join('&')}`);
    const seen = await titleWords();
    expect([seen.cut, seen.spill, seen.fit === '' || seen.spacing === 0], `Compact, ${labels}: whole words, nothing spilling`).toEqual([[], false, true]);
    if (seen.fit === 'clip') {
      await page.locator(`.portfolio-table thead th.bandh[data-band="${band.name}"] .btitle`).hover();
      await expect(page.locator('#gsm-tooltip'), `Compact, ${labels}: clipped, its full name its hover`).toHaveText(band.name);
    }
    // Its own minimum, its tiles and their sides, with its borders: the title never widens it.
    const widths = await page.locator(`.portfolio-table thead th.bandh[data-band="${band.name}"]`).evaluate((th) => {
      const st = getComputedStyle(th);
      return { band: th.getBoundingClientRect().width, least: Number.parseFloat(/** @type {HTMLElement} */ (th).style.minWidth) + Number.parseFloat(st.borderLeftWidth) + Number.parseFloat(st.borderRightWidth) };
    });
    expect(widths.band, `Compact, ${labels}: the band no wider than its tiles need`).toBeLessThanOrEqual(widths.least + 0.5);
  }

  // A band over one column whose title is a word too long for it even tightened: one line, ending in "…".
  const LONG_BAND = 'Eligibilityandintegritywithoutanyspaceinabandnamelongerthanthetooltipiswide';
  for (const labels of ['abbr', 'full']) {
    await page.goto('about:blank');
    await app.open(`#view=detailed&labels=${labels}&${drop.map((/** @type {string} */ id) => `hide=${id}`).join('&')}`, {
      config: (/** @type {any} */ c) => void (c.groups.find((/** @type {{ name: string }} */ g) => g.name === band.name).name = LONG_BAND),
    });
    const title = page.locator(`.portfolio-table thead th.bandh.open[data-band="${LONG_BAND}"]`);
    const seen = await title.evaluate((th) => ({ spans: th.getAttribute('colspan'), lines: new Set([...(/** @type {Element} */ (th.querySelector('.btitle'))).getClientRects()].map((r) => Math.round(r.top))).size, spill: th.scrollWidth > th.clientWidth + 1 }));
    expect(seen, `${labels}: an oversized band title over one column`).toEqual({ spans: '1', lines: 1, spill: false });
    expect(
      await title.evaluate((th) => {
        const b = /** @type {HTMLElement} */ (th.querySelector('.btitle'));
        const r = document.createRange();
        r.selectNodeContents(b);
        return { lines: new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size, fit: b.dataset.fit, overflow: getComputedStyle(b).textOverflow, tip: b.getAttribute('data-tip') };
      }),
      `${labels}: no word broken: one line ending in an ellipsis, its full name its hover`,
    ).toEqual({ lines: 1, fit: 'clip', overflow: 'ellipsis', tip: LONG_BAND });
    await title.locator('.btitle').hover();
    await expect(page.locator('#gsm-tooltip'), `${labels}: the hover names it in full`).toHaveText(LONG_BAND);
    const tip = await page.locator('#gsm-tooltip').evaluate((t) => ({ box: t.getBoundingClientRect().toJSON(), over: t.scrollWidth > t.clientWidth + 1, view: innerWidth }));
    expect([tip.over, tip.box.left >= 0, tip.box.right <= tip.view], `${labels}: the whole name readable, wrapped within the tooltip and the window`).toEqual([false, true, true]);
    expect(/** @type {any} */ (await page.locator(`.portfolio-table thead tr.cols th[data-sort="${keep}"]`).boundingBox()).width, `${labels}: its column stays within 104px`).toBeLessThanOrEqual(105);
  }

  // Values too long for a column, as a study's latest: one wraps between its count and its percentage; a count too
  // long on its own breaks too. The column stays within 104px either way.
  const sdsc = 'Analysis_kri0006';
  for (const [n, text] of /** @type {Array<[number, string]>} */ ([[1234567, '1,234,567 (100.0%)'], [123456789012345, '123,456,789,012,345 (100.0%)']])) {
    await page.goto('about:blank');
    await app.open('#view=detailed', {
      summary: (/** @type {any} */ summary) => {
        const rows = summary.counts.filter((/** @type {any} */ r) => r.StudyID === studies[0].StudyID && r.MetricID === sdsc);
        const latest = rows.reduce((/** @type {any} */ a, /** @type {any} */ r) => (r.SnapshotDate > a.SnapshotDate ? r : a));
        Object.assign(latest, { Numerator: n, Denominator: n });
      },
    });
    const column = await page.locator('.portfolio-table thead tr.cols th.metric').evaluateAll((els, id) => els.findIndex((e) => e.getAttribute('data-sort') === id), sdsc);
    const big = page.locator(`.portfolio-table tbody tr.study[data-hl="${studies[0].StudyID}"] td.metric`).nth(column);
    expect((await big.innerText()).replace(/\s+/g, ''), `${text}: the whole value`).toBe(text.replace(/\s+/g, ''));
    expect(/** @type {any} */ (await big.boundingBox()).width, `${text}: its column stays within 104px`).toBeLessThanOrEqual(105);
    for (const [i, c] of (await columns()).entries()) expect(c.width, `${text}: column ${i + 1}`).toBeLessThanOrEqual(105);
    const lines = await big.evaluate((td) => {
      const main = /** @type {Element} */ (td.querySelector('.cell-main'));
      const count = document.createRange();
      count.selectNodeContents(/** @type {Node} */ ([...main.childNodes].find((x) => x.nodeType === Node.TEXT_NODE)));
      const countBox = count.getBoundingClientRect();
      const pc = /** @type {Element} */ (main.querySelector('.pc')).getBoundingClientRect();
      const cell = td.getBoundingClientRect();
      // Right-aligned text that overflows does so to the left, which scrollWidth doesn't count: check both edges.
      const within = (/** @type {DOMRect} */ r) => r.left >= cell.left - 0.5 && r.right <= cell.right + 0.5;
      return { pcBelowCount: pc.top >= countBox.bottom - 1, inside: [...count.getClientRects()].every(within) && within(pc), spill: td.scrollWidth > td.clientWidth + 1 };
    });
    expect(lines, `${text}: count and percentage on lines of their own, inside the cell`).toEqual({ pcBelowCount: true, inside: true, spill: false });
    // Where a count breaks depends on the fonts, so counts of every length are set in the cell in turn: whenever one
    // takes more than a line, its percentage starts on a line beneath its last.
    const broken = await big.evaluate((td) => {
      const main = /** @type {Element} */ (td.querySelector('.cell-main'));
      const node = /** @type {Text} */ ([...main.childNodes].find((x) => x.nodeType === Node.TEXT_NODE));
      const pc = /** @type {Element} */ (main.querySelector('.pc'));
      const cell = td.getBoundingClientRect();
      const out = { breaks: 0, beside: /** @type {string[]} */ ([]) };
      for (let digits = 6; digits <= 24; digits++) {
        node.data = '1234567890'.repeat(3).slice(0, digits).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        const range = document.createRange();
        range.selectNodeContents(node);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        if (new Set(rects.map((r) => Math.round(r.top))).size < 2) continue;
        out.breaks++;
        const last = Math.max(...rects.map((r) => r.bottom));
        const box = pc.getBoundingClientRect();
        if (box.top < last - 1 || box.right > cell.right + 0.5 || rects.some((r) => r.left < cell.left - 0.5)) out.beside.push(node.data);
      }
      return out;
    });
    expect(broken.breaks, `${text}: counts long enough to break`).toBeGreaterThan(3);
    expect(broken.beside, `${text}: a broken count's percentage beneath it, inside the cell`).toEqual([]);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }

  await page.goto('about:blank');
  await app.open(`#view=detailed&${few}`);
  const shown = await page.locator('.portfolio-table thead tr.cols th.metric').count();
  expect(shown, 'two groups shown').toBe(groups.slice(0, 2).flatMap((/** @type {{ metrics: string[] }} */ g) => g.metrics).length);
  const [table, wrap] = await Promise.all([page.locator('.portfolio-table table.po').boundingBox(), page.locator('.portfolio-table').boundingBox()]);
  const parts = await page.locator('.portfolio-table thead tr.cols th, .portfolio-table thead tr.band th[rowspan]').evaluateAll((els) => els.reduce((n, e) => n + e.getBoundingClientRect().width, 0));
  expect(/** @type {any} */ (table).width, 'the table, as wide as its columns').toBeLessThanOrEqual(parts + 2);
  expect(/** @type {any} */ (table).width, 'not stretched across the page').toBeLessThan(/** @type {any} */ (wrap).width - 200);
});

/**
 * The Study or Enrolled column's cells, headings included, each with its words' positions: a word split across lines
 * has a piece on each. `slack` is the width the cell has beyond its widest line and its padding.
 * @param {Page} page
 * @param {'grp' | 'pop'} column
 */
function columnCells(page, column) {
  return page.locator(`table.po thead th.${column}, table.po tbody td.${column}`).evaluateAll((cells) =>
    cells.flatMap((cell) => {
      const words = [];
      /** @type {string[]} */
      const all = [];
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        // A study's ID or name cut with "…" shows only the part its box holds.
        const clip = n.parentElement?.closest('.sname > *')?.getBoundingClientRect();
        for (const m of (n.textContent ?? '').matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(n, /** @type {number} */ (m.index));
          range.setEnd(n, /** @type {number} */ (m.index) + m[0].length);
          const rects = [...range.getClientRects()].flatMap((r) => {
            if (!clip) return [r];
            const [left, right] = [Math.max(r.left, clip.left), Math.min(r.right, clip.right)];
            return right > left ? [{ top: r.top, bottom: r.bottom, left, right }] : [];
          });
          all.push(m[0]);
          if (rects.length) words.push({ word: m[0], pieces: new Set(rects.map((r) => Math.round(r.top))).size, line: 0, mid: (rects[0].top + rects[0].bottom) / 2, left: Math.min(...rects.map((r) => r.left)), right: Math.max(...rects.map((r) => r.right)) });
        }
      }
      if (!words.length) return [];
      const style = getComputedStyle(cell);
      const box = cell.getBoundingClientRect();
      const [padL, padR] = [parseFloat(style.paddingLeft), parseFloat(style.paddingRight)];
      // A study's ID and name are in different fonts, so their boxes don't share a top: words share a line when their
      // middles are close.
      /** @type {number[]} */
      const mids = [];
      for (const w of [...words].sort((a, b) => a.mid - b.mid)) if (!mids.some((m) => Math.abs(m - w.mid) < 6)) mids.push(w.mid);
      for (const w of words) w.line = mids.findIndex((m) => Math.abs(m - w.mid) < 6);
      const lineWidth = Math.max(...mids.map((_, i) => { const on = words.filter((w) => w.line === i); return Math.max(...on.map((w) => w.right)) - Math.min(...on.map((w) => w.left)); }));
      return [{
        text: all.join(' '),
        words,
        lines: mids.length,
        width: box.width,
        padL,
        padR,
        slack: box.width - lineWidth - padL - padR,
        inside: words.every((w) => w.left >= box.left + padL - 0.5 && w.right <= box.right - padR + 0.5) && cell.scrollWidth <= cell.clientWidth + 1,
      }];
    }),
  );
}

test('21.07: the population column is headed Enrolled in every Cell display, and the Study and Enrolled columns are as wide as their content needs with at least 10px either side, up to 220px and 160px, a longer study name staying on one line beside its ID, cut with … and given in full in its hover, so no name makes its row taller, and a study ID too long for the column on one line, cut with …, whole in its link\'s name and hover, grouped or not, a longer group label wrapping between words and a long n / expected after the slash, at 1440 and 1000px, grouped or not (#21)', async ({ app, page }) => {
  const LIMITS = /** @type {const} */ ([['grp', 'Study', 220], ['pop', 'Enrolled', 160]]);
  // A target too wide for Enrolled on its own: the one word allowed to break, inside its cell.
  const OVERSIZED = '100,000,000,000,000,000';
  /**
   * Every combination of window, grouping and Cell display, each with the columns' cells.
   * @param {(what: string, cells: Record<'grp' | 'pop', Awaited<ReturnType<typeof columnCells>>>) => void | Promise<void>} check
   */
  const everyWay = async (check) => {
    for (const width of [1440, 1000]) {
      await page.setViewportSize({ width, height: 900 });
      for (const group of ['none', 'therapeutic_area']) {
        await control(page, 'select[data-groupby]').selectOption(group);
        for (const view of /** @type {const} */ (['compact', 'detailed', 'custom'])) {
          await chooseView(page, view);
          const what = `${width}px, grouped by ${group}, ${view}`;
          expect(await seenText(page.locator('table.po thead tr.cols th.pop')), `${what}: the heading`).toBe('Enrolled');
          const cells = { grp: await columnCells(page, 'grp'), pop: await columnCells(page, 'pop') };
          for (const [column, label, max] of LIMITS) {
            for (const c of cells[column]) {
              expect(c.width, `${what}: ${label} "${c.text}" within ${max}px`).toBeLessThanOrEqual(max + 0.5);
              expect(Math.min(c.padL, c.padR), `${what}: ${label} "${c.text}", space either side`).toBeGreaterThanOrEqual(10);
              expect(c.inside, `${what}: ${label} "${c.text}" inside its cell`).toBe(true);
              expect(c.words.every((w) => w.pieces === 1 || w.word === OVERSIZED), `${what}: ${label} "${c.text}" breaks no word`).toBe(true);
            }
          }
          await check(what, cells);
        }
      }
    }
  };

  await app.open();
  await everyWay((what, cells) => {
    for (const [column, label] of LIMITS) {
      expect(Math.min(...cells[column].map((c) => c.slack)), `${what}: ${label} as wide as its widest content needs`).toBeLessThanOrEqual(2);
      expect(cells[column].every((c) => c.lines === 1), `${what}: ${label} on one line each`).toBe(true);
    }
  });

  const [first, second, third, fourth] = studies;
  const LONG_NAME = 'ATLAS LONG TERM EXTENSION FOLLOW UP COHORT ONE';
  // A study ID longer than the Study column, which the schema allows: one word, so it can't wrap between words.
  const LONG_ID = 'GS-US-412-5624-EXTENSION-COHORT-B-LONG-TERM-FOLLOW-UP';
  /** Gives the fourth study the long ID wherever a document names it. @param {any} doc */
  const renamed = (doc) => Object.assign(doc, JSON.parse(JSON.stringify(doc).replaceAll(JSON.stringify(fourth.StudyID), JSON.stringify(LONG_ID))));
  // One word that fits on a line of its own but not after the study's ID: it moves to the next line whole.
  const ONE_WORD = 'IMMUNOTHERAPEUTICS';
  const LONG_AREA = 'Inflammation and Immunology Respiratory Allergy Programme';
  await page.goto('about:blank');
  await app.open('', {
    portfolio: (/** @type {any} */ p) => {
      const params = (/** @type {string} */ id) => p.studies.find((/** @type {any} */ s) => s.StudyID === id).params;
      Object.assign(params(first.StudyID), { nickname: LONG_NAME, therapeutic_area: LONG_AREA, ParticipantTarget: 10000000 });
      params(second.StudyID).nickname = ONE_WORD;
      params(third.StudyID).ParticipantTarget = Number(OVERSIZED.replaceAll(',', ''));
      renamed(p);
    },
    summary: (/** @type {any} */ s) => {
      s.studies.find((/** @type {any} */ x) => x.StudyID === first.StudyID).ParticipantCount = 1234567;
      renamed(s);
    },
  });
  await everyWay(async (what, cells) => {
    expect(Math.max(...cells.grp.map((c) => c.width)), `${what}: Study at its 220px maximum`).toBeGreaterThanOrEqual(219.5);
    expect(Math.max(...cells.pop.map((c) => c.width)), `${what}: Enrolled at its 160px maximum`).toBeGreaterThanOrEqual(159.5);
    const name = cells.grp.find((c) => c.text.includes(LONG_NAME));
    expect(name?.lines, `${what}: the long study name on one line`).toBe(1);
    expect(cells.grp.find((c) => c.text.includes(ONE_WORD))?.lines, `${what}: ${ONE_WORD} on the ID's line`).toBe(1);
    const nick = page.locator(`table.po tbody tr.study a[data-study="${first.StudyID}"] ~ .nick`);
    expect(await nick.evaluate((e) => [e.scrollWidth > e.clientWidth + 1, getComputedStyle(e).textOverflow]), `${what}: the long name ends in …`).toEqual([true, 'ellipsis']);
    const heights = await page.locator('table.po tbody tr.study .sname').evaluateAll((names) => names.map((n) => Math.round(n.getBoundingClientRect().height)));
    expect(new Set(heights).size, `${what}: every study's ID and name one line tall`).toBe(1);
    const id = page.locator(`table.po tbody tr.study a[data-study="${LONG_ID}"]`);
    expect(await id.evaluate((e) => [e.scrollWidth > e.clientWidth + 1, getComputedStyle(e).textOverflow, e.textContent]), `${what}: the long ID cut with …, its text whole`).toEqual([true, 'ellipsis', LONG_ID]);
    expect(cells.grp.find((c) => c.text.startsWith(LONG_ID))?.lines, `${what}: the long ID on one line`).toBe(1);
    if (what.includes('therapeutic_area')) {
      expect(cells.grp.find((c) => c.text.includes(LONG_AREA))?.lines, `${what}: the long group label wraps`).toBeGreaterThan(1);
      expect(name?.padL, `${what}: the grouped study keeps its indent`).toBeGreaterThanOrEqual(32);
      expect(cells.grp.find((c) => c.text.startsWith(LONG_ID))?.padL, `${what}: the grouped long ID keeps its indent`).toBeGreaterThanOrEqual(32);
    }
    const pair = cells.pop.find((c) => c.text === '1,234,567 / 10,000,000');
    const line = (/** @type {string} */ w) => pair?.words.find((x) => x.word === w)?.line;
    expect([line('1,234,567'), line('/'), line('10,000,000')], `${what}: n / expected wraps after the slash`).toEqual([0, 0, 1]);
    const huge = cells.pop.find((c) => c.text.includes(OVERSIZED));
    const count = countText(enrolled(third.StudyID));
    expect(huge?.text, `${what}: the oversized target is shown`).toBe(`${count} / ${OVERSIZED}`);
    expect(/** @type {any} */ (huge).words.find((/** @type {any} */ w) => w.word === OVERSIZED).pieces, `${what}: a target too wide on its own breaks inside its cell`).toBeGreaterThan(1);
    expect([count, '/'].map((w) => /** @type {any} */ (huge).words.find((/** @type {any} */ x) => x.word === w).line), `${what}: the count and the slash share the first line`).toEqual([0, 0]);
  });
  await page.locator(`table.po tbody tr.study a[data-study="${first.StudyID}"] ~ .nick`).hover();
  await expect(page.locator('#gsm-tooltip b').first(), 'the cut name in full in its hover').toHaveText(`${first.StudyID} · ${LONG_NAME}`);
  await expect(page.getByRole('link', { name: LONG_ID, exact: true }), 'the cut ID in full as its link\'s name').toHaveCount(1);
  await page.locator(`table.po tbody tr.study a[data-study="${LONG_ID}"]`).hover();
  await expect(page.locator('#gsm-tooltip b').first(), 'the cut ID in full in its hover').toHaveText(`${LONG_ID} · ${fourth.params.nickname}`);
});
