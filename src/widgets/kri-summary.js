// @ts-check
import { registerWidget } from './registry.js';

// A panel's `flag-status` widget (#32). Its metric's value and n / N show in the card's head, so it draws nothing of
// its own. It stays registered because the catalog keys a metric's KRI options under its name
// (`WidgetConfigs['kri-summary']`, read by kri-groups.js).

registerWidget({
  name: 'kri-summary',
  label: 'Summary',
  version: '0.3.0',
  dataSpec: { results: 'self' },
  render: (/** @type {HTMLElement} */ el) => el.replaceChildren(),
});
