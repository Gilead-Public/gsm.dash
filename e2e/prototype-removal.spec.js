// @ts-check
// #35: prototype features no requirement backs are gone from both reports. Each check looks for the feature both by
// what a user sees (its text or accessible name) and by its old markup, so a renamed copy can't slip through.
import { expect, readData, test } from './fixtures/app.js';
import { CHARTS, DEFAULT_CARDS, DEFAULT_PANELS, SEPARATE, shownCards, TRACKER_CARDS } from './fixtures/tiles.js';
import { chooseView, closeControls, control, openOnly } from './fixtures/controls.js';
import { capturePortfolio } from './fixtures/baseline.js';
/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
/** @type {Array<{ StudyID: string, snapshots: string[] }>} */
const studies = portfolio.studies;
const study = studies[0];
const KRI = 'Analysis_kri0001';
const LIGHT = 'rgb(246, 247, 246)';
const DARK = 'rgb(12, 16, 21)';

/** @param {Page} page */
const bodyText = (page) => page.locator('body').innerText();
/** @param {Page} page */
const background = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/**
 * No glossary button or dialog, and no theme control outside the Admin panel (#46), by name or by markup, whether the
 * Admin panel is open or not.
 * @param {Page} page
 * @param {string} what
 */
async function expectNoGlossaryOrTheme(page, what) {
  await expect(page.getByRole('button', { name: /glossary/i }), `${what}: glossary button`).toHaveCount(0);
  await expect(page.locator('#glossaryBtn, dialog'), `${what}: glossary dialog`).toHaveCount(0);
  const outsideAdmin = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('button, [data-theme-pref], #themeSeg, [aria-label="Theme"]')]
        .filter((el) => !el.closest('.admin-pop'))
        .filter((el) => el.matches('[data-theme-pref], #themeSeg, [aria-label="Theme"]') || /^(auto|light|dark)$/i.test((el.textContent ?? '').trim()))
        .map((el) => el.outerHTML.slice(0, 80)),
    );
  expect(await outsideAdmin(), `${what}: a theme control outside the Admin panel`).toEqual([]);
  await page.locator('#header-controls [data-open="admin"]').click();
  await expect(page.locator('.admin-pop [aria-label="Theme"]'), `${what}: the Admin panel's theme`).toBeVisible();
  expect(await outsideAdmin(), `${what}: the Admin panel open`).toEqual([]);
  await page.keyboard.press('Escape');
}

/**
 * With the Admin panel's theme on Auto, its default, the page follows the operating system's light or dark setting,
 * whatever the browser has stored.
 * @param {Page} page
 * @param {() => Promise<unknown>} open
 * @param {string} what
 */
async function expectFollowsSystem(page, open, what) {
  await page.addInitScript(() => localStorage.setItem('gsm-dash-theme', 'light'));
  for (const [scheme, colour] of /** @type {const} */ ([['dark', DARK], ['light', LIGHT]])) {
    await page.emulateMedia({ colorScheme: scheme });
    await open();
    expect(await background(page), `${what}, system ${scheme}`).toBe(colour);
    expect(await page.evaluate(() => document.documentElement.dataset.theme ?? null), `${what}, system ${scheme}: no stored theme applied`).toBeNull();
  }
}

test('35.01: the portfolio has no change log link and no "not site-level" note; neither report has a glossary button or dialog or a theme control outside the Admin panel, and with its theme on Auto each follows the system\'s light or dark setting (#35)', async ({ app, page }) => {
  await app.open();
  await expect(page.getByRole('link', { name: /change log/i })).toHaveCount(0);
  await expect(page.locator('a[href*="pages.github.io"], #changelogLink')).toHaveCount(0);
  const text = await bodyText(page);
  expect(text).not.toMatch(/change log/i);
  expect(text).not.toMatch(/not site-level|plumbing/i);
  await expect(page.locator('.sb-note')).toHaveCount(0);
  await expectNoGlossaryOrTheme(page, 'portfolio');
  await expectFollowsSystem(page, () => app.open(), 'portfolio');

  await app.openStudy(study.StudyID);
  await expectNoGlossaryOrTheme(page, 'study');
  await expectFollowsSystem(page, () => app.openStudy(study.StudyID), 'study');
});

