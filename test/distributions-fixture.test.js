import { describe, it, expect } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { generatePortfolio, METRICS, writeExampleData } from '../scripts/generate-example-data.mjs';
import { DISTRIBUTION_SPECS } from '../scripts/example-distributions.mjs';
import { recount, rowKey } from './qual/distributions.js';

const { manifest, snapshots, records } = generatePortfolio();
const latest = manifest.studies.map((s) => snapshots.find((x) => x.StudyID === s.StudyID && x.SnapshotDate === s.snapshots.at(-1)));
const configured = new Map(DISTRIBUTION_SPECS.map((spec) => [`Analysis_${spec.id}`, spec]));
const at = (snap, row) => `${snap.StudyID}|${row.GroupID}|${row.MetricID}`;

function resultIndex() {
  const index = new Map();
  for (const snap of latest) for (const r of snap.results) if (r.GroupLevel === 'Site') index.set(at(snap, r), r);
  return index;
}

const perValue = (row) => configured.get(row.MetricID).variables.find((v) => v.Source === row.Source && v.Variable === row.Variable).perValue;

function totalsMatch(source, field) {
  const results = resultIndex();
  let checked = 0;
  for (const snap of latest) {
    for (const row of snap.distributions.filter((d) => d.Source === source && !perValue(d))) {
      expect(row.Total, `${at(snap, row)} ${row.Variable}`).toBe(results.get(at(snap, row))[field]);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(0);
}

function recountMatches(source) {
  let checked = 0;
  for (const snap of latest) {
    const bySite = Map.groupBy(snap.distributions.filter((d) => d.Source === source), (d) => `${snap.StudyID}|${snap.SnapshotDate}|${d.GroupID}|${d.MetricID}`);
    for (const [k, rows] of bySite) {
      const { spec, records: recs } = records.get(k);
      const expected = recount(recs, spec.variables);
      for (const row of rows) {
        const want = expected.get(rowKey(row));
        expect({ Count: row.Count, Participants: row.Participants, Total: row.Total }, `${k} ${row.Variable}=${row.Category}`).toEqual(want);
        expect(row.Percent ?? 0).toBeCloseTo(want.Total ? want.Count / want.Total : 0, 5);
        checked++;
      }
    }
  }
  expect(checked).toBeGreaterThan(0);
}

describe('simulated distributions for the metrics with breakdowns', () => {
  it('numerator Totals equal the metric Numerator at every site', () => totalsMatch('Numerator', 'Numerator'));

  it('numerator rows equal an independent recount of the simulated records', () => recountMatches('Numerator'));

  it('denominator Totals equal the metric Denominator at every site', () => totalsMatch('Denominator', 'Denominator'));

  it('denominator rows equal an independent recount of the simulated records', () => recountMatches('Denominator'));

  it('for single-value variables the category Counts sum to Total', () => {
    let checked = 0;
    for (const snap of latest) {
      const groups = Map.groupBy(snap.distributions, (d) => `${d.GroupID}|${d.MetricID}|${d.Source}|${d.Variable}`);
      for (const [k, rows] of groups) {
        const variable = configured.get(rows[0].MetricID).variables.find((v) => v.Variable === rows[0].Variable && v.Source === rows[0].Source);
        if (variable.multi && !variable.perValue) continue;
        expect(rows.reduce((a, r) => a + r.Count, 0), k).toBe(rows[0].Total);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('in each latest snapshot every site in results for a configured metric has distribution rows', () => {
    for (const snap of latest) {
      const covered = new Set(snap.distributions.map((d) => `${d.GroupID}|${d.MetricID}`));
      const sites = snap.results.filter((r) => r.GroupLevel === 'Site' && configured.has(r.MetricID));
      expect(sites.length).toBeGreaterThan(0);
      for (const r of sites) expect(covered.has(`${r.GroupID}|${r.MetricID}`), `${snap.StudyID} ${r.GroupID} ${r.MetricID}`).toBe(true);
    }
  });

  it('every generated file, read back from disk, validates against the contract schemas', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gsm-dash-data-'));
    try {
      writeExampleData(dir);
      const ajv = new Ajv({ allErrors: true, strict: false });
      addFormats(ajv);
      const schema = (name) => ajv.compile(JSON.parse(readFileSync(new URL(`../schemas/${name}`, import.meta.url))));
      const [validateSnapshot, validatePortfolio] = [schema('study-snapshot.schema.json'), schema('portfolio.schema.json')];
      const written = JSON.parse(readFileSync(join(dir, 'portfolio.json'), 'utf8'));
      expect(validatePortfolio(written), JSON.stringify(validatePortfolio.errors?.slice(0, 3))).toBe(true);

      const listed = written.studies.flatMap((s) => Object.values(s.files)).sort();
      const onDisk = readdirSync(join(dir, 'studies')).flatMap((study) => readdirSync(join(dir, 'studies', study)).map((f) => `studies/${study}/${f}`)).sort();
      expect(onDisk, 'files on disk are exactly the files the manifest lists').toEqual(listed);
      expect(listed.length).toBeGreaterThan(50);

      let withDistributions = 0;
      for (const rel of listed) {
        const snap = JSON.parse(readFileSync(join(dir, rel), 'utf8'));
        expect(validateSnapshot(snap), `${rel}: ${JSON.stringify(validateSnapshot.errors?.slice(0, 3))}`).toBe(true);
        if (snap.distributions?.length) withDistributions++;
      }
      expect(withDistributions, 'one latest snapshot per study carries distributions').toBe(written.studies.length);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('IP status\'s dosed statuses each equal their treatment disposition code\'s count at every site, and together the dosed metrics\' denominator (gsm.mapping\'s IP treatment status)', () => {
    const results = resultIndex();
    const code = { 'Premature treatment discontinuation': 'N', 'Potential premature treatment discontinuation': 'Potential No', 'Treatment complete per protocol': 'Y', 'Treatment ongoing': 'Not recorded' };
    const count = (rows, category) => rows.filter((r) => r.Category === category).reduce((a, r) => a + r.Count, 0);
    let checked = 0;
    for (const snap of latest) {
      for (const [site, rows] of Map.groupBy(snap.distributions, (d) => d.GroupID)) {
        const status = rows.filter((r) => r.MetricID === 'Analysis_kri0019');
        const disposition = rows.filter((r) => r.MetricID === 'Analysis_kri0007-2' && r.Variable === 'drv_drg_completion');
        const where = `${snap.StudyID} ${site}`;
        for (const [name, c] of Object.entries(code)) expect(count(status, name), `${where} ${name}`).toBe(count(disposition, c));
        const dosed = Object.keys(code).reduce((a, name) => a + count(status, name), 0);
        expect(dosed, where).toBe(results.get(`${snap.StudyID}|${site}|Analysis_kri0007-2`).Denominator);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
    const all = latest.flatMap((snap) => snap.distributions);
    for (const name of Object.keys(code)) expect(all.some((d) => d.MetricID === 'Analysis_kri0019' && d.Category === name && d.Count > 0), name).toBe(true);
  });

  it('IPNS counts IP status\'s confirmed and outside-window non-starters at every site, not those within the window, over all enrolled (gsm.kri\'s kri0019)', () => {
    const results = resultIndex();
    const sum = (/** @type {{ Count: number }[]} */ rows) => rows.reduce((a, r) => a + r.Count, 0);
    const counted = ['Confirmed IP non-starter', 'Potential IP non-starter - outside window'];
    let checked = 0;
    for (const snap of latest) {
      for (const [site, rows] of Map.groupBy(snap.distributions.filter((d) => d.MetricID === 'Analysis_kri0019'), (d) => d.GroupID)) {
        const result = results.get(`${snap.StudyID}|${site}|Analysis_kri0019`);
        expect([sum(rows.filter((r) => counted.includes(r.Category))), sum(rows)], `${snap.StudyID} ${site}`).toEqual([result.Numerator, result.Denominator]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
    const rows = latest.flatMap((s) => s.distributions);
    for (const category of [...counted, 'Potential IP non-starter - within window']) {
      expect(rows.some((d) => d.Category === category && d.Count > 0), category).toBe(true);
    }
  });

  it('the fixture covers multi-value variables, blanks sent as "Not recorded", and zero rows', () => {
    const rows = latest.flatMap((s) => s.distributions);
    expect(rows.some((r) => r.Category === 'Not recorded' && r.Count > 0)).toBe(true);
    expect(rows.some((r) => r.Category === null)).toBe(false);
    expect(rows.some((r) => r.Count === 0)).toBe(true);
    const sums = Map.groupBy(rows.filter((r) => r.Variable === 'drv_premature_discontinuation_reason'), (r) => `${r.StudyID}|${r.GroupID}`);
    expect([...sums.values()].some((g) => g.reduce((a, r) => a + r.Count, 0) > g[0].Total)).toBe(true);
  });

  it('I/E criteria have one row per criterion not met, so their Total counts criteria, at least the metric\'s ineligible participants', () => {
    const results = resultIndex();
    let wider = 0;
    for (const snap of latest) {
      for (const [site, rows] of Map.groupBy(snap.distributions.filter((d) => d.Variable === 'ietestcd'), (d) => d.GroupID)) {
        const ineligible = results.get(`${snap.StudyID}|${site}|Analysis_kri0014`).Numerator;
        expect(rows.reduce((a, r) => a + r.Count, 0), `${snap.StudyID} ${site}`).toBe(rows[0].Total);
        expect(rows[0].Total, `${snap.StudyID} ${site}`).toBeGreaterThanOrEqual(ineligible);
        if (rows[0].Total > ineligible) wider++;
      }
    }
    expect(wider).toBeGreaterThan(0);
  });

  it('every status variable uses exactly the production values, each populated', () => {
    // Copied from the production values (gsm.mapping#198, gsm.kri#396), not from the generator, so a dropped or renamed
    // category fails here.
    const AGREED = {
      'Analysis_kri0014|drv_eligibility_status': ['Eligible', 'Ineligible'],
      'Analysis_kri0019|ip_treatment_status': [
        'Potential IP non-starter - within window',
        'Potential IP non-starter - outside window',
        'Confirmed IP non-starter',
        'Premature treatment discontinuation',
        'Potential premature treatment discontinuation',
        'Treatment ongoing',
        'Treatment complete per protocol',
      ],
      'Analysis_kri0007-2|drv_drg_completion': ['Y', 'N', 'Potential No'],
      'Analysis_kri0006|drv_study_disposition': ['Withdrawal by Participant', 'Lost to Follow-Up', 'Study Discontinuation: Other', 'Death', 'Study Completion', 'Ongoing'],
      'Analysis_kri0012|drv_study_disposition': ['Screen Failure', 'Enrolled'],
      'Analysis_kri0015|drv_premature_death_status': ['Premature Death (1-30 days)', 'Premature Death (31-90 days)'],
      'Analysis_kri0015|drv_eligibility_status': ['Eligible', 'Ineligible'],
      'Analysis_kri0015|drv_treatment_related_death': ['Y'],
    };
    const rows = latest.flatMap((snap) => snap.distributions);
    for (const [key, labels] of Object.entries(AGREED)) {
      const [metricId, variable] = key.split('|');
      const mine = rows.filter((r) => r.MetricID === metricId && r.Variable === variable);
      expect(new Set(mine.filter((r) => r.Category !== 'Not recorded').map((r) => r.Category)), key).toEqual(new Set(labels));
      for (const label of labels) expect(mine.some((r) => r.Category === label && r.Count > 0), `${key} ${label}`).toBe(true);
    }
  });

  it('generating the example data twice gives the same data, so a recount in any test sees the records the build used', () => {
    const again = generatePortfolio();
    expect(JSON.stringify([again.manifest, again.snapshots])).toBe(JSON.stringify([manifest, snapshots]));
    expect([...again.records.keys()]).toEqual([...records.keys()]);
  });

  it('uses the production metric IDs from the pipeline requirement', () => {
    const ids = new Set(METRICS.map((m) => m.ID));
    for (const id of ['kri0019', 'kri0007-2']) expect(ids.has(id), id).toBe(true);
    for (const id of ['ctq0004', 'ctq0005']) expect(ids.has(id), id).toBe(false);
    for (const spec of DISTRIBUTION_SPECS) expect(ids.has(spec.id), spec.id).toBe(true);
  });

  it('only the latest snapshot of each study carries distributions, and only at site level', () => {
    for (const snap of snapshots) expect(Boolean(snap.distributions), `${snap.StudyID} ${snap.SnapshotDate}`).toBe(latest.includes(snap));
    expect(latest.flatMap((s) => s.distributions).every((r) => r.GroupLevel === 'Site')).toBe(true);
  });
});
