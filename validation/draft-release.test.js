// @ts-check
// Pushing a version tag drafts its GitHub release: the notes from NEWS.md and the evidence of the tag's own validation
// run. Nothing is built or published, and a run that doesn't qualify drafts nothing.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { sha256 } from './lib/criteria.js';
import { newsSection, tagVersion, validationNotes } from './lib/draft.js';
import { SITE, TEMPLATES, VALIDATION_WORKFLOW } from './lib/package-check.js';
import { REQUIRED_STEPS } from './lib/record.js';

const ROOT = join(import.meta.dirname, '..');
const SCRIPT = join(import.meta.dirname, 'draft-release.js');
const read = (/** @type {string} */ path) => readFileSync(path, 'utf8');
const { version } = JSON.parse(read(join(ROOT, 'package.json')));
/** @type {any} */
const workflow = parse(read(join(ROOT, '.github/workflows/release.yml')));
/** @type {any[]} */
const steps = workflow.jobs.draft.steps;
const step = (/** @type {RegExp} */ re) => steps[steps.findIndex((s) => re.test(s.run ?? ''))];
const COMMIT = 'c'.repeat(40);

/** @type {string} */
let tmp;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'draft-test-'));
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

const put = (/** @type {string} */ path, /** @type {string} */ body, mode = 0o644) => {
  mkdirSync(join(tmp, path, '..'), { recursive: true });
  writeFileSync(join(tmp, path), body, { mode });
};
const env = (/** @type {Record<string, string>} */ over = {}) => ({ PATH: `${join(tmp, 'bin')}${delimiter}${process.env.PATH}`, GITHUB_REPOSITORY: 'o/r', ...over });
/** Runs a step as Actions does: bash, stopping at the first failure. */
const bash = (/** @type {string} */ script, /** @type {Record<string, string>} */ over) => spawnSync('bash', ['--norc', '-eo', 'pipefail', '-c', script], { cwd: tmp, env: env(over), encoding: 'utf8', timeout: 4000 });

