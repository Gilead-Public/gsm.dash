// @ts-check
// #14: the portfolio shows one snapshot cycle. Studies off it are left out and named; listed studies with no data are
// named as missing; a summary holding a study its cycle doesn't list is refused.
import { readFileSync } from 'node:fs';
import { expect, offered, readData, shownLabel, test } from './fixtures/app.js';
import { capturePortfolio } from './fixtures/baseline.js';
import { visibleLines } from './fixtures/visible.js';
import { displayed, latestSnapshot, pooled, pooledTrend, readRate, shownMetrics, tolerance } from '../test/qual/pooling.js';
import { chooseAdmin, chooseView, closeControls, control } from './fixtures/controls.js';
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('../test/qual/pooling.js').MetricMeta} MetricMeta */

const portfolio = readData('portfolio.json');
/** @type {import('../test/qual/pooling.js').StudyEntry[]} */
const studies = portfolio.studies;
/** @type {{ SnapshotDate: string, studies: string[] }} */
const cycle = readData('summary.json').cycle;
const off = studies[2];
const offLatest = [...off.snapshots].sort().at(-2);
/** The notice's summary line, counting the studies left out (#14). */
const leftOut = (/** @type {number} */ n, window = cycle.SnapshotDate) => `${n} ${n === 1 ? 'study' : 'studies'} left out of the ${window} snapshot cycle`;
const heading = leftOut(1);

/**
 * Opens the cycle notice, which starts closed, and returns it.
 * @param {Page} page
 */
async function openNotice(page) {
  const notice = page.locator('.cycle-notice');
  await notice.locator('summary').click();
  await expect(notice).toHaveJSProperty('open', true);
  return notice;
}

/** Drops the study's latest snapshot from the document and the summary, so its latest is a cycle behind. */
const offCycle = {
  /** @param {any} manifest */
  portfolio: (manifest) => {
    const study = manifest.studies.find((/** @type {any} */ s) => s.StudyID === off.StudyID);
    study.snapshots = study.snapshots.filter((/** @type {string} */ d) => d !== cycle.SnapshotDate);
  },
  /** @param {any} summary */
  summary: (summary) => {
    const study = summary.studies.find((/** @type {any} */ s) => s.StudyID === off.StudyID);
    study.snapshots = study.snapshots.filter((/** @type {string} */ d) => d !== cycle.SnapshotDate);
    summary.counts = summary.counts.filter((/** @type {any} */ r) => !(r.StudyID === off.StudyID && r.SnapshotDate === cycle.SnapshotDate));
  },
};

const early = studies[5];
/** @param {{ StudyID: string, snapshots: string[] }} s Its snapshots, `off`'s latest dropped and `early`'s latest two. */
const trimmed = (s) => [...s.snapshots].sort().slice(0, s.snapshots.length - (s.StudyID === off.StudyID ? 1 : s.StudyID === early.StudyID ? 2 : 0));
const windowHistory = studies.map((s) => ({ ...s, snapshots: trimmed(s) }));
const from = latestSnapshot(windowHistory[2]);

/** The trimmed history, `off` and `early` alone in a phase, and the cycle's window opening on `off`'s new latest snapshot. */
const windowed = {
  /** @param {any} manifest */
  portfolio: (manifest) => {
    for (const s of manifest.studies) {
      s.snapshots = trimmed(s);
      if (s.StudyID === off.StudyID || s.StudyID === early.StudyID) s.params.phase = 'P4';
    }
  },
  /** @param {any} summary */
  summary: (summary) => {
    for (const s of summary.studies) s.snapshots = trimmed(s);
    const kept = new Set(windowHistory.flatMap((s) => s.snapshots.map((d) => `${s.StudyID} ${d}`)));
    summary.counts = summary.counts.filter((/** @type {any} */ r) => kept.has(`${r.StudyID} ${r.SnapshotDate}`));
    summary.cycle.from = from;
  },
};

/**
 * A sparkline's y coordinates, scaled so its lowest point is 0 and its highest 1.
 * @param {string} d The line's path.
 */
function shape(d) {
  const ys = [...d.matchAll(/[ML][\d.]+,([\d.]+)/g)].map((m) => Number(m[1]));
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  return ys.map((y) => (bottom === top ? 0.5 : (bottom - y) / (bottom - top)));
}

/** @param {number[]} values */
function scaled(values) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return values.map((v) => (hi === lo ? 0.5 : (v - lo) / (hi - lo)));
}

/**
 * The 11.03 record of a portfolio state, which 14.03 requires an in-cycle portfolio to match.
 * @param {string} name
 */
