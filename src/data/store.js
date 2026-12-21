import { orderMetrics, normalizeMetric, pivotGroups, indexResults } from './normalize.js';
import { selectLatestSnapshots, poolResults, bucketStudies, filterStudies, studyValue } from './rollup.js';
import { indexSummary, poolSummary, POPULATIONS } from './summary.js';
import { nextSort } from './sort.js';
import { groupAsConfigured, inOrder, ungrouped } from './catalog.js';
import { COLUMN_OPTIONS, DIST_ROW_CHOICES, GROUP_BY_OPTIONS, ON_OFF, PCT_LAYOUTS, STRIP_CHOICES, VIEWS, SHOW_OPTIONS } from '../app/portfolio-controls.js';
import { DIST_SIZES, DIST_TYPES } from '../app/dist-row.js';
import { readAdmin, writeAdmin } from '../app/admin-settings.js';
import { POP_COLUMNS } from '../app/portfolio-table.js';
import { PORTFOLIO_BUTTONS, portfolioDefaults, shownButtons } from './portfolio-config.js';

// The portfolio's single-valued settings in its URL: [param, state field, the controls' choices].
const SCALARS = [
  ['group', 'groupBy', GROUP_BY_OPTIONS],
  ['view', 'view', VIEWS],
  ['pct', 'pct', PCT_LAYOUTS],
  ['strip', 'strip', STRIP_CHOICES],
  ['dist', 'dist', DIST_ROW_CHOICES],
  ['dtype', 'dtype', DIST_TYPES],
  ['dsize', 'dsize', DIST_SIZES],
  ['dout', 'dout', ON_OFF],
  ['demph', 'demph', ON_OFF],
];
/** Settings with no configuration key: their built-in defaults (#47's Value and percentage, #62's Distribution row). */
const FIXED_DEFAULTS = { pct: 'beside', dist: 'shown', dtype: 'box', dsize: 'medium', dout: 'on', demph: 'off' };
const SHOW_PARTS = SHOW_OPTIONS.map(([part]) => part);
const COLUMN_PARTS = COLUMN_OPTIONS.map(([part]) => part);

/**
 * The Cell display an address asks for. Addresses from before #47 carried the View (overview / details) and the cell
 * mode apart: details with a custom cell mode is Custom.
 * @param {URLSearchParams} params
 */
function legacyView(params) {
  const view = params.get('view');
  if (view === 'overview') return 'compact';
  if (view === 'details') return params.get('cell') === 'custom' ? 'custom' : 'detailed';
  return view;
}

/** Params no setting reads: #35's retired views and highlight, #23's palette, #46's status filter and Metric panels setting,
 * #47's open groups and cell mode, #62's heatmap and Heatmap legend, and the Header setting (#76). */
const RETIRED_PARAMS = ['open', 'dfold', 'study', 'density', 'ramp', 'statuses', 'expand', 'cell', 'panels', 'heatmap', 'legend', 'header'];
/** Settings only a report's configuration makes: an address naming one carries no view, so it can't stand in for the saved one. */
const CONFIG_ONLY_PARAMS = ['controls'];

/**
 * An address in its current form, for a report that only carries the portfolio's (a study report): retired params
 * and configuration-only params removed, and an old View and cell mode rewritten as the Cell display (#47). Every other
 * param is kept as it is.
 * @param {URLSearchParams} params
 */
export function currentParams(params) {
  const out = new URLSearchParams(params);
  const view = legacyView(params);
  for (const key of [...RETIRED_PARAMS, ...CONFIG_ONLY_PARAMS]) out.delete(key);
  if (view != null && !VIEWS.some(([choice]) => choice === view)) out.delete('view');
  else if (view != null && view !== params.get('view')) out.set('view', view);
  // An unknown Value and percentage, Overview strip or Distribution setting carries no view, so it can't stand in for
  // the saved one (#47, #61, #62).
  const normalized = /** @type {Array<[string, string[][]]>} */ ([['pct', PCT_LAYOUTS], ['strip', STRIP_CHOICES], ['dist', DIST_ROW_CHOICES], ['dtype', DIST_TYPES], ['dsize', DIST_SIZES], ['dout', ON_OFF], ['demph', ON_OFF]]);
  for (const [key, choices] of normalized) {
    const known = out.getAll(key).find((v) => choices.some(([choice]) => choice === v));
    out.delete(key);
    if (known) out.set(key, known);
  }
  return out;
}

