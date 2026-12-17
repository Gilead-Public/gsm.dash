// @ts-check
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PLACEHOLDER } from '../scripts/inject.mjs';
import { expect, readData, REPORTS_DIR, test } from './fixtures/app.js';

test('the program overview renders from the build under test', async ({ app, page }) => {
  await app.open();
  await expect(page.locator('.portfolio-table')).toBeVisible();
});

test('the run keeps the blank templates its reports were made from, and the repository’s schemas', () => {
  const kept = (/** @type {string[]} */ ...path) => readFileSync(join(REPORTS_DIR, '..', ...path), 'utf8');
  const reports = { 'portfolio.html': ['portfolio.html'], 'study.html': readData('portfolio.json').studies.map((/** @type {{ StudyID: string }} */ s) => `${s.StudyID}.html`) };
  for (const [template, files] of Object.entries(reports)) {
    const parts = kept('templates', template).split(PLACEHOLDER);
    expect(parts, `${template} is blank`).toHaveLength(2);
    for (const file of files) {
      const report = kept('reports', file);
      expect(report.startsWith(parts[0]) && report.endsWith(parts[1]), `${file} is ${template} with its data`).toBe(true);
    }
  }

  const schemas = readdirSync('schemas').filter((f) => f.endsWith('.schema.json'));
  expect(schemas.length).toBeGreaterThan(0);
  for (const file of schemas) expect(kept('schemas', file) === readFileSync(join('schemas', file), 'utf8'), file).toBe(true);
});
