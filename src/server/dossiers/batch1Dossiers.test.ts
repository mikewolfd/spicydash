import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_22_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import { SEARCH_ALIASES } from '../../data/searchAliases.ts';
import { buildCsrGraphIndex } from '../../utils/csrGraphIndex.ts';
import { attachGraphConnectionsToDossier } from './dossierContext.ts';
import { joinMemberScorecardRatings } from './archetypes/memberOfCongressDossier.ts';
import { transformFjcJudgeDossier } from './archetypes/federalJudgeDossier.ts';
import { getBillPublisherSummary } from './archetypes/billDiffDossier.ts';
import { transformForeignPrincipalDossier } from './archetypes/foreignPrincipalDossier.ts';
import { transformCorporateFamilyEnrichment } from './archetypes/corporateFamilyEnricher.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';
import type { LiveArchetypeDossier } from '../../types/entities.ts';

const getArchetypeSpec = (id: string) => ALL_22_ARCHETYPES.find((a) => a.id === id);

describe('Batch 1 dossier correctness (H1, H3, H4, H8, H9, H10, H13)', () => {
  it('H1: attachGraphConnectionsToDossier does not fall back to title prefix/substring match when key ID is absent', () => {
    const edges = [
      {
        key: 'e-dad',
        subjectId: 'person:dad',
        subjectLabel: 'Robert Menendez Sr.',
        subjectKind: 'person',
        relationshipType: 'committee_member',
        objectId: 'committee:fr',
        objectLabel: 'Senate Foreign Relations Committee',
        objectKind: 'committee',
        conflict: false,
        sourceCatalog: 'test',
        validFrom: '2012-01-01',
        validThrough: '2014-01-01',
      },
    ];
    const csrIndex = buildCsrGraphIndex(edges);
    const data = { csrIndex, edges } as unknown as MultiCatalogDataCache;
    const dossier = {
      key: 'M001226',
      archetype: 'member-of-congress',
      archetypeLabel: 'Member of Congress',
      engineGroup: 'people',
      title: 'Robert Menendez',
      subtitle: 'NJ-08',
      catalogSources: [],
      servingTable: 'members',
      rollupMode: 'legal',
      supportsParentRollup: false,
      inConnectionGraph: false,
      notableTwoHopPaths: [],
      conflictCount: 0,
      plainSummary: '',
      whyItMatters: '',
      identifiersHeading: '',
      identifiers: [],
      stats: [],
      relationships: [],
      tables: [],
      ddkTables: [],
    } as LiveArchetypeDossier;

    const attached = attachGraphConnectionsToDossier(data, dossier);
    assert.equal(attached.inConnectionGraph, false);
    assert.equal(attached.relationships.length, 0);
  });

  it('H3: joinMemberScorecardRatings does not format raw vote counts or index scores as percentages', () => {
    const ratings = joinMemberScorecardRatings(
      'G000583',
      [{ bioguide_id: 'G000583', scorecard_id: 'sc1', publisher_member_key: 'm1' }],
      [{ scorecard_id: 'sc1', title: 'Test Scorecard', publisher_name_text: 'Pub', year_text: '2024' }],
      [
        { scorecard_id: 'sc1', publisher_member_key: 'm1', metric_id: 'votes_with', value_number: 18 },
        { scorecard_id: 'sc1', publisher_member_key: 'm1', metric_id: 'index_score', value_number: 42 },
        { scorecard_id: 'sc1', publisher_member_key: 'm1', metric_id: 'pct_support', value_number: 85 },
      ]
    );
    const byMetric = ratings.map((r) => r.score);
    assert.ok(byMetric.includes('18'), `Expected raw vote count "18", got ${JSON.stringify(byMetric)}`);
    assert.ok(byMetric.includes('42'), `Expected raw index score "42", got ${JSON.stringify(byMetric)}`);
    assert.ok(byMetric.includes('85%'), `Expected explicit pct metric "85%", got ${JSON.stringify(byMetric)}`);
  });

  it('H4: transformFjcJudgeDossier matches disclosures by exact fjc_id, never wrong same first/last name', () => {
    const spec = getArchetypeSpec('federal-judge')!;
    const johnKKane = {
      nid: '1383046',
      jid_raw: '1223',
      first_name: 'John',
      middle_name_raw: 'Kintzing',
      last_name: 'Kane',
      birth_year_raw: '1795',
    };
    const peopleRows = [
      { person_id: '1698', fjc_id: '1224', name_first: 'John', name_middle: 'L.', name_last: 'Kane', name_suffix: 'jr' },
      { person_id: '1697', fjc_id: '1223', name_first: 'John', name_middle: 'Kintzing', name_last: 'Kane', name_suffix: '' },
    ];
    const discRows = [{ financial_disclosure_id: 'fd-1', year: '2020', person_id: '1698', report_type: 'Annual' }];
    const reimbRows = [{ financial_disclosure_id: 'fd-1', source: 'Seminar', date_raw: '2020-01-01', location: 'DC', purpose: 'Talk' }];
    const dossier = transformFjcJudgeDossier(spec, 'legal', johnKKane, [], [], peopleRows, discRows, reimbRows, []);
    assert.equal(dossier.tables.find((t) => t.id === 'judge-reimbursements'), undefined);

    const browning = {
      nid: '1391951',
      jid_raw: '3023',
      first_name: 'James',
      middle_name_raw: 'O.',
      last_name: 'Browning',
      birth_year_raw: '1956',
    };
    const bPeople = [
      { person_id: '11679', fjc_id: null, name_first: 'James', name_middle: ' L., Jr.', name_last: 'Browning' },
      { person_id: '430', fjc_id: '3023', name_first: 'James', name_middle: 'O.', name_last: 'Browning' },
    ];
    const bDisc = [{ financial_disclosure_id: 'fd-b1', year: '2021', person_id: '430', report_type: 'Annual' }];
    const bReimb = [{ financial_disclosure_id: 'fd-b1', source: 'Conference', date_raw: '2021-05-01', location: 'NM', purpose: 'Panel' }];
    const bDossier = transformFjcJudgeDossier(spec, 'legal', browning, [], [], bPeople, bDisc, bReimb, []);
    assert.equal(bDossier.tables.find((t) => t.id === 'judge-reimbursements')?.rows.length, 1);
  });

  it('H8: getBillPublisherSummary picks Public Law / latest action_date summary, not Build Back Better or RELIEVE Act', async () => {
    const ira = await getBillPublisherSummary('117-hr-5376');
    assert.match(ira.summaryText, /Deficit Reduction|Inflation Reduction/i);
    assert.doesNotMatch(ira.summaryText, /This bill provides funding, establishes programs/i);

    const hr815 = await getBillPublisherSummary('118-hr-815');
    assert.match(hr815.summaryText, /supplemental appropriations/i);
    assert.doesNotMatch(hr815.summaryText, /RELIEVE Act/i);
  });

  it('H9: searchAliases no longer claims Roe v. Wade is missing from the indexed data', () => {
    const roeAliases = SEARCH_ALIASES.filter((a) => /^roe\s+vs?\.?\s+wade$/i.test(a.alias));
    assert.ok(roeAliases.length >= 2);
    for (const entry of roeAliases) {
      assert.equal(entry.missingNote, undefined);
    }
  });

  it('H10: transformForeignPrincipalDossier keys by registration_number::principal_name and scopes filings to that principal', () => {
    const spec = getArchetypeSpec('foreign-principal')!;
    const principals = [
      { registration_number: '6492', principal_name: 'TURISMO DE PORTUGAL, I.P.', country: 'PORTUGAL', relationship_status: 'no_termination_reported' },
      { registration_number: '6492', principal_name: 'China National Tourist office NY', country: 'CHINA', relationship_status: 'no_termination_reported' },
    ];
    const registrants = [{ registration_number: '6492', registrant_name: 'Example PR Firm' }];
    const filings = [
      { registration_number: '6492', principal_name: 'TURISMO DE PORTUGAL, I.P.', document_type: 'Supplemental Statement', stamped_date: '2025-01-01' },
      { registration_number: '6492', principal_name: 'China National Tourist office NY', document_type: 'Informational Materials', stamped_date: '2025-02-01' },
    ];
    const dossier = transformForeignPrincipalDossier(
      spec,
      '6492::China National Tourist office NY',
      'legal',
      principals,
      registrants,
      filings
    );
    assert.ok(dossier);
    assert.equal(dossier.title.toLowerCase(), 'china national tourist office ny');
    assert.equal(dossier.tables.find((t) => t.id === 'fara-filings')?.rows.length, 1);

    const countryDossier = transformForeignPrincipalDossier(spec, 'CHINA', 'legal', principals, registrants, filings);
    assert.ok(countryDossier);
    assert.equal(countryDossier.title, 'China');
  });

  it('H13: transformCorporateFamilyEnrichment does not match Southern Environmental Law Center to Southern Co.', () => {
    const res = transformCorporateFamilyEnrichment(
      { name: 'Southern Company' },
      [],
      [],
      [
        { requestor_organization: 'Southern Environmental Law Center', meeting_date: '2025-01-10', title: 'EPA Rule', agency_name: 'EPA', rin: '2060-AA00' },
        { requestor_organization: 'Southern Company', meeting_date: '2025-01-12', title: 'Energy Rule', agency_name: 'DOE', rin: '1904-AA00' },
      ]
    );
    const mtgs = res.tables.find((t) => t.id === 'corp-oira-meetings');
    assert.equal(mtgs?.rows.length, 1);
    assert.equal(mtgs?.rows[0].cells.rule, 'Energy Rule');
  });
});
