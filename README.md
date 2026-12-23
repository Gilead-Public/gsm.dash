# gsm.dash

> **Status: early prototype.** APIs, the data contract, and the widget
> framework are all subject to change. Every number in the example data is
> simulated.

Executive dashboard reports for the gsm ecosystem: a portfolio overview and one report per study.

## Intended use

gsm.dash displays precomputed clinical-trial oversight metrics for central monitoring review, for one study or
across a portfolio of studies.

- **Users:** central monitoring and study teams reviewing study and portfolio status.
- **Inputs:** aggregated outputs of the gsm.reporting data model (results, groups, bounds, distributions). No
  participant-level data.
- **What it computes:** display arithmetic on those outputs only: summing site rows to study or portfolio level,
  percentages of displayed counts, sorting and grouping.
- **What it does not do:** derive metrics, scores or flags (the upstream gsm pipeline does), make decisions, or
  write data back.
- **Validation:** its regulatory classification is not yet confirmed, so it is developed to the GxP standard in
  the meantime. Requirements are GitHub issues with numbered acceptance criteria, every test names the criterion
  it evidences, and each validation run produces a traceability matrix and a hashed evidence bundle (see
  `validation/`).
References in code comments to "design doc §n", "Qn" and "Wn" point at this
project's internal requirements and design documentation.

gsm.dash consumes **standardized metric outputs from the gsm.reporting data
model** — never raw clinical data. Each report is one self-contained HTML file,
built with Astro and React, that opens from disk or from any static host.

