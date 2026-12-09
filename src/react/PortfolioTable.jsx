// @ts-check
import { useLayoutEffect, useRef } from 'react';
import { metricTip } from '../app/tooltip.js';
import { fmtInt, fmtRate, metricLabel, metricUnit } from '../util/format.js';
import {
  POP_COLUMNS, MEASURE_LABELS, cellTip, enrollTarget, heatClasses, metricHeadTip, popHeadTip, popTip, popValue, sortMeasure,
  studyTip, tableRows, tableShowing, tileTip,
} from '../app/portfolio-table.js';
import { DIST, OUTLIER_NOTE, diamondSize, distKey, distLabel, distLayout, distModels, distTip, standingOf } from '../app/dist-row.js';
import { MetricValue, Sparkline, studyHref, useHoverTooltip } from './parts.jsx';
/** @typedef {import('../app/portfolio-table.js').Row} Row */

/**
 * E03's ▲ or ▼, doubled for the strongest, before an emphasised value.
 * @param {{ em: { level: number, dir: number } | null }} props
 */
function Glyph({ em }) {
  if (!em) return null;
  const n = em.level > 1 ? 2 : 1;
  const h = 7 * 0.9;
  return (
    <svg className="glyph" width={n * 6 + 1} height={9} aria-hidden="true">
      {Array.from({ length: n }, (_, k) => {
        const x = k * 6;
        const d = em.dir > 0 ? `M${x},${1 + h} L${x + 3.5},1 L${x + 7},${1 + h} Z` : `M${x},1 L${x + 7},1 L${x + 3.5},${1 + h} Z`;
        return <path key={k} d={d} />;
      })}
    </svg>
  );
}

const f1 = (/** @type {number} */ v) => +v.toFixed(1);

/**
 * E03's plot of one metric's spread across the studies, in the Distribution row (dist-row.js): its summary shapes, the
 * portfolio as a line, and a mark per study, the highlighted one a diamond. Every mark, ghosts too, carries its study
 * and its x, so a hover anywhere over the plot can find the nearest study.
 * @param {{ model: import('../app/dist-row.js').DistModel, settings: import('../app/dist-row.js').DistSettings, sel: string | null, width: number }} props
 */
function DistPlot({ model, settings, sel, width: W }) {
  const H = DIST.height;
  const { shapes, line, marks } = distLayout(model, settings.type, { width: W, height: H, out: settings.out, emph: settings.emph, sel });
  const d = diamondSize(H);
  const label = distLabel(model);
  return (
    <svg className="dist" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} data-metric={model.metric.MetricID}>
      <rect className="hit" width={W} height={H} data-sum={label} />
      {shapes.map((sh, i) =>
        sh.kind === 'line' ? (
          <line key={i} className={sh.cls} x1={f1(sh.x1)} x2={f1(sh.x2)} y1={f1(sh.y1)} y2={f1(sh.y2)} />
        ) : (
          <rect key={i} className={sh.cls} x={f1(sh.x)} y={f1(sh.y)} width={f1(sh.w)} height={f1(sh.h)} rx={sh.rx} />
        ),
      )}
      {line != null && <line className="pl" x1={f1(line)} x2={f1(line)} y1={0} y2={H} />}
      {marks.map((mk) => {
        const cls = mk.ghost ? 'gh' : `mk${mk.em ? ' em' : ''}${mk.side > 0 ? ' oh' : mk.side < 0 ? ' ol' : ''}${mk.sel ? ' sel' : ''}`;
        const tip = distTip(model, mk.s, settings, mk.sel);
        const [x, y] = [f1(mk.x), f1(mk.y)];
        return mk.sel ? (
          <path key={mk.s.id} className={cls} data-hl={mk.s.id} data-x={x} data-tip={tip} d={`M${x},${f1(y - d)}L${f1(x + d)},${y}L${x},${f1(y + d)}L${f1(x - d)},${y}Z`} />
        ) : (
          <circle key={mk.s.id} className={cls} data-hl={mk.s.id} data-x={x} data-tip={tip} cx={x} cy={y} r={mk.r} />
        );
      })}
    </svg>
  );
}

