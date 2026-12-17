import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { init } from 'es-module-lexer';
import { EXAMPLE_CONFIG, writeExampleData } from '../scripts/generate-example-data.mjs';
import { assertNoImports, flatten, packagePage, readData, REPORTS, writeReports } from '../scripts/package-reports.mjs';
import { inject, PLACEHOLDER } from '../scripts/inject.mjs';
import { buildStudyDocument } from '../scripts/study-document.mjs';
import { checkStudyView, readStudyView } from '../scripts/study-view.mjs';
import { PortfolioStore } from '../src/data/store.js';
import { buildPortfolioDocument } from '../scripts/portfolio-document.mjs';
import { readPortfolioDocument, readStudyDocument } from '../src/react/document.js';

let dir;
let data;

beforeAll(async () => {
  await init;
  dir = mkdtempSync(join(tmpdir(), 'gsm-dash-reports-'));
  writeExampleData(dir);
  const parsed = new Map();
  const read = (path) => {
    if (!parsed.has(path)) parsed.set(path, JSON.parse(readFileSync(join(dir, path), 'utf8')));
    return parsed.get(path);
  };
  const { panels, breakdowns } = read('study-view.json');
  data = { manifest: read('portfolio.json'), summary: read('summary.json'), read, panels, breakdowns };
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const schema = (name) => JSON.parse(readFileSync(new URL(`../schemas/${name}.schema.json`, import.meta.url), 'utf8'));
function schemaValidator() {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addSchema(schema('study-snapshot'));
  ajv.addSchema(schema('portfolio'));
  return ajv.compile(schema('study-document'));
}
function portfolioValidator() {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addSchema(schema('portfolio'));
  ajv.addSchema(schema('portfolio-summary'));
  return ajv.compile(schema('portfolio-document'));
}

describe('the dashboard title (#24)', () => {
  const titled = () => {
    const { StudyID } = data.manifest.studies[0];
    return [
      ['study', schemaValidator(), (title) => buildStudyDocument({ ...data, title }, StudyID)],
      ['portfolio', portfolioValidator(), (title) => buildPortfolioDocument({ ...data, title })],
    ];
  };

  it('24.02: both documents carry the render step\'s title when it gives one, and none otherwise (#24)', () => {
    for (const [what, validate, build] of titled()) {
      expect(build(undefined), what).not.toHaveProperty('title');
      const doc = build('CtQ Dashboard');
      expect(doc.title, what).toBe('CtQ Dashboard');
      expect(validate(doc), `${what}: ${JSON.stringify(validate.errors?.slice(0, 3))}`).toBe(true);
    }
  });

  it('24.03: both schemas accept a title of 1 to 60 characters that isn\'t blank, and refuse any other value (#24)', () => {
    for (const [what, validate, build] of titled()) {
      const doc = build(undefined);
      for (const title of ['x', 'CtQ Dashboard', 'a'.repeat(60)]) expect(validate({ ...doc, title }), `${what}: ${title}`).toBe(true);
      for (const title of ['', '   ', 'a'.repeat(61), 3, null, ['CtQ']]) expect(validate({ ...doc, title }), `${what}: ${JSON.stringify(title)}`).toBe(false);
    }
  });
});

describe('the dashboard logo (#901)', () => {
  const PREFIX = 'data:image/png;base64,';
  /** A PNG's signature, which the schema asks for, filled out to a length. */
  const START = `${PREFIX}iVBORw0KGgoA`;
  const base64 = (/** @type {number[]} */ ...bytes) => PREFIX + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...bytes]).toString('base64');
  const src = (length) => START + 'A'.repeat(length - START.length);
  const good = { src: src(1002), alt: 'Example logo' };
  const built = () => {
    const { StudyID } = data.manifest.studies[0];
    return [
      ['study', schemaValidator(), readStudyDocument, (logo) => buildStudyDocument({ ...data, logo }, StudyID)],
      ['portfolio', portfolioValidator(), readPortfolioDocument, (logo) => buildPortfolioDocument({ ...data, logo })],
    ];
  };

  it('901.02: both documents carry the render step\'s logo when it gives one, and the example data gives none (#901)', () => {
    for (const [what, validate, , build] of built()) {
      expect(build(undefined), what).not.toHaveProperty('logo');
      expect(build(good).logo, what).toEqual(good);
      expect(validate(build(good)), `${what}: ${JSON.stringify(validate.errors?.slice(0, 3))}`).toBe(true);
    }
  });

  it('901.04: both schemas take a logo of exactly a base64 PNG data URL of at most 200,000 characters and an alternative text of 1 to 60 that isn\'t blank (#901)', () => {
    const taken = {
      'a logo': good,
      'base64 with one padding character': { ...good, src: `${START}AAA=` },
      'base64 with two': { ...good, src: `${START}AA==` },
      'a signature alone': { ...good, src: base64() },
      ...Object.fromEntries([0x00, 0x40, 0x80, 0xff].map((byte) => [`a signature, then byte ${byte}`, { ...good, src: base64(byte, byte, byte) }])),
      // Base64 comes in fours after a prefix of 22, so 199,998 is the longest address within the limit.
      'the longest address': { ...good, src: src(199_998) },
      'a 60-character text': { ...good, alt: 'a'.repeat(60) },
    };
    const refused = {
      'an address just over the limit': { ...good, src: src(200_002) },
      'a web address': { ...good, src: 'https://example.org/logo.png' },
      'a relative path': { ...good, src: 'logo.png' },
      'another image format': { ...good, src: good.src.replace('image/png', 'image/svg+xml') },
      'base64 of plain text': { ...good, src: `${PREFIX}SGVsbG8=` },
      'a signature cut short': { ...good, src: `${PREFIX}iVBORw0KGg==` },
      'a signature with its last byte wrong': { ...good, src: `${PREFIX}iVBORw0KGgsA` },
      'base64 of impossible length': { ...good, src: `${good.src}A` },
      'a character base64 doesn\'t have': { ...good, src: `${good.src}AA!A` },
      'a line break': { ...good, src: `${good.src}\n` },
      'no src': { alt: good.alt },
      'no alt': { src: good.src },
      'another property': { ...good, href: 'https://example.org' },
      'an empty text': { ...good, alt: '' },
      'a blank text': { ...good, alt: '   ' },
      'a 61-character text': { ...good, alt: 'a'.repeat(61) },
      'a text that is a number': { ...good, alt: 3 },
      'an src that is a list': { ...good, src: [good.src] },
      'only an address': good.src,
      'null': null,
      'a list': [good],
      'an empty object': {},
    };
    for (const [what, validate, read, build] of built()) {
      const doc = build(undefined);
      for (const [logo, value] of Object.entries(taken)) {
        expect(validate({ ...doc, logo: value }), `${what}: ${logo}`).toBe(true);
        expect(read(JSON.stringify({ ...doc, logo: value })).ok, `${what}, as the report reads it: ${logo}`).toBe(true);
      }
      for (const [logo, value] of Object.entries(refused)) {
        expect(validate({ ...doc, logo: value }), `${what}: ${logo}`).toBe(false);
        expect(read(JSON.stringify({ ...doc, logo: value })), `${what}, as the report reads it: ${logo}`).toMatchObject({ ok: false, errors: expect.arrayContaining([expect.stringContaining('/logo')]) });
      }
    }
  });
});

