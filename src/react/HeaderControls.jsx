// @ts-check
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { attachHoverTooltip, hideTooltip } from '../app/tooltip.js';
import { COLUMN_OPTIONS, DIST_ROW_CHOICES, FILTER_LABELS, filterPreview, GROUP_BY_OPTIONS, ON_OFF, PCT_LAYOUTS, SHOW_OPTIONS, STRIP_CHOICES, VIEWS, VIEW_HINTS } from '../app/portfolio-controls.js';
import { DIST_SIZES, DIST_TYPES } from '../app/dist-row.js';
import { studyName } from '../app/portfolio-table.js';
import { AdminMenu } from './AdminPanel.jsx';
import { metricLabel, otherNames } from '../util/format.js';
import { useDismiss } from './parts.jsx';
import { ConfigPop, useReorder } from './ConfigShell.jsx';
/** @typedef {import('./ConfigShell.jsx').Movable} Movable */

/** The study filter comes first (#22). */
const FILTER_ORDER = ['study', 'product', 'therapeutic_area', 'phase', 'status'];

/**
 * The choices for one filter: each value as a toggle chip, or each study as a checkbox.
 * @param {{ store: any, param: string, values: string[] }} props
 */
function FilterChoices({ store, param, values }) {
  const { state } = store;
  const selected = state.filters[param];
  const uid = useId();
  const countOf = store.countsIfToggled(param);
  /** @param {string} v */
  const preview = (v) => {
    const on = selected.has(v);
    return filterPreview(param, v, { on, others: selected.size > (on ? 1 : 0), count: countOf(v), total: store.studies.length });
  };
  /** Each value's preview, as its control's accessible description. @param {number} i */
  const described = (i) => `${uid}${param}-${i}`;
  /** @param {string} v */
  const toggle = (v) => {
    hideTooltip();
    store.toggleFilter(param, v);
  };
  if (param === 'study') {
    return (
      <div className="study-opts">
        {store.studies.map((/** @type {any} */ st, /** @type {number} */ i) => {
          const p = preview(st.StudyID);
          return (
            <Fragment key={st.StudyID}>
              <label className="study-opt" data-tip={p.tip}>
                <input type="checkbox" data-filter="study" data-value={st.StudyID} checked={state.filters.study.has(st.StudyID)} aria-describedby={described(i)} onChange={() => toggle(st.StudyID)} />
                <span className="mono">{st.StudyID}</span>
                <span className="mname">{st.params?.nickname ?? ''}</span>
              </label>
              <span id={described(i)} hidden>
                {p.text}
              </span>
            </Fragment>
          );
        })}
      </div>
    );
  }
  return (
    <div className="chips">
      {values.map((v, i) => {
        const p = preview(v);
        return (
          <Fragment key={v}>
            <button type="button" className={`chip ${state.filters[param].has(v) ? 'on' : ''}`} data-filter={param} data-value={v} aria-pressed={state.filters[param].has(v)} aria-describedby={described(i)} data-tip={p.tip} onClick={() => toggle(v)}>
              {v}
            </button>
            <span id={described(i)} hidden>
              {p.text}
            </span>
          </Fragment>
        );
      })}
    </div>
  );
}

/**
 * One of Config's settings as a row of buttons, the chosen one pressed; each button carries `data-<key>` with its value.
 * @param {{ store: any, label: string, k: string, choices: Array<Array<string | number>>, disabled?: boolean }} props
 */
