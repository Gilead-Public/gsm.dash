// @ts-check
// #46: the Admin panel, a demo tool kept in the address; the dark palette's contrast; and no metric status on either
// report.
import { expect, offered, readData, test } from './fixtures/app.js';
import { chartTextFailures, contrastFailures } from './fixtures/contrast.js';
import { chooseAdmin, chooseView, closeControls, control } from './fixtures/controls.js';
import { CHARTS, DEFAULT_CARDS, DEFAULT_PANELS, SEPARATE, TRACKER_CARDS } from './fixtures/tiles.js';
import { layout } from './fixtures/card-layout.js';
/** @typedef {import('@playwright/test').Page} Page */

const portfolio = readData('portfolio.json');
/** @type {Array<{ StudyID: string, snapshots: string[], params: Record<string, string> }>} */
const studies = portfolio.studies;
/** @type {Array<{ MetricID: string, ID: string, Metric: string, GroupLevel: string, Active?: boolean, Status?: string, Abbreviation: string }>} */
const catalog = portfolio.metrics;
const shown = offered(catalog.filter((m) => m.Active !== false && m.GroupLevel === 'Site'));
const planned = shown.filter((m) => m.Status === 'Planned');
const study = 'STUDY004';
const other = /** @type {{ StudyID: string, params: Record<string, string> }} */ (studies.find((s) => s.params.phase !== studies.find((x) => x.StudyID === study)?.params.phase));
const DEFAULTS = { theme: 'auto', header: 'word', perrow: '4', cfgpanel: 'popover', units: 'hidden', labels: 'short', grouptint: 'off', stripes: 'off', cycle: 'shown', combine: 'on', charts: 'off', deaths: 'auto', optional: 'shown', eligibility: 'auto', eyebrow: 'above', eyebrows: 'combined' };
const CHANGED = { theme: 'dark', header: 'full', perrow: '3', cfgpanel: 'side', units: 'shown', labels: 'abbr', grouptint: 'on', stripes: 'on', cycle: 'hidden', combine: 'off', charts: 'on', deaths: 'bars', optional: 'hidden', eligibility: 'separate', eyebrow: 'band', eyebrows: 'every' };
/** The panel settings, which show only on a study report whose panels they act on (#46). */
const PANEL_SETTINGS = ['deaths', 'optional', 'eligibility', 'eyebrow', 'eyebrows'];
const PANEL_LABELS = ['Premature deaths', 'Optional breakdowns', 'Eligibility', 'Eyebrow', 'Eyebrow on'];
/** @param {Record<string, string>} settings */
const onPortfolio = (settings) => Object.fromEntries(Object.entries(settings).filter(([k]) => !PANEL_SETTINGS.includes(k)));
/** The portfolio's own setting, which a study report, with no cycle notice, doesn't show (#14). */
const PORTFOLIO_SETTINGS = ['cycle'];
const PORTFOLIO_LABELS = ['Cycle notice'];
/** @param {Record<string, string>} settings */
const onStudy = (settings) => Object.fromEntries(Object.entries(settings).filter(([k]) => !PORTFOLIO_SETTINGS.includes(k)));
const LABELS = ['Theme', 'Colors', 'Header', 'Study cards per row, at most', 'Config opens as', 'Column units', 'Metric labels', 'Group tint', 'Row stripes', 'Cycle notice', 'Combine similar KRI cards', 'Charts', 'Premature deaths', 'Optional breakdowns', 'Eligibility', 'Eyebrow', 'Eyebrow on'];
const LIGHT = 'rgb(246, 247, 246)';
const DARK = 'rgb(12, 16, 21)';

/** @param {Page} page */
const address = (page) => new URLSearchParams(new URL(page.url()).hash.slice(1));
/** @param {URLSearchParams} params */
const adminParams = (params) => Object.fromEntries([...params].filter(([k]) => k in DEFAULTS));
/** @param {URLSearchParams} params */
const viewParams = (params) => [...params].filter(([k]) => !(k in DEFAULTS));

/**
 * The Admin panel's settings as its pressed buttons show them.
 * @param {Page} page
 */
const adminShown = (page) =>
  page.locator('#header-controls .admin-pop').evaluate((pop) =>
    Object.fromEntries([...pop.querySelectorAll('button[data-admin][aria-pressed="true"]')].map((b) => [b.getAttribute('data-admin'), b.getAttribute('data-value')])),
  );

/**
 * What the settings that act on the whole page did to it.
 * @param {Page} page
 */
const applied = (page) =>
  page.evaluate(() => ({ theme: document.documentElement.dataset.theme ?? 'auto', perrow: getComputedStyle(document.documentElement).getPropertyValue('--per-row').trim() }));

/** @param {Page} page */
const background = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** @param {Page} page */
const portfolioShown = (page) => page.locator('#app > .layout').waitFor();

/** @param {Page} page @param {string} id */
const studyShown = (page, id) => page.locator(`#app > [data-study="${id}"] .card`).first().waitFor();

test('46.01: the Admin button on both reports opens the panel with its settings at their defaults; a changed setting survives a reload, a study link and its back link, and Reset restores the defaults (#46)', async ({ app, page }) => {
  for (const [open, labels, defaults] of /** @type {const} */ ([[() => app.open(), LABELS.filter((l) => !PANEL_LABELS.includes(l)), onPortfolio(DEFAULTS)], [() => app.openStudy(study), LABELS.filter((l) => !PORTFOLIO_LABELS.includes(l)), onStudy(DEFAULTS)]])) {
    await open();
    await page.locator('#header-controls [data-open="admin"]').click();
    await expect(page.locator('.admin-pop')).toBeVisible();
    expect(await page.locator('.admin-pop .ctl > label').allTextContents()).toEqual(labels);
    expect(await adminShown(page)).toEqual(defaults);
    expect(await applied(page)).toEqual({ theme: 'auto', perrow: '4' });
    await closeControls(page);
  }

  await app.open(`#${new URLSearchParams(Object.entries(CHANGED).filter(([k]) => PANEL_SETTINGS.includes(k)))}`);
  for (const [key, value] of Object.entries(onPortfolio(CHANGED))) await chooseAdmin(page, key, value);
  expect(adminParams(address(page))).toEqual(CHANGED);
  const left = page.url();
  await page.reload();
  await portfolioShown(page);
  expect(page.url(), 'reload').toBe(left);
  expect([await adminShown(page), await applied(page)], 'reload').toEqual([onPortfolio(CHANGED), { theme: 'dark', perrow: '3' }]);

  await page.locator(`#app .portfolio-table a[data-study="${study}"]`).click();
  await studyShown(page, study);
  expect([await adminShown(page), await applied(page)], 'the study report').toEqual([onStudy(CHANGED), { theme: 'dark', perrow: '3' }]);
  await page.locator('#app a.back').click();
  await portfolioShown(page);
  expect(page.url(), 'back link').toBe(left);
  expect(await adminShown(page), 'back link').toEqual(onPortfolio(CHANGED));

  await control(page, '[data-reset]').click();
  expect([await adminShown(page), await applied(page)], 'Reset').toEqual([onPortfolio(DEFAULTS), { theme: 'auto', perrow: '4' }]);
  expect(new URL(page.url()).hash, 'Reset').toBe('');
});

test('46.01: Admin settings changed on a study report survive its reload and its back link, which returns the portfolio\'s own settings unchanged (#46)', async ({ app, page }) => {
  await app.open();
  for (const id of [study, other.StudyID]) await control(page, `input[data-filter="study"][data-value="${id}"]`).check();
  await control(page, 'select[data-groupby]').selectOption('phase');
  await page.locator(`tr[data-bucket="${other.params.phase}"] td.grp`).click();
  await chooseView(page, 'custom');
  const before = address(page);
  expect(before.getAll('collapse'), 'a group closed').toEqual([other.params.phase]);

  await page.locator(`#app .portfolio-table a[data-study="${study}"]`).click();
  await studyShown(page, study);
  for (const [key, value] of Object.entries(onStudy(CHANGED))) await chooseAdmin(page, key, value);
  const back = new URLSearchParams((await page.locator('#app a.back').getAttribute('href'))?.split('#')[1] ?? '');
  expect([adminParams(back), viewParams(back)], 'the back link, before a reload').toEqual([onStudy(CHANGED), viewParams(before)]);
  await page.reload();
  await studyShown(page, study);
  expect([await adminShown(page), await applied(page)], 'the study report, reloaded').toEqual([onStudy(CHANGED), { theme: 'dark', perrow: '3' }]);
  expect(viewParams(address(page)), 'the study report keeps the portfolio\'s view it arrived with').toEqual(viewParams(before));

  await page.locator('#app a.back').click();
  await portfolioShown(page);
  const after = address(page);
  expect(viewParams(after), 'the portfolio\'s own settings').toEqual(viewParams(before));
  expect(adminParams(after), 'the Admin settings set on the study report').toEqual(onStudy(CHANGED));
  expect(await adminShown(page)).toEqual(onPortfolio({ ...CHANGED, cycle: DEFAULTS.cycle }));
  await expect(page.locator(`tr[data-bucket="${other.params.phase}"] td.grp .tri`)).toHaveCount(1);
  await expect(page.locator('.portfolio-table tr.study.child'), 'the closed group stays closed').toHaveCount(1);
  expect(await control(page, 'button[data-display="custom"]').getAttribute('aria-pressed')).toBe('true');
});

