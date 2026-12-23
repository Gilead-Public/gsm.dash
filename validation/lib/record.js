// @ts-check
export const REQUIRED_STEPS = /** @type {const} */ (['environment', 'scope', 'generate-data', 'build-reports', 'inventory', 'vitest', 'playwright', 'report']);
/** The same for a run merged from CI jobs: its own steps, the unit-test job's, and every shard's. */
export const MERGED_STEPS = /** @type {const} */ ({
  run: ['unit', 'scope', 'generate-data', 'build-reports', 'shards', 'report'],
  unit: ['environment', 'generate-data', 'inventory', 'vitest'],
  shard: ['environment', 'generate-data', 'build-reports', 'playwright'],
});

/**
 * @typedef {object} StepRecord
 * @property {string} name
 * @property {number | null} exitCode
 * @property {boolean} [skipped]
 * @property {string} startedAt
 * @property {string} endedAt
 */

/** @typedef {'passed' | 'failed' | 'incomplete'} Validation */

/** What the run actually executed on, read at run time rather than assumed from pinned files. */
/**
 * @typedef {object} Environment
 * @property {string} os
 * @property {string} arch
 * @property {string} node
 * @property {string} npm
 * @property {Record<string, string>} packages
 * @property {{ name: string; version: string }} browser
 * @property {string | null} [r] The R version, or null when none is installed; absent from runs before the R injector.
 * @property {string} lockfileSha256
 */

/**
 * @typedef {object} RunRecord
 * @property {string} runId
 * @property {string} commit
 * @property {string} repo
 * @property {string} startedAt
 * @property {string} [finishedAt]
 * @property {string} baselineHash
 * @property {{ issues: number[]; completed: number[]; pr: number | null; prCloses: number[]; stack: import('./scope.js').StackEntry[]; cli: number[] }} scope
 * @property {Record<string, { state: string; stateReason: string | null; fetchedAt: string }>} issueStates
 * @property {Environment | null} environment
 * @property {string | null} dataSha256
 * @property {Record<string, string>} builds
 * @property {StepRecord[]} steps
 * @property {Validation} validation
 * @property {string[]} failures
 * @property {string[]} warnings
 * @property {import('./shards.js').ShardRecord[]} [shards] The shards whose browser tests the run merged, each with its
 *   environment and steps; absent from a run that ran them itself.
 * @property {import('./shards.js').UnitRecord} [unit] The job that ran the unit tests and listed every test, whose
 *   environment is the run's; absent from a run that ran them itself.
 */

/**
 * @typedef {object} ManifestRow
 * @property {string} path
 * @property {string} sha256
 * @property {'build' | 'evidence' | 'trace' | 'attachment' | 'record'} kind
 * @property {string} [criterion]
 * @property {string} [test]
 * @property {string | null} [artifact]
 * @property {string | null} [mode]
 */