describe('the study document', () => {
  it('13.02: each study report carries the manifest\'s report base, so its links resolve against the configured base (#13)', () => {
    const validate = schemaValidator();
    const { StudyID } = data.manifest.studies[0];
    expect(buildStudyDocument(data, StudyID)).not.toHaveProperty('reportBase');
    const doc = buildStudyDocument({ ...data, manifest: { ...data.manifest, reportBase: '../reports/' } }, StudyID);
    expect(doc.reportBase).toBe('../reports/');
    expect(validate(doc), JSON.stringify(validate.errors?.slice(0, 3))).toBe(true);
    expect(validate({ ...doc, reportBase: 3 })).toBe(false);
  });

  it("holds the catalog, the study's manifest entry and exactly its snapshot files, and passes its schema", () => {
    const validate = schemaValidator();
    for (const study of data.manifest.studies) {
      const doc = buildStudyDocument(data, study.StudyID);
      expect(validate(doc), JSON.stringify(validate.errors?.slice(0, 3))).toBe(true);
      expect(doc.metrics).toEqual(data.manifest.metrics);
      expect(doc.study).toEqual({ StudyID: study.StudyID, params: study.params, snapshots: study.snapshots });
      expect(doc.snapshots).toEqual(study.snapshots.map((d) => data.read(study.files[d])));
    }
  });

  it('35.03: the study document carries no portfolio comparison, and the schema and the page refuse one that does (#35)', () => {
    const validate = schemaValidator();
    const doc = buildStudyDocument(data, data.manifest.studies[0].StudyID);
    expect(doc).not.toHaveProperty('comparison');
    const old = { ...doc, comparison: [{ SnapshotDate: doc.study.snapshots[0], MetricID: doc.metrics[0].MetricID, Numerator: 1, Denominator: 2 }] };
    expect(validate(old)).toBe(false);
    expect(readStudyDocument(JSON.stringify(old))).toMatchObject({ ok: false, errors: ['/ must NOT have additional properties'] });
  });

  it('the schema rejects unknown fields and bad snapshot rows', () => {
    const validate = schemaValidator();
    const doc = buildStudyDocument(data, data.manifest.studies[0].StudyID);
    const rejected = {
      'an unknown top-level field': (d) => (d.note = 'x'),
      'a manifest file list on the study': (d) => (d.study.files = {}),
      'a snapshot numerator as text': (d) => (d.snapshots[0].results[0].Numerator = '5'),
      'a metric without an ID': (d) => delete d.metrics[0].MetricID,
    };
    for (const [what, change] of Object.entries(rejected)) {
      const copy = structuredClone(doc);
      change(copy);
      expect(validate(copy), what).toBe(false);
    }
  });
});