test('35.02: the study report has no Randomize or play button, no STANDARD / CUSTOM badge on cards or in the Charts panel, no metadata line and no comparison line (#35)', async ({ app, page }) => {
  for (const id of [study.StudyID, 'STUDY006']) {
    await app.openStudy(id, undefined, `#${CHARTS}`);
    await expect(page.getByRole('button', { name: /randomi[sz]e/i }), `${id}: Randomize`).toHaveCount(0);
    await expect(page.getByRole('button', { name: /play|pause/i }), `${id}: play`).toHaveCount(0);
    await expect(page.locator('[data-randomize-views], [data-play], .kind'), `${id}: old markup`).toHaveCount(0);
    expect(await page.locator('header.app').innerText(), `${id}: metadata line`).not.toMatch(/metrics|exported/i);
    // The page shows the latest snapshot only (#48).
    const text = await page.locator('.study-page').innerText();
    expect(text, `${id}: comparison line`).not.toMatch(/this study|^portfolio /im);
    expect(text, `${id}: badge`).not.toMatch(/^(standard|custom)$/im);

    await page.locator(`button[data-detail-metric="${KRI}"]`).click();
    const panel = page.locator('.detail');
    await expect(panel, `${id}: Charts panel`).toBeVisible();
    expect(await panel.innerText(), `${id}: Charts panel badge`).not.toMatch(/^(standard|custom)$/im);
    await page.locator(`button[data-detail-metric="${KRI}"]`).click();
    await expect(panel).toHaveCount(0);
  }
});

test('35.04: both reports without the removed features, for visual comparison with this issue\'s Scope (#35)', async ({ app, page, evidence }) => {
  await app.open();
  await evidence.shot(page, 'portfolio');
  await app.openStudy(study.StudyID, undefined, `#${CHARTS}`);
  await page.locator(`button[data-detail-metric="${KRI}"]`).click();
  await expect(page.locator('.detail')).toBeVisible();
  await evidence.shot(page, 'study, Charts panel open');
});

const FLAGGED = 'STUDY006';

/**
 * Each card of the grid in order, with the widgets it holds and how many elements each widget's body has.
 * @param {Page} page
 */
const panelWidgets = (page) =>
  page.locator('.tiles.cards > *').evaluateAll((els) =>
    els.map((el) => ({
      panel: el.getAttribute('data-panel'),
      widgets: [...el.querySelectorAll('.panel-part')].map((part) => part.getAttribute('data-card')),
      drawn: [...el.querySelectorAll('.panel-part')].map((part) => part.querySelector(':scope > .part-body')?.children.length ?? 0),
      bodies: el.querySelectorAll('.part-body').length,
    })),
  );

test('35.05: no study card has a view pager or an "i" icon, and each panel shows only the widgets its configuration lists, each once; there is no All tiles menu and no Group by category control, and no other widget has a card (#35)', async ({ app, page }) => {
  const row = (/** @type {(typeof TRACKER_CARDS)[number]} */ c) => [c.id, '', portfolio.metrics.find((/** @type {any} */ x) => x.ID === c.metric).MetricID];
  const listed = TRACKER_CARDS.map(row);
  const byDefault = DEFAULT_CARDS.map(row);
  for (const id of [study.StudyID, FLAGGED]) {
    await app.openStudy(id, undefined, SEPARATE);
    expect(await shownCards(page), `${id}: the configuration's widgets only, each once`).toEqual(listed);
    await expect(page.locator('.vbtn, .view-name, [data-view-step], select[data-all-views], input[data-group-cat], .info'), `${id}: pager, menu, grouping or icon`).toHaveCount(0);
    await expect(page.getByRole('img', { name: /definition/i }), `${id}: "i" icon`).toHaveCount(0);
    expect(await page.locator('.study-page').innerText(), `${id}: their labels`).not.toMatch(/all tiles|group by category/i);
    expect(await page.locator('.cards').innerText(), `${id}: a pager's labels`).not.toMatch(/\b\d+\/\d+\b|^(details|trend over time|outlier sites|flag distribution|breakdowns|report link)$/im);
    for (const c of await panelWidgets(page)) {
      expect(c.widgets.length, `${id}: ${c.panel} holds a listed widget`).toBeGreaterThan(0);
      expect([c.bodies, c.drawn], `${id}: ${c.panel} shows one widget per part`).toEqual([c.widgets.length, c.widgets.map(() => 1)]);
    }

    // By default each panel holds the widgets its configuration lists, in order, but for the premature death
    // breakdowns the Admin panel shows (#46), and there is no other card.
    await page.goto('about:blank');
    await app.openStudy(id);
    await expect(page.locator('.card.panel.category'), `${id}: panels with several metrics`).not.toHaveCount(0);
    expect(await shownCards(page), `${id}, default: the configuration's widgets only, each once`).toEqual(byDefault);
    expect(await panelWidgets(page), `${id}: each panel's widgets, one per part`).toEqual(
      DEFAULT_PANELS.map((p) => {
        const widgets = DEFAULT_CARDS.filter((c) => c.panel === p.id).map((c) => c.id);
        return { panel: p.id, widgets, drawn: widgets.map(() => 1), bodies: widgets.length };
      }),
    );
  }
});

