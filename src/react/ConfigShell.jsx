// @ts-check
// What both reports' Config share (#46, #56, #59): the popover or modal side panel it opens as, and the grips that
// reorder its lists.
import { useEffect, useRef, useState } from 'react';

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

const GripDots = () => (
  <svg viewBox="0 0 8 14" width="8" height="14" aria-hidden="true" focusable="false">
    {[2, 7, 12].flatMap((y) => [2, 6].map((x) => <circle key={`${x},${y}`} cx={x} cy={y} r="1.3" />))}
  </svg>
);

/**
 * @typedef {{ row: string, name: string, from: number, count: number, where: string, group: string, metric: boolean,
 *   apply: (to: number) => void }} Movable A metric or a group (#56), or a study panel (#59), that a grip in Config's list moves.
 */

/**
 * Reordering a list in Config (#56, #59). A row is dragged only by its grip, so its checkbox still clicks; a metric lands
 * only among its own group's metrics, and a group only among the groups. Moving a grip by key keeps the focus on it,
 * though the row moves in the page, and every move is announced.
 * @param {string} help The id of the hint every grip refers to.
 */
export function useReorder(help) {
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
 * Config's button and what it opens: a popover, or a modal side panel with its own close button over a scrim (#46).
 * @param {{ side: boolean, open: boolean, onToggle: () => void, onClose: () => void, className?: string, children: import('react').ReactNode }} props
 */
export function ConfigPop({ side, open, onToggle, onClose, className = '', children }) {
  const button = useRef(/** @type {HTMLButtonElement | null} */ (null));
  const pop = useRef(/** @type {HTMLDivElement | null} */ (null));
  useModalFocus(side && open, pop, button);
  return (
    <div className="popwrap cfgwrap">
      <button type="button" className="hbtn" data-open="config" aria-expanded={open} ref={button} onClick={onToggle}>
        Config
      </button>
      {side && open && <div className="drawer-scrim" data-scrim="" onClick={onClose} />}
      <div
        className={`hpop config-pop ${className ? `${className} ` : ''}${side ? 'drawer' : ''}`}
        data-pop="config"
        role={side ? 'dialog' : 'group'}
        aria-modal={side ? 'true' : undefined}
        aria-label="Config"
        hidden={!open}
        ref={pop}
      >
        {side && (
          <button type="button" className="drawer-close" data-close="config" aria-label="Close Config" onClick={onClose}>
            ×
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
