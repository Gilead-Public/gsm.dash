// @ts-check
// #58: the portfolio's table and the study page's cards, in the light and dark themes, and the Admin panel's Group tint
// and Row stripes. The expected colours are the issue's own, written here rather than read from the code.
import { expect, readData, test } from './fixtures/app.js';
import { chooseAdmin, control } from './fixtures/controls.js';
import { contrastFailures } from './fixtures/contrast.js';
/** @typedef {import('@playwright/test').Page} Page */

const TABLE = '.portfolio-table table.po';
const study = readData('portfolio.json').studies[0].StudyID;
const THEMES = {
  // The header and row colours are #46's defaults; Group tint's are the row colour's 16% wash on the card, the header
  // colour's 16% shade, and, where Row stripes shares a cell, 22% of the row colour over the stripe's.
  light: { hdr: '#012e57', onHdr: '#ffffff', row: '#d6e9ea', onRow: '#101418', rule: '#6f7d77', quiet: '#5f6a65', alt: '#f8fbfc', altHead: '#012749', zebra: '#eef2f0', both: '#e9f0ef', accent: '#1f63b0', ink: '#1b2320', panel: '#ffffff' },
  dark: { hdr: '#2a5a8c', onHdr: '#ffffff', row: '#39505f', onRow: '#eef2f6', rule: '#7c8da1', quiet: '#9aa6b3', alt: '#202934', altHead: '#234c76', zebra: '#232c37', both: '#283440', accent: '#6aaee8', ink: '#eef2f6', panel: '#1b222c' },
};
const rgb = (/** @type {string} */ hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
/** Whether a computed colour, as `rgb()` or `color(srgb …)`, is `hex` to within a step in each channel. @param {string} c @param {string} hex */
const near = (c, hex) => {
  const srgb = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(c);
  const got = srgb ? srgb.slice(1, 4).map((v) => Number(v) * 255) : (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  return [1, 3, 5].every((i, k) => Math.abs(got[k] - parseInt(hex.slice(i, i + 2), 16)) <= 1);
};
/** @param {string} hex */
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (/** @type {string} */ a, /** @type {string} */ b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** A computed colour, as `rgb()` or `color(srgb …)`, in hex. @param {string} c */
const toHex = (c) => {
  const srgb = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(c);
  const channels = srgb ? srgb.slice(1, 4).map((v) => Math.round(Number(v) * 255)) : (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  return `#${channels.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
};

/**
 * Computed styles of every element `selector` matches, with its classes and its row's.
 * @param {Page} page
 * @param {string} selector
 */
const styles = (page, selector) =>
  page.locator(selector).evaluateAll((els) =>
    els.map((el) => {
      const s = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return {
        cls: el.className,
        row: el.closest('tr')?.className ?? '',
        bg: s.backgroundColor,
        ink: s.color,
        weight: Number(s.fontWeight),
        size: parseFloat(s.fontSize),
        top: [parseFloat(s.borderTopWidth), s.borderTopColor],
        bottom: [parseFloat(s.borderBottomWidth), s.borderBottomColor],
        left: [parseFloat(s.borderLeftWidth), s.borderLeftColor],
        x: (box.left + box.right) / 2,
      };
    }),
  );

test('58.01: in both themes the portfolio\'s headings sit on the header colour in the text that reads on it, semibold, the column headings centred, groups are parted by 2px lines, values are bold and percentages quieter, the total row is tinted, bold and ruled, and group rows are grey, bold and ruled above, their studies untinted (#58)', async ({ app, page }) => {
  for (const [theme, c] of Object.entries(THEMES)) {
    for (const grouped of [false, true]) {
      await page.goto('about:blank');
      await app.open(`#view=detailed&theme=${theme}${grouped ? '&group=phase' : ''}`);
      const what = `${theme}, ${grouped ? 'grouped' : 'ungrouped'}`;
      const heads = await styles(page, `${TABLE} thead th`);
      expect(heads.filter((h) => !near(h.bg, c.hdr) || h.ink !== rgb(c.onHdr) || h.weight < 600).map((h) => h.cls), `${what}: headings`).toEqual([]);
      const offCentre = await page.locator(`${TABLE} thead tr.cols th`).evaluateAll((ths) =>
        ths.flatMap((th) => {
          const s = getComputedStyle(th);
          const box = th.getBoundingClientRect();
          const mid = (box.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft) + box.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight)) / 2;
          const label = document.createRange();
          label.setStartBefore(/** @type {Node} */ (th.firstChild));
          label.setEndAfter(th.querySelector('.si') ?? /** @type {Node} */ (th.firstChild));
          const r = label.getBoundingClientRect();
          return Math.abs((r.left + r.right) / 2 - mid) > 1 ? [`${th.textContent}: ${((r.left + r.right) / 2 - mid).toFixed(1)}px`] : [];
        }),
      );
      expect(await page.locator(`${TABLE} thead tr.cols th`).count(), `${what}: column headings`).toBeGreaterThan(5);
      expect(offCentre, `${what}: the column headings beneath the bands centred over their columns`).toEqual([]);
      const lines = await styles(page, `${TABLE} td.gs, ${TABLE} th.gs`);
      expect(lines.length, `${what}: lines between groups`).toBeGreaterThan(10);
      expect(lines.filter((l) => l.left[0] !== 2 || (l.row.includes('study') && l.left[1] !== rgb(c.rule))).length, `${what}: 2px lines between groups, the darker grey's on study rows`).toBe(0);
      const values = await styles(page, `${TABLE} tbody td.metric .cell-main`);
      expect(values.length > 20 && values.every((v) => v.weight >= 600), `${what}: values bold`).toBe(true);
      const pcs = await styles(page, `${TABLE} tbody tr.study td.metric:not(.oh, .ol) .pc`);
      expect(pcs.length > 20 && pcs.every((p) => p.ink === rgb(c.quiet) && p.weight === 400), `${what}: percentages regular in the quieter ink`).toBe(true);
      const total = await styles(page, `${TABLE} tbody tr.total td`);
      expect(total.filter((t) => !near(t.bg, c.row) || t.ink !== rgb(c.onRow) || t.weight < 700 || t.bottom[0] !== 2 || t.bottom[1] !== rgb(c.accent)).map((t) => t.cls), `${what}: the total row`).toEqual([]);
      if (grouped) {
        const buckets = await styles(page, `${TABLE} tbody tr.bucket td`);
        expect(buckets.length, `${what}: group rows`).toBeGreaterThan(3);
        expect(buckets.filter((b) => !near(b.bg, c.row) || b.ink !== rgb(c.onRow) || b.weight < 700 || b.top[0] !== 2 || b.top[1] !== rgb(c.rule)).map((b) => b.cls), `${what}: group rows`).toEqual([]);
        const page_ = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        expect((await styles(page, `${TABLE} tbody tr.study.child td.metric:not(.oh, .ol)`)).every((s) => s.bg === page_), `${what}: a group's studies keep their background`).toBe(true);
      }
    }
    // The other Cell displays: Custom's counts, or its rate alone, bold and a rate with counts quieter; Compact's tiles bold.
    await page.goto('about:blank');
    await app.open(`#view=custom&show=num&show=den&show=rate&theme=${theme}`);
    const counts = await styles(page, `${TABLE} tbody tr.study td.metric .cell-nums`);
    const rates = await styles(page, `${TABLE} tbody tr.study td.metric:not(.oh, .ol) .cell-rate`);
    expect(counts.length > 20 && counts.every((n) => n.weight >= 600), `${theme}, Custom: counts bold`).toBe(true);
    expect(rates.length > 20 && rates.every((r) => r.ink === rgb(c.quiet) && r.weight === 400), `${theme}, Custom: a rate with counts quieter`).toBe(true);
    await page.goto('about:blank');
    await app.open(`#view=custom&show=rate&theme=${theme}`);
    const alone = await styles(page, `${TABLE} tbody tr.study td.metric .cell-rate`);
    expect(alone.length > 20 && alone.every((r) => r.weight >= 600), `${theme}, Custom: a rate alone bold`).toBe(true);
    await page.goto('about:blank');
    await app.open(`#view=compact&theme=${theme}`);
    const tiles = await styles(page, `${TABLE} tbody tr.study .otile`);
    expect(tiles.length > 20 && tiles.every((t) => t.weight >= 600), `${theme}, Compact: tiles bold`).toBe(true);
  }
});

