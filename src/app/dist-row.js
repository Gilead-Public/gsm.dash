// @ts-check
// E03, the distribution row (enhancements prototype): under the Portfolio total, a row whose cells draw each metric's
// spread across the studies the table shows (a boxplot with its outliers, a beeswarm or a strip over the middle half),
// with the portfolio as a line. It stands in for the heatmap: a study beyond 1.5×IQR from its column's quartiles (the
// boxplot rule) is an outlier, its cell and its mark coloured orange above and blue below. A highlighted study is a
// diamond in every plot. ▲▼, off by default, marks the cells both statistically and materially far from the portfolio:
// a study's z against the pooled rate, scaled down by the metric's overdispersion, at least 2 and at least 15% away (3
// or more: two arrows). That rule is derived for the prototype and needs a methods sign-off. Its settings sit in Config
// and in the address with the portfolio's view.
import { DAYS_PER_MONTH, esc, fmtInt, fmtRate } from '../util/format.js';

/** A plot's size in the row, its dots' radius, and how near the pointer a study's value must be to hover it. */
export const DIST = { width: 60, height: 12, radius: 2.3, near: 9 };
/** The ▲▼ thresholds: |z| for one and two arrows, and the least relative distance from the portfolio. */
export const EMPHASIS = { z: 2, strong: 3, ratio: 0.15 };
/** The boxplot rule's reach beyond the quartiles, in IQRs. */
export const OUTLIER_IQR = 1.5;

/** @type {Array<[string, string, string]>} [type, name, its key in words] */
export const DIST_TYPES = [
  ['box', 'Boxplot + outliers', 'box = middle half (Q1–Q3), grey tick = median, whiskers to 1.5×IQR, dots = outliers; line = portfolio. Hover a row: a gold dot marks its value'],
  ['beeswarm', 'Beeswarm', 'a dot per study, dodged either side of a centre line where values are close; line = portfolio'],
  ['strip', 'Strip + IQR', 'a dot per study on one line; shaded = middle half (Q1–Q3), grey tick = median; line = portfolio'],
];

/**
 * @typedef {object} DistSettings
 * @property {boolean} show The row shows.
 * @property {string} type One of DIST_TYPES.
 * @property {boolean} out Outliers colour their cells and marks.
 * @property {boolean} emph ▲▼ marks the cells far from the portfolio.
 */

/** @type {DistSettings} The defaults: a boxplot row, outliers coloured, no ▲▼. */
export const DIST_DEFAULTS = { show: true, type: 'box', out: true, emph: false };

/** The address's params for the settings and the highlighted study. */
export const DIST_PARAMS = { show: 'dist', type: 'dtype', out: 'dout', emph: 'demph', highlight: 'hl' };

/**
 * The settings an address holds; a missing or unknown value is the default.
 * @param {URLSearchParams} params
 * @returns {DistSettings}
 */
export function readDist(params) {
  const type = params.get(DIST_PARAMS.type);
  return {
    show: params.get(DIST_PARAMS.show) !== 'hidden',
    type: DIST_TYPES.some(([t]) => t === type) ? /** @type {string} */ (type) : DIST_DEFAULTS.type,
    out: params.get(DIST_PARAMS.out) !== 'off',
    emph: params.get(DIST_PARAMS.emph) === 'on',
  };
}

/**
 * Writes each setting that differs from its default into `params`, and removes the others.
 * @param {URLSearchParams} params
 * @param {DistSettings} dist
 */
export function writeDist(params, dist) {
  const put = (/** @type {string} */ key, /** @type {boolean} */ differs, /** @type {string} */ value) => (differs ? params.set(key, value) : params.delete(key));
  put(DIST_PARAMS.show, !dist.show, 'hidden');
  put(DIST_PARAMS.type, dist.type !== DIST_DEFAULTS.type, dist.type);
  put(DIST_PARAMS.out, !dist.out, 'off');
  put(DIST_PARAMS.emph, dist.emph, 'on');
  return params;
}

