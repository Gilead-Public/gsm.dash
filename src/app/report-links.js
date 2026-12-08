// @ts-check
// Detailed-report links (#13): a metric's path from the catalog, resolved against the manifest's base, which is
// itself resolved against the page. A relative base or path therefore works wherever the reports are hosted. A path may
// hold `{StudyID}`, filled with the study's ID before it is resolved and its scheme checked (#13).
import { esc } from '../util/format.js';

/**
 * @param {any} metric
 * @param {string | null | undefined} base
 * @param {string} page The page's own URL.
 * @param {string} studyId The study the link is for.
 * @returns {string | null} The link, or null when the metric has none, it can't be resolved, or its scheme isn't allowed.
 */
export function reportLink(metric, base, page, studyId) {
  const url = resolve(metric, base, page, studyId);
  return url && SCHEMES.has(url.protocol) ? url.href : null;
}

const SCHEMES = new Set(['http:', 'https:', 'file:']);

/**
 * Whether the metric has no link: none configured, or a blank one, which the browser would resolve to the base itself.
 * @param {any} metric
 */
const unset = (metric) => metric?.ReportLink == null || String(metric.ReportLink).trim() === '';

/** @returns {URL | null} */
function resolve(metric, base, page, studyId) {
  if (unset(metric)) return null;
  try {
    return new URL(metric.ReportLink.replaceAll('{StudyID}', encodeURIComponent(studyId)), new URL(base ?? './', page));
  } catch {
    return null;
  }
}

/**
 * Why a metric's configured link isn't shown, or null when it is (or none is configured).
 * @param {any} metric
 * @param {string | null | undefined} base
 * @param {string} page
 * @param {string} studyId
 * @returns {string | null}
 */
export function reportLinkProblem(metric, base, page, studyId) {
  if (unset(metric)) return null;
  const url = resolve(metric, base, page, studyId);
  if (!url) return `it can't be resolved against the report base "${base ?? './'}"`;
  return SCHEMES.has(url.protocol) ? null : `its scheme "${url.protocol}" isn't allowed; links must be http, https or file`;
}

/** @param {string | null} href */
export const reportLinkHtml = (href) =>
  href ? `<a class="report-link" href="${esc(href)}" target="_blank" rel="noopener">Detailed report ↗</a>` : '';
