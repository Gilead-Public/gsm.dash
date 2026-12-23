// @ts-check
import { modesFor } from '../validation/lib/baseline.js';
import { MODES } from '../validation/lib/criteria.js';
/** @typedef {import('../validation/lib/baseline.js').Baseline} Baseline */
/** @typedef {import('../validation/lib/criteria.js').Mode} Mode */

/**
 * `reports`: one self-contained file per report, which is what ships.
 * @typedef {'reports'} Artifact
 */

/** @type {readonly Artifact[]} */
export const ARTIFACTS = ['reports'];

/** Visual acceptance is recorded against the artifact users receive. */
/** @type {Artifact} */
export const SHIPPED = 'reports';

/**
 * The artifacts each spec runs against. The gate requires a pass, and for browser criteria a screenshot, in every
 * mode of every artifact listed for the spec that holds a criterion's tests.
 * @type {Readonly<Record<string, readonly Artifact[]>>}
 */
export const SPEC_ARTIFACTS = {
  'e2e/cross-report.spec.js': ['reports'],
  'e2e/delivery.spec.js': ['reports'],
  'e2e/cards.spec.js': ['reports'],
  'e2e/distribution.spec.js': ['reports'],
  'e2e/pd-categories.spec.js': ['reports'],
  'e2e/header.spec.js': ['reports'],
  'e2e/header-buttons.spec.js': ['reports'],
  'e2e/kri-groups.spec.js': ['reports'],
  'e2e/portfolio-config.spec.js': ['reports'],
  'e2e/portfolio-hovers.spec.js': ['reports'],
  'e2e/portfolio-legibility.spec.js': ['reports'],
  'e2e/portfolio-links.spec.js': ['reports'],
  'e2e/portfolio.spec.js': ['reports'],
  'e2e/prototype-removal.spec.js': ['reports'],
  'e2e/snapshot-cycle.spec.js': ['reports'],
  'e2e/table-columns.spec.js': ['reports'],
  'e2e/portfolio-baseline.spec.js': ['reports'],
  'e2e/study-baseline.spec.js': ['reports'],
  'e2e/admin-panel.spec.js': ['reports'],
  'e2e/saved-view.spec.js': ['reports'],
  'e2e/cell-display.spec.js': ['reports'],
  'e2e/metric-order.spec.js': ['reports'],
  'e2e/facelift.spec.js': ['reports'],
  'e2e/study-config.spec.js': ['reports'],
  'e2e/study-view.spec.js': ['reports'],
  'e2e/panels.spec.js': ['reports'],
  'e2e/panel-config.spec.js': ['reports'],
  'e2e/summary-table.spec.js': ['reports'],
  'e2e/references.spec.js': ['reports'],
  'e2e/study-filter.spec.js': ['reports'],
  'e2e/report-links.spec.js': ['reports'],
  'e2e/study-page.spec.js': ['reports'],
  'e2e/summary.spec.js': ['reports'],
  'e2e/reports.spec.js': ['reports'],
  'e2e/portfolio-link.spec.js': ['reports'],
  'e2e/overview-strip.spec.js': ['reports'],
  'e2e/not-available.spec.js': ['reports'],
  'e2e/report-logo.spec.js': ['reports'],
  'e2e/overview-strip-scrollbars.spec.js': ['reports'],
  'e2e/portfolio-frame-scrollbars.spec.js': ['reports'],
  'e2e/distribution-row.spec.js': ['reports'],
  'e2e/time-series.spec.js': ['reports'],
  'e2e/subject-metric.spec.js': ['reports'],
};

/**
 * @param {Artifact} artifact
 * @param {Mode} mode
 */
export const projectName = (artifact, mode) => `${artifact}-${mode}`;

/**
 * @param {string | undefined} name
 * @returns {{ artifact: Artifact; mode: Mode } | null}
 */
export function parseProject(name) {
  for (const artifact of ARTIFACTS) {
    for (const mode of MODES) if (name === projectName(artifact, mode)) return { artifact, mode };
  }
  return null;
}

/**
 * Every artifact × mode pair some spec targets.
 * @param {Readonly<Record<string, readonly Artifact[]>>} specs
 * @returns {{ artifact: Artifact; mode: Mode }[]}
 */
export function targetedProjects(specs = SPEC_ARTIFACTS) {
  const artifacts = ARTIFACTS.filter((a) => Object.values(specs).some((list) => list.includes(a)));
  return artifacts.flatMap((artifact) => MODES.map((mode) => ({ artifact, mode })));
}

/**
 * The titles of the browser tests a delivery mode leaves out: those of criteria whose baseline entry names other
 * modes only. They are never listed there, since the gate fails on a listed test that is skipped.
 * @param {Pick<Baseline, 'issues'>} baseline
 * @param {Mode} mode
 * @returns {RegExp[]}
 */
export const excludedTests = (baseline, mode) =>
  baseline.issues
    .flatMap((issue) => issue.criteria)
    .filter((c) => c.modes && !modesFor(c).includes(mode))
    .map((c) => new RegExp(`(?:^|\\s)${c.id.replace('.', '\\.')}: `));

/**
 * The run folder holding the builds under test. There is deliberately no default: browser tests run only against
 * builds of the current tree, which the validation runner makes before it starts Playwright.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
export function requireRunDir(env = process.env) {
  const dir = env.VALIDATION_RUN_DIR;
  if (!dir) {
    throw new Error('VALIDATION_RUN_DIR is not set. Run browser tests with `npm run e2e`, which builds the current tree into a fresh run folder first.');
  }
  return dir;
}
