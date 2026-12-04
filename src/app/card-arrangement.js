// @ts-check
// A reader's arrangement of a study page's panels (#59): their order, and the ones hidden. Each study keeps its own, in
// its address as `cardorder` (every panel, in the reader's order) and `cardhide`, each only where it differs from the
// configuration, and in the browser, which restores it when the study opens with none in its address. Panels are named
// by their keys (`panelKeys`).

export const ARRANGEMENT_KEYS = ['cardorder', 'cardhide'];

/** @typedef {{ order: string[], hidden: string[] }} Arrangement `order` holds every panel's key once. */

/** @param {string[]} keys @returns {Arrangement} */
export const configured = (keys) => ({ order: [...keys], hidden: [] });

/**
 * The arrangement params give: the panels `cardorder` names first, once each and in its order, then the rest in their
 * configured order. Keys the study doesn't have are dropped first, so params naming none of its panels give null.
 * @param {URLSearchParams | null} params
 * @param {string[]} keys
 * @returns {Arrangement | null}
 */
export function readArrangement(params, keys) {
  if (!params) return null;
  const known = (/** @type {string} */ name) => [...new Set(params.getAll(name))].filter((k) => keys.includes(k));
  const named = known('cardorder');
  const hidden = known('cardhide');
  if (!named.length && !hidden.length) return null;
  return { order: [...named, ...keys.filter((k) => !named.includes(k))], hidden };
}

/**
 * @param {Arrangement} arrangement
 * @param {string[]} keys
 */
export function arrangementParams({ order, hidden }, keys) {
  const out = new URLSearchParams();
  if (order.some((k, i) => k !== keys[i])) for (const k of order) out.append('cardorder', k);
  for (const k of order) if (hidden.includes(k)) out.append('cardhide', k);
  return out;
}

/** @param {URLSearchParams} params */
export function withoutArrangement(params) {
  const out = new URLSearchParams(params);
  for (const key of ARRANGEMENT_KEYS) out.delete(key);
  return out;
}

/**
 * @param {URLSearchParams} params
 * @param {Arrangement} arrangement
 * @param {string[]} keys
 */
export function withArrangement(params, arrangement, keys) {
  const out = withoutArrangement(params);
  for (const [key, value] of arrangementParams(arrangement, keys)) out.append(key, value);
  return out;
}

/**
 * Where the browser keeps one study's arrangement, per reports folder as the portfolio's view is.
 * @param {string} pathname
 * @param {string} studyId
 */
export const arrangementKey = (pathname, studyId) => `gsm.dash:cards:${pathname.replace(/[^/]*$/, '')}:${studyId}`;

/**
 * @param {Arrangement} arrangement
 * @param {string} key
 * @param {number} to
 * @returns {Arrangement}
 */
export function movePanel({ order, hidden }, key, to) {
  const out = order.filter((k) => k !== key);
  out.splice(to, 0, key);
  return { order: out, hidden };
}

/**
 * @param {Arrangement} arrangement
 * @param {string} key
 * @returns {Arrangement}
 */
export const togglePanel = ({ order, hidden }, key) => ({ order, hidden: hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key] });

/**
 * The cards of the panels the reader shows. A card's `place` starts with its panel's position.
 * @template {{ spec: { place: string } }} C
 * @param {C[]} cards
 * @param {string[]} keys
 * @param {string[]} hidden
 */
export const withoutPanels = (cards, keys, hidden) => cards.filter((c) => !hidden.includes(keys[Number(c.spec.place.split(':')[0])]));

/**
 * The grid's items in the reader's order of their panels; a panel's own items keep theirs.
 * @template {{ panel: string }} I
 * @param {I[]} items
 * @param {string[]} order
 */
export function inPanelOrder(items, order) {
  const rank = new Map(order.map((k, i) => [k, i]));
  return [...items].sort((a, b) => (rank.get(a.panel) ?? 0) - (rank.get(b.panel) ?? 0));
}
