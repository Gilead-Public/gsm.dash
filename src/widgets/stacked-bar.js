// @ts-check
import { esc } from '../util/format.js';

/**
 * @typedef {object} Segment
 * @property {string} key What the segment is, written to its `data-<name>` attribute.
 * @property {string} label
 * @property {number} count
 * @property {string} value The key's text after the label, such as "25.0% (3)".
 * @property {string} tip The segment's hover, as HTML.
 * @property {string} [cls] A class that colours the segment and its swatch.
 * @property {string} [colour] A colour for both, when no class does.
 */

/**
 * One bar split into segments, each as wide as its count, then a key giving each segment's value, together in one
 * element. A segment with no count has no part of the bar but keeps its place in the key.
 * @param {Segment[]} segments
 * @param {{ wrap: string, bar: string, key: string, label: string, name: string }} names The classes of the element,
 *   the bar and the key, the key's accessible name, and the data attribute naming each segment.
 */
export function stackedBarHtml(segments, { wrap, bar, key, label, name }) {
  const paint = (/** @type {Segment} */ s) => (s.cls ? ` class="${s.cls}"` : '');
  const background = (/** @type {Segment} */ s) => (s.colour ? `; background: ${esc(s.colour)}` : '');
  const parts = segments
    .filter((s) => s.count > 0)
    .map((s) => `<i${paint(s)} data-${name}="${esc(s.key)}" data-count="${s.count}" style="flex-grow: ${s.count}${background(s)}" data-tip="${esc(s.tip)}"></i>`)
    .join('');
  const items = segments
    .map((s) => `<li data-${name}="${esc(s.key)}"><i${paint(s)}${s.colour ? ` style="background: ${esc(s.colour)}"` : ''} aria-hidden="true"></i><span class="lbl">${esc(s.label)}</span> <span class="v">${esc(s.value)}</span></li>`)
    .join('');
  return `<div class="${wrap}"><div class="${bar}" aria-hidden="true">${parts}</div><ul class="${key}" aria-label="${esc(label)}">${items}</ul></div>`;
}
