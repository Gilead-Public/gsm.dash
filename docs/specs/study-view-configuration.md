# Study view configuration: specification

_2 Dec 2026. Built in gsm.dash under #52, #46, #12 and #10. The study page's widget requests are rows D001–D020 of the
tracker's Distributions tab; their production sources are Gilead-BioStats/gsm.roadmap#617's._

## Purpose

One file defines what a study page shows: its panels, the metrics in each, each metric's widgets, and how each
breakdown reads. A change to the study page is a change to this file, not to the dashboard.

## Who owns the file

- **gsm.dashr** (the R wrapper) owns the default, `inst/defaults/config.yaml`, and writes it into every study
  document it builds. A render may use a team's own file instead; one file serves every study in the render.
- **gsm.dash** has no default of its own. Its example data, tests and demo builds use `examples/study-view.yaml`, which
  is also the first version of gsm.dashr's file. The two can differ from then on.

The file has two top-level keys, `panels` and `breakdowns`, an optional third, `controls`, and nothing else. A study
document carries them, with the same names and shapes (`schemas/study-document.schema.json`, from schema 3.0.0;
`hidden` from 3.1.0; `controls` from 3.3.0).

YAML notes: R's yaml package reads YAML 1.1, where an unquoted `Y`, `N`, `yes`, `no`, `on` or `off` is a boolean. Quote
such values, as the example does with `"Y"` and `"N"`. A writer must keep every sequence a JSON array and every mapping
an object: a one-item list written as a single value, such as `statusVariables: ["drv_eligibility_status"]` written as
a string, is refused.

## `panels`

A list of panels, in page order.

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | The panel's id. The Admin panel's layout settings act on the panels `premature-deaths` and `eligibility`. |
| `title` | yes | The panel's heading. |
| `layout` | no | `stacked` (one card wide, the default) or `wide` (Side by side: two cards wide, its parts in columns). |
| `metrics` | yes | One or more metric entries, in order. With one, the panel's header shows the metric's value and n / N; with several, each metric is a block of its own. |

A metric entry:

| Field | Required | Meaning |
|---|---|---|
| `metric` | yes | A catalog metric's ID (`kri0014`) or MetricID (`Analysis_kri0014`). |
| `label` | no | The metric's short name, on its links and buttons in a panel of several metrics. |
| `widgets` | yes | One or more widgets, in order. |

A widget is one of:

- **`flag-status`**: the metric's study value and n / N, in its card's head (#32). Its sites by flag aren't shown. No
  other fields.
- **`distribution`**: one breakdown of the metric (#10).

  | Field | Required | Meaning |
  |---|---|---|
  | `id` | yes | Unique on the page. |
  | `section` | yes | The breakdown, as `Numerator:<variable>` or `Denominator:<variable>`, which the metric's breakdown options must give (its `breakdowns` entry, or the catalog's options added to it). |
  | `title` | no | The card's title; the metric's name without it. |
  | `exclude` | no | Categories left out. |
  | `bar` | no | The Bars layout draws it as one bar. |
  | `hidden` | no | Left out of its panel until the Admin panel's Optional breakdowns shows it (#46). |

- **`table`**: a summary table of the metric's breakdowns (#10): `id`, `title`, `about` (the heading's hover), `rows`
  (`section`, `categories`, `labels`, `title`, `unavailable`) and `columns` (`label`, `total`, `byRow`). Omit `labels`
  to show the category names: `labels` must give one name per category, so an empty list shows a placeholder.
  `docs/specs/premature-death-summary.md` describes it in full.
- **`time-series`**: a site-level proportion's study rate at every snapshot (#17), drawn by gsm.viz's `timeSeries`:
  `id` and `title`. In a Side by side panel between two breakdowns, as the example's Eligibility panel has it, it
  sits under the first and the second runs beside both, a flag-status widget, shown in the card's head, aside; anywhere else it takes a row of its own across the panel. A snapshot without a rate is a gap; with no rate at all, or a single snapshot, a note shows instead.
  An exposure metric (reported per 28 days) shows a placeholder.

## `breakdowns`

Each metric's breakdown options, keyed by the metric's ID or MetricID.

| Field | Required | Meaning |
|---|---|---|
| `sections` | yes | The metric's breakdowns, keyed `Source:Variable`. |
| `statusVariables` | no | Variables whose categories are statuses, and take colours. |
| `colours` | no | A status category's colour, by category; a neutral colour without one. |
| `topN` | no | How many categories every section shows before the rest collapse into "+ k more". |

A section:

