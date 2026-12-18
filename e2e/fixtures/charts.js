// @ts-check
// Live gsm.viz charts, counted the way a leak would show. Shares no code with src/.

/** Counts the gsm.viz charts the page has made and not destroyed, by wrapping the bundle's chart functions as it loads. */
export function trackCharts() {
  const live = new Set();
  /** @type {any} */
  let api;
  Object.defineProperty(window, 'gsmViz', {
    configurable: true,
    get: () => api,
    set(value) {
      const charts = value.default;
      for (const [name, make] of Object.entries(charts)) {
        if (typeof make !== 'function') continue;
        charts[name] = (/** @type {any[]} */ ...args) => {
          const chart = make(...args);
          if (typeof chart?.destroy === 'function') {
            live.add(chart);
            const destroy = chart.destroy.bind(chart);
            chart.destroy = () => {
              live.delete(chart);
              return destroy();
            };
          }
          return chart;
        };
      }
      api = value;
    },
  });
  /** @type {any} */ (window).__liveCharts = () => live.size;
}
