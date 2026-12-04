// @ts-check
import { useRef, useState } from 'react';
import { ADMIN_LABELS, shownSettings } from '../app/admin-settings.js';
import { ENHANCEMENTS, enhOn } from '../app/enhancements.js';
import { useDismiss } from './parts.jsx';

/**
 * The Admin button and its panel (#46), a demo tool: the theme, the study grid's cards per row, how Config opens, the
 * heatmap legend and whether similar KRI cards are combined. The page owns the settings, and keeps them in its address.
 * @param {{ admin: Record<string, string>, onChange: (key: string, value: string) => void, onOpen?: () => void, panels?: import('../config/panels.js').PanelSpec[] | null, enh?: string | null, onEnh?: (id: string, on: boolean) => void }} props
 *   `onOpen` lets the controls beside it close their own popover, so only one is open. `panels` are a study report's
 *   own, which its layout settings act on; the portfolio has none. `enh` and `onEnh` are the portfolio's enhancements
 *   prototype (enhancements.js); a study report has none.
 */
export function AdminMenu({ admin, onChange, onOpen, panels = null, enh = null, onEnh }) {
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
        {/* Only while open, so with the prototype off the page is as it was. */}
        {open && enh != null && onEnh && (
          <div className="ctl enh-ctl" data-enh-section="">
            <label>Enhancements (prototype)</label>
            {ENHANCEMENTS.map(([id, name]) => {
              const on = enhOn(enh, id);
              return (
                <div key={id} className="enh-row">
                  <span className="enh-name">
                    <b>{id}</b> {name}
                  </span>
                  <div className="seg" role="group" aria-label={`${id} ${name}`}>
                    {[true, false].map((value) => (
                      <button key={String(value)} type="button" data-enh={id} data-value={value ? 'on' : 'off'} aria-pressed={on === value} className={on === value ? 'on' : ''} onClick={() => onEnh(id, value)}>
                        {value ? 'On' : 'Off'}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
