// @ts-check
// #48: the study page's header names its latest snapshot; each card's header carries the value and n / N on its right,
// whose hover names both, and its sections name their totals; status values show their counts; notes sit behind a
// footer marker; and the grid holds up to the Admin panel's cards per row. Expected values come from test/qual/.
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('../test/qual/pooling.js').StudyEntry} StudyEntry */
import { expectedView } from '../test/qual/distributions.js';
import { latestSnapshot, pooled } from '../test/qual/pooling.js';
import { expect, readData, test } from './fixtures/app.js';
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
        return {
          id: c.getAttribute('data-panel'),
          title: c.querySelector(':scope > .tile-head .name')?.textContent?.trim(),
          right: Boolean(value && value.left >= name.right - 0.5),
          rule: st ? Number.parseFloat(st.borderLeftWidth) >= 1 && st.borderLeftStyle !== 'none' : false,
          big: big ? [getComputedStyle(big).fontSize, getComputedStyle(big).fontWeight] : null,
          stacked: Boolean(big && nd && nd.getBoundingClientRect().top >= big.getBoundingClientRect().bottom - 2),
          small: nd ? Number.parseFloat(getComputedStyle(nd).fontSize) >= 12 : false,
          extras: c.querySelectorAll('.pill, .spark, .abbr, svg').length,
        };
      }),
    );
  const withValue = (/** @type {string | null} */ id, /** @type {string | undefined} */ title) => ({ id, title, right: true, rule: true, big: ['24px', '700'], stacked: true, small: true, extras: 0 });
  expect(await headsShown(), 'by default: a one-metric panel\'s header has its value, a panel with several its title alone').toEqual(
    DEFAULT_PANELS.map((p) => (p.metrics.length > 1 ? { id: p.id, title: p.title, right: false, rule: false, big: null, stacked: false, small: false, extras: 0 } : withValue(p.id, p.title))),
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
  await check('by default', DEFAULT_PANELS.map((p) => ({ widget: p.metrics[0].widgets[0], breakdowns: BREAKDOWNS.filter((c) => c.panel === p.id && !c.shownBy) })));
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

test('48.09: at 3, 4 and 5 columns, with a Side by side panel that leaves a row\'s last place empty, with the two panels Stacked, and, with Charts on, with a Charts panel open, the cards read in the configuration\'s order across and down the grid (#48)', async ({ app, page }) => {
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
    await app.openStudy(study.StudyID, undefined, `#perrow=${perrow}${more}&${CHARTS}`);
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
