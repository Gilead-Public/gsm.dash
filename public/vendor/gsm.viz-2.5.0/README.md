# gsm.viz 2.5.0

`index.js` is the built distribution of [gsm.viz](https://github.com/Gilead-Public/gsm.viz) at its `v2.5.0` release
(tag commit `56f12e0`, released 10 Dec 2026), copied verbatim from the repository's root `index.js` at that tag. It
replaces the interim build at the head of pull request #646 (`6167fea`), which 2.5.0 contains, with 53 commits more.

`main.css` is carried over unchanged from the 2.3.0 vendoring, which took it from gsm.kri's
`inst/htmlwidgets/lib/gsm.viz-2.3.0/`; gsm.viz 2.5.0 ships no stylesheet. Third-party license notices (Chart.js and
friends) are in the banner at the end of `index.js`.

The bundle is an IIFE that defines a global `gsmViz`; the chart API lives at
`window.gsmViz.default.{barChart, scatterPlot, timeSeries, groupOverview, sparkline}`.
gsm.dash wraps these in `src/widgets/viz/`.
