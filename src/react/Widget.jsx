// @ts-check
import { useLayoutEffect, useRef } from 'react';
import { resolveData } from '../widgets/index.js';

/**
 * Hosts one framework widget. React owns the container; the widget's render() owns what's inside it. Every store
 * change redraws it, and each redraw, like unmounting, first destroys the gsm.viz chart the previous one made. A
 * widget with `refit` is refitted in place whenever its box changes size, without being drawn again. Each draw announces itself
 * (`widget-drawn`), so the page can size its cards to it, and hands what render() returned to `onResult`.
 * @param {{ def: any, store: any, studyId: string, metricId?: string, config?: object, version: number, className: string, onResult?: (result: any) => void }} props
 */
export function Widget({ def, store, studyId, metricId, config, version, className, onResult }) {
  const ref = useRef(/** @type {HTMLDivElement | null} */ (null));
  const report = useRef(onResult);
  report.current = onResult;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !def.refit || typeof ResizeObserver === 'undefined') return;
    // Every change, a fraction of a pixel included, as a card moving between grid columns can make one.
    const observer = new ResizeObserver(() => def.refit(el));
    observer.observe(el);
    return () => observer.disconnect();
  }, [def]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const result = def.render(el, resolveData(def.dataSpec, { store, studyId, metricId }), config ?? {});
    report.current?.(result);
    el.dispatchEvent(new Event('widget-drawn', { bubbles: true }));
    return () => result?.chart?.destroy?.();
  }, [def, store, studyId, metricId, config, version]);
  return <div className={className} ref={ref} />;
}
