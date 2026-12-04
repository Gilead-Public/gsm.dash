# Premature deaths summary table: technical specification

_2 Dec 2026. Built in gsm.dash under #10 and #52. Source request: D004 of the study-level widget requests, discussed in
Gilead-BioStats/ctq.wg#88._

## Purpose

One compact view of whether premature death is a problem in a study: how many participants died within 90 days of
enrolment, split by time window, and how many of those deaths were in ineligible participants or were related to
treatment. It mirrors the overview table of the standard Premature Death report.

It is not a custom data product. It is a table widget in the study page's panel configuration (gsm.dash #52) that reads
the standard one-way distributions Gilead-BioStats/gsm.roadmap#617 produces for `kri0015`, plus `kri0015`'s results. The
same widget type can draw other tables of the same shape.

## What it shows

![The table alone, the default view](premature-death-summary/table.png)

| Window | All deaths | Ineligible participants | Treatment related |
|---|---|---|---|
| **Total** | n (x.x%) | n (x.x%) | n (x.x%) |
| 1–30 days | n (x.x%) | n (x.x%) or — | n (x.x%) or — |
| 31–90 days | n (x.x%) | n (x.x%) or — | n (x.x%) or — |

- It sits in the Premature Deaths panel, under the panel's header, which gives the metric's value and n / N. Its
  heading reads "Premature deaths summary", with "n (% of N enrolled)" on the right.
- Each cell shows a count of deaths and that count as a percentage of the study's enrolled participants, to one
  decimal.
- The Total row comes first, in bold.
- A cell reads "—" when the data for it isn't available. Its hover says why: a per-window value that isn't
  available by time window yet, or a column whose distribution this snapshot doesn't publish.
- The heading's hover says what the table counts, and that the panel's n can differ (open question 2).
- **Optional view, for now:** the configuration marks the three one-way breakdowns hidden (by window, by eligibility,
  by relatedness), and the Admin panel's Optional breakdowns adds them below the table, each as a bar list.

![The table with the three breakdowns, the optional view](premature-death-summary/table-with-breakdowns.png)

_Both images use gsm.dash's example data, which simulates Gilead-BioStats/gsm.roadmap#617's columns, as phase 1 provides
them: the four per-window cells of the last two columns read "—" (see "What upstream provides"). The worked example
below shows them filled._

## What it reads

Everything comes from the study's latest snapshot, at site level (`GroupLevel = "Site"`), for metric `kri0015`.

**`Reporting_Distributions`**, one row per site × variable × category. The widget uses `MetricID`, `GroupLevel`,
`Source`, `Variable`, `Category` and `Count`.

