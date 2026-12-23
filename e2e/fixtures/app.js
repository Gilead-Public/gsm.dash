// @ts-check
import { test as base, expect } from '@playwright/test';
/** @typedef {import('@playwright/test').Page} Page */
import { existsSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseProject, requireRunDir } from '../projects.js';

const RUN_DIR = resolve(requireRunDir());
const RUN_ID = process.env.VALIDATION_RUN_ID ?? 'dev';
const COMMIT = process.env.VALIDATION_COMMIT ?? 'uncommitted';

/** @typedef {import('../projects.js').Artifact} Artifact */
/** @typedef {import('../../validation/lib/criteria.js').Mode} Mode */

/**
 * @param {import('@playwright/test').TestInfo} testInfo
 */
function projectOf(testInfo) {
  const project = parseProject(testInfo.project.name);
  if (!project) throw new Error(`unknown Playwright project "${testInfo.project.name}"`);
  return project;
}

/** The example data the reports under test were built from, as the run kept it. */
export const DATA_DIR = join(RUN_DIR, 'build/data');
/** One report per study, each a single file. */
export const REPORTS_DIR = join(RUN_DIR, 'build/reports');
/**
 * @param {string} path
 */
export const readData = (path) => JSON.parse(readFileSync(join(DATA_DIR, path), 'utf8'));

/**
 * The metrics the example portfolio offers: those given, without the ones its configuration excludes (#16).
 * @template {{ MetricID: string }} T
 * @param {T[]} metrics
 * @returns {T[]}
 */
export const offered = (metrics) => {
  const excluded = readData('config.json').exclude ?? [];
  return metrics.filter((m) => !excluded.includes(m.MetricID));
};

/**
 * A metric's label on the portfolio under the default Metric labels, Short name (#46): its short name, or its
 * abbreviation where the catalog has none or a blank one.
 * @param {{ Abbreviation: string, ShortName?: string }} metric
 */
export const shownLabel = (metric) => (metric.ShortName?.trim() ? metric.ShortName : metric.Abbreviation);

/**
 * Opens the portfolio on the built-in Cell display, Compact: the example configuration without its `view` (#16).
 * @type {DataOverrides}
 */
export const BUILT_IN_VIEW = { config: (config) => void delete config.view };

/**
 * Test-only data changes, applied in place to the report's injected document. The code under test is unchanged: in
 * file mode the report is rewritten into a copy; in sub-path mode its request is intercepted.
 * @typedef {object} DataOverrides
 * @property {(manifest: any) => void} [portfolio]
 * @property {(summary: any) => void} [summary]
 * @property {(snapshot: any) => void} [snapshot]
 * @property {(config: any) => void} [config] Changes the portfolio's configuration.
 */

/**
 * @typedef {object} App
 * @property {Artifact} artifact
 * @property {Mode} mode
 * @property {(hash?: string, overrides?: DataOverrides) => Promise<void>} open Opens `portfolio.html`, at an optional `#` hash, and waits for it to render.
 * @property {(studyId: string, overrides?: DataOverrides, hash?: string) => Promise<void>} openStudy Opens one study's report, at an optional `#` hash, and waits for its tiles.
 * @property {(name: string, overrides?: ReportOverrides, hash?: string) => Promise<string>} openReport Opens one report, `portfolio` or a StudyID, at an optional `#` hash, and waits for it to show its data or its error state. Returns the URL opened, without the hash.
 */

/**
 * Test-only changes to a report's injected data, applied as for DataOverrides.
 * @typedef {object} ReportOverrides
 * @property {(doc: any) => void} [document] Changes the data document.
 * @property {string} [text] Replaces the injected text outright, for data that isn't a document at all.
 * @property {string[]} [beside] Reports, by name, that the rewritten report's links must reach. In file mode they are
 *   linked into its folder unchanged; under the sub-path they are served as they are.
 */

/**
 * The same data changes for a study report's document: `portfolio` sees the report base, the catalog and the study's
 * entry as a one-study manifest, and `snapshot` sees each of the study's snapshots.
 * @param {DataOverrides} overrides
 * @returns {ReportOverrides}
 */
function asReportOverrides(overrides) {
  if (overrides.summary) throw new Error('a study report carries no portfolio summary; summary overrides need the portfolio report');
  return {
    document(doc) {
      if (overrides.portfolio) {
        const manifest = { generated: doc.generated, reportBase: doc.reportBase, metrics: doc.metrics, studies: [doc.study] };
        overrides.portfolio(manifest);
        doc.metrics = manifest.metrics;
        [doc.study] = manifest.studies;
        if (manifest.reportBase === undefined) delete doc.reportBase;
        else doc.reportBase = manifest.reportBase;
      }
      if (overrides.snapshot) for (const snapshot of doc.snapshots) overrides.snapshot(snapshot);
    },
  };
}

