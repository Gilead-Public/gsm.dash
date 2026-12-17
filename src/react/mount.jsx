// @ts-check
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { applyAdmin, readAdmin, writeAdmin } from '../app/admin-settings.js';
import { arrangementKey, arrangementParams, configured, readArrangement, withArrangement, withoutArrangement } from '../app/card-arrangement.js';
import { DEFAULT_TITLE } from '../app/default-title.js';
import { panelKeys } from '../app/panel-widgets.js';
import { PortfolioStore, currentParams } from '../data/store.js';
import { STUDY_BUTTONS, shownButtons } from '../data/portfolio-config.js';
import { browserStorage, openingParams, readView, viewKey, viewParams, writeView } from '../app/saved-view.js';
import '../widgets/index.js';
import { readPortfolioDocument, readStudyDocument } from './document.js';
import { ErrorState } from './ErrorState.jsx';
import { StudyPage } from './StudyPage.jsx';
import { PortfolioPage } from './PortfolioPage.jsx';
import { StudyControls } from './StudyControls.jsx';

/** @param {import('./document.js').StudyDocument} doc */
function storeFor(doc) {
  const manifest = { generated: doc.generated, reportBase: doc.reportBase, metrics: doc.metrics, studies: [doc.study] };
  const store = new PortfolioStore({ manifest, snapshots: doc.snapshots });
  store.panels = doc.panels ?? null;
  store.breakdowns = doc.breakdowns ?? null;
  return store;
}

/** @param {import('./document.js').PortfolioDocument} doc */
function portfolioStoreFor(doc) {
  const manifest = { generated: doc.generated, reportBase: doc.reportBase, metrics: doc.metrics, studies: doc.studies };
  return new PortfolioStore({ manifest, snapshots: [], summary: doc.summary, config: doc.config });
}

const hashParams = () => new URLSearchParams(location.hash.slice(1));
const savedView = () => readView(browserStorage(), viewKey(location.pathname));

/**
 * The portfolio keeps its view in the URL's hash, rewritten in place on every change so the history is not filled,
 * and saves it in the browser, which restores it when the portfolio opens with no view in its address.
 * @param {PortfolioStore} store
 */
function syncHash(store) {
  const storage = browserStorage();
  const key = viewKey(location.pathname);
  const defaults = viewParams(store.programParams()).toString();
  const write = () => {
    const params = store.programParams();
    const hash = params.toString();
    const url = `${location.href.split('#')[0]}${hash ? `#${hash}` : ''}`;
    if (url !== location.href) history.replaceState(null, '', url);
    writeView(storage, key, viewParams(params), defaults);
    applyAdmin(store.state.admin);
  };
  store.applyProgramParams(openingParams(hashParams(), readView(storage, key), (params) => store.currentForm(params)));
  write();
  store.addEventListener('change', write);
}

