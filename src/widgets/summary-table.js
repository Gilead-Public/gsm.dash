// @ts-check
import { registerWidget } from './registry.js';
import { esc, fmtInt, fmtPct } from '../util/format.js';
import { summaryTable } from '../data/summary-table.js';

// A summary table of one metric's distributions (#10, widget 4), as its panel configuration describes it (#52).

const EMPTY = {
  'not-published': 'Breakdowns are published for the latest snapshot only.',
  'no-rows': 'No breakdown rows for this metric in this snapshot.',
};

/** Why a cell has no count: a per-row value no published distribution gives (in the table's own words, if it has them), or a source this snapshot doesn't publish. */
const MISSING = { 'by-row': 'Not available per row yet.', 'not-published': 'Not published in this snapshot.' };

/**
 * @param {import('../data/summary-table.js').Cell} c
 * @param {string | undefined} unavailable
 */
const cellHtml = (c, unavailable) => {
  if (c.count != null) return `<td>${fmtInt(c.count)}${c.percent == null ? '' : ` <span class="vn">(${fmtPct(c.percent)})</span>`}</td>`;
  const why = c.missing === 'by-row' ? (unavailable ?? MISSING['by-row']) : MISSING['not-published'];
  return `<td class="na" data-missing="${c.missing}" data-tip="${esc(why)}" aria-label="${esc(why)}">—</td>`;
};

/** The heading's hover: the title, what the cells are out of, and what the table counts. */
const headTip = (/** @type {string} */ title, /** @type {string} */ unit, /** @type {string | undefined} */ about) =>
  `<b>${esc(title)}</b><br>${esc(unit)}${about ? `<br><span class="tip-muted">${esc(about)}</span>` : ''}`;

/**
 * Draws `config.table` (rows and columns) under `config.title`: a Total row first, each cell a count with its share of
 * the metric's study denominator.
 * @param {HTMLElement} el
 * @param {any} data
 * @param {any} config
 */
export function renderSummaryTable(el, data, config = {}) {
  const model = summaryTable({ rows: data.distributions, study: data.study ?? null, table: config.table });
  el.dataset.state = model.state;
  const title = config.title ?? '';
  if (model.state !== 'ok') {
    el.innerHTML = `<div class="dist"><div class="nd" data-empty="${model.reason}">${EMPTY[model.reason]}</div></div>`;
    return { notes: [], state: model.state };
  }
  const population = String(data.metric?.Population ?? '').toLowerCase();
  const unit = model.denominator == null ? 'n' : `n (% of ${fmtInt(model.denominator)}${population ? ` ${population}` : ''})`;
  const head = `<tr><th scope="col">${esc(model.rowTitle)}</th>${model.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr>`;
  const body = model.rows
    .map((r) => `<tr${r.total ? ' class="total"' : ''}><th scope="row">${esc(r.label)}</th>${r.cells.map((c) => cellHtml(c, config.table.rows.unavailable)).join('')}</tr>`)
    .join('');
  el.innerHTML = `<section class="dist-sec sum-table" aria-label="${esc(title)}">
    <div class="sec-head" data-tip="${esc(headTip(title, unit, config.table.about))}"><div class="sub-h">${esc(title)}</div><div class="dist-cols">${esc(unit)}</div></div>
    <table aria-label="${esc(title)}"><thead>${head}</thead><tbody>${body}</tbody></table>
  </section>`;
  return { notes: [], state: model.state };
}

registerWidget({
  name: 'summary-table',
  label: 'Summary table',
  version: '0.1.0',
  dataSpec: { results: 'self', distributions: 'self' },
  appliesTo: (/** @type {any} */ _metric, /** @type {any} */ config) => (config?.table?.rows && config.table.columns?.length ? null : 'it has no table configuration'),
  render: renderSummaryTable,
});
