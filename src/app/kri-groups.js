// @ts-check
// A metric's flag-status settings (#32): whether it starts hidden, and its unit label.
import { KRI_HIDDEN_BY_DEFAULT, PER_28D_UNIT } from '../config/kri-groups.js';

/**
 * The defaults, overridden by the metric's catalog `WidgetConfigs['kri-summary']`.
 * @param {any} metric
 * @returns {{ hidden: boolean, unit: string }}
 */
export function kriSettings(metric) {
  const own = metric?.WidgetConfigs?.['kri-summary'] ?? {};
  return { hidden: own.hidden ?? KRI_HIDDEN_BY_DEFAULT.includes(metric?.ID), unit: own.unit ?? PER_28D_UNIT };
}