describe('the portfolio document', () => {
  it("holds the catalog, each study's manifest entry without its file list, and the summary, and passes its schema", () => {
    const validate = portfolioValidator();
    const doc = buildPortfolioDocument(data);
    expect(validate(doc), JSON.stringify(validate.errors?.slice(0, 3))).toBe(true);
    expect(doc.metrics).toEqual(data.manifest.metrics);
    expect(doc.studies).toEqual(data.manifest.studies.map(({ StudyID, params, snapshots }) => ({ StudyID, params, snapshots })));
    expect(doc.summary).toEqual(data.summary);
    expect(doc).not.toHaveProperty('reportBase');
    expect(buildPortfolioDocument({ ...data, manifest: { ...data.manifest, reportBase: '../reports/' } }).reportBase).toBe('../reports/');
  });

  it("15.01: the portfolio document is built without reading any study's file, and is byte-identical when those files change (#15)", () => {
    let reads = 0;
    const counting = { ...data, read: (path) => (reads++, data.read(path)) };
    const before = JSON.stringify(buildPortfolioDocument(counting));
    const edited = {
      ...data,
      read: (path) => {
        reads++;
        const snap = structuredClone(data.read(path));
        for (const r of snap.results) r.Numerator += 1;
        return snap;
      },
    };
    expect(JSON.stringify(buildPortfolioDocument(edited))).toBe(before);
    expect(reads, 'study files read').toBe(0);
    const { Numerator } = data.read(data.manifest.studies[0].files[data.manifest.studies[0].snapshots[0]]).results[0];
    expect(edited.read(data.manifest.studies[0].files[data.manifest.studies[0].snapshots[0]]).results[0].Numerator, 'the edit changes the files').toBe(Numerator + 1);
  });

  it('the schema rejects stored rates, unknown fields, file lists and snapshot rows', () => {
    const validate = portfolioValidator();
    const doc = buildPortfolioDocument(data);
    const rejected = {
      'an unknown top-level field': (d) => (d.note = 'x'),
      'a stored rate in the summary': (d) => (d.summary.counts[0].Rate = 0.5),
      'a summary numerator as text': (d) => (d.summary.counts[0].Numerator = '5'),
      'no summary': (d) => delete d.summary,
      'no studies': (d) => (d.studies = []),
      'a manifest file list on a study': (d) => (d.studies[0].files = {}),
      'snapshot rows': (d) => (d.snapshots = []),
      'a metric without an ID': (d) => delete d.metrics[0].MetricID,
    };
    for (const [what, change] of Object.entries(rejected)) {
      const copy = structuredClone(doc);
      change(copy);
      expect(validate(copy), what).toBe(false);
    }
  });

  it('16.01: the portfolio document carries the configuration as given and passes its schema, and carries none when none is given (#16)', () => {
    const config = { groupBy: 'phase', view: 'custom', show: ['den', 'trend'], metrics: ['Analysis_kri0003'] };
    const doc = buildPortfolioDocument({ ...data, config });
    expect(doc.config).toEqual(config);
    expect(portfolioValidator()(doc)).toBe(true);
    expect(buildPortfolioDocument(data)).not.toHaveProperty('config');
  });

  it('16.07: a note is carried as written, and one that isn\'t text is refused when the portfolio document is built, naming the key and the value (#16)', () => {
    const note = 'Only <b>these</b> studies & no others';
    expect(buildPortfolioDocument({ ...data, config: { note } }).config).toEqual({ note });
    expect(buildPortfolioDocument({ ...data, config: { note: '' } }).config).toEqual({ note: '' });
    for (const value of [3, ['a'], null, { text: 'a' }, true]) {
      let message = '';
      try {
        buildPortfolioDocument({ ...data, config: { note: value } });
      } catch (e) {
        message = /** @type {Error} */ (e).message;
      }
      expect(message, JSON.stringify(value)).toContain(`config.note: ${JSON.stringify(value)} is not text`);
    }
  });

  it('16.02: a configuration with an unknown key, a value outside the Controls panel\'s choices, or a MetricID with no portfolio column is refused when the portfolio document is built, naming the key, the value and the allowed values (#16)', () => {
    const { metrics } = data.manifest;
    const eligible = metrics.filter((m) => m.Active !== false && m.GroupLevel === 'Site').map((m) => m.MetricID);
    const inactive = metrics.find((m) => m.Active === false && m.GroupLevel === 'Site')?.MetricID;
    const studyLevel = metrics.find((m) => m.Active !== false && m.GroupLevel === 'Study')?.MetricID;
    expect([inactive, studyLevel].every(Boolean), 'the catalog has an inactive and a study-level metric').toBe(true);
    const settings = ['groupBy', 'show', 'metrics', 'exclude', 'columns', 'view', 'groups', 'note', 'strip', 'controls'];
    const groupBy = ['none', 'therapeutic_area', 'protocol_indication', 'phase', 'status', 'product'];
    const show = ['num', 'den', 'rate', 'trend'];
    const refused = [
      [{ colour: 'red' }, 'colour', 'red', settings],
      [{ groupBy: 'site' }, 'groupBy', 'site', groupBy],
      [{ groupBy: ['phase'] }, 'groupBy', ['phase'], groupBy],
      [{ show: ['num', 'flag'] }, 'show', 'flag', show],
      [{ show: 'num' }, 'show', 'num', show],
      [{ metrics: ['Analysis_nope'] }, 'metrics', 'Analysis_nope', eligible],
      [{ metrics: [inactive] }, 'metrics', inactive, eligible],
      [{ metrics: [studyLevel] }, 'metrics', studyLevel, eligible],
      [{ exclude: ['Analysis_nope'] }, 'exclude', 'Analysis_nope', eligible],
      [{ exclude: [inactive] }, 'exclude', inactive, eligible],
      [{ exclude: eligible[0] }, 'exclude', eligible[0], eligible],
      [{ columns: ['name', 'site'] }, 'columns', 'site', ['name', 'enroll', 'status']],
      [{ columns: 'name' }, 'columns', 'name', ['name', 'enroll', 'status']],
      [{ view: 'mixed' }, 'view', 'mixed', ['compact', 'detailed', 'custom']],
      [{ view: 'overview' }, 'view', 'overview', ['compact', 'detailed', 'custom']],
      [{ view: 'details' }, 'view', 'details', ['compact', 'detailed', 'custom']],
      [{ density: 'roomy' }, 'density', 'roomy', settings],
    ];
    for (const [config, key, value, allowed] of refused) {
      let message = '';
      try {
        buildPortfolioDocument({ ...data, config });
      } catch (e) {
        message = e.message;
      }
      const line = message.split('\n').find((l) => l.includes(`config.${key}:`));
      expect(line, JSON.stringify(config)).toBeDefined();
      expect(line, 'names the value').toContain(JSON.stringify(value));
      expect(line?.split('allowed: ')[1]?.split(', ').sort(), 'names the allowed values').toEqual([...allowed].sort());
    }
    expect(() => buildPortfolioDocument({ ...data, config: { groupBy: 'phase', view: 'custom', show, metrics: eligible } })).not.toThrow();
  });

  it('62.07: a configuration that sets heatmap is refused, naming the key, whatever its value (#62)', () => {
    for (const heatmap of ['none', 'rate']) {
      expect(() => buildPortfolioDocument({ ...data, config: { heatmap } }), heatmap).toThrow(`config.heatmap: "${heatmap}" is under a key that is not a setting`);
    }
  });

  it('16.02: a `groups` configuration that isn\'t a list of { name, metrics, hidden }, repeats a name, uses the reserved name Other, lists a metric twice or names an ineligible MetricID is refused, naming the place and the value (#16)', () => {
    const { metrics } = data.manifest;
    const eligible = metrics.filter((m) => m.Active !== false && m.GroupLevel === 'Site').map((m) => m.MetricID);
    const inactive = metrics.find((m) => m.Active === false && m.GroupLevel === 'Site')?.MetricID;
    const studyLevel = metrics.find((m) => m.Active !== false && m.GroupLevel === 'Study')?.MetricID;
    const [a, b] = eligible;
    const refused = [
      [{ name: 'A', metrics: [a] }, 'config.groups:', '{"name":"A","metrics":'],
      [['A'], 'config.groups[0]:', '"A"'],
      [[{ name: 'A', metrics: [a], colour: 'red' }], 'config.groups[0].colour:', '"red"'],
      [[{ name: ' ', metrics: [a] }], 'config.groups[0].name:', '" "'],
      [[{ name: 'A', metrics: [a] }, { name: 'A', metrics: [b] }], 'config.groups[1].name:', '"A"'],
      [[{ name: 'A', metrics: [a] }, { name: 'B', metrics: [a] }], 'config.groups[1].metrics:', JSON.stringify(a)],
      [[{ name: 'A', metrics: 'all' }], 'config.groups[0].metrics:', '"all"'],
      [[{ name: 'A', metrics: ['Analysis_nope'] }], 'config.groups[0].metrics:', '"Analysis_nope"'],
      [[{ name: 'A', metrics: [inactive] }], 'config.groups[0].metrics:', JSON.stringify(inactive)],
      [[{ name: 'A', metrics: [studyLevel] }], 'config.groups[0].metrics:', JSON.stringify(studyLevel)],
      [[{ name: 'A', metrics: [a], hidden: 'yes' }], 'config.groups[0].hidden:', '"yes"'],
      [[{ name: 'Other', metrics: [a] }], 'config.groups[0].name:', '"Other"'],
    ];
    for (const [groups, place, value] of refused) {
      let message = '';
      try {
        buildPortfolioDocument({ ...data, config: { groups } });
      } catch (e) {
        message = e.message;
      }
      const line = message.split('\n').find((l) => l.includes(place));
      expect(line, JSON.stringify(groups)).toBeDefined();
      expect(line, 'names the value').toContain(value);
    }
    expect(() => buildPortfolioDocument({ ...data, config: { groups: [{ name: 'A', metrics: [a], hidden: true }, { name: 'B', metrics: [b] }] } })).not.toThrow();
  });

  it('every study report\'s document carries the example study view\'s panels and breakdowns, and passes its schema', () => {
    const view = readStudyView();
    const written = readData(dir);
    expect(written.view, 'study-view.json in the example data').toStrictEqual(view);
    const validate = schemaValidator();
    const docs = REPORTS.find((r) => r.template === 'study.html').reports(written);
    expect(docs).toHaveLength(data.manifest.studies.length);
    for (const [file, doc] of docs) {
      expect(doc.panels, file).toStrictEqual(view.panels);
      expect(doc.breakdowns, file).toStrictEqual(view.breakdowns);
      expect(validate(doc), file).toBe(true);
    }
  });

  it('refuses data without a whole study view before it replaces any reports, and reads a study-view.json only with both blocks', () => {
    const { view, ...written } = readData(dir);
    const out = mkdtempSync(join(tmpdir(), 'gsm-dash-out-'));
    const other = mkdtempSync(join(tmpdir(), 'gsm-dash-data-'));
    const template = `<html><script type="application/json" id="gsm-data">${PLACEHOLDER}</script></html>`;
    try {
      writeFileSync(join(out, 'earlier.html'), 'earlier');
      expect(() => writeReports(out, written, () => template), 'no study view').toThrow(/no study-view\.json/);
      expect(() => writeReports(out, { ...written, view: /** @type {any} */ ({ panels: view.panels }) }, () => template), 'no breakdowns').toThrow(/panels and breakdowns/);
      expect(readFileSync(join(out, 'earlier.html'), 'utf8'), 'the earlier reports stay').toBe('earlier');
      expect(writeReports(out, readData(dir), () => template)).toBe(data.manifest.studies.length + 1);
      expect(existsSync(join(out, 'earlier.html')), 'replaced once every document is built').toBe(false);

      for (const file of ['portfolio.json', 'summary.json']) writeFileSync(join(other, file), readFileSync(join(dir, file)));
      for (const [what, bad, error] of [['panels as a map', { panels: {}, breakdowns: {} }, /`panels` must be a list/], ['no breakdowns', { panels: [] }, /`breakdowns` must be a map/], ['another key', { panels: [], breakdowns: {}, cards: [] }, /unknown keys cards/]]) {
        writeFileSync(join(other, 'study-view.json'), JSON.stringify(bad));
        expect(() => readData(other), what).toThrow(error);
      }
    } finally {
      rmSync(out, { recursive: true, force: true });
      rmSync(other, { recursive: true, force: true });
    }
  });

  it('a study view\'s other keys reach no study document', () => {
    const written = readData(dir);
    const view = { ...written.view, title: 'Elsewhere', manifest: { ...written.manifest, metrics: [] }, schemaVersion: '0.0.0' };
    const docs = REPORTS.find((r) => r.template === 'study.html').reports({ ...written, view });
    expect(docs.map(([file]) => file)).toEqual(written.manifest.studies.map((s) => `${s.StudyID}.html`));
    for (const [file, doc] of docs) {
      expect(doc, file).not.toHaveProperty('title');
      expect(doc.metrics, file).toEqual(written.manifest.metrics);
      expect(doc.schemaVersion, file).not.toBe('0.0.0');
      expect(Object.keys(doc), file).toEqual(Object.keys(buildStudyDocument(data, written.manifest.studies[0].StudyID)));
    }
  });

  it('16.01: the portfolio report\'s document is written with the configuration from config.json in the data folder, and without one when there is none (#16)', () => {
    expect(readData(dir).config, 'the example data\'s own').toEqual(EXAMPLE_CONFIG);
    const withConfig = mkdtempSync(join(tmpdir(), 'gsm-dash-config-'));
    try {
      for (const file of ['portfolio.json', 'summary.json']) writeFileSync(join(withConfig, file), readFileSync(join(dir, file)));
      expect(readData(withConfig).config, 'none').toBeUndefined();
      writeFileSync(join(withConfig, 'config.json'), JSON.stringify({ view: 'custom' }));
      const [[, doc]] = REPORTS.find((r) => r.template === 'portfolio.html').reports(readData(withConfig));
      expect(doc.config).toEqual({ view: 'custom' });
    } finally {
      rmSync(withConfig, { recursive: true, force: true });
    }
  });
});

