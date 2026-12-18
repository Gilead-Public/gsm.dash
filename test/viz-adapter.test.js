// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { chartHeight, renderChart } from '../src/widgets/viz/adapter.js';

const element = () => ({ innerHTML: '', querySelector: () => ({}) });
const HOSTILE = '1px"><img src=x onerror=alert(1)><div style="';

describe('the gsm.viz chart adapter', () => {
  it('takes a chart height only as a finite, positive number', () => {
    expect(chartHeight(250)).toBe(250);
    expect(chartHeight(12.5)).toBe(12.5);
    for (const bad of [undefined, null, '250', HOSTILE, 0, -10, NaN, Infinity, {}]) expect(chartHeight(bad), String(bad)).toBe(320);
  });

  it('never writes a catalog-supplied height into the markup, in the chart view or the error view', () => {
    const drawn = element();
    renderChart(drawn, { chartName: 'timeSeries', title: 'X', height: /** @type {any} */ (HOSTILE) }, () => ({}));
    expect(drawn.innerHTML).toContain('style="height:320px"');
    expect(drawn.innerHTML).not.toContain('<img');

    const failed = element();
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderChart(failed, { chartName: 'timeSeries', title: 'X', height: /** @type {any} */ (HOSTILE) }, () => {
      throw new Error('no canvas');
    });
    quiet.mockRestore();
    expect(failed.innerHTML).toContain('viz-placeholder" style="height:320px"');
    expect(failed.innerHTML).not.toContain('<img');
  });

  it('names the chart in a caption unless asked not to', () => {
    const named = element();
    renderChart(named, { chartName: 'timeSeries', title: 'IE' }, () => ({}));
    expect(named.innerHTML).toContain('<div class="viz-cap">gsm.viz · timeSeries · IE</div>');
    const bare = element();
    renderChart(bare, { chartName: 'timeSeries', title: 'IE', caption: false }, () => ({}));
    expect(bare.innerHTML).not.toContain('viz-cap');
  });
});