| Field | Meaning |
|---|---|
| `title` | The section's heading; the variable's name without it. |
| `of` | What the section's total counts, as in "% of 366 enrolled" or "n of 16 deaths". |
| `topN` | This section's top N. |
| `ties` | `alphabetical`: equal counts in name order; otherwise in the rows' order. |
| `labels` | The name a category shows, by category (production sends codes such as `Y`). |
| `blank` | The blank category's name, which then has no "Not recorded" note. |

A `Denominator` section shows each category's percentage and count; a `Numerator` section shows counts (#10).

## `controls`

Which of the study report's header buttons it shows (#66): `config` (Config, the study's cards), `reset` (Reset cards)
and `admin` (Admin), each `true`, the default, or `false`. A file without `controls`, as the example is, shows all
three. A hidden button isn't drawn; its settings still come from the address, a view saved in the browser or the
defaults, so with both Config and Reset hidden a reader can't undo an arrangement saved in their browser.

```yaml
controls:
  admin: false
```

## How the page reads it

- **Metrics.** A `breakdowns` key names the first catalog metric whose ID or MetricID it is, as `panels` name metrics,
  so one key never reaches two metrics.
- **Catalog options.** A metric's catalog entry may still change its options and add sections: its
  `WidgetConfigs['distribution-bar']`, or, without one, an older `WidgetConfig` when its `Widget` is `distribution-bar`.
  These merge over the metric's `breakdowns` entry. They can't configure a metric `breakdowns` leaves out.