/**
 * The same data changes for the portfolio report's document: `portfolio` sees the report base, the catalog and the
 * studies as a manifest, and `summary` sees the summary. The portfolio report carries no study files.
 * @param {DataOverrides} overrides
 * @returns {ReportOverrides}
 */
function asPortfolioOverrides(overrides) {
  if (overrides.snapshot) throw new Error('the portfolio report carries no study files; snapshot overrides need a study report');
  return {
    document(doc) {
      if (overrides.portfolio) {
        const manifest = { generated: doc.generated, reportBase: doc.reportBase, metrics: doc.metrics, studies: doc.studies };
        overrides.portfolio(manifest);
        doc.metrics = manifest.metrics;
        doc.studies = manifest.studies;
        if (manifest.reportBase === undefined) delete doc.reportBase;
        else doc.reportBase = manifest.reportBase;
      }
      overrides.summary?.(doc.summary);
      if (overrides.config) overrides.config((doc.config ??= {}));
    },
  };
}

const DATA_BLOCK = /(<script type="application\/json" id="gsm-data">)([\s\S]*?)(<\/script>)/;

/**
 * @param {string} html
 * @param {ReportOverrides} overrides
 * @returns {string}
 */
function rewriteReport(html, overrides) {
  if (!DATA_BLOCK.test(html)) throw new Error('the report has no #gsm-data block');
  return html.replace(DATA_BLOCK, (_, open, text, close) => {
    if (overrides.text !== undefined) return `${open}${overrides.text}${close}`;
    const doc = JSON.parse(text);
    overrides.document?.(doc);
    return `${open}${JSON.stringify(doc).replace(/</g, '\\u003c')}${close}`;
  });
}

/**
 * @typedef {object} Evidence
 * @property {(page: Page, label: string) => Promise<string>} shot A stamped full-page screenshot, attached to the test as evidence. Returns its path.
 * @property {(page: Page, target: import('@playwright/test').Locator, label: string) => Promise<string>} hoverShot The same, with `target` hovered and any tooltip of its own showing throughout the capture. Retaken if the hover is lost; fails if it is lost every time.
 */

/**
 * @param {string} s
 */
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const HOVER_ATTEMPTS = 3;

/**
 * Hovers `target`, waits for its tooltip if it has one, and watches both. The function returned says whether the
 * hover held from then until it is called.
 * @param {Page} page
 * @param {import('@playwright/test').Locator} target
 * @returns {Promise<() => Promise<boolean>>}
 */
async function holdHover(page, target) {
  await page.mouse.move(0, 0);
  await target.hover();
  const tipped = await target.evaluate((el) => !!el.closest('[data-tip]'));
  if (tipped) await expect(page.locator('#gsm-tooltip')).toBeVisible();
  const watch = await page.evaluateHandle(() => {
    const seen = { lost: false };
    const tip = document.getElementById('gsm-tooltip');
    if (tip) new MutationObserver(() => { if (tip.hidden) seen.lost = true; }).observe(tip, { attributes: true, attributeFilter: ['hidden'] });
    return seen;
  });
  return async () => {
    const lost = tipped && (await watch.evaluate((seen) => seen.lost || !document.getElementById('gsm-tooltip')?.checkVisibility()));
    return !lost && (await target.evaluate((el) => el.matches(':hover')));
  };
}

/** @typedef {import('@playwright/test').PlaywrightTestArgs & import('@playwright/test').PlaywrightTestOptions} TestArgs */
/** @typedef {import('@playwright/test').PlaywrightWorkerArgs & import('@playwright/test').PlaywrightWorkerOptions} WorkerArgs */

