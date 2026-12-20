import type { LiveSearchMatch } from '../types/entities.ts';
import { isPlaceholderEntityKey } from '../utils/civicPrimitives.ts';
import {
  matchesAllTokensAtBoundary,
  normalizeAliasKey,
  parseStructuredQuery,
} from '../utils/searchIntelligence.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { readBoundedParquetSlice } from './core/parquetSlice.ts';
import {
  mapBillSearchRows,
  mapCaseSearchRows,
  mapDrugSearchRows,
  mapExecutiveOrderSearchRows,
  mapFaraSearchRows,
  mapGaoSearchRows,
  mapHearingSearchRows,
  mapJudgeSearchRows,
  mapMemberSearchRows,
  mapOiraSearchRows,
  mapOrg527SearchRows,
  type ExtendedSearchIndex,
} from './extendedSearchMappers.ts';
import { warnEmpty } from './logger.ts';
import { getLiveManifest } from './manifestService.ts';

const INDEX_CACHE = new TtlCache<ExtendedSearchIndex>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 1,
});

async function getExtendedSearchIndex(): Promise<ExtendedSearchIndex> {
  return INDEX_CACHE.getOrLoad('extended-search-index', async () => {
    const manifest = await getLiveManifest();
    const read = (table: string, cols: string[], maxRows: number, hardCap: number) =>
      readBoundedParquetSlice(manifest, table, cols, maxRows, hardCap)
        .then((r) => r.rows)
        .catch(warnEmpty('extendedSearch', table));

    const [
      billRows,
      memberRows,
      judgeRows,
      caseRows,
      oiraRows,
      faraRows,
      org527Rows,
      hearingRows,
      drugRows,
      eoRows,
      gaoRows,
    ] = await Promise.all([
      read(
        'congress_bills',
        ['bill_id', 'congress', 'bill_type', 'bill_number', 'title', 'policy_area', 'sponsor_full_name', 'latest_action_date'],
        2500,
        4000
      ),
      read(
        'members',
        ['bioguide_id', 'name_official_full', 'name_first', 'name_last', 'first_term_start', 'last_term_end'],
        3500,
        6000
      ),
      read(
        'fjc_judges',
        ['nid', 'first_name', 'middle_name_raw', 'last_name', 'suffix_raw', 'birth_year_raw'],
        4100,
        4500
      ),
      read(
        'scdb_cases',
        ['case_id', 'case_name', 'term', 'us_cite', 'maj_votes', 'min_votes'],
        3000,
        5000
      ),
      read(
        'oira_reviews',
        ['rin', 'agency_name', 'agency_code', 'title', 'stage', 'received_date'],
        2000,
        3500
      ),
      read(
        'fara_foreign_principals',
        ['registration_number', 'principal_name', 'country', 'relationship_status'],
        2500,
        4000
      ),
      read(
        'irs527_form8871',
        ['ein', 'organization_name', 'mailing_address_state', 'established_date'],
        2500,
        4000
      ),
      read(
        'hearing_transcripts',
        ['package_id', 'title', 'chamber', 'congress', 'held_date', 'date_issued'],
        2500,
        3500
      ),
      read(
        'cms_part_d_drug_spending',
        ['brand_name', 'generic_name', 'manufacturer_name', 'total_spending_usd', 'benefit_year', 'aggregation_level'],
        2500,
        4000
      ),
      read(
        'executive_order_observations',
        ['executive_order_number', 'document_number', 'title', 'president_name', 'signing_date'],
        1600,
        2000
      ),
      read(
        'gao_recommendations',
        ['publication_number', 'publication_title', 'agency', 'status', 'publication_date'],
        2500,
        4000
      ),
    ]);

    return {
      fetchedAt: Date.now(),
      bills: mapBillSearchRows(billRows),
      members: mapMemberSearchRows(memberRows),
      judges: mapJudgeSearchRows(judgeRows),
      cases: mapCaseSearchRows(caseRows),
      oiraRules: mapOiraSearchRows(oiraRows),
      faraPrincipals: mapFaraSearchRows(faraRows),
      orgs527: mapOrg527SearchRows(org527Rows),
      hearings: mapHearingSearchRows(hearingRows),
      drugs: mapDrugSearchRows(drugRows),
      executiveOrders: mapExecutiveOrderSearchRows(eoRows),
      gaoRecs: mapGaoSearchRows(gaoRows),
    };
  });
}

