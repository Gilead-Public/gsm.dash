// @ts-check
// The study page's panels, resolved against the catalog: each configured widget as a card that shows what it can, or
// why it can't (#12), and the cards arranged into the grid's panels.
import { breakdownKeys, distributionConfig } from '../config/distributions.js';
import { kriSettings } from './kri-groups.js';
import { levelProblem, panelCards, panelKeys, repeatedIds, widgetOptions } from './panel-widgets.js';
import { NOT_AVAILABLE } from '../util/format.js';
import { tableProblem, tableSections } from '../data/summary-table.js';
import { resolveView, warnOnce } from './references.js';

/** @typedef {import('../config/panels.js').PanelSpec} PanelSpec */
/** @typedef {Record<string, import('../config/distributions.js').BreakdownConfig>} Breakdowns */
/** @typedef {import('./panel-widgets.js').CardSpec} CardSpec */
/** @typedef {import('./references.js').Problem} Problem */
/** @typedef {{ spec: CardSpec, title: string, metric: any, def: any, config: Record<string, unknown> | undefined, problem: Problem | null, kri: boolean, hidden: boolean }} Card */

const byId = (/** @type {any[]} */ list, /** @type {string} */ id) => list.find((m) => m.ID === id || m.MetricID === id);

/**
 * The sections a card names that its metric's breakdown options lack.
 * @param {CardSpec} spec
 * @param {any} metric
 * @param {Breakdowns} breakdowns
 * @param {any[]} catalog
 */
function unknownSections(spec, metric, breakdowns, catalog) {
  const known = Object.keys(distributionConfig(metric, breakdowns, widgetOptions(metric, 'distribution-bar') ?? {}, catalog)?.sections ?? {});
  const named = spec.table ? tableSections(spec.table) : spec.section ? [spec.section] : [];
  return named.filter((k) => !known.includes(k));
}

/**
 * Each card in order, with its metric and either the widget to render or the problem to show in its place. A card
 * whose metric the portfolio hides (#27) is left out; one whose metric is unknown or inactive shows why. A metric set
 * to start hidden (#32) marks every one of its cards `hidden`. A breakdown or table takes its metric's options from
 * `breakdowns`, and shows why when the metric has an entry under both its names (#12). A subject-level metric shows by
 * its breakdowns alone, and without rows they read "Not available" (#72).
 * @param {{ metrics: any[], inactive: any[], visible: any[], panels: PanelSpec[], breakdowns: Breakdowns }} input
 * @returns {Card[]}
 */
export function studyCards({ metrics, inactive, visible, panels, breakdowns }) {
  const shown = new Set(visible.map((m) => m.MetricID));
  /** @type {Card[]} */
  const out = [];
  const catalog = [...metrics, ...inactive];
  const repeated = new Set(repeatedIds(panels, catalog));
  for (const spec of panelCards(panels, catalog)) {
    const metric = byId(metrics, spec.metric) ?? null;
    const title = spec.title ?? metric?.Metric ?? spec.label ?? spec.metric;
    const kri = spec.widget === 'kri-summary';
    /** @type {Card} */
    const card = { spec, title, metric, def: null, config: undefined, problem: null, kri, hidden: false };
    const reference = `Metric "${spec.metric}" for the card "${title}"`;
    if (!metric) {
      card.problem = { reference, reason: byId(inactive, spec.metric) ? 'it is inactive' : 'it is not in the metric catalog' };
      warnOnce(card.problem);
      out.push(card);
      continue;
    }
    const level = levelProblem(metric, spec.type);
    if (level) {
      card.problem = { reference, reason: `it is ${level}` };
      warnOnce(card.problem);
      out.push(card);
      continue;
    }
    if (!shown.has(metric.MetricID)) continue;
    card.hidden = kriSettings(metric).hidden;
    if (!spec.widget || repeated.has(spec.id)) {
      card.problem = {
        reference: `Widget "${spec.id}" for the card "${title}"`,
        reason: spec.widget ? 'its id is used more than once in the panel configuration' : `widgets of type "${spec.type}" are not available yet`,
      };
      warnOnce(card.problem);
      out.push(card);
      continue;
    }
    const { widget } = spec;
    const own = /** @type {any} */ (widgetOptions(metric, widget));
    const twice = ['distribution', 'table'].includes(spec.type) ? breakdownKeys(breakdowns, metric, catalog) : [];
    if (twice.length > 1) {
      card.problem = {
        reference: `Breakdowns of ${metric.Abbreviation} (${metric.MetricID}) for the card "${title}"`,
        reason: `they are configured twice, as ${twice.map((k) => `"${k}"`).join(' and ')}`,
      };
      warnOnce(card.problem);
      out.push(card);
      continue;
    }
    if (spec.table) card.config = { ...own, title, table: spec.table };
    else if (spec.section) card.config = { ...distributionConfig(metric, breakdowns, own ?? {}, catalog), only: [spec.section], ...(spec.exclude && { exclude: spec.exclude }), ...(metric.GroupLevel === 'Subject' && { empty: NOT_AVAILABLE }) };
    else if (spec.type === 'time-series') card.config = { ...own, title };
    else card.config = own;
    const view = resolveView(widget, metric, card.config);
    const missing = view.def && !kri ? unknownSections(spec, metric, breakdowns, catalog) : [];
    const misshapen = spec.table && view.def ? tableProblem(spec.table) : null;
    if (view.problem) card.problem = view.problem;
    else if (misshapen) {
      card.problem = { reference: `Widget "${spec.id}" for the card "${title}"`, reason: misshapen };
      warnOnce(card.problem);
    } else if (missing.length) {
      card.problem = {
        reference: `Breakdown ${missing.map((k) => `"${k}"`).join(', ')} for the card "${title}"`,
        reason: `${metric.Abbreviation} (${metric.MetricID}) has no such breakdown configured`,
      };
      warnOnce(card.problem);
    } else card.def = view.def;
    out.push(card);
  }
  return out;
}

