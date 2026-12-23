// @ts-check
// #62: the Distribution row under the Portfolio total, the outliers it finds and how their cells show them.
import { expect, offered, readData, shownLabel, test } from './fixtures/app.js';
import { chooseAdmin, chooseView, closeControls, control } from './fixtures/controls.js';
import { contrastFailures } from './fixtures/contrast.js';
import { capturePortfolio } from './fixtures/baseline.js';
import { countText, displayed, pooled } from '../test/qual/pooling.js';
import { COLUMN_6204, columnFences } from '../test/qual/outliers.js';
/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
/** @type {import('../test/qual/pooling.js').StudyEntry[]} */
const studies = portfolio.studies;
const metrics = /** @type {any[]} */ (offered(portfolio.metrics.filter((/** @type {any} */ m) => m.Active !== false && m.GroupLevel === 'Site')));
const byAbbr = new Map(metrics.map((m) => [m.Abbreviation, m]));
const TABLE = '.portfolio-table table.po';
const scale = (/** @type {any} */ m) => (m.Display === 'per_28d' ? 28 : 100);
const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 1e-6;

/** @param {Page} page */
const address = (page) => new URLSearchParams(new URL(page.url()).hash.slice(1));

/**
 * Every plot in the row: its metric, size, line, summary shapes' values and marks.
 * @param {Page} page
 */
const plots = (page) =>
  page.locator(`${TABLE} tr.distrow svg.dist`).evaluateAll((svgs) =>
    svgs.map((svg) => {
      const num = (/** @type {Element | null} */ el, /** @type {string} */ attr) => (el?.hasAttribute(attr) ? Number(el.getAttribute(attr)) : null);
      const box = svg.querySelector('.box, .iqr');
      return {
        metric: svg.getAttribute('data-metric'),
        width: Number(svg.getAttribute('width')),
        height: Number(svg.getAttribute('height')),
        label: svg.getAttribute('aria-label'),
        line: num(svg.querySelector('.pl'), 'data-value'),
        q1: num(box, 'data-from'),
        q3: num(box, 'data-to'),
        median: num(svg.querySelector('.med'), 'data-value'),
        caps: [...svg.querySelectorAll('.cap')].map((c) => Number(c.getAttribute('data-value'))),
        geometry: {
          caps: [...svg.querySelectorAll('.cap')].map((c) => Number(c.getAttribute('x1'))),
          box: box ? [Number(box.getAttribute('x')), Number(box.getAttribute('x')) + Number(box.getAttribute('width'))] : null,
          median: Number(svg.querySelector('.med')?.getAttribute('x1')),
        },
        dots: [...svg.querySelectorAll('circle.mk')].map((c) => ({ study: c.getAttribute('data-study'), x: Number(c.getAttribute('cx')), cls: c.getAttribute('class') })),
        ghosts: [...svg.querySelectorAll('circle.gh')].map((c) => c.getAttribute('data-study')),
      };
    }),
  );

/**
 * Each study cell's or tile's outlier colour and ▲▼, by metric: [StudyID, 'oh' | 'ol' | '', glyph text].
 * @param {Page} page
 */
const cellMarks = (page) =>
  page.locator(TABLE).evaluate((table) => {
    const compact = table.getAttribute('data-cells') === 'compact';
    const order = compact
      ? [...table.querySelectorAll('thead th.bandh[data-band] .tlab')].map((l) => l.getAttribute('data-abbr'))
      : [...table.querySelectorAll('thead tr.cols th.metric[data-sort]')].map((th) => th.getAttribute('data-abbr'));
    /** @type {Record<string, Array<[string, string, string]>>} */
    const out = {};
    for (const tr of table.querySelectorAll('tbody tr.study')) {
      const cells = [...tr.querySelectorAll(compact ? 'td.cat .otile' : 'td.metric')];
      cells.forEach((cell, i) => {
        const side = cell.classList.contains('oh') ? 'oh' : cell.classList.contains('ol') ? 'ol' : '';
        const glyph = cell.querySelector('.glyph') ? (cell.querySelector('.sr-only')?.textContent ?? '?').trim() : '';
        (out[/** @type {string} */ (order[i])] ??= []).push([/** @type {string} */ (tr.getAttribute('data-hl')), side, glyph]);
      });
    }
    return out;
  });

/** The independent outliers of a column, as [StudyID, side] pairs. @param {any[]} list @param {string} metricId @param {string | null} [asOf] */
const expectedSides = (list, metricId, asOf = null) => {
  const f = columnFences(readData, list, metricId, asOf);
  return [...f.above.map((id) => [id, 'oh']), ...f.below.map((id) => [id, 'ol'])].sort();
};

test('62.01: with the row shown, in Detailed, Custom and Compact, a row labelled DISTRIBUTION sits directly below the Portfolio total, with one 24px plot per visible metric column, Medium being the default Size, or per tile in Compact, and none under the population columns; the header keeps its height, and Row: Hidden removes the row (#62)', async ({ app, page }) => {
  await app.open();
  for (const view of /** @type {const} */ (['detailed', 'custom', 'compact'])) {
    await chooseView(page, view);
    const row = await page.locator(TABLE).evaluate((table) => {
      const tr = /** @type {HTMLTableRowElement} */ (table.querySelector('tbody tr.distrow'));
      return {
        after: tr.previousElementSibling?.classList.contains('total'),
        label: /** @type {HTMLElement} */ (tr.querySelector('td.grp')).innerText,
        height: tr.getBoundingClientRect().height,
        popPlots: tr.querySelectorAll('td.pop svg').length,
        popText: [...tr.querySelectorAll('td.pop')].map((td) => td.textContent).join(''),
        tile: parseFloat(getComputedStyle(table).getPropertyValue('--tile')),
        head: /** @type {HTMLElement} */ (/** @type {HTMLTableElement} */ (table).tHead).getBoundingClientRect().height,
      };
    });
    expect([row.after, row.label], view).toEqual([true, 'DISTRIBUTION']);
    expect(Math.abs(row.height - 33), `${view}: the row adds about 33px, ${row.height}`).toBeLessThanOrEqual(1);
    expect([row.popPlots, row.popText], `${view}: nothing under the population columns`).toEqual([0, '']);
    const seen = await plots(page);
    expect(seen.map((p) => p.metric), `${view}: a plot per visible metric`).toEqual(expect.arrayContaining(metrics.map((m) => m.MetricID)));
    expect(seen, view).toHaveLength(metrics.length);
    const width = view === 'compact' ? row.tile : 60;
    expect(seen.every((p) => p.height === 24 && p.width === width), `${view}: each plot 24px high and ${width}px wide`).toBe(true);
    if (view === 'compact') {
      const inTiles = await page.locator(`${TABLE} tr.distrow td.cat .dtile svg.dist`).count();
      expect(inTiles, 'Compact: each plot in its tile\'s place').toBe(metrics.length);
    }
    await control(page, 'button[data-dist="hidden"]').click();
    await expect(page.locator(`${TABLE} tr.distrow`), `${view}: Row Hidden`).toHaveCount(0);
    const head = await page.locator(`${TABLE} thead`).evaluate((h) => h.getBoundingClientRect().height);
    expect(head, `${view}: the header's height, row shown or hidden`).toBe(row.head);
    await control(page, 'button[data-dist="shown"]').click();
  }
  await page.locator('#header-controls [data-open="config"]').click();
  await expect(page.locator('#header-controls select[data-dtype]'), 'Type is enabled while the row shows').toBeEnabled();
  await page.locator('#header-controls button[data-dist="hidden"]').click();
  await expect(page.locator('#header-controls select[data-dtype]'), 'and disabled while it is hidden').toBeDisabled();
  await closeControls(page);
});

test('62.16: hovering or focusing the Distribution row\'s title shows what the row draws, in the chosen Type\'s own words, and the outlier rule, at 12px or more, and the title carries it as its accessible description (#62)', async ({ app, page }) => {
  await app.open('#view=detailed');
  const title = page.locator(`${TABLE} tr.distrow td.grp`);
  const tip = page.locator('#gsm-tooltip');
  /** @type {string[]} */
  const texts = [];
  for (const [type, name, explains] of /** @type {const} */ ([
    ['box', 'Boxplot + outliers', 'box = middle half (Q1–Q3), grey tick = median, whiskers to the most extreme studies inside the fences, dots = outliers; line = portfolio'],
    ['beeswarm', 'Beeswarm', 'a dot per study, dodged either side of a centre line where values are close; line = portfolio'],
    ['strip', 'Strip + IQR', 'a dot per study on one line; shaded = middle half (Q1–Q3), grey tick = median; line = portfolio'],
  ])) {
    await control(page, 'select[data-dtype]').selectOption(type);
    await closeControls(page);
    await title.hover();
    await expect(tip, `${type}: on hover`).toBeVisible();
    const text = (await tip.textContent()) ?? '';
    expect(text.startsWith(`Each metric's spread across the studies the table shows, as ${name}: ${explains}.`), `${type}: its own explanation: ${text}`).toBe(true);
    texts.push(text);
    expect(text, `${type}: the outlier rule`).toContain('Outliers: studies beyond 1.5 × IQR');
    expect(Number.parseFloat(await tip.evaluate((t) => getComputedStyle(t).fontSize)), `${type}: 12px or more`).toBeGreaterThanOrEqual(12);
    await page.mouse.move(0, 0);
    await expect(tip, `${type}: gone when the pointer leaves`).toBeHidden();
    await title.focus();
    await expect(tip, `${type}: on keyboard focus`).toBeVisible();
    expect(await tip.textContent(), `${type}: the same on focus`).toBe(text);
    await expect(title, `${type}: the title's accessible description`).toHaveAccessibleDescription(text);
    await title.blur();
  }
  expect(new Set(texts).size, 'each Type explained in its own words').toBe(3);
});

