# Detailed-report links

How the dashboard links a metric to its detailed report, what to put in the two settings that control it, and why
the rules are what they are. Requirements: #13 (study report) and #25 (portfolio).

## What the reader gets

| Where | What links | Opens |
| --- | --- | --- |
| Study report | "Detailed report ↗" in the footer of each card whose metric has a link | That metric's report for this study |
| Portfolio, Detailed and Custom | Each study row's metric cell | That metric's report for the row's study |
| Portfolio, Compact | Each study row's metric tile | The same |

- Every link opens in a new tab, and the dashboard stays as it was.
- The Portfolio total and group rows never link, because they are not one study.
- A metric with no link configured shows no link. Nothing is rendered as a placeholder.
- On the portfolio the value is the link, so a Custom cell with every measure switched off shows nothing and has no
  link.
- A portfolio link is reached with Tab and followed with Enter. To a screen reader its name is the value it shows,
  then the metric, the study and that it opens in a new tab. Those added words aren't shown, and aren't copied with
  the table.

## The two settings

Both live in the data documents the reports are rendered from, not in this repository's code.

| Setting | Where | Meaning |
| --- | --- | --- |
| `reportBase` | Top level of the portfolio and study documents, optional | Where the detailed reports live |
| `ReportLink` | Each entry of the metric catalog (`metrics`), optional | The path to that metric's report, from the base |

A link is built in three steps:

1. Every `{StudyID}` in the metric's `ReportLink` is replaced by the study's ID, URL-encoded.
2. The result is resolved against `reportBase`, as a browser resolves a relative link.
3. `reportBase` is itself resolved against the address of the page showing the link.

| `reportBase` | `ReportLink` | Link for study `S1` |
| --- | --- | --- |
| `https://reports.example.org/` | `study/{StudyID}/mortality` | `https://reports.example.org/study/S1/mortality` |
| `https://reports.example.org/` | `overview.html` | `https://reports.example.org/overview.html`, the same for every study |
| `../reports/` | `{StudyID}/kri.html` | `reports/S1/kri.html` beside the dashboard's folder |
| not set | `https://other.example.org/kri?study={StudyID}` | `https://other.example.org/kri?study=S1` |

## What to put in them

The usual deployment has the detailed reports in a report viewer that addresses a report by study and by module (the
viewer's name for one kind of report). The pattern is then:

```yaml
reportBase: "https://<the viewer's address>/"
# per metric, in the catalog:
ReportLink: "study/{StudyID}/<module for this metric's report>"
```

| Value | Who knows it | Notes |
| --- | --- | --- |
| The viewer's address | Whoever deploys the viewer | It differs between test and production, so set it per environment |
| Which module holds each metric's report | Whoever configures the studies' reports | Several metrics can share one module, such as one report covering every KRI |
| The module's name as it appears in an address | The same | It must be spelled the same for every study; see below |

Use an absolute `reportBase` when the dashboard and the detailed reports are served from different places. A relative
one works only when they are published side by side.

## Why the rules are what they are

- **One link per metric, shared by every study.** The catalog holds one entry per metric, so `{StudyID}` is the only
  part of a link that changes between studies. The detailed reports must therefore follow one address pattern across
  studies. A study whose report sits somewhere else can't be given its own link.
- **`{StudyID}` is the only placeholder.** A link names a report, not a snapshot of it. With no date in the address,
  the destination decides which snapshot to show, normally the latest. The dashboard is rebuilt for each snapshot
  cycle, so the two stay in step unless the detailed report is published on a different schedule.
- **A link opens a whole report.** The dashboard has no way to open a report at one metric or section. If one report
  covers several metrics, every one of them links to the top of that report.
- **Only `http`, `https` and `file` links are followed.** A link comes from data, and it must not be able to run
  script. The scheme is checked after `{StudyID}` is filled in, so a StudyID can't change it.
- **The StudyID is URL-encoded.** An ID with a space, a slash or a non-ASCII character still lands in one path
  segment.

## When something is wrong

| Situation | Study report | Portfolio |
| --- | --- | --- |
| No `ReportLink`, or a blank one | No link | No link |
| The link can't be resolved, or its scheme isn't allowed | No link, and a configuration notice names the metric and the reason | No link |
| The link resolves, but the report doesn't exist for that study | The link opens the destination's own "not found" page | The same |
| The reader isn't allowed to open that study's report | The link opens the destination's own "no access" page | The same |

The dashboard can't detect the last two. It only knows the address, not what is behind it.

## Before go-live

1. Every metric that should link has a `ReportLink`, and each names the module that really holds that metric.
2. That module exists, under the same name, for every study in the portfolio.
3. `reportBase` is the viewer's address for the environment being deployed.
4. From a rendered portfolio and one study report, a link for each module opens the right study's report.
5. A reader with access to only some studies sees the viewer's "no access" page for the others, not an error in the
   dashboard.

## Where it is implemented and tested

| Part | Code | Tests |
| --- | --- | --- |
| Building and checking a link | `src/app/report-links.js` | `test/report-links.test.js` |
| Study report's links and notice | `src/react/StudyPage.jsx`, `src/app/references.js` | `e2e/report-links.spec.js` (#13) |
| Portfolio's cells and tiles | `src/react/PortfolioTable.jsx` | `e2e/portfolio-links.spec.js` (#25) |
