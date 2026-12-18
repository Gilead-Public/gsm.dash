// @ts-check
// #48: the study page's header names its latest snapshot; each card's header carries the value and n / N on its right,
// whose hover names both, and its sections name their totals; status values show their counts; notes sit behind a
// footer marker; and the grid holds up to the Admin panel's cards per row. Expected values come from test/qual/.
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('../test/qual/pooling.js').StudyEntry} StudyEntry */
import { expectedView } from '../test/qual/distributions.js';
import { latestSnapshot, pooled } from '../test/qual/pooling.js';
import { expect, readData, test } from './fixtures/app.js';
import { chooseAdmin } from './fixtures/controls.js';
import { card, CHARTS, DEFAULT_CARDS, DEFAULT_PANELS, panelOf, SEPARATE, SHOWN, TRACKER_CARDS, valueOf } from './fixtures/tiles.js';

const portfolio = readData('portfolio.json');
/** @type {StudyEntry[]} */
const studies = portfolio.studies;
const study = studies[0];
const snapshot = readData(study.files[latestSnapshot(study)]);
/** @param {string} id */
const metricOf = (id) => portfolio.metrics.find((/** @type {any} */ m) => m.ID === id);
/** The breakdown options every example study document carries (examples/study-view.yaml). */
const CONFIG = /** @type {Record<string, any>} */ (readData('study-view.json').breakdowns);
const BREAKDOWNS = TRACKER_CARDS.filter((c) => c.kind === 'bars');
const CATEGORY = DEFAULT_PANELS.filter((p) => p.metrics.length > 1);
/** The panels the Admin panel's Separate splits by widget (#46); every other panel splits by metric with Combine off. */
const BY_WIDGET = ['eligibility', 'premature-deaths'];
const int = (/** @type {number} */ x) => x.toLocaleString('en-US');
const pct = (/** @type {number} */ x) => `${(x * 100).toFixed(1)}%`;
/** Exposure days as 28-day periods, to one decimal, rounded from the unrounded sum. @param {number} days */
const periods = (days) => (Math.round((days / 28) * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * One breakdown's section, as the fixture and configuration give it.
 * @param {(typeof TRACKER_CARDS)[number]} c
 */
function sectionFor(c) {
  const m = metricOf(c.metric);
  const rows = snapshot.distributions.filter((/** @type {any} */ d) => d.MetricID === m.MetricID && `${d.Source}:${d.Variable}` === c.section);
  return expectedView(rows, CONFIG[m.ID])[0];
}

test('48.01: for a study with several snapshots and one with one, the header reads "Latest snapshot: <date>", and there is no visit slider (#48)', async ({ app, page }) => {
  await app.openStudy(study.StudyID);
  await expect(page.locator('.dd-head')).toContainText(`Latest snapshot: ${latestSnapshot(study)}`);
  const last = latestSnapshot(study);
  await app.openReport(study.StudyID, {
    document: (doc) => {
      doc.study.snapshots = [last];
      doc.snapshots = doc.snapshots.filter((/** @type {{ SnapshotDate: string }} */ s) => s.SnapshotDate === last);
    },
  });
  await expect(page.locator('.dd-head')).toContainText(`Latest snapshot: ${last}`);
  for (const id of [study.StudyID, studies[3].StudyID]) {
    if (id !== study.StudyID) await app.openStudy(id);
    await expect(page.locator('input[type="range"], [data-visit]'), id).toHaveCount(0);
    expect(await page.locator('.dd-head').innerText(), id).not.toMatch(/\bvisit\b|extract/i);
  }
  await expect(page.locator('.dd-head')).toContainText(`Latest snapshot: ${latestSnapshot(studies[3])}`);
});

test('48.02: each card\'s header shows its title on the left and, behind a rule on the right, the value over n / N, with no status tag, trend graph or abbreviation; on a panel with several metrics each metric\'s block does, under the panel\'s title; the title\'s hover holds the abbreviation and MetricID (#48)', async ({ app, page }) => {
  await app.openStudy(study.StudyID);
  const rows = await page.locator('.tiles.cards > .card.panel.category .panel-block').evaluateAll((blocks) =>
    blocks.map((p) => {
      const name = p.querySelector(':scope > .part-head .name')?.getBoundingClientRect();
      const box = p.querySelector(':scope > .part-head .card-value');
      const value = box?.getBoundingClientRect();
      const big = box?.querySelector('.big');
      const nd = box?.querySelector('.card-nd');
      const st = box ? getComputedStyle(box) : null;
      return {
        id: p.getAttribute('data-block'),
        right: Boolean(name && value && value.left >= name.right - 0.5),
        rule: st ? Number.parseFloat(st.borderLeftWidth) >= 1 && st.borderLeftStyle !== 'none' : false,
        stacked: Boolean(big && nd && nd.getBoundingClientRect().top >= big.getBoundingClientRect().bottom - 2),
        title: p.querySelector(':scope > .part-head .name')?.textContent?.trim(),
      };
    }),
  );
  expect(rows, 'by default, each metric\'s block of a panel with several').toEqual(CATEGORY.flatMap((p) => p.metrics.map((m) => ({ id: m.metric, right: true, rule: true, stacked: true, title: metricOf(m.metric).Metric }))));
  /** Every card's header, as drawn. */
  const headsShown = () =>
    page.locator('.tiles.cards > .card').evaluateAll((cards) =>
      cards.map((c) => {
        const name = /** @type {Element} */ (c.querySelector(':scope > .tile-head .name')).getBoundingClientRect();
        const box = c.querySelector(':scope > .tile-head .card-value');
        const value = box?.getBoundingClientRect();
        const big = box?.querySelector('.big');
        const nd = box?.querySelector('.card-nd');
        const st = box ? getComputedStyle(box) : null;
        const head = getComputedStyle(/** @type {Element} */ (c.querySelector(':scope > .tile-head')));
        return {
          id: c.getAttribute('data-panel'),
          title: c.querySelector(':scope > .tile-head .name')?.textContent?.trim(),
          right: Boolean(value && value.left >= name.right - 0.5),
          rule: st ? Number.parseFloat(st.borderLeftWidth) >= 1 && st.borderLeftStyle !== 'none' : false,
          big: big ? [getComputedStyle(big).fontSize, getComputedStyle(big).fontWeight] : null,
          stacked: Boolean(big && nd && nd.getBoundingClientRect().top >= big.getBoundingClientRect().bottom - 2),
          small: nd ? Number.parseFloat(getComputedStyle(nd).fontSize) >= 12 : false,
          extras: c.querySelectorAll('.pill, .spark, .abbr, svg').length,
          pad: [head.paddingTop, head.paddingBottom],
          gap: st ? st.rowGap : null,
        };
      }),
    );
  const withValue = (/** @type {string | null} */ id, /** @type {string | undefined} */ title) => ({ id, title, right: true, rule: true, big: ['20px', '700'], stacked: true, small: true, extras: 0, pad: ['7px', '7px'], gap: '1px' });
  expect(await headsShown(), 'by default: a one-metric panel\'s header has its value, a panel with several its title alone').toEqual(
    DEFAULT_PANELS.map((p) => (p.metrics.length > 1 ? { id: p.id, title: p.title, right: false, rule: false, big: null, stacked: false, small: false, extras: 0, pad: ['0px', '0px'], gap: null } : withValue(p.id, p.title))),
  );

  await page.goto('about:blank');
  await app.openStudy(study.StudyID, undefined, SEPARATE);
  const heads = await headsShown();
  expect(heads.map((h) => h.id), 'apart: a card per widget of the two panels, and per metric of any other').toEqual(
    DEFAULT_PANELS.flatMap((p) => (BY_WIDGET.includes(p.id) ? p.metrics.flatMap((m) => m.widgets) : p.metrics.length > 1 ? p.metrics.map((m) => `${p.id}:${m.metric}`) : [p.id])),
  );
  for (const h of heads) expect(h, String(h.id)).toEqual(withValue(h.id, h.title));
  for (const c of [BREAKDOWNS[0], TRACKER_CARDS.find((x) => x.kind === 'kri' && CATEGORY.some((p) => p.id === x.panel))]) {
    const m = metricOf(/** @type {any} */ (c).metric);
    await panelOf(page, /** @type {any} */ (c).id).locator(':scope > .tile-head .name').hover();
    await expect(page.locator('#gsm-tooltip'), /** @type {any} */ (c).id).toContainText(`${m.Abbreviation} · ${m.ID}`);
    await page.mouse.move(0, 0);
  }
  await page.goto('about:blank');
  await app.openStudy(study.StudyID);
  const inBlock = metricOf(CATEGORY[0].metrics[0].metric);
  await page.locator(`.panel-block[data-block="${CATEGORY[0].metrics[0].metric}"] > .part-head .name`).hover();
  await expect(page.locator('#gsm-tooltip'), 'a block\'s title').toContainText(`${inBlock.Abbreviation} · ${inBlock.ID}`);
});

test('48.03: each metric\'s value hover names n and N with the catalog\'s labels, N in the unit shown: per 28 days, 28-day periods of exposure with the exposure days beside them, never N in days; every number equals an independent computation (#48)', async ({ app, page }) => {
  await app.openStudy(study.StudyID);
  const tip = page.locator('#gsm-tooltip');
  let per28 = 0;
  for (const c of DEFAULT_CARDS) {
    const m = metricOf(c.metric);
    const p = pooled(readData, [study], m.MetricID, null);
    const isPer28 = m.Display === 'per_28d';
    const N = isPer28 ? periods(p.denominator) : int(p.denominator);
    const value = valueOf(page, c.id);
    await expect(value, `${c.id}: one value for its metric`).toHaveCount(1);
    await expect(value.locator('.card-nd'), c.id).toHaveText(`${int(p.numerator)} / ${N}`);
    await value.hover();
    await expect(tip, c.id).toBeVisible();
    const lines = (await tip.innerText()).split('\n').map((l) => l.trim());
    const second = isPer28 ? `${N} · 28-day periods of exposure (${int(p.denominator)} exposure days)` : `${N} · ${m.Denominator}`;
    expect(lines.slice(1), c.id).toEqual([`${int(p.numerator)} · ${m.Numerator}`, second]);
    if (isPer28) {
      expect(lines.join(' '), `${c.id}: N is never named in days`).not.toContain(m.Denominator);
      per28++;
    }
    await page.mouse.move(0, 0);
  }
  expect(per28, 'per-28-day metrics checked').toBeGreaterThan(0);
});

test('48.04: each breakdown section\'s title and its unit, % or n, share a row, a long title included; hovering the row shows the title, the section\'s total and what each bar shows, the total being the header\'s N for a status section and its n for a reason section, or more for the I/E criteria, which count criteria not met (#48)', async ({ app, page }) => {
  await app.openStudy(study.StudyID, undefined, `#${SHOWN}`);
  const tip = page.locator('#gsm-tooltip');
  const counted = { Numerator: 0, Denominator: 0 };
  for (const c of BREAKDOWNS) {
    const want = sectionFor(c);
    const sec = card(page, c.id).locator('.dist-sec');
    const [title, unit] = await Promise.all([sec.locator('.sub-h').boundingBox(), sec.locator('.dist-cols').boundingBox()]);
    const t = /** @type {{ x: number, y: number, width: number, height: number }} */ (title);
    const u = /** @type {{ x: number, y: number, width: number, height: number }} */ (unit);
    expect(u.y < t.y + t.height && t.y < u.y + u.height && u.x >= t.x + t.width - 0.5, `${c.id}: title and unit share a row`).toBe(true);
    await expect(sec.locator('.dist-cols'), `${c.id}: the unit alone`).toHaveText(want.display === 'percent' ? '%' : 'n');
    await sec.locator('.sub-h').hover();
    await expect(tip, c.id).toBeVisible();
    const lines = (await tip.innerText()).split('\n').map((l) => l.trim());
    expect(lines[0], `${c.id}: the hover's title`).toBe(want.title);
    expect(lines[1], c.id).toMatch(want.display === 'percent' ? /^% of [\d,]+ \S/ : /^n of [\d,]+ \S/);
    expect(lines[2], c.id).toBe(want.display === 'percent' ? 'Each bar: its share, then its count' : 'Each bar: its count');
    const total = Number(lines[1].split(' ')[2].replace(/,/g, ''));
    expect(total, `${c.id}: the fixture's total`).toBe(want.Total);
    const [n, N] = (await valueOf(page, c.id).locator('.card-nd').innerText()).split(' / ').map((x) => Number(x.replace(/,/g, '')));
    if (c.section === 'Numerator:ietestcd') expect(total, `${c.id}: criteria, at least one per ineligible participant`).toBeGreaterThanOrEqual(n);
    else expect(total, `${c.id}: the header's ${want.display === 'percent' ? 'N' : 'n'}`).toBe(want.display === 'percent' ? N : n);
    await page.mouse.move(0, 0);
    counted[/** @type {'Numerator' | 'Denominator'} */ (want.Source)]++;
  }
  expect([counted.Denominator > 0, counted.Numerator > 0], 'status and reason sections checked').toEqual([true, true]);
});

test('48.05: each status section\'s bars show a percentage and a count, both equal to an independent recount; reason sections show counts only (#48)', async ({ app, page }) => {
  await app.openStudy(study.StudyID, undefined, `#${SHOWN}`);
  let status = 0;
  for (const c of BREAKDOWNS) {
    const want = sectionFor(c);
    const rows = await card(page, c.id).locator('.dist-row').evaluateAll((els) => els.map((r) => [r.querySelector('.lbl')?.textContent?.trim(), r.querySelector('.v')?.textContent?.replace(/\s+/g, ' ').trim()]));
    const shown = want.bars.filter((/** @type {any} */ b) => rows.some(([label]) => label === b.label));
    expect(shown.length, `${c.id}: bars shown`).toBeGreaterThan(0);
    for (const b of shown) {
      const seen = rows.find(([label]) => label === b.label)?.[1];
      expect(seen, `${c.id} ${b.label}`).toBe(want.display === 'percent' ? `${pct(/** @type {number} */ (b.percent))} (${int(b.count)})` : int(b.count));
    }
    if (want.display === 'percent') status++;
  }
  expect(status, 'status sections checked').toBeGreaterThan(0);
});

test('48.06: a card with notes has a "* Notes" marker in its footer, whose hover and keyboard focus show them in full, every breakdown\'s of a panel together, and blur or Escape hide; no note stays in the body, and a card without notes has no marker (#48)', async ({ app, page }) => {
  const tip = page.locator('#gsm-tooltip');
  /** @param {(typeof BREAKDOWNS)[number]} c */
  const notesFor = (c) => {
    const want = sectionFor(c);
    return [
      ...(want.notes.multi ? [`A participant can fall in more than one category, so the counts add up to more than ${int(want.Total)}.`] : []),
      ...(want.notes.notRecorded ? ['Not recorded: the source value was blank.'] : []),
    ];
  };
  /** Each card as the page shows it, by a widget it holds, with the notes of every breakdown in it. */
  const check = async (/** @type {string} */ where, /** @type {Array<{ widget: string, breakdowns: typeof BREAKDOWNS }>} */ cards) => {
    let [withNotes, without] = [0, 0];
    for (const { widget, breakdowns } of cards) {
      const panel = panelOf(page, widget);
      const id = `${where}, ${widget}`;
      await expect(panel, id).toHaveCount(1);
      const notes = [...new Set(breakdowns.flatMap(notesFor))];
      const marker = panel.locator(':scope > .tile-foot .notes');
      expect(await panel.locator(':scope > .tile-body').innerText(), `${id}: the body`).not.toMatch(/participant can fall|source value was blank/);
      if (!notes.length) {
        await expect(marker, `${id}: no marker`).toHaveCount(0);
        without++;
        continue;
      }
      withNotes++;
      await expect(marker, id).toHaveText('* Notes');
      await marker.hover();
      expect((await tip.innerText()).split('\n'), `${id}: hover`).toEqual(notes);
      await page.mouse.move(0, 0);
      await expect(tip).toBeHidden();
      // Keyboard only: focus the element before the marker, then Tab onto it.
      await marker.evaluate((el) => {
        const focusable = [...document.querySelectorAll('a[href], button:not([disabled]), input, select')].filter((e) => /** @type {HTMLElement} */ (e).offsetParent !== null);
        /** @type {HTMLElement} */ (focusable[focusable.indexOf(el) - 1]).focus();
      });
      await page.keyboard.press('Tab');
      await expect(marker, `${id}: focused by Tab`).toBeFocused();
      await expect(tip, `${id}: focus`).toBeVisible();
      expect((await tip.innerText()).split('\n'), `${id}: focus`).toEqual(notes);
      await page.keyboard.press('Escape');
      await expect(tip, `${id}: Escape`).toBeHidden();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(tip, `${id}: focused again`).toBeVisible();
      await marker.evaluate((el) => /** @type {HTMLElement} */ (el).blur());
      await expect(tip, `${id}: blur`).toBeHidden();
    }
    expect([withNotes > 0, without > 0], `${where}: cards with notes and without checked`).toEqual([true, true]);
  };
  await app.openStudy(study.StudyID);
  await check('by default', DEFAULT_PANELS.map((p) => ({ widget: p.metrics[0].widgets[0], breakdowns: BREAKDOWNS.filter((c) => c.panel === p.id) })));
  await page.goto('about:blank');
  await app.openStudy(study.StudyID, undefined, SEPARATE);
  await check(
    'apart',
    TRACKER_CARDS.filter((c) => BY_WIDGET.includes(c.panel) || c.kind === 'kri').map((c) => ({
      widget: c.id,
      breakdowns: BREAKDOWNS.filter((b) => (BY_WIDGET.includes(c.panel) ? b.id === c.id : b.metric === c.metric)),
    })),
  );
});

test('48.07: each row holds the smaller of the Admin panel\'s maximum and the 320px cards that fit on a page at most 1,720px wide, every card the same height and, but the Side by side panels two columns wide, the same width (#48)', async ({ app, page }) => {
  for (const [width, perrow, columns] of /** @type {Array<[number, string | null, number]>} */ ([[1440, null, 4], [1440, '3', 3], [1440, '5', 4], [1920, '5', 5], [1920, null, 4], [1280, null, 3], [1000, null, 2]])) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, perrow ? `#perrow=${perrow}` : '');
    const seen = await page.locator('.tiles.cards').evaluate((grid) => {
      const cards = [...grid.querySelectorAll(':scope > .card')];
      const boxes = cards.map((c) => c.getBoundingClientRect());
      const single = cards.filter((c) => !c.classList.contains('wide')).map((c) => c.getBoundingClientRect().width);
      const gap = Number.parseFloat(getComputedStyle(grid).columnGap);
      return {
        // The grid's own columns: with Side by side panels, no card need start in each.
        columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        heights: new Set(boxes.map((b) => b.height.toFixed(1))).size,
        widths: new Set(single.map((w) => w.toFixed(1))).size,
        wide: cards.filter((c) => c.classList.contains('wide')).map((c) => Math.abs(c.getBoundingClientRect().width - (2 * single[0] + gap)) < 1),
        width: Math.min(...single),
        page: /** @type {Element} */ (document.querySelector('.wrap')).getBoundingClientRect().width,
      };
    });
    const where = `${width}px, maximum ${perrow ?? 'default'}`;
    expect(seen.columns, where).toBe(columns);
    expect([seen.heights, seen.widths], `${where}: one card height, and one width for a single card`).toEqual([1, 1]);
    expect(seen.wide, `${where}: each Side by side panel, two columns and the gap between them`).toEqual(DEFAULT_PANELS.filter((p) => p.layout === 'wide').map(() => true));
    expect(seen.width, `${where}: at least 320px`).toBeGreaterThanOrEqual(320);
    expect(seen.page, `${where}: a page at most 1,720px wide`).toBeLessThanOrEqual(Math.min(width, 1720));
  }
});