const moved = (/** @type {any[]} */ list, /** @type {number} */ from, /** @type {number} */ to) => {
  const out = [...list];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
};

/**
 * The known values of a set the user can empty. An emptied set is written as one empty value; a set whose values are
 * all unknown is the default rather than empty.
 * @param {URLSearchParams} params
 * @param {string} key
 * @param {string[]} options
 * @param {string[]} fallback
 */
function chosen(params, key, options, fallback) {
  const values = params.getAll(key);
  const kept = options.filter((o) => values.includes(o));
  return kept.length || (values.length && values.every((v) => v === '')) ? kept : fallback;
}

/**
 * PortfolioStore owns the loaded data and all view state for the program page.
 * Components read from it and call its setters; every mutation emits 'change'.
 * It is deliberately not a custom element — hosts that compose their own UI
 * (e.g. a gsm.kri htmlwidget) can drive it directly.
 */
export class PortfolioStore extends EventTarget {
  #summary = null;
  #defaults;
  /** @type {Set<string>} */
  #offCycle = new Set();

  /**
   * @param {{ manifest: any, snapshots: any[], summary?: any, config?: import('./portfolio-config.js').PortfolioConfig }} data
   *   The portfolio passes its summary and its configured defaults (#16), already checked; a study report passes
   *   neither.
   */
  constructor({ manifest, snapshots, summary, config }) {
    super();
    const defaults = portfolioDefaults(config);
    // The configuration's `strip` is true or false, and Config and the address say shown or hidden (#61).
    this.#defaults = { ...defaults, ...FIXED_DEFAULTS, strip: defaults.strip ? 'shown' : 'hidden' };
    const { active, inactive } = orderMetrics(manifest.metrics.map(normalizeMetric));
    this.metrics = active;
    this.inactiveMetrics = inactive;
    this.studies = manifest.studies;
    // Trends draw on every study's history, off-cycle ones included (#14).
    this.historyStudies = manifest.studies;
    this.generated = manifest.generated;
    this.reportBase = manifest.reportBase ?? null;
    /** A study document's panels (#52), or null on the portfolio. @type {import('../config/panels.js').PanelSpec[] | null} */
    this.panels = null;
    /** A study document's breakdown options (#52), or null on the portfolio. @type {Record<string, import('../config/distributions.js').BreakdownConfig> | null} */
    this.breakdowns = null;
    if (summary) {
      this.#summary = indexSummary(summary, manifest.studies);
      // Off-cycle studies are left out of every current figure; the cycle notice names them (#14).
      this.#offCycle = new Set(this.#summary.cycle.offCycle.map((s) => s.StudyID));
      this.studies = manifest.studies.filter((s) => !this.#offCycle.has(s.StudyID));
    }

    // StudyID -> SnapshotDate -> {snapshot, byMetric, groupParams}
    this.snapshotIndex = new Map();
    for (const snap of snapshots) {
      if (!this.snapshotIndex.has(snap.StudyID)) this.snapshotIndex.set(snap.StudyID, new Map());
      this.snapshotIndex.get(snap.StudyID).set(snap.SnapshotDate, {
        snapshot: snap,
        byMetric: indexResults(snap.results, { StudyID: snap.StudyID, SnapshotDate: snap.SnapshotDate }),
        groupParams: pivotGroups(snap.groups),
      });
    }

    this.state = {
      show: new Set(this.#defaults.show), // any of num | den | rate | trend; cells stack what's on
      columns: new Set(this.#defaults.columns), // the table's optional columns shown: name | enroll | status (#21)
      view: this.#defaults.view, // the Cell display (#47): 'compact' (headline tiles) | 'detailed' (as defined) | 'custom' (`show`)
      pct: this.#defaults.pct, // 'beside' | 'below': a cell's percentage beside its count or beneath it (#47)
      strip: this.#defaults.strip, // 'shown' | 'hidden': the overview strip above the table (#61)
      dist: this.#defaults.dist, // 'shown' | 'hidden': the Distribution row under the Portfolio total (#62)
      dtype: this.#defaults.dtype, // the Distribution row's plot type, one of DIST_TYPES
      dsize: this.#defaults.dsize, // the Distribution row's plot height, one of DIST_SIZES
      dout: this.#defaults.dout, // 'on' | 'off': outliers coloured in their cells and plots
      demph: this.#defaults.demph, // 'on' | 'off': ▲▼ on outlier cells
      groupBy: this.#defaults.groupBy, // 'none' (one row per study) | a study param
      filters: { therapeutic_area: new Set(), phase: new Set(), status: new Set(), product: new Set(), study: new Set() },
      hiddenMetrics: new Set(this.#defaultHidden()), // MetricIDs switched off; a band shows while any of its metrics is on
      order: /** @type {string[] | null} */ (null), // the reader's metric order (#56), every MetricID offered; null is the configured order
      collapsed: new Set(), // group-by buckets closed by the user; every group opens by default (#47)
      sort: { key: null, dir: null }, // key: 'label' | 'meta' | a MetricID
      detail: { metricId: null, tab: 'viz-bar' }, // study-page drill-in panel (W4)
      asOf: null, // view the portfolio as of this date; the study page's visit scrubber drives it
      admin: readAdmin(new URLSearchParams()), // the Admin panel's settings (#46)
      // StudyID marked in the table. Unwired since the 19 Nov 2026 design review (#35): nothing sets it, and the address
      // doesn't carry it; kept for a possible enhanced version of the page.
      highlightStudy: null,
    };
  }

  get #index() {
    if (!this.#summary) throw new Error('a study report carries no portfolio summary');
    return this.#summary;
  }

  /** The portfolio's snapshot cycle and the studies left out of it (#14); null in a study report. */
  get cycle() {
    return this.#summary?.cycle ?? null;
  }

  /** Header click: cycle the sort for a column ('label'/'meta' are text/numeric row attributes; anything else is a MetricID). */
  toggleSort(key, { numeric = true } = {}) {
    this.state.sort = nextSort(this.state.sort, key, { numeric });
    this.#emit();
  }

  /**
   * Site-level metrics are the dashboard's core input: study and portfolio
   * rates are derived here by pooling site rows, so any new site-level metric
   * in the pipeline appears automatically. Study- and country-level metrics
   * (e.g. QTLs) need different plumbing — a future release — and are held
   * back rather than mis-aggregated. A subject-level metric has no results
   * to pool, so the portfolio offers no column for it (#72).
   */
  supportedMetrics() {
    return this.metrics.filter((m) => m.GroupLevel === 'Site' && !this.#defaults.exclude.includes(m.MetricID));
  }

  /**
   * The metrics a study page's panels show: the visible supported ones, and the subject-level ones, which a panel
   * shows by their site-level breakdowns and the portfolio has no column to hide (#72).
   */
  panelMetrics() {
    return [...this.visibleMetrics(), ...this.metrics.filter((m) => m.GroupLevel === 'Subject')];
  }

  /** Supported catalog minus the metrics switched off — what views should render. */
  visibleMetrics() {
    return this.supportedMetrics().filter((m) => !this.state.hiddenMetrics.has(m.MetricID));
  }

  /** Metrics banded into groups: as configured (#16's `groups`), or all in one; in the reader's order, if any (#56). */
  metricCategories(metrics = this.visibleMetrics()) {
    const configured = this.#configuredCategories(metrics);
    const order = this.state?.order;
    return order ? inOrder(configured, order) : configured;
  }

  /** @param {any[]} metrics */
  #configuredCategories(metrics) {
    return this.#defaults.groups ? groupAsConfigured(metrics, this.#defaults.groups) : ungrouped(metrics);
  }

  /** Moves a metric to place `to` (from 0) in its group (#56). */
  moveMetric(metricId, to) {
    const groups = this.metricCategories(this.supportedMetrics());
    const group = groups.find((g) => g.metrics.some((/** @type {any} */ m) => m.MetricID === metricId));
    if (!group || to < 0 || to >= group.metrics.length) return;
    const from = group.metrics.findIndex((/** @type {any} */ m) => m.MetricID === metricId);
    this.#setOrder(groups.map((g) => (g === group ? { ...g, metrics: moved(g.metrics, from, to) } : g)));
  }

  /** Moves a group, with its metrics, to place `to` (from 0) among the groups (#56). */
  moveGroup(name, to) {
    const groups = this.metricCategories(this.supportedMetrics());
    const from = groups.findIndex((g) => g.category === name);
    if (from < 0 || to < 0 || to >= groups.length) return;
    this.#setOrder(moved(groups, from, to));
  }

  /** @param {Array<{ metrics: any[] }>} groups */
  #setOrder(groups) {
    this.state.order = this.#orderOf(groups);
    this.#emit();
  }

  /** The groups' MetricIDs in order, or null when that is the configured order. @param {Array<{ metrics: any[] }>} groups */
  #orderOf(groups) {
    const ids = groups.flatMap((g) => g.metrics.map((m) => m.MetricID));
    const configured = this.#configuredOrder();
    return ids.length === configured.length && ids.every((id, i) => id === configured[i]) ? null : ids;
  }

  #configuredOrder() {
    return this.#configuredCategories(this.supportedMetrics()).flatMap((g) => g.metrics.map((/** @type {any} */ m) => m.MetricID));
  }

  /**
   * Every group's name, in order, whatever is hidden, when there are groups to choose between: none without `groups`,
   * and none when one group holds every metric, since hiding the only band would leave the table without metrics.
   */
  /**
   * A metric group's icon in the overview strip (#61): the one its configuration names, or the generic one.
   * @param {string} name
   */
  groupIcon(name) {
    return this.#defaults.groups?.find((/** @type {{ name: string }} */ g) => g.name === name)?.icon ?? 'group';
  }

  groupNames() {
    const names = this.#defaults.groups ? this.metricCategories(this.supportedMetrics()).map((g) => g.category) : [];
    return names.length > 1 ? names : [];
  }

  /** The MetricIDs of the named groups, among those with a checkbox (`groupNames`). @param {string[]} names */
  #metricsOfGroups(names) {
    const offered = this.groupNames();
    return this.metricCategories(this.supportedMetrics())
      .filter((g) => offered.includes(g.category) && names.includes(g.category))
      .flatMap((g) => g.metrics.map((/** @type {any} */ m) => m.MetricID));
  }

