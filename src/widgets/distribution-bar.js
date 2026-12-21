import { registerWidget } from './registry.js';
import { esc, fmtInt, fmtPct } from '../util/format.js';
import { buildDistributionModel, entryFor, NEUTRAL_COLOUR } from '../data/distributions.js';
import { stackedBarHtml } from './stacked-bar.js';

// Layout A distribution bars (design review 2026-11-09) from Reporting_Distributions. Reference
// implementation for the gsm.viz metric distribution widget (Gilead-Public/gsm.viz#619).

const EMPTY = {
  'not-published': 'No breakdowns are published for this snapshot.',
  'no-rows': 'No breakdown rows for this metric in this snapshot.',
};

const FOOTNOTES = {
  multi: (s) => `A participant can fall in more than one category, so the counts add up to more than ${fmtInt(s.total)}.`,
  'not-recorded': () => 'Not recorded: the source value was blank.',
};

/** A bar's value: a status section's share with its count beside it (#48), a reason section's count. */
const value = (bar, s) => (s.display === 'percent' ? `${fmtPct(bar.percent)} <span class="vn">(${fmtInt(bar.count)})</span>` : fmtInt(bar.count));

/** What a section's values are out of, its total named: "% of 366 enrolled", "n of 37 ineligible" (#48). */
export const descriptor = (s) => `${s.display === 'percent' ? '%' : 'n'} of ${fmtInt(s.total)}${s.population ? ` ${s.population}` : ''}`;

// A share is drawn as long as the share; a count, against the section's largest. A status bar with no colour of its own
// takes the reader's pick for its source, if any (#46), as the stylesheet gives the other bars.
function rowHtml(bar, s, max) {
  const width = s.display === 'percent' && bar.percent != null ? Math.min(100, bar.percent * 100).toFixed(1) : max > 0 ? ((bar.count / max) * 100).toFixed(1) : '0';
  const colour = bar.fallback ? `var(${s.source === 'Numerator' ? '--bar-num' : '--bar-den'}, ${NEUTRAL_COLOUR})` : bar.colour;
  const style = colour ? ` style="width:${width}%;background:${esc(colour)}"` : ` style="width:${width}%"`;
  const nOfN = `${fmtInt(bar.count)} of ${fmtInt(s.total)}`;
  const aria = s.display === 'percent' ? `${bar.label}: ${fmtPct(bar.percent)}, ${nOfN}` : `${bar.label}: ${nOfN}`;
  return `<div class="dist-row ${bar.kind}" role="listitem" title="${esc(`${bar.label}: ${nOfN}`)}" aria-label="${esc(aria)}" data-category="${esc(bar.category ?? '')}" data-kind="${bar.kind}">
    <span class="lbl">${esc(bar.label)}</span>
    <div class="btrack" aria-hidden="true"><div class="b${bar.colour ? ' status' : ''}"${style}></div></div>
    <span class="v">${value(bar, s)}</span>
  </div>`;
}

/** The section's header hover (#48): its title, what its values are out of with the total, and what each bar shows. */
const headTip = (s) =>
  `<b>${esc(s.title)}</b><br>${esc(descriptor(s))}<br><span class="tip-muted">${s.display === 'percent' ? 'Each bar: its share, then its count' : 'Each bar: its count'}</span>`;

// The section's title and its unit, % or n, share one row; the rest is in the row's hover (#48). Its notes go to the
// card's footer.
function sectionHtml(s) {
  const max = Math.max(0, ...s.bars.map((b) => b.count));
  return `<section class="dist-sec" data-source="${esc(s.source)}" data-variable="${esc(s.variable)}" data-display="${s.display}" aria-label="${esc(`${s.title}, ${descriptor(s)}`)}">
    <div class="sec-head" data-tip="${esc(headTip(s))}"><div class="sub-h">${esc(s.title)}</div><div class="dist-cols">${s.display === 'percent' ? '%' : 'n'}</div></div>
    <div class="dist-bars" role="list">${s.bars.map((b) => rowHtml(b, s, max)).join('')}</div>
  </section>`;
}

// A section drawn as one bar (#10) takes its source's shades by size, which the stylesheet gives: its default's shades,
// each at least 3:1 against the card and the bar's track in the dark theme (#46), or a reader's pick and shades of it.
const GREY = 'color-mix(in srgb, var(--ink-3) 70%, var(--panel))';

/**
 * Each bar's colour when its section is drawn as one bar: a configured status colour wins. Otherwise the largest
 * category overall leads, wherever it shows (a named blank shows last however large): neutral in a status section, its
 * source's colour, or the reader's pick, in a reason one. The other categories without a colour take its source's
 * shades in turn, four slots round, first those the bar draws, in the order it shows them, so no two drawn neighbours
 * match, then those with no count, which show in the key alone. "+ k more" and Not recorded are grey.
 */
