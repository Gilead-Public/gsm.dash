// @ts-check
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { attachHoverTooltip, metricTip } from '../app/tooltip.js';
import { cardValue, cardValueTip } from '../app/card-value.js';
import { esc } from '../util/format.js';
import { configProblems, problemText, resolveView } from '../app/references.js';
import { reportLink } from '../app/report-links.js';
import { DETAIL_TABS } from '../app/study-page-spec.js';
import { arrangeCards, studyCards } from '../app/study-cards.js';
import { COMBINED_CARDS, COMBINED_LABELS, PANELS } from '../config/study-cards.js';
import { useStore } from './useStore.js';
import { Widget } from './Widget.jsx';

// The study overview (#32): one grid of cards, one per widget the tracker requests, in its order, at the study's latest
// snapshot (#48); and a drill-in panel of gsm.viz charts under a standard KRI's card.

const PARAMS = ['therapeutic_area', 'protocol_indication', 'phase', 'status', 'product'];

/** The grid width and page state each grid's shared card height was found for. */
const fitScopes = new WeakMap();

/**
 * Every card has one height (#32): the configured one, or more while some card's content can't be shortened to fit
 * it, such as widget 4's tables or a breakdown already down to one bar. A body whose widget fitted it is marked
 * `data-fits` and left out.
 * Until the page state or the grid's width changes the height only grows, so a breakdown given more room doesn't
 * shrink it again.
 * @param {HTMLElement} grid
 * @param {string} state
 */
function fitCards(grid, state) {
  const scope = `${state}|${grid.clientWidth}`;
  if (fitScopes.get(grid) !== scope) {
    fitScopes.set(grid, scope);
    grid.style.removeProperty('--card-min');
  }
  const cards = /** @type {HTMLElement[]} */ ([...grid.querySelectorAll(':scope > .card')]);
  let need = 0;
  for (const c of cards) {
    const body = c.querySelector(':scope > .tile-body');
    if (!body || body.hasAttribute('data-fits')) continue;
    const wanted = c.offsetHeight - body.clientHeight + body.scrollHeight;
    if (wanted > c.offsetHeight) need = Math.max(need, wanted);
  }
  if (need) grid.style.setProperty('--card-min', `${need}px`);
}

/** @param {{ problem: import('../app/references.js').Problem, what: string }} props */
function ProblemNote({ problem, what }) {
  return (
    <div className="ref-problem" role="note">
      <b>{`Can't show this ${what}.`}</b> {problemText(problem)}
    </div>
  );
}

/**
 * Configuration references no card can show.
 * @param {{ problems: import('../app/references.js').Problem[] }} props
 */
