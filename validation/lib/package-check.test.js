// @ts-check
import { describe, expect, it } from 'vitest';
/** @typedef {import('./gate.js').GateResult} GateResult */
import { RELEASE_BRANCH, SITE, TEMPLATES, VALIDATION_WORKFLOW, packageProblems } from './package-check.js';
import { SHIPPED } from '../../e2e/projects.js';
/** @typedef {import('./package-check.js').PackageInput} PackageInput */
import { MERGED_STEPS, REQUIRED_STEPS } from './record.js';
/** @typedef {import('./record.js').RunRecord} RunRecord */

const SHOT = 'a'.repeat(64);
const SHOT2 = 'b'.repeat(64);
const PAGE = '9'.repeat(64);
const SCHEMAS = ['build/schemas/portfolio.schema.json', 'build/schemas/study-document.schema.json'];
const BUILT = [`${SITE}portfolio.html`, ...TEMPLATES, ...SCHEMAS];

/**
 * @returns {PackageInput}
 */
function clean() {
  /** @type {RunRecord} */
  const run = {
    runId: 'gh-1-1', commit: 'c'.repeat(40), repo: 'o/r', startedAt: 't', baselineHash: 'b'.repeat(64),
    scope: { issues: [1], completed: [], pr: null, prCloses: [], stack: [], cli: [] }, issueStates: {}, dataSha256: null, builds: {},
    environment: { os: 'Linux 6', arch: 'x64', node: 'v26.0.0', npm: '11.0.0', packages: {}, browser: { name: 'chromium', version: '158.0' }, lockfileSha256: 'e'.repeat(64) },
    steps: REQUIRED_STEPS.map((name) => ({ name, exitCode: 0, startedAt: 't', endedAt: 't' })),
    validation: 'passed', failures: [], warnings: [],
  };
  /** @type {GateResult} */
  const gate = {
    criteria: [{ id: '1.03', issue: 1, text: 'x (visual check)', kind: 'visual', inScope: true, automated: 'pass', acceptance: 'awaiting', modes: ['file', 'subpath'], tests: [], notes: [],
      evidence: [{ artifact: SHIPPED, mode: 'file', path: 'e.png', sha256: SHOT, test: 't', file: 'f' }, { artifact: SHIPPED, mode: 'subpath', path: 'e2.png', sha256: SHOT2, test: 't', file: 'f' }] }],
    failures: [], incomplete: false, untraced: 0, inScope: 1,
  };
  return {
    run, gate, conclusion: 'success', tagCommit: run.commit, actionsCommit: run.commit, actionsWorkflow: VALIDATION_WORKFLOW, actionsEvent: 'push', actionsBranch: RELEASE_BRANCH, repo: run.repo,
    manifest: [{ path: 'e.png', sha256: SHOT, kind: 'evidence' }, { path: 'e2.png', sha256: SHOT2, kind: 'evidence' }, ...BUILT.map((path) => ({ path, sha256: PAGE, kind: /** @type {const} */ ('build') }))],
    actualHashes: new Map([['e.png', SHOT], ['e2.png', SHOT2], ...BUILT.map((path) => /** @type {[string, string]} */ ([path, PAGE]))]),
    acceptance: [SHOT, SHOT2].map((screenshotSha256) => ({ runId: run.runId, criterion: '1.03', screenshotSha256, baselineHash: run.baselineHash })),
  };
}

