// @ts-check
import { esc } from '../util/format.js';

// A dialog over the page, for a widget's larger view (#17's Full chart). One is open at a time.

/** @type {{ close: () => void } | null} */
let current = null;

/**
 * Opens the dialog and lets `draw` fill its body; what `draw` returns is called when it closes. The dialog fits the
 * viewport and scrolls when its content doesn't; its body takes focus, so the keyboard can scroll it. Tab moves between
 * the close button and the body. Escape, the close button or a click on the backdrop close it, and focus goes back to
 * `opener`. `label` names the body for assistive technology, and `narrow` makes the dialog 520px wide, not 1000px.
 * @param {{ title: string, subtitle?: string, label?: string, narrow?: boolean, opener?: HTMLElement | null, draw: (body: HTMLElement) => (() => void) | void }} options
 */
export function openOverlay({ title, subtitle = '', label = `${title}: chart and data`, narrow = false, opener = null, draw }) {
  closeOverlay();
  const root = document.createElement('div');
  root.className = 'chart-overlay';
  root.innerHTML = `<div class="chart-dialog${narrow ? ' narrow' : ''}" role="dialog" aria-modal="true" aria-labelledby="chart-dialog-title"><div class="chart-dialog-head"><div><div id="chart-dialog-title" class="chart-dialog-title">${esc(title)}</div>${subtitle ? `<div class="chart-dialog-sub">${esc(subtitle)}</div>` : ''}</div><button type="button" class="chart-dialog-close" aria-label="Close">×</button></div><div class="chart-dialog-body" tabindex="0" role="region" aria-label="${esc(label)}"></div></div>`;
  document.body.appendChild(root);
  const closer = /** @type {HTMLButtonElement} */ (root.querySelector('.chart-dialog-close'));
  const body = /** @type {HTMLElement} */ (root.querySelector('.chart-dialog-body'));
  const cleanup = draw(body);
  const onKey = (/** @type {KeyboardEvent} */ e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'Tab') {
      e.preventDefault();
      (document.activeElement === closer ? body : closer).focus();
    }
  };
  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    cleanup?.();
    root.remove();
    current = null;
    if (opener?.isConnected) opener.focus();
  };
  root.addEventListener('click', (e) => {
    if (e.target === root) close();
  });
  closer.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  closer.focus();
  current = { close };
}

/** Closes the dialog, if one is open. */
export function closeOverlay() {
  current?.close();
}
