// @ts-check
// #61: the overview strip above the portfolio table.
import { readFileSync } from 'node:fs';
import { expect, offered, readData, test } from './fixtures/app.js';
import { chooseView, closeControls, control } from './fixtures/controls.js';
import { countText, displayed, pooled, population, readRate, tolerance } from '../test/qual/pooling.js';
/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
const config = readData('config.json');
const studies = portfolio.studies;
const metrics = /** @type {any[]} */ (offered(portfolio.metrics.filter((/** @type {any} */ m) => m.Active !== false && m.GroupLevel === 'Site')));
const byId = new Map(metrics.map((/** @type {any} */ m) => [m.MetricID, m]));
const TABLE = '.portfolio-table table.po';
const STRIP = '.overview-strip';
const ICONS = ['disposition', 'ip', 'events', 'eligibility', 'endpoints', 'deviations', 'safety', 'data', 'group'];

/** The configured groups as the strip should list them, each metric by its abbreviation. */
const configuredGroups = () => {
  const listed = new Set(config.groups.flatMap((/** @type {any} */ g) => g.metrics));
  const groups = config.groups.map((/** @type {any} */ g) => ({ name: g.name, ids: g.metrics.filter((/** @type {string} */ id) => byId.has(id)) }));
  const rest = metrics.filter((/** @type {any} */ m) => !listed.has(m.MetricID)).map((/** @type {any} */ m) => m.MetricID);
  if (rest.length) groups.push({ name: 'Other', ids: rest });
  return groups.filter((/** @type {{ ids: string[] }} */ g) => g.ids.length);
};
const abbr = (/** @type {string} */ id) => byId.get(id).Abbreviation;

/** @param {Page} page */
const address = (page) => new URLSearchParams(new URL(page.url()).hash.slice(1));

/**
 * What the strip shows: whether the Population tile comes first, its two numbers, and each group's tile.
 * @param {Page} page
 */
const stripSeen = (page) =>
  page.locator(STRIP).evaluate((strip) => ({
    first: strip.firstElementChild?.classList.contains('ov-pop'),
    enrolled: strip.querySelector('[data-ov="enrolled"]')?.textContent,
    studies: strip.querySelector('[data-ov="studies"]')?.textContent,
    groups: [...strip.querySelectorAll('[data-ov-group]')].map((t) => ({
      name: t.querySelector('.ov-head')?.textContent?.trim(),
      icon: t.querySelector('svg')?.getAttribute('data-icon'),
      metrics: [...t.querySelectorAll('.ov-m')].map((m) => [m.querySelector('.ov-ab')?.textContent, m.querySelector('.ov-v')?.textContent]),
    })),
  }));

/**
 * The table's bands in order, each with its metrics' abbreviations in column order, and the Portfolio total row's value
 * for each, as Compact shows them; and the total row's Enrolled.
 * @param {Page} page
 */
const compactTotals = (page) =>
  page.locator(TABLE).evaluate((table) => ({
    enrolled: table.querySelector('tr.total td.pop')?.textContent,
    groups: [...table.querySelectorAll('thead th.bandh[data-band]')].map((th, i) => {
      const tiles = [...(table.querySelectorAll('tr.total td.cat')[i]?.querySelectorAll('.otile') ?? [])];
      return {
        name: th.getAttribute('data-band'),
        metrics: [...th.querySelectorAll('.tlab')].map((l, j) => [l.getAttribute('data-abbr'), tiles[j]?.textContent]),
      };
    }),
  }));

/** The strip's groups in the table's terms: name and each metric's abbreviation and value. @param {Page} page */
const stripAsTable = async (page) => (await stripSeen(page)).groups.map(({ name, metrics: ms }) => ({ name, metrics: ms }));

/** Every snapshot date but the latest cycle's: the portfolio as of the month before. */
const LAST = readData('summary.json').cycle.SnapshotDate;
const PREV = [...new Set(studies.flatMap((/** @type {any} */ s) => s.snapshots))].sort().filter((d) => d < LAST).at(-1);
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

/** One study a cycle behind, as #14's fixture has it: left out of every current figure, but still in the portfolio. */
const OFF = studies[2];
const OFF_CYCLE = {
  portfolio: (/** @type {any} */ manifest) => {
    const study = manifest.studies.find((/** @type {any} */ s) => s.StudyID === OFF.StudyID);
    study.snapshots = study.snapshots.filter((/** @type {string} */ d) => d !== LAST);
  },
  summary: (/** @type {any} */ summary) => {
    const study = summary.studies.find((/** @type {any} */ s) => s.StudyID === OFF.StudyID);
    study.snapshots = study.snapshots.filter((/** @type {string} */ d) => d !== LAST);
    summary.counts = summary.counts.filter((/** @type {any} */ r) => !(r.StudyID === OFF.StudyID && r.SnapshotDate === LAST));
  },
};

