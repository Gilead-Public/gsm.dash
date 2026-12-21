// @ts-check
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { attachHoverTooltip, metricTip } from '../app/tooltip.js';
import { cardValue, cardValueTip, headerShare, shareValue, shareValueTip } from '../app/card-value.js';
import { distributionConfig } from '../config/distributions.js';
import { NOT_AVAILABLE, esc } from '../util/format.js';
import { configProblems, problemText, resolveView } from '../app/references.js';
import { reportLink } from '../app/report-links.js';
import { DETAIL_TABS } from '../app/study-page-spec.js';
import { arrangePanels, studyCards, withoutOptional } from '../app/study-cards.js';
import { ADMIN_LAYOUTS } from '../app/admin-settings.js';
import { inPanelOrder, withoutPanels } from '../app/card-arrangement.js';
import { panelKeys, widgetOptions } from '../app/panel-widgets.js';
import { useStore } from './useStore.js';
import { Widget } from './Widget.jsx';

// The study overview (#32): one grid of panels, as the panel configuration lists them, at the study's latest snapshot
// (#48); and, with Charts on (#46), a drill-in panel of gsm.viz charts under a metric's panel.

const PARAMS = ['therapeutic_area', 'protocol_indication', 'phase', 'status', 'product'];

/** A Bars card's options, one object per card, so its widget redraws only when the card does. */
const barred = new WeakMap();
/** @param {any} card */
const barConfig = (card) => {
  if (!barred.has(card)) barred.set(card, { ...card.config, bar: true });
  return barred.get(card);
};

/** The grid width and page state each grid's shared card height was found for. */
const fitScopes = new WeakMap();

