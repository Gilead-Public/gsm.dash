// @ts-check
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { COLUMN_OPTIONS, FILTER_LABELS, GROUP_BY_OPTIONS, HEATMAPS, SHOW_OPTIONS, VIEWS, VIEW_HINTS } from '../app/portfolio-controls.js';
import { AdminMenu } from './AdminPanel.jsx';
import { EnhChips } from './EnhChips.jsx';
import { metricLabel, otherNames } from '../util/format.js';
import { DIST_TYPES } from '../app/dist-row.js';
import { useDismiss } from './parts.jsx';

/** The study filter comes first (#22). */
const FILTER_ORDER = ['study', 'product', 'therapeutic_area', 'phase', 'status'];

/**
 * The side panel is modal (#46): while it's open, focus moves into it and Tab stays inside it, and when it closes,
 * focus returns to the button that opened it. Its scrim takes clicks meant for the page behind it.
 * @param {boolean} active
 * @param {import('react').RefObject<HTMLElement | null>} panel
 * @param {import('react').RefObject<HTMLElement | null>} opener
 */
function useModalFocus(active, panel, opener) {
  useEffect(() => {
    const el = panel.current;
    if (!active || !el) return;
    const stops = () => /** @type {HTMLElement[]} */ ([...el.querySelectorAll('button, select, input, a[href]')]).filter((e) => !e.hasAttribute('disabled') && e.offsetParent !== null);
    stops()[0]?.focus();
    const keep = (/** @type {FocusEvent} */ e) => {
      if (!el.contains(/** @type {Node} */ (e.target))) stops()[0]?.focus();
    };
    const trap = (/** @type {KeyboardEvent} */ e) => {
      const list = stops();
      if (e.key !== 'Tab' || !list.length) return;
      const [first, last] = [list[0], list[list.length - 1]];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    const back = opener.current;
    document.addEventListener('focusin', keep);
    el.addEventListener('keydown', trap);
    return () => {
      document.removeEventListener('focusin', keep);
      el.removeEventListener('keydown', trap);
      back?.focus();
    };
  }, [active, panel, opener]);
}

/**
 * The choices for one filter: each value as a toggle chip, or each study as a checkbox.
 * @param {{ store: any, param: string, values: string[] }} props
 */
function FilterChoices({ store, param, values }) {
  const { state } = store;
  if (param === 'study') {
    return (
      <div className="study-opts">
        {store.studies.map((/** @type {any} */ st) => (
          <label key={st.StudyID} className="study-opt">
            <input type="checkbox" data-filter="study" data-value={st.StudyID} checked={state.filters.study.has(st.StudyID)} onChange={() => store.toggleFilter('study', st.StudyID)} />
            <span className="mono">{st.StudyID}</span>
            <span className="mname">{st.params?.nickname ?? ''}</span>
          </label>
        ))}
      </div>
    );
  }
  return (
    <div className="chips">
      {values.map((v) => (
        <button key={v} type="button" className={`chip ${state.filters[param].has(v) ? 'on' : ''}`} data-filter={param} data-value={v} aria-pressed={state.filters[param].has(v)} onClick={() => store.toggleFilter(param, v)}>
          {v}
        </button>
      ))}
    </div>
  );
}

const GripDots = () => (
  <svg viewBox="0 0 8 14" width="8" height="14" aria-hidden="true" focusable="false">
    {[2, 7, 12].flatMap((y) => [2, 6].map((x) => <circle key={`${x},${y}`} cx={x} cy={y} r="1.3" />))}
  </svg>
);

/**
 * @typedef {{ row: string, name: string, from: number, count: number, where: string, group: string, metric: boolean,
 *   apply: (to: number) => void }} Movable A metric, or a group, that a grip in Config's list moves (#56).
 */

/**
 * Reordering Config's metric list (#56). A row is dragged only by its grip, so its checkbox still clicks; a metric lands
 * only among its own group's metrics, and a group only among the groups. Moving a grip by key keeps the focus on it,
 * though the row moves in the page, and every move is announced.
 * @param {string} help The id of the hint every grip refers to.
 */
function useReorder(help) {
  const list = useRef(/** @type {HTMLDivElement | null} */ (null));
  const dragged = useRef(/** @type {Movable | null} */ (null));
  const landed = useRef(/** @type {{ row: string, byKey: boolean } | null} */ (null));
  const [dragging, setDragging] = useState(/** @type {string | null} */ (null));
  const [drop, setDrop] = useState(/** @type {{ row: string, after: boolean } | null} */ (null));
  const [said, setSaid] = useState('');
  // A moved row lights up briefly, unless the reader asks for less motion.
  useEffect(() => {
    if (!landed.current) return;
    const { row, byKey } = landed.current;
    landed.current = null;
    const el = list.current?.querySelector(`[data-row="${CSS.escape(row)}"]`);
    if (byKey) /** @type {HTMLElement | null | undefined} */ (el?.querySelector(`[data-grip="${CSS.escape(row)}"]`))?.focus();
    if (el && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.animate([{ backgroundColor: getComputedStyle(el).getPropertyValue('--accent-soft') }, { backgroundColor: 'transparent' }], { duration: 600, easing: 'ease-out' });
    }
  });
  const move = (/** @type {Movable} */ item, /** @type {number} */ to, /** @type {boolean} */ byKey) => {
    if (to === item.from || to < 0 || to >= item.count) return;
    item.apply(to);
    setSaid(`${item.name} moved to ${to + 1} of ${item.count} ${item.where}`);
    landed.current = { row: item.row, byKey };
  };
  const fits = (/** @type {Movable} */ target) => {
    const d = dragged.current;
    return !!d && d.metric === target.metric && (!d.metric || d.group === target.group);
  };
  const below = (/** @type {import('react').DragEvent<HTMLElement>} */ e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY > r.top + r.height / 2;
  };
  /** @param {Movable} item */
  const row = (item) => ({
    'data-row': item.row,
    'data-drop': drop?.row === item.row ? (drop.after ? 'after' : 'before') : undefined,
    'data-dragging': dragging === item.row ? '' : undefined,
    onDragStart: (/** @type {import('react').DragEvent<HTMLElement>} */ e) => {
      // A drag of selected text bubbles here too; only a row its grip armed starts a move.
      if (!e.currentTarget.hasAttribute('draggable')) return;
      e.stopPropagation();
      dragged.current = item;
      setDragging(item.row);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', item.name);
    },
    onDragOver: (/** @type {import('react').DragEvent<HTMLElement>} */ e) => {
      if (!fits(item)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      const after = below(e);
      setDrop((d) => (d?.row === item.row && d.after === after ? d : { row: item.row, after }));
    },
    onDrop: (/** @type {import('react').DragEvent<HTMLElement>} */ e) => {
      const src = dragged.current;
      if (!src || !fits(item)) return;
      e.preventDefault();
      e.stopPropagation();
      const to = item.from + (below(e) ? 1 : 0);
      move(src, src.from < to ? to - 1 : to, false);
    },
    onDragEnd: (/** @type {import('react').DragEvent<HTMLElement>} */ e) => {
      e.stopPropagation();
      e.currentTarget.removeAttribute('draggable');
      dragged.current = null;
      setDragging(null);
      setDrop(null);
    },
  });
  /** @param {Movable} item */
  const grip = (item) => (
    <button
      type="button"
      className="grip"
      data-grip={item.row}
      aria-label={`Move ${item.name}, ${item.from + 1} of ${item.count} ${item.where}`}
      aria-describedby={help}
      title="Drag, or press ↑ or ↓, to move"
      onPointerDown={arm}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        move(item, item.from + (e.key === 'ArrowUp' ? -1 : 1), true);
      }}
    >
      <GripDots />
    </button>
  );
  // Pressing a grip makes its row draggable until the pointer is released or cancelled, wherever that happens.
  const arm = (/** @type {import('react').PointerEvent<HTMLElement>} */ e) => {
    const target = e.currentTarget.closest('[data-row]');
    if (!target) return;
    target.setAttribute('draggable', 'true');
    const disarm = () => {
      target.removeAttribute('draggable');
      window.removeEventListener('pointerup', disarm);
      window.removeEventListener('pointercancel', disarm);
    };
    window.addEventListener('pointerup', disarm);
    window.addEventListener('pointercancel', disarm);
  };
  // Over anything no row accepts, no line shows: an accepting row stops the event before the list sees it.
  const over = () => setDrop((d) => (d ? null : d));
  const leave = (/** @type {import('react').DragEvent<HTMLElement>} */ e) => {
    if (!e.currentTarget.contains(/** @type {Node | null} */ (e.relatedTarget))) setDrop(null);
  };
  return { list, said, row, grip, over, leave };
}

