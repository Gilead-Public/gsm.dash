import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { EXAMPLE_STUDY_VIEW, readStudyView } from '../scripts/study-view.mjs';
import { writeExampleData } from '../scripts/generate-example-data.mjs';
import { DEFAULT_PANELS } from '../src/config/panels.js';
import { DISTRIBUTION_CONFIG } from '../src/config/distributions.js';

describe('the example study view', () => {
  it('holds exactly the built-in panels and breakdown options', () => {
    expect(readStudyView()).toStrictEqual({ panels: DEFAULT_PANELS, breakdowns: DISTRIBUTION_CONFIG });
  });

  it('reads the same as YAML 1.1, which R reads, as it does as YAML 1.2', () => {
    const text = readFileSync(EXAMPLE_STUDY_VIEW, 'utf8');
    expect(parse(text, { version: '1.1' })).toStrictEqual(parse(text));
  });

  it('refuses a file without both blocks, with either of another type, or with another key', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gsm-dash-view-'));
    try {
      const file = join(dir, 'study-view.yaml');
      const bad = {
        'an empty file': ['', /`panels` must be a list/],
        'an empty map': ['{}\n', /`panels` must be a list/],
        'panels alone': ['panels: []\n', /`breakdowns` must be a map/],
        'breakdowns alone': ['breakdowns: {}\n', /`panels` must be a list/],
        'panels as a map': ['panels: {}\nbreakdowns: {}\n', /`panels` must be a list/],
        'breakdowns as a list': ['panels: []\nbreakdowns: []\n', /`breakdowns` must be a map/],
        'breakdowns empty': ['panels: []\nbreakdowns:\n', /`breakdowns` must be a map/],
        'another key': ['panels: []\nbreakdowns: {}\ncards: []\n', /unknown keys cards/],
      };
      for (const [what, [text, error]] of Object.entries(bad)) {
        writeFileSync(file, text);
        expect(() => readStudyView(file), what).toThrow(error);
      }
      writeFileSync(file, 'panels: []\nbreakdowns: {}\n');
      expect(readStudyView(file)).toStrictEqual({ panels: [], breakdowns: {} });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('leaves earlier example data in place when the study view is refused', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gsm-dash-view-'));
    try {
      const out = join(dir, 'data');
      const file = join(dir, 'study-view.yaml');
      writeFileSync(file, 'panels: []\n');
      writeExampleData(out);
      expect(() => writeExampleData(out, file)).toThrow(/`breakdowns` must be a map/);
      expect(JSON.parse(readFileSync(join(out, 'study-view.json'), 'utf8'))).toStrictEqual(readStudyView());
      expect(existsSync(join(out, 'portfolio.json'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
