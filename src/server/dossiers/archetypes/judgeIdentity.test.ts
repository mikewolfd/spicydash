import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import type { GraphEdgeRecord } from '../../../types/graph.ts';
import { indexCourtTerms, reconcileCourtJudgeEdges } from './courtJudgeStatus.ts';
import { listJudgeCandidates, resolveJudgeKey, transformFjcJudgeDossier } from './federalJudgeDossier.ts';
import {
  findCourtPersonForFjcJudge,
  findCourtPersonMatches,
  findFjcJudgeMatches,
} from './judgeIdentity.ts';

// Real rows from the Federal Judicial Center export (blank fields come as a single space).
const MOODY_SR = { nid: '1385266', jid_raw: '1670', first_name: 'James', middle_name_raw: 'Maxwell', last_name: 'Moody', suffix_raw: ' ', birth_year_raw: '1940' };
const MOODY_JR = { nid: '1394351', jid_raw: '3504', first_name: 'James', middle_name_raw: 'Maxwell', last_name: 'Moody', suffix_raw: 'Jr.', birth_year_raw: '1964' };
const MOODY_FL = { nid: '1391221', jid_raw: '2877', first_name: 'James', middle_name_raw: 'S.', last_name: 'Moody', suffix_raw: 'Jr.', birth_year_raw: '1947' };
const BROWNING = { nid: '1391951', jid_raw: '3023', first_name: 'James', middle_name_raw: 'O.', last_name: 'Browning', suffix_raw: ' ', birth_year_raw: '1956' };
const JUDGES = [MOODY_SR, MOODY_JR, MOODY_FL, BROWNING];

const E_D_ARK = 'aa11';
const spec = ALL_ARCHETYPES.find((a) => a.id === 'federal-judge')!;
const nids = (key: string) => findFjcJudgeMatches(JUDGES, key).map((j) => j.nid);

describe('two judges with one name', () => {
  it('offers both Moodys instead of opening the first', () => {
    assert.deepEqual(nids('James Maxwell Moody'), ['1385266', '1394351']);
    assert.deepEqual(nids('James Moody'), ['1385266', '1394351', '1391221']);
    assert.deepEqual(
      listJudgeCandidates(findFjcJudgeMatches(JUDGES, 'James Maxwell Moody'), []).map((c) => [c.key, c.name]),
      [
        ['1385266', 'James Maxwell Moody'],
        ['1394351', 'James Maxwell Moody Jr.'],
      ]
    );
  });

  it('opens one judge when the name or number settles it', () => {
    assert.deepEqual(nids('James Maxwell Moody, Jr.'), ['1394351']);
    assert.deepEqual(nids('James S. Moody'), ['1391221']);
    assert.deepEqual(nids('3504'), ['1394351']);
    assert.deepEqual(nids('1391951'), ['1391951']);
  });

  it('never matches part of a name', () => {
    assert.deepEqual(nids('Moody'), []);
    assert.deepEqual(nids('James C. Browning'), []);
  });

  it('marks only the father as retired on the shared court', () => {
    const edge = (nid: string, person: string, label: string, isCurrent: boolean): GraphEdgeRecord => ({
      key: `fjc:${nid}|judge_of|fjc_court_label:${E_D_ARK}`,
      relationshipType: 'judge_of',
      subjectId: person,
      subjectLabel: label,
      subjectKind: 'person',
      objectId: 'org:edark',
      objectLabel: 'District Court, E.D. Arkansas',
      objectKind: 'organization',
      roleDetail: 'Judge',
      isCurrent,
      conflict: false,
      sourceCatalog: 'spicyentities',
    });
    const nomination: GraphEdgeRecord = {
      ...edge('1394351', 'person:son', 'James Maxwell Moody, Jr.', true),
      key: 'senate_nomination:113-pn-1203|appointed_to|federal_agencies:court',
      relationshipType: 'appointed_to',
    };
    const terms = indexCourtTerms([
      { nid: '1385266', service_ordinal: 1, court_label_id: `fjc-court-label:${E_D_ARK}`, senior_status_date: '2008-10-01', termination_date: '2014-03-07', termination_reason_raw: 'Retirement' },
      { nid: '1394351', service_ordinal: 1, court_label_id: `fjc-court-label:${E_D_ARK}`, senior_status_date: null, termination_date: null },
    ]);
    const [father, son, sonNomination] = reconcileCourtJudgeEdges(
      [
        edge('1385266', 'person:father', 'James Maxwell Moody', true),
        edge('1394351', 'person:son', 'James Maxwell Moody, Jr.', true),
        nomination,
      ],
      terms
    );
    assert.equal(father.isCurrent, false);
    // Active service ended at senior status, years before the judge left the court for good
    assert.equal(father.validThrough, '2008-10-01');
    assert.equal(father.roleDetail, 'Judge · Senior status from 2008-10-01 · Service ended 2014-03-07 (Retirement)');
    assert.equal(son.isCurrent, true);
    assert.equal(son.roleDetail, 'Judge');
    assert.equal(sonNomination.isCurrent, true);
  });

  it('keeps an earlier court apart from a later one', () => {
    const terms = indexCourtTerms([
      { nid: '7', service_ordinal: 1, court_label_id: 'fjc-court-label:dd', termination_date: '1995-01-05', termination_reason_raw: 'Appointment to Another Judicial Position' },
      { nid: '7', service_ordinal: 2, court_label_id: 'fjc-court-label:cc' },
    ]);
    const on = (court: string): GraphEdgeRecord => ({
      key: `fjc:7|judge_of|fjc_court_label:${court}`,
      relationshipType: 'judge_of',
      subjectId: 'person:7',
      subjectLabel: 'Ann Lee',
      subjectKind: 'person',
      objectId: `org:${court}`,
      objectLabel: court,
      objectKind: 'organization',
      isCurrent: true,
      conflict: false,
      sourceCatalog: 'spicyentities',
    });
    const [district, circuit] = reconcileCourtJudgeEdges([on('dd'), on('cc')], terms);
    assert.equal(district.isCurrent, false);
    assert.equal(circuit.isCurrent, true);
  });
});