function ConfigNotice({ problems }) {
  if (!problems.length) return null;
  return (
    <div className="config-notice" role="status">
      <b>Configuration problems</b>
      <ul>
        {problems.map((p, i) => (
          <li key={i}>{problemText(p)}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * @param {{ store: any, studyId: string, back: string, combine?: boolean, charts?: boolean, layouts?: Record<string, string> }} props `back` is the portfolio's address, with the
 *   view it was left in; `combine` shows similar KRIs in one card (#32).
 */
export function StudyPage({ store, studyId, back, combine = false, charts = false, layouts = {} }) {
  const version = useStore(store);
  const root = useRef(/** @type {HTMLDivElement | null} */ (null));
  const grid = useRef(/** @type {HTMLDivElement | null} */ (null));
  const fitState = useRef('');
  const committing = useRef(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (root.current) attachHoverTooltip(root.current);
  }, []);

  const study = store.studies.find((/** @type {any} */ s) => s.StudyID === studyId);
  /** @type {string[]} */
  const dates = study?.snapshots ?? [];
  const asOf = store.state.asOf;
  const found = asOf ? dates.lastIndexOf(asOf) : dates.length - 1;
  const visit = found < 0 ? dates.length - 1 : found;
  fitState.current = `${studyId}|${visit}|${expanded}|${combine}|${charts}|${PANELS.map((p) => layouts[p.setting]).join('|')}|${layouts.panels}`;
  committing.current = true;

  // A widget redrawn on its own, or a grid that changes width, may change the height the cards need. Within the page's
  // own render, the cards are measured once all of them are drawn.
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const fit = () => {
      if (!committing.current) fitCards(el, fitState.current);
    };
    el.addEventListener('widget-drawn', fit);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(el);
    return () => {
      el.removeEventListener('widget-drawn', fit);
      observer?.disconnect();
    };
  }, [study]);
  useLayoutEffect(() => {
    committing.current = false;
    if (grid.current) fitCards(grid.current, fitState.current);
  });

  if (!study) return <p className="muted">Unknown study: {studyId}</p>;

  const date = store.latestDate(studyId);
  const detail = store.state.detail;
  const cards = studyCards({ metrics: store.metrics, inactive: store.inactiveMetrics, visible: store.visibleMetrics() });
  const hidden = cards.filter((c) => c.hidden);
  const shown = expanded ? cards : cards.filter((c) => !c.hidden);
  // The control follows the last KRI card shown, or ends the grid when every KRI starts hidden, even with no card shown.
  const lastKri = shown.some((c) => c.kri) ? shown.findLastIndex((c) => c.kri) : shown.length - 1;
  const expand =
    hidden.length && !expanded ? (
      <button type="button" className="kri-more" data-kri-expand="" onClick={() => setExpanded(true)}>
        Show more
      </button>
    ) : null;
  const shared = { store, studyId, version, charts };
  const items = arrangeCards(shown, {
    panels: PANELS.map((p) => ({ ...p, layout: layouts[p.setting] ?? 'separate' })),
    everyMetric: layouts.panels === 'all',
    combined: combine ? COMBINED_CARDS : null,
  });
  const params = PARAMS.filter((p) => study.params[p] != null);

  return (
    <div className="study-page" data-study={studyId} ref={root}>
      <a href={back} className="back">
        ← Portfolio
      </a>
      <ConfigNotice problems={configProblems([...store.metrics, ...store.inactiveMetrics], { reportBase: store.reportBase, studyId })} />
      <div className="dd-head">
        <span className="study mono">{study.StudyID}</span>
        {study.params.nickname ? <span className="study nick">{study.params.nickname}</span> : null}
        <span className="meta">
          {params.map((p, i) => (
            <Fragment key={p}>
              {i ? ' · ' : ''}
              <span>{study.params[p]}</span>
            </Fragment>
          ))}
        </span>
        <span className="meta snapshot">
          Latest snapshot: <b>{date ?? '—'}</b>
        </span>
      </div>
      <div className="tiles cards" ref={grid}>
        {items.map((item) => {
          const group = item.cards;
          const opened = charts ? group.find((card) => card.kri && detail.metricId != null && detail.metricId === card.metric?.MetricID) : undefined;
          return (
            <Fragment key={group.map((card) => card.spec.id).join('+')}>
              {item.kind === 'panel' ? (
                <Panel panel={item.panel} cards={group} opened={opened} {...shared} />
              ) : item.kind === 'combined' ? (
                <CombinedCard cards={group} opened={opened} {...shared} />
              ) : (
                <Card card={group[0]} open={opened === group[0]} {...shared} />
              )}
              {opened ? <DetailPanel metric={opened.metric} store={store} studyId={studyId} version={version} /> : null}
              {group.includes(shown[lastKri]) ? expand : null}
            </Fragment>
          );
        })}
        {shown.length ? null : expand}
      </div>
    </div>
  );
}

/**
 * A range over the study's snapshot dates, unwired since the 23 Nov demo review (#48): the page shows the latest
 * snapshot only. Kept should earlier snapshots come back; `goToVisit(i)` would set the store's `asOf` to `dates[i]`,
 * or null for the newest. The range commits on `change` (pointer release), not `input`: `input` only retitles the live
 * label, so nothing re-renders mid-drag.
 * @param {{ dates: string[], visit: number, date: string | null, goToVisit: (i: number) => void }} props
 */
export function VisitScrubber({ dates, visit, date, goToVisit }) {
  const range = useRef(/** @type {HTMLInputElement | null} */ (null));
  const label = useRef(/** @type {HTMLElement | null} */ (null));

  useLayoutEffect(() => {
    if (range.current) range.current.value = String(visit);
  }, [visit]);

  useEffect(() => {
    const el = range.current;
    if (!el) return;
    const onInput = () => {
      if (label.current) label.current.textContent = dates[Number(el.value)] ?? '—';
    };
    const onChange = () => goToVisit(Number(el.value));
    el.addEventListener('input', onInput);
    el.addEventListener('change', onChange);
    return () => {
      el.removeEventListener('input', onInput);
      el.removeEventListener('change', onChange);
    };
  }, [dates, goToVisit]);

  if (dates.length < 2) {
    return (
      <span className="meta">
        Extract: <b>{date ?? '—'}</b>
      </span>
    );
  }
  return (
    <div className="visits">
      <input type="range" data-visit="" min="0" max={dates.length - 1} defaultValue={visit} step="1" aria-label="Visit" title="Pick a visit" ref={range} />
      <span className="meta">
        Visit <b>{`${visit + 1}/${dates.length}`}</b> · <b data-visit-label="" ref={label}>{dates[visit] ?? date ?? '—'}</b>
      </span>
    </div>
  );
}

/**
 * The card's value at the study's latest snapshot and its n / N, on the header's right (#48). Its hover names what n
 * and N count.
 * @param {{ metric: any, store: any, studyId: string }} props
 */
function CardValue({ metric, store, studyId }) {
  const study = store.studyRollup(studyId, store.latestDate(studyId), metric.MetricID);
  const value = cardValue(metric, study);
  return (
    <div className="card-value" data-tip={cardValueTip(metric, study) ?? undefined}>
      <span className="card-rate">
        <b className="big">{value.rate}</b>
        {value.unit ? <span className="unit">{value.unit}</span> : null}
      </span>
      <span className="card-nd">{`${value.n} / ${value.N}`}</span>
    </div>
  );
}

/**
 * A breakdown's notes, behind a marker in the card's footer (#48): its hover, or keyboard focus, shows them in full.
 * @param {{ notes: string[] }} props
 */
function NotesMarker({ notes }) {
  if (!notes.length) return null;
  return (
    <button type="button" className="notes" data-notes="" aria-label={`Notes: ${notes.join(' ')}`} data-tip={notes.map(esc).join('<br>')}>
      * Notes
    </button>
  );
}

/**
 * A card's header (#48): its title, whose hover gives the metric's definition, and its value and n / N.
 * @param {{ card: import('../app/study-cards.js').Card, store: any, studyId: string }} props
 */
function CardHead({ card, store, studyId }) {
  const { metric, def } = card;
  return (
    <div className="tile-head">
      <span className="name" data-tip={metric ? metricTip(metric) : undefined}>
        {card.title}
      </span>
      {def ? <CardValue metric={metric} store={store} studyId={studyId} /> : null}
    </div>
  );
}

/**
 * The toggle that opens a standard KRI's charts under its card.
 * @param {{ metric: any, open: boolean, store: any, label?: string }} props
 */
function ChartsToggle({ metric, open, store, label = 'Charts' }) {
  const toggle = () => store.set('detail', { metricId: open ? null : metric.MetricID, tab: store.state.detail.tab });
  return (
    <button type="button" className={`tile-more ${open ? 'on' : ''}`} data-detail-metric={metric.MetricID} aria-expanded={open} title="Full-size gsm.viz charts" onClick={toggle}>
      {label} {open ? '▴' : '▾'}
    </button>
  );
}

/**
 * One card: its header; its one widget or the reason it can't show it; and a footer with the breakdown's notes, the
 * detailed-report link and, on a standard KRI, the Charts drill-in.
 * @param {{ card: import('../app/study-cards.js').Card, open: boolean, store: any, studyId: string, version: number, charts?: boolean }} props
 */
export function Card({ card, open, store, studyId, version, charts = false }) {
  const { spec, metric, def, config, problem, kri } = card;
  const link = metric ? reportLink(metric, store.reportBase, location.href, studyId) : null;
  const [notes, setNotes] = useState('');
  return (
    <div className={kri ? 'tile card kri' : 'tile card'} data-card={spec.id} data-metric-id={metric?.MetricID}>
      <CardHead card={card} store={store} studyId={studyId} />
      {def ? (
        <Widget className="tile-body" def={def} metricId={metric.MetricID} config={config} store={store} studyId={studyId} version={version} onResult={(result) => setNotes((result?.notes ?? []).join('\n'))} />
      ) : (
        <div className="tile-body">{problem ? <ProblemNote problem={problem} what="card" /> : null}</div>
      )}
      <div className="tile-foot">
        <NotesMarker notes={notes ? notes.split('\n') : []} />
        {charts && kri && def ? <ChartsToggle metric={metric} open={open} store={store} /> : null}
        {link ? (
          <a className="report-link" href={link} target="_blank" rel="noopener">
            Detailed report ↗
          </a>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Similar standard KRIs in one card, on by default (#32): a compact header names them, and each is a row, its name and
 * value above its flag bar. One footer holds each one's Charts toggle and, where configured, its detailed-report link.
 * @param {{ cards: import('../app/study-cards.js').Card[], opened: any, store: any, studyId: string, version: number, charts?: boolean }} props
 */
function CombinedCard({ cards, opened, store, studyId, version, charts = false }) {
  const title = COMBINED_CARDS.find((c) => c.cards[0] === cards[0].spec.id)?.title ?? cards.map((c) => c.title).join(' · ');
  const links = cards.flatMap((card) => {
    const href = card.metric ? reportLink(card.metric, store.reportBase, location.href, studyId) : null;
    return href ? [{ card, href }] : [];
  });
  return (
    <div className="tile card kri combined" data-pair={cards.map((c) => c.spec.id).join(' ')}>
      <div className="tile-head">
        <span className="name">{title}</span>
      </div>
      <div className="tile-body card-parts">
        {cards.map((card) => (
          <section key={card.spec.id} className="card-part" data-card={card.spec.id} data-metric-id={card.metric?.MetricID}>
            <div className="part-head">
              <span className="name" data-tip={card.metric ? metricTip(card.metric) : undefined}>
                {card.title}
              </span>
              {card.def ? <CardValue metric={card.metric} store={store} studyId={studyId} /> : null}
            </div>
            {card.def ? (
              <Widget className="part-body" def={card.def} metricId={card.metric.MetricID} store={store} studyId={studyId} version={version} />
            ) : (
              <div className="part-body">{card.problem ? <ProblemNote problem={card.problem} what="card" /> : null}</div>
            )}
          </section>
        ))}
      </div>
      <div className="tile-foot">
        {charts ? <span className="foot-lab">Charts</span> : null}
        {charts
          ? cards.map((card) =>
              card.def ? <ChartsToggle key={card.spec.id} metric={card.metric} open={opened === card} store={store} label={COMBINED_LABELS[card.spec.id] ?? card.title} /> : null,
            )
          : null}
        {links.length ? (
          <span className="foot-links">
            <span className="foot-lab">Reports</span>
            {links.map(({ card, href }) => (
              <a key={card.spec.id} className="report-link" data-report-for={card.spec.id} href={href} target="_blank" rel="noopener" aria-label={`${card.title}: detailed report`}>
                {COMBINED_LABELS[card.spec.id] ?? card.title} ↗
              </a>
            ))}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/**
 * A metric's cards in one panel (#10): one header with the panel's title and the metric's value, a part per card, each
 * drawing its own widget, and one footer with the parts' notes, the metric's detailed-report link and Charts for a KRI
 * part. A part keeps its card's state: one that can't draw shows its card's title above its message. Parts keep their
 * breakdowns' top N, and the cards grow to fit.
 * @param {{ panel: import('../app/study-cards.js').PanelSpec, cards: import('../app/study-cards.js').Card[], opened: any, store: any, studyId: string, version: number, charts?: boolean }} props
 */
function Panel({ panel, cards, opened, store, studyId, version, charts = false }) {
  const [parts, setParts] = useState(/** @type {Record<string, { notes: string, state: string }>} */ ({}));
  const metric = cards.find((c) => c.metric)?.metric ?? null;
  const link = metric ? reportLink(metric, store.reportBase, location.href, studyId) : null;
  const shown = [...new Set(Object.values(parts).flatMap((p) => (p.notes ? p.notes.split('\n') : [])))];
  // A part that can't draw, or a KRI's flag bar, which has no section heading, is named by its card's title.
  const titled = (/** @type {import('../app/study-cards.js').Card} */ card) => card.kri || !card.def || ['empty', 'missing'].includes(parts[card.spec.id]?.state ?? '');
  return (
    <div className={`tile card panel${panel.layout === 'wide' ? ' wide' : ''}`} data-panel={panel.id} data-layout={panel.layout} data-parts={cards.length} data-metric-id={metric?.MetricID}>
      <div className="tile-head">
        <span className="name" data-tip={metric ? metricTip(metric) : undefined}>
          {panel.title}
        </span>
        {metric && cards.some((c) => c.def) ? <CardValue metric={metric} store={store} studyId={studyId} /> : null}
      </div>
      <div className="tile-body panel-parts">
        {cards.map((card) => (
          <section key={card.spec.id} className={card.kri ? 'panel-part kri' : 'panel-part'} data-card={card.spec.id} data-metric-id={card.metric?.MetricID}>
            {titled(card) ? <div className="part-title">{card.title}</div> : null}
            {card.def ? (
              <Widget
                className="part-body"
                def={card.def}
                metricId={card.metric.MetricID}
                config={panel.layout === 'bars' && panel.bars.includes(card.spec.id) ? { ...card.config, bar: true } : card.config}
                store={store}
                studyId={studyId}
                version={version}
                onResult={(result) => {
                  const next = { notes: (result?.notes ?? []).join('\n'), state: result?.state ?? 'ok' };
                  setParts((prev) => (prev[card.spec.id]?.notes === next.notes && prev[card.spec.id]?.state === next.state ? prev : { ...prev, [card.spec.id]: next }));
                }}
              />
            ) : (
              <div className="part-body">{card.problem ? <ProblemNote problem={card.problem} what="card" /> : null}</div>
            )}
          </section>
        ))}
      </div>
      <div className="tile-foot">
        <NotesMarker notes={shown} />
        {(charts ? cards.filter((c) => c.kri && c.def) : []).map((c) => (
          <ChartsToggle key={c.spec.id} metric={c.metric} open={opened === c} store={store} />
        ))}
        {link ? (
          <a className="report-link" href={link} target="_blank" rel="noopener">
            Detailed report ↗
          </a>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The drill-in panel under a standard KRI's card, across the grid: the standard KRI-report charts as tabs.
 * @param {{ metric: any, store: any, studyId: string, version: number }} props
 */
function DetailPanel({ metric, store, studyId, version }) {
  const { tab } = store.state.detail;
  const view = resolveView(tab, metric);
  return (
    <div className="detail">
      <div className="detail-head">
        <span className="abbr">{metric.Abbreviation}</span>
        <span className="detail-title" data-tip={metricTip(metric)}>
          {metric.Metric}
        </span>
        <div className="tabs" role="tablist">
          {DETAIL_TABS.map((t) => (
            <button key={t.widget} type="button" role="tab" className={t.widget === tab ? 'on' : ''} data-detail-tab={t.widget} aria-selected={t.widget === tab} onClick={() => store.set('detail', { ...store.state.detail, tab: t.widget })}>
              {t.label}
            </button>
          ))}
        </div>
        <button type="button" className="detail-close" data-detail-close="" aria-label="Close charts" onClick={() => store.set('detail', { ...store.state.detail, metricId: null })}>
          ✕
        </button>
      </div>
      {view.problem ? (
        <div className="detail-body">
          <ProblemNote problem={view.problem} what="view" />
        </div>
      ) : (
        <Widget className="detail-body" def={view.def} metricId={metric.MetricID} store={store} studyId={studyId} version={version} />
      )}
    </div>
  );
}