test('61.01: with the example data and configuration, the strip sits directly above the table: a Population tile, then a tile per group in the table\'s band order, each listing its visible metrics\' abbreviations in column order; hiding a metric removes it from its tile, hiding all of a group\'s metrics removes the tile, and reordering groups or metrics reorders the tiles and their values (#61)', async ({ app, page }) => {
  await app.open();
  const expected = configuredGroups().map((g) => ({ name: g.name, abbrs: g.ids.map(abbr) }));
  const listed = async () => (await stripSeen(page)).groups.map((g) => ({ name: g.name, abbrs: g.metrics.map(([a]) => a) }));
  for (const view of /** @type {const} */ (['compact', 'detailed', 'custom'])) {
    await chooseView(page, view);
    const placed = await page.locator(STRIP).evaluate((strip) => strip.nextElementSibling?.classList.contains('portfolio-table'));
    expect(placed, `${view}: the table follows the strip`).toBe(true);
    expect((await stripSeen(page)).first, `${view}: Population comes first`).toBe(true);
    expect(await listed(), `${view}: the configured groups and metrics`).toEqual(expected);
  }
  await chooseView(page, 'compact');
  const table = async () => (await compactTotals(page)).groups.map((g) => ({ name: g.name, abbrs: g.metrics.map(([a]) => a) }));
  expect(await listed(), 'the table\'s bands and columns').toEqual(await table());

  const [first, second] = configuredGroups();
  await control(page, `input[data-metric="${first.ids[1]}"]`).uncheck();
  const oneHidden = expected.map((g, i) => (i === 0 ? { ...g, abbrs: g.abbrs.filter((a) => a !== abbr(first.ids[1])) } : g));
  expect(await listed(), 'a hidden metric leaves its tile').toEqual(oneHidden);
  await control(page, `input[data-group="${second.name}"]`).uncheck();
  expect(await listed(), 'a group with every metric hidden has no tile').toEqual(oneHidden.filter((g) => g.name !== second.name));
  expect(await listed(), 'still the table\'s bands').toEqual(await table());

  // The last group's last metric, named first: its group leads and it leads its group (#56).
  const groups = configuredGroups();
  const last = groups.at(-1);
  const moved = /** @type {string} */ (last?.ids.at(-1));
  await page.goto('about:blank');
  await app.open(`#view=compact&order=${moved}`);
  const reordered = await stripSeen(page);
  expect(reordered.groups.map((g) => g.name), 'the moved group first').toEqual([last?.name, ...groups.slice(0, -1).map((g) => g.name)]);
  expect(reordered.groups[0].metrics.map(([a]) => a), 'the moved metric first in its tile').toEqual([abbr(moved), ...(last?.ids.slice(0, -1) ?? []).map(abbr)]);
  expect(await stripAsTable(page), 'tiles and values in the table\'s new order').toEqual((await compactTotals(page)).groups);
});

test('61.02: each value equals the Portfolio total row\'s value for its metric and an independent pooling of the example data, and the Population tile the row\'s Enrolled, 8,874 unfiltered, out of every study in the portfolio: unfiltered, with a study filter, under Group By, at an earlier as-of date and with a study off cycle (#61)', async ({ app, page }) => {
  const picked = studies.filter((/** @type {any} */ s) => ['STUDY002', 'STUDY005', 'STUDY009'].includes(s.StudyID));
  for (const [label, hash, overrides, included, asOf] of /** @type {Array<[string, string, any, any[], string | null]>} */ ([
    ['unfiltered', '', undefined, studies, null],
    ['a study filter', `&${picked.map((s) => `filter.study=${s.StudyID}`).join('&')}`, undefined, picked, null],
    ['under Group By', '&group=phase', undefined, studies, null],
    [`as of ${PREV}`, '', EARLIER, studies, PREV],
    [`${OFF.StudyID} off cycle`, '', OFF_CYCLE, studies.filter((/** @type {any} */ s) => s !== OFF), null],
  ])) {
    await page.goto('about:blank');
    await app.open(`#view=compact${hash}`, overrides);
    const seen = await stripSeen(page);
    const totals = await compactTotals(page);
    expect(await stripAsTable(page), `${label}: the Portfolio total row`).toEqual(totals.groups);
    expect(seen.enrolled, `${label}: the total row's Enrolled`).toBe(totals.enrolled);
    expect(seen.enrolled, `${label}: enrolled, recounted`).toBe(countText(population(readData, included, 'ParticipantCount', asOf)));
    expect(seen.studies, label).toBe(`${included.length} of ${studies.length} studies`);
    for (const [shownAbbr, text] of seen.groups.flatMap((g) => g.metrics)) {
      const m = metrics.find((/** @type {any} */ x) => x.Abbreviation === shownAbbr);
      const { rate } = pooled(readData, included, m.MetricID, asOf);
      const value = readRate(m, /** @type {string} */ (text));
      if (rate == null) expect(value, `${label}: ${shownAbbr}`).toBeNull();
      else expect(Math.abs(/** @type {number} */ (value) - displayed(m, rate)), `${label}: ${shownAbbr} ${text}`).toBeLessThanOrEqual(tolerance(m));
    }
  }
  // Under the sub-path, an override is a route: drop the last one first.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.goto('about:blank');
  await app.open();
  expect((await stripSeen(page)).enrolled, 'unfiltered, the example data enrols').toBe('8,874');
});