test('62.15: Size Medium and Large draw every plot 24px and 36px high, of each type, in Detailed, Custom and Compact, at Small\'s widths, a box plot\'s dots 1.5 and 2 times Small\'s and Beeswarm\'s and Strip\'s at Small\'s; more than 9px above or below every mark a pointer shows the plot\'s summary and a click selects nothing; the column headings, Portfolio total and Distribution row still stay at the frame\'s top; Size is disabled while the row is hidden, and its three choices show in full in Config\'s popover and side panel (#62)', async ({ app, page }) => {
  await app.open();
  const radii = () => page.locator(`${TABLE} tr.distrow svg.dist circle`).evaluateAll((cs) => [...new Set(cs.map((c) => c.getAttribute('r')))].sort());
  const rowHeight = () => page.locator(`${TABLE} tr.distrow`).evaluate((tr) => tr.getBoundingClientRect().height);
  for (const view of /** @type {const} */ (['detailed', 'custom', 'compact'])) {
    await chooseView(page, view);
    for (const type of ['box', 'beeswarm', 'strip']) {
      await control(page, 'select[data-dtype]').selectOption(type);
      await control(page, 'button[data-dsize="small"]').click();
      const small = { widths: (await plots(page)).map((p) => p.width), radii: await radii() };
      for (const [size, height] of /** @type {const} */ ([['medium', 24], ['large', 36]])) {
        await control(page, `button[data-dsize="${size}"]`).click();
        const seen = await plots(page);
        const at = `${view}, ${type}, ${size}`;
        expect(seen.every((p) => p.height === height), `${at}: each plot ${height}px high`).toBe(true);
        expect(seen.map((p) => p.width), `${at}: Small's widths`).toEqual(small.widths);
        // A box plot scales with its row (by 1.5 at Medium, 2 at Large); Beeswarm and Strip keep Small's dots.
        const k = type === 'box' ? (size === 'medium' ? 1.5 : 2) : 1;
        const scaled = (await radii()).map(Number);
        expect(scaled.length === small.radii.length && scaled.every((r, i) => Math.abs(r - Number(small.radii[i]) * k) <= 0.06), `${at}: Small's mark sizes, times ${k}: ${scaled}`).toBe(true);
        if (type === 'box') {
          const strokes = await page.locator(`${TABLE} tr.distrow svg.dist`).first().evaluate((svg) => ['.box', '.wh', '.med'].map((c) => Number.parseFloat(getComputedStyle(/** @type {Element} */ (svg.querySelector(c))).strokeWidth)));
          expect(strokes, `${at}: box, whisker and median strokes times ${k}`).toEqual([k, k, 1.5 * k]);
          // Every dot, hidden hover dots and the leftmost study's at its plot's edge included, stays inside its own plot
          // with the largest stroke a dot takes (1.3px, selected): Compact's plots are 2px apart.
          const spill = await page.locator(`${TABLE} tr.distrow svg.dist`).evaluateAll((svgs) =>
            svgs.flatMap((svg) => {
              const W = Number(svg.getAttribute('width'));
              return [...svg.querySelectorAll('circle')]
                .filter((c) => Number(c.getAttribute('cx')) - Number(c.getAttribute('r')) - 0.65 < 0 || Number(c.getAttribute('cx')) + Number(c.getAttribute('r')) + 0.65 > W)
                .map((c) => `${svg.getAttribute('data-metric')}: ${c.getAttribute('data-study')}`);
            }),
          );
          expect(spill, `${at}: every dot inside its own plot`).toEqual([]);
        }
        expect(Math.abs((await rowHeight()) - (height + 9)), `${at}: the row grows with its plots`).toBeLessThanOrEqual(1);
      }
    }
  }
  await chooseView(page, 'detailed');
  await control(page, 'select[data-dtype]').selectOption('box');
  const plot = page.locator(`${TABLE} svg.dist`).first();
  const centre = await plot.evaluate((svg) => {
    const c = /** @type {SVGGraphicsElement} */ (svg.querySelector('[data-study]')).getBBox();
    return { x: c.x + c.width / 2, y: c.y + c.height / 2 };
  });
  expect(centre.y, 'Large: a boxplot\'s marks on its centre line').toBeCloseTo(18, 3);
  const tip = page.locator('#gsm-tooltip');
  const label = String(await plot.getAttribute('aria-label'));
  for (const [dy, what] of /** @type {const} */ ([[-12, 'above'], [12, 'below']])) {
    const position = { x: centre.x, y: centre.y + dy - Math.sign(dy) * 0.5 };
    await plot.hover({ position, force: true });
    await expect(tip, `12px ${what} the marks: the plot's summary`).toHaveText(label);
    await plot.click({ position, force: true });
    expect((await highlightShown(page)).rows, `a click 12px ${what} the marks selects nothing`).toEqual([]);
  }
  const position = { x: centre.x, y: centre.y - 8 };
  await plot.hover({ position, force: true });
  await expect(tip, '8px above a mark: its study').not.toHaveText(label);
  await plot.click({ position, force: true });
  expect((await highlightShown(page)).rows, 'and a click there selects it').toHaveLength(1);
  const stuck = await page.evaluate(() => {
    const frame = /** @type {HTMLElement} */ (document.querySelector('.portfolio-table .tblwrap'));
    frame.scrollTop = frame.scrollHeight;
    const box = frame.getBoundingClientRect();
    const rect = (/** @type {string} */ s) => /** @type {Element} */ (document.querySelector(`.portfolio-table table.po ${s}`)).getBoundingClientRect();
    const [head, total, dist] = [rect('thead th.grp'), rect('tr.total td.grp'), rect('tr.distrow td.grp')];
    const shows = document.elementFromPoint(box.left + 30, (dist.top + dist.bottom) / 2)?.closest('tr')?.className;
    return { scrolled: frame.scrollTop > 0, top: box.top + frame.clientTop, head: [head.top, head.bottom], total: [total.top, total.bottom], dist: [dist.top, dist.bottom], shows };
  });
  expect(stuck.scrolled, 'Large: the frame scrolls').toBe(true);
  expect(Math.abs(stuck.head[0] - stuck.top), 'the headings at the frame\'s top').toBeLessThanOrEqual(1);
  expect(Math.abs(stuck.total[0] - stuck.head[1]) + Math.abs(stuck.dist[0] - stuck.total[1]), 'the Portfolio total and the row beneath them').toBeLessThanOrEqual(2);
  expect(stuck.dist[1] - stuck.dist[0], 'the stuck row at its Large height').toBeGreaterThanOrEqual(44);
  expect(stuck.shows, 'the row shows over the study rows').toBe('distrow');
  await page.locator('#header-controls [data-open="config"]').click();
  const sizes = page.locator('#header-controls button[data-dsize]');
  await expect(sizes).toHaveCount(3);
  for (const button of await sizes.all()) await expect(button, 'Size is enabled while the row shows').toBeEnabled();
  await page.locator('#header-controls button[data-dist="hidden"]').click();
  for (const button of await sizes.all()) await expect(button, 'and disabled while it is hidden').toBeDisabled();
  await closeControls(page);
  /** Each Size choice whose label is cut, or which lies outside the control or Config. */
  const cut = () =>
    page.evaluate(() => {
      const pop = /** @type {Element} */ (document.querySelector('[data-pop="config"]')).getBoundingClientRect();
      return [...document.querySelectorAll('[data-pop="config"] button[data-dsize]')].flatMap((b) => {
        const [box, seg] = [b.getBoundingClientRect(), /** @type {Element} */ (b.parentElement).getBoundingClientRect()];
        return b.scrollWidth > b.clientWidth || box.right > seg.right + 0.5 || seg.right > pop.right + 0.5 ? [b.textContent] : [];
      });
    });
  for (const panel of ['popover', 'side']) {
    if (panel === 'side') await chooseAdmin(page, 'cfgpanel', 'side');
    for (const width of [1440, 1024, 800, 700, 641, 640, 480, 360]) {
      await page.setViewportSize({ width, height: 800 });
      await page.locator('#header-controls [data-open="config"]').click();
      await page.locator('[data-pop="config"] button[data-dsize]').first().waitFor();
      expect(await cut(), `${panel}, ${width}px: Size's choices in full`).toEqual([]);
      await closeControls(page);
    }
  }
});

test('62.02: each type draws the portfolio line at the Portfolio total\'s value; Boxplot + outliers its box, median, whiskers and outlier dots, each where the independent expectation puts it; Beeswarm and Strip + IQR one dot per plotted study (#62)', async ({ app, page }) => {
  for (const type of ['box', 'beeswarm', 'strip']) {
    await page.goto('about:blank');
    await app.open(`#view=detailed${type === 'box' ? '' : `&dtype=${type}`}`);
    for (const p of await plots(page)) {
      const m = metrics.find((x) => x.MetricID === p.metric);
      const total = pooled(readData, studies, m.MetricID);
      const f = columnFences(readData, studies, m.MetricID);
      expect(near(/** @type {number} */ (p.line), displayed(m, /** @type {number} */ (total.rate))), `${type} ${m.Abbreviation}: the portfolio line, ${p.line}`).toBe(true);
      if (type === 'box') {
        const [q1, q3, med] = [f.q1, f.q3, f.median].map((v) => v * scale(m));
        expect(near(/** @type {number} */ (p.q1), q1) && near(/** @type {number} */ (p.q3), q3) && near(/** @type {number} */ (p.median), med), `${m.Abbreviation}: box and median`).toBe(true);
        expect(p.caps.map((v, i) => near(v, [f.whiskerLow, f.whiskerHigh][i] * scale(m))), `${m.Abbreviation}: whiskers`).toEqual([true, true]);
        expect(p.dots.map((d) => d.study).sort(), `${m.Abbreviation}: a dot per outlier`).toEqual([...f.above, ...f.below].sort());
        const { caps, box, median } = p.geometry;
        const [lo, hi] = /** @type {number[]} */ (box);
        expect(caps[0] <= lo && lo <= median && median <= hi && hi <= caps[1], `${m.Abbreviation}: whisker, box, median, box, whisker, left to right`).toBe(true);
        for (const d of p.dots) expect(f.above.includes(/** @type {string} */ (d.study)) ? d.x > caps[1] : d.x < caps[0], `${m.Abbreviation}: ${d.study} beyond its whisker`).toBe(true);
      } else {
        expect(p.dots.map((d) => d.study).sort(), `${type} ${m.Abbreviation}: a dot per plotted study`).toEqual(f.studies.map((s) => s.id).sort());
      }
    }
  }
});

/** One study a cycle behind every other: the portfolio as of the month before. */
const LAST = readData('summary.json').cycle.SnapshotDate;
const PREV = [...new Set(studies.flatMap((s) => s.snapshots))].sort().filter((d) => d < LAST).at(-1);
const EARLIER = {
  portfolio: (/** @type {any} */ manifest) => {
    for (const s of manifest.studies) s.snapshots = s.snapshots.filter((/** @type {string} */ d) => d !== LAST);
  },
  summary: (/** @type {any} */ summary) => {
    summary.cycle.SnapshotDate = PREV;
    for (const s of summary.studies) s.snapshots = s.snapshots.filter((/** @type {string} */ d) => d !== LAST);
    summary.counts = summary.counts.filter((/** @type {any} */ r) => r.SnapshotDate !== LAST);
  },
};

