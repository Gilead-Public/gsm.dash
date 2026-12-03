// @ts-check
// A study report with no portfolio report beside it (#54).
import { expect, readData, test } from './fixtures/app.js';
import { SHOWN } from './fixtures/tiles.js';

const study = readData('portfolio.json').studies[0].StudyID;

test('54.01: the study document schema accepts portfolio as true or false and refuses any other value, and the report shows its error state (#54)', async ({ app, page }) => {
  for (const value of [true, false]) {
    await page.goto('about:blank');
    await app.openReport(study, { document: (/** @type {any} */ doc) => void (doc.portfolio = value) });
    await expect(page.locator('.card.panel').first(), String(value)).toBeVisible();
    await expect(page.locator('.report-error'), String(value)).toHaveCount(0);
  }
  for (const value of ['false', 0, null]) {
    await page.goto('about:blank');
    await app.openReport(study, { document: (/** @type {any} */ doc) => void (doc.portfolio = value) });
    await expect(page.locator('.report-error'), JSON.stringify(value)).toContainText('/portfolio must be boolean');
    await expect(page.locator('.card.panel'), `${JSON.stringify(value)}: no panel`).toHaveCount(0);
  }
});

test("54.02: with portfolio false the study page has no Portfolio link; without the field, or with true, the link is there and keeps the address's settings (#54)", async ({ app, page, evidence }) => {
  await app.openReport(study, { document: (/** @type {any} */ doc) => void (doc.portfolio = false) }, `#${SHOWN}`);
  await expect(page.locator('.card.panel').first()).toBeVisible();
  await expect(page.locator('#app a.back')).toHaveCount(0);
  await evidence.shot(page, 'portfolio false: no Portfolio link');
  for (const [what, change] of /** @type {Array<[string, (doc: any) => void]>} */ ([
    ['without the field', (doc) => void delete doc.portfolio],
    ['with true', (doc) => void (doc.portfolio = true)],
  ])) {
    await page.goto('about:blank');
    await app.openReport(study, { document: change }, `#${SHOWN}`);
    const back = page.locator('#app a.back');
    await expect(back, what).toHaveText('← Portfolio');
    const hash = new URL(page.url()).hash;
    expect(hash, `${what}: the address keeps its settings`).toContain(SHOWN);
    expect(await back.getAttribute('href'), what).toBe(`./portfolio.html${hash}`);
  }
});
