// @ts-check
import { esc, fmtInt, fmtRate } from '../util/format.js';
import { statusStrip } from '../app/status-strip.js';
import { StatusIcon } from './StatusIcon.jsx';
import { useHoverTooltip } from './parts.jsx';

/**
 * Brings a metric group's band in the table into view.
 * @param {string} name
 */
export function showBand(name) {
  document.querySelector(`.portfolio-table th[data-band="${CSS.escape(name)}"], .portfolio-dist [data-band="${CSS.escape(name)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
}

/**
 * E01, the portfolio status strip: enrolled participants, then a tile per metric group with each metric's portfolio
 * value, the same numbers as the table's Portfolio total row. Hovering a value gives its n / d; clicking a group's tile
 * brings its band in the table into view. One line that scrolls sideways rather than wrapping.
 * @param {{ store: any }} props
 */
export function StatusStrip({ store }) {
  const ref = useHoverTooltip();
  const strip = statusStrip(store);
  return (
    <section className="status-strip" aria-label="Portfolio status" data-status-strip="" ref={/** @type {any} */ (ref)}>
      <div className="ss-tile ss-pop" data-tip={strip.popTip}>
        <div className="ss-head">
          <StatusIcon name="population" />
          <span className="ss-name">Population</span>
        </div>
        <div className="ss-popv">
          <b className="ss-big" data-ss="population">
            {fmtInt(strip.population.enrolled)}
          </b>
          <span className="ss-sub">
            enrolled
            <br />
            <span data-ss="studies">{strip.reported}</span> of {strip.studies} studies
          </span>
        </div>
      </div>
      {strip.groups.map((g) => (
        <div
          key={g.name}
          className="ss-tile"
          data-ss-group={g.name}
          data-tip={`<b>${esc(g.name)}</b><br><span class="tip-muted">Portfolio total · click to show its columns</span>`}
          onClick={() => showBand(g.name)}
        >
          <div className="ss-head">
            <StatusIcon name={g.icon} />
            <span className="ss-name">{g.name}</span>
          </div>
          <div className="ss-ms">
            {g.metrics.map(({ metric, rollup, tip }) => (
              <span key={metric.MetricID} className="ss-m" data-tip={tip}>
                <span className="ss-ab">{metric.Abbreviation}</span>
                <span className="ss-v" data-ss={metric.Abbreviation}>
                  {fmtRate(metric, rollup.Rate)}
                </span>
              </span>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