test('58.02: Group tint and Row stripes are off by default; Group tint tints every other metric group\'s columns, headings included, Row stripes every other study row in each run, both together a shade darker, never the total or group rows, and an outlier\'s cell keeps its own tint under both; both survive a reload and a study report\'s links, and Reset turns them off (#58)', async ({ app, page }) => {
  const c = THEMES.light;
  await app.open('#view=detailed&theme=light&group=phase&dout=off');
  /** Every study, total and group row's metric cells, each with whether it lies under every other band. */
  const cells = async () => {
    const bands = await page.locator(`${TABLE} thead tr.band th.bandh:not(.pop)`).evaluateAll((ths) => ths.map((t) => { const b = t.getBoundingClientRect(); return [b.left, b.right]; }));
    const under = (/** @type {number} */ x) => bands.findIndex(([l, r]) => x >= l && x <= r) % 2 === 1;
    return (await styles(page, `${TABLE} tbody tr:not(.distrow) td.metric`)).map((s) => ({ ...s, odd: under(s.x) }));
  };
  const runs = async () => page.locator(`${TABLE} tbody tr:not(.distrow)`).evaluateAll((trs) => {
    let n = 0;
    return trs.map((tr) => (tr.classList.contains('study') ? n++ % 2 === 1 : ((n = 0), null)));
  });
  const shade = async () => {
    const [all, striped] = [await cells(), await runs()];
    const rowsOf = await page.locator(`${TABLE} tbody tr:not(.distrow)`).evaluateAll((trs) => trs.map((tr) => tr.querySelectorAll('td.metric').length));
    /** @type {boolean[]} */
    const stripeOf = rowsOf.flatMap((n, i) => Array(n).fill(striped[i] === true));
    return all.map((s, i) => ({ ...s, stripe: stripeOf[i] }));
  };

  const off = await shade();
  expect(off.filter((s) => s.row.includes('study')).every((s) => s.bg === off.find((x) => x.row.includes('study'))?.bg), 'off: every study row\'s cells one background').toBe(true);
  expect((await styles(page, `${TABLE} thead th`)).every((h) => near(h.bg, c.hdr)), 'off: headings untinted').toBe(true);

  await chooseAdmin(page, 'grouptint', 'on');
  const tint = await shade();
  const base = off.find((s) => s.row.includes('study'))?.bg;
  expect(tint.filter((s) => s.row.includes('study') && !(s.odd ? near(s.bg, c.alt) : s.bg === base)).length, 'Group tint: every other group\'s columns tinted, no other').toBe(0);
  expect(tint.some((s) => s.odd) && tint.some((s) => !s.odd), 'Group tint: both kinds of column').toBe(true);
  expect(tint.filter((s) => (s.row.includes('total') || s.row.includes('bucket')) && !near(s.bg, c.row)).length, 'Group tint: total and group rows untouched').toBe(0);
  const altHeads = await styles(page, `${TABLE} thead th.alt`);
  expect(altHeads.length > 0 && altHeads.every((h) => near(h.bg, c.altHead)), 'Group tint: its headings tinted').toBe(true);

  await chooseAdmin(page, 'grouptint', 'off');
  await chooseAdmin(page, 'stripes', 'on');
  const stripes = await shade();
  expect(stripes.filter((s) => s.row.includes('study') && s.bg !== (s.stripe ? rgb(c.zebra) : base)).length, 'Row stripes: every other study row in each run').toBe(0);
  expect(stripes.some((s) => s.stripe), 'Row stripes: some rows striped').toBe(true);
  expect(stripes.filter((s) => (s.row.includes('total') || s.row.includes('bucket')) && !near(s.bg, c.row)).length, 'Row stripes: total and group rows untouched').toBe(0);

  await chooseAdmin(page, 'grouptint', 'on');
  const both = await shade();
  const fits = (/** @type {{ odd: boolean, stripe: boolean, bg: string }} */ s) => (s.odd && s.stripe ? near(s.bg, c.both) : s.stripe ? s.bg === rgb(c.zebra) : s.odd ? near(s.bg, c.alt) : s.bg === base);
  expect(both.filter((s) => s.row.includes('study') && !fits(s)).length, 'both: the cells they share a shade darker').toBe(0);

  // An outlier's cell keeps its own tint under both (#62).
  await control(page, 'button[data-dout="on"]').click();
  await page.mouse.move(0, 0);
  const outs = await page.locator(`${TABLE} tbody tr.study td:is(.oh, .ol)`).evaluateAll((tds) => {
    const probe = document.body.appendChild(document.createElement('div'));
    const read = (/** @type {string} */ v) => ((probe.style.backgroundColor = `var(${v})`), getComputedStyle(probe).backgroundColor);
    const want = { oh: read('--out-hi-bg'), ol: read('--out-lo-bg') };
    probe.remove();
    return tds.map((td) => ({ bg: getComputedStyle(td).backgroundColor, want: want[td.classList.contains('oh') ? 'oh' : 'ol'], shared: td.classList.contains('alt') || Boolean(td.closest('tr')?.classList.contains('stripe')) }));
  });
  expect(outs.some((o) => o.shared), 'outlier cells under Group tint or Row stripes').toBe(true);
  expect(outs.filter((o) => o.bg !== o.want), 'both: every outlier cell in its own tint').toEqual([]);

  const attrs = () => page.locator(TABLE).evaluate((t) => [t.getAttribute('data-grouptint'), t.getAttribute('data-stripes')]);
  expect(new URL(page.url()).hash, 'in the address').toMatch(/grouptint=on.*stripes=on|stripes=on.*grouptint=on/);
  await page.reload();
  await page.locator('#app > .layout').waitFor();
  expect(await attrs(), 'after a reload').toEqual(['on', 'on']);
  const link = page.locator(`${TABLE} tbody a[data-study="${study}"]`);
  expect(await link.getAttribute('href'), 'the study link').toMatch(/grouptint=on/);
  await link.click();
  await page.locator('#app > .study-page').waitFor();
  expect(await page.locator('#app .back').getAttribute('href'), 'the study report\'s back link').toMatch(/stripes=on/);
  await page.locator('#app .back').click();
  await page.locator('#app > .layout').waitFor();
  expect(await attrs(), 'back from a study report').toEqual(['on', 'on']);
  await control(page, '[data-reset]').click();
  expect(await attrs(), 'Reset').toEqual(['off', 'off']);
});

