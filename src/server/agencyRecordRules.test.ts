import assert from 'node:assert/strict';
import test from 'node:test';
import { agencyOfRecordsFilter, agencyRecordMatcher, agencyRecordsFilter } from './agencyRecordRules.ts';
import type { AgencyActivitySlices, AgencyGaoRecRow, AgencyOiraReviewRow, RefspecAgencyRow } from './graph/graphTypes.ts';
import { buildAgencyGaoTable, buildAgencyOiraTable } from './dossiers/archetypes/federalAgencyTables.ts';
import { transformOiraReviewExplorerRows } from './explorers/datasets/rulemakingExplorer.ts';

const agency = (id: number, name: string, short: string, parent = ''): RefspecAgencyRow => ({
  resource_iri: `urn:ref:federal-register-agency:${id}`, fr_id: String(id), slug: name.toLowerCase(), name, short_name: short,
  parent, regulations_gov_codes: [short], current_successors: [],
});
const EPA = agency(145, 'Environmental Protection Agency', 'EPA');
const WATER = agency(900, 'Water Office', 'OW', EPA.resource_iri);
const NASA = agency(301, 'National Aeronautics and Space Administration', 'NASA');
const AGENCIES = [EPA, WATER, NASA];

test('the dashboard filter of an agency lists the reviews that its page counts', () => {
  const reviews = [
    { rin: '2060-AA01', agency_code: '2000', agency_name: 'Environmental Protection Agency', title: 'Air' },
    // An office with a name of its own, known by the EPA series of its rule number.
    { rin: '2040-AA02', agency_code: '2040', agency_name: 'Office of Water', title: 'Water' },
    { rin: '2040-AA02', agency_code: '2040', agency_name: 'Office of Water', title: 'Water, second review' },
    { rin: '2700-AA03', agency_code: '2700', agency_name: 'National Aeronautics and Space Administration', title: 'EPA permits for launches' },
  ];
  const { ownsReview } = agencyRecordMatcher(AGENCIES, EPA);
  const onPage = reviews.filter((r) => ownsReview({ name: r.agency_name, code: r.agency_code, rin: r.rin }));
  const listed = transformOiraReviewExplorerRows(reviews, AGENCIES).filter((row) => row._agency && ownsReview(row._agency));
  assert.equal(onPage.length, 3);
  assert.equal(listed.length, onPage.length);
});

test('the filter names one agency, and none when two share a name', () => {
  const filter = agencyRecordsFilter(EPA);
  assert.equal(filter, 'Environmental Protection Agency and its offices');
  assert.equal(agencyOfRecordsFilter(AGENCIES, filter), EPA);
  assert.equal(agencyOfRecordsFilter(AGENCIES, 'Under Review'), undefined);
  assert.equal(agencyOfRecordsFilter([...AGENCIES, agency(999, EPA.name, 'EPA2')], filter), undefined);
});

test('a shortened agency table links to all of its records with the number the dashboard shows', () => {
  const slices = { oiraSampleSize: 500, oiraTableTotalRows: 500, gaoIsExact: true, gaoSampleSize: 500, gaoTableTotalRows: 500 } as AgencyActivitySlices;
  const rules = Array.from({ length: 120 }, (_, i) => ({ rin: `2060-AA${i}`, title: `Rule ${i}`, stage: 'Final Rule', status: 'Concluded', receivedDate: '2024-01-01' }) as AgencyOiraReviewRow);
  const linked = buildAgencyOiraTable(rules, 180, slices, 'X and its offices');
  assert.equal(linked.allRows?.text, 'See all 180 reviews');
  assert.deepEqual(linked.allRows?.destination, {
    kind: 'dashboard', insightId: 'federal-rulemaking', explorer: { tab: 'reviews', filter: 'X and its offices' },
  });
  assert.equal(buildAgencyOiraTable(rules.slice(0, 5), 7, slices, 'X and its offices').allRows, undefined);
  assert.equal(buildAgencyOiraTable(rules, null, slices, 'X and its offices').allRows, undefined);
  const recs = Array.from({ length: 160 }, (_, i) => ({ title: `Report ${i}`, agency: 'X', status: 'Open', date: '' }) as AgencyGaoRecRow);
  const audit = (over: Partial<AgencyActivitySlices>) =>
    buildAgencyGaoTable(recs.map((r) => ({ ...r, pubNum: '', reportId: '', recNumber: '', recId: '', recommendation: '', url: '' })), { ...slices, ...over }, 'X and its offices').allRows;
  assert.equal(audit({})?.text, 'See all 160 recommendations');
  assert.equal(audit({ gaoIsExact: false }), undefined);
});
