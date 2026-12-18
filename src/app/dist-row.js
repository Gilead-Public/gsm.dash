// @ts-check
// The Distribution row under the Portfolio total (#62): for each metric, the spread of the studies the table shows,
// drawn as a boxplot with its outliers, a beeswarm or a strip over the middle half, with the portfolio as a line. A
// study beyond 1.5 × IQR of its column's quartiles is an outlier, above or below; outlier colours and ▲▼ mark it in its
// cell and in the plot.
import { DAYS_PER_MONTH, esc, fmtInt, fmtRate } from '../util/format.js';

/**
 * Whether rate `r` lies beyond `fence` on side `dir` (+1 above, −1 below) by more than the floating-point rounding of the
 * arithmetic that gave them, relative to the size of the rates involved: a rate on a fence is never an outlier, however
 * small the rates, and the answer is the same whatever unit the column displays.
 * @param {number} r
 * @param {number} fence
 * @param {number} dir
 * @param {number} size The larger of the quartiles' magnitudes.
 */
const beyond = (r, fence, dir, size) => dir * (r - fence) > 16 * Number.EPSILON * Math.max(size, Math.abs(r));

/**
 * A plot's size in Detailed and Custom, its dots' radius, how near the pointer a study's value must be to hover it, and
 * the highlighted study's diamond, from its centre to a point.
 */
export const DIST = { width: 60, height: 12, radius: 2.3, near: 9, diamond: 4 };
/** Config's Size: a plot's height in each, its width and marks unchanged. @type {Array<[string, string, number]>} */
export const DIST_SIZES = [
  ['small', 'Small', 12],
  ['medium', 'Medium', 24],
  ['large', 'Large', 36],
];
/** The fences' reach beyond the quartiles, in IQRs. */
export const OUTLIER_IQR = 1.5;

/**
 * Linearly interpolated quantile of sorted values, as R's `quantile(type = 7)`.
 * @param {number[]} sorted
 * @param {number} q
 */
export function quantile(sorted, q) {
  if (!sorted.length) return NaN;
  const p = (sorted.length - 1) * q;
  const lo = Math.floor(p);
  return sorted[lo] + (sorted[Math.ceil(p)] - sorted[lo]) * (p - lo);
}

/**
 * @typedef {object} DistStudy
 * @property {string} id
 * @property {string} label
 * @property {number} n
 * @property {number} d
 * @property {number} r The study's rate, Σn / Σd over its sites.
 * @property {number} v The rate on the display scale: per 28 days, or a percentage.
 * @property {number} out +1 above the upper fence, −1 below the lower, 0 between them.
 */

/**
 * One metric's distribution over the studies with a denominator: the quartiles, the fences, the whiskers' ends (the
 * most extreme values inside the fences), each study's outlier side, and the portfolio's rate. The rule is applied to the
 * rates themselves; what it finds is then put on the display scale.
 * @param {any} metric
 * @param {Array<{ id: string, label: string, n: number | null, d: number | null }>} rows One per study, its pooled counts.
 * @param {number | null} portfolio The Portfolio total's rate.
 */