/**
 * A quantile of sorted values, linearly interpolated (R's default, type 7).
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
 * @property {number} r
 * @property {number} v The rate on the display scale: per 28 days, or a percentage.
 * @property {number} z0 Chance-only z against the portfolio.
 * @property {number} z z scaled by the metric's overdispersion.
 * @property {number} ratio
 * @property {number} level ▲▼: 0, 1 (▲ or ▼) or 2 (▲▲ or ▼▼).
 * @property {number} dir +1 above the portfolio, −1 below.
 * @property {number} out The boxplot rule: +1 above the upper fence, −1 below the lower, 0 inside.
 */

/**
 * One metric's distribution: every study with a rate, the portfolio's pooled rate, the plot's domain, the quartiles,
 * the whiskers' ends, and each study's outlier side and ▲▼.
 * @param {any} metric
 * @param {Array<{ id: string, label?: string, n: number, d: number }>} rows One per study, its pooled counts.
 */
export function distModel(metric, rows) {
  const per = metric?.Display === 'per_28d';
  const k = per ? DAYS_PER_MONTH : 100;
  const counted = rows.filter((r) => r.d > 0);
  const N = counted.reduce((a, r) => a + r.n, 0);
  const D = counted.reduce((a, r) => a + r.d, 0);
  const p0 = D > 0 ? N / D : null;
  /** @type {DistStudy[]} */
  const studies = counted.map((r) => {
    const rate = r.n / r.d;
    const var0 = p0 == null ? 0 : per ? p0 / r.d : (p0 * (1 - p0)) / r.d;
    const z0 = var0 > 0 && p0 != null ? (rate - p0) / Math.sqrt(var0) : 0;
    return { id: r.id, label: r.label ?? r.id, n: r.n, d: r.d, r: rate, v: rate * k, z0, z: z0, ratio: p0 ? rate / p0 : 1, level: 0, dir: 0, out: 0 };
  });
  const phi = studies.length ? studies.reduce((a, s) => a + s.z0 * s.z0, 0) / studies.length : 0;
  const sc = phi > 1 ? Math.sqrt(phi) : 1;
  const sorted = studies.map((s) => s.v).sort((a, b) => a - b);
  const [q1, med, q3] = [0.25, 0.5, 0.75].map((q) => quantile(sorted, q));
  const iqr = q3 - q1;
  const [lower, upper] = [q1 - OUTLIER_IQR * iqr, q3 + OUTLIER_IQR * iqr];
  const inner = sorted.filter((v) => v >= lower && v <= upper);
  for (const s of studies) {
    s.z = s.z0 / sc;
    s.level = emphasisLevel(s.z, s.ratio);
    s.dir = p0 == null ? 0 : Math.sign(s.r - p0);
    s.out = s.v > upper ? 1 : s.v < lower ? -1 : 0;
  }
  const pv = p0 == null ? null : p0 * k;
  let lo = Math.min(...sorted, ...(pv == null ? [] : [pv * 0.75]));
  let hi = Math.max(...sorted, ...(pv == null ? [] : [pv * 1.25]));
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) [lo, hi] = [0, 1];
  if (hi === lo) hi = lo + 1;
  const pad = (hi - lo) * 0.06;
  return { metric, per, k, p0, pv, phi, studies, lo: Math.max(0, lo - pad), hi: hi + pad, q1, med, q3, iqr, wlo: inner[0] ?? null, whi: inner.at(-1) ?? null };
}

/** @typedef {ReturnType<typeof distModel>} DistModel */

/**
 * The ▲▼ level for a study's overdispersion-scaled z and its ratio to the portfolio.
 * @param {number} z
 * @param {number} ratio
 */
export function emphasisLevel(z, ratio) {
  if (Math.abs(z) < EMPHASIS.z || Math.abs(ratio - 1) < EMPHASIS.ratio) return 0;
  return Math.abs(z) >= EMPHASIS.strong ? 2 : 1;
}

/**
 * @typedef {{ kind: 'line', cls: string, x1: number, x2: number, y1: number, y2: number }
 *   | { kind: 'rect', cls: string, x: number, y: number, w: number, h: number, rx?: number }} Shape
 * @typedef {{ s: DistStudy, x: number, y: number, r: number, ghost: boolean, side: number, em: boolean, sel: boolean }} Mark
 */