describe('reading the injected portfolio document in the page', () => {
  const doc = () => structuredClone(buildPortfolioDocument(data));

  it('accepts a generated document', () => {
    expect(readPortfolioDocument(JSON.stringify(doc())).ok).toBe(true);
  });

  it('refuses text that is not JSON, and what the schema rejects, as the schema does', () => {
    for (const text of ['{"studies": ', PLACEHOLDER, '', null]) {
      expect(readPortfolioDocument(text)).toMatchObject({ ok: false, errors: [expect.stringMatching(/not JSON/)] });
    }
    const validate = portfolioValidator();
    for (const change of [(d) => (d.note = 'x'), (d) => (d.summary.counts[0].Rate = 0.5), (d) => (d.studies[0].files = {})]) {
      const d = doc();
      change(d);
      expect(validate(d)).toBe(false);
      const result = readPortfolioDocument(JSON.stringify(d));
      expect(result.ok).toBe(false);
      expect(!result.ok && result.errors.length).toBeGreaterThan(0);
    }
  });

  it('refuses a summary that describes other studies or snapshots than the document lists', () => {
    const extra = doc();
    extra.studies.push({ ...extra.studies[0], StudyID: 'ELSEWHERE' });
    expect(readPortfolioDocument(JSON.stringify(extra))).toMatchObject({ ok: false, errors: [expect.stringMatching(/^\/summary: .*ELSEWHERE/)] });
    const date = doc();
    date.summary.counts[0].SnapshotDate = '1999-01-01';
    expect(readPortfolioDocument(JSON.stringify(date))).toMatchObject({ ok: false, errors: [expect.stringMatching(/^\/summary: .*1999-01-01/)] });
    const dates = doc();
    dates.studies[0].snapshots = dates.studies[0].snapshots.slice(1);
    expect(readPortfolioDocument(JSON.stringify(dates))).toMatchObject({ ok: false, errors: [expect.stringMatching(/^\/summary: .*different snapshots/)] });
  });
});