/**
 * Whether a band's header lies wholly inside the part of the table's frame the sticky study column leaves.
 * @param {Page} page
 * @param {string} name
 */
const bandInView = (page, name) =>
  page.evaluate((n) => {
    const th = /** @type {Element} */ (document.querySelector(`.portfolio-table th.bandh[data-band="${CSS.escape(n)}"]`));
    const frame = /** @type {Element} */ (th.closest('.tblwrap'));
    const left = /** @type {Element} */ (frame.querySelector('thead th.grp')).getBoundingClientRect().right;
    const right = frame.getBoundingClientRect().left + frame.clientLeft + frame.clientWidth;
    const b = th.getBoundingClientRect();
    return b.left >= left - 1 && b.right <= right + 1;
  }, name);

test('61.03: hovering a value shows its value and n / d, the Portfolio total cell\'s hover; in Detailed and in Compact, clicking a tile scrolls the table so that group\'s band header is in view, and opens, closes or sorts nothing (#61)', async ({ app, page }) => {
  await app.open('#view=detailed');
  const tooltip = page.locator('#gsm-tooltip');
  const order = await page.locator(`${TABLE} thead th.metric[data-sort]`).evaluateAll((ths) => ths.map((th) => th.getAttribute('data-sort')));
  for (const m of metrics) {
    await page.locator(`${STRIP} .ov-m[data-metric="${m.MetricID}"]`).hover();
    await expect(tooltip).toBeVisible();
    const fromStrip = await tooltip.innerText();
    await page.locator(`${TABLE} tr.total td.metric`).nth(order.indexOf(m.MetricID)).hover();
    await expect(tooltip).toBeVisible();
    expect(fromStrip, `${m.Abbreviation}: the total cell's hover`).toBe(await tooltip.innerText());
    const p = pooled(readData, studies, m.MetricID);
    expect(fromStrip, `${m.Abbreviation}: n / d`).toContain(`${countText(p.numerator)} / ${countText(p.denominator)}`);
  }
  await page.locator(`${STRIP} .ov-pop`).hover();
  const popHover = await tooltip.innerText();
  await page.locator(`${TABLE} tr.total td.pop`).hover();
  expect(popHover, 'Population: the total row\'s Enrolled hover').toBe(await tooltip.innerText());

  await page.setViewportSize({ width: 1024, height: 800 });
  for (const view of /** @type {const} */ (['detailed', 'compact'])) {
    await chooseView(page, view);
    const before = page.url();
    const names = configuredGroups().map((g) => g.name);
    for (const name of [...names.slice(1), names[0], names.at(-1), names[0]]) {
      await page.locator(`${STRIP} [data-ov-group="${name}"]`).click();
      await expect.poll(() => bandInView(page, /** @type {string} */ (name)), `${view}: ${name}'s band in view`).toBe(true);
    }
    expect(page.url(), `${view}: the address is unchanged`).toBe(before);
    await expect(page.locator(`${TABLE} th[aria-sort]:not([aria-sort="none"])`), `${view}: nothing sorted`).toHaveCount(0);
    await expect(page.locator('#header-controls [data-pop]:visible'), `${view}: no popover opened`).toHaveCount(0);
  }
});