test('48.08: the study page\'s header, card grid and card headers, for visual comparison with this issue\'s Scope and the review\'s header mockup (#48)', async ({ app, page, evidence }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.openStudy(study.StudyID);
  await evidence.shot(page, 'the study page at 1440px');
  await page.locator('.card.panel[data-panel="eligibility"] > .tile-head .card-value').hover();
  await evidence.shot(page, 'a value hover');
  await page.mouse.move(0, 0);
  await page.locator('.card.panel[data-panel="eligibility"] > .tile-foot .notes').hover();
  await evidence.shot(page, 'a card\'s notes');
});

test('48.09: at 3, 4 and 5 columns, with Fill gaps off, with a Side by side panel that leaves a row\'s last place empty, with the two panels Stacked, and, with Charts on, with a Charts panel open, the cards read in the configuration\'s order across and down the grid (#48)', async ({ app, page }) => {
  /** The grid's items in reading order, top row first and left to right, by their place in the page. */
  const reading = () =>
    page.locator('.tiles.cards > *').evaluateAll((els) =>
      els
        .map((e, i) => ({ i, r: e.getBoundingClientRect() }))
        .sort((a, b) => (Math.abs(a.r.top - b.r.top) > 1 ? a.r.top - b.r.top : a.r.left - b.r.left))
        .map((x) => x.i),
    );
  for (const [width, perrow, more] of /** @type {Array<[number, string, string]>} */ ([[1440, '3', ''], [1440, '3', '&eligibility=wide&deaths=wide'], [1440, '4', ''], [1920, '5', ''], [1440, '3', '&deaths=stacked&eligibility=stacked']])) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, `#perrow=${perrow}&cardfill=off${more}&${CHARTS}`);
    const count = await page.locator('.tiles.cards > *').count();
    expect(await reading(), `${perrow} columns${more}`).toEqual([...Array(count).keys()]);
    expect(await page.locator('.tiles.cards > .card.panel').evaluateAll((els) => els.map((e) => e.getAttribute('data-panel'))), `${perrow} columns${more}: the configuration's order`).toEqual(DEFAULT_PANELS.map((p) => p.id));
    if (more === '&eligibility=wide&deaths=wide') {
      // Two Side by side panels can't share a row of three, so the first row's last place stays empty.
      const [first, second] = await page.locator('.tiles.cards > .card.panel').evaluateAll((els) => els.slice(0, 2).map((e) => ({ wide: e.classList.contains('wide'), top: e.getBoundingClientRect().top, bottom: e.getBoundingClientRect().bottom })));
      expect([first.wide, second.wide, second.top >= first.bottom - 1], 'the first row holds one Side by side panel and an empty place').toEqual([true, true, true]);
    }
    await page.locator('[data-detail-metric]').first().click();
    await expect(page.locator('.tiles.cards > .detail')).toHaveCount(1);
    expect(await reading(), `${perrow} columns${more}, Charts open`).toEqual([...Array(count + 1).keys()]);
  }
});

