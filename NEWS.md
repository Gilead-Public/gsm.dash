# gsm.dash 1.0.0

The first release. gsm.dash provides two report templates, portfolio and study. Each is a self-contained HTML file that a JSON data document fills, and each document is described by a schema. A report opens from disk or under a web sub-path.

## Portfolio

- The report pools site counts before calculating rates, across the studies chosen by the filters and the snapshot window. It reads a counts-only summary and refuses inputs from mixed snapshot cycles (#14, #15, #22).
- Labels use short names, with the abbreviation as a fallback (#46). Config offers column options, an Overview / Details view, column groups, reordering and cell display presets (#21, #47, #56).
- An overview strip and a Distribution row show totals and the variation between studies, with outliers coloured. Readers can highlight a study (#61, #62).
- Details move into hovers. Text is larger, and the table has more contrast and room (#20, #44, #58).
- A study with no data for a column shows "Not available", or "N/A" in a Compact tile (#73).
- The defaults live in a configuration file (#16).

## Study

- The page is one grid of same-size cards. The study document sets their panels, metrics and widgets, and readers can arrange the cards in Config (#32, #52, #59).
- Widgets include distribution bar charts, the top protocol-deviation categories, a premature deaths summary and an eligibility time series (#8, #10, #17, #19).
- A panel can show a subject-level metric, one published as site-level breakdown rows only, by its breakdowns. Its header can show a breakdown category's share with n / N. The first is the PFS potential censoring risk (#72).
- The header and cards are redesigned, and each metric's head sits inside its card. Site flags appear only where a panel lists them (#11, #48).
- The Portfolio link is left out when no portfolio report sits beside the study report (#54).

## Both reports

- The data document can supply the header's logo, and a configuration can hide the header's buttons (#24, #66, #76).
- A study card or a portfolio cell can open a detailed report in a new tab, using per-widget link templates (#13, #25).
- An Admin panel and a clearer dark theme (#46).
- An unknown widget or metric reference fails visibly (#12).
- Each report is delivered as one self-contained file (#27).
- Prototype features that no requirement backs are removed, and so are private references (#35, #77).

## Data documents

- Study document schema 3.5.0, portfolio document schema 1.3.0.
- A catalog metric's `GroupLevel` can be `Subject`, and a panel's metric entry can carry `header`. Snapshots still refuse subject-level rows, so participant rows can't reach a report.

## Known limits

- The portfolio has no column for a subject-level metric itself. A column for one of its categories' share comes with the portfolio's data, as an ordinary count (%) column.
- The pipeline's PFS analysis errors on a study with no participants in it (Gilead-BioStats/gsm.core#239), an upstream limit. The report itself reads "Not available" for a study without PFS rows.
- Status colours on distribution widgets (#18) and breakdown lists drawn with gsm.viz (#71) are not in this release.

## QC status

- Code review and automated validation are complete for all 34 issues.
- Business UAT, including acceptance of the visual criteria, is deferred to 2027. The acceptance records will be attached to this release when complete.
