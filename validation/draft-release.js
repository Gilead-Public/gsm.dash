// @ts-check
// Checks a tag's validation run as validation/release.js does, all but the acceptance of its visual criteria, which
// needs a person, and writes the drafted release's notes. On any problem it lists them all and writes nothing.
// Usage: node validation/draft-release.js <run folder> --tag <tag> --tag-commit <sha> --notes <new file> [--repo <owner/name>]
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { option } from './lib/cli.js';
import { newsSection, tagVersion, validationNotes } from './lib/draft.js';
import { DEFAULT_REPO } from './lib/github.js';
import { runProblems } from './lib/package-check.js';
import { releaseInput } from './lib/release.js';

const args = process.argv.slice(2);
const [dir] = args;
const tag = option(args, '--tag');
const tagCommit = option(args, '--tag-commit');
const notes = option(args, '--notes');
const repo = option(args, '--repo') ?? process.env.GITHUB_REPOSITORY ?? DEFAULT_REPO;
if (!dir || dir.startsWith('--') || !tag || !tagCommit || !notes) {
  console.error('usage: node validation/draft-release.js <run folder> --tag <tag> --tag-commit <sha> --notes <new file> [--repo <owner/name>]');
  process.exit(2);
}

const root = join(import.meta.dirname, '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const news = newsSection(readFileSync(join(root, 'NEWS.md'), 'utf8'), version);
const problems = [];
if (tagVersion(tag) !== version) problems.push(`the tag ${tag} is neither v${version}, package.json's version, nor a candidate of it such as v${version}-rc1`);
if (!news) problems.push(`NEWS.md has no notes under "# gsm.dash ${version}"`);
const input = releaseInput(resolve(dir), tagCommit, repo);
if (input) problems.push(...runProblems(input));
else problems.push('a local run can\'t be released; only a CI run\'s record can be checked against GitHub');
if (problems.length || !input) {
  console.error(`Not drafted:\n${problems.map((p) => `  ✗ ${p}`).join('\n')}`);
  process.exit(1);
}

writeFileSync(notes, `${news}\n\n${validationNotes(input.run, input.gate)}`);
console.log(`Run ${input.run.runId} on ${tagCommit.slice(0, 12)} qualifies. Wrote ${tag}'s notes to ${notes}.`);
