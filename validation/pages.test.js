// @ts-check
// The Pages workflow publishes a release and nothing else: dispatched from main, it builds nothing, it uploads only
// what validation/release.js staged after checking the run, and it attaches that run's evidence to the release.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { VALIDATION_WORKFLOW } from './lib/package-check.js';

const ROOT = join(import.meta.dirname, '..');
/** @type {any} */
const workflow = parse(readFileSync(join(ROOT, '.github/workflows/pages.yml'), 'utf8'));
/** @type {any[]} */
const steps = workflow.jobs.release.steps;
const runs = steps.filter((s) => s.run).map((s) => String(s.run));
const at = (/** @type {(s: any) => boolean} */ test) => steps.findIndex(test);

describe('the Pages workflow', () => {
  it('runs only when dispatched with a release tag, and only from main', () => {
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
    expect(workflow.on.workflow_dispatch.inputs.tag.required).toBe(true);
    expect(workflow.jobs.release.if).toBe("github.ref == 'refs/heads/main'");
  });

  it('builds, installs and generates nothing', () => {
    for (const command of runs) expect(command).not.toMatch(/npm (ci|install|run|test)|vite|astro|package-reports|generate-example-data|build-standalone/);
  });

  it('finds the tag commit’s validation run among pushes to main, and downloads that run and the release’s acceptance', () => {
    const find = runs.join('\n');
    expect(find).toContain(`actions/workflows/${VALIDATION_WORKFLOW.split('/').pop()}/runs?head_sha=$commit&event=push&branch=main&status=success`);
    expect(find).toMatch(/gh run download "\$ID" .* -n "validation-run-\$ID-\$ATTEMPT"/);
    expect(find).toMatch(/gh release download "\$TAG" .* -p acceptance\.json -D acceptance/);
  });

  it('uploads exactly the folder release.js staged, and only after it passed', () => {
    const release = at((s) => /node validation\/release\.js /.test(s.run ?? ''));
    const upload = at((s) => String(s.uses).startsWith('actions/upload-pages-artifact@'));
    expect(release).toBeGreaterThanOrEqual(0);
    expect(upload).toBeGreaterThan(release);
    const command = String(steps[release].run);
    expect(command).toMatch(/--acceptance acceptance\/acceptance\.json/);
    expect(command).toMatch(/--tag-commit "\$COMMIT"/);
    expect(command.match(/--out (\S+)/)?.[1]).toBe(steps[upload].with.path);
    expect(steps.slice(release + 1, upload).every((s) => s.uses && !s.run)).toBe(true);
  });

  it('attaches the run record, its manifest, the matrix, the templates and schemas, and the whole run with its acceptance to the tag’s release', () => {
    const step = steps[at((s) => /gh release upload/.test(s.run ?? ''))];
    expect(step.env).toEqual({ ID: '${{ steps.find.outputs.id }}', ATTEMPT: '${{ steps.find.outputs.attempt }}' });
    const tmp = mkdtempSync(join(tmpdir(), 'pages-test-'));
    try {
      const put = (/** @type {string} */ path, /** @type {string} */ body, mode = 0o644) => {
        mkdirSync(join(tmp, path, '..'), { recursive: true });
        writeFileSync(join(tmp, path), body, { mode });
      };
      put('run/gh-42-1/run.json', 'the run');
      put('run/gh-42-1/manifest.jsonl', 'the manifest');
      put('run/gh-42-1/traceability-matrix.html', 'the matrix');
      const reusable = ['schemas/portfolio.schema.json', 'schemas/study-document.schema.json', 'templates/portfolio.html', 'templates/study.html'];
      for (const path of [...reusable, 'templates/other.html', 'schemas/notes.txt', 'reports/portfolio.html']) put(`run/gh-42-1/build/${path}`, `the run’s ${path}`);
      put('run/gh-42-1/shots/file.png', 'a screenshot');
      put('acceptance/acceptance.json', 'the acceptance');
      put('bin/gh', '#!/bin/sh\nprintf "%s\\n" "$@" > gh-args\n', 0o755);
      execFileSync('bash', ['--norc', '-e', '-c', step.run], {
        cwd: tmp,
        env: { PATH: `${join(tmp, 'bin')}${delimiter}${process.env.PATH}`, TAG: 'v1.2.3', GITHUB_REPOSITORY: 'o/r', ID: '42', ATTEMPT: '1' },
      });

      const read = (/** @type {string} */ path) => readFileSync(join(tmp, path), 'utf8');
      const [command, verb, tag, ...rest] = read('gh-args').trim().split('\n');
      expect([command, verb, tag]).toEqual(['release', 'upload', 'v1.2.3']);
      expect(rest.join(' ')).toContain('-R o/r');
      expect(rest).toContain('--clobber');
      expect(rest.filter((a) => a.startsWith('evidence/')).sort()).toEqual([
        'evidence/gsm-dash-templates.zip', 'evidence/manifest.jsonl', 'evidence/run.json', 'evidence/traceability-matrix.html', 'evidence/validation-run-42-1.zip',
      ]);
      expect(read('evidence/run.json')).toBe('the run');
      expect(read('evidence/manifest.jsonl')).toBe('the manifest');
      expect(read('evidence/traceability-matrix.html')).toBe('the matrix');

      const listed = execFileSync('unzip', ['-Z1', 'evidence/gsm-dash-templates.zip'], { cwd: tmp, encoding: 'utf8' });
      expect(listed.trim().split('\n').sort(), 'the two templates and the schemas, and nothing else').toEqual(reusable);
      execFileSync('unzip', ['-q', 'evidence/gsm-dash-templates.zip', '-d', 'templates-unzipped'], { cwd: tmp });
      for (const path of reusable) expect(read(`templates-unzipped/${path}`)).toBe(`the run’s ${path}`);

      execFileSync('unzip', ['-q', 'evidence/validation-run-42-1.zip', '-d', 'unzipped'], { cwd: tmp });
      expect(read('unzipped/gh-42-1/run.json')).toBe('the run');
      expect(read('unzipped/gh-42-1/shots/file.png')).toBe('a screenshot');
      expect(read('unzipped/gh-42-1/acceptance.json')).toBe('the acceptance');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('attaches the evidence only after the gate passed and the reports were uploaded, and lets only that job write to the release', () => {
    expect(at((s) => /gh release upload/.test(s.run ?? ''))).toBeGreaterThan(at((s) => String(s.uses).startsWith('actions/upload-pages-artifact@')));
    expect(workflow.jobs.release.permissions.contents).toBe('write');
    expect(workflow.permissions.contents).toBe('read');
    expect(workflow.jobs.deploy.permissions).toBeUndefined();
  });

  it('deploys only the release job’s upload, to the protected Pages environment', () => {
    expect(Object.keys(workflow.jobs)).toEqual(['release', 'deploy']);
    expect(workflow.jobs.deploy.needs).toBe('release');
    expect(workflow.jobs.deploy.environment.name).toBe('github-pages');
    expect(workflow.jobs.deploy.steps.map((/** @type {any} */ s) => s.uses)).toEqual(['actions/deploy-pages@v4']);
  });
});