/**
 * The study a pointer over a plot points at: the mark under it, or else the study whose value lies nearest, within
 * DIST.near pixels, so a boxplot's hidden studies can be found over its box.
 * @param {Element} svg
 * @param {Element} target
 * @param {number} clientX
 * @returns {Element | null}
 */
function nearestMark(svg, target, clientX) {
  const own = target.closest('.mk[data-hl]');
  if (own) return own;
  const x = clientX - svg.getBoundingClientRect().left;
  let best = /** @type {Element | null} */ (null);
  let gap = DIST.near;
  for (const el of svg.querySelectorAll('[data-hl]')) {
    const d = Math.abs(Number(el.getAttribute('data-x')) - x);
    if (d < gap) [best, gap] = [el, d];
  }
  return best;
}

/**
 * Lights a study's marks in every plot and its row, or clears them (E03's hover linking). It works on the DOM, so a
 * hover re-renders nothing.
 * @param {HTMLElement} host
 * @param {string | null} id
 */
function linkStudy(host, id) {
  for (const el of host.querySelectorAll('svg.dist .on, tr.study.hl')) el.classList.remove('on', 'hl');
  if (!id) return;
  const sel = CSS.escape(id);
  for (const el of host.querySelectorAll(`svg.dist [data-hl="${sel}"], tr.study[data-hl="${sel}"]`)) el.classList.add(el.tagName === 'TR' ? 'hl' : 'on');
}

/**
 * The outlier colours' key, in the Study heading, where the header has room for it.
 * @param {{ tip: string }} props
 */
function OutlierKey({ tip }) {
  return (
    <span className="oleg" data-tip={tip}>
      <i className="hi"></i>above<i className="lo"></i>below
    </span>
  );
}

/**
 * The heatmap's key (#46): its measure, and its four shades from lower to higher, each column shaded within its own
 * range.
 * @param {{ measure: string }} props
 */
function HeatLegend({ measure }) {
  return (
    <div className="heat-legend" data-legend="">
      <span>Heatmap: {measure}, shaded within each column</span>
      <span className="heat-scale">
        lower
        {[1, 2, 3, 4].map((i) => (
          <i key={i} className={`hot${i}`} />
        ))}
        higher
      </span>
    </div>
  );
}

/**
 * The portfolio table: the portfolio total, then a row per study or per group-by bucket. A folded category shows one
 * headline tile per metric (Compact); an open one shows full cells (Detailed and Custom). Clicking a study's name opens its
 * report. Cells and tiles don't link while #25 is on hold (35.12).
 * @param {{ store: any }} props
 */
/** Compact's tile width by metric label (#46): an abbreviation's, then names on two or more lines. @type {Record<string, number>} */
const TILE_WIDTHS = { abbr: 46, short: 92, full: 104 };