const recorded = (name) => readFileSync(new URL(`./__snapshots__/portfolio-baseline.spec.js/${name}.txt`, import.meta.url), 'utf8');

test.describe('the snapshot cycle', () => {
  test.beforeAll(() => {
    expect(studies.every((s) => latestSnapshot(s) === cycle.SnapshotDate), 'every example study reports the cycle').toBe(true);
    expect(cycle.studies).toEqual(studies.map((s) => s.StudyID));
    expect(offLatest).toBeDefined();
  });

  test('14.01: a study off cycle is left out of the table and the study filter, and named with its latest snapshot (#14)', async ({ app, page }) => {
    await app.open('', offCycle);
    const notice = await openNotice(page);
    expect(await visibleLines(notice)).toEqual([heading, `${off.StudyID}: off cycle, latest snapshot ${offLatest}`]);
    await expect(page.locator('tbody tr[data-hl]')).toHaveCount(studies.length - 1);
    await expect(page.locator(`tbody tr[data-hl="${off.StudyID}"]`)).toHaveCount(0);
    await expect(control(page, 'input[data-filter="study"]').locator).toHaveCount(studies.length - 1);
    await expect(control(page, `input[data-filter="study"][data-value="${off.StudyID}"]`).locator).toHaveCount(0);
  });

  test('14.03: with every study in cycle, the portfolio renders as its recorded baseline in Compact, Detailed and grouped (#14)', async ({ app, page }) => {
    await app.open();
    const expectAsRecorded = async (/** @type {string} */ name) => expect.soft((await capturePortfolio(page, name)).text, name).toBe(recorded(name));
    await chooseView(page, 'compact');
    await expectAsRecorded('table-compact');
    await chooseView(page, 'detailed');
    await expectAsRecorded('table-detailed');
    await chooseView(page, 'compact');
    await control(page, 'select[data-groupby]').selectOption('phase');
    await expectAsRecorded('rows-grouped');
  });

  test('14.03: with every study in cycle, no study is left out and no notice shows (#14)', async ({ app, page }) => {
    await app.open();
    await expect(page.locator('tbody tr[data-hl]')).toHaveCount(studies.length);
    await expect(control(page, 'input[data-filter="study"]').locator).toHaveCount(studies.length);
    await expect(page.locator('.cycle-notice')).toHaveCount(0);
  });

  test('14.02: with a study off cycle, each Portfolio total trend keeps that study\'s history before the cycle date and ends on the in-cycle total (#14)', async ({ app, page }) => {
    await app.open('', offCycle);
    await chooseView(page, 'custom');
    await control(page, 'button[data-show="trend"]').click();
    const history = studies.map((s) => (s === off ? { ...s, snapshots: s.snapshots.filter((d) => d !== cycle.SnapshotDate) } : s));
    const inCycle = studies.filter((s) => s !== off);
    let distinct = 0;
    for (const m of /** @type {MetricMeta[]} */ (offered(shownMetrics(portfolio.metrics)))) {
      const rates = [
        ...pooledTrend(readData, history, m.MetricID).filter((p) => p.date < cycle.SnapshotDate).map((p) => p.rate),
        pooled(readData, inCycle, m.MetricID).rate,
      ].filter((r) => r != null);
      const svg = page.locator(`tr.total svg[aria-label^="Portfolio total · ${shownLabel(m)} trend:"]`);
      await expect(svg, m.Abbreviation).toHaveAttribute(
        'aria-label',
        `Portfolio total · ${shownLabel(m)} trend: ${rates.length} snapshots, latest ${(/** @type {number} */ (rates.at(-1)) * 100).toFixed(1)}%`,
      );
      const drawn = shape(/** @type {string} */ (await svg.locator('.spark-line').getAttribute('d')));
      const want = scaled(/** @type {number[]} */ (rates));
      expect(drawn, `${m.Abbreviation} points drawn`).toHaveLength(want.length);
      drawn.forEach((y, i) => expect(Math.abs(y - want[i]), `${m.Abbreviation} point ${i + 1}`).toBeLessThan(0.02));
      const without = scaled(/** @type {number[]} */ (pooledTrend(readData, inCycle, m.MetricID).map((p) => p.rate).filter((r) => r != null)));
      if (without.some((y, i) => Math.abs(y - want[i]) > 0.05)) distinct++;
    }
    expect(distinct, 'dropping the off-cycle study\'s history would change some trend').toBeGreaterThan(0);
  });

  test('14.04: a study the cycle lists with no data is named as missing, and every other study still shows (#14)', async ({ app, page }) => {
    await app.open('', { summary: (/** @type {any} */ summary) => summary.cycle.studies.push('STUDY099') });
    const notice = await openNotice(page);
    expect(await visibleLines(notice)).toEqual([heading, 'STUDY099: missing, no data']);
    await expect(page.locator('tbody tr[data-hl]')).toHaveCount(studies.length);
  });

  test('14.05: a summary holding a study its cycle does not list is refused, naming the study (#14)', async ({ app, page }) => {
    const unlisted = studies[4].StudyID;
    await app.openReport('portfolio', {
      document: (/** @type {any} */ doc) => {
        doc.summary.cycle.studies = doc.summary.cycle.studies.filter((/** @type {string} */ id) => id !== unlisted);
      },
    });
    const error = page.locator('.report-error');
    await expect(error).toBeVisible();
    await expect(error).toContainText(`the portfolio summary has ${unlisted}, which its ${cycle.SnapshotDate} cycle does not list`);
    await expect(page.locator('tbody tr[data-hl]')).toHaveCount(0);
  });

  test('14.06: with a window, a study whose latest snapshot is on its first date has a row and counts in the strip and the Distribution row, one whose latest is before it is left out and named under the window, and their group\'s trend ends on the cycle date at the first alone while the first\'s own trend keeps to its snapshots (#14)', async ({ app, page }) => {
    expect(from < cycle.SnapshotDate && latestSnapshot(windowHistory[5]) < from, 'one study in the window before the cycle date, one before it').toBe(true);
    const inWindow = windowHistory.filter((s) => s.StudyID !== early.StudyID);
    await app.open('#view=compact&dtype=beeswarm', windowed);
    const notice = await openNotice(page);
    expect(await visibleLines(notice)).toEqual([
      leftOut(1, `${from} to ${cycle.SnapshotDate}`),
      `${early.StudyID}: off cycle, latest snapshot ${latestSnapshot(windowHistory[5])}`,
    ]);
    await expect(page.locator('tbody tr[data-hl]')).toHaveCount(studies.length - 1);
    await expect(page.locator(`tbody tr[data-hl="${off.StudyID}"]`)).toHaveCount(1);
    await expect(page.locator(`tbody tr[data-hl="${early.StudyID}"]`)).toHaveCount(0);
    await expect(page.locator('.overview-strip [data-ov="studies"]')).toHaveText(`${studies.length - 1} of ${studies.length} studies`);

    const tiles = await page.locator('.overview-strip .ov-m').evaluateAll((els) => els.map((el) => [el.getAttribute('data-metric') ?? '', el.querySelector('.ov-v')?.textContent ?? '']));
    expect(tiles.length).toBeGreaterThan(0);
    let moved = 0;
    for (const [id, text] of tiles) {
      const m = portfolio.metrics.find((/** @type {MetricMeta} */ x) => x.MetricID === id);
      const { rate } = pooled(readData, inWindow, id);
      const value = readRate(m, text);
      if (rate == null) {
        expect(value, m.Abbreviation).toBeNull();
        continue;
      }
      expect(Math.abs(/** @type {number} */ (value) - displayed(m, rate)), `${m.Abbreviation} ${text}`).toBeLessThanOrEqual(tolerance(m));
      const without = pooled(readData, inWindow.filter((s) => s.StudyID !== off.StudyID), id).rate;
      if (without != null && Math.abs(displayed(m, without) - displayed(m, rate)) > tolerance(m)) moved++;
    }
    expect(moved, 'the in-window study moves some tile').toBeGreaterThan(0);

    const plots = await page.locator('tr.distrow svg.dist').evaluateAll((svgs) =>
      svgs.map((svg) => [svg.getAttribute('data-metric') ?? '', [...new Set([...svg.querySelectorAll('[data-study]')].map((el) => el.getAttribute('data-study') ?? ''))].sort()]),
    );
    expect(plots.length).toBeGreaterThan(0);
    for (const [id, marked] of /** @type {Array<[string, string[]]>} */ (plots)) {
      const rated = inWindow.filter((s) => pooled(readData, [s], id).denominator > 0).map((s) => s.StudyID).sort();
      expect(marked, id).toEqual(rated);
    }
    expect(plots.filter(([, marked]) => marked.includes(off.StudyID)).length, 'the in-window study has a mark').toBeGreaterThan(0);

    // Under the sub-path, an override is a route: drop the last one first.
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.goto('about:blank');
    await app.open('#view=custom&group=phase', windowed);
    await control(page, 'button[data-show="trend"]').click();
    const group = windowHistory.filter((s) => s.StudyID === off.StudyID || s.StudyID === early.StudyID);
    for (const m of /** @type {MetricMeta[]} */ (offered(shownMetrics(portfolio.metrics)))) {
      // The group's snapshots, then its end on the cycle date, which no study in it reported: drawn, not counted. With no
      // value there the line keeps to its values, as every portfolio sparkline does (14.06 asks for the end only then).
      const reported = pooledTrend(readData, group, m.MetricID).filter((p) => p.date < cycle.SnapshotDate).map((p) => p.rate).filter((r) => r != null);
      const latest = pooled(readData, [windowHistory[2]], m.MetricID).rate ?? reported.at(-1);
      await expect(page.locator(`svg[aria-label^="P4 · ${shownLabel(m)} trend:"]`), `P4 ${m.Abbreviation}: the trend ends on the cycle date at the in-window study`).toHaveAttribute(
        'aria-label',
        `P4 · ${shownLabel(m)} trend: ${reported.length} snapshots, latest ${(/** @type {number} */ (latest) * 100).toFixed(1)}%`,
      );
      const own = pooledTrend(readData, [windowHistory[2]], m.MetricID).map((p) => p.rate).filter((r) => r != null);
      await expect(page.locator(`svg[aria-label^="${off.StudyID} · ${shownLabel(m)} trend:"]`), `${off.StudyID} ${m.Abbreviation}: its own trend keeps to its snapshots`).toHaveAttribute(
        'aria-label',
        `${off.StudyID} · ${shownLabel(m)} trend: ${own.length} snapshots, latest ${(/** @type {number} */ (own.at(-1)) * 100).toFixed(1)}%`,
      );
    }
  });
  test('14.07: the notice sits under the table\'s status line and starts closed on every load, a line counting the studies left out, and opens and closes to name them; left open, a reload starts it closed (#14)', async ({ app, page }) => {
    const item = `${off.StudyID}: off cycle, latest snapshot ${offLatest}`;
    await app.open('', offCycle);
    const notice = page.locator('.cycle-notice');
    await expect(notice).toHaveJSProperty('open', false);
    expect(await visibleLines(notice), 'closed').toEqual([heading]);
    await expect(page.locator('.portfolio-table > .showing + .cycle-notice'), 'right under the status line').toHaveCount(1);
    await expect(page.locator('.content > .cycle-notice'), 'not above the table').toHaveCount(0);
    const [frame, showing, box] = await Promise.all(['.tblwrap', '.portfolio-table > .showing', '.cycle-notice'].map((s) => page.locator(s).boundingBox()));
    expect(/** @type {any} */ (box).y, 'below the frame and the status line').toBeGreaterThanOrEqual(Math.max(/** @type {any} */ (frame).y + /** @type {any} */ (frame).height, /** @type {any} */ (showing).y + /** @type {any} */ (showing).height) - 1);
    await notice.locator('summary').click();
    expect(await visibleLines(notice), 'open').toEqual([heading, item]);
    await notice.locator('summary').click();
    expect(await visibleLines(notice), 'closed again').toEqual([heading]);
    await page.locator('.cycle-notice summary').focus();
    await page.keyboard.press('Enter');
    await expect(notice, 'opened by keyboard').toHaveJSProperty('open', true);

    await page.reload();
    await expect(page.locator('.cycle-notice'), 'reloaded while open').toHaveJSProperty('open', false);
    expect(await visibleLines(page.locator('.cycle-notice')), 'reloaded: closed').toEqual([heading]);
  });

  test('14.07: open, a long notice scrolls within a bounded height, reached and scrolled by keyboard, and at 1440px and 1024px the page stays one window high (#14)', async ({ app, page }) => {
    const dropped = studies.slice(0, 6).map((s) => s.StudyID);
    const missing = Array.from({ length: 10 }, (_, i) => `STUDY0${80 + i}`);
    await app.open('', {
      portfolio: (/** @type {any} */ manifest) => {
        for (const s of manifest.studies) if (dropped.includes(s.StudyID)) s.snapshots = s.snapshots.filter((/** @type {string} */ d) => d !== cycle.SnapshotDate);
      },
      summary: (/** @type {any} */ summary) => {
        for (const s of summary.studies) if (dropped.includes(s.StudyID)) s.snapshots = s.snapshots.filter((/** @type {string} */ d) => d !== cycle.SnapshotDate);
        summary.counts = summary.counts.filter((/** @type {any} */ r) => !(dropped.includes(r.StudyID) && r.SnapshotDate === cycle.SnapshotDate));
        summary.cycle.studies.push(...missing);
      },
    });
    const notice = page.locator('.cycle-notice');
    const list = notice.locator('ul');
    await notice.locator('summary').click();
    await expect(list.locator('li')).toHaveCount(dropped.length + missing.length);
    // Chromium 130 and later focus any scrolling box by keyboard; the browser floor, Chrome 105, needs the tabindex.
    await expect(list, 'focusable in browsers that don\'t focus scrolling boxes').toHaveAttribute('tabindex', '0');
    await expect(notice.locator('summary')).toHaveText(leftOut(dropped.length + missing.length));
    // A window tall enough for the table frame's minimum (#62) beside the open notice, with room for text that sets a
    // little taller, as Linux's fonts do.
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 700 });
      const seen = await page.evaluate(() => {
        const ul = /** @type {HTMLElement} */ (document.querySelector('.cycle-notice ul'));
        return { page: document.documentElement.scrollHeight - innerHeight, list: ul.scrollHeight - ul.clientHeight, bottom: ul.getBoundingClientRect().bottom - innerHeight };
      });
      expect(seen.page, `${width}px: the page doesn't scroll`).toBeLessThanOrEqual(0);
      expect(seen.bottom, `${width}px: the list ends inside the window`).toBeLessThanOrEqual(0);
      expect(seen.list, `${width}px: the list scrolls within itself`).toBeGreaterThan(0);

      await notice.locator('summary').focus();
      await page.keyboard.press('Tab');
      await expect(list, `${width}px: Tab reaches the list`).toBeFocused();
      await page.keyboard.press('End');
      await expect.poll(() => list.evaluate((ul) => ul.scrollHeight - ul.clientHeight - ul.scrollTop), `${width}px: End scrolls to the last`).toBeLessThanOrEqual(1);
      await page.keyboard.press('Home');
      await expect.poll(() => list.evaluate((ul) => ul.scrollTop), `${width}px: Home scrolls back`).toBe(0);
    }
  });

  test('14.08: Admin\'s Cycle notice hides the notice and the status line then counts the studies left out; Hidden writes cycle=hidden, which survives a reload and a study link and its back link; shown again, the notice returns, the count goes and the address drops it; with none left out there is no count; a study report\'s Admin has no such setting (#14)', async ({ app, page }) => {
    const status = page.locator('.portfolio-table > .showing');
    const hiddenHere = async (/** @type {string} */ where) => {
      await expect(page.locator('.portfolio-table'), where).toBeVisible();
      await expect(page.locator('.cycle-notice'), where).toHaveCount(0);
      await expect(status, where).toContainText(`${studies.length - 1} / ${studies.length - 1} studies`);
      expect(await status.textContent(), where).toMatch(/ · 1 left out of the cycle( ·|$)/);
      expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('cycle'), `${where}: the address`).toBe('hidden');
    };
    const target = /** @type {string} */ (studies.find((s) => s !== off)?.StudyID);
    // The study report sits beside the rewritten portfolio, so its link and back link work in file mode too.
    await app.openReport('portfolio', {
      document: (/** @type {any} */ doc) => {
        offCycle.portfolio({ studies: doc.studies });
        offCycle.summary(doc.summary);
      },
      beside: [target],
    });
    await page.locator('#app > .layout').waitFor();
    await chooseAdmin(page, 'cycle', 'hidden');
    await closeControls(page);
    await hiddenHere('hidden');
    await page.reload();
    await hiddenHere('reloaded');
    await page.locator(`#app .portfolio-table a[data-study="${target}"]`).click();
    await page.locator(`#app > [data-study="${target}"] .card`).first().waitFor();
    expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('cycle'), 'the study report\'s address').toBe('hidden');
    await page.locator('#app a.back').click();
    await hiddenHere('back link');

    await chooseAdmin(page, 'cycle', 'shown');
    await closeControls(page);
    await expect(page.locator('.cycle-notice')).toHaveCount(1);
    await expect(status).not.toContainText('left out');
    expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).has('cycle'), 'Shown, the default, writes nothing').toBe(false);

    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.goto('about:blank');
    await app.open('#cycle=hidden');
    await expect(page.locator('tbody tr[data-hl]')).toHaveCount(studies.length);
    await expect(status, 'every study in cycle').not.toContainText('left out');

    await app.openStudy(studies[0].StudyID);
    await page.locator('#header-controls [data-open="admin"]').click();
    await expect(page.locator('.admin-pop')).toBeVisible();
    expect(await page.locator('.admin-pop .ctl > label').allTextContents()).not.toContain('Cycle notice');
  });
});
