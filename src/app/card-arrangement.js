// @ts-check
// A reader's arrangement of a study page's panels (#59): their order, the ones hidden, and whether narrower cards fill
// the gaps wider ones leave. Each study keeps its own, in its address as `cardorder` (every panel, in the reader's
// order), `cardhide` and `cardfill=off`, each only where it differs from the default, and in the browser, which restores
// it when the study opens with none in its address. Panels are named by their keys (`panelKeys`).

export const ARRANGEMENT_KEYS = ['cardorder', 'cardhide', 'cardfill'];

/** @typedef {{ order: string[], hidden: string[], fill: boolean }} Arrangement `order` holds every panel's key once. */

/** @param {string[]} keys @returns {Arrangement} */
export const configured = (keys) => ({ order: [...keys], hidden: [], fill: true });

/**
 * The arrangement params give: the panels `cardorder` names first, once each and in its order, then the rest in their
 * configured order; gaps filled unless `cardfill` is off. Keys the study doesn't have are dropped first, so params that
 * name none of its panels and leave gaps filled give null.
 * @param {URLSearchParams | null} params
 * @param {string[]} keys
 * @returns {Arrangement | null}
 */
export function readArrangement(params, keys) {
  if (!params) return null;
  const known = (/** @type {string} */ name) => [...new Set(params.getAll(name))].filter((k) => keys.includes(k));
  const named = known('cardorder');
  const hidden = known('cardhide');
  const fill = params.get('cardfill') !== 'off';
  if (!named.length && !hidden.length && fill) return null;
  return { order: [...named, ...keys.filter((k) => !named.includes(k))], hidden, fill };
}

/**
 * @param {Arrangement} arrangement
 * @param {string[]} keys
 */
export function arrangementParams({ order, hidden, fill }, keys) {
  const out = new URLSearchParams();
  if (order.some((k, i) => k !== keys[i])) for (const k of order) out.append('cardorder', k);
  for (const k of order) if (hidden.includes(k)) out.append('cardhide', k);
  if (!fill) out.set('cardfill', 'off');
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
export function movePanel(arrangement, key, to) {
  const out = arrangement.order.filter((k) => k !== key);
  out.splice(to, 0, key);
  return { ...arrangement, order: out };
}

/**
 * @param {Arrangement} arrangement
 * @param {string} key
 * @returns {Arrangement}
 */
export const togglePanel = (arrangement, key) => ({ ...arrangement, hidden: arrangement.hidden.includes(key) ? arrangement.hidden.filter((k) => k !== key) : [...arrangement.hidden, key] });

/**
 * @param {Arrangement} arrangement
 * @returns {Arrangement}
 */
export const toggleFill = (arrangement) => ({ ...arrangement, fill: !arrangement.fill });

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