test('58.02: in the dark theme too, Group tint\'s headings are a shade further from their text: a darker navy under the white text (#58)', async ({ app, page }) => {
  const c = THEMES.dark;
  await app.open('#view=detailed&theme=dark&grouptint=on');
  const alt = await styles(page, `${TABLE} thead th.alt`);
  const plain = await styles(page, `${TABLE} thead tr.band th.bandh:not(.alt)`);
  expect(alt.length > 0 && alt.every((h) => near(h.bg, c.altHead)), 'tinted headings').toBe(true);
  expect(plain.length > 0 && plain.every((h) => near(h.bg, c.hdr)), 'the others').toBe(true);
});

/**
 * The study page's cards as 58.03 measures them, from the grid. What follows a head is its next part that isn't hidden,
 * measured to its section's heading. A card of KRIs alone is a combined card whose parts are all KRIs' (#32): it shows
 * its metrics' heads only.
 * @param {Element} grid
 */
const cardsSeen = (grid) => {
  const gap = (/** @type {Element} */ a, /** @type {Element | null | undefined} */ b) => (b ? Math.round(b.getBoundingClientRect().top - a.getBoundingClientRect().bottom) : null);
  const next = (/** @type {Element | null} */ n) => {
    while (n?.hasAttribute('hidden')) n = n.nextElementSibling;
    return n ? (n.querySelector('.sec-head') ?? n) : null;
  };
  const cards = [...grid.querySelectorAll(':scope > .card')];
  const kriOnly = (/** @type {Element | null} */ card) => {
    const parts = card ? [...card.querySelectorAll('.panel-part')] : [];
    return !!card?.classList.contains('category') && parts.length > 0 && parts.every((p) => p.classList.contains('kri'));
  };
  // A combined card's first heads: the first row of heads in its body, one stacked or a row side by side.
  const joined = (/** @type {Element} */ card) => {
    const heads = [...card.querySelectorAll(':scope > .tile-body > .panel-block > .part-head')];
    const top = Math.min(...heads.map((h) => h.getBoundingClientRect().top));
    return heads.filter((h) => Math.abs(h.getBoundingClientRect().top - top) <= 1);
  };
  // What a card's first heads sit below: its eyebrow inside the card, or the card's top inside its border.
  const above = (/** @type {Element} */ card) => {
    const head = /** @type {Element} */ (card.querySelector(':scope > .tile-head'));
    if (card.classList.contains('category') && getComputedStyle(head).position !== 'absolute') return head.getBoundingClientRect().bottom;
    return card.getBoundingClientRect().top + parseFloat(getComputedStyle(card).borderTopWidth);
  };
  // A head's place in its card: its distance below what it sits under, and the room between it and the card's sides.
  const placed = (/** @type {Element} */ card, /** @type {Element} */ h) => {
    const c = card.getBoundingClientRect();
    const cs = getComputedStyle(card);
    const r = h.getBoundingClientRect();
    return [Math.round(r.top - above(card)), Math.round(r.left - c.left - parseFloat(cs.borderLeftWidth)), Math.round(c.right - parseFloat(cs.borderRightWidth) - r.right)];
  };
  const blocks = [...grid.querySelectorAll('.panel-block')];
  // A card's first row holds a head per column its metrics are laid out in, as many as it has metrics.
  const columns = (/** @type {Element} */ card) => {
    const parts = /** @type {Element} */ (card.querySelector(':scope > .tile-body'));
    const s = getComputedStyle(parts);
    const across = s.display === 'grid' ? s.gridTemplateColumns.split(' ').length : 1;
    return Math.min(across, card.querySelectorAll(':scope > .tile-body > .panel-block').length);
  };
  const titles = [...grid.querySelectorAll('.sec-head')];
  const wide = [...grid.querySelectorAll('.panel.wide.category > .panel-parts')].filter((p) => getComputedStyle(p).display === 'grid');
  const stacked = [...grid.querySelectorAll('.panel:not(.wide) > .panel-parts > .panel-block + .panel-block')].filter((b) => !kriOnly(b.closest('.card')));
  return {
    // A one-metric card's header and every head in a combined card: its colour, corner, name, and its first heads' place.
    heads: cards.flatMap((card) => {
      const one = !card.classList.contains('category');
      const own = one ? [/** @type {Element} */ (card.querySelector(':scope > .tile-head'))] : [...card.querySelectorAll(':scope > .tile-body > .panel-block > .part-head')];
      const firsts = one ? own : joined(card);
      return own.map((t) => {
        const n = getComputedStyle(/** @type {Element} */ (t.querySelector('.name')));
        const s = getComputedStyle(t);
        return { one, first: firsts.includes(t), bg: s.backgroundColor, radius: parseFloat(s.borderTopLeftRadius), size: parseFloat(n.fontSize), weight: Number(n.fontWeight), place: placed(card, t) };
      });
    }),
    brows: cards.filter((card) => card.classList.contains('category')).map((card) => {
      const brow = /** @type {Element} */ (card.querySelector(':scope > .tile-head .name'));
      const b = brow.getBoundingClientRect();
      return [getComputedStyle(brow).textTransform, b.top >= card.getBoundingClientRect().top, joined(card).every((h) => h.getBoundingClientRect().top >= b.bottom), columns(card) === joined(card).length];
    }),
    bodyGaps: cards.filter((card) => !card.classList.contains('category')).map((card) => gap(/** @type {Element} */ (card.querySelector(':scope > .tile-head')), next(card.querySelector(':scope > .tile-body')?.firstElementChild ?? null))),
    names: blocks.map((b) => { const n = getComputedStyle(/** @type {Element} */ (b.querySelector(':scope > .part-head .name'))); return [parseFloat(n.fontSize), Number(n.fontWeight)]; }),
    below: blocks.filter((b) => !kriOnly(b.closest('.card'))).map((b) => { const head = /** @type {Element} */ (b.querySelector(':scope > .part-head')); return gap(head, next(head.nextElementSibling)); }),
    titles: titles.map((t) => { const s = getComputedStyle(t); const h = getComputedStyle(/** @type {Element} */ (t.querySelector('.sub-h'))); return [h.color, Number(h.fontWeight), parseFloat(s.borderBottomWidth), gap(t, t.nextElementSibling)]; }),
    partGaps: [...grid.querySelectorAll('.panel > .tile-body.panel-parts')].filter((p) => !kriOnly(p.parentElement)).map((p) => getComputedStyle(p).rowGap),
    stacked: stacked.map((b) => { const s = getComputedStyle(b); return [parseFloat(s.borderTopWidth), s.borderTopColor]; }),
    wide: wide.map((p) => {
      const [a, b] = [...p.querySelectorAll(':scope > .panel-block')];
      const sb = getComputedStyle(b);
      const heights = [a, b].map((x) => Math.round(/** @type {Element} */ (x.querySelector(':scope > .part-head')).getBoundingClientRect().height));
      return [Math.round(b.getBoundingClientRect().left - a.getBoundingClientRect().right), parseFloat(sb.borderLeftWidth) + parseFloat(sb.borderTopWidth), getComputedStyle(b, '::before').content, heights[0] === heights[1]];
    }),
    // In a card of KRIs alone: the parts drawn, each later metric's rule, and each row of heads' distance below the
    // row above it.
    kri: cards.filter(kriOnly).map((card) => {
      const blocks = [...card.querySelectorAll(':scope > .tile-body > .panel-block')];
      const heads = blocks.map((b) => /** @type {Element} */ (b.querySelector(':scope > .part-head')).getBoundingClientRect());
      return {
        panel: card.getAttribute('data-panel'),
        drawn: [...card.querySelectorAll('.panel-part')].filter((p) => p.getClientRects().length).length,
        rules: blocks.slice(1).map((b) => parseFloat(getComputedStyle(b).borderTopWidth)),
        gaps: heads.flatMap((h) => {
          const above = heads.filter((a) => a.bottom <= h.top + 1);
          return above.length ? [Math.round(h.top - Math.max(...above.map((a) => a.bottom)))] : [];
        }),
      };
    }),
  };
};
// Protocol deviations stacked and Safety, a card of KRIs alone, Side by side.
const RESHAPED = {
  document: (/** @type {any} */ doc) => {
    for (const p of doc.panels) if (p.id === 'protocol-deviations' || p.id === 'safety') p.layout = p.id === 'safety' ? 'wide' : 'stacked';
  },
};