test('35.06: clicking a site in a chart highlights nothing: no site chip, and no chart, flag view or Charts panel changes (#35)', async ({ app, page }) => {
  // Each click is compared with a fresh copy of the whole page and every chart, which takes over 20 s under a full run.
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    /** @type {any[]} */
    const made = [];
    /** @type {any} */
    let api;
    Object.defineProperty(window, 'gsmViz', {
      configurable: true,
      get: () => api,
      set(value) {
        const charts = value.default;
        for (const [name, make] of Object.entries(charts)) {
          if (typeof make !== 'function') continue;
          charts[name] = (/** @type {any[]} */ ...args) => {
            const chart = make(...args);
            if (chart) made.push(chart);
            return chart;
          };
        }
        api = value;
      },
    });
    /** @type {any} */ (window).__charts = made;
  });
  await app.openStudy(FLAGGED, undefined, `#${CHARTS}`);
  // gsm.viz sets its canvas's cursor as the pointer passes over marks; that hover cue is not a selection.
  const state = () =>
    page.evaluate(() => ({
      html: /** @type {HTMLElement} */ (document.querySelector('.study-page')).outerHTML.replace(/ cursor: \w+;/g, ''),
      canvas: [...document.querySelectorAll('canvas')].map((c) => c.toDataURL()),
    }));
  /** Moves the pointer away and waits until the page and its charts stop changing. */
  const settle = async () => {
    await page.mouse.move(0, 0);
    let last = JSON.stringify(await state());
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(200);
      const now = JSON.stringify(await state());
      if (now === last) return JSON.parse(now);
      last = now;
    }
    throw new Error('the page kept changing');
  };

  // A click must change nothing beyond what hovering the same point does: gsm.viz keeps some charts' hover state after
  // the pointer leaves.
  /**
   * @param {import('@playwright/test').Locator} target What the click must land on.
   * @param {{ x: number, y: number } | undefined} at A point inside it, or its centre.
   * @param {string} what
   */
  const clickChangesNothing = async (target, at, what) => {
    await target.hover({ position: at });
    await page.waitForTimeout(300);
    const hovered = await settle();
    await target.click({ position: at });
    await page.waitForTimeout(300);
    expect(await settle(), what).toEqual(hovered);
  };

  await page.locator(`button[data-detail-metric="${KRI}"]`).click();
  for (const tab of ['Bar chart', 'Scatter plot', 'Over time']) {
    await page.locator('.detail').getByRole('tab', { name: tab }).click();
    const canvas = page.locator('.detail .viz canvas');
    await expect(canvas, tab).toBeVisible();
    await settle();
    const marks = await page.evaluate(() => {
      const chart = /** @type {any} */ (window).__charts.at(-1);
      /** @type {Array<[number, number]>} */
      const out = [];
      chart.data.datasets.forEach((/** @type {any} */ _, /** @type {number} */ i) => {
        for (const el of chart.getDatasetMeta(i).data.slice(0, 2)) if (Number.isFinite(el.x) && Number.isFinite(el.y)) out.push([el.x, el.y]);
      });
      return out.slice(0, 4);
    });
    expect(marks.length, `${tab}: marks to click`).toBeGreaterThan(0);
    for (const [x, y] of marks) await clickChangesNothing(canvas, { x, y }, `${tab}: the mark at ${Math.round(x)}, ${Math.round(y)}`);
  }
  await expect(page.locator('.sitechip, [data-clear-site], .is-sel, .is-dim')).toHaveCount(0);
});