function barColours(s, configured) {
  const status = s.bars.some((b) => b.colour);
  const src = s.source === 'Numerator' ? 'num' : 'den';
  const colours = s.bars.map((b) => (b.kind === 'category' ? entryFor(configured, b.key) : GREY));
  const largest = s.bars.reduce((top, b, i) => (b.kind === 'category' && (top < 0 || b.count > s.bars[top].count) ? i : top), -1);
  if (largest >= 0 && !colours[largest]) colours[largest] = status ? `var(--${src}-lead)` : `var(--${src}-shade-0)`;
  const rest = colours.flatMap((c, i) => (c ? [] : [i]));
  const drawn = rest.filter((i) => s.bars[i].count > 0);
  let step = 0;
  for (const i of [...drawn, ...rest.filter((i) => !drawn.includes(i))]) colours[i] = `var(--${src}-${status ? 'after' : 'rest'}-${step++ % 4})`;
  return colours;
}

/** A section as one bar split by category, each segment as wide as its count, its values on a line beneath (#10). */
function sectionBarHtml(s, configured) {
  const colours = barColours(s, configured);
  const segments = s.bars.map((b, i) => ({
    key: b.category ?? b.kind,
    label: b.label,
    count: b.count,
    colour: colours[i],
    value: s.display === 'percent' ? `${fmtPct(b.percent)} (${fmtInt(b.count)})` : fmtInt(b.count),
    tip: `<b>${esc(b.label)}</b>: ${fmtInt(b.count)} of ${fmtInt(s.total)}`,
  }));
  return `<section class="dist-sec stack" data-source="${esc(s.source)}" data-variable="${esc(s.variable)}" data-display="${s.display}" aria-label="${esc(`${s.title}, ${descriptor(s)}`)}">
    <div class="sec-head" data-tip="${esc(headTip(s))}"><div class="sub-h">${esc(s.title)}</div><div class="dist-cols">${s.display === 'percent' ? '%' : 'n'}</div></div>
    ${stackedBarHtml(segments, { wrap: 'stack-summary', bar: 'stack-bar', key: 'stack-key', label: `${s.title} by category`, name: 'category' })}
  </section>`;
}

/** The notes a model's sections carry, each once, for the card's footer (#48). */
const notesOf = (model) => [...new Set(model.sections.flatMap((s) => s.footnotes.map((f) => FOOTNOTES[f](s))))];

/**
 * `config.only` (section keys) chooses what a card shows (#10); the rest is the metric's breakdown options, from the
 * study document with the catalog's merged over them (#52), and without `sections` the metric has none. The card's header carries the metric's value and n / N
 * (#32). Each section shows its whole top N, whatever room the card has: the host grows the cards to fit. In a panel
 * (#10), `bar` draws each section as one bar. It returns the breakdown's notes, which the card shows in its footer
 * (#48), and its state. `empty` is what the card says without rows, in place of the reason (#72).
 */
export function renderDistribution(el, data, config = {}) {
  const { only = null, exclude = null, bar = false, empty = null, ...options } = /** @type {any} */ (config);
  const merged = options.sections ? options : null;
  const model = buildDistributionModel({ rows: data.distributions, metric: data.metric, study: data.study, siteRows: data.siteRows, config: merged, groupId: options.groupId ?? null, only, exclude });
  el.dataset.state = model.state;
  el.innerHTML = html(model, bar && merged ? merged.colours ?? {} : null, empty);
  return { notes: model.state === 'ok' ? notesOf(model) : [], state: model.state };
}

/** @param {any} model @param {Record<string, string> | null} bars Colours configured for a section drawn as one bar, or null to draw bar lists. @param {string | null} [empty] */
function html(model, bars, empty = null) {
  if (model.state === 'missing') return '<div class="dist"><div class="nd">No breakdowns are configured for this metric.</div></div>';
  const { name } = model.header;
  const body = model.state === 'empty'
    ? `<div class="nd" data-empty="${model.reason}">${esc(empty ?? EMPTY[model.reason])}</div>`
    : model.sections.map((s) => (bars ? sectionBarHtml(s, bars) : sectionHtml(s))).join('');
  return `<div class="dist" role="group" aria-label="${esc(`${name} breakdowns`)}">${body}</div>`;
}

registerWidget({
  name: 'distribution-bar',
  label: 'Breakdowns',
  version: '0.1.0',
  dataSpec: { results: 'self', distributions: 'self' },
  appliesTo: (_metric, config) => (config?.sections ? null : 'it has no breakdown configuration'),
  render: renderDistribution,
});
