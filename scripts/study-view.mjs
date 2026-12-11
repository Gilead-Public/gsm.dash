// @ts-check
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { STUDY_BUTTONS, controlsProblems } from '../src/data/portfolio-config.js';

export const EXAMPLE_STUDY_VIEW = join(dirname(fileURLToPath(import.meta.url)), '../examples/study-view.yaml');

const KEYS = ['panels', 'breakdowns', 'controls'];

/** @typedef {{ panels: any[], breakdowns: Record<string, any>, controls?: Partial<Record<string, boolean>> }} StudyView */

/**
 * A study-view file's `panels` and `breakdowns`, and its `controls` when it has them, as a study document carries them
 * (#52).
 * @param {string} [file]
 * @returns {StudyView}
 */
export function readStudyView(file = EXAMPLE_STUDY_VIEW) {
  return checkStudyView(parse(readFileSync(file, 'utf8')), file);
}

/**
 * A study view with its two blocks, each of its type, and optionally the header buttons it hides; throws, naming
 * `source`, otherwise.
 * @param {any} view
 * @param {string} source
 * @returns {StudyView}
 */
export function checkStudyView(view, source) {
  const isMap = (/** @type {unknown} */ v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isMap(view)) throw new Error(`${source}: \`panels\` must be a list of panels`);
  const unknown = Object.keys(view).filter((k) => !KEYS.includes(k));
  if (unknown.length) throw new Error(`${source}: unknown keys ${unknown.join(', ')}; a study view has panels, breakdowns and controls`);
  if (!Array.isArray(view.panels)) throw new Error(`${source}: \`panels\` must be a list of panels`);
  if (!isMap(view.breakdowns)) throw new Error(`${source}: \`breakdowns\` must be a map of metrics`);
  if (view.controls === undefined) return { panels: view.panels, breakdowns: view.breakdowns };
  const problems = controlsProblems(view.controls, STUDY_BUTTONS, 'controls');
  if (problems.length) throw new Error(`${source}: its controls are refused:\n  ${problems.join('\n  ')}`);
  return { panels: view.panels, breakdowns: view.breakdowns, controls: view.controls };
}
