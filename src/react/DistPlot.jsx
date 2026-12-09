// @ts-check
import { DIST, distLabel, distLayout, markTip } from '../app/dist-row.js';
import { esc } from '../util/format.js';

const f1 = (/** @type {number} */ v) => +v.toFixed(1);

/**
 * One metric's plot in the Distribution row (#62): its summary shapes, the portfolio as a line, and a mark per study.
 * Every mark carries its study and its x, so a hover anywhere over the plot can find the nearest study; the plot's own
 * hover, away from the marks, and its accessible name are its summary, escaped for the tooltip, which reads HTML. The
 * summary shapes and the line carry the values they stand for.
 * @param {{ model: import('../app/dist-row.js').DistModel, type: string, out: boolean, emph: boolean, width: number }} props
 */
export function DistPlot({ model, type, out, emph, width: W }) {
  const H = DIST.height;
  const { shapes, line, marks } = distLayout(model, type, { width: W, height: H, out, emph });
  const label = distLabel(model);
  return (
    <svg className="dist" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} data-metric={model.metric.MetricID}>
      <rect className="hit" width={W} height={H} data-tip={esc(label)} data-sum={esc(label)} />
      {shapes.map((sh, i) =>
        sh.kind === 'line' ? (
          <line key={i} className={sh.cls} x1={f1(sh.x1)} x2={f1(sh.x2)} y1={f1(sh.y1)} y2={f1(sh.y2)} data-value={sh.value} />
        ) : (
          <rect key={i} className={sh.cls} x={f1(sh.x)} y={f1(sh.y)} width={f1(sh.w)} height={f1(sh.h)} rx={sh.rx} data-from={sh.from} data-to={sh.to} />
        ),
      )}
      {line != null && <line className="pl" x1={f1(line)} x2={f1(line)} y1={0} y2={H} data-value={model.pv ?? undefined} />}
      {marks.map((mk) => (
        <circle
          key={mk.s.id}
          className={mk.ghost ? 'gh' : `mk${mk.em ? ' em' : ''}${mk.side > 0 ? ' oh' : mk.side < 0 ? ' ol' : ''}`}
          data-study={mk.s.id}
          data-x={f1(mk.x)}
          data-value={mk.s.v}
          data-tip={markTip(model, mk.s)}
          cx={f1(mk.x)}
          cy={f1(mk.y)}
          r={mk.r}
        />
      ))}
    </svg>
  );
}

/**
 * ▲ before an outlier's value above, ▼ below (#62), with its meaning for a screen reader.
 * @param {{ dir: number }} props
 */
export function Glyph({ dir }) {
  return (
    <>
      <svg className="glyph" width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
        <path d={dir > 0 ? 'M0,7 L4,0.7 L8,7 Z' : 'M0,1 L8,1 L4,7.3 Z'} />
      </svg>
      <span className="sr-only">{dir > 0 ? 'outlier above ' : 'outlier below '}</span>
    </>
  );
}

/**
 * The study a pointer over a plot points at: the mark under it, or else the study whose value lies nearest, within
 * DIST.near pixels, so a boxplot's studies inside its box can be found too.
 * @param {Element} svg
 * @param {Element} target
 * @param {number} clientX
 * @returns {Element | null}
 */
export function nearestMark(svg, target, clientX) {
  const own = target.closest('.mk[data-study]');
  if (own) return own;
  const x = clientX - svg.getBoundingClientRect().left;
  let best = /** @type {Element | null} */ (null);
  let gap = DIST.near;
  for (const el of svg.querySelectorAll('[data-study]')) {
    const d = Math.abs(Number(el.getAttribute('data-x')) - x);
    if (d < gap) [best, gap] = [el, d];
  }
  return best;
}

/**
 * Lights a study's marks in every plot and its row, or clears them. It works on the DOM, so a hover re-renders nothing.
 * @param {Element} table
 * @param {string | null} id
 */
export function linkStudy(table, id) {
  for (const el of table.querySelectorAll('svg.dist .on, tr.study.hl')) el.classList.remove('on', 'hl');
  if (!id) return;
  const sel = CSS.escape(id);
  for (const el of table.querySelectorAll(`svg.dist [data-study="${sel}"], tr.study[data-hl="${sel}"]`)) el.classList.add(el.tagName === 'TR' ? 'hl' : 'on');
}
