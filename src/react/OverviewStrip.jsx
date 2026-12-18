// @ts-check
import { useEffect } from 'react';
import { NOT_AVAILABLE, fmtInt, fmtRate, noData } from '../util/format.js';
import { overviewStrip } from '../app/overview-strip.js';
import { GroupIcon } from './GroupIcon.jsx';
import { useHoverTooltip } from './parts.jsx';

/**
 * Rings a group's columns (#61), from its band header, which the stuck headings keep at the frame's top, to the frame's
 * foot, so the eye finds the group. The ring sits in the table's frame and moves with the group as the frame scrolls to
 * it; it fades out, and a second click draws it again.
 * @param {string} name
 */
function ringGroup(name) {
  const band = document.querySelector(`.portfolio-table th.bandh[data-band="${CSS.escape(name)}"]`);
  const frame = band?.closest('.tblwrap');
  if (!band || !(frame instanceof HTMLElement)) return;
  frame.querySelector('.group-ring')?.remove();
  const [f, b] = [frame.getBoundingClientRect(), band.getBoundingClientRect()];
  const ring = Object.assign(document.createElement('div'), { className: 'group-ring' });
  Object.assign(ring.style, {
    left: `${b.left - f.left - frame.clientLeft + frame.scrollLeft - 1}px`,
    top: `${frame.scrollTop}px`,
    width: `${b.width + 2}px`,
    height: `${frame.clientHeight - 2}px`,
  });
  ring.addEventListener('animationend', () => ring.remove());
  frame.append(ring);
}

/**
 * Scrolls the table sideways to centre a metric group's band header in the part of its frame the sticky study column
 * leaves, or as near as the table's ends allow. In Compact the band is the group's tile column.
 * @param {string} name
 */
function centreBand(name) {
  const band = document.querySelector(`.portfolio-table th.bandh[data-band="${CSS.escape(name)}"]`);
  const frame = band?.closest('.tblwrap');
  if (!band || !frame) return;
  const b = band.getBoundingClientRect();
  const left = frame.getBoundingClientRect().left + frame.clientLeft;
  const sticky = frame.querySelector('thead th.grp')?.getBoundingClientRect().width ?? 0;
  const delta = (b.left + b.right) / 2 - (left + sticky + left + frame.clientWidth) / 2;
  frame.scrollBy({ left: delta, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/**
 * Lets a mouse wheel scroll an overflowing strip sideways, since its scrollbar is hidden to keep it 52px high. The page
 * scrolls as usual once the strip can go no further that way, and zoom is left to the browser.
 * @param {HTMLElement} strip
 * @param {WheelEvent} e
 */
function wheelSideways(strip, e) {
  // Ctrl+wheel, a trackpad's pinch included, is the browser's zoom; Shift+wheel already scrolls sideways.
  if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
  const step = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaY;
  const next = Math.max(0, Math.min(strip.scrollWidth - strip.clientWidth, strip.scrollLeft + step));
  if (next === strip.scrollLeft) return;
  strip.scrollLeft = next;
  e.preventDefault();
}

/**
 * The overview strip above the portfolio table (#61): enrolled participants, then a tile per metric group with each
 * visible metric's portfolio value. A value's hover is the Portfolio total cell's; clicking a group's tile brings its
 * band into view. One line, which scrolls sideways rather than wrap: by wheel, trackpad or keyboard, each group's tile
 * being a button.
 * @param {{ store: any, rows: ReturnType<typeof import('../app/portfolio-table.js').tableRows> }} props
 */
export function OverviewStrip({ store, rows }) {
  const ref = useHoverTooltip();
  useEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    const onWheel = (/** @type {WheelEvent} */ e) => wheelSideways(strip, e);
    strip.addEventListener('wheel', onWheel, { passive: false });
    return () => strip.removeEventListener('wheel', onWheel);
  }, []);
  const strip = overviewStrip(store, rows);
  return (
    <section className="overview-strip" aria-label="Portfolio overview" ref={ref}>
      <div className="ov-tile ov-pop" data-tip={strip.tip}>
        <span className="ov-head">
          <GroupIcon name="population" />
          Population
        </span>
        <span className="ov-popv">
          <b className="ov-big" data-ov="enrolled">
            {strip.enrolled == null ? '—' : fmtInt(strip.enrolled)}
          </b>
          <span className="ov-sub">
            enrolled
            <br />
            <span data-ov="studies">
              {strip.reported} of {strip.studies} studies
            </span>
          </span>
        </span>
      </div>
      {strip.groups.map((g) => (
        <button key={g.name} type="button" className="ov-tile" data-ov-group={g.name} onClick={() => { ringGroup(g.name); centreBand(g.name); }}>
          <span className="ov-head">
            <GroupIcon name={g.icon} />
            {g.name}
          </span>
          <span className="ov-ms">
            {g.metrics.map(({ metric, rollup, tip }) => (
              <span key={metric.MetricID} className="ov-m" data-metric={metric.MetricID} data-tip={tip}>
                <span className="ov-ab">{metric.Abbreviation}</span>
                {noData(rollup) ? <span className="ov-v muted na">{NOT_AVAILABLE}</span> : <span className="ov-v">{fmtRate(metric, rollup.Rate)}</span>}
              </span>
            ))}
          </span>
        </button>
      ))}
    </section>
  );
}