export function PortfolioTable({ store }) {
  const ref = useHoverTooltip();
  const tableRef = /** @type {import('react').MutableRefObject<HTMLTableElement | null>} */ (useRef(null));
  const lit = /** @type {import('react').MutableRefObject<string | null>} */ (useRef(null));
  const { state } = store;
  const { sort } = state;
  const heatmap = store.activeHeatmap();
  const metrics = store.visibleMetrics();
  const groups = store.metricCategories(metrics).map((/** @type {any} */ g) => ({ ...g, collapsed: state.view === 'compact' }));
  const { filtered, latest, flat, total, primary } = tableRows(store);
  // E03 stands in for the heatmap: the Distribution row shows each column's spread, and its outliers colour their cells.
  const { dist } = state;
  const models = store.enhanced('E03') ? distModels(store, metrics, filtered, latest) : null;
  const sel = models ? state.highlightStudy : null;
  const heatClass = models ? () => '' : heatClasses(heatmap, metrics, primary);
  const standing = (/** @type {Row} */ row, /** @type {any} */ m) => (models && row.kind === 'study' ? standingOf(models.get(m.MetricID), row.study.StudyID, dist) : null);
  const outClass = (/** @type {{ side: number } | null} */ st) => (st?.side ? (st.side > 0 ? ' oh' : ' ol') : '');
  const measureLabel = MEASURE_LABELS[sortMeasure(heatmap)];
  // Each column's unit under its heading in Detailed, an Admin choice (#46): Custom's cells may show other measures than
  // the unit names, and Compact's headings are tiles. A metric heading's hover names its display either way.
  const units = state.admin.units === 'shown' && state.view === 'detailed';
  // Each metric's label, abbreviation or name (#46); Compact's tiles widen to hold a name on two or more lines.
  const labelOf = (/** @type {any} */ m) => metricLabel(m, state.admin.labels);
  const tile = TILE_WIDTHS[state.admin.labels] ?? TILE_WIDTHS.abbr;
  const shown = (/** @type {string} */ column) => state.columns.has(column);
  const popColumns = POP_COLUMNS.filter((c) => c.key !== 'enroll' || shown('enroll')).map((c, i, all) => ({ ...c, cls: i === all.length - 1 ? 'pop-last' : '' }));
  const statusCell = (/** @type {any} */ study) => shown('status') && <td className="status-col">{study?.params?.status ?? ''}</td>;
  let sparks = 0;

  /** One delegated handler, so a click means the same thing wherever it lands. */
  const onClick = (/** @type {import('react').MouseEvent} */ e) => {
    const target = /** @type {Element} */ (e.target);
    // E03: a plot's study, or a study's row away from its link, highlights it; clicking it again clears it.
    const svg = models && target.closest('svg.dist');
    if (svg) {
      const id = nearestMark(svg, target, e.clientX)?.getAttribute('data-hl');
      if (!id) return;
      store.highlight(id);
      if (store.state.highlightStudy === id) requestAnimationFrame(() => document.querySelector(`.portfolio-table tr.study[data-hl="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }));
      return;
    }
    if (models && target.closest('.oleg')) return;
    const row = models && !target.closest('a[href]') && target.closest('tr.study[data-hl]');
    if (row) return store.highlight(row.getAttribute('data-hl'));
    const bucketCell = target.closest('tr[data-bucket] td.grp');
    if (bucketCell) return store.toggleBucketOpen(/** @type {HTMLElement} */ (bucketCell.parentElement).dataset.bucket);
    const th = target.closest('th[data-sort]');
    if (th instanceof HTMLElement) return store.toggleSort(th.dataset.sort, { numeric: th.dataset.sort !== 'label' });
  };

  /**
   * A sortable header; `label` is its content, and `after` follows its sort arrow.
   * @param {{ k: string, label: import('react').ReactNode, classes?: string, tip?: string, rowSpan?: number, abbr?: string, after?: import('react').ReactNode }} props
   */
  const th = ({ k, label, classes = '', tip, rowSpan, abbr, after }) => {
    const active = sort.key === k;
    return (
      <th key={k} data-sort={k} className={`sortable ${classes} ${active ? 'active' : ''}`} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} data-tip={tip} rowSpan={rowSpan} data-abbr={abbr}>
        {label}
        {active && (
          <span className="si" aria-hidden="true">
            {sort.dir === 'asc' ? '▲' : '▼'}
          </span>
        )}
        {after}
      </th>
    );
  };

  const bandRow = (
    <tr className="band">
      {th({
        k: 'label',
        label: (
          <>
            {models && dist.out && <OutlierKey tip={OUTLIER_NOTE} />}
            {flat ? 'Study' : 'Group'}
          </>
        ),
        classes: 'grp',
        rowSpan: 2,
      })}
      {!flat && th({ k: 'meta', label: 'Studies', rowSpan: 2 })}
      {shown('status') && (
        <th rowSpan={2} className="status-col">
          Status
        </th>
      )}
      {popColumns.length ? (
        <th colSpan={popColumns.length} className="bandh pop gs">
          Population
        </th>
      ) : null}
      {groups.map((/** @type {any} */ g) => {
        const n = g.metrics.length;
        if (!g.collapsed) {
          return (
            <th key={g.category} colSpan={n} className="bandh gs open" data-band={g.category}>
              <span className="btitle">{g.category}</span>
            </th>
          );
        }
        return (
          // The labels sit at the cell's foot, out of its flow, so its width is theirs: tiles 2px apart, 9px in.
          <th key={g.category} rowSpan={2} className="bandh gs closed" data-band={g.category} style={{ minWidth: (tile + 2) * n + 16 }}>
            {g.category}
            <span className="otiles">
              {g.metrics.map((/** @type {any} */ m) => (
                <span key={m.MetricID} className="tlab" data-abbr={m.Abbreviation} data-tip={metricTip(m, { technical: false })}>
                  {labelOf(m)}
                </span>
              ))}
            </span>
          </th>
        );
      })}
    </tr>
  );

  const colRow = (
    <tr className="cols">
      {popColumns.map((col, i) =>
        th({
          k: col.key,
          label: (
            <>
              {col.short}
              {units && <span className="u">n</span>}
            </>
          ),
          classes: `pop ${col.cls} ${i === 0 ? 'gs' : ''}`,
          tip: popHeadTip(col),
        }),
      )}
      {groups
        .filter((/** @type {any} */ g) => !g.collapsed)
        .flatMap((/** @type {any} */ g) =>
          g.metrics.map((/** @type {any} */ m, /** @type {number} */ i) =>
            th({
              k: m.MetricID,
              label: (
                <>
                  {labelOf(m)}
                  {units && <span className="u">{metricUnit(m)}</span>}
                </>
              ),
              classes: `metric${i === 0 ? ' gs' : ''}`,
              tip: metricHeadTip(m, measureLabel),
              abbr: m.Abbreviation,
            }),
          ),
        )}
    </tr>
  );

  /** @param {Row} row */
  const popCells = (row) => {
    const pop = row.population();
    const tip = popTip(row.label, pop, row.studies.filter((s) => latest.has(s.StudyID)).length);
    // A study's enrolled count is shown against its target when it has one; groups and the total show the count alone.
    const target = row.kind === 'study' ? enrollTarget(row.study) : null;
    return popColumns.map(({ key, cls }, i) => {
      const v = popValue(pop, key);
      return (
        <td key={key} className={`pop ${cls} ${i === 0 ? 'gs' : ''}`} data-tip={tip}>
          {v == null ? <span className="muted">—</span> : key === 'enroll' && target != null ? `${fmtInt(v)} / ${fmtInt(target)}` : fmtInt(v)}
        </td>
      );
    });
  };

  /**
   * An open cell: under Detailed the metric's display rule; under Custom the chosen counts and rate, with the trend
   * under them when chosen (#47).
   * @param {Row} row
   * @param {any} metric
   * @param {boolean} first
   */
  const cell = (row, metric, first) => {
    const rollup = row.rollup(metric.MetricID);
    const label = `${row.label} · ${labelOf(metric)}`;
    const { show } = state;
    const custom = state.view === 'custom';
    const st = standing(row, metric);
    const em = st?.em ?? null;
    /** @type {import('react').ReactNode[]} */
    const lines = [];
    if (!custom) {
      lines.push(
        <span key="main" className={`cell-main${em ? ' em' : ''}`}>
          <Glyph em={em} />
          <MetricValue metric={metric} rollup={rollup} />
        </span>,
      );
    } else {
      if (show.has('num') || show.has('den')) {
        const nums = [show.has('num') && fmtInt(rollup.Numerator), show.has('den') && fmtInt(rollup.Denominator)].filter(Boolean);
        lines.push(
          <span key="nums" className="cell-nums">
            {nums.join(' / ')}
          </span>,
        );
      }
      if (show.has('rate')) {
        lines.push(
          <span key="rate" className={`cell-rate ${lines.length ? 'secondary' : ''}${em ? ' em' : ''}`}>
            <Glyph em={em} />
            {fmtRate(metric, rollup.Rate)}
          </span>,
        );
      }
    }
    if (custom && show.has('trend')) lines.push(<Sparkline key="trend" index={sparks++} series={row.trend(metric.MetricID)} label={`${label} trend`} />);
    return (
      <td key={metric.MetricID} className={`metric ${first ? 'gs ' : ''}${heatClass(row, metric)}${outClass(st)}`} data-tip={cellTip(rollup, metric, label, state.admin.labels)}>
        <div className="cell">{lines}</div>
      </td>
    );
  };

  /** @param {Row} row */
  const cells = (row) =>
    groups.flatMap((/** @type {any} */ g) =>
      g.collapsed
        ? [
            <td key={g.category} className="cat gs">
              <span className="otiles">
                {g.metrics.map((/** @type {any} */ m) => {
                  const rollup = row.rollup(m.MetricID);
                  const st = standing(row, m);
                  const em = st?.em ?? null;
                  const className = `otile ${heatClass(row, m)}${em ? ' em' : ''}${outClass(st)}`;
                  const tip = tileTip(row.label, m, rollup, state.admin.labels);
                  return (
                    <span key={m.MetricID} className={className} data-tip={tip}>
                      <Glyph em={em} />
                      {fmtRate(m, rollup.Rate)}
                    </span>
                  );
                })}
              </span>
            </td>,
          ]
        : g.metrics.map((/** @type {any} */ m, /** @type {number} */ i) => cell(row, m, i === 0)),
    );

  /**
   * @param {Row} row
   * @param {boolean} child
   */
  const studyRow = (row, child) => {
    const { study, date = '' } = row;
    const nick = study.params?.nickname;
    const tip = studyTip(study, date);
    return (
      <tr key={`study ${study.StudyID}`} className={`study ${child ? 'child' : ''} ${state.highlightStudy === study.StudyID ? 'sel' : ''}`} data-hl={study.StudyID}>
        <td className="grp">
          <a href={studyHref(store, study.StudyID)} data-study={study.StudyID} className="mono" data-tip={tip}>
            {study.StudyID}
          </a>
          {shown('name') && nick && (
            <span className="nick" data-tip={tip}>
              {nick}
            </span>
          )}
        </td>
        {child && <td className="nstud"></td>}
        {statusCell(study)}
        {popCells(row)}
        {cells(row)}
      </tr>
    );
  };

  /** E03's Distribution row, under the Portfolio total: a plot per metric, or per tile in a folded category. */
  const distRow = () => {
    if (!models || !dist.show) return null;
    const plot = (/** @type {any} */ m, /** @type {number} */ width) => {
      const model = models.get(m.MetricID);
      return model ? <DistPlot model={model} settings={dist} sel={sel} width={width} /> : null;
    };
    return (
      <tr key="dist" className="distrow" data-dist-type={dist.type}>
        <td className="grp" data-tip={distKey(dist)}>
          Distribution
        </td>
        {!flat && <td className="nstud"></td>}
        {shown('status') && <td className="status-col"></td>}
        {popColumns.map(({ key, cls }, i) => (
          <td key={key} className={`pop ${cls} ${i === 0 ? 'gs' : ''}`}></td>
        ))}
        {groups.flatMap((/** @type {any} */ g) =>
          g.collapsed
            ? [
                <td key={g.category} className="cat gs">
                  <span className="otiles">
                    {g.metrics.map((/** @type {any} */ m) => (
                      <span key={m.MetricID} className="dtile">
                        {plot(m, tile)}
                      </span>
                    ))}
                  </span>
                </td>,
              ]
            : g.metrics.map((/** @type {any} */ m, /** @type {number} */ i) => (
                <td key={m.MetricID} className={`metric${i === 0 ? ' gs' : ''}`}>
                  {plot(m, DIST.width)}
                </td>
              )),
        )}
      </tr>
    );
  };

  // Rows are built in document order, so the sparklines are numbered in page order.
  const body = [
    <tr key="total" className="total">
      <td className="grp">Portfolio total</td>
      {!flat && <td className="nstud">{filtered.length}</td>}
      {statusCell(null)}
      {popCells(total)}
      {cells(total)}
    </tr>,
  ];
  const drow = distRow();
  if (drow) body.push(drow);
  for (const row of primary) {
    if (row.kind === 'study') {
      body.push(studyRow(row, false));
      continue;
    }
    body.push(
      <tr key={`bucket ${row.label}`} className={`bucket ${row.open ? 'open' : ''}`} data-bucket={row.label}>
        <td className="grp">
          <span className="tri" aria-hidden="true">
            ▶
          </span>
          {row.label}
        </td>
        <td className="nstud">{row.meta}</td>
        {statusCell(null)}
        {popCells(row)}
        {cells(row)}
      </tr>,
    );
    if (row.open) for (const child of row.children ?? []) body.push(studyRow(child, true));
  }

  /**
   * E03's hover linking. It runs before the shared tooltip's handler, so over a plot it can first point the plot's hit
   * area at the nearest study's tooltip, or at the plot's summary away from every study.
   * @param {import('react').MouseEvent<HTMLDivElement>} e
   */
  const onHover = (e) => {
    const target = /** @type {Element} */ (e.target);
    const svg = target.closest('svg.dist');
    let id = /** @type {string | null} */ (null);
    if (svg) {
      const mk = nearestMark(svg, target, e.clientX);
      const hit = svg.querySelector('rect.hit');
      hit?.setAttribute('data-tip', mk?.getAttribute('data-tip') ?? hit.getAttribute('data-sum') ?? '');
      id = mk?.getAttribute('data-hl') ?? null;
    } else id = target.closest('tr.study[data-hl]')?.getAttribute('data-hl') ?? null;
    if (id === lit.current) return;
    lit.current = id;
    linkStudy(e.currentTarget, id);
  };
  const onLeave = (/** @type {import('react').MouseEvent<HTMLDivElement>} */ e) => {
    lit.current = null;
    linkStudy(e.currentTarget, null);
  };

  // A render replaces the classes the hover added: put them back. And the rows under the header stick beneath it, at
  // the heights it and the Portfolio total have now.
  useLayoutEffect(() => {
    const host = ref.current;
    const table = tableRef.current;
    if (!host || !table) return;
    const vars = ['--band-h', '--stick-0', '--stick-1'];
    if (!models) {
      for (const v of vars) table.style.removeProperty(v);
      return;
    }
    if (lit.current) linkStudy(host, lit.current);
    const height = (/** @type {Element | null | undefined} */ el) => el?.getBoundingClientRect().height ?? 0;
    const head = height(table.tHead);
    const values = [height(table.tHead?.rows[0]), head, head + height(table.tBodies[0]?.rows[0])];
    vars.forEach((v, i) => table.style.setProperty(v, `${values[i]}px`));
  });

  const showing = tableShowing(store, filtered, metrics);
  return (
    <div
      className="portfolio-table"
      ref={ref}
      onClick={onClick}
      onMouseMoveCapture={models ? onHover : undefined}
      onMouseLeave={models ? onLeave : undefined}
      data-dist={models ? '' : undefined}
      data-dist-row={models && dist.show ? '' : undefined}
    >
      <div className="tblwrap">
        <table ref={tableRef} className="po" data-cells={state.view} data-labels={state.admin.labels} style={/** @type {any} */ ({ '--tile': `${tile}px` })}>
          <thead>
            {bandRow}
            {colRow}
          </thead>
          <tbody>{body}</tbody>
        </table>
      </div>
      {!models && state.admin.legend === 'on' && heatmap !== 'none' && <HeatLegend measure={MEASURE_LABELS[heatmap]} />}
      <div className="showing">
        {showing.lead}
        {showing.highlight && (
          <>
            {' · highlighting '}
            <b>{showing.highlight}</b>
          </>
        )}
        {showing.sortNote}
        {models && (
          <span className="dist-note" data-tip={distKey(dist)}>
            {' · click a study to highlight it'}
          </span>
        )}
      </div>
    </div>
  );
}