test('61.03: clicking a tile rings its group\'s columns at once, from the band header to the frame\'s foot, the ring moving with them as the table scrolls and then fading away, in Detailed and in Compact, without its zoom when motion is reduced (#61)', async ({ app, page }) => {
  /** The ring, the group's band header and the frame, each as [left, top, right, bottom], and the ring's animation. */
  const seen = (/** @type {string} */ group) =>
    page.evaluate((group) => {
      const box = (/** @type {Element | null} */ el) => {
        const r = el?.getBoundingClientRect();
        return r ? [r.left, r.top, r.right, r.bottom] : null;
      };
      const frame = /** @type {HTMLElement} */ (document.querySelector('.portfolio-table .tblwrap'));
      const f = frame.getBoundingClientRect();
      const rings = frame.querySelectorAll('.group-ring');
      const keyframes = rings[0]?.getAnimations()[0]?.effect;
      return {
        rings: rings.length,
        ring: box(rings[0] ?? null),
        band: box(document.querySelector(`.portfolio-table th.bandh[data-band="${CSS.escape(group)}"]`)),
        foot: f.top + frame.clientTop + frame.clientHeight,
        zooms: Boolean(keyframes && /** @type {KeyframeEffect} */ (keyframes).getKeyframes().some((k) => k.transform && k.transform !== 'none')),
      };
    }, group);
  const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) <= 2;
  for (const [view, motion] of /** @type {const} */ ([['detailed', 'no-preference'], ['compact', 'no-preference'], ['detailed', 'reduce']])) {
    const what = `${view}${motion === 'reduce' ? ', reduced motion' : ''}`;
    await page.emulateMedia({ reducedMotion: motion });
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.goto('about:blank');
    await app.open(`#view=${view}`);
    // The last group, so the table has to scroll to it.
    const group = /** @type {string} */ (await page.locator(`${STRIP} .ov-tile[data-ov-group]`).last().getAttribute('data-ov-group'));
    await page.locator(`${STRIP} .ov-tile[data-ov-group="${group}"]`).click();
    const start = await seen(group);
    expect(start.rings, `${what}: one ring at once`).toBe(1);
    expect(start.zooms, `${what}: its zoom`).toBe(motion !== 'reduce');
    // Once the scroll ends, the ring still covers the band, down to the frame's foot.
    await page.waitForTimeout(700);
    const settled = await seen(group);
    const [ring, band] = /** @type {number[][]} */ ([settled.ring, settled.band]);
    expect(near(ring[0], band[0]) && near(ring[2], band[2]) && near(ring[1], band[1]) && near(ring[3], settled.foot), `${what}: the ring ${ring} over the band ${band}, to the foot ${settled.foot}`).toBe(true);
    await expect.poll(async () => (await seen(group)).rings, { message: `${what}: the ring fades away`, timeout: 3000 }).toBe(0);
  }
});

test('61.04: a group\'s icon draws that icon and a group without one the generic icon; a configuration whose group icon isn\'t text or isn\'t in the list is refused with a message naming the group and the allowed values (#61)', async ({ app, page }) => {
  await app.open();
  expect((await stripSeen(page)).groups.map((g) => [g.name, g.icon]), 'the configured icons').toEqual(config.groups.map((/** @type {any} */ g) => [g.name, g.icon]));
  expect(config.groups.every((/** @type {any} */ g) => ICONS.includes(g.icon)), 'the example configuration names its icons').toBe(true);

  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void doc.config.groups.forEach((/** @type {any} */ g, /** @type {number} */ i) => i % 2 && delete g.icon) });
  expect((await stripSeen(page)).groups.map((g) => g.icon), 'every other group without one').toEqual(config.groups.map((/** @type {any} */ g, /** @type {number} */ i) => (i % 2 ? 'group' : g.icon)));
  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void delete doc.config.groups });
  expect((await stripSeen(page)).groups.map((g) => [g.name, g.icon]), 'no groups configured: one band, the generic icon').toEqual([['Metrics', 'group']]);
  const drawn = await page.locator(`${STRIP} svg[data-icon]`).evaluateAll((svgs) => svgs.map((s) => [s.getAttribute('width'), s.getAttribute('height'), s.childElementCount > 0]));
  expect(drawn, 'each icon drawn at 14px').toEqual(drawn.map(() => ['14', '14', true]));

  for (const icon of ['population', 'Safety', 'shield', '', 3, null, ['safety']]) {
    await page.goto('about:blank');
    await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config.groups[2].icon = icon) });
    const alert = page.getByRole('alert');
    await expect(alert.getByRole('heading'), `icon ${JSON.stringify(icon)}`).toHaveText("This report can't be shown");
    await expect(alert, `icon ${JSON.stringify(icon)}`).toContainText(`config.groups[2].icon: ${JSON.stringify(icon)} is not a group icon, for group ${JSON.stringify(config.groups[2].name)}; allowed: ${ICONS.join(', ')}`);
  }
});