**Input model:** site-level metrics are the core input. The dashboard derives
study rates and multi-study rates itself by pooling site-level rows, so any
new site-level metric added to the pipeline appears automatically. Study- and
country-level metrics (e.g. QTLs) need different plumbing and are held back
until a future release. A subject-level metric has no results rows: a study
page shows it by its site-level breakdown rows, and the portfolio has no column
for it (#72). Participant rows are never part of a report.

## Quick start

```sh
npm install
npm test               # rollup/normalize units + contract schema conformance
npm run build:reports  # portfolio.html and one report per study in dist/reports; each opens from disk
```

## Releasing

Pull requests go to `dev`. `main` only takes releases, each in a pull request from `dev`.

1. In a pull request into `dev`, set the version in `package.json` and `package-lock.json`, and write its notes in
   `NEWS.md` under `# gsm.dash <version>`.
2. Open a pull request from `dev` into `main`, and merge it with a merge commit: squashing would leave `dev` and `main`
   with different histories. Then tag that merge commit and push the tag: `git tag v<version> <commit>`, then
   `git push origin v<version>`. For a candidate, add `-rc1` to the tag; the version and its notes stay the same.
3. The tag starts `release.yml`. It waits for that commit's validation run, checks it with
   `validation/draft-release.js`, and drafts the GitHub release with the notes and the run's evidence, templates and
   schemas. On any problem it drafts nothing. Once the cause is fixed, re-run it from the Actions tab. It never changes
   a published release. If validation ran again since the draft, delete the draft before re-running, so its notes and
   evidence are from the same run.
4. Read the draft on the Releases page and publish it.

The acceptance of the visual criteria is a person's, so nothing attaches it for them.

## Publishing

GitHub Pages shows only an accepted release: the reports from its validation run, published byte for byte.

1. Download and unzip `validation-run-<id>-<attempt>.zip` from the release. After comparing the screenshots it lists, accept
   every in-scope visual criterion:
   `node validation/accept.js <run folder> <ids> --accept --reviewer "<name>"`.
2. Attach the run folder's `acceptance.json` to the release: `gh release upload <tag> <run folder>/acceptance.json`.
3. `gh workflow run pages.yml --ref main -f tag=<tag>`. The workflow checks the run and its acceptance with
   `validation/release.js`, replaces the release's evidence with the same run's, its acceptance included, and publishes
   its reports. On any problem, it publishes nothing.

Both workflows need the run's artifact, which GitHub keeps for 90 days by default. The evidence on the release doesn't
expire:
- `acceptance.json`: who accepted each visual criterion, and the screenshots they accepted;
- `run.json`: the run's commit, environment, steps and result;
- `manifest.jsonl`: the SHA-256 of each file the run built, each test attachment, and the matrix and results;
- `traceability-matrix.html`: every criterion with its tests and results. It predates the acceptance, so it lists
  visual criteria as awaiting it;
- `validation-run-<id>-<attempt>.zip`: the whole run, with its acceptance once published. The matrix's screenshot links work from here.

The release also carries `gsm-dash-templates.zip`: the two blank report templates and the JSON schemas that the run's
reports were made from, for a package that fills them with its own data. `manifest.jsonl` lists each under `build/`.

To share a build for feedback without releasing it: every CI run that passes also uploads
`gsm-dash-reports-<id>-<attempt>`, which holds just its tested reports and a read-me. It isn't a reviewed release.

## What's here

- `src/data/` — `PortfolioStore` plus the normalize / **rollup** modules.
  `rollup.js` is the numeric heart (pooled Σn/Σd, per-study latest-snapshot
  selection, NA-inclusive flag distributions) and the double-programming QC
  target.
- `src/pages/`, `src/react/` — the reports: an Astro page each for the
  portfolio and a study, with one React root rendering it from one injected
  document (gsm.viz inlined into study reports). Hovering a metric's header
  shows its definition from `Reporting_Metrics` (#20). The portfolio's
  controls sit in its header (#22, #24): **Filters & grouping**, a chip bar collapsed on
  load (Study, Product, Therapeutic area, Phase, Status; a field no study has a
  value for gets no chip, and a blank value is no value), then Group rows by;
  a table with no studies or no metrics says which, with Clear filters or Show
  all metrics; above the table, an overview strip shows the enrolled participants, then a tile per
  metric group with its icon and its visible metrics' Portfolio total values, whose hovers are the total row's;
  clicking a tile scrolls the table to that group's band and briefly rings the group's columns, the ring moving
  with them (#61); under the Portfolio total, a Distribution row plots each metric's spread across the studies the table
  shows (Boxplot + outliers by default, Beeswarm or Strip + IQR),
  with the portfolio as a line; a study beyond 1.5 × IQR of its column's quartiles is an outlier, its cell tinted
  orange above or blue below, with ▲▼ before its value as an option (Compact's abbreviation tiles widen 5px for
  it, and a value too long to share its tile, such as 1000.00 per 28 days, has it in the tile's corner), and hovering a row or a plot links the study's
  marks and row; a study can be highlighted for the session, by Config's Highlight study, a click on its row outside
  its links (again to clear) or a click on a plot (the nearest study within 9px, its row brought into view): its
  row takes the accent tint and bands, a diamond marks it in every plot, and the status line names it; a filter that
  removes it clears it; the page is one window high, and only the table's frame scrolls, its column headings,
  Portfolio total and Distribution row stuck at its top; the frame is at least 240px high, and leaves about three
  study rows below those rows when long headings make them tall, unless the table needs less, and a window too short
  for that scrolls the page too (#62);
  **Config**, by what it changes: the Overview strip, Shown or Hidden (#61), then Cells (the Cell display: Compact, Detailed,
  or Custom with its cell contents; #47), Distribution (the row, its Type, Size, Outlier colors, ▲▼ marks and
  Highlight study; #62) and Columns (Study
  columns: study name, **Enrolled**, on by default, Status, #21; and the
  metrics, each configured group's heading with a checkbox over its metrics,
  ticked, half-ticked or clear, and a caret, closed by default, that shows
  them; a band shows while any of its metrics is on);
  **Reset**; and
  **Admin**, a demo tool for the theme, the study grid's cards per row, Config
  as a popover or side panel, the units under the Detailed
  table's headings (hidden by default), the portfolio's metric labels
  (the catalog's `ShortName` by default, falling back to the abbreviation, or the
  abbreviation or full name), whether a panel's metrics
  stay together, the Charts drill-in, off by default, the layouts of the
  Premature Deaths and Eligibility panels (#46), and whether the portfolio's
  cycle notice shows (#14). Enrolled, the
  Population band's one column, is the summary's `ParticipantCount`, summed
  over the row's studies; screened shows in the hovers. The study page
  is one grid of panels at the study's latest snapshot (#48), as the panel
  configuration lists them: each holds one metric or several related ones,
  and each metric its widgets: its breakdowns, or for premature deaths a
  summary table of them (#10), and for a standard KRI a flag bar of its sites
  (#11). A panel with one
  metric gives its value and n / N in its header; one with several gives each
  metric's beside its name. A panel is one card wide (Stacked) or two (Side by
  side), and every card has one height. The Admin panel can override the two
  panels' layouts (Stacked, Side by side, Bars or Separate), show the
  breakdowns the configuration hides (Optional breakdowns), and give each
  metric of a panel a panel of its own.
  A breakdown names its total, its notes sit behind a footer marker, and
  it shows its whole top N, then "+ k more" and "Not recorded"; every card
  grows to fit, so nothing is clipped. Breakdowns read the
  production distributions' columns, and a section's entry in the study document's
  `breakdowns` can name its categories, its blank one included. Its back link reads
  "← Portfolio". Links
  between reports are relative and carry the portfolio's view in the hash.
  The browser also keeps the view, without the Admin settings, per reports
  folder: a report opened with no view in its address restores it, and Reset
  or a return to the defaults forgets it. Where the browser refuses storage,
  the reports work from the address alone.
  `src/app/` holds the rules and text both pages share.
- `src/widgets/` — the **widget framework** (see the Widget Framework
  proposal artifact): a build-time registry of small composable views. Each
  widget declares a `dataSpec` naming the contract layers it needs; the host
  resolves the data against its layer allow-list (the exec build never
  carries `listings`). A widget that is unknown, needs a layer the host
  doesn't carry, or doesn't apply to the metric (`appliesTo`) is never
  swapped for another: its card shows a placeholder naming it and the
  reason, and configuration no card can show is listed above the study
  page (`src/app/references.js`). Shipped set: `distribution-bar` (#10),
  `kri-summary` (a standard KRI's flag-status widget, whose value and n / N
  show in its card's head, #32), and `threshold-list` (watch sites — its
  derivation is a pure, unit-tested export per the "widgets render, the
  pipeline computes" boundary).
- **The study view** — the study page's configuration, which every study
  document carries in two blocks (#52; `docs/specs/study-view-configuration.md`):
  `panels`, each panel's title, layout and metrics, and each metric's widgets
  in order, a flag-status widget and its breakdowns, each naming the one
  section it shows, or a summary table of a section's categories
  (`src/data/summary-table.js`); and `breakdowns`, each metric's breakdown
  options (`src/config/distributions.js`). The dashboard has none of its own:
  the R wrapper writes them, and gsm.dash's own reports take them from
  `examples/study-view.yaml`.
  Only the panels select widgets; the catalog's `WidgetConfigs` may extend a
  metric's breakdown options. A breakdown marked `hidden` shows only with the
  Admin panel's Optional breakdowns (#46). A widget whose metric is unknown or
  inactive, which doesn't apply to its metric, or which names an unknown
  section shows a placeholder (#12).
  Metrics the portfolio hides are left out (#27), with any panel left empty,
  and metrics hidden by default appear after the one "Show more" control. The
  tile views are retired (#35): a catalog entry's `Widgets`, or a `Widget` or
  `WidgetConfigs` naming Details, Trend over time, a flag view or Report link,
  is listed in the page's notice. A study
  document without either block, or with one that isn't in its shape
  (`schemas/study-document.schema.json`), is refused; one naming an unknown
  metric or breakdown, or the same widget id twice, opens with a placeholder for
  each and a line in the page's notice, which also lists a repeated panel id. Each panel shows the
  widgets of its own entry.
- `src/widgets/viz/` — **gsm.viz adapters**: the standard KRI-report charts
  as widgets (`viz-bar`, `viz-scatter`, `viz-timeseries`), fed by the same
  site-level rows, group metadata, bounds and snapshot history the contract
  already carries. With the Admin panel's Charts on (#46; off by default),
  each metric with a flag bar on the study page opens a Charts drill-in panel
  with these as tabs, across the grid after the card (#32); CTQ cards have
  none (#35). Each adapter guards the gsm.viz call and
  degrades to a labeled placeholder if a chart cannot run in widget mode.
  gsm.viz is vendored under `public/vendor/` (see its README) until it ships
  as an ESM package: its 2.5.0 release.

### Known gsm.viz widget-mode gaps (to raise upstream)

- Ships only as an IIFE global (`window.gsmViz.default`); no ESM/npm build.
- Charts are not theme-aware (Chart.js default inks), so the adapters place
  them on a light card even in dark mode.
- `scatterPlot` sizes points by `ParticipantCount` from group metadata; when
  the key is absent the radius is `NaN` and points vanish instead of
  falling back to a default size.
- `groupOverview` hardcodes gsm.kri's site-risk-score metric ID and docs
  URL as defaults (harmless when the metric is absent — the column is
  simply omitted).
- `src/scales/flags.js` — the single flag scale; colors live in CSS tokens.
- `src/charts/sparkline.js` — D5 renderer. Deliberate seam: swaps to
  `@gilead-biostats/gsm.viz`'s `sparkline` once gsm.viz ships as an ESM
  package (design doc §7).
- `schemas/` — the **normative JSON contract**: `portfolio.json` manifest,
  the counts-only `summary.json` that every portfolio number comes from, and
  one study-snapshot file per study × snapshot date, columns mirroring the
  gsm.core reporting data model exactly. The R-side export writer validates
  against these.
- `scripts/package-reports.mjs` inlines each built page into a template;
  `scripts/inject.mjs` puts one data document into it (built by
  `scripts/portfolio-document.mjs` or `scripts/study-document.mjs`, with a
  schema in `schemas/`); `Rscript scripts/inject.R` does the same in base R,
  writing the same bytes. A document that fails its schema shows an error state.
- `scripts/generate-example-data.mjs` — deterministic simulated portfolio
  (12 studies × ~6 monthly snapshots, real gsm.kri metric catalog IDs, all
  numbers fake).

## Data

Each report carries its data as one injected document (`<script type="application/json"
id="gsm-data">`), checked against its schema when it loads. The portfolio's holds the
catalog, the studies, the counts-only summary and its configuration, if any. A study's
holds the catalog, the study's manifest entry and all its snapshots. Either may carry a
`title` (#24), which the render step sets; the header and the browser tab show it, and
"gsm.dash" when there is none. Either may also carry a `logo` (#76), an embedded PNG
(`src`, a base64 data URL) and its alternative text (`alt`), shown before the title. The
templates ship no logo.

Portfolio defaults (#16): an optional `config.json` beside `portfolio.json` sets the
portfolio's initial grouping (`groupBy`), cell values (`show`),
hidden metrics (`metrics`, MetricIDs), metrics left out altogether (`exclude`, MetricIDs: no
column and no checkbox in Config, whatever an address or saved view says; study reports keep
them), optional table columns (`columns`: `name`, `enroll`,
`status`; #21), Cell display (`view`: `compact`, `detailed` or `custom`; #47), a line of text beside the page title
(`note`, one paragraph of plain text), whether the overview strip above the table starts shown
(`strip`: `true`, the default, or `false`; #61), which of the header's buttons it shows (`controls`: any of
`filters`, `config`, `reset` and `admin`, each `true`, the default, or `false`; #66) and metric groups (`groups`: an
ordered list of `{ "name", "metrics", "hidden", "icon" }`, each metric in one group, `hidden` starting
its metrics off, and `icon` the group's icon in the overview strip: `disposition`, `ip`, `events`,
`eligibility`, `endpoints`, `deviations`, `safety`, `data` or `group`, the generic one a group
without `icon` gets; metrics no group
lists trail in an "Other" group, a reserved name; without it, or with an empty list, every metric
sits in one band, "Metrics", with no group checkboxes; #21's group checkboxes in Config switch
a group's metrics on or off, and a study report opened from the portfolio leaves out the
metrics switched off); every key is optional. `groups` sets the order the portfolio opens in:
in Config a reader can move a metric within its group, or a group among the groups, by its
grip, dragged or moved with ↑ and ↓ (#56); the address's `order` and the saved view keep the
reader's order, and Reset returns the configured one.
A hidden button isn't drawn, and without Filters & grouping neither is its bar; its settings still come from the
address, a saved view or the defaults. A configuration that hides both Config and Reset leaves readers no way to undo a
view saved in their browser.
Metrics carry no group of their own: the wrapper supplies the default groups, and the example
data writes its own `config.json`: its groups and their icons, Detailed as the Cell display it opens on, the
legacy treatment discontinuation metric excluded, and a note on which studies it covers.
The Enrolled column shows a study's count against its `ParticipantTarget` parameter when
the study has one. It travels in the portfolio
document, so one template serves any configuration. Its values are checked against the
controls' choices and the catalog when the document is built and when the report
loads. A setting in the address's hash overrides its configured default.

Study view (#52): every study document carries the study page's `panels` and
`breakdowns`, and `controls`, the header buttons it hides, when the file has them (#66);
`docs/specs/study-view-configuration.md` describes all three. The R
wrapper writes them from its own file. For gsm.dash's own reports, the example
data writes `examples/study-view.yaml` to `study-view.json` in the data folder,
and packaging puts it into each study document; it refuses to write study reports
from a data folder without one, before it replaces any report. Quote any value
YAML 1.1 reads as a boolean (`Y`, `N`, `yes`, `no`, `on`, `off`), since R reads
YAML 1.1.

A study document carries `portfolio: false` when no portfolio report sits beside
it, as when the R wrapper renders one study on its own (#54); its study page then
has no Portfolio link.

Snapshot cycle (#14): the summary's `cycle` names one snapshot date and every study taking
part, and may set `from`, the first date of its window. A study whose latest snapshot is
outside the window, from `from` to the snapshot date (the snapshot date alone without
`from`), is left out of the table and the totals, and a notice under the table names the
window (the snapshot date alone when the window is that one day) and the study with its
latest snapshot; a listed study with no data is named as missing. The notice starts closed
on every load, a line counting the studies left out, and opens to name them, a long list
scrolling in its own box so the page stays one window high; Admin's Cycle notice
(`cycle=hidden` in the address) can hide it, and the status line then counts them. Trends keep every study's
history before the cycle date; their point on the cycle date, like the totals, leaves
off-cycle studies out and counts an in-window study at its latest snapshot, and a total's
or group's trend with a study in cycle ends there when those studies have a value, a point
its label doesn't count as a snapshot when none of its studies reported that day; a study's
own trend keeps to its snapshots. A summary holding a study its cycle doesn't list,
or whose `from` isn't a date or is after its snapshot date, is refused.

Detailed-report links (#13): a catalog entry's `ReportLink` is a path to that metric's
report, resolved against the manifest's optional `reportBase`, which itself resolves
against the page; a relative base therefore works wherever the dashboard is hosted.
A metric without `ReportLink` shows no link. A `{StudyID}` in the path is replaced by each
study's ID, URL-encoded, so each study gets its own report. On the portfolio, study
rows' cells and tiles open their metric's report for that study in a new tab (#25).
[docs/report-links.md](docs/report-links.md) explains what to put in both settings.