test('46.14: Colors\' two pickers set the headers\' and the total and group rows\' colours, as picked, on both reports and in both themes, each with the text that reads on it; they are kept in the browser, never in the address, and Default returns the themes\' own (#46)', async ({ app, page }) => {
  const rgbOf = (/** @type {string} */ hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
  /** @param {string} c */
  const lum = (c) => {
    const [r, g, b] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => Number(v) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (/** @type {string} */ a, /** @type {string} */ b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const look = (/** @type {string} */ selector) => page.locator(selector).first().evaluate((e) => ({ bg: getComputedStyle(e).backgroundColor, ink: getComputedStyle(e).color }));
  const pick = async (/** @type {string} */ which, /** @type {string} */ hex) => {
    await page.locator('#header-controls [data-open="admin"]').click();
    await page.locator(`#header-controls input[data-colour="${which}"]`).fill(hex);
    await page.keyboard.press('Escape');
  };
  await app.open('#view=detailed&group=phase&theme=light');
  expect((await look('.portfolio-table thead th')).bg, 'the light theme\'s own').toBe(rgbOf('#012e57'));
  await pick('headers', '#3366cc');
  await pick('rows', '#ffd27f');
  const read = async () => ({ head: await look('.portfolio-table thead th'), total: await look('.portfolio-table tr.total td.grp'), group: await look('.portfolio-table tr.bucket td.grp') });
  let seen = await read();
  expect([seen.head.bg, seen.head.ink, seen.total.bg, seen.total.ink, seen.group.bg], 'as picked, each with its readable text').toEqual([rgbOf('#3366cc'), 'rgb(255, 255, 255)', rgbOf('#ffd27f'), 'rgb(0, 0, 0)', rgbOf('#ffd27f')]);
  expect(new URL(page.url()).hash, 'never in the address').not.toMatch(/3366cc|ffd27f|colour/i);
  await page.reload();
  await page.locator('#app > .layout').waitFor();
  expect((await read()).head.bg, 'after a reload').toBe(rgbOf('#3366cc'));
  await chooseAdmin(page, 'theme', 'dark');
  seen = await read();
  expect([seen.head.bg, seen.total.bg, ratio(seen.head.ink, seen.head.bg) >= 4.5, ratio(seen.total.ink, seen.total.bg) >= 4.5], 'the dark theme: as picked, readable').toEqual([rgbOf('#3366cc'), rgbOf('#ffd27f'), true, true]);
  await page.goto('about:blank');
  await app.openStudy(study);
  const card = await look('.tiles.cards > .card > .tile-head');
  expect([card.bg, card.ink], 'a study report\'s card headers').toEqual([rgbOf('#3366cc'), 'rgb(255, 255, 255)']);
  await page.locator('#header-controls [data-open="admin"]').click();
  await page.locator('#header-controls [data-colour-reset]').click();
  await page.keyboard.press('Escape');
  expect((await look('.tiles.cards > .card > .tile-head')).bg, 'Default: the theme\'s own').toBe(rgbOf('#012e57'));
  expect(await page.evaluate(() => localStorage.getItem('gsm.dash:colours')), 'and forgotten').toBeNull();
  await page.locator('#header-controls [data-open="admin"]').click();
  const picks = await page.locator('#header-controls input[data-colour]').evaluateAll((inputs) => Object.fromEntries(inputs.map((i) => [i.getAttribute('data-colour'), /** @type {HTMLInputElement} */ (i).value])));
  expect([picks.headers, picks.rows, picks.numerator, picks.denominator], 'the pickers show the light theme\'s defaults: Numerator bars the header\'s navy, Denominator bars the neutral grey they draw in').toEqual(['#012e57', '#d6e9ea', '#012e57', '#98a19d']);
  await page.keyboard.press('Escape');
});

test('46.14: on a study report, Colors\' Numerator bars and Denominator bars colour the breakdown bars from each source solid, as picked, in both themes, and in a Bars layout\'s split bar make each source\'s largest part the pick and the rest shades of it, distinct from it and each other for any pick, leaving "+ more" and Not recorded grey; the portfolio has neither; they are kept in the browser, never in the address, and Default returns the page\'s own (#46)', async ({ app, page }) => {
  const rgbOf = (/** @type {string} */ hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
  const PICKS = { Numerator: '#c05a2b', Denominator: '#204060' };
  const BARS = '#theme=light&deaths=bars&eligibility=bars';
  // A list's bars: the colours and opacities each source's draw, and the grey ones'.
  const bars = () =>
    page.locator('.tiles.cards').evaluate((g) => {
      const seen = (/** @type {string} */ sel, /** @type {(s: CSSStyleDeclaration) => string} */ what) => [...new Set([...g.querySelectorAll(sel)].map((b) => what(getComputedStyle(b))))];
      const num = '.dist-sec[data-source="Numerator"] .dist-row.category .b';
      const den = '.dist-sec[data-source="Denominator"] .dist-row.category .b';
      const grey = '.dist-row.more .b, .dist-row.not-recorded .b';
      return {
        num: seen(num, (s) => s.backgroundColor), den: seen(den, (s) => s.backgroundColor), grey: seen(grey, (s) => s.backgroundColor),
        solid: [seen(num, (s) => s.opacity), seen(den, (s) => s.opacity), seen(grey, (s) => s.opacity)],
      };
    });
  // A Bars layout's split bars: each part's count and colour, and the grey "+ more" and Not recorded take.
  const split = () =>
    page.locator('.tiles.cards').evaluate((g) =>
      [...g.querySelectorAll('.dist-sec.stack')].map((sec) => {
        // A mixed colour comes back as color(srgb …), in 0 to 1: as rgb(), it compares with the rest.
        const rgb = (/** @type {string} */ c) => {
          const m = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(c);
          return m ? `rgb(${m.slice(1).map((v) => Math.round(Number(v) * 255)).join(', ')})` : c;
        };
        const probe = document.createElement('i');
        probe.style.background = 'color-mix(in srgb, var(--ink-3) 70%, var(--panel))';
        sec.append(probe);
        const grey = rgb(getComputedStyle(probe).backgroundColor);
        probe.remove();
        return { source: sec.getAttribute('data-source') ?? '', grey, parts: [...sec.querySelectorAll('.stack-bar i')].map((i) => ({ n: Number(i.getAttribute('data-count')), bg: rgb(getComputedStyle(i).backgroundColor) })) };
      }),
    );
  const pick = async (/** @type {string} */ which, /** @type {string} */ hex) => {
    await page.locator('#header-controls [data-open="admin"]').click();
    await page.locator(`#header-controls input[data-colour="${which}"]`).fill(hex);
    await page.keyboard.press('Escape');
  };
  await app.open();
  await page.locator('#header-controls [data-open="admin"]').click();
  await expect(page.locator('#header-controls input[data-colour="numerator"], #header-controls input[data-colour="denominator"]'), 'not on the portfolio').toHaveCount(0);
  await page.goto('about:blank');
  await app.openStudy(study, undefined, BARS);
  const ownSplit = await split();
  expect([...new Set(ownSplit.map((s) => s.source))].sort(), 'a Bars layout splits bars of both sources').toEqual(['Denominator', 'Numerator']);
  await page.goto('about:blank');
  await app.openStudy(study, undefined, '#theme=light');
  const own = await bars();
  expect([own.num.length, own.den.length, own.grey.length].every((n) => n > 0), 'bars of both sources, and grey ones').toBe(true);
  await pick('numerator', PICKS.Numerator);
  await pick('denominator', PICKS.Denominator);
  const picked = { num: [rgbOf(PICKS.Numerator)], den: [rgbOf(PICKS.Denominator)], grey: own.grey, solid: [['1'], ['1'], own.solid[2]] };
  expect(await bars(), 'as picked, solid').toEqual(picked);
  expect(new URL(page.url()).hash, 'never in the address').not.toMatch(/c05a2b|204060|colour/i);
  await page.reload();
  await page.locator('.tiles.cards .dist-row').first().waitFor();
  expect(await bars(), 'after a reload').toEqual(picked);
  await chooseAdmin(page, 'theme', 'dark');
  const dark = await bars();
  expect([dark.num, dark.den, dark.solid.slice(0, 2)], 'the dark theme: as picked, solid').toEqual([picked.num, picked.den, [['1'], ['1']]]);
  await page.goto('about:blank');
  await app.openStudy(study, undefined, BARS);
  const pickedSplit = await split();
  expect(pickedSplit.length, 'the same split bars').toBe(ownSplit.length);
  for (const [i, s] of pickedSplit.entries()) {
    const shaded = s.parts.filter((p) => p.bg !== s.grey);
    const largest = shaded.reduce((a, b) => (b.n > a.n ? b : a));
    expect(largest.bg, `${s.source} split bar ${i}: its largest part the pick`).toBe(rgbOf(PICKS[/** @type {'Numerator' | 'Denominator'} */ (s.source)]));
    expect(shaded.filter((p) => p !== largest && p.bg === largest.bg).map((p) => p.n), `${s.source} split bar ${i}: the rest shades of the pick, not the pick`).toEqual([]);
    expect(shaded.filter((p, j) => p.bg === ownSplit[i].parts.filter((q) => q.bg !== ownSplit[i].grey)[j]?.bg).map((p) => p.n), `${s.source} split bar ${i}: every other part a shade of the pick`).toEqual([]);
    expect(s.parts.length - shaded.length, `${s.source} split bar ${i}: grey parts stay grey`).toBe(ownSplit[i].parts.filter((q) => q.bg === ownSplit[i].grey).length);
  }
  // White and black, the picks that leave room only one way, still give each split bar distinct parts, three at most.
  for (const [theme, hex] of /** @type {const} */ ([['light', '#ffffff'], ['light', '#000000'], ['dark', '#ffffff'], ['dark', '#000000']])) {
    await page.goto('about:blank');
    await app.openStudy(study, undefined, `#theme=${theme}&deaths=bars&eligibility=bars`);
    await pick('numerator', hex);
    await pick('denominator', hex);
    for (const [i, s] of (await split()).entries()) {
      const shaded = s.parts.filter((p) => p.bg !== s.grey).map((p) => p.bg);
      expect([shaded[0] !== undefined, new Set(shaded).size], `${theme}, ${hex}: ${s.source} split bar ${i}`).toEqual([true, Math.min(shaded.length, 3)]);
    }
  }
  await page.goto('about:blank');
  await app.openStudy(study, undefined, '#theme=light');
  await page.locator('#header-controls [data-open="admin"]').click();
  await page.locator('#header-controls [data-colour-reset]').click();
  await page.keyboard.press('Escape');
  expect(await bars(), 'Default: the page\'s own').toEqual(own);
  expect(await page.evaluate(() => localStorage.getItem('gsm.dash:colours')), 'and forgotten').toBeNull();
});

test('46.14: until a reader picks, each source\'s breakdown bars take the theme\'s own: Numerator bars the header\'s navy in the light theme and a light blue in the dark, Denominator bars the neutral grey in both (#46)', async ({ app, page }) => {
  // The example's Denominator sections are all statuses, so eligibility's is made a reason section here.
  const asReason = (/** @type {any} */ doc) => {
    const b = doc.breakdowns.kri0014;
    b.statusVariables = b.statusVariables.filter((/** @type {string} */ v) => v !== 'drv_eligibility_status');
  };
  const OWN = { light: { num: 'rgb(1, 46, 87)', den: 'rgb(152, 161, 157)' }, dark: { num: 'rgb(127, 178, 229)', den: 'rgb(135, 148, 163)' } };
  for (const theme of /** @type {const} */ (['light', 'dark'])) {
    await page.goto('about:blank');
    await app.openReport(study, { document: asReason }, `#theme=${theme}`);
    const reason = (/** @type {string} */ source) => page.locator(`.dist-sec[data-source="${source}"]:not(.stack)`).filter({ has: page.locator('.dist-row.category .b:not(.status)') });
    await expect(reason('Denominator').first(), `${theme}: a Denominator reason section`).toBeVisible();
    const seen = (/** @type {string} */ source) =>
      reason(source).locator('.dist-row.category .b:not(.status)').evaluateAll((bs) => [...new Set(bs.map((b) => getComputedStyle(b).backgroundColor))]);
    expect([await seen('Numerator'), await seen('Denominator')], theme).toEqual([[OWN[theme].num], [OWN[theme].den]]);
  }
});

test('46.14: in both themes a sorted or hovered heading keeps the text that reads on the header colour, hover underlining it; with extreme row picks and Group tint on, every text in the table keeps 4.5:1 and every line between groups 3:1; and a pick in one open report keeps another\'s (#46)', async ({ app, page }) => {
  /** @param {string} c */
  const lum = (c) => {
    // A mixed colour comes back as color(srgb …), in 0 to 1; the rest as rgb(), in 0 to 255.
    const scale = c.startsWith('color(srgb') ? 1 : 255;
    const [r, g, b] = (c.replace('color(srgb', '').match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => Number(v) / scale).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (/** @type {string} */ a, /** @type {string} */ b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const heading = (/** @type {string} */ s) => page.locator(s).evaluate((e) => ({ bg: getComputedStyle(e).backgroundColor, ink: getComputedStyle(e).color, line: getComputedStyle(e).textDecorationLine }));
  const pick = async (/** @type {import('@playwright/test').Page} */ p, /** @type {string} */ which, /** @type {string} */ hex) => {
    await p.locator('#header-controls [data-open="admin"]').click();
    await p.locator(`#header-controls input[data-colour="${which}"]`).fill(hex);
    await p.keyboard.press('Escape');
  };
  for (const theme of ['light', 'dark']) {
    await page.goto('about:blank');
    await app.open(`#view=detailed&theme=${theme}`);
    const metric = '.portfolio-table thead tr.cols th.metric';
    await page.locator(metric).first().click();
    const sorted = await heading(`${metric}.active`);
    expect(ratio(sorted.ink, sorted.bg), `${theme}: a sorted heading`).toBeGreaterThanOrEqual(4.5);
    await expect(page.locator(`${metric}.active .si`), `${theme}: its arrow`).toBeVisible();
    await page.locator(metric).nth(2).hover();
    const hovered = await heading(`${metric} >> nth=2`);
    expect([ratio(hovered.ink, hovered.bg) >= 4.5, hovered.line], `${theme}: a hovered heading, underlined`).toEqual([true, 'underline']);
    await page.mouse.move(0, 0);
  }

  const { contrastFailures } = await import('./fixtures/contrast.js');
  for (const [theme, rows] of [['light', '#000000'], ['dark', '#ffffff'], ['light', '#808080']]) {
    await page.goto('about:blank');
    await app.open(`#view=detailed&theme=${theme}&group=phase&grouptint=on&stripes=on`);
    await pick(page, 'rows', rows);
    await pick(page, 'headers', rows === '#000000' ? '#ffffff' : '#000000');
    expect(await contrastFailures(page, '.portfolio-table'), `${theme}, rows ${rows}: text`).toEqual([]);
    const lines = await page.locator('.portfolio-table :is(td, th).gs').evaluateAll((cells) =>
      cells.flatMap((cell) => {
        const prev = /** @type {Element | null} */ (cell.previousElementSibling);
        const line = getComputedStyle(cell).borderLeftColor;
        return [cell, prev].filter(Boolean).filter((c) => !/hot/.test(/** @type {Element} */ (c).className)).map((c) => [line, getComputedStyle(/** @type {Element} */ (c)).backgroundColor]);
      }),
    );
    const weak = lines.filter(([line, bg]) => !bg.startsWith('rgba(0, 0, 0, 0)') && ratio(line, bg) < 3);
    expect(weak, `${theme}, rows ${rows}: lines between groups at 3:1`).toEqual([]);
    // The cells Group tint and Row stripes share: further from the card than either tint alone, or the stripe's own
    // where the row colour can't take it further.
    const shade = (/** @type {string} */ s) => page.locator(`.portfolio-table ${s}`).first().evaluate((e) => getComputedStyle(e).backgroundColor);
    const card = await page.evaluate(() => getComputedStyle(/** @type {Element} */ (document.querySelector('.tile, .portfolio-table'))).backgroundColor);
    const [both, tint, stripe] = [await shade('tr.study.stripe td.metric.alt'), await shade('tr.study:not(.stripe) td.metric.alt'), await shade('tr.study.stripe td.metric:not(.alt)')];
    const apart = (/** @type {string} */ c) => ratio(c, theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(27, 34, 44)');
    expect([apart(both) > apart(tint), apart(both) >= apart(stripe) - 0.01], `${theme}, rows ${rows}: shared ${both}, tint ${tint}, stripe ${stripe} (card ${card})`).toEqual([true, true]);
    await page.evaluate(() => localStorage.removeItem('gsm.dash:colours'));
  }

  // With the browser refusing to keep them, a second pick keeps the first on the page.
  const blocked = await page.context().newPage();
  await blocked.addInitScript(() => {
    const store = window.localStorage;
    Object.defineProperty(window, 'localStorage', { get: () => ({ getItem: (/** @type {string} */ k) => store.getItem(k), setItem: () => { throw new DOMException('Storage is full', 'QuotaExceededError'); }, removeItem: () => { throw new DOMException('Storage is full', 'QuotaExceededError'); } }) });
  });
  await blocked.goto(page.url().replace(/#.*$/, '#view=detailed'));
  await blocked.locator('#app > .layout').waitFor();
  await pick(blocked, 'headers', '#3366cc');
  await pick(blocked, 'rows', '#ffd27f');
  const onPage = await blocked.locator('.portfolio-table').evaluate((t) => [getComputedStyle(/** @type {Element} */ (t.querySelector('thead th'))).backgroundColor, getComputedStyle(/** @type {Element} */ (t.querySelector('tr.total td.grp'))).backgroundColor]);
  expect(onPage, 'storage refused: both picks on the page').toEqual(['rgb(51, 102, 204)', 'rgb(255, 210, 127)']);
  await blocked.close();

  // A trend on a total or group row in the row colour's own text colour, so the accent as a row colour can't hide it.
  await page.goto('about:blank');
  await app.open('#view=custom&show=rate&show=trend&group=phase&theme=light');
  await pick(page, 'rows', '#0e6e64');
  const trends = await page.locator('.portfolio-table tbody tr:is(.total, .bucket) td.metric').evaluateAll((cells) =>
    cells.slice(0, 6).map((td) => {
      const line = td.querySelector('.spark-line');
      const dot = td.querySelector('.spark-dot');
      return [getComputedStyle(td).backgroundColor, line ? getComputedStyle(line).stroke : null, dot ? getComputedStyle(dot).fill : null];
    }),
  );
  expect(trends.length > 0 && trends.every(([, line]) => line), 'trends drawn on total and group rows').toBe(true);
  expect(trends.filter(([bg, line, dot]) => ratio(String(line), String(bg)) < 3 || (dot && ratio(String(dot), String(bg)) < 3)), 'each trend at 3:1 on the row colour').toEqual([]);
  await page.evaluate(() => localStorage.removeItem('gsm.dash:colours'));

  // A save the browser refused, then another report's pick, then a save that works: the other report's pick stays.
  await page.goto('about:blank');
  const flaky = await page.context().newPage();
  await flaky.addInitScript(() => {
    const store = window.localStorage;
    Object.defineProperty(window, 'localStorage', { get: () => ({ getItem: (/** @type {string} */ k) => store.getItem(k), setItem: (/** @type {string} */ k, /** @type {string} */ v) => { if (/** @type {any} */ (window).refuse) throw new DOMException('Storage is full', 'QuotaExceededError'); store.setItem(k, v); }, removeItem: (/** @type {string} */ k) => store.removeItem(k) }) });
  });
  await app.open('#view=detailed');
  await flaky.goto(page.url());
  await flaky.locator('#app > .layout').waitFor();
  await flaky.evaluate(() => void (/** @type {any} */ (window).refuse = true));
  await pick(flaky, 'headers', '#3366cc');
  await pick(page, 'rows', '#ffd27f');
  await flaky.evaluate(() => void (/** @type {any} */ (window).refuse = false));
  await pick(flaky, 'headers', '#aa3300');
  expect(JSON.parse(String(await page.evaluate(() => localStorage.getItem('gsm.dash:colours')))), 'the other report\'s row colour kept').toMatchObject({ headers: '#aa3300', rows: '#ffd27f' });
  await flaky.close();
  await page.evaluate(() => localStorage.removeItem('gsm.dash:colours'));

  // Two reports open: each pick starts from what is saved, so neither undoes the other's.
  await page.goto('about:blank');
  await app.open('#view=detailed');
  const other = await page.context().newPage();
  await other.goto(page.url());
  await other.locator('#app > .layout').waitFor();
  await pick(page, 'headers', '#3366cc');
  await pick(other, 'rows', '#ffd27f');
  await page.reload();
  await page.locator('#app > .layout').waitFor();
  const kept = await page.locator('.portfolio-table').evaluate((t) => [getComputedStyle(/** @type {Element} */ (t.querySelector('thead th'))).backgroundColor, getComputedStyle(/** @type {Element} */ (t.querySelector('tr.total td.grp'))).backgroundColor]);
  expect(kept, 'both picks kept').toEqual(['rgb(51, 102, 204)', 'rgb(255, 210, 127)']);
  await other.close();
});

test('46.15: Eyebrow is Above the card and Eyebrow on Combined cards by default, both only on a study report; Above the card sets every eyebrow above its card in the quieter ink, and In the band a combined card\'s title is a small capitalised eyebrow inside the card above its first metrics\' heads; in either, every metric\'s head is a block inside its card, none joining its top edge; Every card gives a one-metric card its panel\'s title as its eyebrow and its metric\'s name as its title, unless the two are the same; in both themes every eyebrow and heading reads at 4.5:1, and the address keeps both (#46)', async ({ app, page }) => {
  /** @param {string} c */
  const lum = (c) => {
    const [r, g, b] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => Number(v) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (/** @type {string} */ a, /** @type {string} */ b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const read = () =>
    page.locator('.tiles.cards').evaluate((g) => {
      // An eyebrow above a card sits on what is behind the grid, not on the card.
      let behind = 'rgb(255, 255, 255)';
      for (let el = g.parentElement; el; el = el.parentElement) {
        const bg = getComputedStyle(el).backgroundColor;
        if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') { behind = bg; break; }
      }
      return [...g.querySelectorAll(':scope > .card')].map((c) => {
        const box = c.getBoundingClientRect();
        const head = /** @type {Element} */ (c.querySelector(':scope > .tile-head'));
        const hs = getComputedStyle(head);
        const category = c.classList.contains('category');
        const brow = category ? head.querySelector('.name') : head.querySelector('.eyebrow');
        const above = !!brow && brow.getBoundingClientRect().bottom <= box.top + 0.5;
        const look = (/** @type {Element} */ el) => getComputedStyle(el);
        // An eyebrow inside a card without a header block of its own sits on the card.
        const onCard = hs.backgroundColor === 'rgba(0, 0, 0, 0)' ? getComputedStyle(c).backgroundColor : hs.backgroundColor;
        return {
          category,
          kriOnly: c.classList.contains('kri-only'),
          wide: c.classList.contains('wide'),
          metricId: c.getAttribute('data-metric-id'),
          title: category ? null : head.querySelector('.name')?.textContent ?? null,
          brow: brow ? { text: brow.textContent ?? '', caps: look(brow).textTransform === 'uppercase', size: parseFloat(look(brow).fontSize), ink: look(brow).color, bg: above ? behind : onCard, onCard: hs.backgroundColor === 'rgba(0, 0, 0, 0)', inside: brow.getBoundingClientRect().top >= box.top, above, gap: Math.round(box.top - brow.getBoundingClientRect().bottom) } : null,
          headBottom: hs.position === 'absolute' ? box.top + parseFloat(getComputedStyle(c).borderTopWidth) : head.getBoundingClientRect().bottom,
          heads: [...c.querySelectorAll(':scope > .tile-body > .panel-block > .part-head')].map((h) => ({ top: h.getBoundingClientRect().top, left: Math.round(h.getBoundingClientRect().left - box.left), width: Math.round(h.getBoundingClientRect().width), bg: look(h).backgroundColor, radius: look(h).borderTopLeftRadius, ink: look(/** @type {Element} */ (h.querySelector('.name'))).color, size: parseFloat(look(/** @type {Element} */ (h.querySelector('.name'))).fontSize) })),
        };
      });
    });
  const HDR = { light: 'rgb(1, 46, 87)', dark: 'rgb(42, 90, 140)' };
  const metricName = (/** @type {string | null} */ id) => catalog.find((m) => m.MetricID === id)?.Metric;
  await app.open();
  expect(await page.locator('#header-controls .admin-pop .ctl > label').allTextContents(), 'not on the portfolio').not.toEqual(expect.arrayContaining(['Eyebrow']));
  /** A card of KRIs alone joins no head to its header: each KRI's head is the same block, below the card's top. */
  const kriOnlyHeads = (/** @type {any} */ c, /** @type {string} */ what, /** @type {string} */ theme) => {
    expect(c.heads.map((/** @type {any} */ h) => [h.bg, h.radius, h.size, h.left, h.width]), `${what}: every KRI's head one block`).toEqual(Array(c.heads.length).fill([HDR[theme], '6px', c.heads[0].size, c.heads[0].left, c.heads[0].width]));
    expect(Math.round(c.heads[0].top - c.headBottom), `${what}: its first KRI's head 8px below the card's top or header, as each KRI is below the last`).toBe(8);
  };
  // The page's eyebrow setting when its body first appears, before the app runs: set from the address, so the first paint
  // already has the eyebrows where they'll stay.
  await page.addInitScript(() => {
    new MutationObserver((_, watch) => {
      if (!document.body) return;
      /** @type {any} */ (window).firstEyebrow = document.documentElement.dataset.eyebrow ?? null;
      watch.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  for (const theme of /** @type {const} */ (['light', 'dark'])) {
    await page.goto('about:blank');
    await app.openStudy(study, undefined, `#theme=${theme}`);
    expect(await page.evaluate(() => /** @type {any} */ (window).firstEyebrow), `${theme}: Above the card from the first paint`).toBe('above');
    let cards = await read();
    expect(cards.filter((c) => c.category).map((c) => c.brow?.above), `${theme}: by default every combined card's eyebrow sits above it`).toEqual(cards.filter((c) => c.category).map(() => true));
    expect(cards.some((c) => c.kriOnly), `${theme}: the example has a card of KRIs alone`).toBe(true);
    const gaps = cards.filter((c) => c.category).map((c) => Number(c.brow?.gap));
    expect(Math.max(...gaps) - Math.min(...gaps), `${theme}: every combined card's eyebrow, a card of KRIs alone's too, the same height above its card`).toBeLessThanOrEqual(1);
    for (const c of cards.filter((x) => x.kriOnly)) kriOnlyHeads(c, `${theme}, ${c.brow?.text}, above`, theme);
    await page.goto('about:blank');
    await app.openStudy(study, undefined, `#theme=${theme}&eyebrow=band`);
    expect(await page.evaluate(() => /** @type {any} */ (window).firstEyebrow), `${theme}: In the band from the first paint`).toBeNull();
    cards = await read();
    const combined = cards.filter((c) => c.category);
    expect([combined.some((c) => c.wide), combined.some((c) => !c.wide && c.heads.length > 1)], `${theme}: a Side by side and a stacked combined card`).toEqual([true, true]);
    for (const c of combined) {
      const what = `${theme}, ${c.brow?.text}`;
      const lead = c.kriOnly ? 0 : c.wide ? 2 : 1;
      expect([c.brow?.caps, Number(c.brow?.size) <= 11, c.brow?.onCard, c.brow?.inside, c.brow?.above], `${what}: its title, an eyebrow inside the card, on the card, not a band`).toEqual([true, true, true, true, false]);
      if (c.kriOnly) kriOnlyHeads(c, `${what}, in the band`, theme);
      expect(c.heads.map((h) => [h.bg, h.radius, h.size]), `${what}: every metric's head a block of the header colour`).toEqual(Array(c.heads.length).fill([HDR[theme], '6px', 15]));
      expect(c.heads.slice(0, lead || 1).map((h) => Math.round(h.top - c.headBottom)), `${what}: its first metrics' heads 8px below the eyebrow, none joining it`).toEqual(Array(lead || 1).fill(8));
      expect([ratio(String(c.brow?.ink), String(c.brow?.bg)), ...c.heads.map((h) => ratio(h.ink, h.bg))].every((r) => r >= 4.5), `${what}: every heading readable`).toBe(true);
    }
    expect(cards.filter((c) => !c.category && c.brow).map((c) => c.title), `${theme}: no eyebrow on a one-metric card`).toEqual([]);

    await chooseAdmin(page, 'eyebrow', 'above');
    await chooseAdmin(page, 'eyebrows', 'every');
    const address = new URLSearchParams(new URL(page.url()).hash.slice(1));
    expect([address.has('eyebrow'), address.get('eyebrows')], `${theme}: Above, the default, leaves the address; Every card is in it`).toEqual([false, 'every']);
    cards = await read();
    for (const c of cards.filter((x) => x.category && !x.kriOnly)) {
      expect([c.brow?.above, ratio(String(c.brow?.ink), String(c.brow?.bg)) >= 4.5, Math.round(c.heads[0].top - c.headBottom)], `${theme}, ${c.brow?.text}: above the card, readable, its first metrics' heads 8px below the card's top`).toEqual([true, true, 8]);
    }
    const singles = cards.filter((c) => !c.category && metricName(c.metricId));
    const browed = singles.filter((c) => c.brow);
    expect([browed.length > 0, browed.length < singles.length], `${theme}: Every card, with a card whose title is its metric's name left without`).toEqual([true, true]);
    for (const c of singles) {
      if (c.brow) expect([c.brow.above, c.title, c.brow.text.toLowerCase() !== c.title?.toLowerCase(), ratio(c.brow.ink, c.brow.bg) >= 4.5], `${theme}, ${c.brow.text}`).toEqual([true, metricName(c.metricId), true, true]);
      else expect(c.title?.toLowerCase(), `${theme}: a card whose panel is named for its metric`).toBe(metricName(c.metricId)?.toLowerCase());
    }
    await chooseAdmin(page, 'eyebrow', 'band');
    cards = await read();
    expect(cards.filter((c) => c.brow && (c.brow.above || !c.brow.caps || !c.brow.inside || ratio(c.brow.ink, c.brow.bg) < 4.5)).map((c) => c.brow?.text), `${theme}: Every card, in the band: each eyebrow inside its card, readable`).toEqual([]);
  }
});

test('46.15: Every card names each one-metric card\'s configured panel in its eyebrow, as configured, with Combine similar KRI cards off and with panels Separate; a widget titled as its panel keeps its title; Above the card makes room above each row for that row\'s tallest eyebrow, none above a row without, so a long one overlaps nothing, at 4 cards per row and at one, and an unbroken one breaks within its card\'s width, above it or in the band (#46)', async ({ app, page }) => {
  const panelTitle = (/** @type {string | null} */ entry) => DEFAULT_PANELS.find((p) => p.id === entry)?.title ?? '';
  for (const hash of ['#eyebrows=every', '#eyebrows=every&combine=off', `${SEPARATE}&eyebrows=every`]) {
    await page.goto('about:blank');
    await app.openStudy(study, undefined, hash);
    const cards = await page.locator('.tiles.cards').evaluate((g) =>
      [...g.querySelectorAll(':scope > .card:not(.category)')].map((c) => ({ entry: c.getAttribute('data-entry'), brow: c.querySelector(':scope > .tile-head > .eyebrow')?.textContent ?? null, title: c.querySelector(':scope > .tile-head > .name')?.textContent ?? '' })),
    );
    const browed = cards.filter((c) => c.brow);
    expect(browed.length, `${hash}: eyebrows`).toBeGreaterThan(hash === '#eyebrows=every' ? 0 : 4);
    for (const c of cards) {
      const panel = panelTitle(c.entry);
      if (c.brow) expect([c.brow, c.title.toLowerCase() === panel.toLowerCase()], `${hash}: ${c.title}`).toEqual([panel, false]);
      else expect(c.title.toLowerCase(), `${hash}: a card titled as its panel has no eyebrow`).toBe(panel.toLowerCase());
    }
  }

  // In Separate a widget titled as its panel keeps its own title, with no eyebrow.
  await page.goto('about:blank');
  await app.openReport(study, { document: (/** @type {any} */ doc) => {
    const panel = doc.panels.find((/** @type {any} */ p) => p.id === 'eligibility');
    panel.title = 'Criteria';
    panel.metrics[0].widgets.find((/** @type {any} */ w) => w.id === 'ie-criteria').title = 'Criteria';
  } }, `${SEPARATE}&eyebrows=every`);
  await page.locator('#app > .study-page .cards > *').first().waitFor();
  const own = await page.locator('.tiles.cards').evaluate((g) => [...g.querySelectorAll(':scope > .card[data-entry="eligibility"]')].map((c) => [c.querySelector(':scope > .tile-head > .eyebrow')?.textContent ?? null, c.querySelector(':scope > .tile-head > .name')?.textContent]));
  expect(own, 'Separate: a widget titled as its panel').toEqual([['Criteria', 'Eligibility Status'], ['Criteria', 'Ineligibility Over Time'], [null, 'Criteria']]);

  const LONG = 'Safety: adverse events, serious adverse events and grade 3 or higher laboratory abnormalities, by reporting rate';
  const UNBROKEN = 'PrematureDeathsWithinThirtyAndNinetyDaysOfEnrolmentWithEligibilityAndRelatednessToTreatment';
  for (const [where, width, columns] of /** @type {Array<[string, number, number]>} */ ([['above', 1440, 4], ['above', 600, 1], ['band', 1440, 4]])) {
    const what = `${where}, ${width}px`;
    await page.setViewportSize({ width, height: 900 });
    await page.goto('about:blank');
    await app.openReport(study, { document: (/** @type {any} */ doc) => {
      doc.panels.find((/** @type {any} */ p) => p.id === 'safety').title = LONG;
      doc.panels.find((/** @type {any} */ p) => p.id === 'premature-deaths').title = UNBROKEN;
    } }, `#eyebrow=${where}&eyebrows=every`);
    await page.locator('#app > .study-page .cards > *').first().waitFor();
    expect(await page.locator('.tiles.cards').evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length), `${what}: cards per row`).toBe(columns);
    const seen = await page.locator('#app > .study-page').evaluate((root) => {
      const grid = /** @type {Element} */ (root.querySelector('.tiles.cards'));
      const cards = [...grid.querySelectorAll(':scope > .card')];
      const brows = cards.flatMap((c) => [...c.querySelectorAll(':scope > .tile-head > .eyebrow')].concat(c.classList.contains('category') ? [/** @type {Element} */ (c.querySelector(':scope > .tile-head .name'))] : []).map((e) => ({ e, card: c })));
      const above = brows.filter(({ e }) => getComputedStyle(/** @type {Element} */ (e.closest('.tile-head'))).position === 'absolute' || getComputedStyle(e).position === 'absolute');
      const boxes = [...cards, /** @type {Element} */ (root.querySelector('.study-bar'))].map((e) => e.getBoundingClientRect());
      // Each row's room above it: as tall as its tallest eyebrow above a card, with the eyebrow's margin, or none.
      const rows = new Map();
      for (const c of cards) {
        const margin = parseFloat(getComputedStyle(c).marginTop);
        const top = Math.round(c.getBoundingClientRect().top - margin);
        // A combined card's eyebrow is its title, in the header box set above the card.
        const outer = (/** @type {Element} */ e) => { const h = /** @type {Element} */ (e.closest('.tile-head')); return getComputedStyle(h).position === 'absolute' ? h : e; };
        const need = Math.max(0, ...above.filter((x) => x.card === c).map(({ e }) => outer(e).getBoundingClientRect().height + parseFloat(getComputedStyle(outer(e)).marginBottom)));
        rows.set(top, [...(rows.get(top) ?? []), { margin, need }]);
      }
      const roomy = [...rows.values()].map((row) => ({ need: Math.max(...row.map((r) => r.need)), margins: row.map((r) => r.margin) }));
      const hit = (/** @type {DOMRect} */ a, /** @type {DOMRect} */ b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      return {
        tallest: Math.max(...brows.map(({ e }) => e.getBoundingClientRect().height)),
        texts: brows.map(({ e }) => e.textContent),
        above: above.length,
        outside: brows.filter(({ e, card }) => { const r = e.getBoundingClientRect(); const c = card.getBoundingClientRect(); return r.left < c.left - 0.5 || r.right > c.right + 0.5 || e.scrollWidth > e.clientWidth + 1; }).map(({ e }) => e.textContent),
        overlapping: above.filter(({ e }) => [...boxes, ...above.filter((x) => x.e !== e).map((x) => x.e.getBoundingClientRect())].some((o) => hit(e.getBoundingClientRect(), o))).map(({ e }) => e.textContent),
        rows: roomy.length,
        bare: roomy.filter((r) => r.need === 0).length,
        misfit: roomy.filter((r) => r.margins.some((m) => (r.need ? m < r.need || m > r.need + 1 : m !== 0))).map((r) => `${r.need}: ${r.margins.join(', ')}`),
      };
    });
    expect([seen.texts.includes(LONG), seen.texts.includes(UNBROKEN)], `${what}: the long eyebrows shown`).toEqual([true, true]);
    expect(seen.tallest, `${what}: a long eyebrow wraps`).toBeGreaterThan(columns > 1 ? 34 : 20);
    expect(seen.above, `${what}: eyebrows above the cards`).toBe(where === 'above' ? seen.texts.length : 0);
    expect(seen.outside, `${what}: every eyebrow within its card's width, an unbroken one broken`).toEqual([]);
    expect(seen.overlapping, `${what}: no eyebrow overlaps a card, another eyebrow or the study bar`).toEqual([]);
    expect(seen.misfit, `${what}: each row's room above it is its tallest eyebrow's, or none`).toEqual([]);
    if (where === 'above' && columns === 1) expect(seen.bare, `${what}: a row without an eyebrow gets no room`).toBeGreaterThan(0);
  }
});

test('46.10: a study report names each layout setting\'s default for its panel\'s layout in the study\'s own panels, the first one\'s when two share the id, whose choice then changes both; it leaves out a layout setting whose panel it lacks, and Optional breakdowns when nothing is hidden; the portfolio leaves out all three, and the address keeps them for the reports\' links (#46)', async ({ app, page }) => {
  const LAYOUTS = ['Stacked', 'Side by side', 'Bars', 'Separate'];
  const choices = (/** @type {string} */ key) => page.locator(`.admin-pop button[data-admin="${key}"]`).allTextContents();
  const labels = () => page.locator('.admin-pop .ctl > label').allTextContents();
  const backLink = async () => new URLSearchParams((await page.locator('#app a.back').getAttribute('href'))?.split('#')[1] ?? '');

  await app.openStudy(study);
  expect([await choices('deaths'), await choices('eligibility')], 'the example panels').toEqual([['Default (Stacked)', ...LAYOUTS], ['Default (Side by side)', ...LAYOUTS]]);

  await app.open('#deaths=bars&optional=hidden&eligibility=separate');
  expect(await labels(), 'the portfolio has no panels').toEqual(LABELS.filter((l) => !PANEL_LABELS.includes(l)));
  await page.locator(`#app .portfolio-table a[data-study="${study}"]`).click();
  await studyShown(page, study);
  expect(await adminShown(page), 'its study link carries them').toMatchObject({ deaths: 'bars', optional: 'hidden', eligibility: 'separate' });

  const deaths = (/** @type {string} */ layout) => ({ id: 'premature-deaths', title: `Deaths ${layout}`, layout, metrics: [{ metric: 'kri0015', widgets: [{ type: 'distribution', id: `window-${layout}`, title: 'Window', section: 'Numerator:drv_premature_death_status' }] }] });
  await page.goto('about:blank');
  await app.openReport(study, { document: (/** @type {any} */ doc) => void (doc.panels = [deaths('wide'), deaths('stacked')]) }, '#optional=hidden&eligibility=separate');
  await page.locator('.tiles.cards > .card.panel').first().waitFor();
  expect(await labels(), 'no Eligibility panel and nothing hidden, so neither setting').toEqual(LABELS.filter((l) => ![...PORTFOLIO_LABELS, 'Optional breakdowns', 'Eligibility'].includes(l)));
  expect(await choices('deaths'), 'named for the first of the two panels').toEqual(['Default (Side by side)', ...LAYOUTS]);
  const layouts = () => page.locator('.card.panel[data-panel="premature-deaths"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-layout')));
  expect(await layouts()).toEqual(['wide', 'stacked']);
  await chooseAdmin(page, 'deaths', 'bars');
  expect(await layouts(), 'a choice changes both').toEqual(['bars', 'bars']);
  expect([address(page).get('eligibility'), (await backLink()).get('eligibility'), address(page).get('optional'), (await backLink()).get('optional')], 'the address and back link keep the settings left out').toEqual(['separate', 'separate', 'hidden', 'hidden']);
});

test('46.02: with Theme on Auto both reports follow the system\'s light or dark setting; Light and Dark override it (#46)', async ({ app, page }) => {
  for (const name of ['portfolio', study]) {
    for (const scheme of /** @type {const} */ (['light', 'dark'])) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const [theme, colour] of [['auto', scheme === 'dark' ? DARK : LIGHT], ['light', LIGHT], ['dark', DARK]]) {
        await page.goto('about:blank');
        await app.openReport(name, undefined, theme === 'auto' ? '' : `#theme=${theme}`);
        expect(await background(page), `${name}, system ${scheme}, theme ${theme}`).toBe(colour);
      }
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await app.open();
  await chooseAdmin(page, 'theme', 'dark');
  expect(await background(page), 'Dark chosen in the panel').toBe(DARK);
  await chooseAdmin(page, 'theme', 'auto');
  expect(await background(page), 'Auto chosen in the panel').toBe(LIGHT);
});

test('46.03: with Config set to open as a side panel, Config opens at the right edge at full height with the popover\'s controls, as a modal: focus moves into it, neither Tab nor a click reaches the page behind it, and it closes on Escape, an outside click and its close button, focus returning to Config (#46)', async ({ app, page }) => {
  // It tabs through every control in Config, both ways, which CI's slower machines take a while over.
  test.setTimeout(60_000);
  await app.open();
  const host = page.locator('#header-controls');
  const pop = host.locator('[data-pop="config"]');
  const opener = host.locator('[data-open="config"]');
  await opener.click();
  const controls = await pop.locator('.ctl > label').allTextContents();
  await expect(pop).not.toHaveClass(/drawer/);
  await closeControls(page);
  await chooseAdmin(page, 'cfgpanel', 'side');
  const viewport = /** @type {{ width: number, height: number }} */ (page.viewportSize());
  const inside = () => page.evaluate(() => Boolean(document.querySelector('#header-controls [data-pop="config"]')?.contains(document.activeElement)));
  const link = page.locator('#app .portfolio-table a[data-study]').first();
  for (const close of ['Escape', 'an outside click', 'the close button']) {
    await opener.click();
    await expect(pop, close).toBeVisible();
    await expect(pop).toHaveAttribute('role', 'dialog');
    await expect(pop).toHaveAttribute('aria-modal', 'true');
    await expect.poll(async () => {
      const box = /** @type {{ x: number, y: number, width: number, height: number }} */ (await pop.boundingBox());
      return [Math.round(box.x + box.width), Math.round(box.y), Math.round(box.height)];
    }, `${close}: at the right edge, full height`).toEqual([viewport.width, 0, viewport.height]);
    expect(await pop.locator('.ctl > label').allTextContents(), 'the same controls').toEqual(controls);
    expect(await inside(), 'focus moves into the panel').toBe(true);
    const stops = await pop.locator('button, select, input').count();
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let i = 0; i < stops + 2; i++) {
        await page.keyboard.press(key);
        expect(await inside(), `${key} ${i + 1}: focus stays in the panel`).toBe(true);
      }
    }
    if (close === 'Escape') await page.keyboard.press('Escape');
    else if (close === 'the close button') await pop.locator('[data-close="config"]').click();
    else {
      // A click on a study link behind the panel closes the panel and follows nothing.
      const at = /** @type {{ x: number, y: number }} */ (await link.boundingBox());
      const url = page.url();
      await page.mouse.click(at.x + 4, at.y + 4);
      await page.waitForTimeout(300);
      expect(page.url(), 'no link behind the panel is followed').toBe(url);
    }
    await expect(pop, `closed by ${close}`).toBeHidden();
    await expect(opener, `${close}: focus returns to Config`).toBeFocused();
  }
});

test('46.11: by default no column heading in the portfolio\'s table shows a unit, and a metric heading\'s hover says how it is displayed; with Column units Shown, Detailed shows each metric\'s unit and Enrolled\'s n under the headings, Compact and Custom none, and the choice survives a reload (#46)', async ({ app, page }) => {
  const units = () => page.locator('.portfolio-table thead tr.cols th .u').allTextContents();
  const views = /** @type {const} */ (['detailed', 'custom', 'compact']);
  await app.open();
  for (const view of views) {
    await chooseView(page, view);
    expect(await units(), `${view}: no unit`).toEqual([]);
  }
  await chooseView(page, 'detailed');
  await page.locator('.portfolio-table thead tr.cols th[data-sort^="Analysis_"]').first().hover();
  const tip = page.locator('#gsm-tooltip');
  await expect(tip).toBeVisible();
  const lines = (await tip.innerText()).split('\n').map((l) => l.trim());
  expect(lines[lines.indexOf('Displayed as') + 1] ?? '', 'the hover names the display').toMatch(/^(count \(% of .+\)|events per 28 days of exposure .+|percent \(n ÷ d\))$/);

  await chooseAdmin(page, 'units', 'shown');
  await closeControls(page);
  expect(address(page).get('units')).toBe('shown');
  const detailed = async () => {
    const seen = await units();
    const pops = await page.locator('.portfolio-table thead tr.cols th.pop').count();
    const heads = await page.locator('.portfolio-table thead tr.cols th[data-sort^="Analysis_"]').count();
    expect(heads, 'a heading per metric').toBe(shown.length);
    expect(seen.slice(0, pops), 'Detailed: population headings').toEqual(Array(pops).fill('n'));
    expect(seen.length, 'Detailed: a unit under each heading').toBe(pops + heads);
    for (const u of seen.slice(pops)) expect(u, 'Detailed: a metric\'s unit').toMatch(/^(n \(% \S+\)|n \(%\)|\/ 28 d|% \S+|%)$/);
  };
  for (const view of views) {
    await chooseView(page, view);
    if (view === 'detailed') await detailed();
    else expect(await units(), `${view}: none, even with Column units Shown`).toEqual([]);
  }
  // Custom showing a count alone: no rate unit over it.
  await chooseView(page, 'custom');
  await control(page, 'button[data-show="rate"]').click();
  expect(await units(), 'Custom, numerator only').toEqual([]);
  await chooseView(page, 'detailed');
  await page.reload();
  await page.locator('#app > .layout').waitFor();
  await detailed();
  await chooseAdmin(page, 'units', 'hidden');
  await closeControls(page);
  expect(await units(), 'hidden again').toEqual([]);
});

test('46.12: Metric labels, Short name by default, labels the portfolio\'s metrics in Detailed\'s and Custom\'s headings, Compact\'s tiles, Config\'s metric list, a value\'s hover and the sort in the status line with each metric\'s abbreviation, short name or full name, the abbreviation where the catalog has none or a blank one; every hover gives each available, distinct name once; Compact\'s tiles widen for names and stay clear of the band\'s title; a heading or tile breaks a hyphenated word only when it is wider than the room it has, and keeps it inside; with no metric named, Compact keeps the abbreviations\' narrow tiles; the Distribution row\'s summaries and marks\' hovers name each metric by its label; the choice survives a reload (#46)', async ({ app, page }) => {
  const bare = /** @type {any} */ (shown.find((m) => m.ID === 'kri0011'));
  const blank = /** @type {any} */ (shown.find((m) => m.ID === 'kri0010'));
  const empty = /** @type {any} */ (shown.find((m) => m.ID === 'kri0009'));
  const unnamed = /** @type {any} */ (shown.find((m) => m.ID === 'kri0005'));
  const long = /** @type {any} */ (shown.find((m) => m.ID === 'kri0008'));
  const lookalike = /** @type {any} */ (shown.find((m) => m.ID === 'kri0004'));
  const hyphenated = /** @type {any} */ (shown.find((m) => m.ID === 'kri0002'));
  /** A hyphenated short name too wide for a heading or a tile. */
  const HYPHENATED = 'Pharmacovigilance-Reconciliation-Discrepancies';
  /** A short name that reads the same as the full name, but for its spaces. */
  const LOOKALIKE = ` ${lookalike.Metric.replace(' ', '  ')} `;
  const LONG = 'A much longer short name that wraps onto several lines';
  /** No short name, a blank one, an empty one (which the schema accepts), a long one, and an empty full name. */
  const changed = {
    portfolio: (/** @type {any} */ p) => {
      const find = (/** @type {string} */ id) => p.metrics.find((/** @type {any} */ m) => m.MetricID === id);
      delete find(bare.MetricID).ShortName;
      find(blank.MetricID).ShortName = '   ';
      find(empty.MetricID).ShortName = '';
      find(long.MetricID).ShortName = LONG;
      find(unnamed.MetricID).Metric = '';
      find(lookalike.MetricID).ShortName = LOOKALIKE;
      find(hyphenated.MetricID).ShortName = HYPHENATED;
    },
  };
  /** A name as it reads on the page. */
  const read = (/** @type {string} */ n) => n.trim().replace(/\s+/g, ' ');
  const nameless = new Set([bare, blank, empty]);
  const shortOf = (/** @type {any} */ m) => (nameless.has(m) ? null : m === long ? LONG : m === lookalike ? read(LOOKALIKE) : m === hyphenated ? HYPHENATED : m.ShortName);
  const fullOf = (/** @type {any} */ m) => (m === unnamed ? null : m.Metric);
  const names = { abbr: (/** @type {any} */ m) => m.Abbreviation, short: (/** @type {any} */ m) => shortOf(m) ?? m.Abbreviation, full: (/** @type {any} */ m) => fullOf(m) ?? m.Abbreviation };
  /** A metric's names, as the catalog gives them, blank ones left out and those that read the same counted once. */
  const allNames = (/** @type {any} */ m) => [...new Set([fullOf(m), m.Abbreviation, shortOf(m)].filter(Boolean))];
  /** Config's second name: the first of the full name, the abbreviation and the short name that isn't the label. */
  const second = (/** @type {any} */ m, /** @type {'abbr' | 'short' | 'full'} */ labels) => allNames(m).find((n) => n !== names[labels](m)) ?? '';
  expect(shown.every((m) => /** @type {any} */ (m).ShortName), 'the example catalog has short names').toBe(true);
  const headings = () => page.locator('.portfolio-table thead tr.cols th.metric').evaluateAll((els) => els.map((e) => [e.getAttribute('data-sort'), (e.querySelector('.metric-name')?.textContent ?? '').trim()]));
  /** @returns {Promise<Array<[string, string, number]>>} */
  const tiles = () => page.locator('.portfolio-table thead .tlab').evaluateAll((els) => els.map((e) => [e.getAttribute('data-abbr') ?? '', (e.textContent ?? '').trim(), Math.round(e.getBoundingClientRect().width)]));
  const byId = Object.fromEntries(shown.map((m) => [m.MetricID, m]));
  const byAbbr = Object.fromEntries(shown.map((m) => [m.Abbreviation, m]));
  /**
   * Each hyphenated word in the table's metric headings and tiles: the lines it runs onto, whether it takes the whole
   * width its heading or tile has, and whether it stays inside it.
   */
  const hyphens = () =>
    page.locator('.portfolio-table thead .metric-name .whole').evaluateAll((els) =>
      els.map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const rects = [...range.getClientRects()];
        const cell = /** @type {Element} */ (el.closest('.tlab, th'));
        const box = cell.getBoundingClientRect();
        const style = getComputedStyle(cell);
        const [left, right] = [box.left + parseFloat(style.paddingLeft), box.right - parseFloat(style.paddingRight)];
        return {
          word: el.textContent ?? '',
          lines: new Set(rects.map((r) => Math.round(r.top))).size,
          full: el.getBoundingClientRect().width >= right - left - 1,
          inside: rects.every((r) => r.left >= left - 0.5 && r.right <= right + 0.5),
        };
      }),
    );
  /** @param {string} what */
  const expectHyphens = async (what) => {
    const seen = await hyphens();
    expect(seen.filter((h) => !h.inside).map((h) => h.word), `${what}: hyphenated words inside their heading or tile`).toEqual([]);
    expect(seen.filter((h) => h.lines > 1 && !h.full).map((h) => h.word), `${what}: a hyphenated word broken only when too wide`).toEqual([]);
    return seen;
  };
  const first = /** @type {any} */ (shown.find((m) => m.ID === 'kri0012'));
  const tip = page.locator('#gsm-tooltip');
  /** The hover's headline and the names line under it. */
  const hover = async () => [await tip.locator('b').first().innerText(), (await tip.locator('.tip-muted').first().innerText()).split(' · ')];

  await app.open('', changed);
  // Sorted by one metric throughout, so the status line names it under each label.
  await chooseView(page, 'detailed');
  await page.locator(`th[data-sort="${first.MetricID}"]`).click();
  for (const [labels, width] of /** @type {Array<['abbr' | 'short' | 'full', number]>} */ ([['short', 92], ['abbr', 46], ['full', 104]])) {
    if (labels !== 'short') {
      await chooseAdmin(page, 'labels', labels);
      await closeControls(page);
    }
    expect(address(page).get('labels'), labels).toBe(labels === 'short' ? null : labels);
    for (const view of /** @type {const} */ (['detailed', 'custom'])) {
      await chooseView(page, view);
      const seen = await headings();
      expect(seen.length, `${labels}, ${view}: a heading per metric`).toBe(shown.length);
      for (const [id, text] of seen) expect(read(/** @type {string} */ (text)), `${labels}, ${view}: ${id}`).toBe(names[labels](byId[/** @type {string} */ (id)]));
      const words = await expectHyphens(`${labels}, ${view}`);
      if (labels === 'short') {
        expect(words.find((h) => h.word === 'Follow-Up')?.lines, `${view}: Follow-Up whole`).toBe(1);
        expect(words.find((h) => h.word === HYPHENATED)?.lines, `${view}: the oversized word wraps within itself`).toBeGreaterThan(1);
      }
    }
    await chooseView(page, 'detailed');
    /** @type {Array<[string, string, string]>} */
    const plots = await page.locator('.portfolio-table svg.dist').evaluateAll((svgs) => svgs.map((g) => [g.getAttribute('data-metric') ?? '', g.getAttribute('aria-label') ?? '', g.querySelector('[data-study]')?.getAttribute('data-tip') ?? '']));
    expect(plots.length, `${labels}: a plot per metric`).toBe(shown.length);
    for (const [id, summary, mark] of plots) {
      const name = read(names[labels](byId[id]));
      expect(read(summary).startsWith(`${name} across `), `${labels}: ${id}'s plot summary`).toBe(true);
      expect(read(/<b>[^<]* · ([^<]*)<\/b>/.exec(mark)?.[1] ?? ''), `${labels}: ${id}'s mark hover`).toBe(name);
    }
    for (const m of [first, bare, blank, empty, unnamed, long, lookalike]) {
      const column = (await headings()).findIndex(([id]) => id === m.MetricID);
      await page.locator(`.portfolio-table tbody tr.total td.metric`).nth(column).hover();
      const [head, rest] = await hover();
      expect(head, `${labels}: ${m.Abbreviation}'s hover`).toBe(`Portfolio total · ${names[labels](m)}`);
      expect([names[labels](m), ...rest].sort(), `${labels}: ${m.Abbreviation}'s hover gives all three names`).toEqual(allNames(m).sort());
    }
    // A heading's hover: the full name, then each other name that reads differently, once.
    for (const m of [first, bare, blank, unnamed, long, lookalike]) {
      await page.locator(`th[data-sort="${m.MetricID}"]`).hover();
      const given = [read(await tip.locator('b').first().innerText()), ...(await tip.locator('.tip-muted.mono').first().innerText()).split(' · ').map(read)].filter(Boolean);
      expect(given, `${labels}: ${m.Abbreviation}'s heading hover, each name once`).toEqual(allNames(m));
    }
    await expect(page.locator('.showing'), `${labels}: the status line`).toContainText(`sorted by ${names[labels](first)} `);
    await page.locator('#header-controls [data-open="config"]').click();
    /** @type {Array<[string, string[]]>} */
    const list = await page.locator('#header-controls .metric-opt').evaluateAll((els) => els.map((e) => [e.querySelector('input')?.getAttribute('data-metric') ?? '', [...e.querySelectorAll(':scope > span')].map((x) => x.textContent?.trim() ?? '')]));
    expect(list.length, `${labels}: Config lists every metric`).toBe(shown.length);
    for (const [id, [label, other]] of list) {
      const m = byId[id];
      expect([read(label), read(other)], `${labels}: Config's ${m.Abbreviation}`).toEqual([names[labels](m), second(m, labels)]);
      expect(read(label) === read(other), `${labels}: Config's ${m.Abbreviation}, no name twice`).toBe(false);
    }
    await closeControls(page);
    await chooseView(page, 'compact');
    for (const [abbr, text, w] of await tiles()) {
      expect(read(text), `${labels}: ${abbr}'s tile`).toBe(names[labels](byAbbr[abbr]));
      expect(Math.abs(w - width), `${labels}: ${abbr}'s tile width`).toBeLessThanOrEqual(1);
    }
    for (const m of [first, bare, empty, unnamed, long, lookalike]) {
      const place = (await tiles()).findIndex(([abbr]) => abbr === m.Abbreviation);
      await page.locator(`.portfolio-table tbody tr.total .otile`).nth(place).hover();
      const [head, rest] = await hover();
      expect(head, `${labels}: ${m.Abbreviation}'s tile hover`).toBe(`Portfolio total · ${names[labels](m)}`);
      expect([names[labels](m), ...rest].sort(), `${labels}: ${m.Abbreviation}'s tile hover gives all three names`).toEqual(allNames(m).sort());
    }
    await page.mouse.move(0, 0);
    const clipped = await page.locator('.portfolio-table thead .tlab').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(clipped, `${labels}: no tile label clipped`).toEqual([]);
    const words = await expectHyphens(`${labels}, compact`);
    if (labels === 'short') expect(words.find((h) => h.word === HYPHENATED)?.lines, 'compact: the oversized word wraps within its tile').toBeGreaterThan(1);
    // Every label below its band's title, the longest included.
    const overlaps = await page.locator('.portfolio-table thead th.bandh.closed').evaluateAll((ths) =>
      ths.flatMap((th) => {
        const range = document.createRange();
        range.selectNodeContents(/** @type {Node} */ (th.querySelector('.btitle')));
        const title = range.getBoundingClientRect().bottom;
        return [...th.querySelectorAll('.tlab')].filter((t) => t.getBoundingClientRect().top < title - 0.5).map((t) => t.textContent);
      }),
    );
    expect(overlaps, `${labels}: labels clear of their band's title`).toEqual([]);
  }
  await page.reload();
  await page.locator('#app > .layout').waitFor();
  const [abbr, text] = (await tiles())[0];
  expect(text, 'reloaded').toBe(names.full(byAbbr[abbr]));

  // A catalog without short names: under Short name every metric falls back to its abbreviation, in the narrow tiles.
  await page.goto('about:blank');
  await app.open('#view=compact', { portfolio: (/** @type {any} */ p) => p.metrics.forEach((/** @type {any} */ m) => delete m.ShortName) });
  const fallback = await tiles();
  expect(fallback.map(([a, t]) => [a, read(t)]), 'no short names: the abbreviations').toEqual(fallback.map(([a]) => [a, a]));
  expect(fallback.filter(([, , w]) => Math.abs(w - 46) > 1), 'no short names: the abbreviations\' 46px tiles').toEqual([]);
});

/** The default panels with several metrics, as the fixture writes them out. */
const CATEGORY = DEFAULT_PANELS.filter((p) => p.metrics.length > 1);
const STANDARD_KRIS = ['kri0004', 'kri0003', 'kri0001', 'kri0002', 'kri0005', 'kri0008', 'kri0009', 'kri0010', 'kri0011'];

/**
 * Each panel with several metrics on the study page: its title, layout and metrics in order, whether its blocks sit as
 * its layout says (each below the one before, or side by side), whether their values line up (one right edge where they
 * stack, one top where they sit side by side), whether it is the size of a one-metric panel of the same width, and the
 * metrics its footer's Charts buttons open.
 * @param {Page} page
 */
const categoryShown = (page) =>
  page.locator('.tiles.cards').evaluate((grid) => {
    const size = (/** @type {Element | null} */ e) => e?.getBoundingClientRect();
    return [...grid.querySelectorAll(':scope > .card.panel.category')].map((c) => {
      const wide = c.classList.contains('wide');
      // A one-metric panel of the same width; with none Side by side, two one-column cards and the gap between them.
      const single = size(grid.querySelector(':scope > .card.panel:not(.category):not(.wide)'));
      const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
      const one = size(grid.querySelector(`:scope > .card.panel:not(.category)${wide ? '.wide' : ':not(.wide)'}`)) ?? (wide && single ? { width: 2 * single.width + gap, height: single.height } : undefined);
      const blocks = [...c.querySelectorAll('.panel-block')];
      const rows = blocks.map((b) => b.getBoundingClientRect());
      const values = [...c.querySelectorAll('.panel-block > .part-head .card-value')].map((v) => v.getBoundingClientRect());
      const box = c.getBoundingClientRect();
      return {
        id: c.getAttribute('data-panel'),
        title: c.querySelector(':scope > .tile-head')?.textContent?.trim(),
        layout: c.getAttribute('data-layout'),
        ids: blocks.map((b) => b.getAttribute('data-block')),
        arranged: rows.every((r, i) => i === 0 || (wide ? Math.abs(r.top - rows[0].top) < 1 && r.left >= rows[i - 1].right - 1 : r.top >= rows[i - 1].bottom - 1)),
        aligned: values.length === blocks.length && new Set(values.map((v) => Math.round(wide ? v.top : v.right))).size === 1,
        oneCard: Boolean(one && Math.abs(box.width - one.width) < 1 && Math.abs(box.height - one.height) < 1),
        charts: [...c.querySelectorAll(':scope > .tile-foot [data-detail-metric]')].map((b) => b.getAttribute('data-detail-metric')),
      };
    });
  });

/**
 * Each flag-status widget's metric name and value with n / N, by widget id: from its metric's block, or from its
 * panel's header where the panel has one metric (#32).
 * @param {Page} page
 */
const kriShown = (page) =>
  page.locator('.tiles.cards > .card.panel .panel-part.kri').evaluateAll((els) =>
    Object.fromEntries(
      els.map((e) => {
        const text = (/** @type {Element | null | undefined} */ el) => el?.textContent?.replace(/\s+/g, ' ').trim();
        const head = e.closest('.panel-block')?.querySelector(':scope > .part-head') ?? e.closest('.card')?.querySelector(':scope > .tile-head');
        return [e.getAttribute('data-card'), { name: text(head?.querySelector('.name')), value: text(head?.querySelector('.card-value')), nd: text(head?.querySelector('.card-value .card-nd')) }];
      }),
    ),
  );

test('32.09: by default the standard KRIs show in the category panels, in the configuration\'s order, each a block with its name, value and n / N, as in a panel of its own; a category panel is the size of a one-metric panel of its width, its footer holding each metric\'s configured detailed-report link and, with Charts on, its Charts button; a hidden metric leaves its panel to the others; with Combine similar KRI cards off, every metric of a category panel has its own panel, and the address keeps the setting (#32)', async ({ app, page }) => {
  const entry = (/** @type {string} */ id) => /** @type {{ MetricID: string, Metric: string }} */ (catalog.find((m) => m.ID === id));
  const metricOf = (/** @type {string} */ id) => entry(id).MetricID;
  /** @type {Record<string, string>} */
  const paths = { [metricOf('kri0004')]: 'pd/{StudyID}.html', [metricOf('kri0002')]: 'sae.html' };
  const withLinks = {
    portfolio: (/** @type {any} */ p) => {
      p.reportBase = 'https://reports.example.org/';
      for (const m of p.metrics) if (m.MetricID in paths) m.ReportLink = paths[m.MetricID];
    },
  };
  const own = CATEGORY.flatMap((p) => p.metrics.map((m) => ({ panel: `${p.id}:${m.metric}`, title: entry(m.metric).Metric, widgets: m.widgets })));
  /** Each metric of a category panel in a panel of its own: its id, title, widgets, and whether its header has a value. */
  const ownShown = () =>
    page.locator('.tiles.cards > .card.panel[data-panel*=":"]').evaluateAll((els) =>
      els.map((e) => ({
        panel: e.getAttribute('data-panel'),
        title: e.querySelector(':scope > .tile-head .name')?.textContent?.trim(),
        widgets: [...e.querySelectorAll('.panel-part')].map((p) => p.getAttribute('data-card')),
        value: Boolean(e.querySelector(':scope > .tile-head .card-value .card-nd')?.textContent?.trim()),
      })),
    );
  await app.openStudy(study, withLinks, '#combine=off');
  await expect(page.locator('.card.panel.category'), 'off').toHaveCount(0);
  expect(await ownShown(), 'off: a panel per metric of a category panel, titled with its name, its value in the header').toEqual(own.map((o) => ({ ...o, value: true })));
  const alone = await kriShown(page);

  await page.goto('about:blank');
  await app.openStudy(study, withLinks, `#${CHARTS}`);
  expect(await categoryShown(page), 'on by default').toEqual(
    CATEGORY.map((p) => ({ id: p.id, title: p.title, layout: p.layout, ids: p.metrics.map((m) => m.metric), arranged: true, aligned: true, oneCard: true, charts: p.metrics.filter((m) => m.widgets.includes(m.metric)).map((m) => metricOf(m.metric)) })),
  );
  const combined = await kriShown(page);
  expect(combined, 'each metric\'s name, value and n / N, combined').toEqual(alone);
  const inCategory = new Set(CATEGORY.flatMap((p) => p.metrics.map((m) => m.metric)));
  for (const id of STANDARD_KRIS) {
    expect(inCategory.has(id), `${id}: in a category panel`).toBe(true);
    expect(combined[id].name, `${id}: its name`).toBe(entry(id).Metric);
    expect(combined[id].nd, `${id}: its n / N`).toMatch(/^[\d,.]+ \/ [\d,.]+$/);
    expect(String(combined[id].value).length, `${id}: its value before n / N`).toBeGreaterThan(String(combined[id].nd).length);
  }
  const seen = await layout(page);
  expect([seen.unseen, seen.outside], 'every category panel\'s text seen and inside its block').toEqual([[], []]);
  // A stacked panel of KRIs alone, each metric only its flag status, has no rules.
  const kriAlone = (/** @type {typeof CATEGORY[number]} */ p) => p.metrics.every((m) => m.widgets.every((w) => w === m.metric));
  expect(seen.category, 'stacked blocks close together and ruled apart unless the panel holds KRIs alone').toEqual(CATEGORY.map((p) => ({ panel: p.id, blocks: p.metrics.length, stacked: p.layout === 'stacked', close: true, ruled: p.layout !== 'stacked' || !kriAlone(p) })));
  const order = await page.locator('.tiles.cards > .card.panel').evaluateAll((els) => els.map((e) => e.getAttribute('data-panel')));
  expect(order, 'each panel at its place in the configuration').toEqual(DEFAULT_PANELS.map((p) => p.id));
  const links = await page.locator('.card.panel.category > .tile-foot a.report-link').evaluateAll((els) =>
    els.map((a) => [a.closest('.card')?.getAttribute('data-panel'), a.getAttribute('data-report-for'), a.textContent?.trim(), /** @type {HTMLAnchorElement} */ (a).href, a.getAttribute('target')]),
  );
  expect(links, 'each configured metric\'s report link, in its panel\'s footer').toEqual([
    ['protocol-deviations', 'kri0004', 'Important PD ↗', `https://reports.example.org/pd/${study}.html`, '_blank'],
    ['safety', 'kri0002', 'SAE ↗', 'https://reports.example.org/sae.html', '_blank'],
  ]);
  await page.locator(`.card.panel.category [data-detail-metric="${metricOf('kri0003')}"]`).click();
  await expect(page.locator('.detail .detail-title'), 'the second button opens the second metric\'s charts').toHaveText(/Non-Important Protocol Deviation Rate/);

  await page.goto('about:blank');
  await app.openStudy(study, undefined, `#hide=${metricOf('kri0003')}`);
  expect((await categoryShown(page)).map((p) => p.ids), 'kri0003 hidden: kri0004 alone in its panel').toEqual(CATEGORY.map((p) => p.metrics.map((m) => m.metric).filter((id) => id !== 'kri0003')));

  await chooseAdmin(page, 'combine', 'off');
  await expect(page.locator('.card.panel.category'), 'off again').toHaveCount(0);
  expect((await ownShown()).map((o) => o.panel), 'off again: a panel per metric shown').toEqual(own.map((o) => o.panel).filter((id) => !id.endsWith(':kri0003')));
  expect(address(page).get('combine'), 'the address keeps the setting').toBe('off');
});

/**
 * Every contrast failure in the dark theme on both reports, in the states a reader meets.
 * @param {Page} page
 * @param {import('./fixtures/app.js').App} app
 */
async function darkStates(page, app) {
  /** @type {Record<string, string[]>} */
  const found = {};
  const check = async (/** @type {string} */ state, scope = 'body') => {
    found[state] = await contrastFailures(page, scope);
  };
  await app.open('#theme=dark');
  await check('portfolio, Detailed');
  await chooseView(page, 'compact');
  await check('portfolio, Compact');
  await page.locator('.portfolio-table .otile').first().hover();
  await check('portfolio, a tile hover');
  await closeControls(page);
  await page.locator('#header-controls [data-open="filters"]').click();
  await page.locator('#header-controls [data-open="filter:study"]').click();
  await check('portfolio, Filters and the Study choices');
  await closeControls(page);
  await page.locator('#header-controls [data-open="config"]').click();
  await check('portfolio, Config');
  await closeControls(page);
  await page.locator('#header-controls [data-open="admin"]').click();
  await check('portfolio, the Admin panel');
  await closeControls(page);
  await control(page, 'select[data-groupby]').selectOption('phase');
  await chooseView(page, 'custom');
  await check('portfolio, Custom, grouped');
  await chooseAdmin(page, 'cfgpanel', 'side');
  await page.locator('#header-controls [data-open="config"]').click();
  await check('portfolio, Config as a side panel');
  await closeControls(page);

  await app.openStudy(study, undefined, '#theme=dark&deaths=bars&eligibility=bars');
  await check('study report, the panels drawn as bars');
  await page.goto('about:blank');
  await app.openStudy(study, undefined, `#theme=dark&${CHARTS}`);
  await check('study report');
  await page.locator('.card .card-value').first().hover();
  await check('study report, a value hover');
  await page.locator('.tile-foot .notes').first().focus();
  await check('study report, the notes');
  await closeControls(page);
  const kri = /** @type {{ MetricID: string }} */ (catalog.find((m) => m.ID === 'kri0001'));
  await page.locator(`[data-detail-metric="${kri.MetricID}"]`).click();
  /** @type {Array<{ checked: number, failures: string[] }>} */
  const charts = [];
  for (const tab of ['Bar chart', 'Scatter plot', 'Over time']) {
    await page.locator('.detail').getByRole('tab', { name: tab }).click();
    await page.locator('.detail .viz canvas').waitFor();
    await check(`study report, the Charts panel on ${tab}`);
    charts.push(await chartTextFailures(page));
  }
  return { found, charts };
}


test('46.08: by default no card or panel on the study page has a Charts button or a chart panel, in any layout; with Charts on, each metric with a flag-status widget has its button, which opens its charts, and off takes them away again (#46)', async ({ app, page }) => {
  const kris = TRACKER_CARDS.filter((c) => c.kind === 'kri').map((c) => /** @type {{ MetricID: string }} */ (catalog.find((m) => m.ID === c.metric)).MetricID).sort();
  for (const hash of ['', SEPARATE, '#combine=off', '#deaths=stacked&eligibility=bars']) {
    await page.goto('about:blank');
    await app.openStudy(study, undefined, hash);
    await expect(page.locator('[data-detail-metric], .detail'), `${hash || 'default'}: no Charts`).toHaveCount(0);
    await expect(page.locator('.tiles.cards').getByText('Charts', { exact: false }), `${hash || 'default'}: no Charts label`).toHaveCount(0);
  }
  // A drill-in left open in an address doesn't show while Charts is off.
  await chooseAdmin(page, 'charts', 'on');
  await closeControls(page);
  expect(await page.locator('[data-detail-metric]').evaluateAll((els) => els.map((b) => b.getAttribute('data-detail-metric')).sort()), 'on: a button per metric with a flag-status widget').toEqual(kris);
  await page.locator(`[data-detail-metric="${kris[0]}"]`).click();
  await expect(page.locator('.tiles.cards > .detail .viz canvas').first(), 'its charts open').toBeVisible();
  expect(new URL(page.url()).hash, 'the address keeps the setting').toContain('charts=on');
  await chooseAdmin(page, 'charts', 'off');
  await closeControls(page);
  await expect(page.locator('[data-detail-metric], .detail'), 'off again: the button and the open panel go').toHaveCount(0);
});

test('46.05: in the dark theme, on both reports, text has at least 4.5:1 against its surface, borders and bars in the page\'s own colours 3:1, and each open chart\'s axis and legend text 4.5:1 against its surface (#46)', async ({ app, page }) => {
  test.setTimeout(120_000);
  // The measure itself: white text on a white `color()` surface, and on a `color-mix()` of white, fails it.
  await app.open('#theme=dark');
  await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.id = 'contrast-probe';
    probe.innerHTML = '<p style="background: color(srgb 1 1 1); color: color(srgb 1 1 1)">white on white</p><p style="background: color-mix(in srgb, white 50%, white); color: white">mixed white</p>';
    document.body.append(probe);
  });
  expect(await contrastFailures(page, '#contrast-probe'), 'the measure flags white on white').toEqual(['text "white on white" in p: 1.00', 'text "mixed white" in p: 1.00']);
  await page.evaluate(() => document.getElementById('contrast-probe')?.remove());
  const { found, charts } = await darkStates(page, app);
  for (const [state, failures] of Object.entries(found)) expect(failures, state).toEqual([]);
  expect(charts.reduce((n, c) => n + c.checked, 0), 'chart text colours measured').toBeGreaterThan(0);
  for (const c of charts) expect(c.failures).toEqual([]);
});

test('46.06: both reports in the dark theme, for visual comparison with this issue\'s Scope (#46)', async ({ app, page, evidence }) => {
  await app.open('#theme=dark');
  await evidence.shot(page, 'portfolio, Compact');
  await control(page, 'select[data-groupby]').selectOption('phase');
  await chooseView(page, 'custom');
  await evidence.shot(page, 'portfolio, Custom, grouped');
  await page.locator('#header-controls [data-open="config"]').click();
  await evidence.shot(page, 'portfolio, Config open');
  await closeControls(page);
  await app.openStudy(study, undefined, `#theme=dark&${CHARTS}`);
  await evidence.shot(page, 'study report');
  const kri = /** @type {{ MetricID: string }} */ (catalog.find((m) => m.ID === 'kri0001'));
  await page.locator(`[data-detail-metric="${kri.MetricID}"]`).click();
  await page.locator('.detail .viz canvas').waitFor();
  await evidence.shot(page, 'study report, Charts open');
});

/**
 * A metric status anywhere on the page, Config's metric list included: a tag's markup, a status word standing as a
 * label of its own, a status filter chip, or a hover's tag or planned note. A catalog note that mentions a planned
 * metric in a sentence is the data's own text, not a status.
 * @param {Page} page
 */
const statusTraces = (page) =>
  page.evaluate(() => {
    const traces = [...document.querySelectorAll('.pill, [data-status], .status-off, .tip-warn')].map((e) => e.outerHTML.slice(0, 60));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/^(planned|new|released)$/i.test(n.textContent?.trim() ?? '')) traces.push(`a label "${n.textContent?.trim()}"`);
    for (const e of document.querySelectorAll('[data-tip], [title]')) {
      for (const t of [e.getAttribute('data-tip') ?? '', e.getAttribute('title') ?? '']) if (/not yet released|>\s*(planned|new|released)\s*</i.test(t)) traces.push(t.slice(0, 80));
    }
    return traces;
  });

test('46.07: neither report shows a metric status tag, a planned hover, muted planned values or status filter chips, and an address\'s statuses parameter is ignored and removed (#46)', async ({ app, page }) => {
  expect(planned.length, 'planned metrics in the example data').toBeGreaterThan(0);
  await app.open('#statuses=Released');
  expect(new URL(page.url()).hash, 'the statuses parameter is removed').toBe('');
  await chooseView(page, 'compact');
  await expect(page.locator('.portfolio-table .tlab'), 'every metric shown').toHaveCount(shown.length);
  await page.locator('#header-controls [data-open="config"]').click();
  expect(await statusTraces(page), 'Compact, Config open').toEqual([]);
  await closeControls(page);
  for (const view of /** @type {const} */ (['detailed', 'custom'])) {
    await chooseView(page, view);
    await closeControls(page);
    expect(await statusTraces(page), view).toEqual([]);
    // A planned metric's values are the colour of any other's.
    const colours = await page.locator('.portfolio-table tr.total').evaluate((tr, ids) => {
      const head = [...document.querySelectorAll('thead th[data-sort^="Analysis_"]')].map((th) => th.getAttribute('data-sort'));
      const cells = [...tr.querySelectorAll('td[data-tip]:not(.pop)')];
      return [...new Set(cells.map((td, i) => `${ids.includes(head[i] ?? '') ? 'planned' : 'other'} ${getComputedStyle(td).color}`))].map((s) => s.split(' ').slice(1).join(' '));
    }, planned.map((m) => m.MetricID));
    expect(new Set(colours).size, `${view}: planned and other values share one colour`).toBe(1);
  }
  // Back to the defaults, so no view saved in the browser fills a study address that carries none.
  await control(page, '[data-reset]').click();
  // A study report keeps the portfolio's view in its address and back link, without the retired parameter (#47's
  // rewrite of an old View included), and an Admin change there doesn't bring it back.
  const hidden = /** @type {{ MetricID: string }} */ (catalog.find((m) => m.ID === 'kri0005')).MetricID;
  await app.openStudy(study, undefined, `#statuses=Released&hide=${hidden}&theme=dark&view=details&cell=custom`);
  await expect(page.locator('.tiles.cards > .card.panel .panel-part'), 'every card shown but the hidden metric\'s').toHaveCount(DEFAULT_CARDS.filter((c) => c.metric !== 'kri0005').length);
  const kept = `hide=${hidden}&theme=dark&view=custom`;
  expect(new URL(page.url()).hash, 'the study report\'s address').toBe(`#${kept}`);
  expect(await page.locator('#app a.back').getAttribute('href'), 'its back link').toBe(`./portfolio.html#${kept}`);
  await chooseAdmin(page, 'perrow', '3');
  expect(new URL(page.url()).hash, 'after an Admin change').toBe(`#${kept}&perrow=3`);
  expect(await page.locator('#app a.back').getAttribute('href'), 'its back link after an Admin change').toBe(`./portfolio.html#${kept}&perrow=3`);
  await page.goto('about:blank');
  await app.openStudy(study, undefined, '#statuses=Released');
  await expect(page.locator('.tiles.cards > .card.panel .panel-part'), 'every card shown').toHaveCount(DEFAULT_CARDS.length);
  expect(new URL(page.url()).hash, 'the statuses parameter alone, removed').toBe('');
  await page.locator('.card .tile-head .name').first().hover();
  expect(await statusTraces(page), 'the study report').toEqual([]);
});

test('a study report opened at an address with the retired panels parameter removes it and shows the default panels', async ({ app, page }) => {
  await app.openStudy(study, undefined, '#panels=all&perrow=3');
  expect(new URL(page.url()).hash, 'the panels parameter is removed, the rest kept').toBe('#perrow=3');
  const panels = await page.locator('.tiles.cards > .card.panel').evaluateAll((els) =>
    els.map((e) => ({
      id: e.getAttribute('data-panel'),
      title: e.querySelector(':scope > .tile-head .name')?.textContent?.trim(),
      layout: e.getAttribute('data-layout'),
      widgets: [...e.querySelectorAll('.panel-part')].map((p) => p.getAttribute('data-card')),
    })),
  );
  expect(panels).toEqual(DEFAULT_PANELS.map((p) => ({ id: p.id, title: p.title, layout: p.layout, widgets: DEFAULT_CARDS.filter((c) => c.panel === p.id).map((c) => c.id) })));
  await page.goto('about:blank');
  await app.openStudy(study, undefined, '#panels=all');
  expect(new URL(page.url()).hash, 'the panels parameter alone, removed').toBe('');
});