/**
 * Each card header in the grid: its height, the height its title and value need with the header's padding and border,
 * and whether either is cut off or off centre. A one-metric card's header is its head; a combined card's is its eyebrow
 * In the band and the heads of its first metrics, the first row of heads in its body (#58). A card of KRIs alone is
 * left out in both modes.
 * @param {Page} page
 */
const cardHeads = (page) =>
  page.locator('.tiles.cards').evaluate((grid) =>
    [...grid.querySelectorAll(':scope > .card')].flatMap((card) => {
      if (card.classList.contains('kri-only')) return [];
      const head = /** @type {Element} */ (card.querySelector(':scope > .tile-head'));
      // Above the card (#46), a combined card's title sits above it, out of the flow.
      const above = getComputedStyle(head).position === 'absolute';
      const heads = [...card.querySelectorAll(':scope > .tile-body > .panel-block > .part-head')];
      const top = Math.min(...heads.map((h) => h.getBoundingClientRect().top));
      const joined = heads.filter((h) => Math.abs(h.getBoundingClientRect().top - top) <= 1);
      const measure = (/** @type {Element} */ h) => {
        const s = getComputedStyle(h);
        const box = h.getBoundingClientRect();
        const parts = [...h.children];
        const rects = parts.map((k) => k.getBoundingClientRect());
        const top = box.top + parseFloat(s.borderTopWidth) + parseFloat(s.paddingTop);
        const bottom = box.bottom - parseFloat(s.borderBottomWidth) - parseFloat(s.paddingBottom);
        const [from, to] = [Math.min(...rects.map((r) => r.top)), Math.max(...rects.map((r) => r.bottom))];
        return {
          height: box.height,
          needs: to - from + (box.height - (bottom - top)),
          cut: rects.some((r) => r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5) || parts.some((k) => k.scrollHeight > k.clientHeight + 1 || k.scrollWidth > k.clientWidth + 1),
          centred: Math.abs((from + to) / 2 - (top + bottom) / 2) <= 1,
        };
      };
      const none = { height: 0, needs: 0, cut: false, centred: true };
      const [own, ...leads] = above ? [none, ...joined.map(measure)] : [head, ...joined].map(measure);
      return [{
        title: head.querySelector('.name')?.textContent ?? '',
        height: own.height + Math.max(0, ...leads.map((l) => l.height)),
        needs: own.needs + Math.max(0, ...leads.map((l) => l.needs)),
        cut: own.cut || leads.some((l) => l.cut),
        centred: own.centred && leads.every((l) => l.centred),
      }];
    }),
  );

