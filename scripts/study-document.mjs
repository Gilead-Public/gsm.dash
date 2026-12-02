// @ts-check
// One study's report data: the metric catalog, its manifest entry and all its snapshots.

export const STUDY_DOCUMENT_SCHEMA_VERSION = '2.4.0';

/**
 * @param {{ manifest: any, read: (path: string) => any, title?: string, panels?: any[], breakdowns?: Record<string, any> }} data
 *   `read` returns a parsed file the manifest lists. `title` is the dashboard's title (#24), and `panels` and
 *   `breakdowns` the study page's configuration (#52), all set by the render step.
 * @param {string} studyId
 */
export function buildStudyDocument({ manifest, read, title, panels, breakdowns }, studyId) {
  const study = manifest.studies.find((/** @type {any} */ s) => s.StudyID === studyId);
  if (!study) throw new Error(`the manifest has no study ${studyId}`);
  return {
    schemaVersion: STUDY_DOCUMENT_SCHEMA_VERSION,
    generated: manifest.generated,
    ...(manifest.reportBase != null && { reportBase: manifest.reportBase }),
    ...(title != null && { title }),
    ...(panels != null && { panels }),
    ...(breakdowns != null && { breakdowns }),
    metrics: manifest.metrics,
    study: { StudyID: study.StudyID, params: study.params, snapshots: study.snapshots },
    snapshots: study.snapshots.map((/** @type {string} */ d) => read(study.files[d])),
  };
}