/**
 * The cards without the breakdowns the panels mark hidden, in any panel: the Admin panel's Optional breakdowns,
 * Hidden (#46, #52).
 * @param {Card[]} cards
 */
export const withoutOptional = (cards) => cards.filter((c) => !c.spec.optional);

/** @typedef {{ key: string, place: string, label: string | null, header: import('../config/panels.js').HeaderShare | null, metric: any, cards: Card[] }} Block */
/** @typedef {{ id: string, panel: string, title: string, panelTitle: string, split: boolean, layout: string, wide: boolean, bars: boolean, category: boolean, blocks: Block[] }} Item */

/**
 * The grid's panels in page order (#10, #32). A panel shows the blocks of its metrics that have a card on the page,
 * and is left out when none has. A panel configured with several metrics keeps each block's heading even when one
 * is left. The Admin panel may override a panel's layout (#46): Bars draws its marked breakdowns
 * as one bar each, and Separate gives every widget a panel of its own. With combining off, each metric of a panel
 * with several gets its own panel. Every item names the configured panel it comes from by its key (`panelKeys`), and
 * carries that panel's title, which a panel split apart (`split`) doesn't show as its own.
 * @param {Card[]} cards
 * @param {PanelSpec[]} panels
 * @param {{ layouts?: Record<string, string | undefined>, combine?: boolean }} [options] `layouts` by panel id.
 * @returns {Item[]}
 */
export function arrangePanels(cards, panels, { layouts = {}, combine = true } = {}) {
  /** @type {Item[]} */
  const items = [];
  const keys = panelKeys(panels);
  for (const [pi, p] of panels.entries()) {
    const panel = keys[pi];
    const alone = (/** @type {string} */ id, /** @type {string} */ title, /** @type {Block} */ block) => items.push({ id, panel, title, panelTitle: p.title, split: true, layout: 'stacked', wide: false, bars: false, category: false, blocks: [{ ...block, label: null }] });
    /** @type {Block[]} */
    const blocks = p.metrics
      .map((m, mi) => {
        const own = cards.filter((c) => c.spec.place === `${pi}:${mi}`);
        return { key: m.metric, place: `${pi}:${mi}`, label: m.label ?? null, header: m.header ?? null, metric: own.find((c) => c.metric)?.metric ?? null, cards: own };
      })
      .filter((b) => b.cards.length);
    if (!blocks.length) continue;
    const layout = (Object.hasOwn(layouts, p.id) ? layouts[p.id] : undefined) ?? p.layout ?? 'stacked';
    if (layout === 'separate') for (const b of blocks) for (const c of b.cards) alone(c.spec.id, c.title, { ...b, cards: [c] });
    else if (!combine && p.metrics.length > 1) for (const b of blocks) alone(`${p.id}:${b.key}`, b.metric?.Metric ?? b.label ?? b.key, b);
    else items.push({ id: p.id, panel, title: p.title, panelTitle: p.title, split: false, layout, wide: layout === 'wide', bars: layout === 'bars', category: p.metrics.length > 1, blocks });
  }
  return items;
}
