// @ts-check
// Independent expectations for #62's Distribution row: Tukey's fences over each column's studies. Shares no code with
// src/. A study's rate is its sites' numerators over their denominators (pooling.js); a study with no site rows or a
// zero denominator has no rate and takes no part. Quartiles are R's quantile(type = 7): for p in [0, 1] over n sorted
// values x[1..n], h = (n - 1) p + 1 and Q(p) = x[⌊h⌋] + (h − ⌊h⌋)(x[⌊h⌋ + 1] − x[⌊h⌋]). The fences sit 1.5 IQR beyond
// Q1 and Q3; a value strictly beyond one is an outlier on that side, and each whisker ends at the most extreme value on
// or inside its fence. Both are decided on the rates themselves, beyond a fence only by more than sixteen units of
// floating-point precision at the size of the quartiles or the value, whichever is larger: the arithmetic that gives a
// value and a fence can leave a value that lies on the fence a hair beyond it, and the display's unit plays no part.
import { pooled } from './pooling.js';

/**
 * R's type-7 quantile, 1-based as R writes it.
 * @param {number[]} values
 * @param {number} p
 */
function quantile7(values, p) {
  const x = [...values].sort((a, b) => a - b);
  const h = (x.length - 1) * p + 1;
  const j = Math.floor(h);
  const below = x[j - 1];
  const above = j < x.length ? x[j] : below;
  return below + (h - j) * (above - below);
}

/**
 * @typedef {object} Fences
 * @property {number} q1
 * @property {number} median
 * @property {number} q3
 * @property {number} lowerFence
 * @property {number} upperFence
 * @property {number} whiskerLow
 * @property {number} whiskerHigh
 * @property {string[]} above IDs, in input order.
 * @property {string[]} below
 */

/**
 * Tukey's fences over labelled values.
 * @param {Array<{ id: string, value: number }>} items
 * @returns {Fences}
 */
export function tukey(items) {
  const values = items.map((i) => i.value);
  const q1 = quantile7(values, 0.25);
  const q3 = quantile7(values, 0.75);
  const lowerFence = q1 - 1.5 * (q3 - q1);
  const upperFence = q3 + 1.5 * (q3 - q1);
  const scale = Math.max(Math.abs(q1), Math.abs(q3));
  const slack = (/** @type {number} */ v) => 16 * Number.EPSILON * Math.max(scale, Math.abs(v));
  const isAbove = (/** @type {number} */ v) => v - upperFence > slack(v);
  const isBelow = (/** @type {number} */ v) => lowerFence - v > slack(v);
  const inside = values.filter((v) => !isAbove(v) && !isBelow(v));
  return {
    q1,
    median: quantile7(values, 0.5),
    q3,
    lowerFence,
    upperFence,
    whiskerLow: Math.min(...inside),
    whiskerHigh: Math.max(...inside),
    above: items.filter((i) => isAbove(i.value)).map((i) => i.id),
    below: items.filter((i) => isBelow(i.value)).map((i) => i.id),
  };
}

/**
 * One column's studies with a rate, each study at its latest snapshot on or before `asOf`, and their fences.
 * @param {(path: string) => any} read
 * @param {import('./pooling.js').StudyEntry[]} studies
 * @param {string} metricId
 * @param {string | null} [asOf]
 */
export function columnFences(read, studies, metricId, asOf = null) {
  const rated = studies
    .map((s) => ({ id: s.StudyID, ...pooled(read, [s], metricId, asOf) }))
    .filter((s) => s.denominator > 0)
    .map((s) => ({ id: s.id, value: s.numerator / s.denominator, numerator: s.numerator, denominator: s.denominator }));
  return { studies: rated, ...tukey(rated) };
}

/**
 * 62.04's column, worked by hand: ten studies with a denominator of 100 and one with none. Percentages.
 * Sorted: 1, 6, 7, 7, 8, 9, 10, 11, 12, 22.
 * Q1: h = 9 × 0.25 + 1 = 3.25, x[3] + 0.25 (x[4] − x[3]) = 7 + 0.25 × 0 = 7.
 * Median: h = 5.5, 8 + 0.5 × (9 − 8) = 8.5.
 * Q3: h = 7.75, 10 + 0.75 × (11 − 10) = 10.75.
 * IQR 3.75; fences 7 − 5.625 = 1.375 and 10.75 + 5.625 = 16.375. 22 is above, 1 below; the whiskers end at 6 and 12.
 * Portfolio: 93 / 1000 = 9.3%.
 */
export const COLUMN_6204 = {
  studies: [
    { id: 'S01', numerator: 1, denominator: 100 },
    { id: 'S02', numerator: 6, denominator: 100 },
    { id: 'S03', numerator: 7, denominator: 100 },
    { id: 'S04', numerator: 7, denominator: 100 },
    { id: 'S05', numerator: 8, denominator: 100 },
    { id: 'S06', numerator: 9, denominator: 100 },
    { id: 'S07', numerator: 10, denominator: 100 },
    { id: 'S08', numerator: 11, denominator: 100 },
    { id: 'S09', numerator: 12, denominator: 100 },
    { id: 'S10', numerator: 22, denominator: 100 },
    { id: 'S11', numerator: 0, denominator: 0 },
  ],
  expected: { q1: 7, median: 8.5, q3: 10.75, lowerFence: 1.375, upperFence: 16.375, whiskerLow: 6, whiskerHigh: 12, above: ['S10'], below: ['S01'], portfolio: 9.3, unmarked: ['S11'] },
};