test('62.03: a study filter or an earlier as-of date changes each plot\'s marks and quartiles to the independent expectation over the studies left; a study with a zero denominator or no data has no mark and no colour (#62)', async ({ app, page }) => {
  const kept = studies.filter((s) => ['STUDY001', 'STUDY002', 'STUDY004', 'STUDY005', 'STUDY007', 'STUDY009', 'STUDY011'].includes(s.StudyID));
  for (const [label, hash, overrides, list, asOf] of /** @type {Array<[string, string, any, any[], string | null]>} */ ([
    ['a study filter', kept.map((s) => `filter.study=${s.StudyID}`).join('&'), undefined, kept, null],
    [`as of ${PREV}`, '', EARLIER, studies, PREV],
  ])) {
    await page.goto('about:blank');
    await app.open(`#view=detailed&dtype=strip&${hash}`, overrides);
    for (const p of await plots(page)) {
      const m = metrics.find((x) => x.MetricID === p.metric);
      const f = columnFences(readData, list, m.MetricID, asOf);
      expect(p.dots.map((d) => d.study).sort(), `${label} ${m.Abbreviation}: marks`).toEqual(f.studies.map((s) => s.id).sort());
      expect(near(/** @type {number} */ (p.q1), f.q1 * scale(m)) && near(/** @type {number} */ (p.q3), f.q3 * scale(m)), `${label} ${m.Abbreviation}: quartiles`).toBe(true);
    }
    const cells = await cellMarks(page);
    for (const m of metrics) {
      const got = cells[m.Abbreviation].filter(([, side]) => side).map(([id, side]) => [id, side]).sort();
      expect(got, `${label} ${m.Abbreviation}: coloured cells`).toEqual(expectedSides(list, m.MetricID, asOf));
    }
  }

  // STUDY005 reports SDSC with a zero denominator, and STUDY009 no SF at all.
  const [sdsc, sf] = [byAbbr.get('SDSC'), byAbbr.get('SF')];
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.goto('about:blank');
  await app.open('#view=detailed&dtype=strip&demph=on', {
    summary: (/** @type {any} */ summary) => {
      for (const r of summary.counts) if (r.StudyID === 'STUDY005' && r.MetricID === sdsc.MetricID) Object.assign(r, { Numerator: 0, Denominator: 0 });
      summary.counts = summary.counts.filter((/** @type {any} */ r) => !(r.StudyID === 'STUDY009' && r.MetricID === sf.MetricID));
    },
  });
  const seen = await plots(page);
  const cells = await cellMarks(page);
  for (const [m, id] of [[sdsc, 'STUDY005'], [sf, 'STUDY009']]) {
    const p = /** @type {any} */ (seen.find((x) => x.metric === m.MetricID));
    expect(p.dots.map((/** @type {any} */ d) => d.study), `${m.Abbreviation}: no mark for ${id}`).not.toContain(id);
    expect(p.dots, `${m.Abbreviation}: the other studies' marks`).toHaveLength(studies.length - 1);
    expect(cells[m.Abbreviation].find(([s]) => s === id), `${m.Abbreviation}: no colour or ▲▼ for ${id}`).toEqual([id, '', '']);
    const others = studies.filter((s) => s.StudyID !== id);
    expect(cells[m.Abbreviation].filter(([, side]) => side).map(([s, side]) => [s, side]).sort(), `${m.Abbreviation}: the outliers among the rest`).toEqual(expectedSides(others, m.MetricID));
  }
});

test('62.04: on the eleven-study column, Q1 7%, median 8.5% and Q3 10.75%, fences 1.375% and 16.375%: only the 22% study is an outlier above and the 1% study below, the eleventh has no mark, the portfolio line is at 9.3% and the whiskers end at 6% and 12% (#62)', async ({ app, page }) => {
  const m = byAbbr.get('SF');
  const column = studies.slice(0, 11);
  const of = new Map(column.map((s, i) => [s.StudyID, COLUMN_6204.studies[i]]));
  const study = (/** @type {string} */ fixtureId) => /** @type {string} */ ([...of].find(([, f]) => f.id === fixtureId)?.[0]);
  const { expected } = COLUMN_6204;
  const overrides = {
    summary: (/** @type {any} */ summary) => {
      for (const r of summary.counts) {
        const f = of.get(r.StudyID);
        if (f && r.MetricID === m.MetricID && r.SnapshotDate === LAST) Object.assign(r, { Numerator: f.numerator, Denominator: f.denominator });
      }
    },
  };
  const hash = `#view=detailed&${column.map((s) => `filter.study=${s.StudyID}`).join('&')}`;
  await app.open(hash, overrides);
  const box = /** @type {any} */ ((await plots(page)).find((p) => p.metric === m.MetricID));
  for (const [got, want, what] of [[box.q1, expected.q1, 'Q1'], [box.median, expected.median, 'median'], [box.q3, expected.q3, 'Q3'], [box.line, expected.portfolio, 'portfolio line'], [box.caps[0], expected.whiskerLow, 'lower whisker'], [box.caps[1], expected.whiskerHigh, 'upper whisker']]) {
    expect(near(got, want), `${what}: ${got}`).toBe(true);
  }
  expect(box.dots.map((/** @type {any} */ d) => [d.study, d.cls]).sort(), 'the outlier dots').toEqual([[study('S01'), 'mk ol'], [study('S10'), 'mk oh']].sort());
  const sides = (await cellMarks(page))[m.Abbreviation].filter(([, side]) => side).map(([id, side]) => [id, side]).sort();
  expect(sides, 'the coloured cells').toEqual([[study('S01'), 'ol'], [study('S10'), 'oh']].sort());
  await page.goto('about:blank');
  await app.open(`${hash}&dtype=strip`, overrides);
  const strip = /** @type {any} */ ((await plots(page)).find((p) => p.metric === m.MetricID));
  expect(strip.dots.map((/** @type {any} */ d) => d.study), 'the eleventh study: no mark').not.toContain(study(expected.unmarked[0]));
  expect(strip.dots, 'ten marks').toHaveLength(10);
});

test('62.05: with outlier colours on, the cells and tiles coloured above and below are exactly the marks coloured in their columns\' plots and the independent outliers, and the legend shows; with them off, no cell is tinted and there\'s no legend (#62)', async ({ app, page }) => {
  for (const view of ['detailed', 'compact']) {
    await page.goto('about:blank');
    await app.open(`#view=${view}&dtype=strip`);
    const seen = await plots(page);
    const cells = await cellMarks(page);
    for (const m of metrics) {
      const want = expectedSides(studies, m.MetricID);
      const p = /** @type {any} */ (seen.find((x) => x.metric === m.MetricID));
      const marked = p.dots.filter((/** @type {any} */ d) => /\bo[hl]\b/.test(d.cls)).map((/** @type {any} */ d) => [d.study, d.cls.match(/\b(o[hl])\b/)[1]]).sort();
      expect(marked, `${view} ${m.Abbreviation}: coloured marks`).toEqual(want);
      expect(cells[m.Abbreviation].filter(([, side]) => side).map(([id, side]) => [id, side]).sort(), `${view} ${m.Abbreviation}: coloured cells`).toEqual(want);
    }
    expect(Object.values(cells).flat().filter(([, side]) => side).length, `${view}: the example data has outliers`).toBeGreaterThan(0);
    await expect(page.locator('.portfolio-table .showing .oleg'), `${view}: the legend`).toHaveText(/outliers\s+above\s+below/);
    await control(page, 'button[data-dout="off"]').click();
    expect(Object.values(await cellMarks(page)).flat().filter(([, side]) => side), `${view}: colours off`).toEqual([]);
    await expect(page.locator(`${TABLE} svg.dist :is(.oh, .ol)`), `${view}: colours off, no coloured mark`).toHaveCount(0);
    await expect(page.locator('.portfolio-table .showing .oleg'), `${view}: colours off, no legend`).toHaveCount(0);
  }
});

test('62.06: with ▲▼ marks on, exactly the outlier cells carry ▲ or ▼ by side, in bold, colours on or off, in Detailed, on Custom\'s rate line and in Compact; Custom with Rate off shows the colour and no ▲▼; with ▲▼ marks off, no cell has them (#62)', async ({ app, page }) => {
  const want = Object.fromEntries(metrics.map((m) => [m.Abbreviation, expectedSides(studies, m.MetricID).map(([id, side]) => [id, side === 'oh' ? 'outlier above' : 'outlier below'])]));
  for (const view of ['detailed', 'custom', 'compact']) {
    for (const dout of ['on', 'off']) {
      await page.goto('about:blank');
      await app.open(`#view=${view}&demph=on&dout=${dout}`);
      const cells = await cellMarks(page);
      for (const m of metrics) {
        expect(cells[m.Abbreviation].filter(([, , glyph]) => glyph).map(([id, , glyph]) => [id, glyph]).sort(), `${view}, colours ${dout}, ${m.Abbreviation}`).toEqual(want[m.Abbreviation]);
      }
      const where = view === 'detailed' ? 'td.metric .cell-main' : view === 'custom' ? 'td.metric .cell-rate' : 'td.cat .otile';
      const glyphs = await page.locator(`${TABLE} tr.study .glyph`).evaluateAll((gs, w) => gs.map((g) => [!!g.closest(w), getComputedStyle(/** @type {Element} */ (g.parentElement)).fontWeight]), where);
      expect(glyphs.every(([inPlace, weight]) => inPlace && Number(weight) >= 700), `${view}: ▲▼ before the value, in bold`).toBe(true);
    }
  }
  await page.goto('about:blank');
  await app.open('#view=custom&demph=on&show=num');
  await expect(page.locator(`${TABLE} tr.study .glyph`), 'Custom, Rate off: no ▲▼').toHaveCount(0);
  expect(Object.values(await cellMarks(page)).flat().filter(([, side]) => side).length, 'Custom, Rate off: the colours stay').toBeGreaterThan(0);
  for (const view of ['detailed', 'custom', 'compact']) {
    await page.goto('about:blank');
    await app.open(`#view=${view}`);
    await expect(page.locator(`${TABLE} .glyph`), `${view}, ▲▼ off`).toHaveCount(0);
  }
});

