# gsm.viz 2.4.1-dev.693ba87 (vendored demo build)

`index.js` and `index.js.map` are the `npm run bundle` output of
[gsm.viz](https://github.com/Gilead-Public/gsm.viz) at commit `693ba87`
(branch `demo/cod-e2e`): `dev` with the roadmap #618 widgets merged in —
`metricOverview` (Gilead-Public/gsm.viz#622) and `metricDistribution`
(Gilead-Public/gsm.viz#623, stacked on #622). It is a demo build, not a release.
Third-party license notices (Chart.js and friends) are in the banner at the end
of `index.js`.

`main.css` is the stylesheet gsm.kri ships with gsm.viz 2.3.0 (example and
`groupOverview` styles) followed by gsm.viz's suggested `metricOverview` styles
(`examples/metricOverview/style.css`); the module itself ships none.

The bundle is an IIFE that defines a global `gsmViz`; the chart API lives at
`window.gsmViz.default.{barChart, scatterPlot, timeSeries, groupOverview, sparkline, metricOverview, metricDistribution, …}`.
gsm.dash wraps these in `src/widgets/viz/`.

Interim arrangement: once gsm.viz publishes an ESM package this directory goes
away and the adapters import it directly (design doc §7).
