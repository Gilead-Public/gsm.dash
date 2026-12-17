// @ts-check
// #901: the logo a report's document supplies, shown before the title in both reports' headers; the templates carry none.
import { expect, readData, test } from './fixtures/app.js';
import { chooseAdmin, control } from './fixtures/controls.js';
import { png, UNDECODABLE } from './fixtures/png.js';
/** @typedef {import('@playwright/test').Page} Page */

/** @type {string} */
const study = readData('portfolio.json').studies[0].StudyID;
const REPORTS = ['portfolio', study];
/** A colour no report draws, so a logo's own pixels can be found in a screenshot. @type {[number, number, number]} */
const MAGENTA = [255, 0, 255];
const ALT = 'Example logo';

/**
 * Opens a report whose document has `logo`, or none when it is undefined, and waits for its data.
 * @param {any} app
 * @param {Page} page
 * @param {string} name `portfolio` or a StudyID
 * @param {unknown} [logo]
 * @param {string} [hash]
 */
async function open(app, page, name, logo, hash) {
  await page.goto('about:blank');
  await app.openReport(name, logo === undefined ? undefined : { document: (/** @type {any} */ doc) => void (doc.logo = logo) }, hash);
  await page.locator(name === 'portfolio' ? '#app > .layout' : '#app .tile').first().waitFor();
}

/** The box the logo's own pixels fill in the header, as drawn, and how many of its four corner pixels they fill. @param {Page} page */
async function drawn(page) {
  const clip = /** @type {{ x: number, y: number, width: number, height: number }} */ (await page.locator('header.app').boundingBox());
  const shot = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async ({ shot, left, colour }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${shot}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
    const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const xs = [], ys = [];
    const ours = (/** @type {number} */ i) => colour.every((c, k) => Math.abs(data[i + k] - c) <= 40);
    for (let i = 0; i < data.length; i += 4) {
      if (!ours(i)) continue;
      xs.push((i / 4) % canvas.width);
      ys.push(Math.floor(i / 4 / canvas.width));
    }
    const [x0, x1, y0, y1] = [xs, ys].flatMap((v) => [v.reduce((a, b) => Math.min(a, b), Infinity), v.reduce((a, b) => Math.max(a, b), -Infinity)]);
    const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].filter(([x, y]) => ours(4 * (y * canvas.width + x))).length;
    return { right: left + x1 + 1, width: x1 - x0 + 1, height: y1 - y0 + 1, corners };
  }, { shot, left: clip.x, colour: MAGENTA });
}

/** Where the header's parts sit. @param {Page} page */
const layout = (page) =>
  page.locator('header.app').evaluate((head) => [...head.children].map((e) => { const r = e.getBoundingClientRect(); return [e.className || e.tagName, r.x, r.y, r.width, r.height].map((v) => (typeof v === 'number' ? Math.round(v) : v)); }));

test('901.01: the document\'s logo shows before the title on both reports, with its alternative text, 40px high or, when that would be wider than 240px, 240px wide, whole and in proportion (#901)', async ({ app, page }) => {
  for (const name of REPORTS) {
    for (const [what, width, height, want] of /** @type {Array<[string, number, number, [number, number]]>} */ ([['a small one, enlarged', 20, 10, [80, 40]], ['a large one', 600, 200, [120, 40]], ['one just as wide as it can be', 600, 100, [240, 40]], ['a 10:1 one', 1000, 100, [240, 24]]])) {
      await open(app, page, name, { src: png(width, height, MAGENTA), alt: ALT });
      const logo = page.locator('header.app').getByRole('img', { name: ALT, exact: true });
      await expect(logo, `${name}, ${what}`).toBeVisible();
      await expect(page.locator('header.app img'), `${name}, ${what}: the one image`).toHaveCount(1);
      const title = page.locator('header.app h1');
      await expect(title, `${name}, ${what}: the title beside it`).toBeVisible();
      const got = await drawn(page);
      expect(Math.abs(got.width - want[0]), `${name}, ${what}: ${got.width}px wide, not ${want[0]}`).toBeLessThanOrEqual(1);
      expect(Math.abs(got.height - want[1]), `${name}, ${what}: ${got.height}px high, not ${want[1]}`).toBeLessThanOrEqual(1);
      expect(got.corners, `${name}, ${what}: its corners, uncut`).toBe(4);
      expect(got.right, `${name}, ${what}: before the title`).toBeLessThanOrEqual(/** @type {{ x: number }} */ (await title.boundingBox()).x);
    }
  }
});

test('901.02: without a logo in the document, each report\'s header shows the title alone, with no image and no gap before it (#901)', async ({ app, page }) => {
  for (const name of REPORTS) {
    await open(app, page, name);
    await expect(page.locator('header.app img, header.app .logo'), name).toHaveCount(0);
    const [title, head] = await Promise.all(['header.app h1', 'header.app'].map((s) => page.locator(s).boundingBox()));
    expect(title?.x, `${name}: the title starts the header`).toBe(head?.x);
  }
});

test('901.03: in the dark theme the logo sits on a white card, and the header\'s layout is the same in both themes (#901)', async ({ app, page }) => {
  const logo = page.locator('header.app .logo');
  const card = () => logo.evaluate((e) => { const s = getComputedStyle(e); return [s.backgroundColor, s.boxShadow]; });
  for (const name of REPORTS) {
    await open(app, page, name, { src: png(114, 40, MAGENTA), alt: ALT });
    await expect(logo, name).toBeVisible();
    await chooseAdmin(page, 'theme', 'light');
    const light = await layout(page);
    expect(await card(), `${name}, light: no card`).toEqual(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0) 0px 0px 0px 5px']);
    await chooseAdmin(page, 'theme', 'dark');
    expect(await card(), `${name}, dark: a white card`).toEqual(['rgb(255, 255, 255)', 'rgb(255, 255, 255) 0px 0px 0px 5px']);
    expect(await layout(page), `${name}: the same layout`).toEqual(light);
  }
});

