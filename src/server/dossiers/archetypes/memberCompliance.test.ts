import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import {
  isCampaignRelationship,
  PUBLIC_ACCESS_GUARANTEE,
  STATUTORY_NOTICES,
  statutoryNoticeForTable,
  ZERO_SEARCH_LOGGING_GUARANTEE,
} from '../../../data/complianceNotices.ts';
import { buildDossierAppearsIn } from '../../../utils/dossierAppearsIn.ts';
import { filterOfficialMemberDossier } from '../../../components/archetype/MemberRecordTabs.tsx';
import { buildMemberCampaignMoney } from './memberCampaignMoney.ts';
import { addMemberDirectoryFacts } from './memberDirectory.ts';
import { resolveCurrentFecCandidateId } from './memberFecId.ts';
import { transformMemberOfCongressDossier } from './memberOfCongressDossier.ts';
import { transformBillDiffDossier } from './billDiffDossier.ts';
import { assembleDirectory } from '../../graph/recordDirectory.ts';

const spec = (id: string) => {
  const found = ALL_ARCHETYPES.find((a) => a.id === id);
  assert.ok(found);
  return found;
};

const SCHUMER = {
  bioguide_id: 'S000148',
  name_first: 'Charles',
  name_last: 'Schumer',
  name_official_full: 'Charles E. Schumer',
  fec_ids: ['H0NY16010', 'S8NY00082'],
  current_term_type: 'sen',
  current_term_state: 'NY',
  current_term_party: 'Democrat',
};

const SCHUMER_TERMS = [
  {
    bioguide_id: 'S000148',
    term_type: 'sen',
    term_state: 'NY',
    term_start: '2023-01-03',
    term_end: '2029-01-03',
    term_party: 'Democrat',
  },
  {
    bioguide_id: 'S000148',
    term_type: 'rep',
    term_state: 'NY',
    term_district: '9',
    term_start: '1981-01-03',
    term_end: '1999-01-03',
    term_party: 'Democrat',
  },
];

describe('FEC candidate ID resolution', () => {
  it('resolves Senate S8NY00082 over stale 1980 House H0NY16010 for Sen. Schumer', () => {
    const resolved = resolveCurrentFecCandidateId({
      fecIds: ['H0NY16010', 'S8NY00082'],
      chamber: 'sen',
      state: 'NY',
      candidateHistoryRows: [
        { candidate_id: 'H0NY16010', principal_committee_id: 'C00119065' },
        { candidate_id: 'S8NY00082', principal_committee_id: 'C00346312' },
      ],
    });
    assert.equal(resolved.currentCandidateId, 'S8NY00082');
    assert.deepEqual(resolved.priorCandidateIds, ['H0NY16010']);
    assert.equal(resolved.isPriorOffice, false);
    assert.equal(resolved.candidateUrl, 'https://www.fec.gov/data/candidate/S8NY00082/');
  });

  it('prefers House ID when current chamber is rep, and flags prior-office-only IDs', () => {
    const house = resolveCurrentFecCandidateId({
      fecIds: ['S6CA99999', 'H4CA12345'],
      chamber: 'rep',
      state: 'CA',
    });
    assert.equal(house.currentCandidateId, 'H4CA12345');
    assert.deepEqual(house.priorCandidateIds, ['S6CA99999']);
    assert.equal(house.isPriorOffice, false);

    const staleOnly = resolveCurrentFecCandidateId({
      fecIds: ['H0NY16010'],
      chamber: 'sen',
      state: 'NY',
    });
    assert.equal(staleOnly.currentCandidateId, 'H0NY16010');
    assert.equal(staleOnly.isPriorOffice, true);
  });
});