test('48.10: every card header in the grid, a combined card\'s with its first metrics\' heads, is one height, as tall as its tallest title or value needs and no taller, with nothing cut off, at 3, 4, 5 and 1 cards per row, with a long configured title, with similar KRIs apart and with Eligibility Separate, and back to its height after the window narrows and widens (#48)', async ({ app, page }) => {
  /** @param {string} where */
  const oneHeight = async (where) => {
    const heads = await cardHeads(page);
    expect(heads.length, `${where}: card headers`).toBeGreaterThan(1);
    const heights = heads.map((h) => h.height);
    expect(Math.max(...heights) - Math.min(...heights), `${where}: one height, within 1px`).toBeLessThanOrEqual(1);
    expect(Math.max(...heights), `${where}: no taller than the tallest header needs`).toBeLessThanOrEqual(Math.max(...heads.map((h) => h.needs)) + 1);
    expect(heads.filter((h) => h.cut).map((h) => h.title), `${where}: no title or value cut off`).toEqual([]);
    expect(heads.filter((h) => !h.centred).map((h) => h.title), `${where}: each title centred vertically`).toEqual([]);
    return heads;
  };

  const defaultCards = { above: 0, band: 0 };
  // Above the card, the default, and In the band (#46's Eyebrow); Above, a card of KRIs alone has no in-card header.
  for (const mode of ['above', 'band'])
  for (const [width, perrow, columns] of /** @type {Array<[number, string | null, number]>} */ ([[1440, '3', 3], [1440, null, 4], [1920, '5', 5], [600, null, 1]])) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, `#eyebrow=${mode}${perrow ? `&perrow=${perrow}` : ''}`);
    expect(await page.locator('.tiles.cards').evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length), `${width}px: cards per row`).toBe(columns);
    const heads = await oneHeight(`${mode}, ${columns} per row`);
    defaultCards[/** @type {'above' | 'band'} */ (mode)] = heads.length;
    // A panel of KRIs alone is left out: each of its heads is as tall as what it holds, not raised to the row's.
    const kriHeads = await page.locator('.tiles.cards > .card.kri-only .part-head').evaluateAll((hs) =>
      hs.map((h) => {
        const s = getComputedStyle(h);
        const rects = [...h.children].map((k) => k.getBoundingClientRect());
        const needs = Math.max(...rects.map((r) => r.bottom)) - Math.min(...rects.map((r) => r.top)) + parseFloat(s.paddingTop) + parseFloat(s.paddingBottom);
        return h.getBoundingClientRect().height - needs;
      }),
    );
    expect(kriHeads.length > 0 && kriHeads.every((extra) => extra <= 1), `${mode}, ${columns} per row: a panel of KRIs alone's heads at their own height (${kriHeads.map(Math.round)})`).toBe(true);
    if (mode === 'band') expect(heads.some((h) => h.needs < h.height - 4), `${columns} per row: a shorter header, such as a panel with several metrics, raised to the tallest`).toBe(true);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  const LONG = 'Study disposition and premature discontinuation follow-up';
  await page.goto('about:blank');
  await app.openReport(study.StudyID, { document: (/** @type {any} */ doc) => void (doc.panels.find((/** @type {any} */ p) => p.id === 'study-disposition').title = LONG) });
  const long = await oneHeight('a long configured title');
  expect(long.find((h) => h.title === LONG), 'the long title is shown').toBeDefined();
  // The long title wraps onto more lines at 4 per row than in one wide column: narrowing the window shrinks the
  // headers, and widening it again restores their height.
  const before = long[0].height;
  await page.setViewportSize({ width: 600, height: 900 });
  await expect.poll(() => page.locator('.tiles.cards').evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length)).toBe(1);
  // The grid's resize observer refits the cards after the window changes: wait for it before measuring.
  const settled = async () => { const heads = await cardHeads(page); return Math.max(...heads.map((h) => h.height)) - Math.max(...heads.map((h) => h.needs)); };
  await expect.poll(settled, { message: 'narrowed: the headers refit' }).toBeLessThanOrEqual(1);
  const narrow = await oneHeight('a long title, narrowed to one per row');
  expect(narrow[0].height, 'narrowed: the headers shrink with the title\'s fewer lines').toBeLessThan(before - 4);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(async () => (await cardHeads(page))[0].height, { message: 'widened again: back to its earlier height' }).toBeCloseTo(before, 0);
  await oneHeight('a long title, widened again');

  // Changed in place, without a reload: the Admin panel's cards per row and a panel's layout.
  await page.setViewportSize({ width: 1920, height: 900 });
  await chooseAdmin(page, 'perrow', '5');
  await expect.poll(settled, { message: '5 per row in place: the headers refit' }).toBeLessThanOrEqual(1);
  const five = (await oneHeight('a long title, 5 per row in place'))[0].height;
  await chooseAdmin(page, 'perrow', '3');
  await expect.poll(settled, { message: '3 per row in place: the headers refit' }).toBeLessThanOrEqual(1);
  expect((await oneHeight('a long title, 3 per row in place'))[0].height, '3 per row in place: the headers shrink with the wider cards').toBeLessThan(five - 4);
  await chooseAdmin(page, 'eligibility', 'separate');
  await expect.poll(settled, { message: 'Eligibility Separate in place: the headers refit' }).toBeLessThanOrEqual(1);
  await oneHeight('a long title, Eligibility Separate in place');
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  // A title so long that the shared header is taller than a card's set height: each card grows to hold its header,
  // its body's content and its footer, and no card overlaps the next.
  const HUGE = Array.from({ length: 50 }, () => 'premature discontinuation follow-up').join(' ');
  await page.setViewportSize({ width: 600, height: 900 });
  await page.goto('about:blank');
  // Each time the grid is given a card height, from the first render on: whether every card then holds its header, body
  // and footer. A breakdown given more room may show more rows and grow the cards again, but no step may cut a card
  // by more than that.
  await page.addInitScript(() => {
    const cut = /** @type {string[]} */ ([]);
    /** @type {any} */ (window).cardCuts = cut;
    new MutationObserver((records) => {
      for (const r of records) {
        const grid = /** @type {HTMLElement} */ (r.target);
        if (!grid.classList?.contains('cards') || !grid.style.getPropertyValue('--card-min')) continue;
        for (const c of grid.querySelectorAll(':scope > .card')) {
          const box = c.getBoundingClientRect();
          const body = c.querySelector(':scope > .tile-body');
          const out = [...c.querySelectorAll(':scope > .tile-head, :scope > .tile-foot')].some((p) => p.getBoundingClientRect().bottom > box.bottom + 1);
          // A breakdown already given its room may have added one more row, about 24px, for the next fit to take in.
          if (out || (body && body.scrollHeight > body.clientHeight + 30)) cut.push(`${grid.style.getPropertyValue('--card-min')}: card ${Math.round(box.height)}px, body ${body?.clientHeight}px of ${body?.scrollHeight}px`);
        }
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['style'] });
  });
  await app.openReport(study.StudyID, { document: (/** @type {any} */ doc) => void (doc.panels.find((/** @type {any} */ p) => p.id === 'study-disposition').title = HUGE) });
  const fits = () =>
    page.locator('.tiles.cards').evaluate((grid) => {
      const cards = [...grid.querySelectorAll(':scope > .card')];
      /** @type {string[]} */
      const problems = [];
      cards.forEach((c, i) => {
        const box = c.getBoundingClientRect();
        // With eyebrows above the cards (#46), a combined card's header sits in the room its row leaves above it.
        const room = Number.parseFloat(getComputedStyle(c).marginTop) || 0;
        for (const part of c.querySelectorAll(':scope > .tile-head, :scope > .tile-body, :scope > .tile-foot')) {
          const r = part.getBoundingClientRect();
          if (r.top < box.top - room - 1 || r.bottom > box.bottom + 1) problems.push(`card ${i + 1}: ${part.className} outside the card`);
        }
        const body = c.querySelector(':scope > .tile-body');
        if (body && body.scrollHeight > body.clientHeight + 1) problems.push(`card ${i + 1}: its body cut off`);
        const next = cards[i + 1];
        if (next && next.getBoundingClientRect().top < box.bottom - 1) problems.push(`card ${i + 2} overlaps card ${i + 1}`);
      });
      return problems;
    });
  await expect.poll(fits, { message: 'one per row, a very long title: every card holds its header, body and footer' }).toEqual([]);
  const setHeight = Number.parseFloat(await page.locator('.tiles.cards').evaluate((g) => getComputedStyle(g).getPropertyValue('--card-h')));
  expect((await cardHeads(page))[0].height, "the shared header is taller than a card's set height").toBeGreaterThan(setHeight);
  expect(await page.evaluate(() => [...new Set(/** @type {any} */ (window).cardCuts)]), 'every card height given holds every card\'s header, body and footer, from the first').toEqual([]);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.setViewportSize({ width: 1440, height: 900 });

  for (const [hash, where] of [['#combine=off', 'similar KRIs apart'], ['#eligibility=separate', 'Eligibility Separate'], ['#combine=off&eyebrow=band', 'similar KRIs apart, In the band'], ['#eligibility=separate&eyebrow=band', 'Eligibility Separate, In the band']]) {
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, hash);
    const heads = await oneHeight(where);
    expect(heads.length, `${where}: more cards than by default`).toBeGreaterThan(defaultCards[hash.includes('eyebrow=band') ? 'band' : 'above']);
  }
});