export function distModel(metric, rows, portfolio) {
  const k = metric?.Display === 'per_28d' ? DAYS_PER_MONTH : 100;
  /** @type {DistStudy[]} */
  const studies = rows
    .filter((r) => r.d != null && r.d > 0 && r.n != null)
    .map((r) => {
      const rate = /** @type {number} */ (r.n) / /** @type {number} */ (r.d);
      return { id: r.id, label: r.label, n: /** @type {number} */ (r.n), d: /** @type {number} */ (r.d), r: rate, v: rate * k, out: 0 };
    });
  const rates = studies.map((s) => s.r).sort((a, b) => a - b);
  const [q1, med, q3] = [0.25, 0.5, 0.75].map((q) => quantile(rates, q));
  const iqr = q3 - q1;
  const [lower, upper] = [q1 - OUTLIER_IQR * iqr, q3 + OUTLIER_IQR * iqr];
  const size = Math.max(Math.abs(q1), Math.abs(q3));
  for (const s of studies) s.out = beyond(s.r, upper, 1, size) ? 1 : beyond(s.r, lower, -1, size) ? -1 : 0;
  const inner = rates.filter((r) => !beyond(r, upper, 1, size) && !beyond(r, lower, -1, size));
  const sorted = rates.map((r) => r * k);
  const pv = portfolio == null ? null : portfolio * k;
  let lo = Math.min(...sorted, ...(pv == null ? [] : [pv * 0.75]));
  let hi = Math.max(...sorted, ...(pv == null ? [] : [pv * 1.25]));
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) [lo, hi] = [0, 1];
  if (hi === lo) hi = lo + 1;
  const pad = (hi - lo) * 0.06;
  const shown = (/** @type {number | undefined} */ r) => (r == null ? null : r * k);
  return {
    metric, k, portfolio, pv, studies,
    q1: q1 * k, med: med * k, q3: q3 * k, lower: lower * k, upper: upper * k, wlo: shown(inner[0]), whi: shown(inner.at(-1)),
    lo: Math.max(0, lo - pad), hi: hi + pad,
  };
}

/** @typedef {ReturnType<typeof distModel>} DistModel */

/**
 * Each metric's distribution over the table's study rows, the studies the filters leave at their latest snapshots,
 * with the Portfolio total as its line. It reads the rows' own rollups.
 * @param {any[]} metrics
 * @param {ReturnType<typeof import('./portfolio-table.js').tableRows>} rows
 * @returns {Map<string, DistModel>}
 */
export function distModels(metrics, { flat, primary, total }) {
  const studyRows = flat ? primary : primary.flatMap((b) => b.children ?? []);
  return new Map(
    metrics.map((m) => [
      m.MetricID,
      distModel(
        m,
        studyRows.map((row) => {
          const { Numerator, Denominator } = row.rollup(m.MetricID);
          const nick = row.study.params?.nickname;
          return { id: row.study.StudyID, label: `${row.study.StudyID}${nick ? ` ${nick}` : ''}`, n: Numerator, d: Denominator };
        }),
        total.rollup(m.MetricID).Rate ?? null,
      ),
    ]),
  );
}

/** The plot types (Config's Type), each with its encoding in words. @type {Array<[string, string, string]>} */
export const DIST_TYPES = [
  ['box', 'Boxplot + outliers', 'box = middle half (Q1–Q3), grey tick = median, whiskers to the most extreme studies inside the fences, dots = outliers; line = portfolio'],
  ['beeswarm', 'Beeswarm', 'a dot per study, dodged either side of a centre line where values are close; line = portfolio'],
  ['strip', 'Strip + IQR', 'a dot per study on one line; shaded = middle half (Q1–Q3), grey tick = median; line = portfolio'],
];

/** The Distribution row title's hover: what the row shows, in the chosen Type's words, and the outlier rule. */
export const distAbout = (/** @type {string} */ type) => {
  const [, label, encoding] = DIST_TYPES.find(([t]) => t === type) ?? DIST_TYPES[0];
  return `Each metric's spread across the studies the table shows, as ${label}: ${encoding}. ${OUTLIER_RULE}`;
};

/**
 * @typedef {{ kind: 'line', cls: string, x1: number, x2: number, y1: number, y2: number, value?: number }
 *   | { kind: 'rect', cls: string, x: number, y: number, w: number, h: number, rx?: number, from?: number, to?: number }} Shape
 * @typedef {{ s: DistStudy, x: number, y: number, r: number, ghost: boolean, side: number, em: boolean, sel: boolean }} Mark
 */

