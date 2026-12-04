// @ts-check
import { metricTip } from '../app/tooltip.js';
import { fmtInt, fmtRate, metricLabel, metricUnit } from '../util/format.js';
import {
  POP_COLUMNS, MEASURE_LABELS, cellTip, enrollTarget, heatClasses, metricHeadTip, popHeadTip, popTip, popValue, sortMeasure,
  studyTip, tableRows, tableShowing, tileTip,
} from '../app/portfolio-table.js';
import { EMPHASIS_NOTE, RUG, emphasisOf, headerRugs, rugPoints, rugScale, rugTip } from '../app/header-rug.js';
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

/**
 * E03's dot strip in a metric's heading: a dot per study, the portfolio as a line.
 * @param {{ rug: ReturnType<typeof import('../app/header-rug.js').rugModel> }} props
 */
function Rug({ rug }) {
  const { width: W, height: H, radius } = RUG;
  const { points, line } = rugPoints(rug);
  return (
    <svg className="rug" width={W} height={H} role="img" aria-label={`${rug.metric.Abbreviation} across ${rug.studies.length} studies; scale ${rugScale(rug)}`}>
      <line className="rug-base" x1={0} x2={W} y1={H - 0.5} y2={H - 0.5} />
      {line != null && <line className="rug-line" x1={line} x2={line} y1={0} y2={H} />}
      {points.map(({ s, x, y }) => (
        <circle key={s.id} className={s.level ? 'em' : ''} data-hl={s.id} cx={x.toFixed(1)} cy={y.toFixed(1)} r={radius} data-tip={rugTip(rug, s)} />
      ))}
    </svg>
  );
}

/**
 * Lights a study's dot in every rug and its row, or clears them (E03's hover linking). It works on the DOM, so a hover
 * re-renders nothing.
 * @param {HTMLElement} host
 * @param {string | null} id
 */
function linkStudy(host, id) {
  for (const el of host.querySelectorAll('svg.rug circle.on, tr.study.hl')) el.classList.remove('on', 'hl');
  if (!id) return;
  const sel = CSS.escape(id);
  for (const el of host.querySelectorAll(`svg.rug circle[data-hl="${sel}"]`)) el.classList.add('on');
  for (const el of host.querySelectorAll(`tr.study[data-hl="${sel}"]`)) el.classList.add('hl');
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
  const { state } = store;
  const { sort } = state;
  const heatmap = store.activeHeatmap();
  const metrics = store.visibleMetrics();
  const groups = store.metricCategories(metrics).map((/** @type {any} */ g) => ({ ...g, collapsed: state.view === 'compact' }));
  const { filtered, latest, flat, total, primary } = tableRows(store);
  // E03 stands in for the heatmap: the rugs show each column's spread, and only the outliers are marked.
  const rugs = store.enhanced('E03') ? headerRugs(store, metrics, filtered, latest) : null;
  const heatClass = rugs ? () => '' : heatClasses(heatmap, metrics, primary);
  const emphasis = (/** @type {Row} */ row, /** @type {any} */ m) => (rugs && row.kind === 'study' ? emphasisOf(rugs.get(m.MetricID), row.study.StudyID) : null);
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
    const dot = target.closest('svg.rug circle[data-hl]');
    if (dot) {
      const id = CSS.escape(dot.getAttribute('data-hl') ?? '');
      return document.querySelector(`.portfolio-table tr.study[data-hl="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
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
      {th({ k: 'label', label: flat ? 'Study' : 'Group', classes: 'grp', rowSpan: 2 })}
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
                  {rugs && <Rug rug={/** @type {any} */ (rugs.get(m.MetricID))} />}
                  {labelOf(m)}
                  {units && <span className="u">{metricUnit(m)}</span>}
                </>
              ),
              after: rugs && <span className="sc">{rugScale(/** @type {any} */ (rugs.get(m.MetricID)))}</span>,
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
    const em = emphasis(row, metric);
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
      <td key={metric.MetricID} className={`metric ${first ? 'gs ' : ''}${heatClass(row, metric)}`} data-tip={cellTip(rollup, metric, label, state.admin.labels)}>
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
                  const em = emphasis(row, m);
                  const className = `otile ${heatClass(row, m)}${em ? ' em' : ''}`;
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

  const showing = tableShowing(store, filtered, metrics);
  return (
    <div
      className="portfolio-table"
      ref={ref}
      onClick={onClick}
      onMouseOver={rugs ? (e) => linkStudy(e.currentTarget, /** @type {Element} */ (e.target).closest('tr.study[data-hl], svg.rug circle[data-hl]')?.getAttribute('data-hl') ?? null) : undefined}
      onMouseLeave={rugs ? (e) => linkStudy(e.currentTarget, null) : undefined}
      data-rug={rugs ? '' : undefined}
    >
      <div className="tblwrap">
        <table className="po" data-cells={state.view} data-labels={state.admin.labels} style={/** @type {any} */ ({ '--tile': `${tile}px` })}>
          <thead>
            {bandRow}
            {colRow}
          </thead>
          <tbody>{body}</tbody>
        </table>
      </div>
      {!rugs && state.admin.legend === 'on' && heatmap !== 'none' && <HeatLegend measure={MEASURE_LABELS[heatmap]} />}
      <div className="showing">
        {showing.lead}
        {showing.highlight && (
          <>
            {' · highlighting '}
            <b>{showing.highlight}</b>
          </>
        )}
        {showing.sortNote}
        {rugs && (
          <span className="rug-note" data-tip={EMPHASIS_NOTE}>
            {' · headings: a dot per study, line = portfolio · ▲▼ unusually high or low'}
          </span>
        )}
      </div>
    </div>
  );
}
