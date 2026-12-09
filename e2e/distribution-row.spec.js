// @ts-check
// #62: the Distribution row under the Portfolio total, the outliers it finds and how their cells show them.
import { expect, offered, readData, test } from './fixtures/app.js';
import { chooseView, closeControls, control } from './fixtures/controls.js';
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

test('62.01: with the row shown, in Detailed, Custom and Compact, a row labelled DISTRIBUTION sits directly below the Portfolio total, with one 12px plot per visible metric column, or per tile in Compact, and none under the population columns; the header keeps its height, and Row: Hidden removes the row (#62)', async ({ app, page }) => {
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
    expect(Math.abs(row.height - 15), `${view}: the row adds about 15px, ${row.height}`).toBeLessThanOrEqual(1);
    expect([row.popPlots, row.popText], `${view}: nothing under the population columns`).toEqual([0, '']);
    const seen = await plots(page);
    expect(seen.map((p) => p.metric), `${view}: a plot per visible metric`).toEqual(expect.arrayContaining(metrics.map((m) => m.MetricID)));
    expect(seen, view).toHaveLength(metrics.length);
    const width = view === 'compact' ? row.tile : 60;
    expect(seen.every((p) => p.height === 12 && p.width === width), `${view}: each plot 12px high and ${width}px wide`).toBe(true);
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

test('62.10: hovering a study row lights its marks in every plot; hovering a mark lights its row and shows its study, metric, value with n / d, the portfolio and the difference, and whether it is an outlier; away from the marks a plot\'s hover is its summary and accessible name; neither changes the highlight (#62)', async ({ app, page }) => {
  await app.open('#view=detailed');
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

  const sdsc = byAbbr.get('SDSC');
  const f = columnFences(readData, studies, sdsc.MetricID);
  const id = /** @type {string} */ (f.above[0] ?? f.below[0]);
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
    `${id} ${study.params.nickname} · SDSC`,
    `${(s.value * 100).toFixed(1)}% ${countText(s.numerator)} / ${countText(s.denominator)}`,
    `Portfolio ${(/** @type {number} */ (total.rate) * 100).toFixed(1)}% · ${diff >= 0 ? '+' : '−'}${Math.abs(diff)}%`,
    f.above.includes(id) ? 'Outlier above: beyond Q3 + 1.5 × IQR' : 'Outlier below: beyond Q1 − 1.5 × IQR',
  ]);

  // A point more than 9px from every mark, if the plot has one.
  const plot = page.locator(`${TABLE} svg.dist`).filter({ has: page.locator('circle') });
  const spot = await plot.evaluateAll((svgs) => {
    for (const [i, svg] of svgs.entries()) {
      const xs = [...svg.querySelectorAll('[data-study]')].map((c) => Number(c.getAttribute('data-x')));
      const width = Number(svg.getAttribute('width'));
      for (let x = 1; x < width; x++) if (xs.every((v) => Math.abs(v - x) > 9.5)) return { i, x, label: svg.getAttribute('aria-label') };
    }
    return null;
  });
  expect(spot, 'some plot has room away from its marks').not.toBeNull();
  const { i, x, label } = /** @type {{ i: number, x: number, label: string }} */ (spot);
  await plot.nth(i).hover({ position: { x, y: 6 }, force: true });
  await expect(tip, 'the plot\'s summary').toHaveText(label);
  expect(label).toMatch(/^\S+ across \d+ studies, \S+ to \S+; portfolio \S+$/);
  await expect(page.locator(`${TABLE} tr.study.hl`), 'away from the marks, no row lit').toHaveCount(0);
  expect(page.url(), 'the address is unchanged').toBe(before);
  await expect(page.locator(`${TABLE} tr.study.sel`), 'no study highlighted').toHaveCount(0);
});

test('62.10: a plot\'s hover shows its summary and its marks\' hovers as text, an abbreviation with <, </i> and & included (#62)', async ({ app, page }) => {
  /** A point in some plot more than 9px from every mark: its metric and x. */
  const room = () =>
    page.locator(`${TABLE} svg.dist`).evaluateAll((svgs) => {
      for (const svg of svgs) {
        const xs = [...svg.querySelectorAll('[data-study]')].map((c) => Number(c.getAttribute('data-x')));
        for (let x = 1; x < Number(svg.getAttribute('width')); x++) if (xs.length && xs.every((v) => Math.abs(v - x) > 9.5)) return { metric: svg.getAttribute('data-metric'), x };
      }
      return null;
    });
  await app.open('#view=detailed');
  const spot = await room();
  expect(spot, 'some plot has room away from its marks').not.toBeNull();
  const { metric, x } = /** @type {{ metric: string, x: number }} */ (spot);
  const odd = 'S<i>F</i> & <b>';
  await page.goto('about:blank');
  await app.open('#view=detailed', { portfolio: (/** @type {any} */ manifest) => void (manifest.metrics.find((/** @type {any} */ m) => m.MetricID === metric).Abbreviation = odd) });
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
  const seen = [await pressed('dist'), await pop.locator('select[data-dtype]').inputValue(), await pressed('dout'), await pressed('demph')];
  await closeControls(page);
  return seen;
};

test('62.11: Row, Type, Outlier colors and ▲▼ marks survive a reload, a study link and its back link, and come back from the saved view; Reset restores their defaults; an unknown value in the address keeps the saved view (#62)', async ({ app, page }) => {
  await app.open();
  expect(await settingsSeen(page), 'the defaults').toEqual(['shown', 'box', 'on', 'off']);
  await control(page, 'select[data-dtype]').selectOption('beeswarm');
  await control(page, 'button[data-dist="hidden"]').click();
  await control(page, 'button[data-dout="off"]').click();
  await control(page, 'button[data-demph="on"]').click();
  const chosen = ['hidden', 'beeswarm', 'off', 'on'];
  expect(['dist', 'dtype', 'dout', 'demph'].map((k) => address(page).get(k)), 'the address').toEqual(chosen);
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
  expect(['dist', 'dtype', 'dout', 'demph'].map((k) => carried.get(k)), 'the back link').toEqual(chosen);
  await back.click();
  await page.locator('#app > .layout').waitFor();
  await kept('after a study report and its back link');
  await control(page, 'button[data-reset]').click();
  expect(await settingsSeen(page), 'after Reset').toEqual(['shown', 'box', 'on', 'off']);
  expect(['dist', 'dtype', 'dout', 'demph'].some((k) => address(page).has(k)), 'after Reset, the address').toBe(false);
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
