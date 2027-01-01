import test from 'node:test';
import assert from 'node:assert/strict';
import { DASHBOARD_CATALOG } from '../data/dashboardCatalog.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import type { GraphEdgeRecord } from '../types/graph.ts';
import type { DataTableSection, KeyStat } from '../types/visualizations.ts';
import { buildProfileAtAGlance } from './profileAtAGlance.ts';
import { buildRecordNextQuestions } from './recordNextQuestions.ts';
import { GENERAL_QUESTIONS, TABLE_QUESTIONS } from './recordQuestionCatalog.ts';
import { parseAppHashRoute } from './destinationModel.ts';

/** Small builders for profile payloads shaped like the live API's. */
function makeDossier(
  overrides: Partial<LiveArchetypeDossier> & Pick<LiveArchetypeDossier, 'archetype' | 'title'>
): LiveArchetypeDossier {
  return {
    key: 'org:self',
    archetypeLabel: '',
    engineGroup: 'organizations',
    subtitle: '',
    catalogSources: [],
    servingTable: '',
    rollupMode: 'legal',
    supportsParentRollup: false,
    conflictCount: 0,
    plainSummary: '',
    whyItMatters: '',
    identifiers: [],
    stats: [],
    relationships: [],
    tables: [],
    ddkTables: [],
    ...overrides,
  };
}

function makeStat(label: string, value: string, extra: Partial<KeyStat> = {}): KeyStat {
  return { label, value, plainNote: '', stafferNote: '', ...extra };
}

function makeTable(
  id: string,
  rows: Array<Record<string, string>>,
  extra: Partial<DataTableSection> = {}
): DataTableSection {
  return {
    id,
    title: id,
    subtitle: '',
    columns: [],
    rows: rows.map((cells, i) => ({ id: String(i), cells })),
    ...extra,
  };
}

function repeatRows(count: number, cells: Record<string, string>): Array<Record<string, string>> {
  return Array.from({ length: count }, () => ({ ...cells }));
}

let edgeNumber = 0;

function makeLink(overrides: Partial<GraphEdgeRecord>): GraphEdgeRecord {
  edgeNumber += 1;
  return {
    key: `link-${edgeNumber}`,
    relationshipType: 'testified_representing',
    subjectId: `person:${edgeNumber}`,
    subjectLabel: `Person ${edgeNumber}`,
    subjectKind: 'person',
    objectId: 'org:self',
    objectLabel: 'Self',
    objectKind: 'organization',
    isCurrent: false,
    conflict: false,
    sourceCatalog: 'spicyentities',
    ...overrides,
  };
}

test('an agency opens with the sentence of the server, which counts whole tables', () => {
  const plainSummary = 'Public records on the Environmental Protection Agency include 4,569 White House reviews of its rules.';
  const epa = makeDossier({
    archetype: 'federal-agency',
    archetypeLabel: 'Federal agency',
    title: 'Environmental Protection Agency',
    stats: [makeStat('GAO recommendations', '12')],
    plainSummary,
  });
  assert.equal(buildProfileAtAGlance(epa), plainSummary);
  assert.equal(buildProfileAtAGlance({ ...epa, plainSummary: '' }), 'Environmental Protection Agency is a federal agency.');
});

test('a parent company is described once, by the distinct companies under it', () => {
  const child = (subjectLabel: string) =>
    makeLink({ relationshipType: 'ultimate_parent', subjectLabel, objectLabel: 'Genuine Parts Company' });
  const company = makeDossier({
    archetype: 'corporate-family',
    archetypeLabel: 'SAM.gov registrant',
    title: 'Genuine Parts Company',
    identifiers: [{ label: 'State', value: 'GA' }],
    stats: [
      makeStat('Main connections', '8', { filterRole: 'all' }),
      makeStat('Corporate hierarchy', '8 linked', { filterRole: 'subsidiary_of' }),
    ],
    relationships: [
      child('Genuine Cable Group, LLC'),
      ...Array.from({ length: 7 }, (_, i) => child(i % 2 ? 'Motion Industries, Inc.' : 'MOTION INDUSTRIES INC')),
    ],
  });
  assert.equal(
    buildProfileAtAGlance(company),
    'Genuine Parts Company is registered on SAM.gov to do business with the federal government. Its address is in Georgia. Federal records name the organization as the parent company of Genuine Cable Group, LLC and MOTION INDUSTRIES INC (8 ownership records).'
  );

  const partial = { ...company, stats: [makeStat('Main connections', '900', { filterRole: 'all' })] };
  assert.match(buildProfileAtAGlance(partial), /parent company of companies including Genuine Cable Group, LLC and/);
  assert.doesNotMatch(buildProfileAtAGlance(partial), /\d+ (?:companies|ownership records)/);
});