/** The highlighted study's diamond, its half-diagonal fitted to the plot's height. @param {number} H */
export const diamondSize = (H) => Math.max(3, Math.min(4, H / 2 - 0.3));

/**
 * Where a plot draws: its summary shapes (box and whiskers, centre line or IQR band), the portfolio line, and a mark
 * per study, coloured ones last so none hides under another and the highlighted study (`sel`) last of all. A boxplot
 * draws a study inside its whiskers as a ghost, shown only while its row is hovered, unless it is the highlighted one.
 * @param {DistModel} model
 * @param {string} type One of DIST_TYPES.
 * @param {{ width?: number, height?: number, out?: boolean, emph?: boolean, sel?: string | null }} [options]
 * @returns {{ shapes: Shape[], line: number | null, marks: Mark[] }}
 */
export function distLayout(model, type, { width: W = DIST.width, height: H = DIST.height, out = true, emph = false, sel = null } = {}) {
  const x = (/** @type {number} */ v) => 2 + Math.max(0, Math.min(1, (v - model.lo) / (model.hi - model.lo))) * (W - 4);
  const line = model.pv == null ? null : x(model.pv);
  /** @type {Shape[]} */
  const shapes = [];
  if (!model.studies.length) return { shapes, line, marks: [] };
  const cy = H / 2;
  const side = (/** @type {DistStudy} */ s) => (out ? s.out : 0);
  const em = (/** @type {DistStudy} */ s) => emph && s.level > 0;
  const top = (/** @type {DistStudy} */ s) => (s.id === sel ? 4 : 0) + (side(s) ? 2 : 0) + (em(s) ? 1 : 0);
  const last = (/** @type {DistStudy[]} */ list) => [...list].sort((a, b) => top(a) - top(b));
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
    marks = last(model.studies).map((s) => mark(s, /** @type {number} */ (ys.get(s.id)), r));
  } else if (type === 'strip') {
    const r = Math.min(DIST.radius, H / 2 - 0.3);
    shapes.push({ kind: 'rect', cls: 'iqr', x: x(model.q1), y: 0.5, w: Math.max(1, x(model.q3) - x(model.q1)), h: H - 1, rx: 1.5 });
    shapes.push({ kind: 'line', cls: 'med', x1: x(model.med), x2: x(model.med), y1: 1.5, y2: H - 1.5 });
    marks = last(model.studies).map((s) => mark(s, cy, r));
  } else {
    const bh = Math.max(4, H - 4);
    const y1 = cy - bh / 2;
    const cap = bh * 0.6;
    const r = Math.min(2.2, H / 2 - 0.3);
    const [wlo, whi] = [/** @type {number} */ (model.wlo), /** @type {number} */ (model.whi)];
    shapes.push({ kind: 'line', cls: 'wh', x1: x(wlo), x2: x(model.q1), y1: cy, y2: cy });
    shapes.push({ kind: 'line', cls: 'wh', x1: x(model.q3), x2: x(whi), y1: cy, y2: cy });
    for (const v of [wlo, whi]) shapes.push({ kind: 'line', cls: 'wh', x1: x(v), x2: x(v), y1: cy - cap / 2, y2: cy + cap / 2 });
    shapes.push({ kind: 'rect', cls: 'box', x: x(model.q1), y: y1, w: Math.max(1, x(model.q3) - x(model.q1)), h: bh });
    shapes.push({ kind: 'line', cls: 'med', x1: x(model.med), x2: x(model.med), y1, y2: y1 + bh });
    marks = last(model.studies).map((s) => (s.out || side(s) || s.id === sel ? mark(s, cy, r) : mark(s, cy, 2.7, true)));
  }
  return { shapes, line, marks };
}

/**
 * Each metric's distribution, from the reported studies the table shows.
 * @param {any} store
 * @param {any[]} metrics
 * @param {any[]} studies The filtered studies.
 * @param {Map<string, string>} latest Their latest snapshots.
 * @returns {Map<string, DistModel>}
 */
