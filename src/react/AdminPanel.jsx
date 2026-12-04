// @ts-check
import { useRef, useState } from 'react';
import { ADMIN_LABELS, shownSettings } from '../app/admin-settings.js';
import { useDismiss } from './parts.jsx';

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
        {shownSettings(panels).map(([key, , choices]) => (
          <div key={key} className="ctl">
            <label>{ADMIN_LABELS[key]}</label>
            <div className="seg" role="group" aria-label={ADMIN_LABELS[key]}>
              {choices.map(([value, label]) => (
                <button key={value} type="button" data-admin={key} data-value={value} aria-pressed={admin[key] === value} className={admin[key] === value ? 'on' : ''} onClick={() => onChange(key, value)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
