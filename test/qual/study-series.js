// @ts-check
// Independent expectation for the time-series widget (#17), sharing no code with src/: one row per snapshot of a study,
// the metric's site numerators and denominators summed. A rate exists only where the summed denominator is above 0.

/**
 * @param {Array<{ SnapshotDate: string, results: Array<{ GroupLevel: string, MetricID: string, Numerator: number, Denominator: number }> }>} snapshots
 *   one study's snapshots, in any order
 * @param {string} studyId
 * @param {string} metricId
 */
export function expectedSeries(snapshots, studyId, metricId) {
  return [...snapshots]
    .sort((a, b) => (a.SnapshotDate < b.SnapshotDate ? -1 : a.SnapshotDate > b.SnapshotDate ? 1 : 0))
    .map((snap) => {
      const sites = snap.results.filter((r) => r.GroupLevel === 'Site' && r.MetricID === metricId);
      /** @type {number | null} */ let n = null;
      /** @type {number | null} */ let d = null;
      if (sites.length > 0) {
        n = sites.reduce((sum, r) => sum + r.Numerator, 0);
        d = sites.reduce((sum, r) => sum + r.Denominator, 0);
      }
      return {
        GroupID: studyId,
        GroupLevel: 'Study',
        MetricID: metricId,
        SnapshotDate: snap.SnapshotDate,
        Numerator: n,
        Denominator: d,
        Metric: n !== null && d !== null && d > 0 ? n / d : null,
        Score: null,
        Flag: null,
      };
    });
}