| Row (Gilead-BioStats/gsm.roadmap#617) | Source | Variable | Categories the widget uses |
|---|---|---|---|
| D004-1 | Numerator | `drv_premature_death_status` | `Premature Death (1-30 days)`, `Premature Death (31-90 days)` |
| D004-2 | Numerator | `drv_eligibility_status` | `Ineligible` |
| D004-3 | Numerator | `drv_treatment_related_death` | `Y` |

- The numerator is the participants who died within 90 days of enrolment: those whose `drv_premature_death_status` is
  one of the two windows. All three distributions count these same deaths, and each death has one value of each
  variable.
- A blank value arrives as the category `Not recorded`. The widget never counts it as a window, as ineligible or as
  treatment related.
- `drv_treatment_related_death` is `Y` or blank (Gilead-Public/gsm.mapping#193), so a death with no related fatal AE
  arrives as `Not recorded`. That issue proposes naming it "No related fatal AE recorded" (gap G4 of
  Gilead-BioStats/gsm.roadmap#121, not yet agreed); the breakdown would show that name through its configuration.
- The window strings are provisional (Gilead-Public/gsm.datasim#214). The widget takes them from its configuration,
  so a change is a configuration change.

**`Reporting_Results`**, one row per site, for `kri0015`. The widget uses `Denominator`: enrolled participants. The
distributions carry no denominator for this metric.

## How it computes

The dashboard adds no metric logic: it sums published counts over sites and divides once.

1. **Sum over sites.** For each variable and category, sum `Count` over the study's site rows. Sum `Denominator`
   over the site rows of the results: this is N.
2. **The "All deaths" column.**
   - Each window row is its category's sum.
   - The Total is the sum of the two window rows.
3. **The "Ineligible participants" and "Treatment related" columns.**
   - The Total is the sum of `Ineligible` in D004-2, or of `Y` in D004-3.
   - A window cell needs a distribution of that window among ineligible, or treatment-related, deaths (see below).
     Without one, it reads "—".
4. **Zero is not missing.** A window, `Ineligible` or `Y` that no site reports counts as 0 when its variable is
   published. A study with no premature deaths publishes no `kri0015` distribution rows at all; when its results
   give n = 0, every cell shows "0 (0.0%)". "—" only marks a cell no published variable can fill.
5. **Percentages.** Each cell is count ÷ N × 100, to one decimal. Without results, the counts show without
   percentages.

The computation is one pure function, unit-tested against an independent recount, so it can be qualified as dashboard
logic (Gilead-BioStats/gsm.roadmap#624).

## What upstream provides

**Phase 1 (Gilead-BioStats/gsm.roadmap#617):** all still open upstream.

- D004-1 and D004-3: Gilead-Public/gsm.mapping#193, PR Gilead-Public/gsm.mapping#194.
- D004-2: Gilead-Public/gsm.mapping#195, PR Gilead-Public/gsm.mapping#198.
- `kri0015`'s distributions: Gilead-Public/gsm.kri#362, PR Gilead-Public/gsm.kri#396.

The window rows and the whole Total row can be filled. The four per-window cells in the last two columns read "—".

**For the per-window cells**, either of these would fill them with no change to the widget, only to its
configuration:

- **Two derived columns (smaller change).** One value per participant, beside the fields they come from:

  | Proposed column | Value |
  |---|---|
  | `drv_premature_death_window_ineligible` | `drv_premature_death_status` when `drv_eligibility_status` is `Ineligible`, else `Not applicable` |
  | `drv_premature_death_window_related` | `drv_premature_death_status` when `drv_treatment_related_death` is `Y`, else `Not applicable` |

  Each would be published as one more one-way numerator distribution on `kri0015`, as D004-1 is.
  - Deaths that don't qualify get an explicit `Not applicable`, not a blank. A blank would arrive as `Not recorded`,
    so anyone reading these distributions elsewhere would see eligible deaths described as unrecorded.
  - The widget reads only the two window categories, so `Not applicable` needs no configuration to leave out.
- **Phase 2 cross-tabs:** window × eligibility and window × relatedness, once the distribution step supports two
  variables.

## Configuration

The widget appears in the panel configuration (gsm.dash #52; `docs/specs/study-view-configuration.md`). The example
configuration (`examples/study-view.yaml`, which gsm.dashr's default starts from), for phase 1 data:

```json
{
  "type": "table",
  "id": "premature-deaths-summary",
  "title": "Premature deaths summary",
  "about": "All deaths counts each death by its time window from enrolment. The panel's n counts deaths by days since randomisation, so the two can differ.",
  "rows": {
    "section": "Numerator:drv_premature_death_status",
    "title": "Window",
    "unavailable": "Not available by time window yet.",
    "categories": ["Premature Death (1-30 days)", "Premature Death (31-90 days)"],
    "labels": ["1–30 days", "31–90 days"]
  },
  "columns": [
    { "label": "All deaths" },
    { "label": "Ineligible participants", "total": { "section": "Numerator:drv_eligibility_status", "category": "Ineligible" } },
    { "label": "Treatment related", "total": { "section": "Numerator:drv_treatment_related_death", "category": "Y" } }
  ]
}
```

Once the derived columns are published, the last two columns each add a `byRow`:

```
{ "label": "Ineligible participants", "total": { … }, "byRow": "Numerator:drv_premature_death_window_ineligible" }
{ "label": "Treatment related", "total": { … }, "byRow": "Numerator:drv_premature_death_window_related" }
```

- `rows` fixes the window rows: which categories, in which order, and what they're called on the page (`labels`, one
  per category). Its `title` heads the rows' column, and `unavailable` is the hover of a per-window cell no published
  distribution fills.
- `about` is the heading's hover.
- A column with neither `total` nor `byRow` shows the rows' own counts, and its Total is their sum, as "All deaths"
  does.
- `total` names the section and category a column's Total counts. A column with `byRow` and no `total` takes its Total
  as the sum of its per-window cells.
- `byRow` is optional. It names a distribution whose categories are the row categories. Omit it, or name one that
  isn't published, and those cells read "—".
- Every study document carries its own panel configuration, which a study can replace. A `table` widget there is
  checked like any other (gsm.dash #12): an unknown metric or section shows a placeholder naming it, and the page's
  notice lists it.

## Worked example

STUDY001 in gsm.dash's example data, which simulates Gilead-BioStats/gsm.roadmap#617's columns: 988 enrolled, 16
premature deaths.

**Inputs, summed over sites**

| Variable | Category | Count |
|---|---|---|
| `drv_premature_death_status` (D004-1) | `Premature Death (1-30 days)` | 6 |
| | `Premature Death (31-90 days)` | 10 |
| `drv_eligibility_status` (D004-2) | `Eligible` | 13 |
| | `Ineligible` | 3 |
| `drv_treatment_related_death` (D004-3) | `Y` | 4 |
| | `Not recorded` | 12 |
| `drv_premature_death_window_ineligible` (proposed) | `Premature Death (1-30 days)` | 0 |
| | `Premature Death (31-90 days)` | 3 |
| | `Not applicable` | 13 |
| `drv_premature_death_window_related` (proposed) | `Premature Death (1-30 days)` | 1 |
| | `Premature Death (31-90 days)` | 3 |
| | `Not applicable` | 12 |

`kri0015`'s results: Σ `Denominator` over sites = 988.

**With phase 1 data** (D004-1/2/3 only):

| Window | All deaths | Ineligible participants | Treatment related |
|---|---|---|---|
| **Total** | 16 (1.6%) | 3 (0.3%) | 4 (0.4%) |
| 1–30 days | 6 (0.6%) | — | — |
| 31–90 days | 10 (1.0%) | — | — |

**With the two derived columns:**

| Window | All deaths | Ineligible participants | Treatment related |
|---|---|---|---|
| **Total** | 16 (1.6%) | 3 (0.3%) | 4 (0.4%) |
| 1–30 days | 6 (0.6%) | 0 (0.0%) | 1 (0.1%) |
| 31–90 days | 10 (1.0%) | 3 (0.3%) | 3 (0.3%) |

Each percentage is the count ÷ 988; for example 16 ÷ 988 = 1.6%. The two derived columns' window counts add up to their
Totals (0 + 3 = 3; 1 + 3 = 4), which a reviewer can check against D004-2 and D004-3.

## Edge cases

| Case | What the widget shows |
|---|---|
| No premature deaths (results n = 0, no `kri0015` distribution rows) | Every cell "0 (0.0%)" |
| No `kri0015` distribution rows, but results n > 0 | "No breakdown rows for this metric in this snapshot.", as other breakdowns do |
| D004-2 or D004-3 not published | That column's cells read "—" |
| No results for `kri0015` | Counts without percentages |
| `kri0015` not in the catalog, or inactive | A placeholder naming it (gsm.dash #12) |
| A metric the portfolio hides | The panel leaves it out (gsm.dash #32; the portfolio's hidden metrics carry over, #27) |

## Open questions

1. **Percentage base** (Gilead-BioStats/gsm.roadmap#617, open question 2). Every percentage here is of enrolled, so the
   Total of "All deaths" equals the card's headline rate. The standard report shows "ineligible + premature death" as a
   share of premature deaths. That would be a configuration option per column; it isn't planned unless the business
   asks.
2. **"All deaths" against the card's n.** The table counts the two window statuses, from enrolment. `kri0015`'s
   numerator today counts deaths by day since randomisation. gsm.kri plans to move the numerator to the same statuses
   (Gilead-Public/gsm.mapping#193, gap G7). Until then the two can differ by a death or two, and the table's hover
   says what it counts.
3. **Window strings:** provisional until the derivation is final.
4. **Per-window cells:** derived columns or phase 2 cross-tabs (see above).