/**
 * Where a plot draws: its summary shapes, the portfolio line, and a mark per study, coloured ones last so none hides
 * under another, and the highlighted study (`sel`, #62) last of all. A boxplot draws a study between its fences as a
 * ghost, shown only while its row is hovered, unless it is highlighted. `out` is whether outliers take their colours;
 * `emph` whether ▲▼ is on, which draws them dark when they don't.
 * @param {DistModel} model
 * @param {string} type One of DIST_TYPES.
 * @param {{ width?: number, height?: number, out?: boolean, emph?: boolean, sel?: string | null }} [options]
 * @returns {{ shapes: Shape[], line: number | null, marks: Mark[], k: number }} `k` scales a box plot's strokes.
 */
export function distLayout(model, type, { width: W = DIST.width, height: H = DIST.height, out = true, emph = false, sel = null } = {}) {
  // A taller row scales the box plot by k (1, 1.5 and 2 for Small, Medium and Large); its scale inset by its largest
  // dot and stroke keeps every dot inside its own plot, Small's inset as it always was.
  const k = type === 'box' ? 1 + (H / DIST.height - 1) / 2 : 1;
  const inset = k === 1 ? 2 : Math.ceil(2.7 * k + 0.7);
  const x = (/** @type {number} */ v) => inset + Math.max(0, Math.min(1, (v - model.lo) / (model.hi - model.lo))) * (W - 2 * inset);
  const line = model.pv == null ? null : x(model.pv);
  /** @type {Shape[]} */
  const shapes = [];
  if (!model.studies.length) return { shapes, line, marks: [], k };
  const cy = H / 2;
  const side = (/** @type {DistStudy} */ s) => (out ? s.out : 0);
  const em = (/** @type {DistStudy} */ s) => emph && s.out !== 0;
  const rank = (/** @type {DistStudy} */ s) => (s.id === sel ? 4 : 0) + (side(s) ? 2 : 0) + (em(s) ? 1 : 0);
  const ordered = [...model.studies].sort((a, b) => rank(a) - rank(b));
  const mark = (/** @type {DistStudy} */ s, /** @type {number} */ y, /** @type {number} */ r, ghost = false) => ({ s, x: x(s.v), y, r, ghost, side: side(s), em: em(s), sel: s.id === sel });
  /** @type {Mark[]} */
  let marks;
  if (type === 'beeswarm') {
    const r = Math.min(DIST.radius, H / 2 - 0.4);
    const d = 2 * r + 0.3;
    const pts = model.studies.map((s) => ({ s, x: x(s.v), y: 0 })).sort((a, b) => a.x - b.x);
    /** @type {typeof pts} */
    const placed = [];
    for (const p of pts) {
      for (let k = 0; k < 400; k++) {
        const off = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.5;
        if (placed.every((q) => (q.x - p.x) ** 2 + (q.y - off) ** 2 >= d * d)) {
          p.y = off;
          break;
        }
      }
      placed.push(p);
    }
    const maxY = Math.max(0.001, ...pts.map((p) => Math.abs(p.y)));
    const lim = Math.max(0, H / 2 - r - 0.3);
    const f = maxY > lim ? lim / maxY : 1;
    const ys = new Map(pts.map((p) => [p.s.id, cy + p.y * f]));
    shapes.push({ kind: 'line', cls: 'axis', x1: 0, x2: W, y1: cy, y2: cy });
    marks = ordered.map((s) => mark(s, /** @type {number} */ (ys.get(s.id)), r));
  } else if (type === 'strip') {
    const r = Math.min(DIST.radius, H / 2 - 0.3);
    shapes.push({ kind: 'rect', cls: 'iqr', x: x(model.q1), y: 0.5, w: Math.max(1, x(model.q3) - x(model.q1)), h: H - 1, rx: 1.5, from: model.q1, to: model.q3 });
    shapes.push({ kind: 'line', cls: 'med', x1: x(model.med), x2: x(model.med), y1: 1.5, y2: H - 1.5, value: model.med });
    marks = ordered.map((s) => mark(s, cy, r));
  } else {
    // The box grows less than the row; its strokes (through the plot's --dk) and its dots grow by k.
    const bh = Math.max(4, 8 * k);
    const y1 = cy - bh / 2;
    const cap = bh * 0.6;
    const r = Math.min(2.2 * k, H / 2 - 0.3);
    const [wlo, whi] = [/** @type {number} */ (model.wlo), /** @type {number} */ (model.whi)];
    shapes.push({ kind: 'line', cls: 'wh', x1: x(wlo), x2: x(model.q1), y1: cy, y2: cy });
    shapes.push({ kind: 'line', cls: 'wh', x1: x(model.q3), x2: x(whi), y1: cy, y2: cy });
    shapes.push({ kind: 'line', cls: 'wh cap', x1: x(wlo), x2: x(wlo), y1: cy - cap / 2, y2: cy + cap / 2, value: wlo });
    shapes.push({ kind: 'line', cls: 'wh cap', x1: x(whi), x2: x(whi), y1: cy - cap / 2, y2: cy + cap / 2, value: whi });
    shapes.push({ kind: 'rect', cls: 'box', x: x(model.q1), y: y1, w: Math.max(1, x(model.q3) - x(model.q1)), h: bh, from: model.q1, to: model.q3 });
    shapes.push({ kind: 'line', cls: 'med', x1: x(model.med), x2: x(model.med), y1, y2: y1 + bh, value: model.med });
    marks = ordered.map((s) => (s.out || s.id === sel ? mark(s, cy, r) : mark(s, cy, 2.7 * k, true)));
  }
  return { shapes, line, marks, k };
}

