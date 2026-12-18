// @ts-check
import { useEffect, useLayoutEffect, useRef } from 'react';
import { reportLink } from '../app/report-links.js';
import { DIST, DIST_SIZES, OUTLIER_RULE, distAbout, distModels, standingOf } from '../app/dist-row.js';
import { metricTip } from '../app/tooltip.js';
import { NOT_AVAILABLE, NOT_AVAILABLE_SHORT, esc, fmtInt, fmtRate, metricLabel, metricUnit, noData } from '../util/format.js';
import {
  POP_COLUMNS, cellTip, enrollTarget, metricHeadTip, popHeadTip, popTip, popValue, studyTip, tableShowing, tileTip,
} from '../app/portfolio-table.js';
import { MetricName, MetricValue, Sparkline, studyHref, useHoverTooltip } from './parts.jsx';
import { DistPlot, Glyph, linkStudy, nearestMark } from './DistPlot.jsx';
/** @typedef {import('../app/portfolio-table.js').Row} Row */

/** @type {CSSStyleSheet | null} */
let measured = null;

/**
 * Fits each band's title to its band (#21), over its columns or, in Compact, its tiles. It wraps between words only; a word still too wide for it first loses
 * its letter-spacing, and if even that doesn't fit, the title keeps to one line ending in "…", its full name its hover.
 * @param {HTMLTableElement} table
 */
function fitBandTitles(table) {
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (table.querySelectorAll('thead th.bandh .btitle'))) {
    const over = () => el.scrollWidth > el.clientWidth + 0.5;
    delete el.dataset.fit;
    delete el.dataset.tip;
    if (!over()) continue;
    el.dataset.fit = 'tight';
    if (!over()) continue;
    el.dataset.fit = 'clip';
    el.dataset.tip = esc(el.textContent ?? '');
  }
}

/**
 * The one-screen page's measures (#62), kept in a stylesheet of their own: they depend on the fonts, so a check of the
 * page's stylesheet can read the page without them. They are, for the table's frame: where the column headings, the Portfolio total and the
 * Distribution row stick, each below the last; their height together and the first column's width, which whatever is
 * scrolled into view clears; the frame's borders and any horizontal scrollbar, which its minimum makes room for; and
 * the height the whole table needs, those included, which caps that minimum.
 * @param {HTMLTableElement} table
 * @param {HTMLElement} frame
 */
function measureStuck(table, frame) {
  const height = (/** @type {Element | null} */ el) => el?.getBoundingClientRect().height ?? 0;
  const [band, head, total, dist] = [height(table.querySelector('thead tr.band')), height(table.tHead), height(table.querySelector('tr.total')), height(table.querySelector('tr.distrow'))];
  const first = table.querySelector('thead th.grp')?.getBoundingClientRect().width ?? 0;
  const chrome = frame.offsetHeight - frame.clientHeight;
  const values = /** @type {Array<[string, number]>} */ ([['--band-h', band], ['--head-h', head], ['--total-h', total], ['--stuck-h', head + total + dist], ['--first-w', first], ['--frame-chrome', chrome], ['--frame-fit', height(table) + chrome]]);
  if (!measured) {
    measured = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, measured];
  }
  measured.replaceSync(`.portfolio-table .tblwrap { ${values.map(([name, px]) => `${name}: ${px}px;`).join(' ')} }`);
}

/**
 * A cell's or tile's link to a detailed report, opened in a new tab (#25). Its accessible name is the value it shows
 * and then `to`, where it leads: words for a screen reader alone, so they take no space and aren't copied with the
 * table. They sit beside the link, not in it: inside, a name computation meets them first as hidden content, and may
 * then skip them when it reaches them by reference.
 * @param {{ id: string, to: string, children: import('react').ReactNode } & import('react').AnchorHTMLAttributes<HTMLAnchorElement>} props
 */
function ReportLink({ id, to, children, ...rest }) {
  return (
    <>
      <a {...rest} id={id} aria-labelledby={`${id} ${id}-to`} target="_blank" rel="noopener">
        {children}
      </a>
      <span id={`${id}-to`} hidden>
        {to}
      </span>
    </>
  );
}

