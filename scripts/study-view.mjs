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
  const view = parse(readFileSync(file, 'utf8')) ?? {};
  const unknown = Object.keys(view).filter((k) => !KEYS.includes(k));
  if (unknown.length) throw new Error(`${file}: unknown keys ${unknown.join(', ')}; a study view has ${KEYS.join(' and ')}`);
  const isMap = (/** @type {unknown} */ v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!Array.isArray(view.panels)) throw new Error(`${file}: \`panels\` must be a list of panels`);
  if (!isMap(view.breakdowns)) throw new Error(`${file}: \`breakdowns\` must be a map of metrics`);
  return { panels: view.panels, breakdowns: view.breakdowns };
}