export function distModels(store, metrics, studies, latest) {
  const reported = studies.filter((s) => latest.has(s.StudyID));
  return new Map(
    metrics.map((m) => [
      m.MetricID,
      distModel(
        m,
        reported.map((s) => {
          const { Numerator, Denominator } = store.rollup([s], m.MetricID);
          return { id: s.StudyID, label: `${s.StudyID}${s.params?.nickname ? ` ${s.params.nickname}` : ''}`, n: Numerator ?? 0, d: Denominator ?? 0 };
        }),
      ),
    ]),
  );
}

/**
 * A study's standing in a column: its outlier side (when outliers are coloured) and its ▲▼ (when on), or null.
 * @param {DistModel | undefined} model
 * @param {string} studyId
 * @param {{ out: boolean, emph: boolean }} settings
 */
export function standingOf(model, studyId, { out, emph }) {
  const s = model?.studies.find((x) => x.id === studyId);
  if (!s) return null;
  const side = out ? s.out : 0;
  const em = emph && s.level ? { level: s.level, dir: s.dir } : null;
  return side || em ? { side, em } : null;
}

/**
 * A mark's tooltip.
 * @param {DistModel} model
 * @param {DistStudy} s
 * @param {{ out: boolean, emph: boolean }} settings
 * @param {boolean} [sel] Whether it is the highlighted study.
 */
export function distTip(model, s, { out, emph }, sel = false) {
  const pct = Math.round((s.ratio - 1) * 100);
  const em = emph && s.level ? ` → <b>${s.dir > 0 ? '▲ unusually high' : '▼ unusually low'}</b>` : '';
  const side = out && s.out ? `<br><b>Outlier (1.5×IQR): ${s.out > 0 ? 'above' : 'below'} the column's quartiles</b>` : '';
  return (
    `<b>${esc(s.label)} · ${esc(model.metric.Abbreviation)}</b><br>${fmtRate(model.metric, s.r)} <span class="tip-muted">${fmtInt(s.n)} / ${fmtInt(s.d)}</span><br>` +
    `Portfolio ${fmtRate(model.metric, model.p0)} · ${pct >= 0 ? '+' : '−'}${Math.abs(pct)}%<br>` +
    `Study z ${s.z >= 0 ? '+' : '−'}${Math.abs(s.z).toFixed(1)} <span class="tip-muted">(φ ${model.phi.toFixed(1)})</span>${em}${side}<br>` +
    `<span class="tip-muted">${sel ? 'Highlighted · click to clear' : 'Click to highlight this study'}</span>`
  );
}

/** The plot's accessible name: the metric, its studies' range and the portfolio. @param {DistModel} model */
export function distLabel(model) {
  const { metric, studies } = model;
  if (!studies.length) return `${metric.Abbreviation}: no studies`;
  const rate = (/** @type {number} */ v) => fmtRate(metric, v / model.k);
  const vs = studies.map((s) => s.v);
  return `${metric.Abbreviation} across ${studies.length} studies, ${rate(Math.min(...vs))} to ${rate(Math.max(...vs))}; portfolio ${fmtRate(metric, model.p0)}`;
}

/** The ▲▼ rule in words, for the table's key. */
export const EMPHASIS_NOTE = '▲ / ▼: unusually high or low against the portfolio (study z ≥ 2 after overdispersion, and ≥ 15% away; ▲▲ z ≥ 3)';
/** The outlier colours in words, for their key. */
export const OUTLIER_NOTE = 'Outliers by the boxplot rule (beyond 1.5×IQR from the column’s quartiles, across the studies shown): orange above, blue below. Their cells and their marks in the Distribution row take the colour.';

/**
 * The row's key, for its label's tooltip: the encoding, then the outlier colours and ▲▼ when on.
 * @param {DistSettings} settings
 */
export function distKey({ type, out, emph }) {
  const [, name, key] = DIST_TYPES.find(([t]) => t === type) ?? DIST_TYPES[0];
  return [
    `<b>Distribution row: ${esc(name)}</b>`,
    esc(key),
    out && esc(OUTLIER_NOTE),
    emph && esc(EMPHASIS_NOTE),
    '<span class="tip-muted">Click a study’s row or mark to highlight it in every column; click again to clear</span>',
  ]
    .filter(Boolean)
    .join('<br>');
}