/**
 * A two-way switch in Config.
 * @param {{ label: string, name: string, on: boolean, set: (on: boolean) => void, choices?: [string, string] }} props
 */
function OnOff({ label, name, on, set, choices = ['On', 'Off'] }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {choices.map((text, i) => (
        <button key={text} type="button" {...{ [name]: i ? 'off' : 'on' }} aria-pressed={on === !i} className={on === !i ? 'on' : ''} onClick={() => set(!i)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/**
 * E03's settings (enhancements prototype), under Cells while it is on: whether the Distribution row shows and how it
 * draws, whether outliers colour their cells, ▲▼, and the study highlighted in every plot and in its row.
 * @param {{ store: any }} props
 */
function DistributionSection({ store }) {
  const { dist, highlightStudy } = store.state;
  return (
    <div className="cfg-col" data-sec="distribution">
      <h3 className="cfg-sec">Distribution</h3>
      <div className="cfg-pair">
        <div className="ctl">
          <label>Row</label>
          <OnOff label="Distribution row" name="data-dist-show" on={dist.show} set={(on) => store.setDist('show', on)} choices={['Shown', 'Hidden']} />
        </div>
        <div className="ctl">
          <label htmlFor="dist-type">Type</label>
          <select id="dist-type" data-dist-type="" value={dist.type} disabled={!dist.show} onChange={(e) => store.setDist('type', e.target.value)}>
            {DIST_TYPES.map(([k, name]) => (
              <option key={k} value={k}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="ctl">
          <label>Outlier colours</label>
          <OnOff label="Outlier colours" name="data-dist-out" on={dist.out} set={(on) => store.setDist('out', on)} />
        </div>
        <div className="ctl">
          <label>▲▼ marks</label>
          <OnOff label="▲▼ marks" name="data-dist-emph" on={dist.emph} set={(on) => store.setDist('emph', on)} />
        </div>
      </div>
      <div className="ctl">
        <label htmlFor="dist-highlight">Highlight study</label>
        <select id="dist-highlight" data-dist-highlight="" value={highlightStudy ?? ''} onChange={(e) => store.set('highlightStudy', e.target.value || null)}>
          <option value="">None</option>
          {store.studies.map((/** @type {any} */ s) => (
            <option key={s.StudyID} value={s.StudyID}>
              {`${s.StudyID}${s.params?.nickname ? ` ${s.params.nickname}` : ''}`}
            </option>
          ))}
        </select>
        <p className="sb-hint">Or click a study’s row or mark; click again to clear.</p>
      </div>
    </div>
  );
}

/**
 * Config (#47), by what it changes: on the left the cells, the Cell display with Custom's own choices under it; on the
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
        {state.view === 'custom' && (
          <>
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
            <div className="ctl sub">
              <label>Heatmap (also drives column sort)</label>
              <select data-heatmap="" value={state.heatmap} onChange={(e) => store.set('heatmap', e.target.value)}>
                {HEATMAPS.map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
        {store.enhanced('E03') && <DistributionSection store={store} />}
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
 * or Escape closes it. Every control stays in the page while hidden, so the view's state is all there.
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
  const configButton = useRef(/** @type {HTMLButtonElement | null} */ (null));
  const configPop = useRef(/** @type {HTMLDivElement | null} */ (null));
  useModalFocus(side && open === 'config', configPop, configButton);
  return (
    <div className="hctl" ref={ref}>
      <div className="filter-bar" role="group" aria-label="Filters and grouping" hidden={!filtersShown}>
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
      </div>
      <div className="hbtns">
        <EnhChips store={store} />
        <button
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
        </button>
        <div className="popwrap cfgwrap">
          <button type="button" className="hbtn" data-open="config" aria-expanded={open === 'config'} ref={configButton} onClick={() => toggle('config')}>
            Config
          </button>
          {side && open === 'config' && <div className="drawer-scrim" data-scrim="" onClick={() => setOpen(null)} />}
          <div
            className={`hpop config-pop ${side ? 'drawer' : ''}`}
            data-pop="config"
            role={side ? 'dialog' : 'group'}
            aria-modal={side ? 'true' : undefined}
            aria-label="Config"
            hidden={open !== 'config'}
            ref={configPop}
          >
            {side && (
              <button type="button" className="drawer-close" data-close="config" aria-label="Close Config" onClick={() => setOpen(null)}>
                ×
              </button>
            )}
            <ConfigPanel store={store} />
          </div>
        </div>
        <button type="button" className="hbtn" data-reset="" title="Return the whole view to its defaults" onClick={() => store.reset()}>
          Reset
        </button>
        <AdminMenu admin={state.admin} onChange={(key, value) => store.setAdmin(key, value)} onOpen={() => setOpen(null)} enh={state.enh} onEnh={(id, on) => store.setEnh(id, on)} />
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
  return host
    ? createPortal(
        <Controls store={store} />,
        host,
      )
    : null;
}
