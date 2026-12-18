// @ts-check
// The portfolio table's rules: its rows and their order, and the text of its tooltips and notes. Tooltip
// text is HTML for the shared hover tooltip, and every other string is plain text.
import { esc, fmtInt, fmtPct, fmtMetric, displayLabel, metricLabel, otherNames, noData, DAYS_PER_MONTH, NOT_AVAILABLE } from '../util/format.js';
import { sortRows } from '../data/sort.js';
import { metricTip } from './tooltip.js';

/**
 * @typedef {object} Row
 * @property {'total' | 'bucket' | 'study'} kind
 * @property {any[]} studies
 * @property {string} label
 * @property {number | null} meta The number of studies in a total or group row; a study row has none.
 * @property {string} [date] A study row's snapshot date.
 * @property {(metricId: string) => any} rollup
 * @property {() => any} population
 * @property {(metricId: string) => Array<{ date: string, rate: number | null, nStudies: number, reported?: boolean }>} trend The row's trend, from
 *   its studies' history, off-cycle studies included (#14).
 * @property {any} [study]
 * @property {boolean} [open]
 * @property {Row[]} [children]
 */

/** The Population band's columns: enrolled participants, on by default; screened shows in the hovers only. */
export const POP_COLUMNS = [{ key: 'enroll', long: 'Enrolled', param: 'ParticipantCount', cls: 'pop-last' }];

/**
 * @param {any} pop
 * @param {string} key
 */
export const popValue = (pop, key) => pop[key === 'enroll' ? 'enrolled' : key.slice(4)];

/**
 * A study's enrollment target, `ParticipantTarget` among its Reporting_Groups parameters (#21), or null when it has none
 * above zero. Reporting_Groups values are text, so `"400"` counts.
 * @param {any} study
 * @returns {number | null}
 */
