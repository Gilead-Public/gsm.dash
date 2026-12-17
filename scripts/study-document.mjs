// @ts-check
// One study's report data: the metric catalog, its manifest entry and all its snapshots.

export const STUDY_DOCUMENT_SCHEMA_VERSION = '3.4.0';

/**
 * @param {{ manifest: any, read: (path: string) => any, title?: string, logo?: { src: string, alt: string }, panels: any[], breakdowns: Record<string, any>, controls?: Partial<Record<string, boolean>> }} data
 *   `read` returns a parsed file the manifest lists. `title` is the dashboard's title (#24), `logo` its logo (#901), and `panels` and
 *   `breakdowns` the study page's configuration (#52), which every study document carries, with `controls`, the header
 *   buttons it hides, when the study view has them; all set by the render step.
 * @param {string} studyId
 */
export function buildStudyDocument({ manifest, read, title, logo, panels, breakdowns, controls }, studyId) {
  const study = manifest.studies.find((/** @type {any} */ s) => s.StudyID === studyId);
  if (!study) throw new Error(`the manifest has no study ${studyId}`);
  if (panels == null || breakdowns == null) throw new Error('a study document needs the study view\'s panels and breakdowns');
  return {
    schemaVersion: STUDY_DOCUMENT_SCHEMA_VERSION,
    generated: manifest.generated,
    ...(manifest.reportBase != null && { reportBase: manifest.reportBase }),
    ...(title != null && { title }),
    ...(logo != null && { logo }),
    panels,
    breakdowns,
    ...(controls != null && { controls }),
    metrics: manifest.metrics,
    study: { StudyID: study.StudyID, params: study.params, snapshots: study.snapshots },
    snapshots: study.snapshots.map((/** @type {string} */ d) => read(study.files[d])),
  };
}