test('types whose server builder writes the opening sentence show that sentence', () => {
  const written: Array<[EntityArchetypeId, string]> = [
    ['member-of-congress', 'Nancy Pelosi (Democrat), California’s 11th District, has 20 terms in Congress on record (1987–2027).'],
    ['place-district', 'Oklahoma has about 4,000,000 people.'],
    ['usc-section', '12 named laws are listed at 42 U.S.C. § 7401.'],
  ];
  for (const [archetype, plainSummary] of written) {
    const dossier = makeDossier({
      archetype,
      title: 'Any record',
      plainSummary,
      // The bill data starts in 2003, so this count must not sit beside a career span.
      stats: [makeStat('Terms served', '20'), makeStat('Sponsored bills', '59')],
    });
    assert.equal(buildProfileAtAGlance(dossier), plainSummary);
  }
  assert.equal(
    buildProfileAtAGlance(makeDossier({ archetype: 'member-of-congress', title: 'Any record' })),
    'Any record is a member of Congress.'
  );
});

test('a hospital opens with what it reported, not a count of database rows', () => {
  const hospital = makeDossier({
    archetype: 'hospital-research',
    title: 'Sentara Leigh Hospital',
    identifiers: [{ label: 'CMS CCN', value: '490046' }],
    plainSummary: 'Sentara Leigh Hospital in Norfolk, VA reported 35 beds for the fiscal year 2010.',
    stats: [makeStat('Cost reports', '5')],
  });
  assert.equal(buildProfileAtAGlance(hospital), hospital.plainSummary);
});

test('a page listing several matches is not described or questioned as one record', () => {
  for (const [archetype, tableId] of [
    ['member-of-congress', 'same-name-choices'],
    ['federal-judge', 'possible-matches'],
  ] as const) {
    const chooser = makeDossier({
      archetype,
      title: 'John Smith: 14 records share this name',
      plainSummary: '14 records share the name “John Smith”. Choose one to open its record.',
      tables: [makeTable(tableId, repeatRows(14, { name: 'John Smith' }))],
    });
    assert.equal(buildProfileAtAGlance(chooser), chooser.plainSummary);
    assert.deepEqual(buildRecordNextQuestions(chooser), []);
  }
});

test('a judge appointed twice is not said to have taken both seats in one year', () => {
  const link = (overrides: Parameters<typeof makeLink>[0]) =>
    makeLink({ subjectId: 'person:roberts', subjectLabel: 'John Roberts', ...overrides });
  const roberts = makeDossier({
    archetype: 'federal-judge',
    key: '1391841',
    graphNodeId: 'person:roberts',
    title: 'John Glover Roberts Jr.',
    stats: [makeStat('Judicial appointments', '2'), makeStat('Travel reimbursements', '42')],
    relationships: [
      link({ relationshipType: 'appointed_by', objectId: 'person:bush', objectLabel: 'George W. Bush', validFrom: '2005-09-29' }),
      link({ relationshipType: 'judge_of', objectId: 'org:scotus', objectLabel: 'Supreme Court of the United States', validFrom: '2005-09-29', isCurrent: true }),
      link({ relationshipType: 'judge_of', objectId: 'org:cadc', objectLabel: 'Court of Appeals for the D.C. Circuit', validFrom: '2003-06-02' }),
    ],
    tables: [makeTable('judge-appointments', [{ title: 'Chief Justice', president: 'George W. Bush (Republican)', nominated: '2005-09-06' }])],
  });
  assert.equal(
    buildProfileAtAGlance(roberts),
    'John Glover Roberts Jr. is a Supreme Court justice appointed by George W. Bush. ' +
      'The financial reports on GovData Atlas list 42 trips paid for by others.'
  );
});