test('62.06: in Compact a ▲▼ sits before its value inside the tile, a marked 100.0% included, or, beside a value too long to share it such as 1000.00 per 28 days, in the tile\'s corner clear of the digits, with each label width; abbreviation tiles are 5px wider while ▲▼ marks are on (#62)', async ({ app, page }) => {
  const [sf, ae] = [byAbbr.get('SF'), byAbbr.get('AE')];
  // STUDY001's SF at 100.0%, and its AE at just over 1,000 per 28 days: both outliers above.
  const overrides = {
    summary: (/** @type {any} */ summary) => {
      for (const r of summary.counts) {
        if (r.StudyID !== 'STUDY001' || r.SnapshotDate !== LAST) continue;
        if (r.MetricID === sf.MetricID) r.Numerator = r.Denominator;
        if (r.MetricID === ae.MetricID) r.Numerator = Math.ceil((r.Denominator * 1000) / 28);
      }
    },
  };
  const widths = () => page.locator(`${TABLE} :is(.otile, .tlab)`).evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().width)))]);
  for (const [labels, off, on] of /** @type {Array<[string, number, number]>} */ ([['abbr', 46, 51], ['short', 92, 92], ['full', 104, 104]])) {
    await page.goto('about:blank');
    await app.open(`#view=compact&labels=${labels}`, overrides);
    expect(await widths(), `${labels}, ▲▼ off: tiles and labels`).toEqual([off]);
    await page.goto('about:blank');
    await app.open(`#view=compact&demph=on&labels=${labels}`, overrides);
    expect(await widths(), `${labels}, ▲▼ on: tiles and labels`).toEqual([on]);
    const tiles = await page.locator(`${TABLE} tr.study .otile.em`).evaluateAll((els) =>
      els.map((tile) => {
        const box = tile.getBoundingClientRect();
        const range = document.createRange();
        const texts = [...tile.childNodes].filter((n) => n.nodeType === 3 && n.textContent?.trim());
        range.setStartBefore(texts[0]);
        range.setEndAfter(/** @type {ChildNode} */ (texts.at(-1)));
        const inside = (/** @type {DOMRect} */ r) => r.left >= box.left - 0.01 && r.right <= box.right + 0.01 && r.top >= box.top - 0.01 && r.bottom <= box.bottom + 0.01;
        const glyph = /** @type {Element} */ (tile.querySelector('.glyph')).getBoundingClientRect();
        const value = range.getBoundingClientRect();
        // The digits' ink starts below the text's box: their font's ascent less their own.
        const ctx = /** @type {CanvasRenderingContext2D} */ (document.createElement('canvas').getContext('2d'));
        ctx.font = getComputedStyle(tile).font;
        const m = ctx.measureText(texts.map((t) => t.textContent).join(''));
        const ink = value.top + m.fontBoundingBoxAscent - m.actualBoundingBoxAscent;
        const placed = glyph.right <= value.left + 0.01 ? 'before' : glyph.bottom <= ink ? 'corner' : 'overlapping';
        return { text: texts.map((t) => t.textContent).join(''), glyphIn: inside(glyph), valueIn: inside(value), placed };
      }),
    );
    expect(tiles.map((t) => t.text), `${labels}: STUDY001's SF, marked`).toContain('100.0%');
    const long = /** @type {any} */ (tiles.find((t) => /^1000\.\d\d$/.test(t.text)));
    expect(long, `${labels}: STUDY001's AE, marked`).toBeDefined();
    expect(tiles.filter((t) => !t.glyphIn || !t.valueIn || t.placed === 'overlapping'), `${labels}: every ▲▼ and value inside the tile, apart`).toEqual([]);
    expect(tiles.filter((t) => t !== long && t.placed !== 'before'), `${labels}: ▲▼ before every value of up to six characters`).toEqual([]);
    expect(long.placed, `${labels}: ${long.text}'s ▲▼`).toBe(labels === 'abbr' ? 'corner' : 'before');
  }
});

test('62.07: Config has no Heatmap control and Admin no Heatmap legend; no cell is shaded by its value; metric columns sort by rate in every Cell display, whatever an old address\'s heatmap; an address or saved view with heatmap=rate or legend=on opens the same page as one without them, and both are removed, from a study report\'s address and back link too; a configuration that sets heatmap is refused, naming the key (#62)', async ({ app, page }) => {
  await app.open('#view=custom');
  for (const [what, pop] of [['Config', 'config'], ['Admin', 'admin']]) {
    await page.locator(`#header-controls [data-open="${pop}"]`).click();
    expect(await page.locator(`#header-controls [data-pop="${pop}"]`).innerText(), what).not.toMatch(/heatmap|legend/i);
    await closeControls(page);
  }

  // Rates in the table's order: highest first, studies with none last.
  const descending = (/** @type {Array<number | null>} */ list) => list.every((v, i) => i === 0 || v == null || (list[i - 1] != null && /** @type {number} */ (list[i - 1]) >= v));
  const pooledBy = (/** @type {string} */ id) => new Map(studies.map((s) => [s.StudyID, pooled(readData, [s], id)]));
  const metric = metrics.find((m) => !descending([...pooledBy(m.MetricID).values()].filter((p) => p.rate != null).sort((a, b) => b.numerator - a.numerator).map((p) => p.rate)));
  expect(metric, 'a metric whose numerators order its studies otherwise than its rates').toBeDefined();
  const byStudy = pooledBy(metric.MetricID);
  for (const view of ['compact', 'detailed', 'custom']) {
    await page.goto('about:blank');
    await app.open(`#view=${view}&heatmap=num&sort=${metric.MetricID}&dir=desc&dout=off`);
    await page.mouse.move(0, 0);
    expect(address(page).has('heatmap'), `${view}: the address`).toBe(false);
    const order = await page.locator(`${TABLE} tbody tr.study[data-hl]`).evaluateAll((rows) => rows.map((r) => String(r.getAttribute('data-hl'))));
    expect(order.length, `${view}: study rows`).toBeGreaterThan(2);
    expect(descending(order.map((id) => byStudy.get(id)?.rate ?? null)), `${view}: rows by rate, ${order.join(' ')}`).toBe(true);
    const shades = await page.locator(TABLE).evaluate((t) => [...new Set([...t.querySelectorAll('tbody tr.study td.metric, tbody tr.study .otile')].map((e) => getComputedStyle(e).backgroundColor))]);
    expect(shades, `${view}: every study cell and tile on one background`).toHaveLength(1);
  }

  await page.goto('about:blank');
  await app.open('#view=custom&group=phase');
  await page.mouse.move(0, 0);
  const plain = (await capturePortfolio(page, 'plain')).text;
  const plainAddress = address(page).toString();
  for (const extra of ['heatmap=rate', 'legend=on', 'heatmap=rate&legend=on']) {
    await page.goto('about:blank');
    await app.open(`#view=custom&group=phase&${extra}`);
    await page.mouse.move(0, 0);
    expect(address(page).toString(), `${extra}: the address`).toBe(plainAddress);
    expect((await capturePortfolio(page, 'plain')).text, `${extra}: the page`).toBe(plain);
  }
  const key = await page.evaluate(() => {
    const k = /** @type {string} */ (Object.keys(localStorage).find((name) => name.startsWith('gsm.dash:view:')));
    localStorage.setItem(k, 'view=custom&group=phase&heatmap=rate&legend=on');
    return k;
  });
  await page.goto('about:blank');
  await app.open();
  await page.mouse.move(0, 0);
  expect(address(page).toString(), 'from the saved view: the address').toBe(plainAddress);
  expect((await capturePortfolio(page, 'plain')).text, 'from the saved view: the page').toBe(plain);
  expect(await page.evaluate((k) => localStorage.getItem(k), key), 'the saved view, rewritten').toBe(plainAddress);

  // A study report reached by an old link, or from an old saved view: neither key in its address or its back link, and
  // the supported settings kept.
  const check = (/** @type {string} */ what, /** @type {URLSearchParams} */ params, /** @type {Record<string, string>} */ kept) => {
    expect(['heatmap', 'legend'].filter((k) => params.has(k)), `${what}: retired keys`).toEqual([]);
    expect(Object.fromEntries(Object.keys(kept).map((k) => [k, params.get(k)])), `${what}: supported settings`).toEqual(kept);
  };
  const backLink = async () => new URLSearchParams(String(await page.locator('#app a.back').getAttribute('href')).split('#')[1] ?? '');
  const study = studies[0].StudyID;
  for (const [what, hash, kept] of /** @type {Array<[string, string, Record<string, string>]>} */ ([
    ['an old study link', '#group=phase&view=custom&theme=dark&heatmap=rate&legend=on', { group: 'phase', view: 'custom', theme: 'dark' }],
    ['a study report from an old saved view', '', { group: 'phase', view: 'custom' }],
  ])) {
    await page.evaluate((k) => localStorage.setItem(k, 'view=custom&group=phase&heatmap=rate&legend=on'), key);
    await page.goto('about:blank');
    await app.openStudy(study, undefined, hash);
    check(`${what}: the study's address`, address(page), kept);
    check(`${what}: its back link`, await backLink(), kept);
    await page.locator('#app a.back').click();
    await page.locator('#app > .layout').waitFor();
    check(`${what}: the portfolio it returns to`, address(page), kept);
  }

  await page.goto('about:blank');
  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config = { ...doc.config, heatmap: 'none' }) });
  await expect(page.getByRole('alert').getByRole('heading')).toHaveText("This report can't be shown");
  await expect(page.getByRole('alert')).toContainText('config.heatmap: "none" is under a key that is not a setting');
  await expect(page.locator('#app .layout')).toHaveCount(0);
});

/**
 * The highlight as the page shows it: the marked rows; each plot's diamonds, with their study, outlier side, fill and
 * whether they are drawn last, above every other mark; Highlight study's value; and the status line.
 * @param {Page} page
 */
const highlightShown = (page) =>
  page.evaluate(() => ({
    rows: [...document.querySelectorAll('.portfolio-table tr.study.sel')].map((r) => r.getAttribute('data-hl')),
    diamonds: [...document.querySelectorAll('.portfolio-table svg.dist')].flatMap((svg) =>
      [...svg.querySelectorAll('path.mk.sel')].map((d) => ({
        metric: svg.getAttribute('data-metric'),
        study: d.getAttribute('data-study'),
        side: d.classList.contains('oh') ? 'oh' : d.classList.contains('ol') ? 'ol' : '',
        fill: getComputedStyle(d).fill,
        last: d === [...svg.querySelectorAll('[data-study]')].at(-1),
      })),
    ),
    select: /** @type {HTMLSelectElement | null} */ (document.querySelector('#header-controls select[data-highlight]'))?.value ?? null,
    status: document.querySelector('.portfolio-table .showing')?.textContent ?? '',
  }));

/** A study as Highlight study and the status line name it. @param {string} id */
const studyLabel = (id) => {
  const s = /** @type {any} */ (studies.find((x) => x.StudyID === id));
  return `${id}${s.params.nickname ? ` ${s.params.nickname}` : ''}`;
};

/**
 * Whether a study's row lies in view in the table's frame, clear of the rows stuck at its top.
 * @param {Page} page
 * @param {string} id
 */
const inFrame = (page, id) =>
  page.evaluate((id) => {
    const rect = (/** @type {string} */ s) => document.querySelector(s)?.getBoundingClientRect() ?? null;
    const frame = /** @type {DOMRect} */ (rect('.portfolio-table .tblwrap'));
    const row = rect(`.portfolio-table tr.study[data-hl="${CSS.escape(id)}"]`);
    const stuck = Math.max(...['thead th.grp', 'tr.total td.grp', 'tr.distrow td.grp'].map((s) => rect(`.portfolio-table table.po ${s}`)?.bottom ?? 0));
    return Boolean(row && row.top >= stuck - 0.5 && row.bottom <= frame.bottom + 0.5);
  }, id);