test('35.07: no breakdown has a Charts button or panel of its own, with Charts on or off, and with Charts on each metric with a flag-status widget has its Charts drill-in (#35)', async ({ app, page }) => {
  const flagStatus = TRACKER_CARDS.filter((c) => c.kind === 'kri');
  /** @type {Array<{ MetricID: string, Metric: string }>} */
  const metrics = flagStatus.map((c) => portfolio.metrics.find((/** @type {any} */ m) => m.ID === c.metric));
  const inParts = page.locator('.panel-part, .panel-block');
  await app.openStudy(study.StudyID);
  await expect(page.locator('.panel-part:not(.kri)'), 'every breakdown and table').toHaveCount(DEFAULT_CARDS.length - flagStatus.length);
  await expect(page.locator('[data-detail-metric], .detail'), 'Charts off, the default: no Charts button or panel').toHaveCount(0);
  await expect(page.locator('.study-page').getByRole('button', { name: /charts/i }), 'Charts off: no button named for charts').toHaveCount(0);
  await page.goto('about:blank');
  await app.openStudy(study.StudyID, undefined, `#${CHARTS}`);
  const toggles = await page.locator('.card.panel > .tile-foot [data-detail-metric]').evaluateAll((els) => els.map((b) => b.getAttribute('data-detail-metric')).sort());
  expect(toggles, 'Charts on: a Charts toggle per metric with a flag-status widget, in its panel\'s footer').toEqual(metrics.map((m) => m.MetricID).sort());
  await expect(page.locator('[data-detail-metric]'), 'Charts on: no other toggle').toHaveCount(metrics.length);
  await expect(inParts.locator('[data-detail-metric]'), 'Charts on: none in a widget or a metric\'s block').toHaveCount(0);
  await expect(inParts.getByRole('button', { name: /charts/i })).toHaveCount(0);

  // With each widget of two panels on its own card, a breakdown's or table's card has no Charts button.
  await page.goto('about:blank');
  await app.openStudy(study.StudyID, undefined, `${SEPARATE}&${CHARTS}`);
  const alone = page.locator('.card.panel:not(:has(.panel-part.kri))');
  const flagged = new Set(flagStatus.map((c) => c.metric));
  const without = TRACKER_CARDS.filter((c) => !flagged.has(c.metric));
  const apart = without.filter((c) => ['premature-deaths', 'eligibility'].includes(c.panel));
  const others = new Set(without.filter((c) => !apart.includes(c)).map((c) => c.metric));
  expect(await alone.count(), 'each premature-death and eligibility widget alone, and each other metric without flag status on its own panel').toBe(apart.length + others.size);
  await expect(alone.locator('.panel-part:not(.kri)')).toHaveCount(without.length);
  await expect(alone.locator('button[data-detail-metric]')).toHaveCount(0);
  await expect(alone.getByRole('button', { name: /charts/i })).toHaveCount(0);
  await expect(inParts.locator('[data-detail-metric]')).toHaveCount(0);
  const kri = page.locator('.card.panel:has(.panel-part.kri)');
  const count = await kri.count();
  expect(count).toBe(metrics.length);
  await expect(kri.getByRole('button', { name: /charts/i })).toHaveCount(count);
  for (const i of [0, count - 1]) {
    const widget = kri.nth(i);
    const charts = widget.getByRole('button', { name: /charts/i });
    const of = await charts.getAttribute('data-detail-metric');
    expect(of, 'the toggle is its panel\'s metric\'s').toBe(await widget.locator('.panel-part.kri').getAttribute('data-metric-id'));
    await charts.click();
    await expect(page.locator('.detail')).toBeVisible();
    await expect(page.locator('.detail .detail-title')).toHaveText(/** @type {string} */ (metrics.find((m) => m.MetricID === of)?.Metric));
    await charts.click();
    await expect(page.locator('.detail')).toHaveCount(0);
  }
});