export function enrollTarget(study) {
  const raw = study?.params?.ParticipantTarget;
  const n = typeof raw === 'string' && raw.trim() === '' ? NaN : Number(raw);
  return raw != null && Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * The rows for the store's state: the portfolio total, then one row per study, or one per group-by bucket whose
 * studies open beneath it. Each row memoizes its rollups.
 * @param {any} store
 */
export function tableRows(store) {
  const { state } = store;
  const { sort } = state;
  const filtered = store.filteredStudies();
  /** @type {Map<string, string>} */
  const latest = store.latestFor(filtered);
  const flat = state.groupBy === 'none';
  /**
   * @param {Row['kind']} kind
   * @param {any[]} studies
   * @param {string} label
   * @param {any} meta
   * @returns {Row}
   */
  const makeRow = (kind, studies, label, meta, extra = {}, history = studies) => {
    const cache = new Map();
    let popCache;
    return {
      kind, studies, label, meta, ...extra,
      rollup: (metricId) => {
        if (!cache.has(metricId)) cache.set(metricId, store.rollup(studies, metricId));
        return cache.get(metricId);
      },
      population: () => (popCache ??= store.population(studies)),
      trend: (metricId) => store.trendSeries(metricId, history, kind !== 'study'),
    };
  };
  const studyRow = (/** @type {any} */ s) => makeRow('study', [s], s.StudyID, null, { study: s, date: latest.get(s.StudyID) });
  const sortValue = (/** @type {Row} */ row) => {
    if (sort.key === 'label') return row.label;
    if (sort.key === 'meta') return row.meta;
    if (sort.key === 'enroll') return row.population().enrolled;
    if (sort.key?.startsWith('pop:')) return row.population()[sort.key.slice(4)];
    return row.rollup(sort.key).Rate;
  };
  const sorted = (/** @type {Row[]} */ rows) => sortRows(rows, sort, sortValue);
  const total = makeRow('total', filtered, 'Portfolio total', filtered.length, {}, store.filteredHistory());
  const history = flat ? null : store.historyBuckets();
  const reported = (/** @type {any[]} */ studies) => studies.filter((s) => latest.has(s.StudyID));
  const primary = flat
    ? sorted(reported(filtered).map(studyRow))
    : sorted(
        store.buckets().map((/** @type {any} */ b) =>
          makeRow('bucket', b.studies, String(b.value), b.studies.length, {
            open: !state.collapsed.has(String(b.value)),
            children: sorted(reported(b.studies).map(studyRow)),
          }, history?.get(String(b.value))),
        ),
      );
  return { filtered, latest, flat, total, primary };
}

/** @param {number} n */
export const snapshotNote = (n) => (n === 1 ? '1 study at its latest snapshot' : `${n} studies, each at its latest snapshot`);

/**
 * The pooled counts, the denominator named by the metric's catalog label (#20).
 * @param {any} metric
 * @param {any} rollup
 */
const counts = (metric, rollup) =>
  `${fmtInt(rollup.Numerator)} / ${fmtInt(rollup.Denominator)} <span class="tip-muted">(${esc(metric.Denominator ?? 'denominator')})</span>`;

/**
 * An open cell's tooltip: its row and the metric's label, then the metric's other names (#46).
 * @param {any} rollup
 * @param {any} metric
 * @param {string} label
 * @param {string} [labels] The Metric labels choice.
 */
export function cellTip(rollup, metric, label, labels = 'abbr') {
  const per28 = metric.Display === 'per_28d' && rollup.Rate != null;
  const head = `<b>${esc(label)}</b><br><span class="tip-muted">${esc(otherNames(metric, labels).join(' · '))}</span><br>`;
  if (noData(rollup)) return `${head}${NOT_AVAILABLE}`;
  return (
    head +
    `${esc(fmtMetric(metric, rollup).text)} <span class="tip-muted">— ${esc(displayLabel(metric))}</span><br>` +
    `${counts(metric, rollup)}${per28 ? ` = ${rollup.Rate.toFixed(4)} / day × ${DAYS_PER_MONTH}` : ` = ${fmtPct(rollup.Rate)}`}<br>` +
    `${snapshotNote(rollup.NumStudies)}`
  );
}

/**
 * A folded category's headline tile tooltip.
 * @param {string} rowLabel
 * @param {any} metric
 * @param {any} rollup
 * @param {string} [labels] The Metric labels choice (#46): the label leads, the other names follow.
 */
export function tileTip(rowLabel, metric, rollup, labels = 'abbr') {
  const head = `<b>${esc(rowLabel)} · ${esc(metricLabel(metric, labels))}</b><br><span class="tip-muted">${esc(otherNames(metric, labels).join(' · '))}</span><br>`;
  if (noData(rollup)) return `${head}${NOT_AVAILABLE}`;
  return (
    head +
    `${esc(fmtMetric(metric, rollup).text)} <span class="tip-muted">— ${esc(displayLabel(metric))}</span><br>` +
    counts(metric, rollup)
  );
}

/**
 * A population cell's provenance: all three populations, and how many studies reported.
 * @param {string} label
 * @param {any} pop
 * @param {number} nStudies
 */
export function popTip(label, pop, nStudies) {
  const line = (/** @type {string} */ name, /** @type {any} */ v, /** @type {string} */ param) =>
    `${name}: ${v == null ? '—' : fmtInt(v)} <span class="tip-muted">${param}</span>`;
  return (
    `<b>${esc(label)}</b><br>` +
    `${line('Screened', pop.screened, 'ScreenedCount')}<br>` +
    `${line('Enrolled', pop.enrolled, 'ParticipantCount')}<br>` +
    `${line('Dosed', pop.dosed, 'DosedCount')}<br>` +
    `${snapshotNote(nStudies)}<br><span class="tip-muted">The denominators behind every n (%) column.</span>`
  );
}

/**
 * @param {any} study
 * @param {string} date
 */
export function studyTip(study, date) {
  const p = study.params ?? {};
  const rows = [
    ['Therapeutic area', p.therapeutic_area],
    ['Indication', p.protocol_indication],
    ['Phase', p.phase],
    ['Status', p.status],
    ['Product', p.product],
    ['Screened', p.ScreenedCount],
    ['Enrolled', p.ParticipantCount],
    ['Dosed', p.DosedCount],
  ].filter(([, v]) => v != null);
  return (
    `<b>${esc(study.StudyID)}${p.nickname ? ` · ${esc(p.nickname)}` : ''}</b><br>` +
    rows.map(([k, v]) => `${k}: ${esc(v)}`).join('<br>') +
    `<br>Snapshot: ${esc(date)} (${study.snapshots.length} available)`
  );
}

/**
 * A metric header's tooltip: the glossary entry, without the technical fields, and how the column sorts.
 * @param {any} metric
 */
export const metricHeadTip = (metric) => `${metricTip(metric, { technical: false })}<span class="tip-muted">Click to sort by rate.</span>`;

/** @param {{ long: string, param: string }} column */
export const popHeadTip = ({ long, param }) =>
  `<b>${long}</b> participants — Reporting_Groups ${param}, summed over the studies in the row at their latest snapshots. Click to sort.`;

/** A study as the highlight names it: its ID, then its nickname when it has one (#62). @param {any} study */
export const studyName = (study) => `${study.StudyID}${study.params?.nickname ? ` ${study.params.nickname}` : ''}`;

/**
 * The status line under the table. `highlight` names the highlighted study, shown in bold. `sortNote` names any active
 * sort and its direction, marking a sort whose column isn't shown, such as a hidden metric's, as hidden. With Admin's
 * Cycle notice hidden, the lead counts the studies left out of the cycle, so they're never left out silently (#14).
 * @param {any} store
 * @param {any[]} filtered
 * @param {any[]} metrics
 * @returns {{ lead: string, highlight: string | null, sortNote: string }}
 */
export function tableShowing(store, filtered, metrics) {
  const { state } = store;
  const hl = filtered.find((s) => s.StudyID === state.highlightStudy);
  const { key, dir } = state.sort;
  const flat = state.groupBy === 'none';
  const pop = POP_COLUMNS.find((c) => c.key === key);
  const metric = store.metrics.find((/** @type {any} */ m) => m.MetricID === key);
  /** @type {[string, boolean] | null} */
  const sortedBy =
    key === 'label' ? [flat ? 'Study' : 'Group', true]
    : key === 'meta' ? ['Studies', !flat]
    : pop ? [pop.long, pop.key !== 'enroll' || state.columns.has('enroll')]
    : metric ? [`${metricLabel(metric, state.admin.labels)} rate`, metrics.includes(metric)]
    : null;
  const leftOut = state.admin.cycle === 'hidden' && store.cycle ? store.cycle.offCycle.length + store.cycle.missing.length : 0;
  return {
    lead: `${filtered.length} / ${store.studies.length} studies · ${metrics.length} / ${store.supportedMetrics().length} metrics${leftOut ? ` · ${leftOut} left out of the cycle` : ''}`,
    highlight: hl ? studyName(hl) : null,
    sortNote: sortedBy && dir ? ` · sorted by ${sortedBy[0]}${sortedBy[1] ? '' : ' (hidden)'} ${dir === 'asc' ? '↑' : '↓'}` : '',
  };
}