/**
 * What the highlight of `id` should show, from the independent fences: a diamond in each plot whose column rates the
 * study, in the outlier colour where it is one, drawn last.
 * @param {string[]} plotted The plots' MetricIDs, in order.
 * @param {string} id
 */
const diamondsFor = (plotted, id) =>
  plotted.flatMap((m) => {
    const f = columnFences(readData, studies, m);
    return f.studies.some((s) => s.id === id) ? [{ metric: m, study: id, side: f.above.includes(id) ? 'oh' : f.below.includes(id) ? 'ol' : '', last: true }] : [];
  });

test('62.08: a study is highlighted by choosing it in Highlight study, by clicking its row outside its links, or by clicking its mark: its diamond shows in every plot, above any outlier colour, its row the tint and bands, and the status line names it; clicking the row again or choosing None clears it; clicking a study\'s name or a linked cell navigates and leaves the highlight as it was (#62)', async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 600 });
  const sf = /** @type {any} */ (byAbbr.get('SF')).MetricID;
  // Small plots, whose marks spread widest, so a study's own mark can be picked out (62.15 covers the larger sizes).
  await app.open('#view=detailed&stripes=on&grouptint=on&dsize=small', { portfolio: (/** @type {any} */ p) => {
    p.reportBase = 'https://reports.example.org/cod/';
    for (const m of p.metrics) if (m.MetricID === sf) m.ReportLink = 'studies/{StudyID}/sf.html';
  } });
  const plotted = await page.locator(`${TABLE} svg.dist`).evaluateAll((svgs) => svgs.map((s) => String(s.getAttribute('data-metric'))));
  /** The page's own colours: the accent and its tint, and the outlier colours. */
  const colours = () =>
    page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('div'));
      const read = (/** @type {string} */ v) => ((probe.style.color = `var(${v})`), getComputedStyle(probe).color);
      const out = { accent: read('--accent'), tint: read('--accent-soft'), hi: read('--out-hi'), lo: read('--out-lo') };
      probe.remove();
      return out;
    });
  /**
   * The highlighted row's tint and bands, over Row stripes and Group tint; an outlier's cell keeps its own tint.
   * @param {string} what @param {string} id
   */
  const tinted = async (what, id) => {
    const c = await colours();
    const cells = await page.locator(`${TABLE} tr.study[data-hl="${id}"] td`).evaluateAll((tds) => tds.map((td) => ({ out: td.matches('.oh, .ol'), alt: td.matches('.alt'), bg: getComputedStyle(td).backgroundColor, bands: getComputedStyle(td).boxShadow })));
    for (const [i, cell] of cells.entries()) {
      if (!cell.out) expect(cell.bg, `${what}: cell ${i}'s tint`).toBe(c.tint);
      for (const band of [`${c.accent} 0px 1.5px 0px 0px inset`, `${c.accent} 0px -1.5px 0px 0px inset`]) expect(cell.bands, `${what}: cell ${i}'s bands`).toContain(band);
    }
    expect(cells.some((cell) => cell.alt && !cell.out), `${what}: a cell Group tint would wash`).toBe(true);
    return cells;
  };
  /** @param {string} what @param {string | null} id */
  const shows = async (what, id) => {
    await page.mouse.move(0, 0);
    const seen = await highlightShown(page);
    const c = await colours();
    expect(seen.rows, `${what}: the marked row`).toEqual(id ? [id] : []);
    expect(seen.diamonds, `${what}: the diamonds`).toEqual(id ? diamondsFor(plotted, id).map((d) => ({ ...d, fill: d.side === 'oh' ? c.hi : d.side === 'ol' ? c.lo : c.accent })) : []);
    expect(seen.select, `${what}: Highlight study`).toBe(id ?? '');
    if (id) expect(seen.status, `${what}: the status line`).toContain(` · highlighting ${studyLabel(id)}`);
    else expect(seen.status, `${what}: the status line`).not.toContain('highlighting');
  };

  // Chosen in Highlight study: a study that is an outlier in some column, whose diamond there takes the outlier colour.
  const outlier = /** @type {string} */ (plotted.flatMap((m) => { const f = columnFences(readData, studies, m); return [...f.above, ...f.below]; })[0]);
  expect(diamondsFor(plotted, outlier).some((d) => d.side), 'an outlier in some column').toBe(true);
  await control(page, 'select[data-highlight]').selectOption(outlier);
  await shows('chosen', outlier);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await shows(`chosen, ${theme}`, outlier);
    expect((await tinted(`chosen, ${theme}`, outlier)).some((cell) => cell.out), `${theme}: an outlier cell keeps its own tint`).toBe(true);
    expect(await contrastFailures(page, `${TABLE} tr.study.sel`), `${theme}: the row's text`).toEqual([]);
  }
  await page.evaluate(() => { delete document.documentElement.dataset.theme; });
  await control(page, 'select[data-highlight]').selectOption('');
  await shows('None chosen', null);

  // Its row, away from its links: once highlights it, again clears it.
  const row = (/** @type {string} */ id) => page.locator(`${TABLE} tr.study[data-hl="${id}"]`);
  const other = /** @type {string} */ ((await page.locator(`${TABLE} tr.study.stripe[data-hl]`).evaluateAll((rs) => rs.map((r) => r.getAttribute('data-hl')))).find((id) => id !== outlier));
  await row(other).locator('td.pop').first().click();
  await shows('its row clicked', other);
  await tinted('its row clicked', other);
  await row(other).locator('td.pop').first().click();
  await shows('its row clicked again', null);

  // Its mark: the last row, out of view, picked by a plot where its value stands apart, comes into view highlighted.
  const ids = await page.locator(`${TABLE} tr.study[data-hl]`).evaluateAll((rs) => rs.map((r) => String(r.getAttribute('data-hl'))));
  const last = /** @type {string} */ (ids.at(-1));
  await expect(row(last), 'the last row starts out of view').not.toBeInViewport();
  const spot = await page.locator(`${TABLE} svg.dist`).evaluateAll((svgs, id) => {
    for (const [i, svg] of svgs.entries()) {
      const marks = [...svg.querySelectorAll('[data-study]')].map((m) => [m.getAttribute('data-study'), Number(m.getAttribute('data-x'))]);
      const own = marks.find(([s]) => s === id);
      if (own && marks.every(([s, x]) => s === id || Math.abs(Number(x) - Number(own[1])) > 6)) return { i, x: Number(own[1]) };
    }
    return null;
  }, last);
  expect(spot, `a plot where ${last}'s value stands apart`).not.toBeNull();
  const { i, x } = /** @type {{ i: number, x: number }} */ (spot);
  await page.locator(`${TABLE} svg.dist`).nth(i).click({ position: { x, y: 6 }, force: true });
  await expect.poll(() => inFrame(page, last), 'its row, brought into view below the stuck rows').toBe(true);
  await shows('its mark clicked', last);
  // From the foot of the table, the first row's mark scrolls up to it, which stops below the stuck rows.
  const first = /** @type {string} */ (ids[0]);
  await page.locator('.portfolio-table .tblwrap').evaluate((f) => { f.scrollTop = f.scrollHeight; });
  expect(await inFrame(page, first), 'the first row, scrolled out of view').toBe(false);
  const firstSpot = await page.locator(`${TABLE} svg.dist`).evaluateAll((svgs, id) => {
    for (const [i, svg] of svgs.entries()) {
      const marks = [...svg.querySelectorAll('[data-study]')].map((m) => [m.getAttribute('data-study'), Number(m.getAttribute('data-x'))]);
      const own = marks.find(([s]) => s === id);
      if (own && marks.every(([s, x]) => s === id || Math.abs(Number(x) - Number(own[1])) > 6)) return { i, x: Number(own[1]) };
    }
    return null;
  }, first);
  expect(firstSpot, `a plot where ${first}'s value stands apart`).not.toBeNull();
  await page.locator(`${TABLE} svg.dist`).nth(/** @type {any} */ (firstSpot).i).click({ position: { x: /** @type {any} */ (firstSpot).x, y: 6 }, force: true });
  await expect.poll(() => inFrame(page, first), 'the first row, brought into view below the stuck rows').toBe(true);
  await shows('the first row\'s mark clicked', first);

  // Its name and a linked cell navigate, and the highlight stays as it was.
  await page.evaluate(() => {
    /** @type {any} */ (window).followed = [];
    window.addEventListener('click', (e) => {
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!a) return;
      /** @type {any} */ (window).followed.push({ href: a.getAttribute('href'), prevented: e.defaultPrevented });
      e.preventDefault();
    });
  });
  for (const [what, link] of [['its name', `a[data-study="${first}"]`], ['a linked cell', 'a.cell'], ['another study\'s name', `a[data-study="${other}"]`]]) {
    const id = what === 'another study\'s name' ? other : first;
    await row(id).locator(link).first().click();
    await shows(`${what} clicked`, first);
  }
  const followed = await page.evaluate(() => /** @type {any} */ (window).followed);
  expect(followed.map((/** @type {any} */ f) => f.prevented), 'each link left to navigate').toEqual([false, false, false]);
  expect(followed.map((/** @type {any} */ f) => f.href), 'where they lead').toEqual([
    expect.stringMatching(new RegExp(`(^|/)${first}\\.html`)),
    `https://reports.example.org/cod/studies/${first}/sf.html`,
    expect.stringMatching(new RegExp(`(^|/)${other}\\.html`)),
  ]);

  // A study in a closed group: choosing it opens the group, so its row shows highlighted.
  await control(page, 'select[data-groupby]').selectOption('phase');
  const phase = /** @type {any} */ (studies.find((s) => s.StudyID === other)).params.phase;
  await page.locator(`${TABLE} tr[data-bucket="${phase}"] td.grp`).click();
  await expect(row(other), 'its group closed').toHaveCount(0);
  await control(page, 'select[data-highlight]').selectOption(other);
  await shows('chosen in a closed group', other);

  // Its own diamond, clicked once its group is closed again: the group opens, its row comes into view, still highlighted.
  await page.locator(`${TABLE} tr[data-bucket="${phase}"] td.grp`).click();
  await expect(row(other), 'its group closed again').toHaveCount(0);
  // A plot where its diamond stands apart, so the click can't round onto a neighbour.
  const own = await page.locator(`${TABLE} svg.dist`).evaluateAll((svgs) => {
    const centre = (/** @type {Element} */ el) => {
      const b = /** @type {SVGGraphicsElement} */ (el).getBBox();
      return [b.x + b.width / 2, b.y + b.height / 2];
    };
    for (const [i, svg] of svgs.entries()) {
      const d = svg.querySelector('path.mk.sel');
      if (!d) continue;
      const [x, y] = centre(d);
      if ([...svg.querySelectorAll('[data-study]')].every((m) => m === d || Math.abs(centre(m)[0] - x) > 3)) return { i, x, y };
    }
    return null;
  });
  expect(own, 'a plot where the diamond stands apart').not.toBeNull();
  const { i: at, x: ox, y: oy } = /** @type {{ i: number, x: number, y: number }} */ (own);
  await page.locator(`${TABLE} svg.dist`).nth(at).click({ position: { x: ox, y: oy }, force: true });
  await expect.poll(() => inFrame(page, other), 'its row, back in view below the stuck rows').toBe(true);
  await shows('its diamond clicked in a closed group', other);

  // A neighbour whose centre a highlighted diamond covers: over that centre, the hover names the neighbour, which is
  // nearer, and lights its row, and a click picks it.
  const pair = await page.locator(`${TABLE} svg.dist`).evaluateAll((svgs) => {
    for (const [i, svg] of svgs.entries()) {
      const marks = [...svg.querySelectorAll('[data-study]')].map((m) => {
        const b = /** @type {SVGGraphicsElement} */ (m).getBBox();
        return { study: String(m.getAttribute('data-study')), c: [b.x + b.width / 2, b.y + b.height / 2] };
      });
      // Far enough apart that the pointer, which lands on a whole pixel, can't round onto another mark.
      for (const a of marks) {
        for (const b of marks) {
          const dx = Math.abs(a.c[0] - b.c[0]);
          const alone = marks.every((m) => m === a || m === b || Math.hypot(m.c[0] - b.c[0], m.c[1] - b.c[1]) >= 2);
          if (dx >= 1.5 && dx < 3.5 && Math.abs(a.c[1] - b.c[1]) < 0.5 && alone) return { i, under: a.study, x: b.c[0], y: b.c[1], study: b.study };
        }
      }
    }
    return null;
  });
  expect(pair, 'two studies 1.5px to 3.5px apart in some plot').not.toBeNull();
  const { i: p, under, x: bx, y: by, study: neighbour } = /** @type {{ i: number, under: string, x: number, y: number, study: string }} */ (pair);
  await control(page, 'select[data-highlight]').selectOption(under);
  const plot = page.locator(`${TABLE} svg.dist`).nth(p);
  await plot.scrollIntoViewIfNeeded();
  // The whole pixel nearest the neighbour's centre, which the diamond covers.
  const point = await plot.evaluate((svg, [x, y]) => {
    const r = svg.getBoundingClientRect();
    const [px, py] = [Math.round(r.left + x), Math.round(r.top + y)];
    const d = /** @type {SVGGeometryElement | null} */ (svg.querySelector('path.mk.sel'));
    return { px, py, covered: d ? d.isPointInFill(new DOMPoint(px - r.left, py - r.top)) : false };
  }, [bx, by]);
  expect(point.covered, `${under}'s diamond covers ${neighbour}'s centre`).toBe(true);
  await page.mouse.move(point.px, point.py);
  await expect(page.locator('#gsm-tooltip'), 'the hover names the neighbour').toContainText(`${studyLabel(neighbour)} · `);
  await expect(page.locator(`${TABLE} tr.study.hl`), 'the row it lights').toHaveAttribute('data-hl', neighbour);
  await page.mouse.click(point.px, point.py);
  await shows('a neighbour under the diamond clicked', neighbour);
});

