// @ts-check
// The portfolio enhancements prototype (E01–E04), each switched on or off in the Admin panel. Like the Admin settings
// they live in the address only, as one `enh` param: absent is the default, `none` is all off, and otherwise the IDs
// that are on, such as `enh=E01,E03`. Removing the prototype means removing this module, the components it gates and
// their CSS.

/** @type {Array<[string, string]>} [id, short name] */
export const ENHANCEMENTS = [
  ['E01', 'Status strip'],
  ['E02', 'Distribution view'],
  ['E03', 'Distribution row'],
  ['E04', 'Row 2 widgets'],
];

export const ENH_PARAM = 'enh';

const IDS = ENHANCEMENTS.map(([id]) => id);

/**
 * The canonical form of a set of enhancement IDs: `all`, `none`, or the IDs that are on in their order.
 * @param {Iterable<string>} ids
 */
export function enhValue(ids) {
  const on = new Set(ids);
  const kept = IDS.filter((id) => on.has(id));
  return kept.length === IDS.length ? 'all' : kept.length ? kept.join(',') : 'none';
}

/**
 * Reads a written value: `all`, `none`, or IDs separated by commas, in any case and order. Null when nothing in it is
 * known, so the caller's default applies.
 * @param {string | null | undefined} raw
 * @returns {string | null}
 */
export function parseEnh(raw) {
  if (raw == null) return null;
  const parts = raw.split(',').map((p) => p.trim().toUpperCase()).filter(Boolean);
  if (parts.length === 1 && parts[0] === 'ALL') return 'all';
  if (parts.length === 1 && parts[0] === 'NONE') return 'none';
  const known = parts.filter((p) => IDS.includes(p));
  return known.length ? enhValue(known) : null;
}

/**
 * The default when the address has no `enh`: all on. A test harness can set `globalThis.__GSM_DASH_ENH_DEFAULT__` (to
 * any value `parseEnh` reads) before the page loads, so specs written for the page without the prototype see it as it
 * was.
 */
export function enhDefault() {
  const override = /** @type {any} */ (globalThis).__GSM_DASH_ENH_DEFAULT__;
  return (typeof override === 'string' && parseEnh(override)) || 'all';
}

/**
 * Whether the header's temporary prototype switches show: always, unless a test harness sets
 * `globalThis.__GSM_DASH_ENH_CHIPS__ = false` before the page loads, as the specs written for the page without the
 * prototype do, so its header is as it was.
 */
export const enhChipsShown = () => /** @type {any} */ (globalThis).__GSM_DASH_ENH_CHIPS__ !== false;

/** @param {URLSearchParams} params */
export const readEnh = (params) => parseEnh(params.get(ENH_PARAM)) ?? enhDefault();

/**
 * Writes `value` into `params`, or removes it when it is the default.
 * @param {URLSearchParams} params
 * @param {string} value
 */
export function writeEnh(params, value) {
  if (value === enhDefault()) params.delete(ENH_PARAM);
  else params.set(ENH_PARAM, value);
  return params;
}

/**
 * Whether an enhancement is on.
 * @param {string} value A canonical value.
 * @param {string} id
 */
export const enhOn = (value, id) => value === 'all' || (value !== 'none' && value.split(',').includes(id));

/**
 * The value with one enhancement switched.
 * @param {string} value
 * @param {string} id
 * @param {boolean} on
 */
export const withEnh = (value, id, on) => enhValue(IDS.filter((i) => (i === id ? on : enhOn(value, i))));
