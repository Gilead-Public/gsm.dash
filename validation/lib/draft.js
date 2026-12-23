// @ts-check
// What a drafted release says: the version its tag names, that version's section of NEWS.md, and its validation run.
/** @typedef {import('./gate.js').GateResult} GateResult */
/** @typedef {import('./record.js').RunRecord} RunRecord */
import { ciRun } from './release.js';

/**
 * The version a release tag names, with a candidate's suffix left out (`v1.2.0-rc1` is 1.2.0), or null for another tag.
 * @param {string} tag
 */
export const tagVersion = (tag) => /^v(\d+\.\d+\.\d+)(?:-rc\.?\d+)?$/.exec(tag)?.[1] ?? null;

/**
 * The text under NEWS.md's `# gsm.dash <version>` heading, or null when it has none or it is empty.
 * @param {string} news
 * @param {string} version
 */
export function newsSection(news, version) {
  const section = news.split(/^(?=# )/m).find((s) => s.split('\n', 1)[0].trim() === `# gsm.dash ${version}`);
  return section?.split('\n').slice(1).join('\n').trim() || null;
}

/**
 * The notes' account of the validation run: what it checked, what still needs a person, and what is attached.
 * @param {RunRecord} run
 * @param {GateResult} gate
 */
export function validationNotes(run, gate) {
  const ci = ciRun(run.runId);
  const inScope = gate.criteria.filter((c) => c.inScope);
  const visual = inScope.filter((c) => c.kind === 'visual').map((c) => c.id);
  return `## Validation

- [Validation run ${run.runId}](https://github.com/${run.repo}/actions/runs/${ci?.id}/attempts/${ci?.attempt}) passed on commit ${run.commit}. It checked ${inScope.length} acceptance criteria from ${new Set(inScope.map((c) => c.issue)).size} issues.
- ${visual.length ? `${visual.length} of them are visual, and a reviewer accepts them against the run's screenshots: ${visual.join(', ')}. The acceptance is \`acceptance.json\`, once it is attached.` : 'None of them needs a visual acceptance.'}
- \`traceability-matrix.html\` lists every criterion with its tests and results. \`validation-run-${ci?.id}-${ci?.attempt}.zip\` is the whole run, and the matrix's screenshot links work from inside it.
- \`run.json\` records the run's environment and steps, and \`manifest.jsonl\` the SHA-256 of each file it built.
- \`gsm-dash-templates.zip\` holds the blank report templates and the JSON schemas, for a package that fills them with its own data.
`;
}