test('62.09: the highlight isn\'t written to the address or the saved view, is gone after a reload, and is cleared when a filter removes its study; the select lists only the studies in the table (#62)', async ({ app, page }) => {
  await app.open('#view=detailed');
  /** The table's study rows, and Highlight study's options after None, both as StudyIDs in StudyID order. */
  const listed = async () => ({
    rows: (await page.locator(`${TABLE} tr.study[data-hl]`).evaluateAll((rs) => rs.map((r) => String(r.getAttribute('data-hl'))))).sort(),
    options: await control(page, 'select[data-highlight] option').locator.evaluateAll((os) => os.map((o) => [o.getAttribute('value'), o.textContent])),
  });
  const { rows, options } = await listed();
  expect(options, 'None, then each study in the table').toEqual([['', 'None'], ...rows.map((id) => [id, studyLabel(id)])]);
  expect(rows.length, 'every study').toBe(new Set(studies.map((s) => s.StudyID)).size);

  const id = rows[1];
  const address = new URL(page.url()).hash;
  const saved = () => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('gsm.dash:view:')));
  const before = await saved();
  await control(page, 'select[data-highlight]').selectOption(id);
  await expect(page.locator(`${TABLE} tr.study.sel`)).toHaveCount(1);
  expect(new URL(page.url()).hash, 'the address').toBe(address);
  expect(await saved(), 'the saved view').toEqual(before);
  await page.reload();
  await page.locator('#app > .layout').waitFor();
  expect((await highlightShown(page)).rows, 'after a reload').toEqual([]);
  expect((await highlightShown(page)).select, 'after a reload').toBe('');

  // A filter that removes the study clears the highlight, which stays cleared when the study comes back.
  const study = /** @type {any} */ (studies.find((s) => s.StudyID === id));
  const otherPhase = /** @type {string} */ (studies.map((s) => s.params.phase).find((p) => p !== study.params.phase));
  await control(page, 'select[data-highlight]').selectOption(id);
  await control(page, `button[data-filter="phase"][data-value="${otherPhase}"]`).click();
  const filtered = await listed();
  expect(filtered.rows, 'the filter leaves its phase').toEqual(studies.filter((s) => s.params.phase === otherPhase).map((s) => s.StudyID).sort());
  expect(filtered.options, 'Highlight study lists only the table\'s studies').toEqual([['', 'None'], ...filtered.rows.map((s) => [s, studyLabel(s)])]);
  const cleared = await highlightShown(page);
  expect([cleared.rows, cleared.diamonds, cleared.select, cleared.status.includes('highlighting')], 'filtered out').toEqual([[], [], '', false]);
  await control(page, `button[data-filter="phase"][data-value="${otherPhase}"]`).click();
  await expect(page.locator(`${TABLE} tr.study[data-hl="${id}"]`), 'back in the table').toHaveCount(1);
  expect((await highlightShown(page)).rows, 'and still not highlighted').toEqual([]);
});

