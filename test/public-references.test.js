import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EXAMPLE_CONFIG, METRICS } from '../scripts/generate-example-data.mjs';
import { IMAGE_FILE, holdsImage, otherRepositories } from './lib/public-references.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter((f) => f && existsSync(root + f));
/** Issue text copied word for word, and other packages' files. */
const NOT_OURS = /^(validation\/requirements\.json|package-lock\.json|public\/vendor\/)/;
/** Made-up repositories that the tests of the validation's own link reading may name. @type {Record<string, string[]>} */
const MADE_UP = { 'validation/lib/matrix.test.js': ['roadmap'], 'validation/lib/scope.test.js': ['repo'] };
/** Files under src/ that may hold an image, each one known not to be a logo: none so far. @type {string[]} */
const SOURCE_IMAGES = [];
const read = (/** @type {string} */ f) => readFileSync(root + f, 'utf8');

describe('references to other repositories (#902)', () => {
  // Joined here, so this file doesn't hold a name its own check refuses.
  const unlisted = ['gsm', 'elsewhere'].join('.');

  it('finds a repository off the public list, however it is named, and no other text', () => {
    for (const text of [unlisted, `see ${unlisted}.`, `${unlisted}#12`, `Gilead-BioStats/${unlisted}`, `https://github.com/Gilead-Public/${unlisted}.git`, `vendor/${unlisted}-1.2.0/index.js`]) {
      expect(otherRepositories(text), text).toEqual([unlisted]);
    }
    const group = ['notes', 'wg'].join('.');
    for (const text of [`a group's issue: ${group}#8`, `as ${group} asks`, `(${group}).`]) expect(otherRepositories(text), text).toEqual([group]);
    // A repository may be named like a public package with a version: only a vendored folder's version is dropped.
    const versioned = ['gsm.viz', '2.5.0'].join('-');
    for (const text of [versioned, `${versioned}#3`, `Gilead-Public/${versioned}`]) expect(otherRepositories(text), text).toEqual([versioned]);
    for (const text of ['gsm.dash', 'public/vendor/gsm.viz-2.5.0/main.css', 'Gilead-Public/gsm.kri#362,', 'git+https://github.com/Gilead-Public/gsm.dash.git', '(#24)', 'color:#123456', 'window.gsmViz', 'https://example.org/#12']) {
      expect(otherRepositories(text), text).toEqual([]);
    }
  });

  it('finds an image in a source file, its own or written into it', () => {
    for (const [file, text] of [['src/assets/mark.png', ''], ['src/app/icon.SVG', '<svg/>'], ['src/app/a.js', "const src = 'data:image/png;base64,iVBORw0KGgo=';"], ['src/app/a.css', 'background: url("data:image/svg+xml,%3Csvg/%3E")']]) {
      expect(holdsImage(file, text), file).toBe(true);
    }
    for (const [file, text] of [['src/app/a.js', 'const image = new Image();'], ['src/app/png.js', '// a PNG image']]) expect(holdsImage(file, text), file).toBe(false);
  });

  it('902.04: the tracked source, examples and documentation name only public repositories, and the source holds no logo image (#902)', () => {
    const checked = tracked.filter((f) => !NOT_OURS.test(f) && (!IMAGE_FILE.test(f) || f.endsWith('.svg')));
    const found = checked.map((f) => [f, otherRepositories(read(f)).filter((name) => !MADE_UP[f]?.includes(name))]).filter(([, names]) => names.length);
    expect(checked.length, 'the tracked files are read').toBeGreaterThan(100);
    expect(Object.fromEntries(found)).toEqual({});
    const source = tracked.filter((f) => f.startsWith('src/') && !SOURCE_IMAGES.includes(f));
    expect(source.length, 'the source is read').toBeGreaterThan(20);
    expect(source.filter((f) => holdsImage(f, read(f))), 'images in the source; one that isn\'t a logo is listed in SOURCE_IMAGES').toEqual([]);
  });

  it('902.03: the example catalog has no requirement identifiers, and no note refers to a tracker, an open question or an organisation (#902)', () => {
    expect(METRICS.filter((m) => Object.keys(m).some((key) => /requirement/i.test(key)))).toEqual([]);
    const notes = [EXAMPLE_CONFIG.note, ...METRICS.flatMap((m) => (m.Note ? [m.Note] : []))];
    expect(notes.length, 'the notes are read').toBeGreaterThan(1);
    for (const note of notes) expect(note).not.toMatch(/tracker|question|\bQ\d|gilead|central monitoring/i);
  });
});