  /** The metrics off by default: those the configuration hides, and those of a group it marks hidden (#16). */
  #defaultHidden() {
    const hiddenGroups = (this.#defaults.groups ?? []).filter((g) => g.hidden).map((g) => g.name);
    const configured = this.#defaults.metrics.filter((id) => !this.#defaults.exclude.includes(id));
    return [...new Set([...configured, ...this.#metricsOfGroups(hiddenGroups)])];
  }

  /** A group's checkbox (#21): with all its metrics on, switches them all off; otherwise switches them all on. */
  toggleGroup(name) {
    const ids = this.#metricsOfGroups([name]);
    const set = this.state.hiddenMetrics;
    const allOn = ids.every((id) => !set.has(id));
    for (const id of ids) allOn ? set.add(id) : set.delete(id);
    this.#emit();
  }

  /**
   * Highlights one of the table's studies for the session (#62), or clears the highlight given null, or given the
   * highlighted study unless `toggle` is false. A study in a closed group opens it, so its row shows.
   * @param {string | null} studyId
   */
  highlight(studyId, { toggle = true } = {}) {
    const { state } = this;
    state.highlightStudy = studyId && (!toggle || state.highlightStudy !== studyId) ? studyId : null;
    const study = state.groupBy === 'none' ? null : this.studies.find((s) => s.StudyID === state.highlightStudy);
    if (study) state.collapsed.delete(String(studyValue(study, state.groupBy) ?? '(missing)'));
    this.#emit();
  }

  /** The studies the table has a row for: those the filters leave, each with a snapshot as of the as-of date. */
  tableStudies() {
    const filtered = this.filteredStudies();
    const latest = this.latestFor(filtered);
    return filtered.filter((s) => latest.has(s.StudyID));
  }

  /**
   * The portfolio view as URL params, so a link reopens the same view and a study report can carry it there and back.
   * Defaults are left out, so the default view has no params. A list is one param per value, in catalog order, since
   * study values may contain commas; `order` (#56) is in the reader's order.
   */
  programParams() {
    const { state } = this;
    const params = new URLSearchParams();
    const add = (key, values) => values.forEach((v) => params.append(key, v));
    // A set that can be emptied writes an empty value, so that it differs from the default.
    const addSet = (key, values) => (values.length ? add(key, values) : params.set(key, ''));
    for (const [key, field] of SCALARS) if (state[field] !== this.#defaults[field]) params.set(key, state[field]);
    if (state.groupBy !== 'none') add('collapse', this.#bucketValues().filter((v) => state.collapsed.has(v)));
    if (state.sort.key && state.sort.dir) {
      params.set('sort', state.sort.key);
      params.set('dir', state.sort.dir);
    }
    if (SHOW_PARTS.some((p) => state.show.has(p) !== this.#defaults.show.includes(p))) addSet('show', SHOW_PARTS.filter((p) => state.show.has(p)));
    if (COLUMN_PARTS.some((p) => state.columns.has(p) !== this.#defaults.columns.includes(p))) addSet('cols', COLUMN_PARTS.filter((p) => state.columns.has(p)));
    const options = this.filterOptions();
    for (const param of Object.keys(state.filters)) add(`filter.${param}`, options[param].filter((v) => state.filters[param].has(v)));
    const hidden = this.#offeredIds().filter((id) => state.hiddenMetrics.has(id));
    // Written even when it equals the configured default: a study report has no configuration, and takes the hidden
    // metrics from the link.
    if (hidden.length || this.#defaultHidden().length) addSet('hide', hidden);
    if (state.order) add('order', state.order);
    return writeAdmin(params, state.admin);
  }

  /** Restore what programParams() wrote: an absent param is its configured default, and unknown values are dropped. One 'change'. */
  applyProgramParams(params) {
    const { state } = this;
    const known = (values, options) => values.filter((v) => options.includes(v));
    for (const [key, field, choices] of SCALARS) {
      const v = key === 'view' ? legacyView(params) : params.get(key);
      state[field] = choices.some(([choice]) => choice === v) ? v : this.#defaults[field];
    }
    state.collapsed = new Set(state.groupBy === 'none' ? [] : known(params.getAll('collapse'), this.#bucketValues()));
    state.admin = readAdmin(params);
    const [sortKey, dir] = [params.get('sort'), params.get('dir')];
    const sortable = ['label', 'meta', ...POP_COLUMNS.map((c) => c.key), ...this.#offeredIds()];
    state.sort = sortable.includes(sortKey) && (dir === 'asc' || dir === 'desc') ? { key: sortKey, dir } : { key: null, dir: null };
    state.show = new Set(chosen(params, 'show', SHOW_PARTS, this.#defaults.show));
    state.columns = new Set(chosen(params, 'cols', COLUMN_PARTS, this.#defaults.columns));
    const options = this.filterOptions();
    for (const param of Object.keys(state.filters)) state.filters[param] = new Set(known(params.getAll(`filter.${param}`), options[param]));
    this.#applyMetricParams(params, this.#defaultHidden());
    this.#applyOrder(params.getAll('order'));
    // An older address or saved view hid whole groups apart from their metrics; it opens with those metrics off.
    for (const id of this.#metricsOfGroups(params.getAll('hidegroup'))) state.hiddenMetrics.add(id);
    this.#emit();
  }

  /**
   * What a study report takes from the portfolio's params: the hidden metrics, and those an older link's hidden groups
   * hid (`hidebygroup`). One 'change'.
   */
  applyMetricParams(params) {
    this.#applyMetricParams(params, this.#defaults.metrics);
    const ids = this.metrics.map((m) => m.MetricID);
    for (const id of params.getAll('hidebygroup')) if (ids.includes(id)) this.state.hiddenMetrics.add(id);
    this.#emit();
  }

  /**
   * An address's metric order (#56): the metrics it names, once each, first in their group and their groups first; the
   * rest in their configured order. Null when that is the configured order.
   * @param {string[]} values
   */
  #applyOrder(values) {
    const offered = new Set(this.supportedMetrics().map((m) => m.MetricID));
    const named = [...new Set(values)].filter((id) => offered.has(id));
    this.state.order = named.length ? named : null;
    if (this.state.order) this.state.order = this.#orderOf(this.metricCategories(this.supportedMetrics()));
  }

  /** @param {URLSearchParams} params @param {string[]} fallback */
  #applyMetricParams(params, fallback) {
    this.state.hiddenMetrics = new Set(chosen(params, 'hide', this.#offeredIds(), fallback));
  }

  /**
   * An address in its current form (`currentParams`), without what it says of the metrics the configuration excludes
   * (#16): their `hide` and older `hidebygroup` values, and a sort by one; and without the `order` values (#56) of any
   * metric the portfolio doesn't offer, whether excluded or gone from the catalog. So an old link that names only them
   * carries no view, and the view saved in the browser opens instead. An emptied `hide`, which shows every metric, is
   * kept.
   * @param {URLSearchParams} params
   */
  currentForm(params) {
    const out = currentParams(params);
    const offered = new Set(this.supportedMetrics().map((m) => m.MetricID));
    const keep = (/** @type {string} */ key, /** @type {(id: string) => boolean} */ kept) => {
      const values = out.getAll(key);
      if (values.every(kept)) return;
      out.delete(key);
      for (const id of values) if (kept(id)) out.append(key, id);
    };
    keep('order', (id) => offered.has(id));
    const excluded = this.#defaults.exclude;
    if (!excluded.length) return out;
    for (const key of ['hide', 'hidebygroup']) keep(key, (id) => !excluded.includes(id));
    if (excluded.includes(out.get('sort') ?? '')) {
      out.delete('sort');
      out.delete('dir');
    }
    return out;
  }

  /** Which of the portfolio's header buttons its configuration shows. */
  get buttons() {
    return shownButtons(this.#defaults.controls, PORTFOLIO_BUTTONS);
  }

  /** The configured note beside the portfolio's title (#16), or null when it is empty or blank. */
  get note() {
    return this.#defaults.note.trim() ? this.#defaults.note : null;
  }

  /** Every catalog MetricID but those the configuration excludes (#16), which no setting or address can name. */
  #offeredIds() {
    return this.metrics.map((m) => m.MetricID).filter((id) => !this.#defaults.exclude.includes(id));
  }

  #bucketValues() {
    return bucketStudies(this.studies, this.state.groupBy).map((b) => String(b.value));
  }

  toggleMetric(metricId) {
    const set = this.state.hiddenMetrics;
    set.has(metricId) ? set.delete(metricId) : set.add(metricId);
    this.#emit();
  }

  /** Shows every metric. */
  showAllMetrics() {
    this.state.hiddenMetrics.clear();
    this.#emit();
  }

  #emit() {
    // The highlight goes with its study's row: a filter or as-of date that removes the row clears it (#62).
    const id = this.state.highlightStudy;
    if (id && !this.tableStudies().some((s) => s.StudyID === id)) this.state.highlightStudy = null;
    this.dispatchEvent(new CustomEvent('change'));
  }

  set(key, value) {
    this.state[key] = value;
    if (key === 'groupBy') this.state.collapsed.clear();
    this.#emit();
  }

  /** @param {string} key @param {string} value */
  setAdmin(key, value) {
    this.state.admin = { ...this.state.admin, [key]: value };
    this.#emit();
  }

  toggleFilter(param, value) {
    const set = this.state.filters[param];
    set.has(value) ? set.delete(value) : set.add(value);
    this.#emit();
  }

  toggleShow(part) {
    const set = this.state.show;
    set.has(part) ? set.delete(part) : set.add(part);
    this.#emit();
  }

  toggleColumn(part) {
    const set = this.state.columns;
    set.has(part) ? set.delete(part) : set.add(part);
    this.#emit();
  }

  /** Return every setting the address holds to its configured default, as a fresh load with no hash would. One 'change'. */
  reset() {
    this.state.highlightStudy = null;
    this.applyProgramParams(new URLSearchParams());
  }

  clearFilters() {
    for (const set of Object.values(this.state.filters)) set.clear();
    this.#emit();
  }

  activeFilterCount() {
    return Object.values(this.state.filters).reduce((n, set) => n + set.size, 0);
  }

  toggleBucketOpen(bucketValue) {
    const set = this.state.collapsed;
    set.has(bucketValue) ? set.delete(bucketValue) : set.add(bucketValue);
    this.#emit();
  }

  /** Distinct values per filterable param, for building filter controls; a missing or blank value is no choice. */
  filterOptions() {
    const out = {};
    for (const param of Object.keys(this.state.filters)) {
      const values = this.studies.map((s) => studyValue(s, param));
      out[param] = [...new Set(values.filter((v) => v !== null))].sort();
    }
    return out;
  }

  filteredStudies() {
    return filterStudies(this.studies, this.state.filters);
  }

  /**
   * The counts behind the previews of `param`'s values (#22): for a value, how many studies would pass the filters with
   * it selected or cleared, the other way from now. One pass over the studies with the filters' own matching: a study
   * has one value per field, so the studies passing the other fields, tallied by value, give every value's count.
   * @param {string} param
   * @returns {(value: string) => number}
   */
  countsIfToggled(param) {
    const selected = this.state.filters[param];
    const others = filterStudies(this.studies, { ...this.state.filters, [param]: new Set() });
    /** @type {Map<string, number>} */
    const byValue = new Map();
    for (const s of others) {
      const v = studyValue(s, param);
      if (v !== null) byValue.set(v, (byValue.get(v) ?? 0) + 1);
    }
    const of = (/** @type {string} */ v) => byValue.get(v) ?? 0;
    const now = [...selected].reduce((n, v) => n + of(v), 0);
    return (value) => (selected.has(value) ? (selected.size === 1 ? others.length : now - of(value)) : (selected.size ? now : 0) + of(value));
  }

  latestFor(studies = this.filteredStudies()) {
    return selectLatestSnapshots(studies, this.state.asOf);
  }

  #entry(studyId, date) {
    return this.snapshotIndex.get(studyId)?.get(date);
  }

  /**
   * A study's value for one metric, DERIVED by pooling its site rows —
   * never read from a pipeline study-level row. Shape mirrors a results row
   * (Numerator / Denominator / Metric) plus NumSites.
   */
  studyRollup(studyId, date, metricId) {
    const rows = this.siteRows(studyId, date, metricId);
    if (!rows.length) return null;
    const { Numerator, Denominator, Rate } = poolResults(rows);
    return { Numerator, Denominator, Metric: Rate, NumSites: rows.length };
  }

  /** This study's latest snapshot date, respecting the store-wide asOf. */
  latestDate(studyId) {
    const study = this.studies.find((s) => s.StudyID === studyId);
    if (!study) return null;
    return selectLatestSnapshots([study], this.state.asOf).get(studyId) ?? null;
  }

  /** Reporting_Distributions site rows for one metric; undefined when the snapshot publishes none, with no table or an empty one. */
  distributionRows(studyId, date, metricId) {
    const rows = this.#entry(studyId, date)?.snapshot.distributions;
    return rows?.length ? rows.filter((d) => d.MetricID === metricId) : undefined;
  }

  /** Reporting_Bounds rows for one metric (scatter envelope); empty when the snapshot has none. */
  boundsRows(studyId, date, metricId) {
    const bounds = this.#entry(studyId, date)?.snapshot.bounds ?? [];
    return bounds.filter((b) => b.MetricID === metricId);
  }

  /** Reporting_Groups EAV rows for the snapshot — gsm.viz's groupMetadata format as-is. */
  groupRows(studyId, date) {
    return this.#entry(studyId, date)?.snapshot.groups ?? [];
  }

  /**
   * Study-level Reporting_Groups params as of ONE snapshot, pivoted wide.
   * The manifest's `params` are the study's most recent snapshot; these track
   * whichever snapshot the view is showing, so they respect `asOf`. Falls back
   * to the manifest when a snapshot carries no Study-level group rows.
   */
  studyParamsAt(studyId, date) {
    return (
      this.#entry(studyId, date)?.groupParams.get(studyId) ??
      this.studies.find((s) => s.StudyID === studyId)?.params ??
      {}
    );
  }

  /**
   * Participant populations (P4) across a set of studies, from each study's latest counts in the summary: Screened /
   * Enrolled / Dosed from Reporting_Groups `ScreenedCount` / `ParticipantCount` / `DosedCount`. `asOf` only decides which
   * studies count: the summary carries no earlier counts. Each is null when no counted study reports it, so a missing
   * value is never rendered as a real zero.
   */
  population(studies) {
    const ids = [...this.latestFor(studies).keys()];
    return Object.fromEntries(
      Object.entries(POPULATIONS).map(([key, param]) => {
        const reported = ids.map((id) => this.#index.population(id, param)).filter((n) => n != null);
        return [key, reported.length ? reported.reduce((a, b) => a + b, 0) : null];
      }),
    );
  }

  /** Site rows for one metric across every snapshot of the study (time series input). */
  siteRowsHistory(studyId, metricId) {
    const study = this.studies.find((s) => s.StudyID === studyId);
    if (!study) return [];
    return study.snapshots.flatMap((date) => this.siteRows(studyId, date, metricId));
  }

  /**
   * One row per snapshot the study carries, whichever one the page shows (`asOf`), in gsm.viz's results shape, for the
   * time-series widget (#17): the metric's site rows pooled as `studyRollup` pools them. A snapshot without the
   * metric's site rows has no counts; one whose pooled denominator is 0 keeps its numerator. Either has no Metric.
   * Score and Flag are null: a pooled rate has neither.
   */
  studySeries(studyId, metricId) {
    const study = this.studies.find((s) => s.StudyID === studyId);
    if (!study) return [];
    return [...study.snapshots]
      .sort()
      .map((date) => {
        const pooled = this.studyRollup(studyId, date, metricId);
        return {
          GroupID: studyId,
          GroupLevel: 'Study',
          MetricID: metricId,
          SnapshotDate: date,
          Numerator: pooled?.Numerator ?? null,
          Denominator: pooled?.Denominator ?? null,
          Metric: pooled?.Metric ?? null,
          Score: null,
          Flag: null,
        };
      });
  }

  siteRows(studyId, date, metricId) {
    return this.#entry(studyId, date)?.byMetric.get(metricId)?.site ?? [];
  }

  /**
   * Pooled rollup for a set of studies at their latest snapshots, from the
   * summary: Σ site numerators / Σ site denominators, plus the site flag
   * distribution. One study or the whole portfolio — same math.
   */
  rollup(studies, metricId) {
    return poolSummary(this.#index, this.latestFor(studies), metricId);
  }

  buckets() {
    return bucketStudies(this.filteredStudies(), this.state.groupBy);
  }

  /** The filtered studies whose history the trends draw on, off-cycle ones included (#14). */
  filteredHistory() {
    return filterStudies(this.historyStudies, this.state.filters);
  }

  /** Each group's history studies, off-cycle ones included, by group value. */
  historyBuckets() {
    return new Map(bucketStudies(this.filteredHistory(), this.state.groupBy).map((b) => [String(b.value), b.studies]));
  }

  /**
   * Portfolio pooled rate per snapshot grid date (D5). Each study contributes
   * its latest snapshot as of the grid date; studies with none yet are absent.
   * An aggregate with a study in cycle ends on the cycle's date, even when every such study last reported earlier in
   * the cycle's window, so it ends on its current value, that point marked `reported: false`; one study's series keeps
   * to its own snapshots (#14).
   */
  trendSeries(metricId, studies = this.filteredHistory(), aggregate = true) {
    const cycle = this.cycle?.SnapshotDate;
    const inCycle = studies.filter((s) => !this.#offCycle.has(s.StudyID));
    const reported = new Set(studies.flatMap((s) => s.snapshots));
    const gridDates = [...new Set([...reported, ...(aggregate && cycle && inCycle.length ? [cycle] : [])])].filter((d) => !cycle || d <= cycle).sort();
    return gridDates.map((date) => {
      // The cycle's own point is a current figure, so like the totals it leaves off-cycle studies out (#14).
      const counted = date === cycle ? inCycle : studies;
      const { Rate, NumStudies } = poolSummary(this.#index, selectLatestSnapshots(counted, date), metricId);
      return { date, rate: Rate, nStudies: NumStudies, ...(!reported.has(date) && { reported: false }) };
    });
  }
}