/** @param {URLSearchParams} params */
const writeHash = (params) => {
  const hash = params.toString();
  history.replaceState(null, '', `${location.href.split('#')[0]}${hash ? `#${hash}` : ''}`);
};

/**
 * Keeps a study's arrangement of its cards (#59) in the browser, or forgets it when it is the configured one.
 * @param {string} studyId
 * @param {import('../app/card-arrangement.js').Arrangement} arrangement
 * @param {string[]} keys
 */
const keepArrangement = (studyId, arrangement, keys) => writeView(browserStorage(), arrangementKey(location.pathname, studyId), arrangementParams(arrangement, keys), '');

/**
 * A study report and its header controls (#24, #46, #59). An Admin change rewrites only the Admin settings in the
 * address, and an arrangement change only `cardorder` and `cardhide`, keeping the portfolio's view it arrived with, so
 * the back link, built from the current address without the arrangement, carries the view and the Admin settings.
 * @param {{ store: PortfolioStore, studyId: string, portfolio: boolean, keys: string[], opening: import('../app/card-arrangement.js').Arrangement, buttons: Record<string, boolean> }} props
 */
function StudyReport({ store, studyId, portfolio, keys, opening, buttons }) {
  const [admin, setAdmin] = useState(() => readAdmin(hashParams()));
  const [arrangement, setArrangement] = useState(opening);
  const change = (/** @type {string} */ key, /** @type {string} */ value) => {
    const next = { ...admin, [key]: value };
    writeHash(writeAdmin(hashParams(), next));
    applyAdmin(next);
    setAdmin(next);
  };
  const arrange = (/** @type {import('../app/card-arrangement.js').Arrangement} */ next) => {
    writeHash(withArrangement(hashParams(), next, keys));
    keepArrangement(studyId, next, keys);
    setArrangement(next);
  };
  const view = withoutArrangement(hashParams()).toString();
  // The report's buttons sit in the study page's bar (#48), whose hovers the page's own handle.
  const controls = <StudyControls admin={admin} onAdmin={change} panels={store.panels ?? []} keys={keys} catalog={[...store.metrics, ...store.inactiveMetrics]} arrangement={arrangement} onArrange={arrange} shown={buttons} />;
  return (
    <>
      <StudyPage store={store} studyId={studyId} back={portfolio ? `./portfolio.html${view ? `#${view}` : ''}` : null} combine={admin.combine === 'on'} charts={admin.charts === 'on'} layouts={{ deaths: admin.deaths, eligibility: admin.eligibility }} optional={admin.optional === 'shown'} eyebrow={admin.eyebrow} eyebrows={admin.eyebrows === 'every'} arrangement={arrangement} controls={controls} />
    </>
  );
}

/**
 * Puts the document's logo before the title (#901), once it is known to be whole. An image element takes a PNG whose
 * data is damaged and shows what it can of it, often nothing, so `createImageBitmap`, which refuses one, decides.
 * @param {Element} heading
 * @param {{ src: string, alt: string }} logo
 */
async function showLogo(heading, { src, alt }) {
  const image = Object.assign(new Image(), { src, alt });
  const box = Object.assign(document.createElement('span'), { className: 'logo' });
  box.append(image);
  try {
    const bytes = Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    (await createImageBitmap(new Blob([bytes], { type: 'image/png' }))).close();
    await image.decode();
  } catch {
    return;
  }
  heading.before(box);
}

/**
 * Starts whichever page this is. Every page carries the same code, so the page names itself in `data-page`.
 * @param {HTMLElement | null} el
 */
export function mount(el) {
  if (!el) throw new Error('the report has no #app element');
  const page = document.body.dataset.page;
  if (page !== 'study' && page !== 'portfolio') throw new Error(`unknown report page "${page}"`);
  const text = document.getElementById('gsm-data')?.textContent;
  const root = createRoot(el);
  applyAdmin(readAdmin(hashParams()));
  const result = page === 'study' ? readStudyDocument(text) : readPortfolioDocument(text);
  if (!result.ok) return root.render(<ErrorState errors={result.errors} kind={page} />);
  const { title = DEFAULT_TITLE, logo } = result.doc;
  const heading = document.querySelector('header.app h1');
  if (heading) heading.textContent = title;
  if (heading && logo) showLogo(heading, logo);
  if (page === 'portfolio') {
    const store = portfolioStoreFor(/** @type {import('./document.js').PortfolioDocument} */ (result.doc));
    // The configured note sits beside the title (#16), as plain text.
    if (store.note) heading?.insertAdjacentElement('afterend', Object.assign(document.createElement('p'), { className: 'header-note', textContent: store.note }));
    document.title = title;
    syncHash(store);
    return root.render(<PortfolioPage store={store} />);
  }
  const doc = /** @type {import('./document.js').StudyDocument} */ (result.doc);
  const { StudyID } = doc.study;
  const store = storeFor(doc);
  document.title = `${StudyID} · ${title}`;
  // The portfolio's view rides on in the address and the back link, in its current form (#46, #47); with none in the
  // address, the view saved in the browser. So does the study's own arrangement (#59), saved per study.
  const current = currentParams(openingParams(hashParams(), savedView(), currentParams));
  const keys = panelKeys(store.panels ?? []);
  const arrangement = readArrangement(current, keys) ?? readArrangement(readView(browserStorage(), arrangementKey(location.pathname, StudyID)), keys) ?? configured(keys);
  const opening = withArrangement(current, arrangement, keys);
  if (opening.toString() !== hashParams().toString()) writeHash(opening);
  keepArrangement(StudyID, arrangement, keys);
  store.applyMetricParams(current);
  root.render(<StudyReport store={store} studyId={StudyID} portfolio={doc.portfolio !== false} keys={keys} opening={arrangement} buttons={shownButtons(doc.controls, STUDY_BUTTONS)} />);
}
