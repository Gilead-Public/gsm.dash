// @ts-check
// #25: study rows' cells and tiles open their metric's detailed report for that study in a new tab. Links are read as
// the browser resolved them (the anchor's href property) and compared with addresses written out here.
import { expect, offered, readData, test } from './fixtures/app.js';
import { expectSeen } from './fixtures/visible.js';
import { capturePortfolio } from './fixtures/baseline.js';
import { shownMetrics } from '../test/qual/pooling.js';
import { chooseView, control, openOnly } from './fixtures/controls.js';
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').Locator} Locator */
/** @typedef {import('./fixtures/app.js').App} App */
/** @typedef {'detailed' | 'custom' | 'compact'} View */

test.describe.configure({ timeout: 90_000 });

const portfolio = readData('portfolio.json');
/** @type {Array<{ StudyID: string, params: Record<string, string> }>} */
const studies = portfolio.studies;
/** @type {Array<{ MetricID: string, Abbreviation: string, Metric: string, ReportLink?: string }>} */
const metrics = portfolio.metrics;
const BASE = 'https://reports.example.org/cod/';
const DTH90 = /** @type {{ MetricID: string }} */ (metrics.find((m) => m.Abbreviation === 'DTH90')).MetricID;

/** The configured links: per study, the same for every study, and four that never link, one of them blank. */
/** @type {Record<string, string>} */
const LINKS = {
  Analysis_kri0012: 'studies/{StudyID}/sf.html',
  Analysis_kri0001: 'kri/{StudyID}.html',
  Analysis_ctq0001: 'https://other.example.org/wc.html',
  Analysis_kri0006: 'javascript:alert("{StudyID}")',
  Analysis_ctq0002: 'https://reports.example.org:{StudyID}/ltfu.html',
  Analysis_ctq0003: 'data:text/html,{StudyID}',
  Analysis_kri0002: ' ',
  [DTH90]: 'mortality/{StudyID}/index.html',
};

/** @type {Record<string, (id: string) => string>} Each linked metric's address for a study. */
const EXPECTED = {
  Analysis_kri0012: (id) => `https://reports.example.org/cod/studies/${id}/sf.html`,
  Analysis_kri0001: (id) => `https://reports.example.org/cod/kri/${id}.html`,
  Analysis_ctq0001: () => 'https://other.example.org/wc.html',
  [DTH90]: (id) => `https://reports.example.org/cod/mortality/${id}/index.html`,
};

/**
 * Serves the linked reports and opens the portfolio with the configured links.
 * @param {App} app
 * @param {Page} page
 */