test('court district names expand without mangling the Dakotas', () => {
  const placeOf = (title: string) =>
    buildProfileAtAGlance(makeDossier({ archetype: 'court', title })).match(/ (?:for|in) the (.*?)\. GovData Atlas/)?.[1];
  assert.equal(placeOf('District Court, D. N.D.'), 'District of North Dakota');
  assert.equal(placeOf('District Court, D. S.D.'), 'District of South Dakota');
  assert.equal(placeOf('District Court, D. South Dakota'), 'District of South Dakota');
  assert.equal(placeOf('District Court, N.D. Illinois'), 'Northern District of Illinois');
  assert.equal(placeOf('District Court, S.D. N.Y.'), 'Southern District of New York');
  assert.equal(placeOf('District Court, D. D.C.'), 'District of Columbia');
  assert.equal(placeOf('United States Bankruptcy Court, S.D. Florida.'), 'Southern District of Florida');
});

test('a court with no links says so instead of printing an empty count', () => {
  assert.equal(
    buildProfileAtAGlance(makeDossier({ archetype: 'court', title: 'District Court, D. Idaho' })),
    'District Court, D. Idaho is a federal district court for the District of Idaho. GovData Atlas has no records on its judges or cases.'
  );
});

test('judge counts from a cut-off list are scoped to that list', () => {
  const court = makeDossier({
    archetype: 'court',
    title: 'District Court, S.D. New York',
    stats: [makeStat('Main connections', '312', { filterRole: 'all' })],
    relationships: [makeLink({ relationshipType: 'judge_of', validFrom: '2020-01-02' })],
  });
  assert.match(buildProfileAtAGlance(court), /^Of the 1 newest records on District Court, S\.D\. New York, 1 names a judge\./);
});

test('people nominated to a court are not counted among its judges', () => {
  const court = makeDossier({
    archetype: 'court',
    title: 'District Court, N.D. Illinois',
    relationships: [
      makeLink({ relationshipType: 'judge_of', validFrom: '2024-11-12', isCurrent: true }),
      makeLink({ relationshipType: 'judge_of', subjectId: 'person:kennelly', validFrom: '1999-06-22' }),
      makeLink({ relationshipType: 'appointed_to', subjectId: 'person:kennelly', validFrom: '1999-01-26' }),
      makeLink({ relationshipType: 'appointed_to', validFrom: '2025-06-01' }),
    ],
  });
  assert.equal(
    buildProfileAtAGlance(court),
    'District Court, N.D. Illinois has 1 judge now serving. GovData Atlas has records on 2 judges in all, past and present. ' +
      'The newest was appointed on Nov 12, 2024. 1 other person was nominated but has no recorded service.'
  );
  const [question] = buildRecordNextQuestions(court);
  assert.equal(question.hint, '2 federal judges and 1 other nominee listed.');
});

test('undated testimony is not called the most recent', () => {
  const questions = buildRecordNextQuestions(
    agency({ relationships: [makeLink({}), makeLink({})] })
  );
  assert.ok(!questions.some((q) => /most recently/.test(q.question)));
});

test('a case that altered no precedent is not said to have upheld one', () => {
  const decision = (precedent: string, label = 'Effect on earlier rulings') =>
    buildProfileAtAGlance(
      makeDossier({
        archetype: 'court-case',
        title: 'A v. B',
        stats: [makeStat('Vote split', '6–3'), makeStat(label, precedent)],
      })
    );
  assert.equal(decision('No change recorded'), 'The Supreme Court ruled 6–3 in A v. B.');
  assert.equal(decision('Maintained', 'Precedent status'), 'The Supreme Court ruled 6–3 in A v. B.');
  assert.equal(decision('Altered'), 'The Supreme Court ruled 6–3 in A v. B. The ruling changed one of the Court’s earlier decisions.');
});

const agency = (overrides: Partial<Parameters<typeof makeDossier>[0]> = {}) =>
  makeDossier({
    archetype: 'federal-agency',
    title: 'Marine Mammal Commission',
    subtitle: 'MMC · Federal agency profile',
    ...overrides,
  });

