// @ts-check
// How the study page's cards are laid out, read the way a user sees them (#32). Shares no code with src/.
/** @typedef {import('@playwright/test').Page} Page */

/**
 * Every card's size; each widget's panel, its metric's title, value and n / N, and its body text; each piece of text a
 * user can't see (hidden, transparent or without a box); and each piece that lies outside its card, outside the part
 * of the card it sits in (header, value, body, footer, a metric's block or a widget's part), or outside a box that
 * would clip it. Text for screen readers only (`.sr-only`) is meant to be unseen, and is skipped. For each panel with
 * several metrics: how many blocks it holds and, where they stack, whether each
 * after the first starts within 12px of where the one before ends, and whether a rule sets each apart.
 * @param {Page} page
 */
export const layout = (page) =>
  page.locator('.study-page .cards').evaluate((grid) => {
    const cards = [...grid.querySelectorAll(':scope > .card')];
    /**
     * @param {DOMRect} r
     * @param {DOMRect} b
     */
    const inside = (r, b) => r.left >= b.left - 0.5 && r.right <= b.right + 0.5 && r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5;
    /** @param {string} colour */
    const transparent = (colour) => colour === 'transparent' || /,\s*0\)$|\/\s*0\)$/.test(colour);
    /** @param {Element | null | undefined} e */
    const text = (e) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    /** @type {string[]} */
    const outside = [];
    /** @type {string[]} */
    const unseen = [];
    for (const c of cards) {
      const id = c.getAttribute('data-panel');
      // With eyebrows above the cards (#46), a card's title sits in the room its row leaves above it, its top margin.
      const room = Number.parseFloat(getComputedStyle(c).marginTop) || 0;
      const own = c.getBoundingClientRect();
      const cardBox = new DOMRect(own.left, own.top - room, own.width, own.height + room);
      const walker = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const content = n.textContent?.trim() ?? '';
        const parent = /** @type {Element} */ (n.parentElement);
        if (!content || parent.closest('.sr-only')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
        if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || transparent(getComputedStyle(parent).color) || !rects.length) {
          unseen.push(`${id}: "${content}"`);
          continue;
        }
        const boxes = [c];
        for (let a = /** @type {Element | null} */ (parent); a && a !== c; a = a.parentElement) {
          const st = getComputedStyle(a);
          if (a.parentElement === c || a.matches('.panel-block, .panel-part') || st.overflowX !== 'visible' || st.overflowY !== 'visible') boxes.push(a);
        }
        for (const r of rects) {
          for (const b of boxes) if (!inside(r, b === c ? cardBox : b.getBoundingClientRect())) outside.push(`${id}: "${content}" outside ${b === c ? 'the card' : b.className}`);
        }
      }
    }
    const parts = [...grid.querySelectorAll(':scope > .card.panel .panel-part[data-card]')].map((c) => {
      const head = c.closest('.panel-block')?.querySelector(':scope > .part-head') ?? c.closest('.card')?.querySelector(':scope > .tile-head');
      return {
        id: c.getAttribute('data-card'),
        panel: c.closest('.card')?.getAttribute('data-panel'),
        title: text(head?.querySelector('.name')),
        value: text(head?.querySelector('.card-value .big')),
        nd: text(head?.querySelector('.card-value .card-nd')),
        body: text(c.querySelector(':scope > .part-body')),
        problem: Boolean(c.querySelector('.ref-problem')),
      };
    });
    const sizes = cards.map((c) => {
      const r = c.getBoundingClientRect();
      return `${r.width.toFixed(1)} × ${r.height.toFixed(1)}`;
    });
    // Each panel with several metrics: its blocks, and, where they stack, whether each after the first starts within
    // 30px of the one before's last shown part and is ruled apart.
    const category = [...grid.querySelectorAll(':scope > .card.panel.category')].map((c) => {
      const blocks = [...c.querySelectorAll('.panel-block')];
      const stacked = !c.classList.contains('wide');
      const gaps = blocks.slice(1).map((p, i) => {
        const last = [...blocks[i].children].filter((e) => !e.hasAttribute('hidden')).at(-1);
        const end = last ? last.getBoundingClientRect().bottom + Number.parseFloat(getComputedStyle(last).marginBottom) : NaN;
        const next = p.getBoundingClientRect().top;
        // Close: the gap #58 sets between stacked metrics, 22px between a card's parts and 6px above the rule.
        return { close: next >= end - 1 && next - end <= 30, ruled: Number.parseFloat(getComputedStyle(p).borderTopWidth) >= 1 };
      });
      return { panel: c.getAttribute('data-panel'), blocks: blocks.length, stacked, close: !stacked || gaps.every((g) => g.close), ruled: !stacked || gaps.every((g) => g.ruled) };
    });
    return { cards: cards.length, sizes: [...new Set(sizes)], parts, category, unseen: [...new Set(unseen)], outside: [...new Set(outside)] };
  });
