// @ts-check
import { useStore } from './useStore.js';
import { HeaderControls } from './HeaderControls.jsx';
import { PortfolioTable } from './PortfolioTable.jsx';
import { OverviewStrip } from './OverviewStrip.jsx';
import { tableRows } from '../app/portfolio-table.js';

// The portfolio overview: the table, with its controls in the page header. It keeps the
// markup of the original program page, each custom element becoming a div that carries its name as a class, so the
// same tests and styles apply.

/**
 * Names the studies left out of the snapshot cycle: off cycle, with their latest snapshot, or missing (#14). It starts
 * closed on every load, a line counting them, and Admin's Cycle notice can hide it. Open, a long list scrolls within a
 * bounded height, by keyboard too, so it never pushes the one-screen page past the window.
 * @param {{ cycle: { SnapshotDate: string, from: string, offCycle: Array<{ StudyID: string, latest: string }>, missing: string[] } | null, hidden: boolean }} props
 */
function CycleNotice({ cycle, hidden }) {
  const count = cycle ? cycle.offCycle.length + cycle.missing.length : 0;
  if (hidden || !cycle || !count) return null;
  return (
    <details className="cycle-notice">
      <summary>
        {count} {count === 1 ? 'study' : 'studies'} left out of the {cycle.from === cycle.SnapshotDate ? cycle.SnapshotDate : `${cycle.from} to ${cycle.SnapshotDate}`} snapshot cycle
      </summary>
      <ul tabIndex={0} aria-label="Studies left out of the cycle">
        {cycle.offCycle.map((s) => (
          <li key={s.StudyID}>
            {s.StudyID}: off cycle, latest snapshot {s.latest}
          </li>
        ))}
        {cycle.missing.map((id) => (
          <li key={id}>{id}: missing, no data</li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Why the table has no studies or no metrics, each with the one action that brings them back (#21, #22).
 * @param {{ store: any }} props
 */
function EmptyNotice({ store }) {
  const noStudies = store.activeFilterCount() > 0 && store.filteredStudies().length === 0;
  const noMetrics = store.supportedMetrics().length > 0 && store.visibleMetrics().length === 0;
  if (!noStudies && !noMetrics) return null;
  return (
    <div className="empty-notes" role="status">
      {noStudies && (
        <p data-empty="studies">
          No studies match these filters.{' '}
          <button type="button" className="linkbtn" onClick={() => store.clearFilters()}>
            Clear filters
          </button>
        </p>
      )}
      {noMetrics && (
        <p data-empty="metrics">
          All metrics are hidden.{' '}
          <button type="button" className="linkbtn" onClick={() => store.showAllMetrics()}>
            Show all metrics
          </button>
        </p>
      )}
    </div>
  );
}

/** @param {{ store: any }} props */
export function PortfolioPage({ store }) {
  useStore(store);
  // One model for the table and the strip, so the strip reads the total row's own rollups (#61).
  const rows = tableRows(store);
  return (
    <div className="layout">
      <HeaderControls store={store} />
      <div className="content">
        <EmptyNotice store={store} />
        {store.state.strip === 'shown' && <OverviewStrip store={store} rows={rows} />}
        <PortfolioTable store={store} rows={rows}>
          <CycleNotice cycle={store.cycle} hidden={store.state.admin.cycle === 'hidden'} />
        </PortfolioTable>
      </div>
    </div>
  );
}