describe('joining a judge to CourtListener', () => {
  const people = [
    { person_id: '11679', fjc_id: null, name_first: 'James', name_middle: ' L., Jr.', name_last: 'Browning', date_dob: null },
    { person_id: '430', fjc_id: '3023', name_first: 'James', name_middle: 'O.', name_last: 'Browning', date_dob: '1956-01-01' },
  ];

  it('uses the published ID even when a same-name row comes first', () => {
    assert.equal(findCourtPersonForFjcJudge(BROWNING, people)?.person_id, '430');
  });

  it('without an ID needs one row with the same full name and birth year', () => {
    const row = { person_id: '9', fjc_id: null, name_first: 'James', name_middle: 'Maxwell', name_last: 'Moody', name_suffix: 'jr', date_dob: '1964-05-01' };
    assert.equal(findCourtPersonForFjcJudge(MOODY_JR, [row])?.person_id, '9');
    assert.equal(findCourtPersonForFjcJudge(MOODY_SR, [row]), undefined);
    assert.equal(findCourtPersonForFjcJudge(MOODY_JR, [row, { ...row, person_id: '10' }]), undefined);
    assert.equal(findCourtPersonForFjcJudge(MOODY_JR, [{ ...row, date_dob: null }]), undefined);
  });

  it('leaves out state judges, who file no federal disclosure', () => {
    const directory = [
      { person_id: '4803', fjc_id: null, slug: 'robert-p-young-jr', name_first: 'Robert', name_middle: 'P.', name_last: 'Young', name_suffix: 'jr' },
      { person_id: '8796', fjc_id: null, slug: 'jack-b-schmetterer', name_first: 'Jack', name_middle: 'B.', name_last: 'Schmetterer' },
    ];
    const disclosures = [{ financial_disclosure_id: '1', person_id: '8796' }];
    assert.deepEqual(findCourtPersonMatches(directory, disclosures, 'Robert P. Young'), []);
    assert.equal(findCourtPersonMatches(directory, disclosures, 'Jack B. Schmetterer').length, 1);
    assert.equal(findCourtPersonMatches(directory, disclosures, 'courtlistener:8796').length, 1);
    // A bare number is a court-history ID, never a CourtListener one.
    assert.deepEqual(findCourtPersonMatches(directory, disclosures, '8796'), []);
  });
});

describe('a CourtListener address name', () => {
  const directory = [
    { person_id: '430', fjc_id: '3023', slug: 'james-o-browning', name_first: 'James', name_middle: 'O.', name_last: 'Browning' },
    { person_id: '9001', fjc_id: null, slug: 'james-browning', name_first: 'James', name_middle: null, name_last: 'Browning' },
    { person_id: '9002', fjc_id: null, slug: 'james-moody', name_first: 'James', name_middle: null, name_last: 'Moody' },
  ];
  const disclosures = [{ financial_disclosure_id: '1', person_id: '9001' }];
  const open = (key: string) => {
    const { fjcMatches, courtPeople } = resolveJudgeKey(JUDGES, directory, disclosures, key);
    return [...fjcMatches.map((j) => `fjc ${j.nid}`), ...courtPeople.map((p) => `cl ${p.person_id}`)];
  };

  it('opens the person who carries it, not a judge with a similar name', () => {
    assert.deepEqual(open('james-browning'), ['cl 9001']);
    assert.deepEqual(open('james-o-browning'), ['fjc 1391951']);
  });

  it('opens nobody when it belongs to a judge without federal records', () => {
    assert.deepEqual(open('james-moody'), []);
  });

  it('still offers every judge a typed name could mean', () => {
    assert.deepEqual(open('James Browning'), ['fjc 1391951', 'cl 9001']);
  });
});

