// @ts-check
// 12.02 regression evidence: the study page's cards (#32), recorded state by state in
// e2e/__snapshots__/study-baseline.spec.js/ and shared by both delivery modes. Each state is reached through the UI and
// recorded as the page's DOM (by hash), its accessibility tree, every card and the marks it visibly draws, the drill-in
// panel with the series and values its gsm.viz chart draws, and any open tooltip. Chart contents are recorded from the
// chart's data rather than its pixels, which differ by platform. Re-recorded when the metric hovers lost their
// question numbers and tracker notes (#902), with nothing else changed.
import { readData, test } from './fixtures/app.js';
import { CHARTS, panelOf, ROOM_FOR_EVERY_BAR, styleFromStart } from './fixtures/tiles.js';
import { domLine, expectRecorded } from './fixtures/baseline.js';
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').TestInfo} TestInfo */

test.describe.configure({ timeout: 90_000 });

const portfolio = readData('portfolio.json');
/** @type {Array<{ StudyID: string, snapshots: string[] }>} */
const studies = portfolio.studies;
/** @type {Array<{ MetricID: string, Widget?: string, Widgets?: string[] }>} */
const catalog = portfolio.metrics;
const study = studies[0];
const second = 'STUDY006';

/**
 * @param {Page} page
 * @param {string} name
 * @param {string} artifact
 */