function Choice({ store, label, k, choices, disabled = false }) {
  const value = store.state[k];
  return (
    <div className="ctl">
      <label>{label}</label>
      <div className="seg" role="group" aria-label={label}>
        {choices.map(([v, text]) => (
          <button key={v} type="button" {...{ [`data-${k}`]: v }} aria-pressed={value === v} className={value === v ? 'on' : ''} disabled={disabled} onClick={() => store.set(k, v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Config (#47), by what it changes: on the left the overview strip (#61), the cells, then the Distribution row (#62), the Cell display with Custom's own choices under it; on the
 * right the columns, the optional study columns (#21) and the metrics. Each configured group's heading carries a checkbox
 * over its metrics' own: ticked when all are on, half-ticked when some are, clear when none are; its band shows while
 * any is on. Configured groups start closed behind a caret, so the two sides balance; which are open isn't part of the
 * view. Grips reorder the metrics within their groups, and the groups (#56).
 * @param {{ store: any }} props
 */
function ConfigPanel({ store }) {
  const { state } = store;
  const { labels } = state.admin;
  const supported = store.supportedMetrics();
  const toggleable = new Set(store.groupNames());
  const reorder = useReorder('grip-help');
  const [opened, setOpened] = useState(() => new Set());
  const toggleOpen = (/** @type {string} */ name) =>
    setOpened((was) => {
      const next = new Set(was);
      next.has(name) ? next.delete(name) : next.add(name);
      return next;
    });
  return (
    <>
      <div className="cfg-left">
        <div className="cfg-col" data-sec="overview">
          <Choice store={store} label="Overview strip" k="strip" choices={STRIP_CHOICES} />
        </div>
        <div className="cfg-col" data-sec="cells">
          <h3 className="cfg-sec">Cells</h3>
          <div className="ctl">
            <label>Cell display</label>
            <div className="seg" role="group" aria-label="Cell display">
              {VIEWS.map(([value, label]) => (
                <button key={value} type="button" data-display={value} aria-pressed={state.view === value} className={state.view === value ? 'on' : ''} onClick={() => store.set('view', value)}>
                  {label}
                </button>
              ))}
            </div>
            <p className="sb-hint">{VIEW_HINTS[state.view]}</p>
          </div>
          {state.view !== 'compact' && (
            <div className="ctl sub">
              <label>Value and percentage</label>
              <div className="seg" role="group" aria-label="Value and percentage">
                {PCT_LAYOUTS.map(([value, label]) => (
                  <button key={value} type="button" data-pct={value} aria-pressed={state.pct === value} className={state.pct === value ? 'on' : ''} onClick={() => store.set('pct', value)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {state.view === 'custom' && (
            <div className="ctl sub">
              <label>Show in each cell</label>
              <div className="chips">
                {SHOW_OPTIONS.map(([k, label]) => (
                  <button key={k} type="button" className={`chip ${state.show.has(k) ? 'on' : ''}`} data-show={k} aria-pressed={state.show.has(k)} onClick={() => store.toggleShow(k)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="cfg-col" data-sec="distribution">
          <h3 className="cfg-sec">Distribution</h3>
          <div className="cfg-pair">
            <Choice store={store} label="Row" k="dist" choices={DIST_ROW_CHOICES} />
            <div className="ctl">
              <label htmlFor="dist-type">Type</label>
              <select id="dist-type" data-dtype="" value={state.dtype} disabled={state.dist === 'hidden'} onChange={(e) => store.set('dtype', e.target.value)}>
                {DIST_TYPES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <Choice store={store} label="Size" k="dsize" choices={DIST_SIZES} disabled={state.dist === 'hidden'} />
          <div className="cfg-pair">
            <Choice store={store} label="Outlier colors" k="dout" choices={ON_OFF} />
            <Choice store={store} label="▲▼ marks" k="demph" choices={ON_OFF} />
          </div>
          <div className="ctl">
            <label htmlFor="dist-highlight">Highlight study</label>
            <select id="dist-highlight" data-highlight="" value={state.highlightStudy ?? ''} onChange={(e) => store.highlight(e.target.value || null)}>
              <option value="">None</option>
              {store.tableStudies().map((/** @type {any} */ s) => (
                <option key={s.StudyID} value={s.StudyID}>
                  {studyName(s)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
      <div className="cfg-col" data-sec="columns">
        <h3 className="cfg-sec">Columns</h3>
        <div className="ctl">
          <label>Study columns</label>
          <div className="chips">
            {COLUMN_OPTIONS.map(([k, label]) => (
              <button key={k} type="button" className={`chip ${state.columns.has(k) ? 'on' : ''}`} data-column={k} aria-pressed={state.columns.has(k)} onClick={() => store.toggleColumn(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="ctl">
          <label>Metrics</label>
        </div>
        <div className="metric-list" ref={reorder.list} onDragOver={reorder.over} onDragLeave={reorder.leave}>
          {store.metricCategories(supported).map((/** @type {any} */ g, /** @type {number} */ i, /** @type {any[]} */ all) => {
            const on = g.metrics.filter((/** @type {any} */ m) => !state.hiddenMetrics.has(m.MetricID)).length;
            const grouped = toggleable.has(g.category);
            const open = !grouped || opened.has(g.category);
            /** @type {Movable} */
            const group = { row: `g:${g.category}`, name: g.category, from: i, count: all.length, where: 'groups', group: g.category, metric: false, apply: (to) => store.moveGroup(g.category, to) };
            return (
              <div key={g.category} className="mgroup" {...(grouped ? reorder.row(group) : {})}>
                <div className="mgroup-head">
                  {grouped && reorder.grip(group)}
                  {grouped && (
                    <button type="button" className="mgroup-caret" data-expand={g.category} aria-expanded={open} aria-controls={`mgroup-${i}`} aria-label={`${g.category}'s metrics`} onClick={() => toggleOpen(g.category)} />
                  )}
                  {grouped ? (
                    <label className="mgroup-toggle">
                      <input
                        type="checkbox"
                        data-group={g.category}
                        checked={on === g.metrics.length}
                        ref={(el) => void (el && (el.indeterminate = on > 0 && on < g.metrics.length))}
                        onChange={() => store.toggleGroup(g.category)}
                      />
                      <span>{g.category}</span>
                    </label>
                  ) : (
                    <span>{g.category}</span>
                  )}
                  <span className="cnt">
                    {on}/{g.metrics.length} selected
                  </span>
                </div>
                <div className={`mgroup-body ${grouped ? 'nested' : ''}`} id={`mgroup-${i}`} hidden={!open}>
                  {g.metrics.map((/** @type {any} */ m, /** @type {number} */ j) => {
                    /** @type {Movable} */
                    const metric = { row: `m:${m.MetricID}`, name: metricLabel(m, labels), from: j, count: g.metrics.length, where: `in ${g.category}`, group: g.category, metric: true, apply: (to) => store.moveMetric(m.MetricID, to) };
                    return (
                      <div key={m.MetricID} className="mrow" {...reorder.row(metric)}>
                        {reorder.grip(metric)}
                        <label className="metric-opt" title={m.Metric}>
                          <input type="checkbox" data-metric={m.MetricID} checked={!state.hiddenMetrics.has(m.MetricID)} onChange={() => store.toggleMetric(m.MetricID)} />
                          {/* Its label first (#46), then the first of its other names: its full name, or its abbreviation. */}
                          <span className={labels === 'abbr' ? 'mono' : 'mlabel'}>{metricLabel(m, labels)}</span>
                          <span className="mname">{otherNames(m, labels)[0] ?? ''}</span>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        <p id="grip-help" className="sb-hint">
          Drag a grip, or focus it and press ↑ or ↓, to move.
        </p>
        <p className="sr-only" role="status" data-said="">
          {reorder.said}
        </p>
      </div>
    </>
  );
}

/**
 * The portfolio's controls in the page header (#22, #24): the Filters & grouping bar, collapsed whenever the report
 * opens, then one group of buttons that never splits: Filters & grouping, Config, Reset and Admin (#46). The bar sits
 * beside the buttons when there's room and drops to its own row beneath them when there isn't. Opened, it shows a chip
 * per filter that has choices, each opening them, then Group rows by. One popover is open at a time; a click elsewhere
 * or Escape closes it. Every control stays in the page while hidden, so the view's state is all there. A button the
 * configuration hides isn't drawn, and without Filters & grouping neither is its bar.
 * @param {{ store: any }} props
 */
function Controls({ store }) {
  const [filtersShown, setFiltersShown] = useState(false);
  const [open, setOpen] = useState(/** @type {string | null} */ (null));
  const ref = useRef(/** @type {HTMLDivElement | null} */ (null));
  useDismiss(ref, () => setOpen(null));
  const toggle = (/** @type {string} */ name) => setOpen((o) => (o === name ? null : name));
  const { state } = store;
  const options = store.filterOptions();
  const active = store.activeFilterCount();
  const side = state.admin.cfgpanel === 'side';
  const shown = store.buttons;
  if (!Object.values(shown).some(Boolean)) return null;
  return (
    <div className="hctl" ref={ref}>
      {shown.filters && <div className="filter-bar" role="group" aria-label="Filters and grouping" hidden={!filtersShown}>
        {FILTER_ORDER.filter((param) => options[param].length > 0).map((param) => {
          const n = state.filters[param].size;
          const name = `filter:${param}`;
          return (
            <div key={param} className="popwrap">
              <button type="button" className={`chip fchip ${n ? 'on' : ''}`} data-open={name} aria-expanded={open === name} onClick={() => toggle(name)}>
                {FILTER_LABELS[param]}
                {n > 0 && <span className="cnt">{n}</span>}
              </button>
              <div className="hpop filter-pop" data-pop={name} role="group" aria-label={FILTER_LABELS[param]} hidden={open !== name}>
                <FilterChoices store={store} param={param} values={options[param]} />
              </div>
            </div>
          );
        })}
        {active > 0 && (
          <button type="button" className="linkbtn" data-clear="" onClick={() => store.clearFilters()}>
            Clear filters
          </button>
        )}
        <label className="fbar-group">
          Group rows by
          <select data-groupby="" value={state.groupBy} onChange={(e) => store.set('groupBy', e.target.value)}>
            {GROUP_BY_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>}
      <div className="hbtns">
        {shown.filters && <button
          type="button"
          className={`hbtn ${active ? 'on' : ''}`}
          data-open="filters"
          aria-expanded={filtersShown}
          onClick={() => {
            setFiltersShown((v) => !v);
            setOpen(null);
          }}
        >
          Filters &amp; grouping
          {active > 0 && <span className="badge">{active}</span>}
        </button>}
        {shown.config && <ConfigPop side={side} open={open === 'config'} onToggle={() => toggle('config')} onClose={() => setOpen(null)}>
          <ConfigPanel store={store} />
        </ConfigPop>}
        {shown.reset && <button type="button" className="hbtn" data-reset="" data-tip="Return the portfolio's view to its defaults." onClick={() => store.reset()}>
          Reset
        </button>}
        {shown.admin && <AdminMenu admin={state.admin} onChange={(key, value) => store.setAdmin(key, value)} onOpen={() => setOpen(null)} />}
      </div>
    </div>
  );
}

/**
 * Renders the controls into the header's slot for them, outside the page's own root.
 * @param {{ store: any }} props
 */
export function HeaderControls({ store }) {
  const host = typeof document === 'undefined' ? null : document.getElementById('header-controls');
  useEffect(() => {
    if (host) attachHoverTooltip(host);
  }, [host]);
  return host
    ? createPortal(
        <Controls store={store} />,
        host,
      )
    : null;
}