/**
 * A study's standing in a column, for its cell: its side when outliers are coloured, and its ▲▼ when that is on; null
 * when it has neither.
 * @param {DistModel | undefined} model
 * @param {string} studyId
 * @param {{ out: boolean, emph: boolean }} settings
 * @returns {{ side: number, em: number } | null}
 */
export function standingOf(model, studyId, { out, emph }) {
  const s = model?.studies.find((x) => x.id === studyId);
  if (!s?.out) return null;
  const standing = { side: out ? s.out : 0, em: emph ? s.out : 0 };
  return standing.side || standing.em ? standing : null;
}

/**
 * A mark's hover: the study and metric, the value with n / d, the portfolio and the difference from it, and whether
 * the study is an outlier.
 * @param {DistModel} model
 * @param {DistStudy} s
 * @param {string} [label] the metric as the table's headings name it (#46)
 */
export function markTip(model, s, label = model.metric.Abbreviation) {
  const { metric, portfolio } = model;
  const diff = portfolio ? Math.round((s.r / portfolio - 1) * 100) : null;
  const standing = s.out > 0 ? 'Outlier above: beyond Q3 + 1.5 × IQR' : s.out < 0 ? 'Outlier below: beyond Q1 − 1.5 × IQR' : 'Not an outlier';
  return (
    `<b>${esc(s.label)} · ${esc(label)}</b><br>` +
    `${fmtRate(metric, s.r)} <span class="tip-muted">${fmtInt(s.n)} / ${fmtInt(s.d)}</span><br>` +
    `Portfolio ${fmtRate(metric, portfolio)}${diff == null ? '' : ` · ${diff >= 0 ? '+' : '−'}${Math.abs(diff)}%`}<br>` +
    standing
  );
}

/**
 * A plot's summary, its hover away from the marks and its accessible name.
 * @param {DistModel} model
 * @param {string} [label] the metric as the table's headings name it (#46)
 */
export function distLabel(model, label = model.metric.Abbreviation) {
  const { metric, studies, portfolio } = model;
  if (!studies.length) return `${label}: no studies`;
  const rates = studies.map((s) => s.r);
  return `${label} across ${studies.length} studies, ${fmtRate(metric, Math.min(...rates))} to ${fmtRate(metric, Math.max(...rates))}; portfolio ${fmtRate(metric, portfolio)}`;
}

/** The outlier colours' key's hover: the rule. */
export const OUTLIER_RULE =
  'Outliers: studies beyond 1.5 × IQR of their column’s quartiles, across the studies the table shows. Orange: above Q3 + 1.5 × IQR. Blue: below Q1 − 1.5 × IQR.';