test('62.14: each type in Detailed with colours, ▲▼ marks and a highlighted outlier, in light and in dark, and with none of them; each type in Compact; Boxplot + outliers in Compact, dark, with a highlighted outlier uncoloured; and Boxplot + outliers and Beeswarm at Large with the default marks, for visual comparison with the design and this issue\'s Scope (#62)', async ({ app, page, evidence }) => {
  // Fifteen page loads, each with a shot.
  test.setTimeout(80_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.open('#view=detailed');
  const plotted = await page.locator(`${TABLE} svg.dist`).evaluateAll((svgs) => svgs.map((s) => String(s.getAttribute('data-metric'))));
  const outliers = new Set(plotted.flatMap((m) => { const f = columnFences(readData, studies, m); return [...f.above, ...f.below]; }));
  const ids = studies.map((s) => s.StudyID);
  const studyThat = { 'an outlier': ids.find((id) => outliers.has(id)), 'a study inside the fences': ids.find((id) => !outliers.has(id)) };
  const every = ['box', 'beeswarm', 'strip'];
  /** @type {Array<{ types: string[], view: string, theme: string, marks: string, study: keyof typeof studyThat, size?: string }>} */
  const shots = [
    { types: every, view: 'detailed', theme: 'light', marks: 'on', study: 'an outlier' },
    { types: every, view: 'detailed', theme: 'light', marks: 'off', study: 'a study inside the fences' },
    { types: every, view: 'detailed', theme: 'dark', marks: 'on', study: 'an outlier' },
    { types: every, view: 'compact', theme: 'light', marks: 'on', study: 'an outlier' },
    { types: ['box'], view: 'compact', theme: 'dark', marks: 'off', study: 'an outlier' },
    { types: ['box', 'beeswarm'], view: 'detailed', theme: 'light', marks: 'default', study: 'an outlier', size: 'large' },
  ];
  for (const { types, view, theme, marks, study, size = 'medium' } of shots) {
    for (const type of types) {
      await page.goto('about:blank');
      await app.open(`#view=${view}&theme=${theme}&dtype=${type}&dsize=${size}${marks === 'default' ? '' : `&dout=${marks}&demph=${marks}`}`);
      await control(page, 'select[data-highlight]').selectOption(String(studyThat[study]));
      await page.mouse.move(0, 0);
      await evidence.shot(page, `${type} at ${size}, colours and ▲▼ ${marks}, ${study} highlighted, ${view}, ${theme}`);
    }
  }
});

test('62.10: hovering a study row lights its marks in every plot; hovering a mark lights its row and shows its study, metric, value with n / d, the portfolio and the difference, and whether it is an outlier; away from the marks a plot\'s hover is its summary and accessible name; neither changes the highlight (#62)', async ({ app, page }) => {
  // Small plots, whose marks spread widest, so a spot away from every mark can be found (62.15 covers the larger sizes).
  await app.open('#view=detailed&dsize=small');
  const sdsc = byAbbr.get('SDSC');
  const f = columnFences(readData, studies, sdsc.MetricID);
  const id = /** @type {string} */ (f.above[0] ?? f.below[0]);
  // A highlighted study, which no hover below changes.
  const keep = /** @type {string} */ (studies.map((s) => s.StudyID).find((s) => s !== id && s !== 'STUDY005'));
  await control(page, 'select[data-highlight]').selectOption(keep);
  await page.mouse.move(0, 0);
  const held = await highlightShown(page);
  expect(held.rows, 'highlighted').toEqual([keep]);
  const before = page.url();
  await page.locator(`${TABLE} tr.study[data-hl="STUDY005"] td.grp`).hover({ position: { x: 4, y: 4 } });
  const lit = await page.locator(`${TABLE} svg.dist`).evaluateAll((svgs) =>
    svgs.map((svg) => {
      const mark = svg.querySelector('[data-study="STUDY005"]');
      return !mark || (mark.classList.contains('on') && getComputedStyle(mark).visibility === 'visible');
    }),
  );
  expect(lit.every(Boolean), 'STUDY005\'s mark lit in every plot').toBe(true);
  expect(await page.locator(`${TABLE} svg.dist .on`).evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-study')))]), 'only its marks').toEqual(['STUDY005']);
  expect(await highlightShown(page), 'a row hovered: the highlight').toEqual(held);

  const mark = page.locator(`${TABLE} svg.dist[data-metric="${sdsc.MetricID}"] circle.mk[data-study="${id}"]`);
  await mark.hover({ force: true });
  await expect(page.locator(`${TABLE} tr.study[data-hl="${id}"]`), 'the mark lights its row').toHaveClass(/\bhl\b/);
  await expect(page.locator(`${TABLE} tr.study.hl`)).toHaveCount(1);
  const s = /** @type {any} */ (f.studies.find((x) => x.id === id));
  const total = pooled(readData, studies, sdsc.MetricID);
  const study = /** @type {any} */ (studies.find((x) => x.StudyID === id));
  const diff = Math.round((s.value / /** @type {number} */ (total.rate) - 1) * 100);
  const tip = page.locator('#gsm-tooltip');
  await expect(tip).toBeVisible();
  expect((await tip.innerText()).split('\n'), 'the mark\'s hover').toEqual([
    `${id} ${study.params.nickname} · ${shownLabel(sdsc)}`,
    `${(s.value * 100).toFixed(1)}% ${countText(s.numerator)} / ${countText(s.denominator)}`,
    `Portfolio ${(/** @type {number} */ (total.rate) * 100).toFixed(1)}% · ${diff >= 0 ? '+' : '−'}${Math.abs(diff)}%`,
    f.above.includes(id) ? 'Outlier above: beyond Q3 + 1.5 × IQR' : 'Outlier below: beyond Q1 − 1.5 × IQR',
  ]);

  // A point out of every mark's 9px reach, with a pixel to spare for the pointer's rounding, if the plot has one.
  const plot = page.locator(`${TABLE} svg.dist`).filter({ has: page.locator('circle') });
  const spot = await plot.evaluateAll((svgs) => {
    for (const [i, svg] of svgs.entries()) {
      const xs = [...svg.querySelectorAll('[data-study]')].map((c) => Number(c.getAttribute('data-x')));
      const width = Number(svg.getAttribute('width'));
      for (let x = 1; x < width; x++) if (xs.every((v) => Math.abs(v - x) > 10.5)) return { i, x, label: svg.getAttribute('aria-label') };
    }
    return null;
  });
  expect(spot, 'some plot has room away from its marks').not.toBeNull();
  const { i, x, label } = /** @type {{ i: number, x: number, label: string }} */ (spot);
  await plot.nth(i).hover({ position: { x, y: 6 }, force: true });
  await expect(tip, 'the plot\'s summary').toHaveText(label);
  expect(label).toMatch(/^.+ across \d+ studies, \S+ to \S+; portfolio \S+$/);
  await expect(page.locator(`${TABLE} tr.study.hl`), 'away from the marks, no row lit').toHaveCount(0);
  expect(page.url(), 'the address is unchanged').toBe(before);
  expect(await highlightShown(page), 'marks and plots hovered: the highlight').toEqual(held);
});

test('62.10: a plot\'s hover shows its summary and its marks\' hovers as text, a metric name with <, </i> and & included (#62)', async ({ app, page }) => {
  /** A point in some plot out of every mark's 9px reach, with a pixel to spare for the pointer's rounding: its metric and x. */
  const room = () =>
    page.locator(`${TABLE} svg.dist`).evaluateAll((svgs) => {
      for (const svg of svgs) {
        const xs = [...svg.querySelectorAll('[data-study]')].map((c) => Number(c.getAttribute('data-x')));
        for (let x = 1; x < Number(svg.getAttribute('width')); x++) if (xs.length && xs.every((v) => Math.abs(v - x) > 10.5)) return { metric: svg.getAttribute('data-metric'), x };
      }
      return null;
    });
  await app.open('#view=detailed');
  const spot = await room();
  expect(spot, 'some plot has room away from its marks').not.toBeNull();
  const { metric, x } = /** @type {{ metric: string, x: number }} */ (spot);
  const odd = 'S<i>F</i> & <b>';
  await page.goto('about:blank');
  await app.open('#view=detailed', { portfolio: (/** @type {any} */ manifest) => void (manifest.metrics.find((/** @type {any} */ m) => m.MetricID === metric).ShortName = odd) });
  const plot = page.locator(`${TABLE} svg.dist[data-metric="${metric}"]`);
  const label = /** @type {string} */ (await plot.getAttribute('aria-label'));
  expect(label.startsWith(`${odd} across `), 'the accessible name, plain text').toBe(true);
  const tip = page.locator('#gsm-tooltip');
  const seen = async () => ({ text: await tip.innerText(), tags: await tip.locator('i, b:not(:first-child)').count() });
  await plot.hover({ position: { x, y: 6 }, force: true });
  await expect(tip).toBeVisible();
  expect(await seen(), 'the summary as text').toEqual({ text: label, tags: 0 });
  const mark = /** @type {number} */ (await plot.locator('[data-study]').first().evaluate((c) => Number(c.getAttribute('data-x'))));
  await plot.hover({ position: { x: mark, y: 6 }, force: true });
  await expect(tip).toBeVisible();
  const marked = await seen();
  expect(marked.text.split('\n')[0].endsWith(` · ${odd}`), `a mark's hover names the metric as text: ${marked.text.split('\n')[0]}`).toBe(true);
  expect(marked.tags, 'no markup from the abbreviation').toBe(0);
});

/** @param {Page} page */
const settingsSeen = async (page) => {
  await page.locator('#header-controls [data-open="config"]').click();
  const pop = page.locator('#header-controls [data-pop="config"]');
  const pressed = async (/** @type {string} */ k) => pop.locator(`button[data-${k}][aria-pressed="true"]`).getAttribute(`data-${k}`);
  const seen = [await pressed('dist'), await pop.locator('select[data-dtype]').inputValue(), await pressed('dsize'), await pressed('dout'), await pressed('demph')];
  await closeControls(page);
  return seen;
};

test('62.11: Row, Type, Size, Outlier colors and ▲▼ marks survive a reload, a study link and its back link, and come back from the saved view; Reset restores their defaults; an unknown value in the address keeps the saved view (#62)', async ({ app, page }) => {
  await app.open();
  expect(await settingsSeen(page), 'the defaults').toEqual(['shown', 'box', 'medium', 'on', 'off']);
  await control(page, 'select[data-dtype]').selectOption('beeswarm');
  await control(page, 'button[data-dsize="large"]').click();
  await control(page, 'button[data-dist="hidden"]').click();
  await control(page, 'button[data-dout="off"]').click();
  await control(page, 'button[data-demph="on"]').click();
  const chosen = ['hidden', 'beeswarm', 'large', 'off', 'on'];
  expect(['dist', 'dtype', 'dsize', 'dout', 'demph'].map((k) => address(page).get(k)), 'the address').toEqual(chosen);
  const kept = async (/** @type {string} */ when) => expect(await settingsSeen(page), when).toEqual(chosen);
  await page.reload();
  await page.locator('#app > .layout').waitFor();
  await kept('after a reload');
  const saved = address(page).toString();
  for (const [when, hash] of [['from the saved view', ''], ['an unknown Type in the link', '#dtype=violin']]) {
    await page.goto('about:blank');
    await app.open(hash);
    await kept(when);
    expect(address(page).toString(), when).toBe(saved);
  }
  await page.locator('#app a[data-study]').first().click();
  const back = page.locator('#app a.back');
  await back.waitFor();
  const carried = new URLSearchParams(String(await back.getAttribute('href')).split('#')[1]);
  expect(['dist', 'dtype', 'dsize', 'dout', 'demph'].map((k) => carried.get(k)), 'the back link').toEqual(chosen);
  await back.click();
  await page.locator('#app > .layout').waitFor();
  await kept('after a study report and its back link');
  await control(page, 'button[data-reset]').click();
  expect(await settingsSeen(page), 'after Reset').toEqual(['shown', 'box', 'medium', 'on', 'off']);
  expect(['dist', 'dtype', 'dsize', 'dout', 'demph'].some((k) => address(page).has(k)), 'after Reset, the address').toBe(false);
});

test('62.12: at 1440px and 1024px the portfolio page is one window high and only the table\'s frame scrolls; scrolled down, the column headings, Portfolio total and Distribution row stay in view at its top, above the first column, with the row shown or hidden; a table shorter than the space keeps its height, and a window too short for the frame\'s 240px scrolls the page as well (#62)', async ({ app, page }) => {
  /** The page's and the frame's heights, and what sits where at the frame's top, scrolled to its foot and right. */
  const layout = () =>
    page.evaluate(() => {
      const frame = /** @type {HTMLElement} */ (document.querySelector('.portfolio-table .tblwrap'));
      frame.scrollTop = frame.scrollHeight;
      frame.scrollLeft = 120;
      const box = frame.getBoundingClientRect();
      const top = (/** @type {string} */ s) => document.querySelector(`.portfolio-table table.po ${s}`)?.getBoundingClientRect() ?? null;
      const [head, total, dist] = [top('thead th.grp'), top('tr.total td.grp'), top('tr.distrow td.grp')];
      // What shows at the first column's middle, at each stuck row's middle.
      const at = (/** @type {DOMRect | null} */ r) => {
        const el = r && document.elementFromPoint(box.left + 30, (r.top + r.bottom) / 2);
        return !el ? null : el.closest('thead') ? 'thead' : (['total', 'distrow'].find((c) => el.closest(`tr.${c}`)) ?? el.closest('tr')?.className ?? null);
      };
      const last = [...document.querySelectorAll('.portfolio-table tr.study')].at(-1)?.getBoundingClientRect();
      const [band, cols] = [top('thead tr.band th.bandh'), top('thead tr.cols th')];
      return {
        rows: band && cols ? [band.bottom, cols.top] : null,
        page: [document.documentElement.scrollHeight, innerHeight],
        frame: { top: box.top, bottom: box.bottom, height: box.height, scrolls: frame.scrollHeight > frame.clientHeight, table: /** @type {HTMLElement} */ (frame.querySelector('table')).getBoundingClientRect().height },
        head: head && [head.top, head.bottom],
        total: total && [total.top, total.bottom],
        dist: dist && [dist.top, dist.bottom],
        shows: { head: at(head), total: at(total), dist: at(dist) },
        lastBottom: last?.bottom ?? null,
        status: document.querySelector('.portfolio-table .showing')?.getBoundingClientRect().top ?? null,
      };
    });
  const close = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) <= 0.5;
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 640 });
    for (const view of ['detailed', 'compact']) {
      for (const dist of ['shown', 'hidden']) {
        const what = `${width}px, ${view}, row ${dist}`;
        await page.goto('about:blank');
        await app.open(`#view=${view}${dist === 'hidden' ? '&dist=hidden' : ''}`);
        const l = await layout();
        expect(l.page[0], `${what}: no page scroll`).toBeLessThanOrEqual(l.page[1]);
        expect(l.frame.scrolls, `${what}: the frame scrolls`).toBe(true);
        const [head, total] = /** @type {[number[], number[]]} */ ([l.head, l.total]);
        expect(close(head[0], l.frame.top + 1), `${what}: the headings at the frame's top, ${head[0]} vs ${l.frame.top}`).toBe(true);
        if (l.rows) expect(close(l.rows[0], l.rows[1]), `${what}: the headings' second row below their first`).toBe(true);
        expect(close(total[0], head[1]), `${what}: the Portfolio total below them`).toBe(true);
        expect(l.shows.head, `${what}: the headings on top`).toBe('thead');
        expect(l.shows.total, `${what}: the Portfolio total on top`).toBe('total');
        if (dist === 'shown') {
          const d = /** @type {number[]} */ (l.dist);
          expect(close(d[0], total[1]), `${what}: the Distribution row below the total`).toBe(true);
          expect(l.shows.dist, `${what}: the Distribution row on top`).toBe('distrow');
        } else expect(l.dist, `${what}: no Distribution row`).toBeNull();
        expect(/** @type {number} */ (l.lastBottom), `${what}: the last row in the frame`).toBeLessThanOrEqual(l.frame.bottom + 0.5);
        expect(/** @type {number} */ (l.status), `${what}: the status line below the frame`).toBeGreaterThanOrEqual(l.frame.bottom);
        // The stuck rows, rules included, cover what scrolls beneath them: they look the same at any depth. The frame's
        // rounded corners, anti-aliased over whatever lies beneath, are left out.
        const frameBox = /** @type {{ x: number, width: number }} */ (await page.locator('.portfolio-table .tblwrap').boundingBox());
        const stuckBottom = Math.floor(dist === 'shown' ? /** @type {number[]} */ (l.dist)[1] : total[1]);
        const clip = { x: frameBox.x + 10, y: Math.ceil(l.frame.top), width: frameBox.width - 20, height: stuckBottom - Math.ceil(l.frame.top) };
        const at = async (/** @type {number} */ depth) => {
          await page.locator('.portfolio-table .tblwrap').evaluate((f, d) => { f.scrollTop = d; }, depth);
          await page.mouse.move(0, 0);
          return page.screenshot({ clip });
        };
        expect((await at(40)).equals(await at(100_000)), `${what}: the stuck rows the same scrolled 40px and to the foot`).toBe(true);
      }
    }
  }
  // One study's table keeps its own height; a short window keeps the frame at 240px and scrolls the page.
  await page.setViewportSize({ width: 1440, height: 640 });
  await page.goto('about:blank');
  await app.open(`#view=detailed&filter.study=${studies[2].StudyID}`);
  const one = await layout();
  expect([one.frame.scrolls, close(one.frame.height, one.frame.table + 2)], 'one study: the frame as tall as its table').toEqual([false, true]);
  await page.setViewportSize({ width: 1440, height: 360 });
  await page.goto('about:blank');
  await app.open('#view=detailed');
  const short = await layout();
  expect(short.frame.height, 'a short window: the frame\'s minimum').toBeGreaterThanOrEqual(240);
  expect(short.page[0], 'a short window: the page scrolls').toBeGreaterThan(short.page[1]);
});