for (const [what, logo] of /** @type {Array<[string, unknown]>} */ ([
  ['a web address for a logo', { src: 'https://example.org/logo.png', alt: ALT }],
  ['a logo of base64 text', { src: 'data:image/png;base64,SGVsbG8=', alt: ALT }],
  ['a logo without alternative text', { src: png(4, 4, MAGENTA) }],
  ['a logo that is only an address', png(4, 4, MAGENTA)],
])) {
  test(`901.04: a document with ${what} shows the error state, in the portfolio and a study report (#901)`, async ({ app, page }) => {
    for (const name of REPORTS) {
      await page.goto('about:blank');
      await app.openReport(name, { document: (/** @type {any} */ doc) => void (doc.logo = logo) });
      await expect(page.getByRole('alert').getByRole('heading'), name).toHaveText("This report can't be shown");
      await expect(page.getByRole('alert'), name).toContainText('logo');
      await expect(page.locator('#app .layout, #app .tile, header.app img'), name).toHaveCount(0);
    }
  });
}

/**
 * Records every image the page decodes, before any of its own code runs.
 * @param {Page} page
 */
const watchDecoding = (page) => page.addInitScript(() => {
  const w = /** @type {any} */ (window);
  /** @type {Promise<string>[]} */
  const tries = (w.decoding = []);
  const watched = (/** @type {Function} */ decode) => /** @this {any} */ function (/** @type {any[]} */ ...args) {
    const result = decode.apply(this, args);
    tries.push(result.then(() => 'decoded', () => 'refused'));
    return result;
  };
  w.createImageBitmap = watched(w.createImageBitmap);
  HTMLImageElement.prototype.decode = watched(HTMLImageElement.prototype.decode);
});

/** What came of each image the page has decoded, once it has none left to decode and has acted on them all. @param {Page} page */
const decoded = (page) => page.evaluate(async () => {
  const tries = /** @type {Promise<string>[]} */ (/** @type {any} */ (window).decoding);
  for (let seen = -1; seen !== tries.length; ) {
    seen = tries.length;
    await Promise.all(tries);
    await new Promise((done) => setTimeout(done)); // what follows a result in the page runs before this
  }
  return Promise.all(tries);
});

test('901.05: a logo the browser can\'t decode is left out: the header is as without one, and the report works (#901)', async ({ app, page }) => {
  await watchDecoding(page);
  for (const name of REPORTS) {
    // First, as under the sub-path a report's changed document stays in place each time it opens again.
    await open(app, page, name);
    expect(await decoded(page), `${name}: without a logo, no image to decode`).toEqual([]);
    expect(await page.locator('header.app img, header.app .logo').count(), `${name}: without a logo`).toBe(0);
    const without = await layout(page);

    await open(app, page, name, { src: png(60, 20, MAGENTA), alt: ALT });
    expect(await decoded(page), `${name}: a whole image`).not.toContain('refused');
    expect(await page.locator('header.app .logo').count(), `${name}: a whole image shows by then`).toBe(1);

    for (const [what, src] of Object.entries(UNDECODABLE)) {
      await open(app, page, name, { src, alt: ALT });
      expect(await decoded(page), `${name}, ${what}: the report tried it`).toContain('refused');
      expect(await page.locator('header.app img, header.app .logo').count(), `${name}, ${what}`).toBe(0);
      expect(await layout(page), `${name}, ${what}: the header as without one`).toEqual(without);
      await expect(page.getByRole('alert'), `${name}, ${what}`).toHaveCount(0);
    }
    await chooseAdmin(page, 'theme', 'dark');
    expect(await page.evaluate(() => document.documentElement.dataset.theme), `${name}: the report works`).toBe('dark');
  }
});

test('901.06: an address\'s header parameter changes nothing on either report, leaves the saved view to open, and is gone from the address and the links between the reports, the other settings kept (#901)', async ({ app, page }) => {
  const params = () => new URLSearchParams(new URL(page.url()).hash.slice(1));
  /** @param {string} selector */
  const link = async (selector) => new URLSearchParams(String(await page.locator(selector).first().getAttribute('href')).split('#')[1]);
  await open(app, page, 'portfolio');
  const plain = await layout(page);
  await control(page, 'select[data-groupby]').selectOption('phase');

  for (const value of ['full', 'mark', 'word']) {
    await open(app, page, 'portfolio', undefined, `#header=${value}&theme=dark`);
    expect(Object.fromEntries(params()), `portfolio, header=${value}: the saved view and the theme`).toEqual({ group: 'phase', theme: 'dark' });
    expect(Object.fromEntries(await link(`.portfolio-table a[data-study="${study}"]`)), `portfolio, header=${value}: a study's link`).toEqual({ group: 'phase', theme: 'dark' });
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-header'))).toBe(false);
    expect((await layout(page))[0], `portfolio, header=${value}: the title as without it`).toEqual(plain[0]);

    await open(app, page, study, undefined, `#header=${value}&theme=dark`);
    expect([params().get('header'), params().get('group'), params().get('theme')], `study report, header=${value}`).toEqual([null, 'phase', 'dark']);
    const back = await link('a.back');
    expect([back.get('header'), back.get('group'), back.get('theme')], `study report, header=${value}: the back link`).toEqual([null, 'phase', 'dark']);
    await expect(page.locator('header.app h1'), `study report, header=${value}: the title`).toBeVisible();
  }
});