/** @param {Page} page */
const stripChoice = async (page) => {
  await page.locator('#header-controls [data-open="config"]').click();
  const pressed = await page.locator('#header-controls [data-pop="config"] button[data-strip][aria-pressed="true"]').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-strip')));
  await closeControls(page);
  return pressed;
};

test('61.05: Config\'s Overview strip control, at the top of its left column above Cells, hides and shows the strip; the choice survives a reload, a study link and its back link, and comes back from the saved view; Reset restores the default (#61)', async ({ app, page }) => {
  await app.open();
  await page.locator('#header-controls [data-open="config"]').click();
  const left = page.locator('#header-controls [data-pop="config"] .cfg-left');
  const leftReads = await left.evaluate((col) => [...col.querySelectorAll('.cfg-sec, .ctl > label')].map((e) => e.textContent?.trim()));
  expect(leftReads.slice(0, 3), 'the left column opens with the Overview strip, then Cells').toEqual(['Overview strip', 'Cells', 'Cell display']);
  expect(await left.locator('button[data-strip]').allTextContents()).toEqual(['Shown', 'Hidden']);
  await closeControls(page);
  expect(await stripChoice(page), 'shown by default').toEqual(['shown']);
  await expect(page.locator(STRIP)).toBeVisible();

  await control(page, 'button[data-strip="hidden"]').click();
  await expect(page.locator(STRIP), 'Hidden').toHaveCount(0);
  expect(address(page).get('strip'), 'the address').toBe('hidden');
  const hidden = async (/** @type {string} */ when) => {
    await expect(page.locator(TABLE), when).toBeVisible();
    await expect(page.locator(STRIP), when).toHaveCount(0);
    expect(await stripChoice(page), when).toEqual(['hidden']);
  };
  await page.reload();
  await hidden('after a reload');
  const hash = new URL(page.url()).hash;
  await page.goto('about:blank');
  await app.open();
  await hidden('from the saved view');
  expect(new URL(page.url()).hash).toBe(hash);

  await page.locator('#app a[data-study]').first().click();
  const back = page.locator('#app a.back');
  await back.waitFor();
  expect(new URLSearchParams(String(await back.getAttribute('href')).split('#')[1]).get('strip'), 'the back link').toBe('hidden');
  await back.click();
  await page.locator('#app > .layout').waitFor();
  await hidden('after a study report and its back link');

  await control(page, 'button[data-strip="shown"]').click();
  await expect(page.locator(STRIP), 'Shown').toBeVisible();
  expect(address(page).has('strip'), 'the default leaves the address').toBe(false);
  await control(page, 'button[data-strip="hidden"]').click();
  await control(page, 'button[data-reset]').click();
  await expect(page.locator(STRIP), 'after Reset').toBeVisible();
  expect([await stripChoice(page), address(page).has('strip')], 'after Reset').toEqual([['shown'], false]);
});

test('61.05: a configuration\'s strip of false starts the strip hidden, and Reset returns to that; true starts it shown; any value but true or false is refused (#61)', async ({ app, page }) => {
  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config.strip = false) });
  await expect(page.locator(TABLE)).toBeVisible();
  await expect(page.locator(STRIP), 'configured hidden').toHaveCount(0);
  expect([await stripChoice(page), address(page).has('strip')]).toEqual([['hidden'], false]);
  await control(page, 'button[data-strip="shown"]').click();
  await expect(page.locator(STRIP)).toBeVisible();
  expect(address(page).get('strip'), 'away from the configured default').toBe('shown');
  await control(page, 'button[data-reset]').click();
  await expect(page.locator(STRIP), 'Reset: the configured default').toHaveCount(0);

  await page.goto('about:blank');
  await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config.strip = true) });
  await expect(page.locator(STRIP), 'configured shown').toBeVisible();
  for (const strip of ['false', 'hidden', 0, null]) {
    await page.goto('about:blank');
    await app.openReport('portfolio', { document: (/** @type {any} */ doc) => void (doc.config.strip = strip) });
    const alert = page.getByRole('alert');
    await expect(alert.getByRole('heading'), `strip ${JSON.stringify(strip)}`).toHaveText("This report can't be shown");
    await expect(alert, `strip ${JSON.stringify(strip)}`).toContainText(`config.strip: ${JSON.stringify(strip)} is not true or false; allowed: true, false`);
  }
});