test('58.03: in both themes every metric\'s head in a study card is a block of the header colour inside the card, rounded, with the card\'s padding beside it and 8px below its top or eyebrow, none joining its top edge; a one-metric card\'s title 16px bold with 13px to its first section; a combined card\'s title, In the band, a small capitalised eyebrow above its heads, each name 15px bold with its first section 20px below; heads side by side one height; section titles, rules and spacing as set; a card of KRIs alone\'s heads 8px apart (#58)', async ({ app, page }) => {
  for (const [theme, c] of Object.entries(THEMES)) {
    await page.goto('about:blank');
    // In the band, where a combined card's first metrics' heads join its header (#46's Eyebrow, Above the card by default).
    await app.openStudy(study, undefined, `#theme=${theme}&eyebrow=band`);
    const byDefault = await page.locator('.tiles.cards').evaluate(cardsSeen);
    // A narrow grid stacks a Side by side panel's metrics: they're parted as stacked metrics.
    await page.setViewportSize({ width: 600, height: 900 });
    const narrow = await page.locator('.tiles.cards').evaluate((grid) =>
      [...grid.querySelectorAll('.panel.wide.category > .panel-parts > .panel-block + .panel-block')].map((b) => {
        const s = getComputedStyle(b);
        const prev = /** @type {Element} */ (b.previousElementSibling).getBoundingClientRect();
        return [parseFloat(s.borderTopWidth), s.borderTopColor, Math.round(b.getBoundingClientRect().top - prev.bottom), parseFloat(s.paddingTop)];
      }),
    );
    expect(narrow.length > 0 && narrow.every(([w, color, gap, pad]) => w === 1 && color === rgb(c.rule) && gap === 28 && pad === 16), `${theme}, one per row: a Side by side panel's metrics parted as stacked`).toBe(true);
    const narrowHeads = (await page.locator('.tiles.cards').evaluate(cardsSeen)).heads.filter((h) => h.first);
    expect(narrowHeads.length >= 8 && narrowHeads.every((h) => h.place[0] === 8), `${theme}, one per row: every card's first heads 8px below its top or eyebrow, none joining it (${narrowHeads.map((h) => h.place[0]).join(', ')})`).toBe(true);

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('about:blank');
    await app.openReport(study, RESHAPED, `#theme=${theme}&eyebrow=band`);
    await page.locator('#app > .study-page .cards > *').first().waitFor();
    const reshaped = await page.locator('.tiles.cards').evaluate(cardsSeen);
    await page.setViewportSize({ width: 600, height: 900 });
    const reshapedNarrow = await page.locator('.tiles.cards').evaluate(cardsSeen);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.unrouteAll({ behavior: 'ignoreErrors' });

    const seen = /** @type {typeof byDefault} */ (Object.fromEntries(Object.keys(byDefault).map((k) => [k, [.../** @type {any} */ (byDefault)[k], .../** @type {any} */ (reshaped)[k]]])));
    expect(seen.heads.length > 8 && seen.heads.every((h) => near(h.bg, c.hdr) && h.radius >= 4 && h.place[1] > 0 && h.place[2] > 0), `${theme}: every metric's head a rounded block of the header colour inside its card`).toBe(true);
    expect(seen.heads.filter((h) => h.first).every((h) => h.place[0] === 8), `${theme}: each card's first heads 8px below its top or eyebrow, none joining it`).toBe(true);
    expect(seen.heads.filter((h) => h.one).length > 3 && seen.heads.filter((h) => h.one).every((h) => h.size === 16 && h.weight >= 700), `${theme}: a one-metric card's title 16px bold`).toBe(true);
    expect(seen.heads.filter((h) => !h.one).every((h) => h.size === 15 && h.weight >= 700), `${theme}: every head in a combined card, its first ones included, 15px bold`).toBe(true);
    expect(seen.brows.length > 1 && seen.brows.every(([caps, inside, over, row]) => caps === 'uppercase' && inside && over && row), `${theme}: a combined card's title an eyebrow inside the card, above its first metrics' heads, one or a row`).toBe(true);
    expect(seen.bodyGaps.every((g) => g === 13), `${theme}: 13px from a one-metric card's header to its first section`).toBe(true);
    expect(seen.names.length > 3 && seen.names.every(([size, weight]) => size === 15 && weight >= 700), `${theme}: metric names in cards of several`).toBe(true);
    expect(seen.below.length > 0 && seen.below.every((g) => g === 20), `${theme}: each metric's first section 20px below its head`).toBe(true);
    expect(seen.titles.length > 5 && seen.titles.every(([ink, weight, rule, gap]) => ink === rgb(c.ink) && Number(weight) >= 700 && rule === 1 && Number(gap) >= 8), `${theme}: section titles`).toBe(true);
    expect(seen.partGaps.length > 5 && seen.partGaps.every((g) => g === '22px'), `${theme}: 22px between a card's parts, Side by side panels included`).toBe(true);
    expect(seen.stacked.length > 0 && seen.stacked.every(([w, color]) => w === 1 && color === rgb(c.rule)), `${theme}: stacked metrics parted by a 1px rule`).toBe(true);
    expect(seen.wide.length > 1 && seen.wide.every(([space, border, before, level]) => space === 40 && border === 0 && (before === 'none' || before === 'normal') && level), `${theme}: side-by-side metrics 40px apart, no rule, heads one height`).toBe(true);
    // Stacked and Side by side, and stacked in a narrow card.
    const kri = [...seen.kri, ...reshapedNarrow.kri];
    expect(kri.length, `${theme}: cards of KRIs alone`).toBe(6);
    for (const k of kri) {
      expect(k.drawn, `${theme}, ${k.panel}: no part drawn`).toBe(0);
      expect(k.rules.every((w) => w === 0), `${theme}, ${k.panel}: no rule between metrics`).toBe(true);
      expect(k.gaps.length > 0 && k.gaps.every((g) => Math.abs(g - 8) <= 1), `${theme}, ${k.panel}: heads 8px apart, ${k.gaps}`).toBe(true);
    }
  }
});