export const test = base.extend(/** @type {import('@playwright/test').Fixtures<{ app: App, evidence: Evidence, rewritten: Set<string>, pageErrors: string[], endState: void }, {}, TestArgs, WorkerArgs>} */ ({
  // The report copies a test had rewritten, each several megabytes: kept only when the test fails, to look into it.
  rewritten: async ({}, use, testInfo) => {
    /** @type {Set<string>} */
    const paths = new Set();
    await use(paths);
    if (testInfo.status === 'passed') for (const path of paths) rmSync(path, { force: true });
  },

  pageErrors: async ({ page }, use) => {
    /** @type {string[]} */
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await use(errors);
    expect(errors, 'uncaught errors in the page').toEqual([]);
  },

  app: async ({ rewritten, page, context, pageErrors }, use, testInfo) => {
    void pageErrors;
    const { artifact, mode } = projectOf(testInfo);
    if (mode === 'file') await context.route(/^https?:/, (route) => route.abort());
    const base = testInfo.project.use.baseURL;
    await use({
      artifact,
      mode,
      async open(hash = '', overrides) {
        await this.openReport('portfolio', overrides && asPortfolioOverrides(overrides), hash);
        await page.locator('#app > .layout').waitFor();
      },
      async openStudy(studyId, overrides, hash = '') {
        await this.openReport(studyId, overrides && asReportOverrides(overrides), hash);
        await page.locator('#app > .study-page .cards > *').first().waitFor();
      },
      async openReport(name, overrides, hash = '') {
        const file = join(REPORTS_DIR, `${name}.html`);
        let url = mode === 'file' ? `file://${file}` : `${base}${encodeURIComponent(name)}.html`;
        if (overrides && mode === 'file') {
          const variant = testInfo.outputPath(`${name}.html`);
          // Never write through a link to a report under test.
          rmSync(variant, { force: true });
          rewritten.add(variant);
          writeFileSync(variant, rewriteReport(readFileSync(file, 'utf8'), overrides));
          for (const other of overrides.beside ?? []) {
            const at = testInfo.outputPath(`${other}.html`);
            if (!existsSync(at)) symlinkSync(join(REPORTS_DIR, `${other}.html`), at);
            rewritten.add(at);
          }
          url = `file://${variant}`;
        } else if (overrides) {
          await page.route(url, async (r) => {
            const response = await r.fetch();
            await r.fulfill({ response, body: rewriteReport(await response.text(), overrides) });
          });
        }
        await page.goto(`${url}${hash}`);
        await page.locator('#app > [data-study], #app > .layout, #app > [role=alert]').first().waitFor();
        return url;
      },
    });
  },

  evidence: async ({}, use, testInfo) => {
    const { artifact, mode } = projectOf(testInfo);
    /** @param {Page} page @param {string} label */
    const capture = async (page, label) => {
      const id = /^(\d+\.\d{2}):/.exec(testInfo.title)?.[1] ?? 'untraced';
      const stamp = `${new Date().toISOString()} · run ${RUN_ID} · ${COMMIT.slice(0, 12)} · ${id} · ${artifact}/${mode}`;
      await page.evaluate((text) => {
        const d = document.createElement('div');
        d.id = '__evidence_banner';
        d.textContent = text;
        // In normal flow after the page content, so the stamp never covers what the screenshot evidences.
        Object.assign(d.style, { display: 'block', font: '12px ui-monospace, monospace', background: '#111', color: '#fff', padding: '4px 8px' });
        document.body.append(d);
      }, stamp);
      const path = testInfo.outputPath(`${id}--${slug(label)}.png`);
      await page.screenshot({ path, fullPage: true });
      await page.evaluate(() => document.getElementById('__evidence_banner')?.remove());
      return path;
    };
    // testInfo.attach() would copy the file, storing every screenshot twice.
    /** @param {string} path */
    const record = (path) => {
      if (testInfo.attachments.some((a) => a.path === path)) throw new Error(`two screenshots of this test share the file name ${path}`);
      testInfo.attachments.push({ name: 'evidence', path, contentType: 'image/png' });
      return path;
    };
    await use({
      async shot(page, label) {
        return record(await capture(page, label));
      },
      async hoverShot(page, target, label) {
        for (let i = 0; i < HOVER_ATTEMPTS; i++) {
          const held = await holdHover(page, target);
          const path = await capture(page, label);
          if (await held()) return record(path);
        }
        throw new Error(`"${label}": the hover was lost during each of ${HOVER_ATTEMPTS} captures`);
      },
    });
  },

  // Every traced browser test ends with a stamped screenshot of the page it verified. A passed test that cannot
  // produce one fails; a failed test's screenshot is best effort.
  endState: [async ({ rewritten, page, evidence }, use, testInfo) => {
    void rewritten; // Torn down after this, once the outcome is final.
    await use();
    if (!/^\d+\.\d{2}:/.test(testInfo.title) || page.url() === 'about:blank') return;
    // A test that already attached its own evidence screenshot needs no second, near-identical one.
    if (testInfo.attachments.some((a) => a.name === 'evidence')) return;
    try {
      await evidence.shot(page, 'end state');
    } catch (e) {
      if (testInfo.status === 'passed') throw e;
    }
  }, { auto: true }],
}));

export { expect };
