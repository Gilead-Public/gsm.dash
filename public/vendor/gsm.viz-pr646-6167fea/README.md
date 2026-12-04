# gsm.viz, the head of PR #646 at 6167fea (vendored build, not a release)

`index.js` is the built distribution of [gsm.viz](https://github.com/Gilead-Public/gsm.viz) at commit `6167fea`, the
head of pull request #646 (branch `feature/645-timeseries-study-proportion`, for issue #645), copied verbatim from the
repository's root `index.js`. That commit declares version 2.4.1 and is 83 commits past the `v2.4.1` tag
(`v2.4.1-83-g6167fea`): gsm.viz's `dev` branch at `af876cc` plus the pull request's 9 commits. It replaces the 2.3.0
build, 310 commits earlier, so it brings every gsm.viz change since 2.3.0, not only #645's.

`main.css` is carried over unchanged from the 2.3.0 vendoring, which took it from gsm.kri's
`inst/htmlwidgets/lib/gsm.viz-2.3.0/`. Third-party license notices (Chart.js and friends) are in the banner at the end
of `index.js`.

The bundle is an IIFE that defines a global `gsmViz`; the chart API lives at
`window.gsmViz.default.{barChart, scatterPlot, timeSeries, groupOverview, sparkline}`.
gsm.dash wraps these in `src/widgets/viz/`.

Interim: replace this directory with the gsm.viz release that includes #645 before #26 goes to `main`.
