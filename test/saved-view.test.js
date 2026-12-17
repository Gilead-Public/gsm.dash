import { describe, it, expect } from 'vitest';
import { hasView, openingParams, readView, viewKey, viewParams, writeView } from '../src/app/saved-view.js';
import { currentParams } from '../src/data/store.js';

/** An in-memory Storage. */
const memory = () => {
  const items = new Map();
  return {
    getItem: (k) => (items.has(k) ? items.get(k) : null),
    setItem: (k, v) => void items.set(k, String(v)),
    removeItem: (k) => void items.delete(k),
    items,
  };
};
const refusing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } };
const p = (s) => new URLSearchParams(s);

describe('the portfolio view saved in the browser', () => {
  it('is kept per reports folder, so every report in one folder shares it and another folder has its own', () => {
    expect(viewKey('/x/reports/portfolio.html')).toBe(viewKey('/x/reports/STUDY001.html'));
    expect(viewKey('/x/reports/portfolio.html')).not.toBe(viewKey('/y/reports/portfolio.html'));
    expect(viewKey('/preview/portfolio.html')).not.toBe(viewKey('/portfolio.html'));
  });

  it('leaves the Admin settings out of a view, and an address holding only them carries no view', () => {
    expect(viewParams(p('theme=dark&filter.phase=P1&perrow=3&group=phase&combine=on')).toString()).toBe('filter.phase=P1&group=phase');
    expect([hasView(p('')), hasView(p('theme=dark&units=shown')), hasView(p('theme=dark&sort=label'))]).toEqual([false, false, true]);
  });

  it('saves a view, and forgets it when the view is the defaults', () => {
    const s = memory();
    writeView(s, 'k', p('filter.phase=P1'), 'hide=');
    expect(readView(s, 'k')?.toString()).toBe('filter.phase=P1');
    writeView(s, 'k', p('hide='), 'hide=');
    expect([s.items.has('k'), readView(s, 'k')]).toEqual([false, null]);
  });

  it('opens with the address when it carries a view, and otherwise with the saved one, in its current form, and the address\'s Admin settings', () => {
    const saved = p('filter.phase=P1&view=overview&expand=1&theme=light');
    expect(openingParams(p('group=status&theme=dark'), saved, currentParams).toString()).toBe('group=status&theme=dark');
    expect(openingParams(p('group=status&expand=1&view=details'), saved, currentParams).toString(), 'the address in its current form').toBe('group=status&view=detailed');
    expect(openingParams(p('theme=dark'), saved, currentParams).toString()).toBe('filter.phase=P1&view=compact&theme=dark');
    expect(openingParams(p(''), null, currentParams).toString()).toBe('');
    expect(openingParams(p('ramp=teal&expand=1'), saved, currentParams).toString(), 'only retired params: no view').toBe('filter.phase=P1&view=compact');
  });

  it('47.07: an unknown Value and percentage in the address carries no view, so the saved view opens; a known one does (#47)', () => {
    const saved = p('filter.phase=P1&pct=below');
    expect(openingParams(p('pct=bogus'), saved, currentParams).toString(), 'unknown: the saved view').toBe('filter.phase=P1&pct=below');
    expect(openingParams(p('pct=bogus&theme=dark'), saved, currentParams).toString(), 'unknown, with an Admin setting').toBe('filter.phase=P1&pct=below&theme=dark');
    expect(openingParams(p('pct=beside'), saved, currentParams).toString(), 'known: the address').toBe('pct=beside');
    expect(currentParams(p('pct=bogus&pct=below')).toString(), 'the first known value kept').toBe('pct=below');
  });

  it('61.05: an unknown Overview strip in the address carries no view, so the saved view opens; a known one does (#61)', () => {
    const saved = p('filter.phase=P1&strip=hidden');
    expect(openingParams(p('strip=bogus'), saved, currentParams).toString(), 'unknown: the saved view').toBe('filter.phase=P1&strip=hidden');
    expect(openingParams(p('strip=bogus&theme=dark'), saved, currentParams).toString(), 'unknown, with an Admin setting').toBe('filter.phase=P1&strip=hidden&theme=dark');
    expect(openingParams(p('strip=shown'), saved, currentParams).toString(), 'known: the address').toBe('strip=shown');
    expect(currentParams(p('strip=bogus&strip=hidden')).toString(), 'the first known value kept').toBe('strip=hidden');
  });

  it('62.07: heatmap and legend carry no view, so the saved view opens, and both are dropped from the address and the saved view (#62)', () => {
    const saved = p('filter.phase=P1&heatmap=rate&legend=on');
    expect(openingParams(p('heatmap=rate'), saved, currentParams).toString(), 'heatmap').toBe('filter.phase=P1');
    expect(openingParams(p('legend=on'), saved, currentParams).toString(), 'legend').toBe('filter.phase=P1');
    expect(openingParams(p('legend=on&theme=dark'), saved, currentParams).toString(), 'legend beside an Admin setting').toBe('filter.phase=P1&theme=dark');
    expect(openingParams(p('group=phase&heatmap=rate&legend=on'), saved, currentParams).toString(), 'beside a view').toBe('group=phase');
  });

  it('901.06: header carries no view, so the saved view opens, and it is dropped from the address and the saved view (#901)', () => {
    const saved = p('filter.phase=P1&header=mark');
    expect(openingParams(p('header=full'), saved, currentParams).toString(), 'alone').toBe('filter.phase=P1');
    expect(openingParams(p('header=full&theme=dark'), saved, currentParams).toString(), 'beside an Admin setting').toBe('filter.phase=P1&theme=dark');
    expect(openingParams(p('group=phase&header=full'), saved, currentParams).toString(), 'beside a view').toBe('group=phase');
  });

  it('66.02: an address\'s controls carries no view, so the saved view opens, and it is dropped from the address and the saved view (#66)', () => {
    const saved = p('filter.phase=P1&controls=none');
    expect(openingParams(p('controls=none'), saved, currentParams).toString(), 'alone').toBe('filter.phase=P1');
    expect(openingParams(p('controls=admin&controls=reset&theme=dark'), saved, currentParams).toString(), 'beside an Admin setting').toBe('filter.phase=P1&theme=dark');
    expect(openingParams(p('group=phase&controls=none'), saved, currentParams).toString(), 'beside a view').toBe('group=phase');
  });

  it('treats the retired deathparts parameter as an Admin one: no view of its own, left out of a saved view, so the saved view still opens', () => {
    const saved = p('filter.phase=P1&hide=Analysis_kri0001');
    expect([hasView(p('deathparts=shown')), viewParams(p('deathparts=shown&group=phase')).toString()]).toEqual([false, 'group=phase']);
    expect(openingParams(p('deathparts=shown'), saved, currentParams).toString()).toBe('filter.phase=P1&hide=Analysis_kri0001&deathparts=shown');
  });

  it('works from the address alone when the browser refuses storage', () => {
    expect(() => writeView(refusing, 'k', p('filter.phase=P1'), '')).not.toThrow();
    expect(readView(refusing, 'k')).toBeNull();
    expect(readView(null, 'k')).toBeNull();
    expect(() => writeView(null, 'k', p('a=1'), '')).not.toThrow();
  });
});
