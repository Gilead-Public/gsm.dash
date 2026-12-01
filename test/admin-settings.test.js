import { describe, it, expect } from 'vitest';
import { readAdmin, writeAdmin } from '../src/app/admin-settings.js';
import { arrangeCards, combineCards } from '../src/app/study-cards.js';
import { COMBINED_CARDS, PANELS } from '../src/config/study-cards.js';
import { renderKriSummary } from '../src/widgets/kri-summary.js';

describe('the Admin panel\'s settings in the address (#46)', () => {
  const defaults = { theme: 'auto', perrow: '4', cfgpanel: 'popover', legend: 'off', combine: 'on', charts: 'off', deaths: 'stacked', eligibility: 'wide', panels: 'two' };

  it('46.01: reads each setting, its default when missing or unknown (#46)', () => {
    expect(readAdmin(new URLSearchParams(''))).toEqual(defaults);
    expect(readAdmin(new URLSearchParams('theme=dark&perrow=3&cfgpanel=side&legend=on&combine=off&charts=on&deaths=bars&eligibility=separate&panels=all'))).toEqual({ theme: 'dark', perrow: '3', cfgpanel: 'side', legend: 'on', combine: 'off', charts: 'on', deaths: 'bars', eligibility: 'separate', panels: 'all' });
    expect(readAdmin(new URLSearchParams('theme=pink&perrow=6&cfgpanel=left&legend=1'))).toEqual(defaults);
  });

  it('46.01: rewrites only its own settings, leaving every other param as it was (#46)', () => {
    const params = new URLSearchParams('group=phase&collapse=P1&filter.study=STUDY001&theme=light&hide=a&hide=b');
    writeAdmin(params, { ...defaults, perrow: '5', legend: 'on' });
    expect([...params]).toEqual([['group', 'phase'], ['collapse', 'P1'], ['filter.study', 'STUDY001'], ['hide', 'a'], ['hide', 'b'], ['perrow', '5'], ['legend', 'on']]);
    writeAdmin(params, defaults);
    expect(params.toString()).toBe('group=phase&collapse=P1&filter.study=STUDY001&hide=a&hide=b');
  });

  it('32.09: Combine similar KRI cards combines each configured pair whose cards both show, at the first one\'s place with its top card first, and leaves every other card alone (#32)', () => {
    const card = (id) => ({ spec: { id } });
    const ids = (items) => items.map((group) => group.map((c) => c.spec.id));
    const pairs = COMBINED_CARDS.map((c) => c.cards);
    const order = ['a', 'kri0004', 'kri0003', 'kri0002', 'kri0001', 'kri0005', 'kri0008', 'kri0009', 'kri0010', 'kri0011'].map(card);
    expect(ids(combineCards(order, pairs))).toEqual([['a'], ['kri0004', 'kri0003'], ['kri0001', 'kri0002'], ['kri0005'], ['kri0008', 'kri0009'], ['kri0010', 'kri0011']]);
    const without = order.filter((c) => c.spec.id !== 'kri0003');
    expect(ids(combineCards(without, pairs)).slice(0, 3)).toEqual([['a'], ['kri0004'], ['kri0001', 'kri0002']]);
  });

  it('32.01: a KRI\'s flag bar has a segment for each flag with sites, as wide as its count, whose hover gives its count of all sites; the line under it gives every flag\'s share and count, No flag included (#32)', () => {
    const el = { innerHTML: '' };
    const key = () => [...el.innerHTML.matchAll(/<li data-flag="(\w+)">.*?<\/i><span class="lbl">(.*?)<\/span> <span class="v">(.*?)<\/span><\/li>/g)].map((m) => `${m[2]} ${m[3]}`);
    renderKriSummary(el, { siteRows: [{ Flag: 0 }, { Flag: -1 }, { Flag: 0 }] });
    const segments = [...el.innerHTML.matchAll(/<i class="flag-\w+" data-flag="(\w+)" data-count="(\d+)" style="flex-grow: (\d+)" data-tip="([^"]*)"/g)];
    expect(segments.map((m) => [m[1], Number(m[2]), Number(m[3])])).toEqual([['amber', 1, 1], ['green', 2, 2]]);
    expect(segments.map((m) => m[4].replace(/&lt;\/?b&gt;/g, ''))).toEqual(['Amber: 1 of 3 sites (33.3%)', 'Green: 2 of 3 sites (66.7%)']);
    expect(key()).toEqual(['Red 0.0% (0)', 'Amber 33.3% (1)', 'Green 66.7% (2)', 'No flag 0.0% (0)']);
    renderKriSummary(el, { siteRows: [{ Flag: 2 }, { Flag: null }, { Flag: 0 }, { Flag: 0 }] });
    expect(key()).toEqual(['Red 25.0% (1)', 'Amber 0.0% (0)', 'Green 50.0% (2)', 'No flag 25.0% (1)']);
  });

  describe('panels (#10)', () => {
    const card = (/** @type {string} */ id, /** @type {string} */ metric) => /** @type {any} */ ({ spec: { id }, metric: { MetricID: metric, Metric: `${metric} name` } });
    const cards = [
      card('eligibility-status', 'E'), card('ie-criteria', 'E'),
      card('premature-deaths-window', 'D'), card('premature-deaths-eligibility', 'D'), card('premature-deaths-related', 'D'),
      card('screening-disposition', 'S'), card('screen-failure-reasons', 'S'),
      card('important-pd-categories', 'K4'), card('kri0004', 'K4'), card('kri0003', 'K3'), card('kri0001', 'K1'), card('kri0002', 'K2'),
    ];
    const panels = (/** @type {Record<string, string>} */ layouts) => PANELS.map((p) => ({ ...p, layout: layouts[p.setting] ?? 'separate' }));
    const shape = (/** @type {any[]} */ items) => items.map((i) => `${i.kind}:${i.kind === 'panel' ? `${i.panel.layout} ` : ''}${i.cards.map((/** @type {any} */ c) => c.spec.id).join('+')}`);

    it('10.12: by default premature deaths\' and eligibility\'s cards form their panels, at their first cards\' places, and similar KRIs combine from the cards left (#10)', () => {
      expect(shape(arrangeCards(cards, { panels: panels({ deaths: 'stacked', eligibility: 'wide' }), combined: COMBINED_CARDS }))).toEqual([
        'panel:wide eligibility-status+ie-criteria',
        'panel:stacked premature-deaths-window+premature-deaths-eligibility+premature-deaths-related',
        'card:screening-disposition', 'card:screen-failure-reasons', 'card:important-pd-categories',
        'combined:kri0004+kri0003', 'combined:kri0001+kri0002',
      ]);
    });

    it('10.13: a panel set to Separate, or with one card on the page, leaves its cards on their own (#10)', () => {
      expect(shape(arrangeCards(cards.slice(0, 5), { panels: panels({ deaths: 'separate', eligibility: 'bars' }) }))).toEqual([
        'panel:bars eligibility-status+ie-criteria', 'card:premature-deaths-window', 'card:premature-deaths-eligibility', 'card:premature-deaths-related',
      ]);
      expect(shape(arrangeCards(cards.slice(1, 5), { panels: panels({ deaths: 'wide', eligibility: 'wide' }) }))[0]).toBe('card:ie-criteria');
    });

    it('10.14: with Every metric, each other metric with several cards forms a Stacked panel titled with its name, and no similar-KRI pair takes a card from a panel (#10)', () => {
      const items = arrangeCards(cards, { panels: panels({ deaths: 'stacked', eligibility: 'wide' }), everyMetric: true, combined: COMBINED_CARDS });
      expect(shape(items)).toEqual([
        'panel:wide eligibility-status+ie-criteria',
        'panel:stacked premature-deaths-window+premature-deaths-eligibility+premature-deaths-related',
        'panel:stacked screening-disposition+screen-failure-reasons',
        'panel:stacked important-pd-categories+kri0004',
        'card:kri0003',
        'combined:kri0001+kri0002',
      ]);
      expect(items.filter((i) => i.kind === 'panel').map((i) => /** @type {any} */ (i).panel.title).slice(2)).toEqual(['S name', 'K4 name']);
    });
  });
});
