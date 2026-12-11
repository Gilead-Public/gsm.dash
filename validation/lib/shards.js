// @ts-check
// A run split across CI jobs: each shard runs a share of the browser tests against its own build, a unit-test job runs
// the unit tests and lists every test, and the job that gates the run merges their results into one, after checking
// they all tested its commit, and the shards its data and build.

/**
 * @typedef {object} ShardRecord
 * @property {string} shard The shard, as `i/n`.
 * @property {string} commit
 * @property {string | null} dataSha256
 * @property {Record<string, string>} builds
 * @property {import('./record.js').Environment | null} environment
 * @property {import('./record.js').StepRecord[]} steps
 * @property {string[]} failures
 */

/**
 * @typedef {object} UnitRecord
 * @property {string} commit
 * @property {import('./record.js').Environment | null} environment
 * @property {import('./record.js').StepRecord[]} steps
 * @property {string[]} failures
 */

/**
 * `i/n`, with 1 ≤ i ≤ n; throws otherwise.
 * @param {string} spec
 * @returns {{ index: number, total: number }}
 */
export function parseShard(spec) {
  const m = /^(\d+)\/(\d+)$/.exec(spec);
  const index = m ? Number(m[1]) : NaN;
  const total = m ? Number(m[2]) : NaN;
  if (!(index >= 1 && index <= total)) throw new Error(`--shard takes i/n with 1 ≤ i ≤ n, not "${spec}"`);
  return { index, total };
}

/**
 * Why the shards can't stand as one run: a shard with no record, or one that tested another commit, other data or
 * another build than the run's own.
 * @param {Array<ShardRecord | null>} shards Indexed from 0 for shard 1.
 * @param {{ commit: string, dataSha256: string | null, builds: Record<string, string> }} run
 * @returns {string[]}
 */
export function shardProblems(shards, run) {
  const total = shards.length;
  return shards.flatMap((s, i) => {
    const name = `shard ${i + 1}/${total}`;
    if (!s) return [`${name}: no record; its tests didn't run or weren't uploaded`];
    const problems = [];
    if (s.commit !== run.commit) problems.push(`${name}: tested commit ${s.commit}, not ${run.commit}`);
    if (s.dataSha256 !== run.dataSha256) problems.push(`${name}: tested other example data`);
    const differ = [...new Set([...Object.keys(s.builds), ...Object.keys(run.builds)])].filter((p) => s.builds[p] !== run.builds[p]);
    if (differ.length) problems.push(`${name}: tested another build (${differ.length} files differ, such as ${differ[0]})`);
    for (const f of s.failures) problems.push(`${name}: ${f}`);
    return problems;
  });
}

/**
 * Why the unit-test job's results can't stand in the run: it left no record or tested another commit; and its own
 * failures, named as its.
 * @param {UnitRecord | null} unit
 * @param {{ commit: string }} run
 * @returns {string[]}
 */
export function unitProblems(unit, run) {
  if (!unit) return ["the unit-test job left no record; its tests didn't run or weren't uploaded"];
  return [
    ...(unit.commit !== run.commit ? [`the unit-test job tested commit ${unit.commit}, not ${run.commit}`] : []),
    ...unit.failures.map((f) => `unit-test job: ${f}`),
  ];
}

/**
 * Each attachment path moved under `runDir`: a shard's paths are absolute on its own machine, and end in
 * `validation-runs/<runId>/…` like the run's.
 * @param {any} report A Playwright JSON report, changed in place.
 * @param {string} runId
 * @param {string} runDir
 */
export function rebaseAttachments(report, runId, runDir) {
  const marker = `/validation-runs/${runId}/`;
  /** @param {any} suite */
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        for (const result of test.results ?? []) {
          for (const a of result.attachments ?? []) {
            const at = typeof a.path === 'string' ? a.path.split('\\').join('/').lastIndexOf(marker) : -1;
            if (at >= 0) a.path = `${runDir}/${a.path.split('\\').join('/').slice(at + marker.length)}`;
          }
        }
      }
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report.suites ?? []) walk(suite);
  return report;
}

/**
 * One Playwright JSON report from the shards' reports: their suites and errors in shard order, their counts summed,
 * the run starting with the first shard and lasting as long as the longest.
 * @param {any[]} reports
 */
export function mergePlaywrightReports(reports) {
  const stats = reports.map((r) => r.stats ?? {});
  const sum = (/** @type {string} */ k) => stats.reduce((a, s) => a + (s[k] ?? 0), 0);
  const starts = stats.map((s) => s.startTime).filter(Boolean).sort();
  return {
    config: reports[0]?.config ?? {},
    suites: reports.flatMap((r) => r.suites ?? []),
    errors: reports.flatMap((r) => r.errors ?? []),
    stats: {
      ...(starts.length ? { startTime: starts[0] } : {}),
      duration: Math.max(0, ...stats.map((s) => s.duration ?? 0)),
      expected: sum('expected'),
      skipped: sum('skipped'),
      unexpected: sum('unexpected'),
      flaky: sum('flaky'),
    },
  };
}
