import { describe, it, expect } from 'vitest';
import { readAdmin, shownSettings, writeAdmin } from '../src/app/admin-settings.js';
import { readStudyView } from '../scripts/study-view.mjs';
import { arrangePanels } from '../src/app/study-cards.js';
import { renderKriSummary } from '../src/widgets/kri-summary.js';

describe('the Admin panel\'s settings in the address (#46)', () => {
  const defaults = { theme: 'auto', header: 'word', perrow: '4', cfgpanel: 'popover', legend: 'off', units: 'hidden', labels: 'abbr', grouptint: 'off', stripes: 'off', combine: 'on', charts: 'off', deaths: 'auto', optional: 'shown', eligibility: 'auto', heads: 'current' };

  it('46.01: reads each setting, its default when missing or unknown (#46)', () => {
    expect(readAdmin(new URLSearchParams(''))).toEqual(defaults);
    expect(readAdmin(new URLSearchParams('theme=dark&header=full&perrow=3&cfgpanel=side&legend=on&units=shown&labels=full&grouptint=on&stripes=on&combine=off&charts=on&deaths=bars&optional=hidden&eligibility=separate&heads=panel'))).toEqual({ theme: 'dark', header: 'full', perrow: '3', cfgpanel: 'side', legend: 'on', units: 'shown', labels: 'full', grouptint: 'on', stripes: 'on', combine: 'off', charts: 'on', deaths: 'bars', optional: 'hidden', eligibility: 'separate', heads: 'panel' });
    expect(readAdmin(new URLSearchParams('theme=pink&perrow=6&cfgpanel=left&legend=1&units=yes&labels=long&optional=yes'))).toEqual(defaults);
  });

  it('46.01: rewrites only its own settings, leaving every other param as it was (#46)', () => {
    const params = new URLSearchParams('group=phase&collapse=P1&filter.study=STUDY001&theme=light&hide=a&hide=b');
    writeAdmin(params, { ...defaults, perrow: '5', legend: 'on' });
    expect([...params]).toEqual([['group', 'phase'], ['collapse', 'P1'], ['filter.study', 'STUDY001'], ['hide', 'a'], ['hide', 'b'], ['perrow', '5'], ['legend', 'on']]);
    writeAdmin(params, defaults);
    expect(params.toString()).toBe('group=phase&collapse=P1&filter.study=STUDY001&hide=a&hide=b');
  });

  it('46.10: a layout setting shows where the panels include its panel, its default named for the first such panel\'s layout, and nowhere without panels; the address keeps its value either way (#46)', () => {
    const shown = (panels) => Object.fromEntries(shownSettings(panels).map(([key, , choices]) => [key, choices[0][1]]));
    const layouts = (panels) => { const s = shown(panels); return [s.deaths ?? null, s.eligibility ?? null]; };
    const panel = (id, layout) => ({ id, title: id, ...(layout && { layout }), metrics: [{ metric: 'kri0015', widgets: [{ type: 'flag-status' }] }] });
    expect(layouts(readStudyView().panels), 'the example').toEqual(['Default (Stacked)', 'Default (Side by side)']);
    expect(layouts([panel('premature-deaths', 'wide'), panel('eligibility')]), 'a study\'s own; no layout is Stacked').toEqual(['Default (Side by side)', 'Default (Stacked)']);
    expect(layouts([panel('premature-deaths', 'stacked'), panel('premature-deaths', 'wide')]), 'the first of two sharing an id; no Eligibility panel').toEqual(['Default (Stacked)', null]);
    for (const none of [null, undefined, []]) expect(layouts(none), String(none)).toEqual([null, null]);
    expect(Object.keys(shown(null)), 'every other setting stays').toEqual(['theme', 'header', 'perrow', 'cfgpanel', 'legend', 'units', 'labels', 'grouptint', 'stripes', 'combine', 'charts']);
    expect(readAdmin(new URLSearchParams('deaths=bars&eligibility=separate')), 'read whether shown or not').toMatchObject({ deaths: 'bars', eligibility: 'separate' });
  });

  it('46.10: Optional breakdowns shows only where the panels mark a breakdown hidden, in any panel; the address keeps its value either way (#46)', () => {
    const has = (panels) => shownSettings(panels).some(([key]) => key === 'optional');
    const panel = (...widgets) => ({ id: 'p', title: 'P', metrics: [{ metric: 'kri0014', widgets }] });
    const breakdown = (more = {}) => ({ type: 'distribution', id: 'b', title: 'B', section: 'Numerator:ietestcd', ...more });
    expect(has(readStudyView().panels), 'the example').toBe(true);
    expect(has([panel(breakdown({ hidden: true }))]), 'any panel').toBe(true);
    expect(has([panel(breakdown(), { type: 'flag-status' })]), 'nothing hidden').toBe(false);
    expect(has([panel(breakdown({ hidden: false }))]), 'hidden: false').toBe(false);
    for (const none of [null, undefined, []]) expect(has(none), String(none)).toBe(false);
    expect(readAdmin(new URLSearchParams('optional=shown')).optional).toBe('shown');
  });

  it('32.01: a KRI\'s flag bar has a segment for each flag level with sites, as wide as its count and holding it, whose hover gives its level, count and share of all sites; the bar\'s name lists them, and there is no key (#32)', () => {
    const el = /** @type {any} */ ({ innerHTML: '' });
    const segments = () => [...el.innerHTML.matchAll(/<i class="flag-(\w+)" data-flag="([\w-]+)" data-count="(\d+)" style="flex-grow: (\d+)" data-tip="([^"]*)"><span class="n">(\d+)<\/span><\/i>/g)]
      .map((m) => [m[2], m[1], Number(m[3]), Number(m[4]), m[5].replace(/&lt;\/?b&gt;|&amp;lt;\/?b&amp;gt;/g, '').replace(/&lt;\/?span[^&]*(&quot;[\w-]+&quot;)?&gt;/g, '').replace(/&lt;br&gt;/g, ' / '), Number(m[6])]);
    const name = () => el.innerHTML.match(/role="img" aria-label="([^"]*)"/)?.[1];
    renderKriSummary(el, { siteRows: [{ Flag: 0 }, { Flag: -1 }, { Flag: 0 }] });
    expect(segments()).toEqual([
      ['amber-below', 'amber', 1, 1, 'Amber, below expected / 1 of 3 sites (33.3%) / Click for every flag level', 1],
      ['green', 'green', 2, 2, 'Green / 2 of 3 sites (66.7%) / Click for every flag level', 2],
    ]);
    expect(name()).toBe('Sites by flag, 3 sites: Amber, below expected 1; Green 2');
    expect(el.innerHTML).not.toContain('<li');
    renderKriSummary(el, { siteRows: [{ Flag: 2 }, { Flag: null }, { Flag: 0 }, { Flag: 0 }, { Flag: -2 }] });
    expect(segments().map((s) => [s[0], s[2], s[4]])).toEqual([
      ['red-below', 1, 'Red, below expected / 1 of 5 sites (20.0%) / Click for every flag level'],
      ['green', 2, 'Green / 2 of 5 sites (40.0%) / Click for every flag level'],
      ['red-above', 1, 'Red, above expected / 1 of 5 sites (20.0%) / Click for every flag level'],
      ['na', 1, 'No flag / 1 of 5 sites (20.0%) / Click for every flag level'],
    ]);
  });

  it('32.10: a metric with no site results shows "No sites" where its bar would be, while one whose sites all have no flag shows them as one No flag segment (#32)', () => {
    const el = /** @type {any} */ ({ innerHTML: '' });
    for (const siteRows of [[], undefined]) {
      renderKriSummary(el, { siteRows });
      expect(el.innerHTML, `site rows ${JSON.stringify(siteRows)}`).toBe('<div class="flag-summary"><div class="nd">No sites</div></div>');
    }
    renderKriSummary(el, { siteRows: [{ Flag: null }, { Flag: null }] });
    expect(el.innerHTML).not.toContain('No sites');
    expect([...el.innerHTML.matchAll(/data-flag="([\w-]+)" data-count="(\d+)"/g)].map((m) => [m[1], Number(m[2])])).toEqual([['na', 2]]);
    expect(el.innerHTML).toContain('<span class="n">2</span>');
  });

  describe('arranging cards into panels (#52)', () => {
    const PLACE = /** @type {Record<string, string>} */ ({ A: '0:0', B: '1:0', C: '1:1', D: '2:0' });
    const card = (/** @type {string} */ id, /** @type {string} */ panel, /** @type {string} */ metric) => /** @type {any} */ ({ spec: { id, panel, metric, place: PLACE[metric] }, title: `${id} title`, metric: { MetricID: metric, Metric: `${metric} name` } });
    const panels = /** @type {any[]} */ ([
      { id: 'one', title: 'One', layout: 'wide', metrics: [{ metric: 'A', widgets: [] }] },
      { id: 'two', title: 'Two', layout: 'stacked', metrics: [{ metric: 'B', label: 'b', widgets: [] }, { metric: 'C', label: 'c', widgets: [] }] },
      { id: 'three', title: 'Three', layout: 'stacked', metrics: [{ metric: 'D', widgets: [] }] },
    ]);
    const cards = [card('A', 'one', 'A'), card('a1', 'one', 'A'), card('a2', 'one', 'A'), card('B', 'two', 'B'), card('b1', 'two', 'B'), card('C', 'two', 'C'), card('D', 'three', 'D')];
    const shape = (/** @type {any[]} */ items) => items.map((i) => `${i.id}[${i.layout}${i.bars ? ' bars' : ''}${i.category ? ' category' : ''}] ${i.blocks.map((/** @type {any} */ b) => b.cards.map((/** @type {any} */ c) => c.spec.id).join('+')).join(' | ')}`);

    it('52.01: each panel takes its configured title, layout, metrics and widgets, in order (#52)', () => {
      const items = arrangePanels(cards, panels);
      expect(shape(items)).toEqual(['one[wide] A+a1+a2', 'two[stacked category] B+b1 | C', 'three[stacked] D']);
      expect(items.map((i) => [i.title, i.wide])).toEqual([['One', true], ['Two', false], ['Three', false]]);
      expect(items[1].blocks.map((b) => b.label)).toEqual(['b', 'c']);
    });

    it('52.04: a metric with no card on the page has no block, a panel with none is left out, and a category panel with one metric left stays a category panel (#52)', () => {
      const left = cards.filter((c) => !['B', 'D'].includes(c.metric.MetricID));
      expect(shape(arrangePanels(left, panels))).toEqual(['one[wide] A+a1+a2', 'two[stacked category] C']);
    });

    it('52.09: two panels with one id, or one metric listed twice in a panel, each keep the widgets of their own entry, and a panel without a layout is Stacked (#52)', () => {
      const twice = /** @type {any[]} */ ([
        { id: 'x', title: 'First', metrics: [{ metric: 'A', widgets: [] }, { metric: 'A', widgets: [] }] },
        { id: 'x', title: 'Second', layout: 'wide', metrics: [{ metric: 'A', widgets: [] }] },
      ]);
      const at = (/** @type {string} */ id, /** @type {string} */ place) => /** @type {any} */ ({ spec: { id, panel: 'x', metric: 'A', place }, title: id, metric: { MetricID: 'A', Metric: 'A name' } });
      const items = arrangePanels([at('a', '0:0'), at('b', '0:1'), at('c', '1:0')], twice);
      expect(items.map((i) => [i.title, i.layout, i.wide, i.blocks.map((b) => b.cards.map((c) => c.spec.id))])).toEqual([['First', 'stacked', false, [['a'], ['b']]], ['Second', 'wide', true, [['c']]]]);
    });

    it('10.13: a panel whose id is a name every object has, such as constructor, keeps its configured layout unless an override names it (#10)', () => {
      const odd = /** @type {any[]} */ (['constructor', 'toString', '__proto__'].map((id) => ({ id, title: id, layout: 'wide', metrics: [{ metric: 'A', widgets: [] }] })));
      const at = (/** @type {number} */ i) => /** @type {any} */ ({ spec: { id: `w${i}`, panel: odd[i].id, metric: 'A', place: `${i}:0` }, title: 'w', metric: { MetricID: 'A', Metric: 'A name' } });
      const own = [0, 1, 2].map(at);
      for (const layouts of [undefined, {}, Object.fromEntries([['other', 'stacked']])]) {
        expect(arrangePanels(own, odd, layouts && { layouts }).map((i) => [i.layout, i.wide])).toEqual([['wide', true], ['wide', true], ['wide', true]]);
      }
      expect(arrangePanels(own, odd, { layouts: { constructor: 'stacked' } }).map((i) => i.layout)).toEqual(['stacked', 'wide', 'wide']);
    });

    it('10.13: an Admin layout overrides the panel\'s own: Bars marks it, Separate gives each widget a panel of its own titled as the widget, and with none set the configured layout stays (#10)', () => {
      expect(shape(arrangePanels(cards, panels, { layouts: { one: 'bars', three: 'wide' } }))).toEqual(['one[bars bars] A+a1+a2', 'two[stacked category] B+b1 | C', 'three[wide] D']);
      const separate = arrangePanels(cards, panels, { layouts: { one: 'separate', three: undefined } });
      expect(shape(separate)).toEqual(['A[stacked] A', 'a1[stacked] a1', 'a2[stacked] a2', 'two[stacked category] B+b1 | C', 'three[stacked] D']);
      expect(separate.slice(0, 3).map((i) => i.title)).toEqual(['A title', 'a1 title', 'a2 title']);
    });

    it('32.09: with combining off, each metric of a panel with several gets a panel of its own, titled with its name, and a one-metric panel is unchanged (#32)', () => {
      const items = arrangePanels(cards, panels, { combine: false });
      expect(shape(items)).toEqual(['one[wide] A+a1+a2', 'two:B[stacked] B+b1', 'two:C[stacked] C', 'three[stacked] D']);
      expect(items.slice(1, 3).map((i) => i.title)).toEqual(['B name', 'C name']);
    });
  });
});