describe('House Rule XXIII Official-vs.-Campaign firewall', () => {
  it('segregates campaign money and FEC IDs out of official member dossier fields and promotes bills ahead of terms', () => {
    const campaignMoney = {
      ...buildMemberCampaignMoney(
        [
          {
            entity_id: 'C00346312',
            entity_kind: 'committee',
            entity_name: 'FRIENDS OF SCHUMER',
            source_cycle: 2026,
            period_end: '2026-09-30',
            receipts: 1160000,
            disbursements: 500000,
            cash_on_hand: 8000000,
          },
        ],
        { state: 'complete', count: 1 }
      ),
      candidateRows: [{ candidate_id: 'S8NY00082', principal_committee_id: 'C00346312' }],
    };

    const bills = [
      {
        bill_id: '119-s-1',
        congress: 119,
        bill_type: 's',
        bill_number: '1',
        title: 'Example Senate Bill',
        policy_area: 'Economics and Public Finance',
        introduced_date: '2025-02-01',
        sponsor_bioguide_id: 'S000148',
        cosponsor_count: 10,
      },
    ];

    const dossier = transformMemberOfCongressDossier(
      spec('member-of-congress'),
      'legal',
      SCHUMER,
      SCHUMER_TERMS,
      bills,
      { ratings: [] },
      { state: 'complete', count: 1 },
      [],
      campaignMoney
    );

    assert.equal(dossier.identifiers.some((id) => id.system === 'fec_candidate'), false);
    assert.equal(dossier.stats.some((st) => /campaign money/i.test(st.label)), false);
    assert.equal(dossier.tables.some((t) => t.id === 'member-campaign-money'), false);
    assert.equal(dossier.ddkTables.some((t) => t.tableName.startsWith('fec_')), false);
    assert.equal(dossier.tables[0]?.id, 'member-sponsored-bills');
    assert.equal(dossier.tables[1]?.id, 'member-terms');

    assert.equal(dossier.campaignSection?.candidateId, 'S8NY00082');
    assert.deepEqual(dossier.campaignSection?.priorCandidateIds, ['H0NY16010']);
    assert.equal(dossier.campaignSection?.stats[0]?.value, '$1.16M');
    assert.equal(dossier.campaignSection?.tables[0]?.id, 'member-campaign-money');
    assert.match(dossier.campaignSection?.tables[0]?.scopeNote ?? '', /MEMO_CD/);
    assert.match(dossier.campaignSection?.tables[0]?.scopeNote ?? '', /52 U\.S\.C\. § 30111\(a\)\(4\)/);
  });

  it('does not leak scalar person.candidate from memberDirectory into Official identifiers', () => {
    const base = transformMemberOfCongressDossier(
      spec('member-of-congress'),
      'legal',
      SCHUMER,
      SCHUMER_TERMS,
      []
    );
    const data = assembleDirectory(
      {
        projectedAsOfDate: '2026-12-24',
        agencies: [],
        congressionalCommittees: [],
        committeeOrgIds: [],
        agencyOrgIds: [],
      },
      [
        {
          id: 'person:schumer',
          person: {
            id: 'person:schumer',
            name: 'Charles E. Schumer',
            role: 'legislator',
            bioguide: 'S000148',
            candidate: 'H0NY16010',
            asOf: '2026-12-24',
            terms: [],
            names: [],
          },
        },
      ]
    );
    const enriched = addMemberDirectoryFacts({ spec: spec('member-of-congress'), data }, base);
    assert.equal(enriched.identifiers.some((id) => id.value === 'H0NY16010'), false);
    assert.equal(enriched.identifiers.some((id) => id.system === 'fec_candidate'), false);
  });

  it('filters legacy campaign stats, tables, IDs, and relationship edges in filterOfficialMemberDossier', () => {
    const base = transformMemberOfCongressDossier(
      spec('member-of-congress'),
      'legal',
      SCHUMER,
      SCHUMER_TERMS,
      []
    );
    const legacy = {
      ...base,
      identifiers: [
        ...base.identifiers,
        { label: 'FEC candidate ID', value: 'H0NY16010', system: 'fec_candidate' },
      ],
      stats: [
        ...base.stats,
        { label: 'Campaign money raised', value: '$1.16M', plainNote: '', stafferNote: 'fec_financial_profiles' },
      ],
      tables: [
        ...base.tables,
        { id: 'member-campaign-money', title: 'Campaign money', subtitle: '', sourceTable: 'fec_financial_profiles', columns: [], rows: [] },
      ],
      relationships: [
        {
          key: 'e-cmte',
          relationshipType: 'committee_member',
          subjectId: 'S000148',
          subjectLabel: 'Charles E. Schumer',
          subjectKind: 'person',
          objectId: 'SSFI00',
          objectLabel: 'Senate Finance Committee',
          objectKind: 'organization',
          conflict: false,
          sourceCatalog: 'congressional-tech',
        },
        {
          key: 'e-pac',
          relationshipType: 'leadership_pac_sponsor',
          subjectId: 'S000148',
          subjectLabel: 'Charles E. Schumer',
          subjectKind: 'person',
          objectId: 'C00348607',
          objectLabel: 'Impact PAC',
          objectKind: 'organization',
          conflict: false,
          sourceCatalog: 'spicyentities',
        },
        {
          key: 'e-jfc',
          relationshipType: 'joint_fundraising_participant',
          subjectId: 'S000148',
          subjectLabel: 'Charles E. Schumer',
          subjectKind: 'person',
          objectId: 'C00999999',
          objectLabel: 'Friends of Schumer Victory Fund',
          objectKind: 'organization',
          conflict: false,
          sourceCatalog: 'spicyentities',
        },
      ],
      ddkTables: [
        ...base.ddkTables,
        { tableName: 'fec_financial_profiles', plainRole: 'Campaign money' },
      ],
    };

    const official = filterOfficialMemberDossier(legacy);
    assert.equal(official.identifiers.some((id) => id.system === 'fec_candidate'), false);
    assert.equal(official.stats.some((st) => /campaign money/i.test(st.label)), false);
    assert.equal(official.tables.some((t) => t.id === 'member-campaign-money'), false);
    assert.equal(official.ddkTables.some((t) => t.tableName === 'fec_financial_profiles'), false);
    assert.deepEqual(official.relationships.map((e) => e.relationshipType), ['committee_member']);
    assert.equal(isCampaignRelationship('supports_candidate'), true);
    assert.equal(isCampaignRelationship('committee_member'), false);
  });

  it('excludes campaign dashboards from Appears in on default Member profiles', () => {
    const base = transformMemberOfCongressDossier(
      spec('member-of-congress'),
      'legal',
      SCHUMER,
      SCHUMER_TERMS,
      []
    );
    const withTables = {
      ...base,
      tables: [
        ...base.tables,
        { id: 't-trades', title: 'Senate trades', subtitle: '', sourceTable: 'senate_disclosure_transactions', columns: [], rows: [{ id: '1', cells: {} }] },
        { id: 't-fec', title: 'Campaign money', subtitle: '', sourceTable: 'fec_financial_profiles', columns: [], rows: [{ id: '2', cells: {} }] },
      ],
    };
    const officialSlugs = buildDossierAppearsIn(withTables).map((item) => item.slug);
    assert.ok(officialSlugs.includes('official-financial-disclosures'));
    assert.equal(officialSlugs.includes('campaign-committees-and-groups'), false);

    const campaignSlugs = buildDossierAppearsIn(withTables, { includeCampaign: true }).map((item) => item.slug);
    assert.ok(campaignSlugs.includes('campaign-committees-and-groups'));
  });

  it('keeps default bill dossiers free of FEC/PAC donor tables', () => {
    const bill = transformBillDiffDossier(
      spec('bill-diff'),
      'legal',
      '119-hr-1',
      { bill_id: '119-hr-1', congress: 119, bill_type: 'hr', bill_number: '1', title: 'Test Bill' },
      [],
      [],
      [],
      [],
      [],
      []
    );
    assert.ok(bill);
    assert.equal(bill.tables.some((t) => (t.sourceTable ?? '').startsWith('fec_')), false);
    assert.equal(bill.stats.some((st) => /campaign|pac|donor/i.test(st.label)), false);
  });
});