test('58.04: in the light and dark themes, ungrouped and grouped, with Group tint and Row stripes off and on, every text in the portfolio\'s table and the study page\'s cards has at least 4.5:1, and the lines between groups 3:1 against the table\'s body (#58)', async ({ app, page }) => {
  for (const theme of ['light', 'dark']) {
    for (const view of ['view=detailed', 'view=custom']) {
      for (const options of ['', '&grouptint=on&stripes=on']) {
        for (const group of ['', '&group=phase']) {
          await page.goto('about:blank');
          await app.open(`#${view}&theme=${theme}${group}${options}`);
          const what = `${theme}, ${view}${group ? ', grouped' : ''}${options ? ', tint and stripes' : ''}`;
          expect(await contrastFailures(page, '.portfolio-table'), `${what}: text`).toEqual([]);
          // Each line between groups against the surfaces either side of it.
          const touching = await page.locator(`${TABLE} :is(td, th).gs`).evaluateAll((cells) =>
            cells.flatMap((cell) => {
              const line = getComputedStyle(cell).borderLeftColor;
              const surface = (/** @type {Element | null} */ e) => {
                for (; e; e = e.parentElement) {
                  const bg = getComputedStyle(e).backgroundColor;
                  if (bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
                }
                return getComputedStyle(document.body).backgroundColor;
              };
              return [cell, cell.previousElementSibling].filter((e) => e != null).map((e) => [line, surface(e)]);
            }),
          );
          const low = [...new Set(touching.filter(([line, bg]) => ratio(toHex(line), toHex(bg)) < 3).map(([line, bg]) => `${line} on ${bg}`))];
          expect(touching.length, `${what}: lines measured`).toBeGreaterThan(20);
          expect(low, `${what}: lines between groups at 3:1 against what they touch`).toEqual([]);
        }
      }
    }
    await page.goto('about:blank');
    await app.openStudy(study, undefined, `#theme=${theme}`);
    // Text only: the cards' borders and bars are #46's, at 3:1 in the dark theme.
    expect((await contrastFailures(page, '.tiles.cards')).filter((f) => f.startsWith('text ')), `${theme}: the study page's cards`).toEqual([]);
  }
});

test('58.05: the portfolio, ungrouped and grouped, with Group tint and Row stripes off and on, and the study page, in the light and dark themes, for visual comparison with this issue\'s Scope (#58)', async ({ app, page, evidence }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const theme of ['light', 'dark']) {
    for (const [options, named] of [['', 'options off'], ['&grouptint=on&stripes=on', 'Group tint and Row stripes on']]) {
      for (const [group, grouping] of [['', 'ungrouped'], ['&group=phase', 'grouped by phase']]) {
        await page.goto('about:blank');
        await app.open(`#view=detailed&theme=${theme}${group}${options}`);
        await evidence.shot(page, `Portfolio, ${theme}, ${grouping}, ${named}`);
      }
    }
    await page.goto('about:blank');
    await app.openStudy(study, undefined, `#theme=${theme}`);
    await evidence.shot(page, `Study page, ${theme}`);
  }
});