describe('release packaging', () => {
  it('accepts a successful, complete, accepted run on the tag commit', () => {
    expect(packageProblems(clean())).toEqual([]);
  });

  it('rejects a run whose Actions conclusion was not success', () => {
    expect(packageProblems({ ...clean(), conclusion: 'failure' }).join('\n')).toMatch(/concluded "failure"/);
  });

  it('rejects a run whose own record says failed or incomplete', () => {
    for (const validation of /** @type {const} */ (['failed', 'incomplete'])) {
      const p = clean();
      p.run.validation = validation;
      expect(packageProblems(p).join('\n')).toMatch(new RegExp(`validation is "${validation}"`));
    }
  });

  it('rejects a run with a missing, skipped or failed step', () => {
    const p = clean();
    p.run.steps = p.run.steps.filter((s) => s.name !== 'playwright');
    const step = (/** @type {string} */ name) => {
      const found = p.run.steps.find((s) => s.name === name);
      if (!found) throw new Error(`no step ${name}`);
      return found;
    };
    step('vitest').exitCode = 1;
    step('inventory').skipped = true;
    const problems = packageProblems(p).join('\n');
    expect(problems).toMatch(/"playwright" is missing/);
    expect(problems).toMatch(/"vitest" did not succeed/);
    expect(problems).toMatch(/"inventory" did not succeed/);
  });

  describe('of a run merged from CI jobs', () => {
    const steps = (/** @type {readonly string[]} */ names) => names.map((name) => ({ name, exitCode: 0, startedAt: 't', endedAt: 't' }));
    const merged = () => {
      const p = clean();
      const job = { commit: p.run.commit, environment: p.run.environment, failures: [] };
      p.run.steps = steps(MERGED_STEPS.run);
      p.run.unit = { ...job, steps: steps(MERGED_STEPS.unit) };
      p.run.shards = ['1/3', '2/3', '3/3'].map((shard) => ({ ...job, shard, dataSha256: null, builds: {}, steps: steps(MERGED_STEPS.shard) }));
      return { p, unit: p.run.unit, shards: p.run.shards };
    };

    it('accepts one whose jobs ran every step, between them all that a run on its own needs', () => {
      expect(packageProblems(merged().p)).toEqual([]);
      const all = new Set(Object.values(MERGED_STEPS).flat());
      expect(REQUIRED_STEPS.filter((name) => !all.has(name))).toEqual([]);
    });

    it('rejects a step missing or failed in the run, the unit-test job or any one shard', () => {
      const { p, unit, shards } = merged();
      p.run.steps = p.run.steps.filter((s) => s.name !== 'shards');
      unit.steps = unit.steps.map((s) => (s.name === 'vitest' ? { ...s, exitCode: 1 } : s));
      shards[1].steps = shards[1].steps.map((s) => (s.name === 'playwright' ? { ...s, exitCode: null, skipped: true } : s));
      expect(packageProblems(p)).toEqual(['step "shards" is missing', 'unit-test job: step "vitest" did not succeed', 'shard 2/3: step "playwright" did not succeed']);
    });

    it('rejects a shard whose name isn’t i/n, and still checks every shard’s steps', () => {
      for (const name of ['3', '', '3/', '0/3', '4/3', '3/3/3', 'x/3']) {
        const { p, shards } = merged();
        shards[2].shard = name;
        shards[0].steps = shards[0].steps.map((s) => (s.name === 'playwright' ? { ...s, exitCode: 1 } : s));
        expect(packageProblems(p), name).toEqual([`shard "${name}" isn't named i/n`, 'shard 1/3: step "playwright" did not succeed']);
      }
    });

    it('rejects shards from different splits, or one recorded twice', () => {
      const split = merged();
      split.shards[2].shard = '3/4';
      expect(packageProblems(split.p)).toEqual(['the shards are from different splits: 1/3, 2/3, 3/4']);
      const twice = merged();
      twice.shards[2].shard = '2/3';
      expect(packageProblems(twice.p)).toEqual(['shard 2/3 is recorded 2 times', 'shard 3/3 is missing']);
    });

    it('rejects one without its unit-test job, or without one or all of its shards', () => {
      const noUnit = merged().p;
      delete noUnit.run.unit;
      expect(packageProblems(noUnit)).toContain('unit-test job: step "vitest" is missing');
      const { p, shards } = merged();
      p.run.shards = [shards[0], shards[2]];
      expect(packageProblems(p)).toEqual(['shard 2/3 is missing']);
      const none = merged().p;
      none.run.shards = [];
      expect(packageProblems(none)).toEqual(['the run merged no shards']);
    });
  });

  it('rejects acceptance recorded against a different run', () => {
    const p = clean();
    p.acceptance = p.acceptance.map((a) => ({ ...a, runId: 'gh-1-2' }));
    expect(packageProblems(p).join('\n')).toMatch(/1\.03: acceptance does not cover/);
  });

  it('rejects acceptance that covers only one delivery mode', () => {
    const p = clean();
    p.acceptance = p.acceptance.slice(0, 1);
    expect(packageProblems(p).join('\n')).toMatch(/1\.03: acceptance does not cover .*file, subpath/);
  });

  it('rejects a run that does not record its execution environment', () => {
    const p = clean();
    p.run.environment = null;
    expect(packageProblems(p).join('\n')).toMatch(/does not record the execution environment/);
  });

  it('rejects a run built from a different commit than the tag', () => {
    expect(packageProblems({ ...clean(), tagCommit: 'd'.repeat(40) }).join('\n')).toMatch(/not the tag commit/);
  });

  it('rejects a run with no acceptance at all, or acceptance recorded against another baseline', () => {
    expect(packageProblems({ ...clean(), acceptance: [] }).join('\n')).toMatch(/1\.03: acceptance does not cover/);
    const p = clean();
    p.acceptance = p.acceptance.map((a) => ({ ...a, baselineHash: 'a'.repeat(64) }));
    expect(packageProblems(p).join('\n')).toMatch(/1\.03: acceptance does not cover/);
  });

  it('rejects an Actions run that checked out another commit, came from another workflow, or a run from another repository', () => {
    expect(packageProblems({ ...clean(), actionsCommit: 'd'.repeat(40) }).join('\n')).toMatch(/Actions run checked out d{12}, not the tag commit/);
    expect(packageProblems({ ...clean(), actionsWorkflow: '.github/workflows/other.yml' }).join('\n')).toMatch(/came from \.github\/workflows\/other\.yml/);
    expect(packageProblems({ ...clean(), repo: 'someone/else' }).join('\n')).toMatch(/the run is from o\/r, not someone\/else/);
  });

  it('rejects an Actions run that was dispatched, came from a pull request, or was pushed to another branch', () => {
    for (const [actionsEvent, actionsBranch] of [['workflow_dispatch', 'feature'], ['workflow_dispatch', RELEASE_BRANCH], ['pull_request', 'feature'], ['push', 'feature']]) {
      expect(packageProblems({ ...clean(), actionsEvent, actionsBranch }).join('\n'), `${actionsEvent} on ${actionsBranch}`).toMatch(
        new RegExp(`triggered by ${actionsEvent} on ${actionsBranch}, not by a push to ${RELEASE_BRANCH}`),
      );
    }
  });

  it('rejects a run that built no portfolio report to publish', () => {
    const p = clean();
    p.manifest = p.manifest.filter((r) => r.kind !== 'build');
    expect(packageProblems(p).join('\n')).toMatch(/built no build\/reports\/portfolio\.html/);
  });

  it('rejects a run that kept no blank template, or no schemas, to release', () => {
    const without = (/** @type {(path: string) => boolean} */ gone) => {
      const p = clean();
      p.manifest = p.manifest.filter((r) => !gone(r.path));
      return packageProblems(p);
    };
    expect(TEMPLATES).toEqual(['build/templates/portfolio.html', 'build/templates/study.html']);
    for (const path of TEMPLATES) expect(without((p) => p === path)).toEqual([`the run kept no ${path} to release`]);
    expect(without((p) => SCHEMAS.includes(p))).toEqual(['the run kept no build/schemas/*.schema.json to release']);

    const p = clean();
    p.manifest = p.manifest.map((r) => (TEMPLATES.includes(r.path) ? { ...r, kind: 'attachment' } : r));
    expect(packageProblems(p), 'listed, but not as built').toEqual(TEMPLATES.map((path) => `the run kept no ${path} to release`));
  });

  it('rejects a changed or missing template or schema', () => {
    for (const path of [...TEMPLATES, ...SCHEMAS]) {
      const p = clean();
      p.actualHashes.set(path, 'f'.repeat(64));
      expect(packageProblems(p)).toEqual([`hash mismatch: ${path}`]);
      p.actualHashes.delete(path);
      expect(packageProblems(p)).toEqual([`manifest file missing: ${path}`]);
    }
  });

  it('rejects a changed or missing evidence file', () => {
    expect(packageProblems({ ...clean(), actualHashes: new Map([['e.png', 'f'.repeat(64)], ['e2.png', SHOT2]]) }).join('\n')).toMatch(/hash mismatch/);
    expect(packageProblems({ ...clean(), actualHashes: new Map() }).join('\n')).toMatch(/manifest file missing/);
  });
});
