// @ts-check
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

export const EXAMPLE_STUDY_VIEW = join(dirname(fileURLToPath(import.meta.url)), '../examples/study-view.yaml');

const KEYS = ['panels', 'breakdowns'];

/**
 * A study-view file's `panels` and `breakdowns`, as a study document carries them (#52).
 * @param {string} [file]
 * @returns {{ panels: any[], breakdowns: Record<string, any> }}
 */
export function readStudyView(file = EXAMPLE_STUDY_VIEW) {
  return checkStudyView(parse(readFileSync(file, 'utf8')), file);
}

/**
 * A study view with exactly its two blocks, each of its type; throws, naming `source`, otherwise.
 * @param {any} view
 * @param {string} source
 * @returns {{ panels: any[], breakdowns: Record<string, any> }}
 */
export function checkStudyView(view, source) {
  const isMap = (/** @type {unknown} */ v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isMap(view)) throw new Error(`${source}: \`panels\` must be a list of panels`);
  const unknown = Object.keys(view).filter((k) => !KEYS.includes(k));
  if (unknown.length) throw new Error(`${source}: unknown keys ${unknown.join(', ')}; a study view has ${KEYS.join(' and ')}`);
  if (!Array.isArray(view.panels)) throw new Error(`${source}: \`panels\` must be a list of panels`);
  if (!isMap(view.breakdowns)) throw new Error(`${source}: \`breakdowns\` must be a map of metrics`);
  return { panels: view.panels, breakdowns: view.breakdowns };
}