describe('the release workflow', () => {
  it('runs only for a pushed version tag, and only its job can write to releases', () => {
    expect(workflow.on).toEqual({ push: { tags: ['v*'] } });
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(workflow.jobs.draft.permissions).toEqual({ contents: 'write', actions: 'read' });
    expect(Object.keys(workflow.jobs)).toEqual(['draft']);
  });

  it('builds, installs, deploys and accepts nothing', () => {
    for (const s of steps) expect(`${s.run ?? ''}${s.uses ?? ''}`).not.toMatch(/npm (ci|install|run|test)|vite|astro|package-reports|generate-example-data|deploy-pages|accept\.js/);
  });

  it('checks the run before it drafts anything', () => {
    const at = (/** @type {RegExp} */ re) => steps.indexOf(step(re));
    expect(at(/gh run download "\$ID" .* -n "validation-run-\$ID-\$ATTEMPT"/)).toBeGreaterThan(-1);
    expect(at(/node validation\/draft-release\.js "\$RUN" --tag "\$TAG" --tag-commit "\$COMMIT" --notes notes\.md/)).toBeGreaterThan(at(/gh run download/));
    expect(at(/gh release create/)).toBeGreaterThan(at(/draft-release\.js/));
    expect(steps.some((s) => s['continue-on-error'] || s.if)).toBe(false);
  });

  describe('finding the validation run', () => {
    const find = (/** @type {string[]} */ answers) => {
      put('answers', answers.map((a) => `${a}\n`).join(''));
      put('bin/git', `#!/bin/sh\necho ${COMMIT}\n`, 0o755);
      put('bin/sleep', '#!/bin/sh\necho slept >> sleeps\n', 0o755);
      put('bin/gh', '#!/bin/sh\necho "$2" > asked\nhead -n 1 answers\nsed 1d answers > rest && mv rest answers\n', 0o755);
      const r = bash(step(/actions\/workflows/).run, { GITHUB_OUTPUT: join(tmp, 'output') });
      return { ...r, output: existsSync(join(tmp, 'output')) ? read(join(tmp, 'output')) : '' };
    };

    it('takes the tag commit’s run from a push to main', () => {
      expect(find(['42 1 completed success']).output).toBe(`commit=${COMMIT}\nid=42\nattempt=1\n`);
      expect(read(join(tmp, 'asked')).trim()).toBe(`repos/o/r/actions/workflows/${VALIDATION_WORKFLOW.split('/').pop()}/runs?head_sha=${COMMIT}&event=push&branch=main`);
    });

    it('waits for a run that is still going', () => {
      expect(find(['42 1 queued ', '42 1 in_progress ', '42 1 completed success']).output).toContain('id=42\n');
      expect(read(join(tmp, 'sleeps'))).toBe('slept\nslept\n');
    });

    it('stops when there is no run, or it failed', () => {
      const none = find([]);
      expect([none.status, none.output]).toEqual([1, '']);
      expect(none.stdout).toMatch(/no validation run from a push to main/);
      const failed = find(['42 1 in_progress ', '42 1 completed failure']);
      expect([failed.status, failed.output]).toEqual([1, '']);
      expect(failed.stdout).toMatch(/concluded failure/);
    });
  });

  describe('drafting', () => {
    const FILES = ['evidence/gsm-dash-templates.zip', 'evidence/manifest.jsonl', 'evidence/run.json', 'evidence/traceability-matrix.html', 'evidence/validation-run-42-1.zip'];
    const reusable = ['schemas/portfolio.schema.json', 'schemas/study-document.schema.json', 'templates/portfolio.html', 'templates/study.html'];
    /** @typedef {{ isDraft: boolean, body: string }} Release */
    const NOTES = `Edited.\n\n${validationNotes(/** @type {any} */ ({ runId: 'gh-42-1', repo: 'o/r', commit: COMMIT }), /** @type {any} */ ({ criteria: [] }))}`;
    /**
     * Runs the step on a tag that has this release, none, or one `gh` fails to look up; `args` are those of the `gh`
     * command that changed a release, if one did.
     */
    const attempt = (/** @type {string} */ tag, /** @type {Release | string} */ release = 'release not found', publishedMeanwhile = false) => {
      rmSync(join(tmp, 'evidence'), { recursive: true, force: true });
      for (const f of ['run.json', 'manifest.jsonl', 'traceability-matrix.html', 'shots/file.png']) put(`run/gh-42-1/${f}`, `the run’s ${f}`);
      for (const f of [...reusable, 'templates/other.html', 'schemas/notes.txt', 'reports/portfolio.html']) put(`run/gh-42-1/build/${f}`, `the run’s ${f}`);
      put('notes.md', 'the notes');
      put('release.json', JSON.stringify(release));
      const view = typeof release === 'string' ? `echo "${release}" >&2; exit 1` : 'for filter; do :; done; jq -r "$filter" release.json; exit';
      put('bin/gh', `#!/bin/sh\nif [ "$2" = view ]; then ${view}; fi\nprintf "%s\\n" "$@" > gh-args\n`, 0o755);
      const zip = execFileSync('sh', ['-c', 'command -v zip'], { encoding: 'utf8' }).trim();
      if (publishedMeanwhile) {
        put('published.json', JSON.stringify({ ...Object(release), isDraft: false }));
        put('bin/zip', `#!/bin/sh\ncp "${join(tmp, 'published.json')}" "${join(tmp, 'release.json')}"\nexec ${zip} "$@"\n`, 0o755);
      }
      const r = bash(step(/gh release create/).run, { TAG: tag, ID: '42', ATTEMPT: '1' });
      return { ...r, args: existsSync(join(tmp, 'gh-args')) ? read(join(tmp, 'gh-args')).trim().split('\n') : null };
    };
    const draft = (/** @type {string} */ tag, /** @type {Release | undefined} */ release = undefined) => {
      const r = attempt(tag, release);
      expect([r.status, r.stderr]).toEqual([0, '']);
      return r.args ?? [];
    };
    const listed = (/** @type {string} */ zip) => execFileSync('unzip', ['-Z1', zip], { cwd: tmp, encoding: 'utf8' }).trim().split('\n').filter((f) => !f.endsWith('/')).sort();

    it('creates a draft with the notes, the run’s record and matrix, the whole run, and the templates and schemas', () => {
      const args = draft('v1.2.3');
      expect(args.slice(0, 3)).toEqual(['release', 'create', 'v1.2.3']);
      expect(args).toEqual(expect.arrayContaining(['--draft', '--verify-tag']));
      expect(args).not.toContain('--prerelease');
      expect(args[args.indexOf('--notes-file') + 1]).toBe('notes.md');
      expect(args[args.indexOf('--title') + 1]).toBe('gsm.dash 1.2.3');
      expect(args.filter((a) => a.startsWith('evidence/')).sort()).toEqual(FILES);
      expect(read(join(tmp, 'evidence/run.json'))).toBe('the run’s run.json');
      expect(listed('evidence/gsm-dash-templates.zip'), 'the two templates and the schemas, and nothing else').toEqual(reusable);
      expect(listed('evidence/validation-run-42-1.zip')).toEqual(expect.arrayContaining(['gh-42-1/shots/file.png', 'gh-42-1/build/reports/portfolio.html']));
    });

    it('marks a candidate as a prerelease', () => {
      expect(draft('v1.2.3-rc1')).toEqual(expect.arrayContaining(['--draft', '--prerelease']));
    });

    it('adds only the evidence to this run’s own draft, so edited notes stay', () => {
      const args = draft('v1.2.3', { isDraft: true, body: NOTES });
      expect(args.slice(0, 3)).toEqual(['release', 'upload', 'v1.2.3']);
      expect(args).toContain('--clobber');
      expect(args.filter((a) => a.startsWith('evidence/')).sort()).toEqual(FILES);
      expect(args.join(' ')).not.toMatch(/notes|draft/);
    });

    it('never changes a published release, even one for the same run', () => {
      const r = attempt('v1.2.3', { isDraft: false, body: NOTES });
      expect([r.status, r.args]).toEqual([1, null]);
      expect(r.stdout).toMatch(/v1\.2\.3 is already released/);
    });

    it('leaves alone a draft that is published while its files are packed', () => {
      const r = attempt('v1.2.3', { isDraft: true, body: NOTES }, true);
      expect([r.status, r.args]).toEqual([1, null]);
      expect(r.stdout).toMatch(/v1\.2\.3 is already released/);
    });

    it('refuses a draft that names this run and another, or only links to this one', () => {
      const other = NOTES.replaceAll('gh-42-1', 'gh-42-2').replace('attempts/1', 'attempts/2');
      const mislabelled = NOTES.replace('Validation run gh-42-1', 'Validation run gh-42-2');
      for (const body of [NOTES + other, other + NOTES, `${other}\nSee https://github.com/o/r/actions/runs/42/attempts/1)`, mislabelled]) {
        const r = attempt('v1.2.3', { isDraft: true, body });
        expect([r.status, r.args]).toEqual([1, null]);
        expect(r.stdout).toMatch(/doesn't name validation run gh-42-1, and only that one/);
      }
    });

    it('refuses a draft whose notes name another run or attempt, or none', () => {
      for (const other of ['runs/42/attempts/2', 'runs/42/attempts/12', 'runs/142/attempts/1', 'runs/41/attempts/1', '']) {
        const r = attempt('v1.2.3', { isDraft: true, body: NOTES.replace('runs/42/attempts/1', other) });
        expect([r.status, r.args], other).toEqual([1, null]);
        expect(r.stdout).toMatch(/doesn't name validation run gh-42-1, and only that one; delete the draft, then re-run/);
      }
    });

    it('stops when it can’t tell whether the tag has a release', () => {
      const r = attempt('v1.2.3', 'HTTP 502');
      expect([r.status, r.args]).toEqual([1, null]);
      expect(r.stdout).toMatch(/HTTP 502[\s\S]*can't tell whether v1\.2\.3 has a release/);
    });
  });
});

describe('the drafted release’s notes', () => {
  it('come from NEWS.md, which has a section for the version in package.json', () => {
    expect(newsSection(read(join(ROOT, 'NEWS.md')), version)).toBeTruthy();
  });

  it('are one version’s section, whole, and an absent or empty one is none', () => {
    const news = '# gsm.dash 1.10.0\n\nNewer.\n\n# gsm.dash 1.1.0\n\nOlder.\n\n## Part\n\n- One\n\n# gsm.dash 1.0.0\n\n';
    expect(newsSection(news, '1.1.0')).toBe('Older.\n\n## Part\n\n- One');
    expect(newsSection(news, '1.10.0')).toBe('Newer.');
    expect([newsSection(news, '1.0.0'), newsSection(news, '1.1'), newsSection(news, '2.0.0')]).toEqual([null, null, null]);
  });

  it('are for the version the tag names, its own or a candidate’s', () => {
    expect(['v1.2.3', 'v1.2.3-rc1', 'v1.2.3-rc.2'].map(tagVersion)).toEqual(['1.2.3', '1.2.3', '1.2.3']);
    expect(['1.2.3', 'v1.2', 'v1.2.3-beta', 'v1.2.3.4', 'version'].map(tagVersion)).toEqual([null, null, null, null, null]);
  });

  it('count the criteria in scope and name the visual ones that need a reviewer', () => {
    const c = (/** @type {string} */ id, /** @type {string} */ kind, inScope = true) => ({ id, issue: Number(id.split('.')[0]), kind, inScope });
    const run = /** @type {any} */ ({ runId: 'gh-42-2', repo: 'o/r', commit: COMMIT });
    const notes = validationNotes(run, /** @type {any} */ ({ criteria: [c('1.01', 'unit'), c('1.02', 'visual'), c('2.01', 'e2e'), c('3.01', 'visual', false)] }));
    expect(notes).toContain(`(https://github.com/o/r/actions/runs/42/attempts/2) passed on commit ${COMMIT}. It checked 3 acceptance criteria from 2 issues.`);
    expect(notes).toMatch(/1 of them are visual, .*: 1\.02\./);
    expect(notes).not.toContain('3.01');
    expect(validationNotes(run, /** @type {any} */ ({ criteria: [c('1.01', 'unit')] }))).toContain('None of them needs a visual acceptance.');
  });
});

describe('validation/draft-release.js', () => {
  /** A qualifying run's folder, with one visual criterion nobody has accepted yet. */
  const folder = (/** @type {object} */ over = {}) => {
    const built = [`${SITE}portfolio.html`, ...TEMPLATES, 'build/schemas/portfolio.schema.json'];
    for (const path of built) put(`gh-42-1/${path}`, path);
    put('gh-42-1/manifest.jsonl', built.map((path) => JSON.stringify({ path, sha256: sha256(path), kind: 'build' })).join('\n'));
    put('gh-42-1/matrix.json', JSON.stringify({ criteria: [{ id: '1.03', issue: 1, kind: 'visual', inScope: true, modes: ['file'], evidence: [] }], failures: [], incomplete: false }));
    put('gh-42-1/run.json', JSON.stringify({
      runId: 'gh-42-1', commit: COMMIT, repo: 'o/r', baselineHash: 'b', environment: { node: 'v26', browser: { version: '1' }, lockfileSha256: 'e' },
      steps: REQUIRED_STEPS.map((name) => ({ name, exitCode: 0 })), validation: 'passed', failures: [], ...over,
    }));
  };
  const draft = (/** @type {string} */ tag, /** @type {object} */ actions = {}) => {
    const answer = { conclusion: 'success', head_sha: COMMIT, path: VALIDATION_WORKFLOW, event: 'push', head_branch: 'main', ...actions };
    put('bin/gh', `#!/bin/sh\ncat <<'JSON'\n${JSON.stringify(answer)}\nJSON\n`, 0o755);
    const r = spawnSync(process.execPath, [SCRIPT, 'gh-42-1', '--tag', tag, '--tag-commit', COMMIT, '--notes', 'notes.md'], { cwd: tmp, env: env(), encoding: 'utf8' });
    return { ...r, notes: existsSync(join(tmp, 'notes.md')) ? read(join(tmp, 'notes.md')) : null };
  };

  it('writes the version’s notes with the run’s account, before anyone has accepted a visual criterion', () => {
    folder();
    const r = draft(`v${version}`);
    expect(r.stderr).toBe('');
    expect(r.notes).toBe(`${newsSection(read(join(ROOT, 'NEWS.md')), version)}\n\n${validationNotes(JSON.parse(read(join(tmp, 'gh-42-1/run.json'))), JSON.parse(read(join(tmp, 'gh-42-1/matrix.json'))))}`);
    expect(r.notes).toContain('1.03');
  });

  it('refuses a tag for another version', () => {
    folder();
    const r = draft('v99.0.0');
    expect([r.status, r.notes]).toEqual([1, null]);
    expect(r.stderr).toMatch(new RegExp(`v99\\.0\\.0 is neither v${version}`));
  });

  it('refuses a run that failed, changed, or didn’t come from a push to main', () => {
    folder({ validation: 'failed' });
    expect(draft(`v${version}`).stderr).toMatch(/validation is "failed"/);
    folder();
    put(`gh-42-1/${TEMPLATES[0]}`, 'changed');
    expect(draft(`v${version}`).stderr).toMatch(/hash mismatch: build\/templates\/portfolio\.html/);
    folder();
    const r = draft(`v${version}`, { event: 'pull_request', head_branch: 'x' });
    expect([r.status, r.notes]).toEqual([1, null]);
    expect(r.stderr).toMatch(/triggered by pull_request on x/);
    folder({ runId: '20260101T000000-abc' });
    expect(draft(`v${version}`).stderr).toMatch(/a local run can't be released/);
  });
});
