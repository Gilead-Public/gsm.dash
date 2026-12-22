// @ts-check
import { acceptedInEveryMode } from './gate.js';
/** @typedef {import('./gate.js').AcceptanceRecord} AcceptanceRecord */
/** @typedef {import('./gate.js').GateResult} GateResult */
import { MERGED_STEPS, REQUIRED_STEPS } from './record.js';
import { parseShard } from './shards.js';

export const VALIDATION_WORKFLOW = '.github/workflows/validation.yml';
/** Only a push to this branch can be released: a dispatched or pull-request run may test code that never merged. */
export const RELEASE_BRANCH = 'main';
/** The run folder's reports, which are what a release publishes. */
export const SITE = 'build/reports/';
/** The run folder's blank templates, which a release carries with the schemas for other packages to fill. */
export const TEMPLATES = ['build/templates/portfolio.html', 'build/templates/study.html'];
const SCHEMA = /^build\/schemas\/[^/]+\.schema\.json$/;
/** @typedef {import('./record.js').ManifestRow} ManifestRow */
/** @typedef {import('./record.js').RunRecord} RunRecord */

/**
 * @typedef {object} PackageInput
 * @property {RunRecord} run
 * @property {string} conclusion The Actions run's conclusion, fetched independently of the run's own record.
 * @property {string} actionsCommit The commit the Actions run checked out, fetched with its conclusion.
 * @property {string} actionsWorkflow The workflow file the Actions run came from, fetched with its conclusion.
 * @property {string} actionsEvent The event that triggered the Actions run, fetched with its conclusion.
 * @property {string} actionsBranch The branch the Actions run was triggered on, fetched with its conclusion.
 * @property {string} repo The repository being released.
 * @property {string} tagCommit
 * @property {ManifestRow[]} manifest
 * @property {Map<string, string>} actualHashes sha256 recomputed now for every manifest path; missing files are absent.
 * @property {GateResult} gate
 * @property {AcceptanceRecord[]} acceptance
 */

/**
 * Each required step that is missing or didn't succeed, in the run itself or in the CI jobs it merged.
 * @param {RunRecord} run
 * @returns {string[]}
 */
function stepProblems(run) {
  const check = (/** @type {import('./record.js').StepRecord[]} */ steps, /** @type {readonly string[]} */ names, where = '') =>
    names.flatMap((name) => {
      const step = steps.find((s) => s.name === name);
      if (!step) return [`${where}step "${name}" is missing`];
      return step.skipped || step.exitCode !== 0 ? [`${where}step "${name}" did not succeed`] : [];
    });
  if (!run.shards && !run.unit) return check(run.steps, REQUIRED_STEPS);
  const shards = run.shards ?? [];
  return [
    ...check(run.steps, MERGED_STEPS.run),
    ...check(run.unit?.steps ?? [], MERGED_STEPS.unit, 'unit-test job: '),
    ...shardSetProblems(shards.map((s) => s.shard)),
    ...shards.flatMap((s) => check(s.steps, MERGED_STEPS.shard, `shard ${s.shard}: `)),
  ];
}

/**
 * Why these shards aren't one whole set, each of 1/n to n/n once.
 * @param {string[]} names
 * @returns {string[]}
 */
function shardSetProblems(names) {
  if (!names.length) return ['the run merged no shards'];
  /** @type {string[]} */
  const malformed = [];
  const parsed = names.flatMap((name) => {
    try {
      return [parseShard(name)];
    } catch {
      malformed.push(`shard "${name}" isn't named i/n`);
      return [];
    }
  });
  if (malformed.length) return malformed;
  const { total } = parsed[0];
  if (parsed.some((s) => s.total !== total)) return [`the shards are from different splits: ${names.join(', ')}`];
  return Array.from({ length: total }, (_, i) => i + 1).flatMap((index) => {
    const count = parsed.filter((s) => s.index === index).length;
    if (count === 1) return [];
    return [count ? `shard ${index}/${total} is recorded ${count} times` : `shard ${index}/${total} is missing`];
  });
}

/**
 * Every reason the run can't back a release, whether or not its visual criteria are accepted yet.
 * @param {Omit<PackageInput, 'acceptance'>} p
 * @returns {string[]}
 */
export function runProblems(p) {
  /** @type {string[]} */
  const problems = [];
  if (p.conclusion !== 'success') problems.push(`Actions run concluded "${p.conclusion}", not "success"`);
  if (p.run.validation !== 'passed') problems.push(`run.json validation is "${p.run.validation}"`);
  if (p.run.failures.length) problems.push(`run.json lists ${p.run.failures.length} failure(s)`);
  if (p.gate.incomplete) problems.push('the run is incomplete');
  problems.push(...stepProblems(p.run));
  const env = p.run.environment;
  if (!env?.node || !env.browser?.version || !env.lockfileSha256) problems.push('run.json does not record the execution environment');
  if (p.run.commit !== p.tagCommit) problems.push(`run commit ${p.run.commit.slice(0, 12)} is not the tag commit ${p.tagCommit.slice(0, 12)}`);
  if (p.actionsCommit !== p.tagCommit) problems.push(`the Actions run checked out ${p.actionsCommit.slice(0, 12)}, not the tag commit ${p.tagCommit.slice(0, 12)}`);
  if (p.actionsWorkflow !== VALIDATION_WORKFLOW) problems.push(`the Actions run came from ${p.actionsWorkflow}, not ${VALIDATION_WORKFLOW}`);
  if (p.actionsEvent !== 'push' || p.actionsBranch !== RELEASE_BRANCH) {
    problems.push(`the Actions run was triggered by ${p.actionsEvent} on ${p.actionsBranch}, not by a push to ${RELEASE_BRANCH}`);
  }
  if (p.run.repo !== p.repo) problems.push(`the run is from ${p.run.repo}, not ${p.repo}`);
  const built = p.manifest.filter((r) => r.kind === 'build').map((r) => r.path);
  if (!built.includes(`${SITE}portfolio.html`)) problems.push(`the run built no ${SITE}portfolio.html to publish`);
  for (const path of TEMPLATES) if (!built.includes(path)) problems.push(`the run kept no ${path} to release`);
  if (!built.some((path) => SCHEMA.test(path))) problems.push('the run kept no build/schemas/*.schema.json to release');

  for (const row of p.manifest) {
    const actual = p.actualHashes.get(row.path);
    if (!actual) problems.push(`manifest file missing: ${row.path}`);
    else if (actual !== row.sha256) problems.push(`hash mismatch: ${row.path}`);
  }
  return problems;
}

/**
 * Every reason the run must not be packaged. Empty means it can be.
 * @param {PackageInput} p
 * @returns {string[]}
 */
export function packageProblems(p) {
  const problems = runProblems(p);
  for (const c of p.gate.criteria.filter((c) => c.inScope && c.kind === 'visual')) {
    if (!acceptedInEveryMode(c, p.acceptance, p.run.runId, p.run.baselineHash)) {
      problems.push(`${c.id}: acceptance does not cover this run's screenshots of the shipped artifact in every mode (${c.modes.join(', ')})`);
    }
  }
  return problems;
}