describe('judge disclosure figures', () => {
  const people = [{ person_id: '430', fjc_id: '3023', name_first: 'James', name_last: 'Browning' }];
  const reports = Array.from({ length: 7 }, (_, i) => ({
    financial_disclosure_id: `r${2010 + i}`,
    person_id: '430',
    year: 2010 + i,
    report_type: i === 0 ? 0 : -1,
    filepath: `us/federal/judicial/financial-disclosures/430/browning.${2010 + i}.pdf`,
  }));
  // 70 trips, oldest first, as the source file orders them.
  const trips = reports.flatMap((r) =>
    Array.from({ length: 10 }, (_, i) => ({ financial_disclosure_id: r.financial_disclosure_id, source: `Host ${i}` }))
  );
  const build = (judge: Record<string, unknown>, coverages = {}) =>
    transformFjcJudgeDossier(spec, 'legal', judge, [], [], people, reports, trips, [], coverages);

  it('lists the newest trips first and says how many there are', () => {
    const table = build(BROWNING).tables.find((t) => t.id === 'judge-reimbursements');
    assert.equal(table?.rows.length, 60);
    assert.equal(table?.totalMatches, 70);
    assert.equal(table?.rows[0].cells.year, '2016');
    assert.equal(table?.rows[59].cells.year, '2011');
    assert.match(table?.scopeNote ?? '', /60 newest of 70/);
  });

  it('links each report to the original file and shows no internal number', () => {
    const table = build(BROWNING).tables.find((t) => t.id === 'judge-disclosures');
    assert.deepEqual(table?.columns.map((c) => c.label), ['Year', 'Report type', 'Original filing']);
    assert.equal(
      table?.rows[0].cellHrefs?.filing.url,
      'https://storage.courtlistener.com/us/federal/judicial/financial-disclosures/430/browning.2016.pdf'
    );
    assert.equal(table?.rows[0].cells.reportType, 'Not reported');
    assert.equal(table?.rows[6].cells.reportType, 'Nomination report');
  });

  it('does not report zero filings when the archive cannot answer', () => {
    const stat = (dossier: ReturnType<typeof build>) =>
      dossier.stats.find((x) => x.label === 'Financial disclosures');
    // Died in 1858, long before the archive begins.
    const oldJudge = stat(build({ nid: '1383046', jid_raw: '1223', first_name: 'John', last_name: 'Kane', death_year_raw: '1858' }));
    assert.equal(oldJudge?.coverage?.state, 'not_covered');
    assert.equal(oldJudge?.value, 'Not covered');

    const unlinked = stat(build(MOODY_JR));
    assert.equal(unlinked?.coverage?.state, 'not_covered');
    assert.equal(unlinked?.value, 'Not in archive');
    assert.doesNotMatch(unlinked?.value ?? '', /^None$/i);

    assert.equal(stat(build(BROWNING, { disc: { state: 'failed', reason: 'down' } }))?.coverage?.state, 'failed');
    assert.equal(stat(build(BROWNING))?.coverage?.state, 'complete');
  });

  it('never renders bold None for an active linked judge with zero matched archive filings (Reed O’Connor case)', () => {
    const oconnor = { nid: '1392661', jid_raw: '3170', first_name: 'Reed', middle_name_raw: 'Charles', last_name: "O'Connor", birth_year_raw: '1965' };
    const oconnorPerson = [{ person_id: '2455', fjc_id: '3170', name_first: 'Reed', name_middle: 'Charles', name_last: "O'Connor" }];
    const dockets = {
      rows: [
        { cl_docket_id: '690001', case_name: 'TEXAS v. UNITED STATES', court: 'District Court, N.D. Texas', court_id: 'txnd', docket_number: '4:18-cv-00167', date_filed: '2018-02-26', date_terminated: '2018-12-14', cause: '05:0702 Administrative Procedure Act' },
      ],
      coverage: { state: 'complete' as const, count: 1 },
    };
    const dossier = transformFjcJudgeDossier(
      spec,
      'legal',
      oconnor,
      [{ nid: '1392661', service_ordinal: 1, court_label_id: 'fjc-court-label:txnd', appointment_title_raw: 'Judge', appointing_president_raw: 'George W. Bush', nomination_date: '2007-06-27' }],
      [{ nid: '1392661', service_ordinal: 1, court_label_id: 'fjc-court-label:txnd' }],
      oconnorPerson,
      [],
      [],
      [],
      undefined,
      [{ court_label_id: 'fjc-court-label:txnd', court_name_raw: 'U.S. District Court for the Northern District of Texas' }],
      { first: 1987, last: 2019 },
      dockets
    );
    const disc = dossier.stats.find((s) => s.label === 'Financial disclosures')!;
    const travel = dossier.stats.find((s) => s.label === 'Travel reimbursements')!;
    const gifts = dossier.stats.find((s) => s.label === 'Disclosed gifts')!;
    assert.equal(disc.value, 'Not in archive');
    assert.match(disc.scopeNote ?? '', /1987–2019 archive/);
    assert.equal(travel.value, 'Unknown');
    assert.equal(gifts.value, 'Unknown');
    assert.equal(disc.coverage?.state, 'not_covered');
    const docketTable = dossier.tables.find((t) => t.id === 'judge-assigned-dockets');
    assert.equal(docketTable?.rows.length, 1);
    assert.deepEqual(docketTable?.rows[0].cellDestinations?.caseName, { kind: 'archetype', archetype: 'agency-lawsuit', key: '690001' });
  });
});