test('an agency with no recorded reorganization is not asked about one', () => {
  const placeholder = {
    label: 'Active federal agency: Marine Mammal Commission',
    detail: 'Independent agency with no recorded predecessor mergers or renames.',
    status: 'current' as const,
  };
  const questions = buildRecordNextQuestions(agency({ lineageStages: [placeholder] }));
  assert.ok(!questions.some((q) => /reorganized/.test(q.question)));
});

test('a recorded reorganization links to the history section that shows it', () => {
  const questions = buildRecordNextQuestions(
    agency({
      title: 'Centers for Medicare & Medicaid Services',
      lineageStages: [
        {
          label: 'Health Care Finance Administration → Centers for Medicare & Medicaid Services',
          date: '2001-06-29',
          status: 'current',
        },
      ],
    })
  );
  const question = questions.find((q) => /reorganized/.test(q.question));
  assert.equal(question?.href, '#agency-history');
  assert.equal(question?.hint, '1 recorded change.');
});

test('a cut-off relationship list gives no count', () => {
  const links = [
    ...Array.from({ length: 7 }, () => makeLink({ relationshipType: 'former_official_of' })),
    ...Array.from({ length: 33 }, () => makeLink({ relationshipType: 'appointed_to' })),
  ];
  const [question] = buildRecordNextQuestions(
    agency({ relationships: links, stats: [makeStat('Relationship records', '725')] })
  );
  assert.equal(question.question, 'Which lobbyists report past work at the Marine Mammal Commission?');
  assert.doesNotMatch(question.hint ?? '', /\d/);
});

test('a role count uses the server total when it is given', () => {
  const [question] = buildRecordNextQuestions(
    makeDossier({
      archetype: 'congressional-committee',
      title: 'Commerce Committee',
      stats: [
        makeStat('Main connections', '240', { filterRole: 'all' }),
        makeStat('Former officials', '111', { filterRole: 'former_official_of' }),
      ],
      relationships: [
        makeLink({ relationshipType: 'former_official_of' }),
      ],
    })
  );
  assert.equal(question.hint, '111 records in the connections list.');
});

test('each next question opens something else', () => {
  // Eli Lilly: owners, holdings and testimony all sit in the one connections list.
  const questions = buildRecordNextQuestions(
    makeDossier({
      archetype: 'corporate-family',
      title: 'Eli Lilly & Co.',
      relationships: [
        makeLink({ relationshipType: 'testified_representing', validFrom: '2023-05-10' }),
        makeLink({ relationshipType: 'ten_percent_owner_of' }),
        makeLink({ relationshipType: 'connected_organization' }),
      ],
    })
  );
  assert.ok(questions.length >= 2);
  assert.equal(new Set(questions.map((q) => q.href)).size, questions.length);
  for (const { hint } of questions) assert.doesNotMatch(hint ?? '', /\.\./);
});

test('hints say how many rows the page holds, not only the archive total', () => {
  const [reviews] = buildRecordNextQuestions(
    agency({
      tables: [
        makeTable('agency-oira-rules', repeatRows(100, { rin: '2040-AG41' }), {
          totalMatches: 3034, isSampled: true, sampleSize: 49256, sourceTotalRows: 49256,
        }),
      ],
    })
  );
  assert.equal(reviews.hint, '100 of 3,034 rules, newest first.');
  assert.match(reviews.question, /has the White House reviewed\?$/);

  // The same table read from a slice cannot state a total.
  const [sampled] = buildRecordNextQuestions(
    agency({
      tables: [
        makeTable('agency-oira-rules', repeatRows(100, { rin: '2040-AG41' }), {
          totalMatches: 120, isSampled: true, sampleSize: 2500, sourceTotalRows: 49256,
        }),
      ],
    })
  );
  assert.equal(sampled.hint, '100 rules listed, newest first.');
});

test('coverage of the rows read is not presented as the number of matches', () => {
  // Live case: 2 appointments for one judge, from a table read in full (4,777 rows).
  const [question] = buildRecordNextQuestions(
    makeDossier({
      archetype: 'federal-judge',
      title: 'John Glover Roberts Jr.',
      tables: [
        makeTable('judge-appointments', repeatRows(2, {}), { coverage: { state: 'complete', count: 4777 } }),
      ],
    })
  );
  assert.equal(question.hint, '2 appointments listed, newest first.');
});