describe('statutory notice mapping and trust copy', () => {
  it('maps regulated tables to the right statutory or accounting notice', () => {
    assert.equal(statutoryNoticeForTable('house_disclosure_transactions'), 'oge_stock_act');
    assert.equal(statutoryNoticeForTable('senate_disclosure_transactions'), 'oge_stock_act');
    assert.equal(statutoryNoticeForTable('executive_disclosure_transactions'), 'oge_stock_act');
    assert.equal(statutoryNoticeForTable('fec_financial_profiles'), 'fec_campaign_finance');
    assert.equal(statutoryNoticeForTable('fec_independent_expenditures'), 'fec_campaign_finance');
    assert.equal(statutoryNoticeForTable('lobbying_issue_financial_observations'), 'lda_accounting');
    assert.equal(statutoryNoticeForTable('fec_election_results'), undefined);
    assert.equal(statutoryNoticeForTable('congress_bills'), undefined);
  });

  it('carries exact statutory citations and Option A zero-search-logging copy', () => {
    assert.match(PUBLIC_ACCESS_GUARANTEE.citation, /House Rule XXV/);
    assert.match(PUBLIC_ACCESS_GUARANTEE.citation, /Senate Rule XXXV/);
    assert.match(PUBLIC_ACCESS_GUARANTEE.citation, /5 CFR 2635\.203/);
    assert.match(ZERO_SEARCH_LOGGING_GUARANTEE.body, /do not log, store, or transmit what you type in search/i);
    assert.match(STATUTORY_NOTICES.oge_stock_act.citation, /5 U\.S\.C\. § 13107\(c\)/);
    assert.match(STATUTORY_NOTICES.fec_campaign_finance.citation, /52 U\.S\.C\. § 30111\(a\)\(4\)/);
    assert.match(STATUTORY_NOTICES.fec_campaign_finance.body, /MEMO_CD/);
    assert.match(STATUTORY_NOTICES.lda_accounting.body, /Method A/);
    assert.match(STATUTORY_NOTICES.lda_accounting.body, /Methods B and C/);
  });
});