- **Widgets.** Only `panels` select widgets. A catalog `Widget` selects nothing; it is listed only when unknown or
  retired (#12).
- **Hidden breakdowns.** A breakdown marked `hidden` is left out, in any panel, until the Admin panel's Optional
  breakdowns is Shown; then it takes its configured place. A panel with nothing left to show isn't drawn.
- **Admin panel (#46).** On a study report, the Premature deaths and Eligibility layout settings show when the panels
  include that panel, their default named for its layout (the first's, when two share the id). Optional breakdowns shows
  when the panels hide a breakdown. The portfolio, which has no panels, shows none of the three. The address keeps their
  values either way.
- **Hidden metrics.** A metric the portfolio hides (#27) has no block; a panel with no metric left isn't shown.

## When it is wrong

**Refused** (the report shows its error state, naming the problem):
- a document without `panels` or without `breakdowns`;
- either block not in the shapes above: an unknown field, a section key without its source, a non-integer or zero top
  N, an unknown tie order, a `hidden` that isn't `true` or `false`, a blank id or title, or an empty list where one is
  required (`panels`, a panel's `metrics`, a metric's `widgets`, a table's `rows.categories` and `columns`).
  `statusVariables`, `exclude`, a table's `labels` and a metric's `sections` may be empty;
- a `controls` that isn't a map, or that has a key other than `config`, `reset` and `admin`, or a value that isn't
  `true` or `false`.

gsm.dash's packaging also refuses a data folder without `study-view.json`, or with one that lacks either block or whose
`controls` is wrong, before it replaces any report.

**Opens, with a placeholder and a line in the notice above the page** (#12):
- a metric the catalog doesn't have (in `breakdowns`, a notice line only);
- a breakdown on a metric `breakdowns` doesn't configure, or naming a section that neither `breakdowns` nor the
  catalog's options give. For a table, that is its `rows.section` and each column's `total.section`; a `byRow` naming a
  distribution that isn't published isn't an error: its cells read "—";
- a metric with entries under both its ID and its MetricID: each of its breakdowns and tables shows why;
- a table whose rows give a different number of labels and categories;
- the same widget id twice; the same panel id twice (notice only);
- a time series of an exposure metric (placeholder only);
- a widget whose metric is inactive or not site-level (its placeholder says so; the notice also lists it while the
  breakdown is hidden).

A hidden breakdown's problems are in the notice whether or not it is shown; its placeholder shows once it is.

## Requirement rows

How each widget request maps to the example configuration, with the decisions of 2 Dec and where the request, the
gsm.roadmap#617 widget configuration and this configuration differ.

| Row | Request | Panel | Widget ids | Metric, section | Decisions and differences |
|---|---|---|---|---|---|
| D001 | Eligibility status | `eligibility` | `eligibility-status` | `kri0014`, `Denominator:drv_eligibility_status` | Follows #617 (Eligible, Ineligible). The request names an older source column. |
| D002 | Ineligibility over time | `eligibility` | `ineligibility-over-time` | `kri0014`, time series | Under Eligibility Status, from the eligibility feedback of 3 Dec. gsm.viz `timeSeries`; its gaps, legend and style wait for Gilead-Public/gsm.viz#645. |
| D003 | Eligibility I/E criteria | `eligibility` | `ie-criteria` | `kri0014`, `Numerator:ietestcd` | Top 5; counts criteria not met, not participants. The request names a delimited column; #617 has one criterion per row. |
| D004 | Premature deaths summary | `premature-deaths` | `premature-deaths-summary`; `-window`, `-eligibility`, `-related` | `kri0015`, a table on `Numerator:drv_premature_death_status`; breakdowns of that, `drv_eligibility_status`, `drv_treatment_related_death` | A summary table, with #617's three one-way breakdowns (D004-1 to D004-3) hidden until Optional breakdowns shows them. The request's table also counts deaths in ineligible participants and treatment-related deaths by window; #617 publishes those as one-way breakdowns, so their Totals are filled and their per-window cells read "—" until upstream publishes the cross-tabs. |
| D005 | IP status | `ip-treatment` | `ip-status`; `treatment-disposition` | `kri0019`, `Denominator:ip_treatment_status`; `kri0007-2`, `Denominator:drv_drg_completion` | Both as built. The request is one widget over two metrics with different denominators; #617 gives one each. Whether to keep treatment disposition is open. |
| D006 | Premature treatment discontinuation reasons | `ip-treatment` | `treatment-discontinuation-reasons` | `kri0007-2`, `Numerator:drv_premature_discontinuation_reason` | Numerator, as #617 has it; the request's configuration cell says denominator. |
| D007 | Study disposition, enrolled | `study-disposition` | `study-disposition` | `kri0006`, `Denominator:drv_study_disposition` | As built. The request's and the data's name for withdrawal differ; open in #617. |
| D008 | Study disposition, screening | `screening` | `screening-disposition` | `kri0012`, `Denominator:drv_study_disposition` | `kri0012`'s denominator, as #617 has it; the request names a retired CtQ metric. Showing every status or collapsing them is open. |
| D009 | Screen failure reasons | `screening` | `screen-failure-reasons` | `kri0012`, `Numerator:sf_reason` | Top 5. The request marks a data gap, which #617 closes; the column's name may still change. |
| D010 | Important PD categories | `protocol-deviations` | `important-pd-categories` | `kri0004`, `Numerator:dvdecod` | Top 5, equal counts alphabetical (#19). Matches #617. |
| D011 | Non-important PD categories | `protocol-deviations` | `non-important-pd-categories` | `kri0003`, `Numerator:dvdecod` | As D010. |
| D012 | IPD rate, flag status | `protocol-deviations` | `kri0004` | `kri0004`, flag status | Grouped with D013, as the request suggests. |
| D013 | Non-IPD rate, flag status | `protocol-deviations` | `kri0003` | `kri0003`, flag status | |
| D014 | SAE rate, flag status | `safety` | `kri0002` | `kri0002`, flag status | The safety panel orders AE, SAE, labs, as #617 does; the request lists SAE first. |
| D015 | AE rate, flag status | `safety` | `kri0001` | `kri0001`, flag status | |
| D016 | Grade 3+ lab abnormality rate, flag status | `safety` | `kri0005` | `kri0005`, flag status | |
| D017 | Query rate, flag status | `edc-queries` | `kri0008` | `kri0008`, flag status | Grouped with D018–D020, as the request suggests. |
| D018 | Delayed query resolution rate, flag status | `edc-queries` | `kri0009` | `kri0009`, flag status | |
| D019 | Delayed data entry rate, flag status | `edc-queries` | `kri0010` | `kri0010`, flag status | |
| D020 | Data change rate, flag status | `edc-queries` | `kri0011` | `kri0011`, flag status | |

**Flag status.** The requests ask for it on D012–D020 only, which the example follows. #617's configuration also puts
it on `kri0014`, `kri0015`, `kri0019`, `kri0007-2`, `kri0006` and `kri0012`; adding it there is one `flag-status`
widget each.

## Open points

1. D004: the four per-window cells read "—" until upstream publishes the derived columns or the cross-tabs
   (Gilead-BioStats/ctq.wg#88).
2. D005: keep or drop treatment disposition. D008: show every status or collapse them. D009: the column's final name.
3. D012–D015: whether the IPD, non-IPD, AE and SAE rates show per month (per 28 days) is a sign-off item in #617.
4. Flag status on every metric, as #617's configuration has it.
5. Whether each widget should name its requirement row in the file.
6. Whether the catalog's `WidgetConfigs['distribution-bar']` should be retired now `breakdowns` exists.
7. How gsm.dash's example and gsm.dashr's file are compared, if at all.
8. The Admin panel's layout settings (Stacked, Side by side, Bars, Separate), Charts and combining stay outside the
   configuration.