/**
 * Where the frame's view lies, clear of its stuck rows and first column, and the focused element's box when it is in the
 * table: [top, right, bottom, left] each.
 * @param {Page} page
 */
const focusSeen = (page) =>
  page.evaluate(() => {
    const frame = /** @type {HTMLElement} */ (document.querySelector('.portfolio-table .tblwrap'));
    const f = frame.getBoundingClientRect();
    const rect = (/** @type {string} */ s) => document.querySelector(`.portfolio-table table.po ${s}`)?.getBoundingClientRect() ?? null;
    const top = Math.max(...['thead th.grp', 'tr.total td.grp', 'tr.distrow td.grp'].map((s) => rect(s)?.bottom ?? 0));
    const left = /** @type {DOMRect} */ (rect('thead th.grp')).right;
    const view = [top, f.left + frame.clientLeft + frame.clientWidth, f.top + frame.clientTop + frame.clientHeight, left];
    const a = document.activeElement;
    if (!a?.closest('table.po')) return { view, focus: null, label: a?.textContent?.trim() ?? '', first: false };
    const r = a.getBoundingClientRect();
    return { view, focus: [r.top, r.right, r.bottom, r.left], label: `${a.closest('tr')?.getAttribute('data-hl')} ${a.textContent?.trim()}`, first: Boolean(a.closest('td.grp')) };
  });

test('62.12: keyboard focus reaching a link under the stuck rows, or under the first column, scrolls it clear of them (#62)', async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 520 });
  const sf = /** @type {any} */ (byAbbr.get('SF')).MetricID;
  await app.open('#view=detailed', { portfolio: (/** @type {any} */ p) => {
    p.reportBase = 'https://reports.example.org/cod/';
    for (const m of p.metrics) if (m.MetricID === sf) m.ReportLink = 'studies/{StudyID}/sf.html';
  } });
  const frame = page.locator('.portfolio-table .tblwrap');
  const rows = page.locator(`${TABLE} tr.study`);
  const at = () => frame.evaluate((f) => [f.scrollTop, f.scrollLeft]);
  /** @param {string} what */
  const clear = async (what) => {
    const s = await focusSeen(page);
    const [t, r, b, l] = /** @type {number[]} */ (s.focus);
    const [vt, vr, vb, vl] = s.view;
    expect(t >= vt - 0.5 && b <= vb + 0.5, `${what}, ${s.label}: clear of the stuck rows, ${t}–${b} in ${vt}–${vb}`).toBe(true);
    if (!s.first) expect(l >= vl - 0.5 && r <= vr + 0.5, `${what}, ${s.label}: clear of the first column, ${l}–${r} in ${vl}–${vr}`).toBe(true);
  };

  // Down: a row wholly under the stuck rows, the next reaching 1px under them, its name in view; Shift+Tab from that
  // name reaches the covered row's last link.
  const k = 5;
  await frame.evaluate((f, k) => {
    const stuck = /** @type {DOMRect} */ (f.querySelector('tr.distrow td.grp')?.getBoundingClientRect()).bottom;
    f.scrollTop += f.querySelectorAll('tr.study')[k].getBoundingClientRect().top - stuck + 1;
  }, k);
  const stuckBottom = (await focusSeen(page)).view[0];
  const frameTop = /** @type {{ y: number }} */ (await frame.boundingBox()).y;
  const above = /** @type {{ y: number, height: number }} */ (await rows.nth(k - 1).boundingBox());
  expect(above.y >= frameTop && above.y + above.height <= stuckBottom + 0.5, 'the row above lies wholly under the stuck rows').toBe(true);
  const before = await at();
  await rows.nth(k).locator('a[data-study]').focus();
  expect(await at(), 'the next row\'s name, in view, moves nothing').toEqual(before);
  await page.keyboard.press('Shift+Tab');
  await clear('Shift+Tab into a row under the stuck rows');

  // Across: the row's SF link wholly under the first column; Shift+Tab from the row's next link reaches it.
  const row = rows.nth(k);
  const sfLink = row.locator('a.cell').first();
  expect(await sfLink.getAttribute('href'), 'the row\'s first linked cell is SF').toContain('/sf.html');
  await frame.evaluate((f, k) => {
    const a = /** @type {Element} */ (f.querySelectorAll('tr.study')[k].querySelector('a.cell'));
    const first = /** @type {DOMRect} */ (f.querySelector('thead th.grp')?.getBoundingClientRect());
    const r = a.getBoundingClientRect();
    f.scrollLeft += r.left - (first.right - r.width - 10);
  }, k);
  const under = await sfLink.evaluate((a) => [a.getBoundingClientRect().left, a.getBoundingClientRect().right, /** @type {DOMRect} */ (document.querySelector('.portfolio-table table.po thead th.grp')?.getBoundingClientRect()).right]);
  expect(under[1] <= under[2], `the SF link under the first column: ${under[0]}–${under[1]}, the column ends at ${under[2]}`).toBe(true);
  await row.locator('a.cell').nth(1).focus();
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => document.activeElement?.getAttribute('href') ?? ''), 'SF reached').toContain('/sf.html');
  await clear('Shift+Tab into a link under the first column');
});

test('62.12: when long headings make the stuck rows tall, a short window\'s frame still leaves about three study rows below them (#62)', async ({ app, page }) => {
  await page.setViewportSize({ width: 1440, height: 360 });
  const long = 'Disposition of every participant screened, enrolled, randomised, treated and followed to the end of the study';
  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config.groups[0].name = long) }, '#view=detailed&labels=full');
  await page.locator('#app > .layout').waitFor();
  await expect(page.locator(`${TABLE} th.bandh[data-band="${long}"]`)).toHaveCount(1);
  const s = await focusSeen(page);
  const frameTop = /** @type {number} */ ((await page.locator('.portfolio-table .tblwrap').boundingBox())?.y);
  const [stuckBottom, , viewBottom] = s.view;
  expect(stuckBottom - frameTop, 'the stuck rows, taller than 240px leaves room for').toBeGreaterThan(120);
  expect(viewBottom - stuckBottom, 'room below them').toBeGreaterThanOrEqual(119.5);
  expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), 'the page scrolls').toBe(true);
});

test('62.13: every piece of text in the row, the legend and the hovers renders at 12px or more; in both themes, cell text has at least 4.5:1 contrast on each outlier tint, ▲▼ on, in Detailed and Compact (#62)', async ({ app, page }) => {
  await app.open('#view=detailed');
  const size = (/** @type {string} */ selector) => page.locator(selector).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(await size(`${TABLE} tr.distrow td.grp`), 'the row\'s label').toBeGreaterThanOrEqual(12);
  expect(await size('.portfolio-table .showing .oleg'), 'the legend').toBeGreaterThanOrEqual(12);
  const tip = page.locator('#gsm-tooltip');
  for (const [what, target] of /** @type {Array<[string, import('@playwright/test').Locator]>} */ ([
    ['a mark', page.locator(`${TABLE} svg.dist circle.mk`).first()],
    ['a plot', page.locator(`${TABLE} svg.dist rect.hit`).first()],
    ['the legend', page.locator('.portfolio-table .showing .oleg')],
  ])) {
    await target.hover({ force: true });
    await expect(tip, what).toBeVisible();
    const sizes = await tip.evaluate((t) => [t, ...t.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize)));
    expect(Math.min(...sizes), `${what}'s hover, its smallest text`).toBeGreaterThanOrEqual(12);
  }
  for (const theme of ['light', 'dark']) {
    for (const view of ['detailed', 'compact']) {
      await page.goto('about:blank');
      await app.open(`#view=${view}&theme=${theme}&demph=on`);
      const scope = `${TABLE} tr.study :is(td.oh, td.ol, .otile.oh, .otile.ol)`;
      expect(await page.locator(scope).count(), `${theme} ${view}: tinted cells`).toBeGreaterThan(0);
      expect(await contrastFailures(page, scope), `${theme} ${view}`).toEqual([]);
    }
  }
});
