import { describe, expect, it } from 'vitest';
import { mergePlaywrightReports, parseShard, rebaseAttachments, shardProblems, unitProblems } from './shards.js';

const run = { commit: 'abc', dataSha256: 'd1', builds: { 'build/reports/portfolio.html': 'h1', 'build/data/portfolio.json': 'h2' } };
const shard = (over = {}) => ({ shard: '1/2', commit: 'abc', dataSha256: 'd1', builds: { ...run.builds }, environment: null, steps: [], failures: [], ...over });

describe('a run split across shards', () => {
  it('takes a shard as i/n, 1 ≤ i ≤ n, and refuses anything else', () => {
    expect(parseShard('2/3')).toEqual({ index: 2, total: 3 });
    for (const bad of ['0/3', '4/3', '3', 'a/b', '1/0', '-1/3', '1/3/4']) expect(() => parseShard(bad), bad).toThrow(/--shard takes i\/n/);
  });

  it('accepts shards that tested the run\'s commit, data and build, and names each shard that didn\'t, or has no record', () => {
    expect(shardProblems([shard(), shard({ shard: '2/2' })], run)).toEqual([]);
    expect(shardProblems([shard(), null], run)).toEqual(["shard 2/2: no record; its tests didn't run or weren't uploaded"]);
    expect(shardProblems([shard({ commit: 'def' }), shard()], run)).toEqual(['shard 1/2: tested commit def, not abc']);
    expect(shardProblems([shard(), shard({ dataSha256: 'd2' })], run)).toEqual(['shard 2/2: tested other example data']);
    expect(shardProblems([shard({ builds: { ...run.builds, 'build/reports/portfolio.html': 'other' } }), shard()], run)).toEqual([
      'shard 1/2: tested another build (1 files differ, such as build/reports/portfolio.html)',
    ]);
    expect(shardProblems([shard({ builds: { 'build/data/portfolio.json': 'h2' } }), shard()], run), 'a file missing').toEqual([
      'shard 1/2: tested another build (1 files differ, such as build/reports/portfolio.html)',
    ]);
    for (const path of ['build/templates/study.html', 'build/schemas/portfolio.schema.json']) {
      const kept = { ...run, builds: { ...run.builds, [path]: 'h3' } };
      expect(shardProblems([shard({ builds: kept.builds }), shard({ shard: '2/2', builds: { ...kept.builds, [path]: 'other' } })], kept)).toEqual([
        `shard 2/2: tested another build (1 files differ, such as ${path})`,
      ]);
    }
    expect(shardProblems([shard({ failures: ['step "playwright" exited 1'] }), shard()], run)).toEqual(['shard 1/2: step "playwright" exited 1']);
  });

  it('accepts the unit-test job\'s record for the run\'s commit, and names one missing, for another commit, or with failures', () => {
    const unit = (over = {}) => ({ commit: 'abc', environment: null, steps: [], failures: [], ...over });
    expect(unitProblems(unit(), run)).toEqual([]);
    expect(unitProblems(null, run)).toEqual(["the unit-test job left no record; its tests didn't run or weren't uploaded"]);
    expect(unitProblems(unit({ commit: 'def' }), run)).toEqual(['the unit-test job tested commit def, not abc']);
    expect(unitProblems(unit({ failures: ['step "vitest" exited 1'] }), run)).toEqual(['unit-test job: step "vitest" exited 1']);
  });

  it('moves each attachment under the run folder, whatever machine the shard wrote it on, and leaves other paths alone', () => {
    const attachment = (path) => ({ name: 'evidence', path });
    const report = {
      suites: [
        {
          specs: [{ tests: [{ results: [{ attachments: [attachment('/home/runner/work/x/x/validation-runs/gh-1-1/playwright-artifacts/a/one.png')] }] }] }],
          suites: [{ specs: [{ tests: [{ results: [{ attachments: [attachment('C:\\w\\validation-runs\\gh-1-1\\playwright-artifacts\\b\\two.png'), attachment('/elsewhere/three.png'), { name: 'body', body: 'x' }] }] }] }] }],
        },
      ],
    };
    rebaseAttachments(report, 'gh-1-1', '/gate/validation-runs/gh-1-1');
    const paths = [report.suites[0].specs[0].tests[0].results[0].attachments[0].path, ...report.suites[0].suites[0].specs[0].tests[0].results[0].attachments.map((a) => a.path)];
    expect(paths).toEqual(['/gate/validation-runs/gh-1-1/playwright-artifacts/a/one.png', '/gate/validation-runs/gh-1-1/playwright-artifacts/b/two.png', '/elsewhere/three.png', undefined]);
  });

  it('merges the shards\' reports into one: suites and errors in shard order, counts summed, the longest duration', () => {
    const merged = mergePlaywrightReports([
      { config: { version: '1' }, suites: [{ title: 'a' }], errors: [], stats: { startTime: '2026-12-11T10:00:05Z', duration: 100, expected: 3, skipped: 0, unexpected: 1, flaky: 0 } },
      { config: { version: '1' }, suites: [{ title: 'b' }, { title: 'c' }], errors: [{ message: 'e' }], stats: { startTime: '2026-12-11T10:00:01Z', duration: 250, expected: 5, skipped: 1, unexpected: 0, flaky: 2 } },
    ]);
    expect(merged).toEqual({
      config: { version: '1' },
      suites: [{ title: 'a' }, { title: 'b' }, { title: 'c' }],
      errors: [{ message: 'e' }],
      stats: { startTime: '2026-12-11T10:00:01Z', duration: 250, expected: 8, skipped: 1, unexpected: 1, flaky: 2 },
    });
  });
});