/**
 * The portfolio table: the portfolio total, then a row per study or per group-by bucket. A folded category shows one
 * headline tile per metric (Compact); an open one shows full cells (Detailed and Custom). Clicking a study's name opens its
 * report, and its cells and tiles open their metric's detailed report in a new tab (#25). `children` sit under the
 * status line, such as the cycle notice (#14).
 * @param {{ store: any, rows: ReturnType<typeof import('../app/portfolio-table.js').tableRows>, children?: import('react').ReactNode }} props
 */
/** Compact's tile width by metric label (#46): an abbreviation's, then names on two or more lines. @type {Record<string, number>} */
const TILE_WIDTHS = { abbr: 46, short: 92, full: 104 };
/** A tile value's character width (IBM Plex Mono at 12px), and the room a tile's ▲▼ takes before it (#62). */
const TILE_CHAR = 7.2;
const TILE_GLYPH = 7;

export function PortfolioTable({ store, rows, children }) {
  const ref = useHoverTooltip();
  const { state } = store;
  const { sort } = state;
  const metrics = store.visibleMetrics();
  const groups = store.metricCategories(metrics).map((/** @type {any} */ g) => ({ ...g, collapsed: state.view === 'compact' }));
  const { filtered, latest, flat, total, primary } = rows;
  const tableRef = useRef(/** @type {HTMLTableElement | null} */ (null));
  const frameRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const lit = useRef(/** @type {string | null} */ (null));
  // The Distribution row's plots and the outliers they find (#62).
  const models = distModels(metrics, rows);
  const out = state.dout === 'on';
  const emph = state.demph === 'on';
  const plotHeight = DIST_SIZES.find(([size]) => size === state.dsize)?.[2] ?? DIST.height;
  /** @param {Row} row @param {any} metric */
  const standing = (row, metric) => (row.kind === 'study' ? standingOf(models.get(metric.MetricID), row.study.StudyID, { out, emph }) : null);
  const outClass = (/** @type {{ side: number } | null} */ st) => (st?.side ? (st.side > 0 ? ' oh' : ' ol') : '');
  // Each column's unit under its heading in Detailed, an Admin choice (#46): Custom's cells may show other measures than
  // the unit names, and Compact's headings are tiles. A metric heading's hover names its display either way.
  const units = state.admin.units === 'shown' && state.view === 'detailed';
  // Each metric's label, abbreviation or name (#46); Compact's tiles widen to hold a name on two or more lines. Where
  // every metric shown falls back to its abbreviation, the table keeps the abbreviations' layout.
  const labelOf = (/** @type {any} */ m) => metricLabel(m, state.admin.labels);
  const layout = metrics.some((/** @type {any} */ m) => labelOf(m) !== m.Abbreviation) ? state.admin.labels : 'abbr';
  // An abbreviation's tile widens 5px while ▲▼ marks are on, so a marked value of up to six characters keeps its ▲ or ▼
  // inline (#62); the wider labels have the room already.
  const labelWidth = TILE_WIDTHS[layout] ?? TILE_WIDTHS.abbr;
  const tile = labelWidth + (emph && labelWidth === TILE_WIDTHS.abbr ? 5 : 0);
  const shown = (/** @type {string} */ column) => state.columns.has(column);
  const popColumns = POP_COLUMNS.filter((c) => c.key !== 'enroll' || shown('enroll')).map((c, i, all) => ({ ...c, cls: i === all.length - 1 ? 'pop-last' : '' }));
  const statusCell = (/** @type {any} */ study) => shown('status') && <td className="status-col">{study?.params?.status ?? ''}</td>;
  let sparks = 0;
  let links = 0;

  /** One delegated handler, so a click means the same thing wherever it lands. */
  const onClick = (/** @type {import('react').MouseEvent} */ e) => {
    const target = /** @type {Element} */ (e.target);
    // A plot highlights the study nearest the pointer and brings its row into view; a study's row, away from its links,
    // highlights the study, or clears it when it is the one highlighted (#62).
    const svg = target.closest('svg.dist');
    if (svg) {
      const id = nearestMark(svg, e.clientX, e.clientY)?.getAttribute('data-study');
      if (!id) return;
      store.highlight(id, { toggle: false });
      requestAnimationFrame(() => tableRef.current?.querySelector(`tr.study[data-hl="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }));
      return;
    }
    const row = !target.closest('a[href]') && target.closest('tr.study[data-hl]');
    if (row) return store.highlight(row.getAttribute('data-hl'));
    const bucketCell = target.closest('tr[data-bucket] td.grp');
    if (bucketCell) return store.toggleBucketOpen(/** @type {HTMLElement} */ (bucketCell.parentElement).dataset.bucket);
    const th = target.closest('th[data-sort]');
    if (th instanceof HTMLElement) return store.toggleSort(th.dataset.sort, { numeric: th.dataset.sort !== 'label' });
  };

  /**
   * A sortable header; `label` is its content.
   * @param {{ k: string, label: import('react').ReactNode, classes?: string, tip?: string, rowSpan?: number, abbr?: string }} props
   */
  const th = ({ k, label, classes = '', tip, rowSpan, abbr }) => {
    const active = sort.key === k;
    return (
      <th key={k} data-sort={k} className={`sortable ${classes} ${active ? 'active' : ''}`} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} data-tip={tip} rowSpan={rowSpan} data-abbr={abbr}>
        {label}
        {active && (
          <span className="si" aria-hidden="true">
            {sort.dir === 'asc' ? '▲' : '▼'}
          </span>
        )}
      </th>
    );
  };

  // Every other metric group, for the Admin panel's Group tint (#58).
  const altGroups = new Set(groups.filter((/** @type {any} */ _, /** @type {number} */ i) => i % 2 === 1).map((/** @type {any} */ g) => g.category));
  const altMetrics = new Set(groups.filter((/** @type {any} */ g) => altGroups.has(g.category)).flatMap((/** @type {any} */ g) => g.metrics.map((/** @type {any} */ m) => m.MetricID)));
  const alt = (/** @type {boolean} */ on) => (on ? ' alt' : '');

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
            <th key={g.category} colSpan={n} className={`bandh gs open${alt(altGroups.has(g.category))}`} data-band={g.category}>
              <span className="btitle">{g.category}</span>
            </th>
          );
        }
        return (
          // The labels sit at the cell's foot, out of its flow, so its width is theirs: tiles 2px apart, 9px in.
          <th key={g.category} rowSpan={2} className={`bandh gs closed${alt(altGroups.has(g.category))}`} data-band={g.category} style={/** @type {any} */ ({ minWidth: (tile + 2) * n + 16, '--tiles-w': `${(tile + 2) * n - 2}px` })}>
            <span className="btitle">{g.category}</span>
            <span className="otiles">
              {g.metrics.map((/** @type {any} */ m) => (
                <span key={m.MetricID} className="tlab" data-abbr={m.Abbreviation} data-tip={metricTip(m, { technical: false })}>
                  <MetricName text={labelOf(m)} />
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
              {col.long}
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
                  <MetricName text={labelOf(m)} />
                  {units && <span className="u">{metricUnit(m)}</span>}
                </>
              ),
              classes: `metric${i === 0 ? ' gs' : ''}${alt(altMetrics.has(m.MetricID))}`,
              tip: metricHeadTip(m),
              abbr: m.Abbreviation,
            }),
          ),
        )}
    </tr>
  );

  /**
   * A study row's link to the metric's detailed report for that study, or null. Totals and groups never link.
   * @param {Row} row
   * @param {any} metric
   */
  const linkFor = (row, metric) => (row.kind === 'study' ? reportLink(metric, store.reportBase, location.href, row.study.StudyID) : null);

  /**
   * Where a study row's link leads, for its accessible name.
   * @param {Row} row
   * @param {any} metric
   */
  const linkTo = (row, metric) => `${metricLabel(metric, 'full')} detailed report for ${row.label}, opens in a new tab`;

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
    /** @type {import('react').ReactNode[]} */
    const lines = [];
    const st = standing(row, metric);
    const em = st?.em ?? 0;
    if (!custom) {
      lines.push(
        <span key="main" className={`cell-main${em ? ' em' : ''}`}>
          {em ? <Glyph dir={em} /> : null}
          <MetricValue metric={metric} rollup={rollup} />
        </span>,
      );
    } else if (noData(rollup) && (show.has('num') || show.has('den') || show.has('rate'))) {
      lines.push(
        <span key="na" className="cell-na muted na">
          {NOT_AVAILABLE}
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
            {em ? <Glyph dir={em} /> : null}
            {fmtRate(metric, rollup.Rate)}
          </span>,
        );
      }
    }
    if (custom && show.has('trend')) lines.push(<Sparkline key="trend" index={sparks++} series={row.trend(metric.MetricID)} label={`${label} trend`} />);
    // Only a rate and a single count make a pair to set side by side; with both counts the rate stays beneath (#47).
    const beside = custom && state.pct === 'beside' && show.has('rate') && show.has('num') !== show.has('den');
    const className = beside ? 'cell beside' : 'cell';
    // Custom with no measure chosen shows nothing, and a cell with nothing to click doesn't link (#25).
    const href = lines.length ? linkFor(row, metric) : null;
    return (
      <td key={metric.MetricID} className={`metric ${first ? 'gs ' : ''}${alt(altMetrics.has(metric.MetricID))}${outClass(st)}`} data-tip={cellTip(rollup, metric, label, state.admin.labels)}>
        {href ? (
          <ReportLink id={`report-link-${links++}`} to={linkTo(row, metric)} className={className} href={href}>
            {lines}
          </ReportLink>
        ) : (
          <div className={className}>{lines}</div>
        )}
      </td>
    );
  };

  /** @param {Row} row */
  const cells = (row) =>
    groups.flatMap((/** @type {any} */ g) =>
      g.collapsed
        ? [
            <td key={g.category} className={`cat gs${alt(altGroups.has(g.category))}`}>
              <span className="otiles">
                {g.metrics.map((/** @type {any} */ m) => {
                  const rollup = row.rollup(m.MetricID);
                  const st = standing(row, m);
                  const em = st?.em ?? 0;
                  const none = noData(rollup);
                  const text = none ? NOT_AVAILABLE_SHORT : fmtRate(m, rollup.Rate);
                  // A marked value too long to share its tile with ▲▼ keeps the tile's width, its ▲▼ in the corner.
                  const cramped = em && text.length * TILE_CHAR + TILE_GLYPH > tile;
                  const className = `otile${em ? ' em' : ''}${cramped ? ' cramped' : ''}${none ? ' na' : ''}${outClass(st)}`;
                  const value = (
                    <>
                      {em ? <Glyph dir={em} /> : null}
                      {text}
                    </>
                  );
                  const tip = tileTip(row.label, m, rollup, state.admin.labels);
                  const href = linkFor(row, m);
                  return href ? (
                    <ReportLink key={m.MetricID} id={`report-link-${links++}`} to={linkTo(row, m)} className={className} data-tip={tip} href={href}>
                      {value}
                    </ReportLink>
                  ) : (
                    <span key={m.MetricID} className={className} data-tip={tip}>
                      {value}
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
   * @param {boolean} stripe every other study row of a run, for the Admin panel's Row stripes (#58)
   */
  const studyRow = (row, child, stripe) => {
    const { study, date = '' } = row;
    const nick = study.params?.nickname;
    const tip = studyTip(study, date);
    return (
      <tr key={`study ${study.StudyID}`} className={`study ${child ? 'child' : ''} ${state.highlightStudy === study.StudyID ? 'sel' : ''}${stripe ? ' stripe' : ''}`} data-hl={study.StudyID}>
        <td className="grp">
          <span className="sname">
            <a href={studyHref(store, study.StudyID)} data-study={study.StudyID} className="mono" data-tip={tip}>
              {study.StudyID}
            </a>
            {shown('name') && nick && (
              <span className="nick" data-tip={tip}>
                {nick}
              </span>
            )}
          </span>
        </td>
        {child && <td className="nstud"></td>}
        {statusCell(study)}
        {popCells(row)}
        {cells(row)}
      </tr>
    );
  };

  // Rows are built in document order, so the sparklines and links are numbered in page order.
  const body = [
    <tr key="total" className="total">
      <td className="grp">Portfolio total</td>
      {!flat && <td className="nstud">{filtered.length}</td>}
      {statusCell(null)}
      {popCells(total)}
      {cells(total)}
    </tr>,
  ];
  if (state.dist === 'shown') {
    const plot = (/** @type {any} */ m, /** @type {number} */ width) => <DistPlot model={/** @type {any} */ (models.get(m.MetricID))} name={labelOf(m)} type={state.dtype} out={out} emph={emph} sel={state.highlightStudy} width={width} height={plotHeight} />;
    body.push(
      <tr key="dist" className="distrow">
        <td className="grp" tabIndex={0} data-tip={esc(distAbout(state.dtype))} aria-describedby="dist-about">Distribution</td>
        {!flat && <td className="nstud"></td>}
        {statusCell(null)}
        {popColumns.map(({ key, cls }, i) => (
          <td key={key} className={`pop ${cls} ${i === 0 ? 'gs' : ''}`}></td>
        ))}
        {groups.flatMap((/** @type {any} */ g) =>
          g.collapsed
            ? [
                <td key={g.category} className={`cat gs${alt(altGroups.has(g.category))}`}>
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
                <td key={m.MetricID} className={`metric${i === 0 ? ' gs' : ''}${alt(altMetrics.has(m.MetricID))}`}>
                  {plot(m, DIST.width)}
                </td>
              )),
        )}
      </tr>,
    );
  }
  let studies = 0;
  for (const row of primary) {
    if (row.kind === 'study') {
      body.push(studyRow(row, false, studies++ % 2 === 1));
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
    if (row.open) (row.children ?? []).forEach((/** @type {Row} */ child, /** @type {number} */ i) => body.push(studyRow(child, true, i % 2 === 1)));
  }

  // Hovering a study's row lights its marks in every plot, and hovering a plot lights its nearest study's row and gives
  // that mark's hover, or the plot's summary away from every mark (#62). This listener sits on the table, so it runs
  // before the shared tooltip's on the host and can point the plot's hover at the right text first.
  useEffect(() => {
    const table = tableRef.current;
    if (!table) return;
    const move = (/** @type {MouseEvent} */ e) => {
      const target = /** @type {Element} */ (e.target);
      const svg = target.closest('svg.dist');
      let id = /** @type {string | null} */ (null);
      if (svg) {
        const mark = nearestMark(svg, e.clientX, e.clientY);
        const hit = svg.querySelector('rect.hit');
        hit?.setAttribute('data-tip', mark?.getAttribute('data-tip') ?? hit.getAttribute('data-sum') ?? '');
        id = mark?.getAttribute('data-study') ?? null;
      } else id = target.closest('tr.study[data-hl]')?.getAttribute('data-hl') ?? null;
      if (id === lit.current) return;
      lit.current = id;
      linkStudy(table, id);
    };
    const leave = () => {
      lit.current = null;
      linkStudy(table, null);
    };
    table.addEventListener('mousemove', move);
    table.addEventListener('mouseleave', leave);
    return () => {
      table.removeEventListener('mousemove', move);
      table.removeEventListener('mouseleave', leave);
    };
  }, []);
  // A render resets the classes the hover added: put them back.
  useLayoutEffect(() => {
    if (lit.current && tableRef.current) linkStudy(tableRef.current, lit.current);
  });
  // The stuck rows' offsets, after every render, and whenever the table or its frame resizes without one, as when fonts
  // load or the window narrows. A resize is measured in the next frame: the measures set the frame's minimum height, so
  // measuring at once would resize the frame being observed.
  useLayoutEffect(() => {
    if (!tableRef.current || !frameRef.current) return;
    fitBandTitles(tableRef.current);
    measureStuck(tableRef.current, frameRef.current);
  });
  useEffect(() => {
    const [table, frame] = [tableRef.current, frameRef.current];
    if (!table || !frame) return;
    let queued = 0;
    const observer = new ResizeObserver(() => {
      if (!queued) queued = requestAnimationFrame(() => {
        queued = 0;
        fitBandTitles(table);
        measureStuck(table, frame);
      });
    });
    observer.observe(table);
    observer.observe(frame);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(queued);
    };
  }, []);

  const showing = tableShowing(store, filtered, metrics);
  return (
    <div className="portfolio-table" ref={ref} onClick={onClick}>
      <div className="tblwrap" ref={frameRef}>
        <table ref={tableRef} className="po" data-cells={state.view} data-pct={state.pct} data-labels={layout} data-grouptint={state.admin.grouptint} data-stripes={state.admin.stripes} style={/** @type {any} */ ({ '--tile': `${tile}px` })}>
          <thead>
            {bandRow}
            {colRow}
          </thead>
          <tbody>{body}</tbody>
        </table>
      </div>
      {state.dist === 'shown' && <span id="dist-about" hidden>{distAbout(state.dtype)}</span>}
      <div className="showing">
        {showing.lead}
        {showing.highlight && (
          <>
            {' · highlighting '}
            <b>{showing.highlight}</b>
          </>
        )}
        {showing.sortNote}
        {out && (
          <span className="oleg" data-tip={OUTLIER_RULE}>
            {' · outliers '}
            <i className="hi" />
            {'above '}
            <i className="lo" />
            below
          </span>
        )}
      </div>
      {children}
    </div>
  );
}