test('35.08: the portfolio\'s Metrics section has no All / None or per-category all / none controls, and each metric\'s checkbox still hides and shows it (#35)', async ({ app, page }) => {
  await app.open();
  const controls = page.locator('#header-controls');
  await page.locator('#header-controls [data-open="config"]').click();
  await expect(controls.getByRole('button', { name: /^(all|none)$/i })).toHaveCount(0);
  await expect(controls.locator('[data-metrics-all], [data-group-metrics]')).toHaveCount(0);
  await chooseView(page, 'detailed');
  const box = control(page, 'input[data-metric="Analysis_kri0012"]');
  const column = page.locator('.portfolio-table th[data-sort="Analysis_kri0012"]');
  await expect(column).toHaveCount(1);
  await box.uncheck();
  await expect(column).toHaveCount(0);
  await box.check();
  await expect(column).toHaveCount(1);
});

test('35.10: the portfolio has no Distribution view, view tabs or hint, or category folding; an address\'s retired settings are ignored and removed, and its supported ones keep their effect (#35)', async ({ app, page }) => {
  const settled = async () => {
    await page.evaluate(() => /** @type {HTMLElement | null} */ (document.activeElement)?.blur());
    await page.mouse.move(0, 0);
  };
  await app.open();
  await settled();
  const fresh = await capturePortfolio(page, 'fresh load');
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /distribution|fold|open .* for full values/i })).toHaveCount(0);
  await expect(page.locator('.view-switch, .portfolio-dist, [data-view], [data-fold], [data-dfold], button.fold, [data-seg="density"]')).toHaveCount(0);
  expect(await bodyText(page)).not.toMatch(/distribution|click a band|each dot|row density|\broomy\b|\bcondensed\b/i);

  const tiles = await page.locator('table.po .otile').count();
  for (const band of await page.locator('thead th.bandh').all()) {
    const name = await band.innerText();
    await band.click({ position: { x: 4, y: 4 } });
    expect(new URL(page.url()).hash, `clicking ${name}`).toBe('');
    expect(await page.locator('table.po .otile').count(), `clicking ${name}`).toBe(tiles);
  }
  await settled();
  expect((await capturePortfolio(page, 'fresh load')).text, 'clicking the band headers').toBe(fresh.text);

  for (const old of ['#view=distribution&dfold=Disposition', '#view=mixed&open=Disposition&open=Safety', '#open=all', '#density=condensed']) {
    await page.goto('about:blank');
    await app.open(old);
    await settled();
    expect(new URL(page.url()).hash, old).toBe('');
    expect((await capturePortfolio(page, 'fresh load')).text, old).toBe(fresh.text);
  }

  // A supported setting beside retired ones keeps its effect.
  await page.goto('about:blank');
  await app.open('#view=custom&heatmap=rate');
  await settled();
  const supported = await capturePortfolio(page, 'supported settings');
  await page.goto('about:blank');
  await app.open('#view=custom&density=condensed&open=Disposition&dfold=Safety&heatmap=rate');
  await settled();
  expect(new URL(page.url()).hash, 'supported settings beside retired ones').toBe('#view=custom&heatmap=rate');
  expect((await capturePortfolio(page, 'supported settings')).text, 'supported settings beside retired ones').toBe(supported.text);
});