/**
 * Every card has one height (#32): the configured one, or more while some card's content needs it.
 * Until the page state or the grid's width changes the height only grows, so a breakdown given more room doesn't
 * shrink it again. Every card header has one height too (#48), the tallest header's need, refitted each time.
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
  // A head's need comes from what it holds, an eyebrow above a title included, not from the height it was given, so
  // heads can shrink. An eyebrow set above the card is out of the flow and not counted.
  const inFlow = (/** @type {Element} */ e) => getComputedStyle(e).position !== 'absolute';
  const needOf = (/** @type {Element} */ h) => {
    const s = getComputedStyle(h);
    const rects = [...h.children].filter(inFlow).map((k) => k.getBoundingClientRect());
    const content = rects.length ? Math.max(...rects.map((r) => r.bottom)) - Math.min(...rects.map((r) => r.top)) : 0;
    return content + parseFloat(s.paddingTop) + parseFloat(s.paddingBottom) + parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth);
  };
  // A combined card's header is its eyebrow and the heads of its first metrics, which the stylesheet marks (#58).
  const fits = cards.map((c) => {
    const title = c.querySelector(':scope > .tile-head');
    const heads = [...c.querySelectorAll(':scope > .tile-body > .panel-block > .part-head')];
    const leads = heads.filter((h) => getComputedStyle(h).getPropertyValue('--lead').trim() === '1');
    return { c, heads, leads, title: title && inFlow(title) ? needOf(title) : 0, lead: Math.max(0, ...leads.map(needOf)) };
  });
  // An eyebrow above its card (#46) is out of the flow too: each row of cards makes room above itself for its tallest,
  // as its cards' top margin. A row is the cards whose boxes start at one top, their margins aside.
  /** @type {Map<number, { cards: HTMLElement[], room: number }>} */
  const rows = new Map();
  for (const c of cards) {
    const brows = [...c.querySelectorAll(':scope > .tile-head, :scope > .tile-head > .eyebrow')].filter((e) => !inFlow(e));
    const room = Math.max(0, ...brows.map((e) => e.getBoundingClientRect().height + parseFloat(getComputedStyle(e).marginBottom)));
    const top = Math.round(c.offsetTop - (parseFloat(getComputedStyle(c).marginTop) || 0));
    const row = rows.get(top) ?? { cards: [], room: 0 };
    rows.set(top, { cards: [...row.cards, c], room: Math.max(row.room, room) });
  }
  for (const { cards: row, room } of rows.values()) {
    for (const c of row) {
      if (room) c.style.setProperty('--brow-room', `${Math.ceil(room)}px`);
      else c.style.removeProperty('--brow-room');
    }
  }
  const head = Math.ceil(Math.max(0, ...fits.map((f) => f.title + f.lead)));
  if (head) grid.style.setProperty('--head-min', `${head}px`);
  else grid.style.removeProperty('--head-min');
  for (const { c, heads, leads, title } of fits) {
    if (leads.length) c.style.setProperty('--lead-min', `${Math.max(0, head - title)}px`);
    else c.style.removeProperty('--lead-min');
    // The other metric heads side by side in one card take the taller's height, so what follows them starts level.
    const parts = c.querySelector(':scope > .tile-body.panel-parts');
    const rest = heads.filter((h) => !leads.includes(h));
    if (parts && rest.length > 1 && getComputedStyle(parts).display === 'grid') c.style.setProperty('--part-head-min', `${Math.ceil(Math.max(...rest.map(needOf)))}px`);
    else c.style.removeProperty('--part-head-min');
  }
  let need = 0;
  for (const c of cards) {
    const body = c.querySelector(':scope > .tile-body');
    if (!body) continue;
    // From every part's own height, the body's from its content: a header taller than the card would otherwise leave
    // the body no height and itself partly outside the card, uncounted.
    const s = getComputedStyle(c);
    const parts = [...c.children].filter((p) => p.getClientRects().length && !['absolute', 'fixed'].includes(getComputedStyle(p).position));
    const wanted =
      parts.reduce((n, p) => {
        const ps = getComputedStyle(p);
        return n + (p === body ? body.scrollHeight : p.getBoundingClientRect().height) + parseFloat(ps.marginTop) + parseFloat(ps.marginBottom);
      }, 0) +
      Math.max(0, parts.length - 1) * (parseFloat(s.rowGap) || 0) +
      parseFloat(s.paddingTop) + parseFloat(s.paddingBottom) + parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth);
    if (wanted > c.offsetHeight + 0.5) need = Math.max(need, Math.ceil(wanted));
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
 * @param {{ store: any, studyId: string, back: string | null, combine?: boolean, charts?: boolean, layouts?: Record<string, string>, optional?: boolean, eyebrow?: string, eyebrows?: boolean, arrangement?: import('../app/card-arrangement.js').Arrangement | null, controls?: import('react').ReactNode }} props `back` is the portfolio's address, with the
 *   view it was left in, or null when no portfolio report sits beside the study's (#54); `combine` keeps a panel's
 *   metrics together (#32); `layouts` holds the Admin panel's layout overrides by setting (#46); `arrangement` is the
 *   reader's order of the panels and the ones hidden (#59), which leave no card under Show more. `eyebrow` is where the
 *   eyebrows sit, which changes the headers' heights, and `eyebrows` gives every single-metric card one too (#46).
 *   `controls` are the report's buttons, which sit in the study bar (#48, #24).
 */
export function StudyPage({ store, studyId, back, combine = false, charts = false, layouts = {}, optional = false, eyebrow = 'above', eyebrows = false, arrangement = null, controls = null }) {
  const version = useStore(store);
  const root = useRef(/** @type {HTMLDivElement | null} */ (null));
  const grid = useRef(/** @type {HTMLDivElement | null} */ (null));
  const fitState = useRef('');
  const committing = useRef(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (root.current) attachHoverTooltip(root.current);
  }, []);

  // The study bar's popovers fit the window beneath it, wherever it is before it sticks (#48): the stylesheet caps them
  // from the bar's foot, kept here as the page scrolls, the window changes, or the bar or the page header above it
  // changes size.
  useEffect(() => {
    const bar = /** @type {HTMLElement | null | undefined} */ (root.current?.querySelector('.study-bar'));
    if (!bar) return;
    let frame = 0;
    const place = () => {
      frame = 0;
      bar.style.setProperty('--pop-top', `${Math.ceil(bar.getBoundingClientRect().bottom)}px`);
    };
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    place();
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    const watch = new ResizeObserver(queue);
    watch.observe(bar);
    const header = document.querySelector('header.app');
    if (header) watch.observe(header);
    return () => {
      removeEventListener('scroll', queue);
      removeEventListener('resize', queue);
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  const study = store.studies.find((/** @type {any} */ s) => s.StudyID === studyId);
  /** @type {string[]} */
  const dates = study?.snapshots ?? [];
  const asOf = store.state.asOf;
  const found = asOf ? dates.lastIndexOf(asOf) : dates.length - 1;
  const visit = found < 0 ? dates.length - 1 : found;
  // A move changes no card's size, so only the hidden panels are part of the state (#59).
  fitState.current = `${studyId}|${visit}|${expanded}|${combine}|${charts}|${optional}|${Object.keys(ADMIN_LAYOUTS).map((k) => layouts[k]).join('|')}|${eyebrow}|${eyebrows}|${arrangement?.hidden.join(',')}|${arrangement?.fill}`;
  committing.current = true;
  // Built once per store change, so a reader's arrangement reorders the same cards and their widgets keep their draws.
  const configured = useMemo(
    () => studyCards({ metrics: store.metrics, inactive: store.inactiveMetrics, visible: store.panelMetrics(), panels: store.panels ?? [], breakdowns: store.breakdowns ?? {} }),
    [store, version],
  );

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
  const panels = store.panels ?? [];
  const breakdowns = store.breakdowns ?? {};
  const keys = panelKeys(panels);
  const cards = withoutPanels(optional ? configured : withoutOptional(configured), keys, arrangement?.hidden ?? []);
  const hidden = cards.filter((c) => c.hidden);
  const arranged = arrangePanels(expanded ? cards : cards.filter((c) => !c.hidden), panels, {
    layouts: Object.fromEntries(Object.entries(ADMIN_LAYOUTS).map(([setting, id]) => [id, layouts[setting] === 'auto' ? undefined : layouts[setting]])),
    combine,
  });
  const items = arrangement ? inPanelOrder(arranged, arrangement.order) : arranged;
  const shared = { store, studyId, version, charts, eyebrows };
  const params = PARAMS.filter((p) => study.params[p] != null);

  return (
    <div className="study-page" data-study={studyId} ref={root}>
      {/* The study bar (#48): the way back, the study and the report's buttons, kept at the top as the cards scroll. */}
      <div className="study-bar">
        {back && (
          <a href={back} className="back">
            ← Portfolio
          </a>
        )}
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
        <div id="header-controls">{controls}</div>
      </div>
      <ConfigNotice problems={configProblems([...store.metrics, ...store.inactiveMetrics], { reportBase: store.reportBase, studyId, panels, breakdowns })} />
      <div className="tiles cards" ref={grid} data-fill={arrangement?.fill === false ? undefined : ''}>
        {items.map((item, i) => {
          const opened = charts ? item.blocks.flatMap((b) => b.cards).find((card) => card.kri && detail.metricId != null && detail.metricId === card.metric?.MetricID) : undefined;
          // Keyed by its panel and its own id, as a tuple, so a reader's move reorders the cards and each keeps its state
          // (#59). Items alike in both come from one panel, in its order, which a move never changes.
          const seen = items.slice(0, i).filter((o) => o.panel === item.panel && o.id === item.id).length;
          return (
            <Fragment key={JSON.stringify([item.panel, item.id, seen])}>
              <Panel item={item} opened={opened} {...shared} />
              {opened ? <DetailPanel metric={opened.metric} store={store} studyId={studyId} version={version} /> : null}
            </Fragment>
          );
        })}
        {hidden.length && !expanded ? (
          <button type="button" className="kri-more" data-kri-expand="" onClick={() => setExpanded(true)}>
            Show more
          </button>
        ) : null}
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
 * and N count. With `header`, they are that breakdown category's share (#72), and "Not available" where the study has
 * no rows for the breakdown or the metric's breakdown options don't give it. A subject-level metric without `header`
 * has no figure of its own: nothing shows, or "Not available" where the study has no breakdown rows for it at all.
 * @param {{ metric: any, header?: import('../config/panels.js').HeaderShare | null, store: any, studyId: string }} props
 */
function CardValue({ metric, header = null, store, studyId }) {
  if (header || metric.GroupLevel === 'Subject') {
    const rows = store.distributionRows(studyId, store.latestDate(studyId), metric.MetricID);
    if (!header && rows?.some((/** @type {any} */ r) => r.GroupLevel === 'Site')) return null;
    const options = header ? distributionConfig(metric, store.breakdowns ?? {}, widgetOptions(metric, 'distribution-bar') ?? {}, [...store.metrics, ...store.inactiveMetrics]) : null;
    const share = header ? headerShare(rows, header, options) : null;
    const shown = shareValue(share);
    return (
      <div className={`card-value${shown ? '' : ' na'}`} data-share={header?.section ?? ''} data-tip={(header && shareValueTip(share, header, options)) ?? undefined}>
        <span className="card-rate">
          <b className="big">{shown ? shown.rate : NOT_AVAILABLE}</b>
        </span>
        {shown ? <span className="card-nd">{`${shown.n} / ${shown.N}`}</span> : null}
      </div>
    );
  }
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
 * One panel (#10, #32): its header; a block per metric, each widget a part; and one footer with the parts' notes, each
 * metric's detailed-report link and, with Charts on, its Charts toggle. With one metric, the header carries its value
 * and n / N; with several, each block's heading does and the panel's title is the header's eyebrow. Every head is a
 * block inside the card, none joining its top edge (#58). With `eyebrows`, a one-metric card's eyebrow is its configured
 * panel's title, over its metric's name, or its own title when the panel is split apart, unless the two are the same
 * (#46). A part that can't draw shows its title above its message.
 * @param {{ item: import('../app/study-cards.js').Item, opened: any, store: any, studyId: string, version: number, charts?: boolean, eyebrows?: boolean }} props
 */
function Panel({ item, opened, store, studyId, version, charts = false, eyebrows = false }) {
  const [parts, setParts] = useState(/** @type {Record<string, { notes: string, state: string }>} */ ({}));
  const { blocks } = item;
  const cards = blocks.flatMap((b) => b.cards);
  const single = item.category ? null : blocks[0];
  const named = item.split ? item.title : single?.metric?.Metric ?? single?.label;
  const brow = eyebrows && !!named && !!item.panelTitle && named.trim().toLowerCase() !== item.panelTitle.trim().toLowerCase();
  const notes = [...new Set(Object.values(parts).flatMap((p) => (p.notes ? p.notes.split('\n') : [])))];
  const drawn = (/** @type {import('../app/study-cards.js').Block} */ b) => b.metric && b.cards.some((c) => c.def);
  const links = blocks.flatMap((b) => {
    const href = b.metric ? reportLink(b.metric, store.reportBase, location.href, studyId) : null;
    return href ? [{ block: b, href }] : [];
  });
  const toggles = charts ? cards.filter((c) => c.kri && c.def) : [];
  const kriOnly = !single && cards.length > 0 && cards.every((c) => c.kri && c.def);
  const kind = (/** @type {import('../app/study-cards.js').Card} */ card) =>
    card.kri ? 'kri' : card.spec.type === 'table' ? 'summary' : card.spec.type === 'time-series' ? 'series' : card.spec.type === 'distribution' ? 'breakdown' : '';
  const between = !!single && single.cards.filter((c) => !(c.kri && c.def)).map(kind).join() === 'breakdown,series,breakdown';
  const labelOf = (/** @type {any} */ metric) => blocks.find((b) => b.metric === metric)?.label ?? metric.Metric;
  // A part that can't draw is named by its card's title.
  const titled = (/** @type {import('../app/study-cards.js').Card} */ card) => !card.def || ['empty', 'missing'].includes(parts[card.spec.id]?.state ?? '');
  const part = (/** @type {import('../app/study-cards.js').Card} */ card, /** @type {number} */ i) =>
    // A flag-status widget's value and n / N are in the head; its part, empty and hidden, only keeps its place.
    card.kri && card.def ? (
      <section key={`${i}:${card.spec.id}`} className="panel-part kri" data-card={card.spec.id} data-metric-id={card.metric.MetricID} hidden />
    ) : (
    <section key={`${i}:${card.spec.id}`} className={`panel-part ${kind(card)}`.trim()} data-card={card.spec.id} data-metric-id={card.metric?.MetricID}>
      {titled(card) ? <div className="part-title">{card.title}</div> : null}
      {card.def ? (
        <Widget
          className="part-body"
          def={card.def}
          metricId={card.metric.MetricID}
          config={item.bars && card.spec.bar ? barConfig(card) : card.config}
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
  );
  return (
    <div
      className={`tile card panel${item.wide ? ' wide' : ''}${single ? '' : ' category'}${kriOnly ? ' kri-only' : ''}`}
      data-panel={item.id}
      data-entry={item.panel}
      data-layout={item.layout}
      data-columns={single ? single.cards.filter((c) => !c.kri && !['table', 'time-series'].includes(c.spec.type)).length : undefined}
      data-metric-id={single?.metric?.MetricID}
    >
      <div className="tile-head">
        {brow ? <span className="eyebrow">{item.panelTitle}</span> : null}
        <span className="name" data-tip={single?.metric ? metricTip(single.metric) : undefined}>
          {brow ? named : item.title}
        </span>
        {single && drawn(single) ? <CardValue metric={single.metric} header={single.header} store={store} studyId={studyId} /> : null}
      </div>
      <div className={`tile-body panel-parts${between ? ' series-between' : ''}`}>
        {single
          ? single.cards.map(part)
          : blocks.map((b) => (
              <section key={b.place} className="panel-block" data-block={b.key} data-metric-id={b.metric?.MetricID}>
                <div className="part-head">
                  <span className="name" data-tip={b.metric ? metricTip(b.metric) : undefined}>
                    {b.metric?.Metric ?? b.label ?? b.key}
                  </span>
                  {drawn(b) ? <CardValue metric={b.metric} header={b.header} store={store} studyId={studyId} /> : null}
                </div>
                {b.cards.map(part)}
              </section>
            ))}
      </div>
      <div className="tile-foot">
        <NotesMarker notes={notes} />
        {toggles.length > 1 ? <span className="foot-lab">Charts</span> : null}
        {toggles.map((c, i) => (
          <ChartsToggle key={`${i}:${c.spec.id}`} metric={c.metric} open={opened === c} store={store} label={toggles.length > 1 ? labelOf(c.metric) : 'Charts'} />
        ))}
        {single && links.length ? (
          <a className="report-link" href={links[0].href} target="_blank" rel="noopener">
            Detailed report ↗
          </a>
        ) : null}
        {!single && links.length ? (
          <span className="foot-links">
            <span className="foot-lab">Reports</span>
            {links.map(({ block, href }) => (
              <a key={block.place} className="report-link" data-report-for={block.key} href={href} target="_blank" rel="noopener" aria-label={`${block.metric.Metric}: detailed report`}>
                {block.label ?? block.metric.Metric} ↗
              </a>
            ))}
          </span>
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