test('topic and provider pages ask about what their tables hold', () => {
  const topic = buildRecordNextQuestions(
    makeDossier({
      archetype: 'atlas-concept',
      title: 'Energy',
      tables: [
        makeTable('topic-classifications', repeatRows(6, {}), { title: 'How agencies use this term' }),
        makeTable('topic-relations', repeatRows(21, {}), { title: 'Related terms' }),
      ],
    })
  );
  assert.deepEqual(topic.map((q) => q.question), [
    'How do federal agencies define or classify “Energy”?',
    'Which official terms are related to “Energy”?',
  ]);
  const provider = buildRecordNextQuestions(
    makeDossier({
      archetype: 'healthcare-provider',
      title: 'Ardalan Enkeshafi',
      tables: [makeTable('provider-medicare', [{}], { title: 'Medicare fee-for-service utilization and payments' })],
    })
  );
  assert.equal(provider[0].question, 'How much has Medicare paid Ardalan Enkeshafi?');
});

test('a table without a written question is left out', () => {
  const questions = buildRecordNextQuestions(
    makeDossier({
      archetype: 'foreign-principal',
      title: 'Japan',
      tables: [makeTable('new-unmapped-table', [{}], { title: 'FARA filings of service' })],
    })
  );
  assert.ok(!questions.some((q) => q.href === '#new-unmapped-table'));
});

test('a year in brackets is not used as the short name of a case', () => {
  const [question] = buildRecordNextQuestions(
    makeDossier({
      archetype: 'court-case',
      title: 'Trump v. United States (2024)',
      tables: [makeTable('justice-votes', [{ justice: 'Roberts' }])],
    })
  );
  assert.equal(question.question, 'How did each justice vote in Trump v. United States (2024)?');
  const [named] = buildRecordNextQuestions(
    makeDossier({
      archetype: 'popular-act',
      title: 'Resource Conservation and Recovery Act of 1976 (RCRA)',
      tables: [makeTable('popular-act-sections', [{}])],
    })
  );
  assert.equal(named.question, 'Where does RCRA appear in the U.S. Code?');
  const [act] = buildRecordNextQuestions(
    makeDossier({ archetype: 'popular-act', title: 'Clean Water Act', tables: [makeTable('popular-act-sections', [{}])] })
  );
  assert.equal(act.question, 'Where does the Clean Water Act appear in the U.S. Code?');
});

test('the links on a bill page are credited to its sponsor', () => {
  const questions = buildRecordNextQuestions(
    makeDossier({
      archetype: 'bill-diff',
      key: '119-hr-1',
      graphNodeId: 'person:sponsor',
      title: 'H.R. 1 (119th Congress): An act to provide for reconciliation pursuant to title II',
      inConnectionGraph: true,
      relationships: [
        makeLink({ relationshipType: 'committee_member', subjectId: 'person:sponsor', objectId: 'org:jec', objectLabel: 'Joint Economic Committee', isCurrent: true }),
      ],
    })
  );
  const linked = questions.filter((q) => q.href === '#profile-relationships');
  assert.deepEqual(linked.map((q) => q.question), [
    'Which committees and political groups is the bill’s sponsor tied to?',
  ]);
});

test('every general question opens a dashboard, the topics or a list of records, and names no record', () => {
  const slugs = new Set(DASHBOARD_CATALOG.map((d) => d.slug));
  for (const { href } of Object.values(GENERAL_QUESTIONS)) {
    if (href === '#/topics' || parseAppHashRoute(href)?.kind === 'records') continue;
    const [, slug, query = ''] = href.match(/^#\/dashboard\/([a-z-]+)(\?.*)?$/) ?? [];
    assert.ok(slugs.has(slug), href);
    assert.doesNotMatch(query, /[?&]q=/, href);
  }
  assert.ok(Object.values(TABLE_QUESTIONS).every((t) => /\?$/.test(t.question('EPA'))));
});