describe('reading the injected document in the page', () => {
  const doc = () => structuredClone(buildStudyDocument(data, data.manifest.studies[0].StudyID));

  it('accepts a generated document', () => {
    const result = readStudyDocument(JSON.stringify(doc()));
    expect(result.ok).toBe(true);
  });

  it('refuses text that is not JSON, including a template nothing was injected into', () => {
    for (const text of ['{"study": ', PLACEHOLDER, '', null]) {
      const result = readStudyDocument(text);
      expect(result.ok, String(text)).toBe(false);
      expect(!result.ok && result.errors[0]).toMatch(/not JSON/);
    }
  });

  it('refuses what the schema rejects, as the schema does', () => {
    const validate = schemaValidator();
    for (const change of [(d) => (d.note = 'x'), (d) => (d.snapshots[0].results[0].Numerator = '5')]) {
      const d = doc();
      change(d);
      expect(validate(d)).toBe(false);
      const result = readStudyDocument(JSON.stringify(d));
      expect(result.ok).toBe(false);
      expect(!result.ok && result.errors.length).toBeGreaterThan(0);
    }
  });

  it('52.07: a document carries its own panels and breakdowns, which the builder passes through and the page accepts, a reserved widget type, a summary table, a breakdown without a title and an entry keyed by MetricID included; the builder refuses to write a document without either (#52)', () => {
    const panels = [
      { id: 'one', title: 'One', layout: 'wide', metrics: [{ metric: 'kri0014', label: 'IE', widgets: [{ type: 'flag-status' }, { type: 'distribution', id: 'status', title: 'Status', section: 'Denominator:drv_eligibility_status', exclude: ['Eligible'], bar: true }] }] },
      { id: 'two', title: 'Two', metrics: [{ metric: 'nope', widgets: [{ type: 'time-series', id: 'trend' }, { type: 'table', id: 'summary', title: 'Summary', rows: { section: 'Numerator:x', title: 'Window', categories: ['a', 'b'], labels: ['A', 'B'] }, columns: [{ label: 'All' }, { label: 'Some', total: { section: 'Numerator:y', category: 'Y' }, byRow: 'Numerator:z' }] }, { type: 'distribution', id: 'untitled', section: 'Numerator:x' }] }] },
    ];
    const breakdowns = { Analysis_kri0014: { sections: { 'Denominator:drv_eligibility_status': { title: 'Status', of: 'enrolled' } } }, nope: { statusVariables: [], sections: { 'Numerator:x': {} } } };
    const id = data.manifest.studies[0].StudyID;
    const built = buildStudyDocument({ ...data, panels, breakdowns }, id);
    expect(built.panels).toEqual(panels);
    expect(built.breakdowns).toEqual(breakdowns);
    const result = readStudyDocument(JSON.stringify(built));
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.doc.panels).toEqual(panels);
    expect(result.ok && result.doc.breakdowns).toEqual(breakdowns);
    for (const missing of ['panels', 'breakdowns']) expect(() => buildStudyDocument({ ...data, [missing]: undefined }, id), missing).toThrow(/panels and breakdowns/);
  });

  it('52.08: refuses a document without panels or without breakdowns (#52)', () => {
    const validate = schemaValidator();
    for (const missing of ['panels', 'breakdowns']) {
      const d = doc();
      delete d[missing];
      expect(validate(d), missing).toBe(false);
      const result = readStudyDocument(JSON.stringify(d));
      expect(!result.ok && result.errors.some((e) => e.includes(`required property '${missing}'`)), missing).toBe(true);
    }
  });

  it('52.08: refuses panels that are not in the configuration\'s shape (#52)', () => {
    const validate = schemaValidator();
    const widget = { type: 'distribution', id: 'status', title: 'Status', section: 'Denominator:drv_eligibility_status' };
    const panel = (more = {}, metric = {}, w = widget) => [{ id: 'one', title: 'One', metrics: [{ metric: 'kri0014', widgets: [w], ...metric }], ...more }];
    const bad = {
      'not a list': { id: 'one' },
      'an empty list': [],
      'a panel without a title': [{ id: 'one', metrics: [{ metric: 'kri0014', widgets: [widget] }] }],
      'a panel without metrics': [{ id: 'one', title: 'One', metrics: [] }],
      'an unknown layout': panel({ layout: 'bars' }),
      'an unknown panel field': panel({ charts: true }),
      'a metric without widgets': panel({}, { widgets: [] }),
      'an unknown metric field': panel({}, { hidden: true }),
      'an unknown widget type': panel({}, {}, { type: 'pie', id: 'x' }),
      'a breakdown without a section': panel({}, {}, { type: 'distribution', id: 'status', title: 'Status' }),
      'a section that names no source': panel({}, {}, { ...widget, section: 'drv_eligibility_status' }),
      'a flag-status widget with options': panel({}, {}, { type: 'flag-status', id: 'x' }),
      'a breakdown without an id': panel({}, {}, { type: 'distribution', title: 'Status', section: 'Denominator:drv_eligibility_status' }),
      'a reserved widget with another field': panel({}, {}, { type: 'time-series', id: 'trend', metric: 'kri0014' }),
      'a reserved widget without an id': panel({}, {}, { type: 'time-series' }),
      'a table without columns': panel({}, {}, { type: 'table', id: 't', rows: { section: 'Numerator:x', categories: ['a'] } }),
      'a table with no columns': panel({}, {}, { type: 'table', id: 't', rows: { section: 'Numerator:x', categories: ['a'] }, columns: [] }),
      'a table without row categories': panel({}, {}, { type: 'table', id: 't', rows: { section: 'Numerator:x', categories: [] }, columns: [{ label: 'All' }] }),
      'a table total without its category': panel({}, {}, { type: 'table', id: 't', rows: { section: 'Numerator:x', categories: ['a'] }, columns: [{ label: 'Some', total: { section: 'Numerator:y' } }] }),
      'a table byRow that names no source': panel({}, {}, { type: 'table', id: 't', rows: { section: 'Numerator:x', categories: ['a'] }, columns: [{ label: 'Some', byRow: 'z' }] }),
      'a table column with another field': panel({}, {}, { type: 'table', id: 't', rows: { section: 'Numerator:x', categories: ['a'] }, columns: [{ label: 'All', colour: 'red' }] }),
      'a blank id': panel({ id: ' ' }),
      'a hidden that is not a boolean': panel({}, {}, { ...widget, hidden: 'false' }),
    };
    for (const [what, panels] of Object.entries(bad)) {
      const d = { ...doc(), panels };
      expect(validate(d), what).toBe(false);
      const result = readStudyDocument(JSON.stringify(d));
      expect(result.ok, what).toBe(false);
      expect(!result.ok && result.errors.some((e) => e.startsWith('/panels')), what).toBe(true);
    }
  });

  it('52.08: refuses breakdown options that are not in the configuration\'s shape (#52)', () => {
    const validate = schemaValidator();
    const metric = (more = {}, section = {}) => ({ kri0014: { sections: { 'Denominator:drv_eligibility_status': { title: 'Status', ...section } }, ...more } });
    const bad = {
      'not an object': [],
      'a metric without sections': { kri0014: { statusVariables: [] } },
      'a blank metric key': { ' ': { sections: {} } },
      'an unknown metric field': metric({ hidden: true }),
      'status variables that are not a list': metric({ statusVariables: 'drv_eligibility_status' }),
      'a colour that is not text': metric({ colours: { Eligible: 1 } }),
      'a top N of zero': metric({ topN: 0 }),
      'a section that names no source': { kri0014: { sections: { drv_eligibility_status: { title: 'Status' } } } },
      'an unknown section field': metric({}, { colour: 'red' }),
      'a fractional top N': metric({}, { topN: 2.5 }),
      'an unknown tie order': metric({}, { ties: 'random' }),
      'a label that is not text': metric({}, { labels: { Y: true } }),
      'a blank name that is blank': metric({}, { blank: ' ' }),
    };
    expect(validate({ ...doc(), breakdowns: metric({ statusVariables: ['drv_eligibility_status'], colours: { Eligible: '#888' }, topN: 3 }, { of: 'enrolled', topN: 2, ties: 'alphabetical', labels: { Y: 'Yes' }, blank: 'Unknown' }) }), 'every field').toBe(true);
    for (const [what, breakdowns] of Object.entries(bad)) {
      const d = { ...doc(), breakdowns };
      expect(validate(d), what).toBe(false);
      const result = readStudyDocument(JSON.stringify(d));
      expect(result.ok, what).toBe(false);
      expect(!result.ok && result.errors.some((e) => e.startsWith('/breakdowns')), what).toBe(true);
    }
  });

  it("refuses another study's snapshot, or snapshots that aren't the study's dates", () => {
    const other = doc();
    other.snapshots[0].StudyID = 'ELSEWHERE';
    expect(readStudyDocument(JSON.stringify(other))).toMatchObject({ ok: false, errors: [expect.stringMatching(/is for ELSEWHERE/)] });
    const missing = doc();
    missing.snapshots.pop();
    expect(readStudyDocument(JSON.stringify(missing))).toMatchObject({ ok: false, errors: [expect.stringMatching(/not the study's snapshot dates/)] });
  });
});

describe('injecting a document into a template', () => {
  const template = `<html><body><script type="application/json" id="gsm-data">${PLACEHOLDER}</script><script type="module">run()</script></body></html>`;

  it('copies the JSON text as is apart from <, which cannot close the script', () => {
    const text = JSON.stringify({ label: '</script><script>alert(1)</script>', replacement: "$& $' $1", n: 1.5 }, null, 1);
    const html = inject(template, text);
    expect(html.match(/<\/script>/g)).toHaveLength(2);
    const block = /id="gsm-data">([\s\S]*?)<\/script>/.exec(html)[1];
    expect(block).toBe(text.replace(/</g, '\\u003c'));
    expect(JSON.parse(block)).toEqual(JSON.parse(text));
  });

  it('refuses text that is not JSON and a template without exactly one placeholder', () => {
    expect(() => inject(template, '{')).toThrow();
    expect(() => inject('<html></html>', '{}')).toThrow(/no __GSM_DATA__ placeholder/);
    expect(() => inject(`${template}${PLACEHOLDER}`, '{}')).toThrow(/more than one/);
  });
});

describe('packaging a built page', () => {
  const chunks = { './app.js': 'console.log("app");export{a as default};', './lazy.js': 'export const x=1;' };
  const read = (rel) => chunks[rel];
  const makeDist = (entry, head = '') => {
    const dist = mkdtempSync(join(tmpdir(), 'gsm-dash-package-'));
    mkdirSync(join(dist, '_astro'));
    writeFileSync(join(dist, '_astro', 'app.css'), 'body{color:red}');
    writeFileSync(join(dist, 'page.html'), `<head>${head}</head><body><script id="gsm-data" type="application/json">${PLACEHOLDER}</script><script type="module" src="/_astro/entry.js"></script></body>`);
    writeFileSync(join(dist, '_astro', 'entry.js'), entry);
    for (const [rel, body] of Object.entries(chunks)) writeFileSync(join(dist, '_astro', rel), body);
    return dist;
  };

  it('splices a side-effect facade into one module with nothing left to import', () => {
    const js = flatten('import"./app.js";', read);
    expect(js).toContain('console.log("app")');
    expect(() => assertNoImports(js, 'entry')).not.toThrow();
  });

  it('refuses code that still imports at runtime, statically or lazily', () => {
    expect(() => assertNoImports(flatten('import"./app.js";globalThis.later=()=>import("./lazy.js");', read), 'entry')).toThrow(/dynamic import\(\.\/lazy\.js\)/);
    expect(() => assertNoImports('import{x}from"./lazy.js";', 'entry')).toThrow(/import \.\/lazy\.js/);
    expect(() => assertNoImports('const u="./lazy.js";import(u);', 'entry')).toThrow(/non-literal/);
    expect(() => assertNoImports('console.log(import.meta.url);export{};', 'entry')).not.toThrow();
  });

  it('inlines the module script and stylesheets, leaving the placeholder', async () => {
    const { html, inlined } = await packagePage(makeDist('import"./app.js";', '<link rel="stylesheet" href="/_astro/app.css">'), 'page.html');
    expect(inlined).toEqual(['/_astro/entry.js', '/_astro/app.css']);
    expect(html).toContain('<script type="module">\n');
    expect(html).toContain('<style>\nbody{color:red}\n</style>');
    expect(html).not.toMatch(/src="|href="/);
    expect(html).toContain(PLACEHOLDER);
  });

  it('refuses a page whose code lazy-loads a chunk or that keeps a reference to another file', async () => {
    await expect(packagePage(makeDist('import"./app.js";globalThis.later=()=>import("./lazy.js");'), 'page.html')).rejects.toThrow(/lazy\.js/);
    await expect(packagePage(makeDist('import"./app.js";', '<link rel="modulepreload" href="./_astro/app.js">'), 'page.html')).rejects.toThrow(/survived inlining/);
    await expect(packagePage(makeDist('import"./app.js";', '<script src="./_astro/legacy.js"></script>'), 'page.html')).rejects.toThrow(/survived inlining/);
  });

  it('escapes </script inside inlined code', async () => {
    const { html } = await packagePage(makeDist('import"./app.js";const s="</script>";'), 'page.html');
    expect(html).toContain('<\\/script>');
  });
});

describe('the header buttons a configuration hides', () => {
  const PORTFOLIO = ['admin', 'config', 'filters', 'reset'];
  const STUDY = ['admin', 'config', 'reset'];
  const refusals = (at, buttons) => [
    [true, at, true, buttons],
    [['admin'], at, ['admin'], buttons],
    [{ export: false }, `${at}.export`, false, buttons],
    [{ Admin: false }, `${at}.Admin`, false, buttons],
    [{ admin: 'false' }, `${at}.admin`, 'false', ['false', 'true']],
    [{ reset: 0 }, `${at}.reset`, 0, ['false', 'true']],
    [{ config: null }, `${at}.config`, null, ['false', 'true']],
  ];
  const named = (line, value, allowed) => {
    expect(line, 'names the value').toContain(JSON.stringify(value));
    expect(line?.split('allowed: ')[1]?.split(', ').sort(), 'names the allowed values').toEqual(allowed);
  };

  it('66.01: a portfolio configuration\'s controls take true or false for filters, config, reset and admin, any of them, and anything else is refused when the document is built and when the report loads, naming the key, the value and the allowed values (#66)', () => {
    for (const controls of [{}, { filters: false }, { config: false, reset: true }, { filters: false, config: false, reset: false, admin: false }]) {
      expect(buildPortfolioDocument({ ...data, config: { controls } }).config, JSON.stringify(controls)).toEqual({ controls });
    }
    for (const [controls, key, value, allowed] of refusals('config.controls', PORTFOLIO)) {
      let message = '';
      try {
        buildPortfolioDocument({ ...data, config: { controls } });
      } catch (e) {
        message = e.message;
      }
      named(message.split('\n').find((l) => l.includes(`${key}:`)), value, allowed);
      const doc = { ...buildPortfolioDocument(data), config: { controls } };
      const loaded = readPortfolioDocument(JSON.stringify(doc));
      expect(loaded.ok, JSON.stringify(controls)).toBe(false);
      named(loaded.ok ? '' : loaded.errors.find((l) => l.includes(`${key}:`)), value, allowed);
    }
  });

  it('66.02: the portfolio shows each header button unless its configuration sets it false, and neither the address nor Reset changes which (#66)', () => {
    const open = (controls) => new PortfolioStore({ manifest: data.manifest, snapshots: [], summary: data.summary, config: controls && { controls } });
    expect(open(undefined).buttons).toEqual({ filters: true, config: true, reset: true, admin: true });
    expect(open({}).buttons).toEqual({ filters: true, config: true, reset: true, admin: true });
    const store = open({ filters: false, admin: false, reset: true });
    expect(store.buttons).toEqual({ filters: false, config: true, reset: true, admin: false });
    expect(store.programParams().toString(), 'the address carries nothing for them').toBe('');
    store.applyProgramParams(new URLSearchParams('controls=all&admin=shown&filters=shown'));
    store.reset();
    expect(store.buttons).toEqual({ filters: false, config: true, reset: true, admin: false });
  });

  it('66.03: a study view\'s controls take true or false for config, reset and admin and pass into every study document; anything else is refused by packaging, naming the file, the key, the value and the allowed values, and by the document\'s schema and the page as the report loads (#66)', () => {
    const view = readStudyView();
    expect(checkStudyView(view, 'v.yaml')).not.toHaveProperty('controls');
    const { StudyID } = data.manifest.studies[0];
    expect(buildStudyDocument(data, StudyID)).not.toHaveProperty('controls');
    const validate = schemaValidator();
    for (const controls of [{}, { config: false }, { config: false, reset: false, admin: false }]) {
      expect(checkStudyView({ ...view, controls }, 'v.yaml').controls, JSON.stringify(controls)).toEqual(controls);
      const doc = buildStudyDocument({ ...data, controls }, StudyID);
      expect(doc.controls).toEqual(controls);
      expect(validate(doc), JSON.stringify(validate.errors?.slice(0, 3))).toBe(true);
      expect(readStudyDocument(JSON.stringify(doc)).ok).toBe(true);
    }
    for (const [controls, key, value, allowed] of refusals('controls', STUDY)) {
      let message = '';
      try {
        checkStudyView({ ...view, controls }, 'v.yaml');
      } catch (e) {
        message = e.message;
      }
      expect(message, JSON.stringify(controls)).toMatch(/^v\.yaml: /);
      named(message.split('\n').find((l) => l.includes(`${key}:`)), value, allowed);
      const doc = { ...buildStudyDocument(data, StudyID), controls };
      expect(validate(doc), JSON.stringify(controls)).toBe(false);
      expect(readStudyDocument(JSON.stringify(doc)).ok, JSON.stringify(controls)).toBe(false);
    }
    const packaged = mkdtempSync(join(tmpdir(), 'gsm-dash-controls-'));
    try {
      for (const file of ['portfolio.json', 'summary.json']) writeFileSync(join(packaged, file), readFileSync(join(dir, file)));
      writeFileSync(join(packaged, 'study-view.json'), JSON.stringify({ ...view, controls: { reset: false } }));
      const docs = REPORTS.find((r) => r.template === 'study.html').reports({ ...readData(packaged), read: data.read });
      expect(docs.map(([, doc]) => doc.controls), 'packaged from study-view.json').toEqual(docs.map(() => ({ reset: false })));
    } finally {
      rmSync(packaged, { recursive: true, force: true });
    }
    expect(() => checkStudyView({ ...view, controls: { filters: false } }, 'v.yaml'), 'a study report has no Filters').toThrow('v.yaml: its controls are refused:\n  controls.filters: false is under a key that is not a header button; allowed: config, reset, admin');
  });
});