function searchStructuredExtendedRecords(
  idx: ExtendedSearchIndex,
  parsed: ReturnType<typeof parseStructuredQuery>
): LiveSearchMatch[] | null {
  if (parsed.kind === 'bill_key' || parsed.kind === 'bill_number') {
    const out: LiveSearchMatch[] = [];
    const exactBills = idx.bills.filter((b) => {
      if (parsed.kind === 'bill_key') {
        return b.billId.toLowerCase() === parsed.canonical.toLowerCase();
      }
      return normalizeAliasKey(b.code) === normalizeAliasKey(parsed.canonical);
    });
    // Prefer most recent Congress first
    exactBills.sort((a, b) => Number(b.congress || 0) - Number(a.congress || 0));
    for (const b of exactBills.slice(0, 5)) {
      out.push({
        key: b.billId,
        archetype: 'bill-diff',
        archetypeLabel: 'Congressional bill',
        engineGroup: 'legal-policy',
        title: `${b.code}: ${b.title.length > 92 ? `${b.title.slice(0, 89)}…` : b.title}`,
        subtitle: [
          b.congress ? `${b.congress}th Congress` : '',
          b.policyArea,
          b.sponsor ? `Sponsor: ${b.sponsor}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        catalog: 'spicygov',
        identifierMatched: parsed.canonical,
      });
    }
    return out;
  }

  // Structured RIN lookup skips noisy text scans
  if (parsed.kind === 'rin') {
    const out: LiveSearchMatch[] = [];
    for (const r of idx.oiraRules) {
      if (isPlaceholderEntityKey(r.rin)) continue;
      if (r.rin.toUpperCase() === parsed.canonical) {
        out.push({
          key: r.rin,
          archetype: 'federal-rule',
          archetypeLabel: 'Federal rule (OIRA)',
          engineGroup: 'legal-policy',
          title: r.title.length > 96 ? `${r.title.slice(0, 93)}…` : r.title,
          subtitle: [r.agency, `RIN ${r.rin}`, r.stage].filter(Boolean).join(' · '),
          catalog: 'spicygov',
          identifierMatched: r.rin,
        });
      }
    }
    return out;
  }

  return null;
}

/**
 * Searches live slices of Congressional Bills, Members, Federal Judges, SCOTUS Cases,
 * OIRA Rules, Executive Orders, FARA Principals, IRS 527s, Hearings, Medicare Drugs, and GAO Reports.
 */
export async function searchExtendedCivicRecords(
  rawQuery: string
): Promise<LiveSearchMatch[]> {
  const trimmed = rawQuery.trim();
  if (trimmed.length < 2) return [];
  const parsed = parseStructuredQuery(trimmed);
  if (
    parsed.kind === 'empty' ||
    parsed.kind === 'placeholder' ||
    parsed.kind === 'zip' ||
    parsed.kind === 'phone' ||
    parsed.kind === 'sql_noise'
  ) {
    return [];
  }

  const normQuery = normalizeAliasKey(trimmed);
  const terms = normQuery
    .split(' ')
    .filter((t) => t.length >= 2 || (/^\d+$/.test(t) && (parsed.kind === 'bill_number' || parsed.kind === 'bill_key' || parsed.kind === 'cfr')));
  if (terms.length === 0) return [];

  const idx = await getExtendedSearchIndex();
  const structuredMatches = searchStructuredExtendedRecords(idx, parsed);
  if (structuredMatches !== null) return structuredMatches;

  const matchesAllTerms = (haystack: string) =>
    matchesAllTokensAtBoundary(haystack, terms);

  const out: LiveSearchMatch[] = [];

  // 1. Members of Congress (up to 4)
  for (const m of idx.members) {
    if (out.filter((x) => x.archetype === 'member-of-congress').length >= 4) break;
    if (matchesAllTerms(m.searchText)) {
      out.push({
        key: m.bioguideId,
        archetype: 'member-of-congress',
        archetypeLabel: 'Member of Congress',
        engineGroup: 'people',
        title: m.name,
        subtitle: [
          `Bioguide ${m.bioguideId}`,
          m.start ? `${m.start}–${m.end || 'present'}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        catalog: 'spicygov',
      });
    }
  }

  // 2. Federal Judges (up to 4)
  for (const j of idx.judges) {
    if (out.filter((x) => x.archetype === 'federal-judge').length >= 4) break;
    if (matchesAllTerms(j.searchText)) {
      out.push({
        key: j.nid,
        archetype: 'federal-judge',
        archetypeLabel: 'Federal judge',
        engineGroup: 'people',
        title: j.name,
        subtitle: `Federal Judicial Center Directory${j.birthYear ? ` · Born ${j.birthYear}` : ''}`,
        catalog: 'spicygov',
      });
    }
  }

  // 3. Congressional Bills (up to 5)
  for (const b of idx.bills) {
    if (out.filter((x) => x.archetype === 'bill-diff').length >= 5) break;
    if (matchesAllTerms(b.searchText)) {
      out.push({
        key: b.billId,
        archetype: 'bill-diff',
        archetypeLabel: 'Congressional bill',
        engineGroup: 'legal-policy',
        title: `${b.code}: ${b.title.length > 92 ? `${b.title.slice(0, 89)}…` : b.title}`,
        subtitle: [
          b.congress ? `${b.congress}th Congress` : '',
          b.policyArea,
          b.sponsor ? `Sponsor: ${b.sponsor}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        catalog: 'spicygov',
      });
    }
  }

  // 4. Supreme Court Cases (up to 4)
  for (const c of idx.cases) {
    if (out.filter((x) => x.archetype === 'court-case').length >= 4) break;
    if (matchesAllTerms(c.searchText)) {
      out.push({
        key: c.caseId,
        archetype: 'court-case',
        archetypeLabel: 'Supreme Court case',
        engineGroup: 'legal-policy',
        title: c.name,
        subtitle: [
          c.term ? `OT ${c.term}` : '',
          c.usCite,
          c.majVotes ? `${c.majVotes}-${c.minVotes || '0'} decision` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        catalog: 'spicygov',
      });
    }
  }

  // 5. OIRA Regulatory Reviews (up to 4)
  for (const r of idx.oiraRules) {
    if (out.filter((x) => x.archetype === 'federal-rule').length >= 4) break;
    if (isPlaceholderEntityKey(r.rin)) continue;
    if (matchesAllTerms(r.searchText)) {
      out.push({
        key: r.rin,
        archetype: 'federal-rule',
        archetypeLabel: 'Federal rule (OIRA)',
        engineGroup: 'legal-policy',
        title: r.title.length > 96 ? `${r.title.slice(0, 93)}…` : r.title,
        subtitle: [r.agency, `RIN ${r.rin}`, r.stage].filter(Boolean).join(' · '),
        catalog: 'spicygov',
      });
    }
  }

  // 6. Executive Orders by title/president/number (up to 3)
  for (const eo of idx.executiveOrders) {
    if (out.filter((x) => x.archetype === 'executive-order').length >= 3) break;
    if (matchesAllTerms(eo.searchText)) {
      out.push({
        key: eo.eoNumber || eo.docNumber,
        archetype: 'executive-order',
        archetypeLabel: 'Executive order',
        engineGroup: 'legal-policy',
        title: eo.eoNumber ? `Executive Order ${eo.eoNumber}: ${eo.title}` : eo.title,
        subtitle: [eo.president, eo.signingDate ? `Signed ${eo.signingDate}` : '']
          .filter(Boolean)
          .join(' · '),
        catalog: 'spicygov',
      });
    }
  }

  // 7. FARA Foreign Principals (up to 3)
  for (const fp of idx.faraPrincipals) {
    if (out.filter((x) => x.archetype === 'foreign-principal').length >= 3) break;
    if (matchesAllTerms(fp.searchText)) {
      out.push({
        key: fp.regNum,
        archetype: 'foreign-principal',
        archetypeLabel: 'FARA foreign principal',
        engineGroup: 'organizations',
        title: fp.name,
        subtitle: [fp.country, `DOJ FARA registration ${fp.regNum}`, fp.status]
          .filter(Boolean)
          .join(' · '),
        catalog: 'spicygov',
      });
    }
  }

  // 8. IRS 527 Political Organizations (up to 3)
  for (const org of idx.orgs527) {
    if (out.filter((x) => x.archetype === 'nonprofit-527').length >= 3) break;
    if (matchesAllTerms(org.searchText)) {
      out.push({
        key: org.ein,
        archetype: 'nonprofit-527',
        archetypeLabel: 'Political organization (IRS 527)',
        engineGroup: 'organizations',
        title: org.name,
        subtitle: [`EIN ${org.ein}`, org.state, org.established ? `Established ${org.established}` : '']
          .filter(Boolean)
          .join(' · '),
        catalog: 'spicygov',
      });
    }
  }

  // 9. Congressional Hearings (up to 3)
  for (const h of idx.hearings) {
    if (out.filter((x) => x.archetype === 'hearing-video').length >= 3) break;
    if (matchesAllTerms(h.searchText)) {
      out.push({
        key: h.packageId,
        archetype: 'hearing-video',
        archetypeLabel: 'Congressional hearing',
        engineGroup: 'legal-policy',
        title: h.title.length > 96 ? `${h.title.slice(0, 93)}…` : h.title,
        subtitle: [h.chamber, h.congress ? `${h.congress}th Congress` : '', h.date]
          .filter(Boolean)
          .join(' · '),
        catalog: 'spicygov',
      });
    }
  }

  // 10. Medicare Part D Drugs (up to 3 — opens official CMS Part D dashboard pre-filtered via external/dashboard or search)
  let drugHits = 0;
  for (const d of idx.drugs) {
    if (drugHits >= 3) break;
    if (matchesAllTerms(d.searchText)) {
      drugHits++;
      out.push({
        key: d.brand,
        archetype: 'atlas-concept',
        archetypeLabel: 'Medicare Part D drug',
        engineGroup: 'legal-policy',
        title: `${d.brand}${d.generic ? ` (${d.generic})` : ''}`,
        subtitle: [
          d.manufacturer || 'Manufacturer in CMS Part D',
          `$${(d.spending / 1e6).toFixed(1)}M Medicare Part D spending (${d.year || 'latest'})`,
        ].join(' · '),
        catalog: 'spicygov',
        externalUrl: `#/dashboard/insight-healthcare?q=${encodeURIComponent(d.brand)}`,
        externalLabel: 'Inspect in healthcare spending',
      });
    }
  }

  // 11. GAO Oversight Reports (up to 3)
  let gaoHits = 0;
  for (const g of idx.gaoRecs) {
    if (gaoHits >= 3) break;
    if (matchesAllTerms(g.searchText)) {
      gaoHits++;
      out.push({
        key: g.pubNum,
        archetype: 'federal-rule',
        archetypeLabel: 'GAO oversight report',
        engineGroup: 'legal-policy',
        title: `${g.pubNum}: ${g.title.length > 88 ? `${g.title.slice(0, 85)}…` : g.title}`,
        subtitle: [g.agency, g.status, g.date].filter(Boolean).join(' · '),
        catalog: 'spicygov',
        externalUrl: `https://www.gao.gov/products/${encodeURIComponent(g.pubNum.toLowerCase())}`,
        externalLabel: 'Read on GAO.gov',
      });
    }
  }

  return out;
}