async function openWithLinks(app, page) {
  await page.context().route(/^https:\/\/(reports|other)\.example\.org\//, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Detailed report</title>' }));
  await app.open('', { portfolio: configure });
}

/** @param {{ reportBase?: string, metrics: Array<{ MetricID: string, ReportLink?: string }> }} p */
function configure(p) {
  p.reportBase = BASE;
  for (const m of p.metrics) if (m.MetricID in LINKS) m.ReportLink = LINKS[m.MetricID];
}

/**
 * Every metric cell's and tile's link, by row, as `href target rel`, or `-` when it has no anchor. Cells are matched to
 * their column header and tiles to the band label above them.
 * @param {Page} page
 * @returns {Promise<Array<[string, Record<string, string>]>>}
 */
const tableLinks = (page) =>
  page.locator('.portfolio-table table.po').evaluate((table) => {
    const cols = [...table.querySelectorAll('thead tr.cols th[data-sort^="Analysis_"]')].map((th) => th.getAttribute('data-sort'));
    const labels = [...table.querySelectorAll('thead th.closed .tlab')].map((t) => t.getAttribute('data-abbr'));
    /** @param {Element} el */
    const seen = (el) => {
      const r = el.getBoundingClientRect();
      return el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.width > 0 && r.height > 0;
    };
    /** @param {Element} el */
    const link = (el) => {
      const anchors = [...(el.matches('a') ? [el] : []), ...el.querySelectorAll('a')].map((a) => /** @type {HTMLAnchorElement} */ (a));
      return anchors.length ? anchors.map((a) => `${a.href} ${a.target} ${a.rel}${seen(a) ? '' : ' hidden'}`).join(' + ') : '-';
    };
    return [...table.querySelectorAll('tbody tr:not(.distrow)')].map((tr) => {
      const row = tr.classList.contains('total') ? 'total' : tr.hasAttribute('data-bucket') ? `group ${tr.getAttribute('data-bucket')}` : `study ${tr.getAttribute('data-hl')}`;
      /** @type {Record<string, string>} */
      const out = {};
      let c = 0;
      let t = 0;
      for (const td of tr.querySelectorAll('td')) {
        if (td.matches('.grp, .pop, .nstud, .status-col')) continue;
        if (td.matches('.cat')) for (const tile of td.querySelectorAll('.otile')) out[`tile ${labels[t++]}`] = link(tile);
        else out[`cell ${cols[c++]}`] = link(td);
      }
      return /** @type {[string, Record<string, string>]} */ ([row, out]);
    });
  });

/** Every metric the portfolio offers a column for. With none hidden, each has a column and a tile. */
const columns = offered(shownMetrics(metrics));

/**
 * The links a view must have, by row: one per eligible metric, keyed as `tableLinks` keys them. Study rows link each
 * metric with a valid link, and nothing else links.
 * @param {string[]} rows
 * @param {View} view
 * @returns {Record<string, Record<string, string>>}
 */
const expectedLinks = (rows, view) =>
  Object.fromEntries(
    rows.map((row) => {
      const study = row.startsWith('study ') ? row.slice(6) : null;
      const cells = columns.map((m) => {
        const href = EXPECTED[m.MetricID];
        return [view === 'compact' ? `tile ${m.Abbreviation}` : `cell ${m.MetricID}`, study && href ? `${href(study)} _blank noopener` : '-'];
      });
      return [row, Object.fromEntries(cells)];
    }),
  );

/**
 * Checks that the view has exactly the expected rows, and in each a cell or tile for every eligible metric, linked as
 * expected.
 * @param {Page} page
 * @param {string[]} rows The expected rows, in any order.
 * @param {View} view
 * @param {string} what
 */
async function expectTableLinks(page, rows, view, what) {
  const links = await tableLinks(page);
  expect(links.map(([row]) => row).sort(), what).toEqual([...rows].sort());
  expect(Object.fromEntries(links), what).toEqual(expectedLinks(rows, view));
}

/** Detailed and Custom show cells; Compact shows tiles. */
const VIEWS = /** @type {const} */ (['detailed', 'custom', 'compact']);

/**
 * Follows a link, with a click or from the keyboard: its report opens in a new tab, and the portfolio's tab keeps its
 * address.
 * @param {Page} page
 * @param {Locator} link
 * @param {'click' | 'Enter'} [how]
 */
async function follow(page, link, how = 'click') {
  const before = page.url();
  const href = await link.evaluate((a) => /** @type {HTMLAnchorElement} */ (a).href);
  const [popup] = await Promise.all([page.context().waitForEvent('page'), how === 'Enter' ? link.press('Enter') : link.click()]);
  await popup.waitForLoadState();
  expect(popup.url(), 'the new tab').toBe(href);
  await popup.close();
  expect(page.url(), "the portfolio's tab").toBe(before);
}

const ids = studies.map((s) => s.StudyID);
const phases = [...new Set(studies.map((s) => s.params.phase))].sort();
const open = phases[0];
const children = studies.filter((s) => s.params.phase === open).map((s) => `study ${s.StudyID}`);
/** The rows ungrouped, and grouped by phase with the first group open. */
const ROWS = {
  none: ['total', ...ids.map((id) => `study ${id}`)],
  phase: ['total', ...phases.flatMap((p) => [`group ${p}`, ...(p === open ? children : [])])],
};

test('25.01: in Detailed, Custom and Compact, ungrouped and with a group open, every study-row cell and tile of a metric with a report link links to its report for that study in a new tab, by click or from the keyboard (#25)', async ({ app, page }) => {
  await openWithLinks(app, page);
  for (const view of VIEWS) {
    await chooseView(page, view);
    await expectTableLinks(page, ROWS.none, view, `${view}, ungrouped`);
  }

  await control(page, 'select[data-groupby]').selectOption('phase');
  await openOnly(page, open);
  for (const view of VIEWS) {
    await chooseView(page, view);
    await expectTableLinks(page, ROWS.phase, view, `${view}, grouped`);
  }

  await chooseView(page, 'detailed');
  const child = children[0].slice(6);
  await follow(page, page.locator(`tr.study.child[data-hl="${child}"] a.cell[href$="/sf.html"]`));
  await control(page, 'select[data-groupby]').selectOption('none');
  await follow(page, page.locator(`tr.study[data-hl="${ids[1]}"] a.cell[href$="/${ids[1]}.html"]`));
  await chooseView(page, 'custom');
  await follow(page, page.locator(`tr.study[data-hl="${ids[1]}"] a.cell[href$="/sf.html"]`));
  await chooseView(page, 'compact');
  await follow(page, page.locator(`tr.study[data-hl="${ids[2]}"] a.otile[href$="/sf.html"]`));
  await follow(page, page.locator(`tr.study[data-hl="${ids[2]}"] a.otile[href="https://other.example.org/wc.html"]`));

  // From the keyboard: Tab reaches the link after the study's name, and Enter follows it.
  for (const [view, link] of /** @type {const} */ ([['compact', 'a.otile'], ['detailed', 'a.cell']])) {
    await chooseView(page, view);
    const row = page.locator(`tr.study[data-hl="${ids[0]}"]`);
    await row.locator('td.grp a').focus();
    await page.keyboard.press('Tab');
    await expect(row.locator(link).first(), `${view}: the first link after the study's name`).toBeFocused();
    await follow(page, row.locator(link).first(), 'Enter');
  }
});

test('25.02: no cell or tile links when its metric has no report link, or its link with the StudyID filled can\'t be resolved or has another scheme; totals and group rows never link (#25)', async ({ app, page }) => {
  await openWithLinks(app, page);
  for (const view of VIEWS) {
    await chooseView(page, view);
    for (const group of /** @type {const} */ (['none', 'phase'])) {
      await control(page, 'select[data-groupby]').selectOption(group);
      if (group === 'phase') await openOnly(page, open);
      const found = Object.fromEntries(await tableLinks(page));
      for (const [row, cells] of Object.entries(expectedLinks(ROWS[group], view))) {
        for (const [key, value] of Object.entries(cells)) {
          if (value === '-') expect(found[row]?.[key], `${view}, ${group}: ${row}, ${key}`).toBe('-');
        }
      }
    }
  }
  await expect(page.locator('.portfolio-table a[href^="javascript:"], .portfolio-table a[href^="data:"]')).toHaveCount(0);

  // Custom with no measure chosen shows nothing in a cell, so nothing links; with the trend alone, the cells link.
  await page.goto('about:blank');
  await app.open('#view=custom&show=', { portfolio: configure });
  await expect(page.locator(`.portfolio-table tr.study[data-hl="${ids[0]}"] td.metric .cell`).first()).toBeEmpty();
  const empty = await tableLinks(page);
  expect(empty.map(([row]) => row).sort(), 'no measure').toEqual([...ROWS.none].sort());
  for (const [row, cells] of empty) for (const [key, value] of Object.entries(cells)) expect(value, `no measure: ${row}, ${key}`).toBe('-');
  await page.goto('about:blank');
  await app.open('#view=custom&show=trend', { portfolio: configure });
  await expectTableLinks(page, ROWS.none, 'custom', 'the trend alone');
});

test('25.03: linked and unlinked cells and tiles in Detailed and Compact, for visual comparison with this issue\'s Scope (#25)', async ({ app, page, evidence }) => {
  await openWithLinks(app, page);
  /** @param {Locator} link @param {string} label */
  const hover = async (link, label) => {
    const style = (/** @type {Locator} */ el) => el.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).textDecorationLine]);
    const unlinked = link.locator('xpath=ancestor::tr').locator(await link.evaluate((a) => (a.matches('.otile') ? 'span.otile' : 'div.cell')));
    expect(await style(link), `${label}: at rest, like an unlinked value`).toEqual([(await style(unlinked.first()))[0], 'none']);
    await link.hover();
    await expectSeen(link, label);
    expect(await link.evaluate((a) => [getComputedStyle(a).textDecorationLine, getComputedStyle(a).cursor]), label).toEqual(['underline', 'pointer']);
    await evidence.hoverShot(page, link, label);
  };
  await chooseView(page, 'detailed');
  await hover(page.locator(`tr.study[data-hl="${ids[0]}"] a.cell[href$="/sf.html"]`), 'detailed, a linked cell hovered');
  await chooseView(page, 'compact');
  await hover(page.locator(`tr.study[data-hl="${ids[0]}"] a.otile[href$="/sf.html"]`), 'compact, a linked tile hovered');
});

