// @ts-check
// E03, the header distribution rug (enhancements prototype): each metric's column heading carries a dot per study on
// the column's own scale, with the portfolio as a line, and cells both statistically and materially far from the
// portfolio gain a ▲ or ▼ and bold type. It stands in for the heatmap. The emphasis rule is the design's: a study's z
// against the pooled portfolio rate, scaled down by the metric's overdispersion, at least 2 and at least 15% away from
// the portfolio (3 or more: two arrows). It is derived for the prototype and needs a methods sign-off.
import { DAYS_PER_MONTH, esc, fmtInt, fmtRate } from '../util/format.js';

export const RUG = { width: 60, height: 22, radius: 2.3, laneGap: 5.2, laneStep: 4.6 };
/** The emphasis thresholds: |z| for one and two arrows, and the least relative distance from the portfolio. */
export const EMPHASIS = { z: 2, strong: 3, ratio: 0.15 };

/**
 * @typedef {object} RugStudy
 * @property {string} id
 * @property {string} label
 * @property {number} n
 * @property {number} d
 * @property {number} r
 * @property {number} v The rate on the display scale: per 28 days, or a percentage.
 * @property {number} z0 Chance-only z against the portfolio.
 * @property {number} z z scaled by the metric's overdispersion.
 * @property {number} ratio
 * @property {number} level 0, 1 (▲ or ▼) or 2 (▲▲ or ▼▼).
 * @property {number} dir +1 above the portfolio, −1 below.
 */

/**
 * One metric's rug: every study with a rate, the portfolio's pooled rate, the strip's domain and each study's emphasis.
 * @param {any} metric
 * @param {Array<{ id: string, label?: string, n: number, d: number }>} rows One per study, its pooled counts.
 */
export function rugModel(metric, rows) {
  const per = metric?.Display === 'per_28d';
  const k = per ? DAYS_PER_MONTH : 100;
  const counted = rows.filter((r) => r.d > 0);
  const N = counted.reduce((a, r) => a + r.n, 0);
  const D = counted.reduce((a, r) => a + r.d, 0);
  const p0 = D > 0 ? N / D : null;
  /** @type {RugStudy[]} */
  const studies = counted.map((r) => {
    const rate = r.n / r.d;
    const var0 = p0 == null ? 0 : per ? p0 / r.d : (p0 * (1 - p0)) / r.d;
    const z0 = var0 > 0 && p0 != null ? (rate - p0) / Math.sqrt(var0) : 0;
    return { id: r.id, label: r.label ?? r.id, n: r.n, d: r.d, r: rate, v: rate * k, z0, z: z0, ratio: p0 ? rate / p0 : 1, level: 0, dir: 0 };
  });
  const phi = studies.length ? studies.reduce((a, s) => a + s.z0 * s.z0, 0) / studies.length : 0;
  const sc = phi > 1 ? Math.sqrt(phi) : 1;
  for (const s of studies) {
    s.z = s.z0 / sc;
    s.level = emphasisLevel(s.z, s.ratio);
    s.dir = p0 == null ? 0 : Math.sign(s.r - p0);
  }
  const pv = p0 == null ? null : p0 * k;
  const vs = studies.map((s) => s.v);
  let lo = Math.min(...vs, ...(pv == null ? [] : [pv * 0.75]));
  let hi = Math.max(...vs, ...(pv == null ? [] : [pv * 1.25]));
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) [lo, hi] = [0, 1];
  if (hi === lo) hi = lo + 1;
  const pad = (hi - lo) * 0.06;
  return { metric, per, k, p0, pv, phi, studies, lo: Math.max(0, lo - pad), hi: hi + pad };
}

/**
 * The emphasis level for a study's overdispersion-scaled z and its ratio to the portfolio.
 * @param {number} z
 * @param {number} ratio
 */
export function emphasisLevel(z, ratio) {
  if (Math.abs(z) < EMPHASIS.z || Math.abs(ratio - 1) < EMPHASIS.ratio) return 0;
  return Math.abs(z) >= EMPHASIS.strong ? 2 : 1;
}

/**
 * The scale under a column's heading, low to high.
 * @param {{ per: boolean, lo: number, hi: number }} rug
 */
export const rugScale = ({ per, lo, hi }) => {
  const f = (/** @type {number} */ v) => (per ? `${+v.toPrecision(2)}` : `${+v.toPrecision(3)}%`);
  return `${f(lo)}–${f(hi)}`;
};

/**
 * Where the rug draws each study, lane-stacked so close dots don't overlap, and the portfolio line.
 * @param {ReturnType<typeof rugModel>} rug
 */
export function rugPoints(rug) {
  const { width: W, height: H, laneGap, laneStep } = RUG;
  const x = (/** @type {number} */ v) => Math.max(0, Math.min(1, (v - rug.lo) / (rug.hi - rug.lo))) * W;
  const pts = rug.studies.map((s) => ({ s, x: x(s.v), y: 0 })).sort((a, b) => a.x - b.x);
  /** @type {number[]} */
  const lanes = [];
  for (const p of pts) {
    let L = 0;
    while (lanes[L] != null && p.x - lanes[L] < laneGap) L++;
    lanes[L] = p.x;
    p.y = H - 4 - L * laneStep;
  }
  return { points: pts, line: rug.pv == null ? null : x(rug.pv) };
}

/**
 * Each metric's rug, from the reported studies the table shows.
 * @param {any} store
 * @param {any[]} metrics
 * @param {any[]} studies The filtered studies.
 * @param {Map<string, string>} latest Their latest snapshots.
 * @returns {Map<string, ReturnType<typeof rugModel>>}
 */
export function headerRugs(store, metrics, studies, latest) {
  const reported = studies.filter((s) => latest.has(s.StudyID));
  return new Map(
    metrics.map((m) => [
      m.MetricID,
      rugModel(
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
 * A study's emphasis in a column, or null when it has none.
 * @param {ReturnType<typeof rugModel> | undefined} rug
 * @param {string} studyId
 */
export function emphasisOf(rug, studyId) {
  const s = rug?.studies.find((x) => x.id === studyId);
  return s && s.level ? { level: s.level, dir: s.dir, z: s.z, ratio: s.ratio } : null;
}

/**
 * A rug dot's tooltip.
 * @param {ReturnType<typeof rugModel>} rug
 * @param {RugStudy} s
 */
export function rugTip(rug, s) {
  const pct = Math.round((s.ratio - 1) * 100);
  const em = s.level ? ` → <b>${s.dir > 0 ? '▲ unusually high' : '▼ unusually low'}</b>` : '';
  return (
    `<b>${esc(s.label)} · ${esc(rug.metric.Abbreviation)}</b><br>${fmtRate(rug.metric, s.r)} <span class="tip-muted">${fmtInt(s.n)} / ${fmtInt(s.d)}</span><br>` +
    `Portfolio ${fmtRate(rug.metric, rug.p0)} · ${pct >= 0 ? '+' : '−'}${Math.abs(pct)}%<br>` +
    `Study z ${s.z >= 0 ? '+' : '−'}${Math.abs(s.z).toFixed(1)} <span class="tip-muted">(φ ${rug.phi.toFixed(1)})</span>${em}<br>` +
    `<span class="tip-muted">Hover to find its row; click to bring it into view</span>`
  );
}

/** The emphasis rule in words, for the table's key and a cell's tooltip. */
export const EMPHASIS_NOTE = '▲ / ▼: unusually high or low against the portfolio (study z ≥ 2 after overdispersion, and ≥ 15% away; ▲▲ z ≥ 3)';
