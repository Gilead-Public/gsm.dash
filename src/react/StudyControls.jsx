// @ts-check
import { useRef, useState } from 'react';
import { configured, movePanel, toggleFill, togglePanel } from '../app/card-arrangement.js';
import { AdminMenu } from './AdminPanel.jsx';
import { ConfigPop, useReorder } from './ConfigShell.jsx';
import { useDismiss } from './parts.jsx';
/** @typedef {import('./ConfigShell.jsx').Movable} Movable */
/** @typedef {import('../app/card-arrangement.js').Arrangement} Arrangement */

/**
 * Config's list of the study's panels (#59), in the reader's order: a grip moves one, and its checkbox shows or hides
 * it. Each names its metrics' abbreviations after its title.
 * @param {{ panels: import('../config/panels.js').PanelSpec[], keys: string[], catalog: any[], arrangement: Arrangement, onArrange: (next: Arrangement) => void }} props
 */
function CardList({ panels, keys, catalog, arrangement, onArrange }) {
  const reorder = useReorder('card-grip-help');
  const { order, hidden } = arrangement;
  const abbrs = (/** @type {import('../config/panels.js').PanelSpec} */ p) =>
    p.metrics
      .map((m) => catalog.find((c) => c.ID === m.metric || c.MetricID === m.metric)?.Abbreviation)
      .filter(Boolean)
      .join(' · ');
  return (
    <div className="cfg-col" data-sec="cards">
      <h3 className="cfg-sec">Cards</h3>
      <label className="fill-opt">
        <input type="checkbox" data-card-fill="" checked={arrangement.fill} onChange={() => onArrange(toggleFill(arrangement))} />
        Fill gaps <span className="mname">· narrower cards move up into gaps</span>
      </label>
      <div className="metric-list" ref={reorder.list} onDragOver={reorder.over} onDragLeave={reorder.leave}>
        {order.map((key, i) => {
          const p = panels[keys.indexOf(key)];
          /** @type {Movable} */
          const item = { row: `p:${key}`, name: p.title, from: i, count: order.length, where: 'cards', group: '', metric: false, apply: (to) => onArrange(movePanel(arrangement, key, to)) };
          return (
            <div key={key} className="mrow" {...reorder.row(item)}>
              {reorder.grip(item)}
              <label className="metric-opt card-opt">
                <input type="checkbox" data-card-panel={key} checked={!hidden.includes(key)} onChange={() => onArrange(togglePanel(arrangement, key))} />
                <span className="mname">{p.title}</span>
                <span className="mono">{abbrs(p)}</span>
              </label>
            </div>
          );
        })}
      </div>
      <p id="card-grip-help" className="sb-hint">
        Drag a grip, or focus it and press ↑ or ↓, to move a card. Untick a card to hide it on this study.
      </p>
      <p className="sr-only" role="status" data-said="">
        {reorder.said}
      </p>
    </div>
  );
}

/**
 * The study report's header controls (#24, #59): Config, with the study's panels; Reset cards, which returns them to
 * their configured order, all shown; and Admin (#46). One popover is open at a time. A button the study view hides
 * isn't drawn.
 * @param {{ admin: Record<string, string>, onAdmin: (key: string, value: string) => void, panels: import('../config/panels.js').PanelSpec[], keys: string[], catalog: any[], arrangement: Arrangement, onArrange: (next: Arrangement) => void, shown: Record<string, boolean> }} props
 */
export function StudyControls({ admin, onAdmin, panels, keys, catalog, arrangement, onArrange, shown }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(/** @type {HTMLDivElement | null} */ (null));
  useDismiss(ref, () => setOpen(false));
  if (!Object.values(shown).some(Boolean)) return null;
  return (
    <div className="hctl" ref={ref}>
      <div className="hbtns">
        {shown.config && <ConfigPop side={admin.cfgpanel === 'side'} open={open} onToggle={() => setOpen((o) => !o)} onClose={() => setOpen(false)} className="cards-pop">
          <CardList panels={panels} keys={keys} catalog={catalog} arrangement={arrangement} onArrange={onArrange} />
        </ConfigPop>}
        {shown.reset && <button type="button" className="hbtn" data-reset-cards="" data-tip="Return this study's cards to their configured order and show them all." onClick={() => onArrange(configured(keys))}>
          Reset cards
        </button>}
        {shown.admin && <AdminMenu admin={admin} onChange={onAdmin} onOpen={() => setOpen(false)} panels={panels} />}
      </div>
    </div>
  );
}
