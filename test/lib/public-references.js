// @ts-check
// The repositories this public one may name. Anything else that reads as a repository's name is reported, so a private
// one is caught without its name being written here. A bare one-word name can't be told from an ordinary word, so it is
// reported only with an owner or an issue number.
const PUBLIC = new Set(['gsm.core', 'gsm.dash', 'gsm.datasim', 'gsm.kri', 'gsm.mapping', 'gsm.reporting', 'gsm.viz', 'qcthat']);

const NAMES = [
  /\bgsm\.[a-z][\w.-]*/gi, // a gsm package
  /\b[a-z][\w-]*\.wg\b/gi, // a working group's repository
  /\bgilead-(?:biostats|public)\/[\w.-]+/gi, // owner/repository, in a link or not
  /(?<![\w/&#-])(?:[\w-]+\/)?[a-z][\w-]*\.?[\w-]*#\d{1,5}\b/gi, // an issue in another repository
];

/** A vendored package's folder, whose name ends in its version. */
const VENDORED = /(\bvendor\/[a-z][\w.]*)-\d+\.\d+\.\d+(?=\/)/gi;

/** The repository a match names: no owner, issue number, `.git` or trailing punctuation. @param {string} match */
const repository = (match) => match.replace(/#\d+$/, '').replace(/^.*\//, '').replace(/[.-]+$/, '').replace(/\.git$/, '').toLowerCase();

/**
 * The repositories `text` names that aren't on the public list.
 * @param {string} text
 * @returns {string[]}
 */
export function otherRepositories(text) {
  const named = NAMES.flatMap((re) => [...text.replace(VENDORED, '$1').matchAll(re)].map(([match]) => repository(match)));
  return [...new Set(named)].filter((name) => !PUBLIC.has(name)).sort();
}

export const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|ico|svg)$/i;

/** Whether a source file is an image, or has one written into it. @param {string} file @param {string} text */
export const holdsImage = (file, text) => IMAGE_FILE.test(file) || /data:image\//i.test(text);
