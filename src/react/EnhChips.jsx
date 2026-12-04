// @ts-check
import { ENHANCEMENTS, enhChipsShown } from '../app/enhancements.js';

/**
 * The enhancements prototype's temporary switches in the portfolio header: one chip per enhancement, driving the same
 * state as the Admin panel's, so a demo can switch them without opening it. Marked Prototype, not product UI.
 * @param {{ store: any }} props
 */
export function EnhChips({ store }) {
  if (!enhChipsShown()) return null;
  return (
    <div className="enh-chips" role="group" aria-label="Prototype enhancements" data-enh-chips="">
      <span className="enh-chips-tag" title="Temporary prototype switches, not part of the product">
        Prototype
      </span>
      {ENHANCEMENTS.map(([id, name]) => {
        const on = store.enhanced(id);
        return (
          <button key={id} type="button" className={`enh-chip ${on ? 'on' : ''}`} data-enh-chip={id} aria-pressed={on} title={`${id} ${name}: ${on ? 'on' : 'off'}`} onClick={() => store.setEnh(id, !on)}>
            {id}
          </button>
        );
      })}
    </div>
  );
}
