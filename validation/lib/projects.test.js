// @ts-check
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { excludedTests, parseProject, projectName, requireRunDir, SPEC_ARTIFACTS, targetedProjects } from '../../e2e/projects.js';
import { readBaseline } from './baseline.js';
import { MODES } from './criteria.js';

describe('browser projects', () => {
  it('round-trips artifact and mode through the project name and rejects anything else', () => {
    expect(parseProject(projectName('reports', 'subpath'))).toEqual({ artifact: 'reports', mode: 'subpath' });
    for (const name of ['file', 'subpath', 'spa-file', 'spa-subpath', 'reports', 'reports-other', undefined]) expect(parseProject(name), String(name)).toBeNull();
  });

  it('targets each mode of every artifact some spec lists, and nothing else', () => {
    expect(targetedProjects({ 'e2e/a.spec.js': ['reports'] })).toEqual([{ artifact: 'reports', mode: 'file' }, { artifact: 'reports', mode: 'subpath' }]);
    expect(targetedProjects({ 'e2e/a.spec.js': [] })).toEqual([]);
  });

  it('declares the artifacts of every spec file', () => {
    const specs = readdirSync('e2e').filter((f) => f.endsWith('.spec.js')).map((f) => `e2e/${f}`);
    expect(Object.keys(SPEC_ARTIFACTS).sort()).toEqual(specs.sort());
  });
});

describe('tests a delivery mode leaves out', () => {
  /** @type {(id: string, modes?: import('./criteria.js').Mode[]) => import('./baseline.js').Criterion} */
  const criterion = (id, modes) => ({ id, text: '', sha256: '', kind: 'visual', reviewed: true, ...(modes && { modes, reason: 'r' }) });
  const baseline = { issues: [{ number: 62, title: '', parent: null, userTest: true, criteria: [criterion('62.01'), criterion('62.14', ['subpath'])] }] };
  /** @type {(mode: import('./criteria.js').Mode, title: string) => boolean} */
  const leavesOut = (mode, title) => excludedTests(baseline, mode).some((re) => re.test(title));
  const TITLE = 'reports-file distribution-row.spec.js 62.14: each type (#62)';

  it('leaves a criterion out of the modes its baseline entry does not name, and only there', () => {
    expect(leavesOut('file', TITLE)).toBe(true);
    expect(leavesOut('subpath', TITLE)).toBe(false);
  });

  it('keeps a criterion that names no modes in both', () => {
    for (const mode of MODES) expect(leavesOut(mode, TITLE.replace('62.14', '62.01')), mode).toBe(false);
  });

  it('is what the Playwright configuration leaves out of each project', () => {
    const script = "const { default: c } = await import('./playwright.config.js'); console.log(JSON.stringify(c.projects.map((p) => [p.name, [p.grepInvert ?? []].flat().map(String)])))";
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, VALIDATION_RUN_DIR: 'validation-runs/x' }, encoding: 'utf8' });
    const approved = readBaseline();
    expect(excludedTests(approved, 'file')).not.toEqual([]);
    expect(JSON.parse(run.stdout)).toEqual(targetedProjects().map(({ artifact, mode }) => [projectName(artifact, mode), excludedTests(approved, mode).map(String)]));
  });

  it('matches the whole criterion ID, at the start of the test\'s own title', () => {
    for (const title of ['x.spec.js 162.14: a', 'x.spec.js 62.140: a', 'x.spec.js 62914: a', 'x.spec.js 62.01: as 62.14 says (#62)']) {
      expect(leavesOut('file', title), title).toBe(false);
    }
  });
});

describe('fresh builds only', () => {
  it('has no default run folder', () => {
    expect(() => requireRunDir({})).toThrow(/VALIDATION_RUN_DIR is not set/);
    expect(requireRunDir({ VALIDATION_RUN_DIR: 'validation-runs/x' })).toBe('validation-runs/x');
  });

  it('refuses to load the Playwright configuration without a run folder', () => {
    const env = { ...process.env };
    delete env.VALIDATION_RUN_DIR;
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', "await import('./playwright.config.js')"], { env, encoding: 'utf8' });
    expect(run.status).not.toBe(0);
    expect(run.stderr).toMatch(/VALIDATION_RUN_DIR is not set/);
  });
});
