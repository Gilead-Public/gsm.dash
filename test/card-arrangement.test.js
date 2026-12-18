import { describe, it, expect } from 'vitest';
import { arrangementKey, arrangementParams, configured, inPanelOrder, movePanel, readArrangement, toggleFill, togglePanel, withArrangement, withoutArrangement, withoutPanels } from '../src/app/card-arrangement.js';
import { panelKeys } from '../src/app/panel-widgets.js';
import { arrangePanels } from '../src/app/study-cards.js';
import { hasView, openingParams, viewParams } from '../src/app/saved-view.js';
import { currentParams } from '../src/data/store.js';

const p = (s) => new URLSearchParams(s);
const keys = ['eligibility', 'safety', 'screening', 'safety~2'];

describe("a reader's arrangement of a study's panels (#59)", () => {
  it('names a panel by its id, and a later panel with the same id by its id and its place among them', () => {
    expect(panelKeys([{ id: 'a' }, { id: 'b' }, { id: 'a' }, { id: 'a' }])).toEqual(['a', 'b', 'a~2', 'a~3']);
  });

  it('59.04: gives a later panel with a repeated id `~3` and so on when another panel already has its `~2` name, so no two panels share a key (#59)', () => {
    const keys = (/** @type {string[]} */ ...ids) => panelKeys(ids.map((id) => ({ id })));
    expect(keys('safety', 'safety', 'safety~2')).toEqual(['safety', 'safety~3', 'safety~2']);
    expect(keys('a~2', 'a', 'a', 'a')).toEqual(['a~2', 'a', 'a~3', 'a~4']);
    expect(keys('a', 'a~2', 'a', 'a~3', 'a')).toEqual(['a', 'a~2', 'a~4', 'a~3', 'a~5']);
    for (const list of [keys('safety', 'safety', 'safety~2'), keys('a', 'a~2', 'a', 'a~3', 'a')]) expect(new Set(list).size).toBe(list.length);
  });

  it('59.04: an address puts the panels its cardorder names first, in its order, and the rest in their configured order (#59)', () => {
    expect(readArrangement(p('cardorder=screening&cardorder=safety'), keys)).toEqual({ order: ['screening', 'safety', 'eligibility', 'safety~2'], hidden: [], fill: true });
    expect(readArrangement(p('cardorder=safety~2&cardorder=safety~2'), keys)?.order).toEqual(['safety~2', 'eligibility', 'safety', 'screening']);
    expect(readArrangement(p('cardhide=screening'), keys)).toEqual({ order: keys, hidden: ['screening'], fill: true });
  });

  it("59.04: ids the study doesn't have are dropped, and an address naming only such ids carries no arrangement (#59)", () => {
    expect(readArrangement(p('cardorder=gone&cardorder=safety&cardhide=gone'), keys)).toEqual({ order: ['safety', 'eligibility', 'screening', 'safety~2'], hidden: [], fill: true });
    expect(readArrangement(p('cardorder=gone&cardhide=safety~9'), keys)).toBeNull();
    expect(readArrangement(p('hide=x'), keys)).toBeNull();
    expect(readArrangement(null, keys)).toBeNull();
  });

  it('59.04: the address carries cardorder, every panel once, and cardhide only where they differ from the configuration (#59)', () => {
    expect(arrangementParams(configured(keys), keys).toString()).toBe('');
    expect(arrangementParams({ order: keys, hidden: ['screening'], fill: true }, keys).toString()).toBe('cardhide=screening');
    const moved = movePanel(configured(keys), 'screening', 0);
    expect(moved.order).toEqual(['screening', 'eligibility', 'safety', 'safety~2']);
    expect(arrangementParams(moved, keys).getAll('cardorder')).toEqual(moved.order);
    expect(movePanel(moved, 'screening', 2).order).toEqual(keys);
    expect(togglePanel(togglePanel(configured(keys), 'safety'), 'safety')).toEqual(configured(keys));
  });

  it('59.04: is rewritten in an address without touching the rest of it, and kept per study and reports folder (#59)', () => {
    const address = p('hide=a&theme=dark&cardorder=x&cardhide=y');
    expect(withoutArrangement(address).toString()).toBe('hide=a&theme=dark');
    expect(withArrangement(address, { order: keys, hidden: ['safety'], fill: true }, keys).toString()).toBe('hide=a&theme=dark&cardhide=safety');
    expect(arrangementKey('/r/STUDY001.html', 'STUDY001')).not.toBe(arrangementKey('/r/STUDY002.html', 'STUDY002'));
    expect(arrangementKey('/r/STUDY001.html', 'STUDY001')).not.toBe(arrangementKey('/s/STUDY001.html', 'STUDY001'));
  });

  it("59.04: is no part of the portfolio's view: an address holding only it opens the saved view, and keeps it (#59)", () => {
    expect(hasView(p('cardorder=safety&cardhide=screening&theme=dark'))).toBe(false);
    expect(viewParams(p('hide=a&cardhide=screening')).toString()).toBe('hide=a');
    expect(openingParams(p('cardhide=screening&theme=dark'), p('filter.phase=P1'), currentParams).toString()).toBe('filter.phase=P1&cardhide=screening&theme=dark');
  });

  it("59.07: gaps are filled by default; the address carries cardfill=off only when they aren't, which alone carries an arrangement, and moves and hides keep the choice (#59)", () => {
    expect(configured(keys).fill).toBe(true);
    const off = toggleFill(configured(keys));
    expect([off.fill, arrangementParams(off, keys).toString()]).toEqual([false, 'cardfill=off']);
    expect(readArrangement(p('cardfill=off'), keys)).toEqual({ order: keys, hidden: [], fill: false });
    expect(readArrangement(p('cardfill=on'), keys), 'anything else is the default').toBeNull();
    expect([movePanel(off, 'screening', 0).fill, togglePanel(off, 'safety').fill]).toEqual([false, false]);
    expect(toggleFill(off)).toEqual(configured(keys));
  });

  it("59.03: hides a hidden panel's cards, every one, and orders the items by their panels, each panel's own in their order (#59)", () => {
    const card = (place) => ({ spec: { place } });
    expect(withoutPanels([card('0:0'), card('1:0'), card('1:1'), card('3:0')], keys, ['safety']).map((c) => c.spec.place)).toEqual(['0:0', '3:0']);
    const items = [{ panel: 'eligibility', id: 'e' }, { panel: 'safety', id: 's1' }, { panel: 'safety', id: 's2' }, { panel: 'screening', id: 'x' }];
    expect(inPanelOrder(items, ['screening', 'safety', 'eligibility', 'safety~2']).map((i) => i.id)).toEqual(['x', 's1', 's2', 'e']);
  });

  it('59.02: every card the grid shows names the panel it comes from, under Separate and with combining off too (#59)', () => {
    const panels = [
      { id: 'x', title: 'X', metrics: [{ metric: 'A', widgets: [] }, { metric: 'B', widgets: [] }] },
      { id: 'x', title: 'X again', metrics: [{ metric: 'A', widgets: [] }] },
    ];
    const at = (id, place, metric) => ({ spec: { id, panel: 'x', metric, place }, title: id, metric: { MetricID: metric, Metric: metric } });
    const cards = [at('a', '0:0', 'A'), at('b', '0:1', 'B'), at('c', '1:0', 'A')];
    const of = (items) => items.map((i) => [i.id, i.panel]);
    expect(of(arrangePanels(cards, panels))).toEqual([['x', 'x'], ['x', 'x~2']]);
    expect(of(arrangePanels(cards, panels, { combine: false }))).toEqual([['x:A', 'x'], ['x:B', 'x'], ['x', 'x~2']]);
    expect(of(arrangePanels(cards, panels, { layouts: { x: 'separate' } }))).toEqual([['a', 'x'], ['b', 'x'], ['c', 'x~2']]);
  });
});