test('48.11: on a study report the back link, the study line and Config, Reset cards and Admin sit in one bar, one row at 1440px and two at 600px, that stays at the top of the window as the page scrolls, the report\'s header scrolling away and the cards passing beneath it, and its popovers open beneath the whole bar, over the cards and within the window, at the top of the page, after the report\'s header grows while one is open, and once the bar has stuck (#48)', async ({ app, page }) => {
  const FITS = { below: true, inside: true, over: true, reached: true };
  /** An open popover: beneath the whole bar, over the cards, within the window, its end reachable. @param {string} pop */
  const fit = (pop) =>
    page.locator(`#header-controls ${pop}`).evaluate((p) => {
      p.scrollTop = p.scrollHeight;
      const r = p.getBoundingClientRect();
      const bar = /** @type {Element} */ (document.querySelector('#app .study-bar')).getBoundingClientRect();
      const last = /** @type {Element} */ (p.lastElementChild).getBoundingClientRect();
      return { below: r.top >= bar.bottom - 0.5, inside: r.bottom <= window.innerHeight + 0.5, over: p.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)), reached: last.bottom <= r.bottom + 0.5 };
    });
  /** Opens Config's and Admin's popovers in turn, each fitting. @param {string} where */
  const popoversFit = async (where) => {
    for (const [open, pop] of [['admin', '.admin-pop'], ['config', '.config-pop']]) {
      await page.locator(`#header-controls [data-open="${open}"]`).click();
      await expect.poll(() => fit(pop), `${where}: ${open}'s popover beneath the bar, over the cards, within the window, its end reachable`).toEqual(FITS);
      await page.keyboard.press('Escape');
    }
  };
  for (const [width, rows] of /** @type {Array<[number, number]>} */ ([[1440, 1], [600, 2]])) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('about:blank');
    await app.openStudy(study.StudyID);
    const bar = page.locator('#app .study-bar');
    const parts = await bar.evaluate((b) => {
      const mid = (/** @type {Element | null} */ e) => { const r = /** @type {Element} */ (e).getBoundingClientRect(); return (r.top + r.bottom) / 2; };
      const [back, line, controls] = [':scope > a.back', ':scope > .dd-head', ':scope > #header-controls'].map((sel) => b.querySelector(sel));
      return {
        study: line?.querySelector('.study')?.textContent,
        buttons: [...b.querySelectorAll(':scope > #header-controls .hbtn')].map((x) => (x.textContent ?? '').replace('▾', '').trim()),
        rows: Math.abs(mid(back) - mid(controls)) <= 4 && Math.abs(mid(line) - mid(controls)) <= 4 ? 1 : Math.abs(mid(back) - mid(controls)) <= 4 && mid(line) > mid(controls) ? 2 : 0,
      };
    });
    expect(parts, `${width}px: the bar`).toEqual({ study: study.StudyID, buttons: ['Config', 'Reset cards', 'Admin'], rows });
    await popoversFit(`${width}px, at the top of the page`);
    // The report's header growing with Admin open, the window's size unchanged, moves the bar down: Admin still fits
    // beneath it.
    await page.locator('#header-controls [data-open="admin"]').click();
    const top = () => bar.evaluate((b) => b.getBoundingClientRect().top);
    const before = await top();
    await page.locator('header.app h1').evaluate((h) => { h.textContent = 'A longer title '.repeat(12); });
    expect(await top(), `${width}px: the taller header moves the bar down`).toBeGreaterThan(before + 20);
    await expect.poll(() => fit('.admin-pop'), `${width}px: Admin, open while the header grows`).toEqual(FITS);
    await page.keyboard.press('Escape');
    await popoversFit(`${width}px, at the top of the page, under the taller header`);

    await page.evaluate(() => window.scrollTo(0, 1200));
    await expect.poll(() => page.evaluate(() => window.scrollY), `${width}px: scrolled`).toBeGreaterThan(1000);
    const stuck = await page.evaluate(() => {
      const b = /** @type {Element} */ (document.querySelector('#app .study-bar'));
      const box = b.getBoundingClientRect();
      const seen = (/** @type {Element} */ e) => { const r = e.getBoundingClientRect(); return b.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)); };
      return {
        top: Math.round(box.top),
        header: /** @type {Element} */ (document.querySelector('header.app')).getBoundingClientRect().bottom <= 0,
        beneath: [...document.querySelectorAll('.tiles.cards > .card')].some((c) => { const r = c.getBoundingClientRect(); return r.top < box.bottom && r.bottom > box.bottom; }),
        shown: [...b.children].every(seen),
      };
    });
    expect(stuck, `${width}px, scrolled: the bar at the top, over the cards`).toEqual({ top: 0, header: true, beneath: true, shown: true });
    await popoversFit(`${width}px, scrolled`);
  }
});
