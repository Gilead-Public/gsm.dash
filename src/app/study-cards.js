// @ts-check
// The study page's panels, resolved against the catalog: each configured widget as a card that shows what it can, or
// why it can't (#12), and the cards arranged into the grid's panels.
import { DEFAULT_PANELS } from '../config/panels.js';
import { distributionConfig } from '../config/distributions.js';
import { kriSettings } from './kri-groups.js';
import { resolveView, warnOnce } from './references.js';

/** @typedef {import('../config/panels.js').PanelSpec} PanelSpec */
/** @typedef {{ id: string, widget: string, metric: string, panel: string, title?: string, section?: string, exclude?: string[], bar?: boolean }} CardSpec */
/** @typedef {import('./references.js').Problem} Problem */
/** @typedef {{ spec: CardSpec, title: string, metric: any, def: any, config: Record<string, unknown> | undefined, problem: Problem | null, kri: boolean, hidden: boolean }} Card */

const WIDGETS = { 'flag-status': 'kri-summary', distribution: 'distribution-bar' };

const byId = (/** @type {any[]} */ list, /** @type {string} */ id) => list.find((m) => m.ID === id || m.MetricID === id);

/**
 * Every widget the panels list, in page order, as a card: a flag-status widget takes its metric's id.
 * @param {PanelSpec[]} panels
 * @returns {CardSpec[]}
 */
export const panelCards = (panels) =>
  panels.flatMap((p) =>
    p.metrics.flatMap((m) =>
      m.widgets.map((w) =>
        w.type === 'flag-status'
          ? { id: m.metric, widget: WIDGETS[w.type], metric: m.metric, panel: p.id }
          : { id: w.id, widget: WIDGETS[w.type], metric: m.metric, panel: p.id, title: w.title, section: w.section, ...(w.exclude && { exclude: w.exclude }), ...(w.bar && { bar: true }) },
      ),
    ),
  );

/**
 * The section a card names that its metric's breakdown configuration lacks.
 * @param {CardSpec} spec
 * @param {any} metric
 */
function unknownSections(spec, metric) {
  const known = Object.keys(distributionConfig(metric, metric.WidgetConfigs?.[spec.widget] ?? {})?.sections ?? {});
  return spec.section && !known.includes(spec.section) ? [spec.section] : [];
}

/**
 * Each card in order, with its metric and either the widget to render or the problem to show in its place. A card
 * whose metric the portfolio hides (#27) is left out; one whose metric is unknown or inactive shows why. A metric set
 * to start hidden (#32) marks every one of its cards `hidden`.
 * @param {{ metrics: any[], inactive: any[], visible: any[], panels?: PanelSpec[] }} input
 * @returns {Card[]}
 */
export function studyCards({ metrics, inactive, visible, panels = DEFAULT_PANELS }) {
  const shown = new Set(visible.map((m) => m.MetricID));
  /** @type {Card[]} */
  const out = [];
  for (const spec of panelCards(panels)) {
    const metric = byId(metrics, spec.metric) ?? null;
    const title = spec.title ?? metric?.Metric ?? spec.metric;
    const kri = spec.widget === 'kri-summary';
    const card = { spec, title, metric, def: null, config: undefined, problem: /** @type {Problem | null} */ (null), kri, hidden: false };
    const reference = `Metric "${spec.metric}" for the card "${title}"`;
    if (!metric) {
      card.problem = { reference, reason: byId(inactive, spec.metric) ? 'it is inactive' : 'it is not in the metric catalog' };
      warnOnce(card.problem);
      out.push(card);
      continue;
    }
    if (metric.GroupLevel !== 'Site') {
      card.problem = { reference, reason: `it is a ${metric.GroupLevel ?? 'non-site'}-level metric, and the study page shows site-level metrics only` };
      warnOnce(card.problem);
      out.push(card);
      continue;
    }
    if (!shown.has(metric.MetricID)) continue;
    const own = metric.WidgetConfigs?.[spec.widget] ?? (spec.widget === metric.Widget ? metric.WidgetConfig : undefined);
    card.config = spec.section ? { ...own, only: [spec.section], ...(spec.exclude && { exclude: spec.exclude }) } : own;
    card.hidden = kriSettings(metric).hidden;
    const view = resolveView(spec.widget, metric, card.config);
    const missing = view.def && !kri ? unknownSections(spec, metric) : [];
    if (view.problem) card.problem = view.problem;
    else if (missing.length) {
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

/** @typedef {{ key: string, label: string | null, metric: any, cards: Card[] }} Block */
/** @typedef {{ id: string, title: string, layout: string, wide: boolean, bars: boolean, category: boolean, blocks: Block[] }} Item */

/**
 * The grid's panels in page order (#10, #32). A panel shows the blocks of its metrics that have a card on the page,
 * and is left out when none has. A panel configured with several metrics keeps each block's heading even when one
 * is left. The Admin panel may override a panel's layout (#46): Bars draws its marked breakdowns
 * as one bar each, and Separate gives every widget a panel of its own. With combining off, each metric of a panel
 * with several gets its own panel.
 * @param {Card[]} cards
 * @param {PanelSpec[]} panels
 * @param {{ layouts?: Record<string, string | undefined>, combine?: boolean }} [options] `layouts` by panel id.
 * @returns {Item[]}
 */
export function arrangePanels(cards, panels, { layouts = {}, combine = true } = {}) {
  /** @type {Item[]} */
  const items = [];
  const alone = (/** @type {string} */ id, /** @type {string} */ title, /** @type {Block} */ block) => items.push({ id, title, layout: 'stacked', wide: false, bars: false, category: false, blocks: [{ ...block, label: null }] });
  for (const p of panels) {
    /** @type {Block[]} */
    const blocks = p.metrics
      .map((m) => {
        const own = cards.filter((c) => c.spec.panel === p.id && c.spec.metric === m.metric);
        return { key: m.metric, label: m.label ?? null, metric: own.find((c) => c.metric)?.metric ?? null, cards: own };
      })
      .filter((b) => b.cards.length);
    if (!blocks.length) continue;
    const layout = layouts[p.id] ?? p.layout;
    if (layout === 'separate') for (const b of blocks) for (const c of b.cards) alone(c.spec.id, c.title, { ...b, cards: [c] });
    else if (!combine && p.metrics.length > 1) for (const b of blocks) alone(`${p.id}:${b.key}`, b.metric?.Metric ?? b.label ?? b.key, b);
    else items.push({ id: p.id, title: p.title, layout, wide: layout === 'wide', bars: layout === 'bars', category: p.metrics.length > 1, blocks });
  }
  return items;
}