/** @param {string} text */
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('25.06: each link\'s accessible name is the value it shows, then its metric, its study and that it opens in a new tab, and a copied table carries the values alone (#25)', async ({ app, page }) => {
  await openWithLinks(app, page);
  for (const view of VIEWS) {
    await chooseView(page, view);
    for (const id of ids) {
      for (const [metricId, href] of Object.entries(EXPECTED)) {
        const link = page.locator(`.portfolio-table tr.study[data-hl="${id}"] a[href="${href(id)}"]`).and(page.locator(view === 'compact' ? '.otile' : '.cell'));
        const shown = await link.evaluate((a) => {
          const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
          /** @type {string[]} */
          const words = [];
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (n.parentElement?.checkVisibility()) words.push(...(n.textContent ?? '').split(/\s+/).filter(Boolean));
          }
          return words;
        });
        expect(shown, `${view}, ${id}, ${metricId}: the value shown`).not.toEqual([]);
        const name = /** @type {{ Metric: string }} */ (metrics.find((m) => m.MetricID === metricId)).Metric;
        const words = shown.map(literal).join('\\s*');
        await expect(link, `${view}, ${id}, ${metricId}`).toHaveAccessibleName(new RegExp(`^${words}.* ${literal(name)} detailed report for ${literal(id)}, opens in a new tab$`));
      }
    }
    expect(await page.locator('.portfolio-table table.po').innerText(), `${view}: the words shown`).not.toMatch(/detailed report|new tab/);
    const copied = await page.locator('.portfolio-table table.po').evaluate((table) => {
      const selection = /** @type {Selection} */ (getSelection());
      selection.selectAllChildren(table);
      const text = selection.toString();
      selection.removeAllRanges();
      return text;
    });
    expect(copied, `${view}: the copied table`).toContain(ids[0]);
    expect(copied, `${view}: the copied table`).not.toMatch(/detailed report|new tab/);
  }
});