test('61.05: an address with an unknown Overview strip value carries no view, so the saved view opens and is kept for a later visit without parameters (#61)', async ({ app, page }) => {
  const phase = studies[0].params.phase;
  await app.open(`#filter.phase=${encodeURIComponent(phase)}&strip=hidden`);
  const saved = address(page).toString();
  const rows = studies.filter((/** @type {any} */ s) => s.params.phase === phase).length;
  await expect(page.locator(`${TABLE} tr.study`)).toHaveCount(rows);
  for (const [when, hash] of [['the link #strip=bogus', '#strip=bogus'], ['a later visit without parameters', '']]) {
    await page.goto('about:blank');
    await app.open(hash);
    expect(address(page).toString(), `${when}: the saved view`).toBe(saved);
    await expect(page.locator(`${TABLE} tr.study`), `${when}: the saved filter`).toHaveCount(rows);
    await expect(page.locator(STRIP), `${when}: the saved strip choice`).toHaveCount(0);
  }
});

/**
 * The strip's geometry: its height, the gap to the table, whether its tiles share one line, whether it scrolls
 * sideways, and the smallest text in it.
 * @param {Page} page
 */
const stripBox = (page) =>
  page.locator(STRIP).evaluate((strip) => {
    const box = strip.getBoundingClientRect();
    const tops = new Set([...strip.querySelectorAll('.ov-tile')].map((t) => Math.round(t.getBoundingClientRect().top)));
    const table = /** @type {Element} */ (document.querySelector('.portfolio-table .tblwrap')).getBoundingClientRect();
    const texts = [...strip.querySelectorAll('*')].filter((e) => !e.closest('svg') && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()));
    return {
      height: box.height,
      gap: table.top - box.bottom,
      oneLine: tops.size === 1,
      scrolls: strip.scrollWidth > strip.clientWidth,
      smallest: Math.min(...texts.map((e) => parseFloat(getComputedStyle(e).fontSize))),
    };
  });

test('61.06: every piece of text in the strip renders at 12px or more; at 1440px and 1600px the strip is one line, at most 52px high, 6px above the table; at 1024px it stays one line and scrolls sideways (#61)', async ({ app, page }) => {
  for (const [width, scrolls] of /** @type {Array<[number, boolean]>} */ ([[1440, false], [1600, false], [1024, true]])) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of /** @type {const} */ (['detailed', 'compact'])) {
      await app.open(`#view=${view}`);
      const box = await stripBox(page);
      expect(box.smallest, `${width}px ${view}: the smallest text, in px`).toBeGreaterThanOrEqual(12);
      expect(box.oneLine, `${width}px ${view}: one line`).toBe(true);
      expect(box.height, `${width}px ${view}: height`).toBeLessThanOrEqual(52);
      expect(Math.abs(box.gap - 6), `${width}px ${view}: ${box.gap}px above the table`).toBeLessThanOrEqual(0.5);
      expect(box.scrolls, `${width}px ${view}: scrolls sideways`).toBe(scrolls);
    }
  }
});

test('61.07: the strip in the light and dark themes, in Compact and Detailed, at 1440px and 1024px, for visual comparison with the design and this issue\'s Scope (#61)', async ({ app, page, evidence }) => {
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark']) {
      for (const view of ['compact', 'detailed']) {
        await app.open(`#view=${view}&theme=${theme}`);
        await evidence.shot(page, `Overview strip, ${view}, ${theme}, ${width}px`);
      }
    }
  }
});

test('61.04: README.md and the portfolio document\'s schema document the configuration\'s strip and a group\'s icon, with its allowed values (#61)', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');
  const schema = JSON.parse(readFileSync(new URL('../schemas/portfolio-document.schema.json', import.meta.url), 'utf8')).properties.config.description;
  expect(readme, 'README.md: strip').toContain('(`strip`: `true`, the default, or `false`; #61)');
  expect(readme, 'README.md: icon').toContain(`\`icon\` the group's icon in the overview strip: ${ICONS.slice(0, -1).map((i) => `\`${i}\``).join(', ')} or \`group\``);
  expect(schema, 'the schema: strip').toContain('strip (true or false');
  expect(schema, 'the schema: icon').toContain(`icon one of ${ICONS.slice(0, -1).join(', ')} or group`);
});
