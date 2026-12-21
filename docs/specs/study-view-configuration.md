# Study view configuration: specification

_2 Dec 2026. Built under #52, #46, #12 and #10. `header` added under #72 on 21 Dec 2026._

## Purpose

One file defines what a study page shows: its panels, the metrics in each, each metric's widgets, and how each
breakdown reads. A change to the study page is a change to this file, not to the dashboard.

## Who owns the file

- **Whoever renders the reports** owns the file that counts: the R package that renders them on real data writes its own
  into every study document it builds.
- **gsm.dash** has no default of its own. Its example data, tests and example reports use `examples/study-view.yaml`.

The file has two top-level keys, `panels` and `breakdowns`, an optional third, `controls`, and nothing else. A study
document carries them, with the same names and shapes (`schemas/study-document.schema.json`, from schema 3.0.0;
`hidden` from 3.1.0; `controls` from 3.3.0; a metric's `header` from 3.5.0).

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
| `header` | no | The breakdown category whose share the metric's header shows in place of its own value and n / N (#72): `section`, as a breakdown widget names it, and `category`. See "Subject-level metrics". |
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

### Subject-level metrics

A catalog metric whose `GroupLevel` is `Subject` has no results rows, so it has no value of its own to pool. Its
panel shows it by its site-level breakdown rows alone (#72):

- its widgets are `distribution` widgets; any other type shows a placeholder;
- `header` gives its header a figure: the category's count over the breakdown's Total, each summed over the study's
  sites before dividing, with the two counts as n / N. `category: Not recorded` names the blank category, which counts
  its null and "Not recorded" rows together, as the breakdown shows them. Without `header`, the header has no figure
  and shows its title alone;
- in a study without rows for the breakdown, the header and the breakdown read "Not available". Without `header`, the
  header reads "Not available" when the study has no breakdown rows for the metric at all;
- the portfolio has no column for the metric. A column for a category's share comes with the portfolio's data, as an
  ordinary column whose counts are in the summary.

`header` works for a site-level metric too, in place of its pooled value.

```yaml
panels:
  - id: pfs-censoring
    title: PFS (Investigator) Potential Censoring
    metrics:
      - metric: end0002
        header: { section: "Denominator:risk_level", category: Very High Risk }
        widgets:
          - { type: distribution, id: pfs-censoring-risk, title: Potential censoring risk, section: "Denominator:risk_level" }
```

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
- a widget whose metric is inactive, or of a level the widget can't show: a study- or country-level metric, or a
  subject-level one in a widget that isn't a breakdown (its placeholder says so; the notice also lists it while the
  breakdown is hidden);
- a `header` naming a breakdown its metric has no options for (the notice lists it, and the header reads
  "Not available" whatever rows the snapshot has).

A hidden breakdown's problems are in the notice whether or not it is shown; its placeholder shows once it is.
