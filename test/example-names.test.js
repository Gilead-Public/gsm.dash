import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { EXAMPLE_GROUPS, SHORT_NAMES } from '../scripts/generate-example-data.mjs';
import { EXAMPLE_STUDY_VIEW } from '../scripts/study-view.mjs';

const MINOR = new Set(['a', 'an', 'the', 'and', 'or', 'nor', 'but', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'per', 'from', 'with', 'vs']);

/** The words and hyphenated parts of `name` that should start with a capital and don't. @param {string} name */
const lowerWords = (name) =>
  name.split(/\s+/).flatMap((word, i) =>
    word.split('-').filter((part, j) => /^\p{Ll}/u.test(part) && !(i > 0 && j === 0 && MINOR.has(part))),
  );

describe('the example names', () => {
  it('capitalise every major word, and each part of a hyphenated one', () => {
    expect(lowerWords('Lost to Follow-Up'), 'a minor word inside').toEqual([]);
    expect(lowerWords('Deaths ≤ 30 Days'), 'symbols and numbers').toEqual([]);
    expect(lowerWords('Study disposition'), 'a lower major word').toEqual(['disposition']);
    expect(lowerWords('of Consent'), 'a minor word first').toEqual(['of']);
    expect(lowerWords('IP Non-starters'), 'a hyphenated part').toEqual(['starters']);
  });

  it('are title case: short names, group names and study panel titles', () => {
    const panels = parse(readFileSync(EXAMPLE_STUDY_VIEW, 'utf8')).panels.map((/** @type {{ title: string }} */ p) => p.title);
    const names = [...Object.values(SHORT_NAMES), ...EXAMPLE_GROUPS.map((g) => g.name), ...panels];
    expect(names.length).toBeGreaterThan(30);
    expect(names.filter((n) => lowerWords(n).length > 0)).toEqual([]);
  });
});