/** A StudyID with characters a path can't hold as written. */
const ODD = 'S 1/é';
const ODD_ENCODED = 'S%201%2F%C3%A9';

test('25.04: a report link with {StudyID} gives each study its own address, URL-encoded, in the portfolio\'s cells and tiles; one without it gives every study the same (#25)', async ({ app, page }) => {
  await page.context().route(/^https:\/\/(reports|other)\.example\.org\//, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Detailed report</title>' }));
  const renamed = ids[4];
  await app.open('', {
    portfolio: (p) => {
      configure(p);
      p.studies.find((/** @type {{ StudyID: string }} */ s) => s.StudyID === renamed).StudyID = ODD;
    },
    summary: (s) => {
      for (const entry of [...s.studies, ...s.counts]) if (entry.StudyID === renamed) entry.StudyID = ODD;
      s.cycle.studies = s.cycle.studies.map((/** @type {string} */ id) => (id === renamed ? ODD : id));
    },
  });
  const shown = ids.map((id) => (id === renamed ? ODD : id));
  /** @param {string} id */
  const inPath = (id) => (id === ODD ? ODD_ENCODED : id);
  for (const view of VIEWS) {
    await chooseView(page, view);
    const links = await tableLinks(page);
    /** @param {string} key */
    const column = (key) => Object.fromEntries(links.filter(([row]) => row.startsWith('study ')).map(([row, cells]) => [row.slice(6), cells[key]]));
    const perStudy = view === 'compact' ? 'tile SF' : 'cell Analysis_kri0012';
    const same = view === 'compact' ? 'tile WC' : 'cell Analysis_ctq0001';
    expect(column(perStudy), view).toEqual(Object.fromEntries(shown.map((id) => [id, `https://reports.example.org/cod/studies/${inPath(id)}/sf.html _blank noopener`])));
    expect(column(same), view).toEqual(Object.fromEntries(shown.map((id) => [id, 'https://other.example.org/wc.html _blank noopener'])));
  }
});

test('25.05: clicking a linked cell or tile opens its report and changes nothing else on the page; clicking a study row\'s name cell outside its link, a population cell or an unlinked cell highlights the study, and clicking it again clears the highlight (#25)', async ({ app, page }) => {
  await openWithLinks(app, page);
  const row = page.locator(`.portfolio-table tr.study[data-hl="${ids[3]}"]`);
  for (const [view, link] of /** @type {const} */ ([['detailed', 'a.cell'], ['compact', 'a.otile']])) {
    await chooseView(page, view);
    await page.mouse.move(0, 0);
    const url = page.url();
    const before = await capturePortfolio(page, 'before');
    /** @param {string} what */
    const unchanged = async (what) => {
      await page.mouse.move(0, 0);
      expect(page.url(), `${view}: ${what}`).toBe(url);
      expect((await capturePortfolio(page, 'before')).text, `${view}: ${what}`).toBe(before.text);
    };
    await follow(page, row.locator(link).first());
    await unchanged(`a linked ${link === 'a.cell' ? 'cell' : 'tile'}`);
    const name = row.locator('td.grp');
    const box = /** @type {{ width: number, height: number }} */ (await name.boundingBox());
    for (const [what, click] of /** @type {Array<[string, () => Promise<void>]>} */ ([
      ['the name cell outside its link', () => name.click({ position: { x: box.width - 3, y: box.height / 2 } })],
      ['a population cell', () => row.locator('td.pop').first().click()],
      ['an unlinked cell', () => row.locator('td:not(.grp):not(.pop):not(.status-col):not(:has(a))').first().click()],
    ])) {
      await click();
      await expect(page.locator('.portfolio-table tr.study.sel'), `${view}: ${what}, the highlighted row`).toHaveAttribute('data-hl', ids[3]);
      await click();
      await expect(page.locator('.portfolio-table tr.study.sel'), `${view}: ${what} again`).toHaveCount(0);
      await unchanged(`${what}, twice`);
    }
  }
});
