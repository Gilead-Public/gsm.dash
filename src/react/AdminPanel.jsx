// @ts-check
import { useRef, useState } from 'react';
import { ADMIN_LABELS, shownSettings } from '../app/admin-settings.js';
import { applyColours, NO_COLOURS, readColours, writeColours } from '../app/colours.js';
import { browserStorage } from '../app/saved-view.js';
import { useDismiss } from './parts.jsx';

/** @typedef {keyof import('../app/colours.js').Colours} ColourKey */

/**
 * The reader's own header and row colours and, on a study report, its breakdown bars' (#46), each a true colour picker
 * used as picked; until one is picked it shows the theme's own. Kept in the browser, never in a link; Default forgets
 * them.
 * @param {{ bars: boolean }} props
 */
function ColourPicks({ bars }) {
  const [colours, setColours] = useState(() => readColours(browserStorage()));
  const shown = (/** @type {ColourKey} */ key, /** @type {string} */ prop) => colours[key] ?? getComputedStyle(document.documentElement).getPropertyValue(prop).trim();
  const unsaved = useRef(/** @type {Set<ColourKey>} */ (new Set()));
  // Another open report may have changed the other colour since this one read them, so each change starts from what's
  // saved now, with this page's picks the browser hasn't kept yet over it.
  const keep = (/** @type {Partial<import('../app/colours.js').Colours>} */ change) => {
    const mine = Object.fromEntries([...unsaved.current].map((key) => [key, colours[key]]));
    const next = { ...readColours(browserStorage()), ...mine, ...change };
    applyColours(next);
    if (writeColours(browserStorage(), next)) unsaved.current.clear();
    else for (const key of /** @type {ColourKey[]} */ (Object.keys(change))) unsaved.current.add(key);
    setColours(next);
  };
  return (
    <div className="ctl" data-colours="">
      <label>Colours</label>
      <div className="colour-picks">
        <span className="colour-pick">
          <input type="color" data-colour="headers" aria-label="Header colour" value={shown('headers', '--hdr')} onChange={(e) => keep({ headers: e.target.value })} />
          Headers
        </span>
        <span className="colour-pick">
          <input type="color" data-colour="rows" aria-label="Total and group row colour" value={shown('rows', '--row')} onChange={(e) => keep({ rows: e.target.value })} />
          Total and group rows
        </span>
        {bars ? (
          <>
            <span className="colour-pick">
              <input type="color" data-colour="numerator" aria-label="Numerator bar colour" value={shown('numerator', '--accent')} onChange={(e) => keep({ numerator: e.target.value })} />
              Numerator bars
            </span>
            <span className="colour-pick">
              <input type="color" data-colour="denominator" aria-label="Denominator bar colour" value={shown('denominator', '--na')} onChange={(e) => keep({ denominator: e.target.value })} />
              Denominator bars
            </span>
          </>
        ) : null}
        <button type="button" className="linkbtn" data-colour-reset="" disabled={!Object.values(colours).some(Boolean)} onClick={() => keep({ ...NO_COLOURS })}>
          Default
        </button>
      </div>
      <p className="sb-hint">Kept in this browser, not in links. The text on each colour turns black or white, whichever reads better.</p>
    </div>
  );
}

/**
 * The Admin button and its panel (#46), a demo tool: the theme, the study grid's cards per row, how Config opens, the
 * heatmap legend and whether similar KRI cards are combined. The page owns the settings, and keeps them in its address.
 * @param {{ admin: Record<string, string>, onChange: (key: string, value: string) => void, onOpen?: () => void, panels?: import('../config/panels.js').PanelSpec[] | null }} props
 *   `onOpen` lets the controls beside it close their own popover, so only one is open. `panels` are a study report's
 *   own, which its layout settings act on; the portfolio has none.
 */
export function AdminMenu({ admin, onChange, onOpen, panels = null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(/** @type {HTMLDivElement | null} */ (null));
  useDismiss(ref, () => setOpen(false));
  return (
    <div className="popwrap admin-menu" ref={ref}>
      <button type="button" className="hbtn" data-open="admin" aria-expanded={open} onClick={() => {
          if (!open) onOpen?.();
          setOpen(!open);
        }}>
        Admin
      </button>
      <div className="hpop admin-pop" data-pop="admin" role="group" aria-label="Admin" hidden={!open}>
        {shownSettings(panels).flatMap(([key, , choices]) => [
          <div key={key} className="ctl">
            <label>{ADMIN_LABELS[key]}</label>
            <div className="seg" role="group" aria-label={ADMIN_LABELS[key]}>
              {choices.map(([value, label]) => (
                <button key={value} type="button" data-admin={key} data-value={value} aria-pressed={admin[key] === value} className={admin[key] === value ? 'on' : ''} onClick={() => onChange(key, value)}>
                  {label}
                </button>
              ))}
            </div>
          </div>,
          key === 'theme' ? <ColourPicks key="colours" bars={!!panels?.length} /> : null,
        ])}
      </div>
    </div>
  );
}