async function capture(page, name, artifact) {
  const root = page.locator('#app > .study-page');
  // #13 adds a report link to configured tiles after this baseline was pinned; its own tests check those links, so
  // they are left out here and every other part of the page is still compared with the page before #12.
  const dom = await root.evaluate((el) => {
    const copy = /** @type {Element} */ (el.cloneNode(true));
    for (const link of copy.querySelectorAll('.report-link')) link.remove();
    // The study bar (#48) holds the report's buttons, which #24 and #59 check: the record leaves them and the bar's own
    // box out, so the back link and the study line are compared as before.
    copy.querySelector('.study-bar #header-controls')?.remove();
    const bar = copy.querySelector('.study-bar');
    bar?.replaceWith(...bar.childNodes);
    // The headers' common heights (#48, #58) are measured from text that may wrap differently with another platform's
    // fonts; 48.10 and 58.03 check them, so the record leaves them out.
    for (const el of /** @type {HTMLElement[]} */ ([...copy.querySelectorAll('.tiles.cards, .tiles.cards > .card')])) {
      el.style.removeProperty('--head-min');
      el.style.removeProperty('--part-head-min');
      el.style.removeProperty('--lead-min');
      el.style.removeProperty('--brow-room');
      if (!el.getAttribute('style')) el.removeAttribute('style');
    }
    return copy.innerHTML;
  });
  await root.evaluate((el) => {
    el.querySelectorAll('.report-link').forEach((a) => a.setAttribute('hidden', ''));
    el.querySelector('.study-bar #header-controls')?.setAttribute('style', 'display: none');
  });
  const aria = await root.ariaSnapshot();
  await root.evaluate((el) => {
    el.querySelectorAll('.report-link').forEach((a) => a.removeAttribute('hidden'));
    el.querySelector('.study-bar #header-controls')?.removeAttribute('style');
  });
  const rendered = await root.evaluate((el) => {
    const shown = (/** @type {Element} */ e) => {
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const text = (/** @type {Element | null} */ e) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
    /** @type {Record<string, string>} */
    const marks = { points: 'circle', bars: 'rect', lines: 'path', breakdowns: '.dist-row', cells: '.sum-table td', charts: '.viz canvas', empty: '.nd' };
    const drawn = (/** @type {Element} */ scope) =>
      Object.entries(marks)
        .map(([k, sel]) => [k, [...scope.querySelectorAll(sel)].filter(shown).length])
        .filter(([, n]) => n)
        .map(([k, n]) => `${k} ${n}`)
        .join(', ') || 'no marks';
    const tiles = [...el.querySelectorAll('.card.panel .panel-part')].map((t) => `${t.getAttribute('data-card')} · ${t.getAttribute('data-metric-id') ?? '-'}: ${drawn(t)}`);
    const detail = el.querySelector('.detail');
    const tip = document.getElementById('gsm-tooltip');
    const plain = (/** @type {unknown} */ v) => v === null || ['string', 'number', 'boolean'].includes(typeof v);
    const fields = (/** @type {any} */ p) =>
      p && typeof p === 'object'
        ? Object.keys(p)
            .sort()
            .filter((k) => plain(p[k]))
            .map((k) => `${k}=${p[k]}`)
            .join(' ')
        : String(p);
    const STYLE = ['backgroundColor', 'borderColor', 'borderWidth', 'borderDash', 'radius', 'pointStyle', 'showLine'];
    /** Options as the chart resolved them for drawing, after any colour or size callback has run. */
    const style = (/** @type {any} */ o) =>
      o ? STYLE.filter((k) => o[k] !== undefined).map((k) => `${k}=${Array.isArray(o[k]) ? `[${o[k].join(',')}]` : String(o[k])}`).join(' ') : 'none';
    const runsOf = (/** @type {string[]} */ values) => {
      /** @type {string[]} */
      const out = [];
      for (let i = 0; i < values.length; ) {
        let j = i;
        while (j < values.length && values[j] === values[i]) j++;
        out.push(j - i > 1 ? `${values[i]} ×${j - i}` : values[i]);
        i = j;
      }
      return out.join(' | ');
    };
    const chart = /** @type {any} */ (detail?.querySelector('.viz canvas'))?.chart;
    const series = chart
      ? [
          `type ${chart.config.type}; labels: ${(chart.data.labels ?? []).join(' | ')}`,
          `labels hidden through the legend: ${(chart.data.labels ?? []).filter((/** @type {unknown} */ _, /** @type {number} */ j) => !chart.getDataVisibility(j)).join(' | ') || 'none'}`,
          ...chart.data.datasets.flatMap((/** @type {any} */ d, /** @type {number} */ i) => {
            const controller = chart.getDatasetMeta(i).controller;
            return [
              `dataset ${i} ${d.type ?? ''} "${d.label ?? ''}" ${chart.isDatasetVisible(i) ? 'visible' : 'hidden'}; line ${controller.datasetElementType ? style(controller.resolveDatasetElementOptions('default')) : 'none'}`,
              `    marks: ${runsOf(d.data.map((/** @type {unknown} */ _, /** @type {number} */ j) => style(controller.resolveDataElementOptions(j, 'default')))) || 'none'}`,
              `    data: ${d.data.map(fields).join('; ')}`,
            ];
          }),
          ...Object.entries(chart.options.plugins?.annotation?.annotations ?? {}).map(
            ([k, a]) => `annotation ${k}: ${fields(a)}${a?.label ? ` label: ${fields(a.label)}` : ''}`,
          ),
        ]
      : [];
    return {
      series,
      tiles,
      detail: detail ? `${text(detail.querySelector('.detail-head .abbr'))} · ${text(detail.querySelector('[aria-selected="true"]'))} · ${text(detail.querySelector('.viz-cap'))}: ${drawn(detail)}` : 'closed',
      tooltip: tip && shown(tip) ? tip.innerHTML : 'none',
    };
  });
  const text = [
    `state: ${name} (${artifact})`,
    domLine(dom),
    `tooltip: ${rendered.tooltip}`,
    `drill-in: ${rendered.detail}`,
    ...rendered.series.map((line) => `  ${line}`),
    'cards:',
    ...rendered.tiles.map((t) => `  ${t}`),
    'accessibility:',
    aria,
    '',
  ].join('\n');
  return { text, dom };
}

/**
 * @param {Page} page
 * @param {TestInfo} testInfo
 * @param {string} artifact
 * @param {string} name
 */
async function expectState(page, testInfo, artifact, name) {
  await expectRecorded(testInfo, `${artifact}-${name}.txt`, await capture(page, name, artifact));
}

test.describe('the study page against its recorded baseline', () => {
  // The records hold every bar, so they are the same whatever fonts the platform has.
  test.beforeEach(({ page }) => styleFromStart(page, ROOM_FOR_EVERY_BAR));

  test('12.02: the study page matches its baseline at its defaults and with the drill-in panel on each tab (#12)', async ({ app, page }, testInfo) => {
    await app.openStudy(study.StudyID);
    await expectState(page, testInfo, app.artifact, 'default');
    await page.goto('about:blank');
    await app.openStudy(study.StudyID, undefined, `#${CHARTS}`);
    await page.locator('button[data-detail-metric="Analysis_kri0001"]').click();
    for (const tab of ['Bar chart', 'Scatter plot', 'Over time']) {
      await page.locator('.detail').getByRole('tab', { name: tab }).click();
      await page.locator('.detail .viz canvas').waitFor();
      await expectState(page, testInfo, app.artifact, `drill-in-${tab.toLowerCase().replace(/ /g, '-')}`);
    }
  });

  test('12.02: the study page matches its baseline with a breakdown configured but no rows for it (#12)', async ({ app, page }, testInfo) => {
    const configured = /** @type {{ MetricID: string }} */ (catalog.find((m) => m.Widget === 'distribution-bar'));
    await app.openStudy(study.StudyID, {
      snapshot: (snap) => {
        if (snap.distributions) snap.distributions = snap.distributions.filter((/** @type {{ MetricID: string }} */ d) => d.MetricID !== configured.MetricID);
      },
    });
    await expectState(page, testInfo, app.artifact, 'breakdown-no-rows');
  });

  test('12.02: the study page matches its baseline for another study, and with a metric definition open (#12)', async ({ app, page }, testInfo) => {
    await app.openStudy(second);
    await expectState(page, testInfo, app.artifact, 'second-study');
    await panelOf(page, 'screening-disposition').locator(':scope > .tile-head .name').hover();
    await page.locator('#gsm-tooltip').waitFor();
    await expectState(page, testInfo, app.artifact, 'tooltip-definition');
  });
});