test('35.11: the portfolio has no study highlight: no Highlight study control and no marked row, clicking a study row outside its links changes nothing, and an address\'s study parameter is ignored and removed (#35)', async ({ app, page }) => {
  await app.open();
  const controls = page.locator('#header-controls');
  await controls.locator('[data-open="config"]').click();
  await expect(controls.locator('select[data-highlight]')).toHaveCount(0);
  expect(await controls.innerText(), 'the header controls, Config open').not.toMatch(/highlight/i);
  await closeControls(page);
  // No instruction to highlight is left anywhere: the page's text, native titles and hover tips, collapsed and expanded.
  for (const view of ['overview', 'details']) {
    await chooseView(page, view === 'details' ? 'detailed' : 'compact');
    const cues = await page.evaluate(() => [
      document.body.innerText,
      ...[...document.querySelectorAll('[title], [data-tip]')].flatMap((el) => [el.getAttribute('title') ?? '', el.getAttribute('data-tip') ?? '']),
    ].filter((t) => /highlight/i.test(t)));
    expect(cues, `${view}: highlight instructions`).toEqual([]);
  }
  // Back to the view a fresh load opens on, which the address doesn't hold.
  await control(page, '[data-reset]').click();
  await closeControls(page);
  const fresh = await capturePortfolio(page, 'fresh load');

  for (const { StudyID } of studies.slice(0, 3)) {
    const row = page.locator(`.portfolio-table tr.study[data-hl="${StudyID}"]`);
    const name = row.locator('td.grp');
    const box = /** @type {{ width: number, height: number }} */ (await name.boundingBox());
    for (const [what, click] of /** @type {Array<[string, () => Promise<void>]>} */ ([
      ['the name cell outside its link', () => name.click({ position: { x: box.width - 3, y: box.height / 2 } })],
      ['a population cell', () => row.locator('td.pop').first().click()],
    ])) {
      await click();
      await page.mouse.move(0, 0);
      expect(new URL(page.url()).hash, `${StudyID}, ${what}: the address`).toBe('');
      await expect(page.locator('.portfolio-table tr.sel'), `${StudyID}, ${what}: a marked row`).toHaveCount(0);
      expect((await capturePortfolio(page, 'fresh load')).text, `${StudyID}, ${what}: the page`).toBe(fresh.text);
    }
  }

  for (const [hash, kept] of [[`#study=${studies[0].StudyID}`, ''], [`#study=${studies[0].StudyID}&heatmap=rate`, '#heatmap=rate']]) {
    await page.goto('about:blank');
    await app.open(hash);
    await page.mouse.move(0, 0);
    expect(new URL(page.url()).hash, hash).toBe(kept);
    await expect(page.locator('.portfolio-table tr.sel'), `${hash}: a marked row`).toHaveCount(0);
    if (!kept) expect((await capturePortfolio(page, 'fresh load')).text, hash).toBe(fresh.text);
  }
});

test('35.12: no portfolio cell or tile links to a detailed report, on study, group or total rows, in Details and Overview, ungrouped and grouped, even when its metric has a report link; a study\'s name still links to its report (#35)', async ({ app, page }) => {
  await app.open('', {
    portfolio: (p) => {
      p.reportBase = 'https://reports.example.org/';
      for (const m of p.metrics) m.ReportLink = `kri/${m.MetricID}/{StudyID}.html`;
    },
  });
  let opened = 0;
  page.context().on('page', () => opened++);
  const phases = [...new Set(studies.map((s) => /** @type {any} */ (s).params.phase))].sort();
  for (const group of ['none', 'phase']) {
    await control(page, 'select[data-groupby]').selectOption(group);
    if (group === 'phase') await openOnly(page, phases[0]);
    for (const view of ['details', 'overview']) {
      await chooseView(page, view === 'details' ? 'detailed' : 'compact');
      const what = `${view}, ${group === 'none' ? 'ungrouped' : 'grouped'}`;
      const rows = await page.locator('.portfolio-table tbody tr').evaluateAll((trs) =>
        trs.map((tr) => ({
          kind: tr.classList.contains('total') ? 'total' : tr.hasAttribute('data-bucket') ? 'group' : 'study',
          id: tr.getAttribute('data-hl'),
          links: [...tr.querySelectorAll('td:not(.grp) a, td:not(.grp) [href]')].map((a) => a.outerHTML.slice(0, 80)),
          name: /** @type {HTMLAnchorElement | null} */ (tr.querySelector('td.grp a[data-study]'))?.href ?? null,
        })),
      );
      expect(new Set(rows.map((r) => r.kind)), `${what}: the row kinds`).toEqual(new Set(group === 'none' ? ['total', 'study'] : ['total', 'group', 'study']));
      expect(rows.filter((r) => r.links.length), `${what}: linked cells or tiles`).toEqual([]);
      for (const r of rows.filter((r) => r.kind === 'study')) expect(new URL(/** @type {string} */ (r.name)).pathname, `${what}: ${r.id}'s name`).toMatch(new RegExp(`/${r.id}\\.html$`));
      const url = page.url();
      const study = page.locator('.portfolio-table tr.study').first();
      await study.locator(view === 'details' ? 'td:not(.grp):not(.pop):not(.status-col):not(.nstud)' : '.otile').first().click();
      expect(page.url(), `${what}: clicking a metric's value`).toBe(url);
    }
  }
  expect(opened, 'tabs opened').toBe(0);
});
