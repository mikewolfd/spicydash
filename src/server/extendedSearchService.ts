import type { LiveSearchMatch } from '../types/civic.ts';
import { getLiveManifest } from './manifestService.ts';
import { readBoundedParquetSlice } from './extendedLiveInsights.ts';
import { normalizeDisplayName } from '../utils/displayNormalization.ts';
import {
  asNumber as n,
  asString as s,
  formatBillCode as fmtBill,
} from '../utils/civicPrimitives.ts';
import { warnEmpty } from './logger.ts';
import { TtlCache } from '../utils/ttlCache.ts';

interface ExtendedSearchIndex {
  fetchedAt: number;
  bills: {
    billId: string;
    congress: string;
    code: string;
    title: string;
    policyArea: string;
    sponsor: string;
    latestDate: string;
    searchText: string;
  }[];
  members: {
    bioguideId: string;
    name: string;
    start: string;
    end: string;
    searchText: string;
  }[];
  judges: {
    nid: string;
    name: string;
    birthYear: string;
    searchText: string;
  }[];
  cases: {
    caseId: string;
    name: string;
    term: string;
    usCite: string;
    majVotes: string;
    minVotes: string;
    searchText: string;
  }[];
  oiraRules: {
    rin: string;
    title: string;
    agency: string;
    stage: string;
    receivedDate: string;
    searchText: string;
  }[];
  faraPrincipals: {
    regNum: string;
    name: string;
    country: string;
    status: string;
    searchText: string;
  }[];
  orgs527: {
    ein: string;
    name: string;
    state: string;
    established: string;
    searchText: string;
  }[];
  hearings: {
    packageId: string;
    title: string;
    chamber: string;
    congress: string;
    date: string;
    searchText: string;
  }[];
  drugs: {
    brand: string;
    generic: string;
    manufacturer: string;
    spending: number;
    year: string;
    searchText: string;
  }[];
  executiveOrders: {
    eoNumber: string;
    docNumber: string;
    title: string;
    president: string;
    signingDate: string;
    searchText: string;
  }[];
  gaoRecs: {
    pubNum: string;
    title: string;
    agency: string;
    status: string;
    date: string;
    searchText: string;
  }[];
}

const INDEX_CACHE = new TtlCache<ExtendedSearchIndex>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 1,
});

async function getExtendedSearchIndex(): Promise<ExtendedSearchIndex> {
  return INDEX_CACHE.getOrLoad('extended-search-index', async () => {
    const manifest = await getLiveManifest();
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
      readBoundedParquetSlice(
        manifest,
        'congress_bills',
        ['bill_id', 'congress', 'bill_type', 'bill_number', 'title', 'policy_area', 'sponsor_full_name', 'latest_action_date'],
        2500,
        4000
      ).then((r) => r.rows).catch(warnEmpty('extendedSearch', 'congress_bills')),
      readBoundedParquetSlice(
        manifest,
        'members',
        ['bioguide_id', 'official_full', 'first', 'last', 'first_term_start', 'last_term_end'],
        3500,
        6000
      ).then((r) => r.rows).catch(warnEmpty('extendedSearch', 'members')),
      readBoundedParquetSlice(
        manifest,
        'fjc_judges',
        ['nid', 'first_name', 'middle_name_raw', 'last_name', 'suffix_raw', 'birth_year_raw'],
        4100,
        4500
      ).then((r) => r.rows).catch(warnEmpty('extendedSearch', 'fjc_judges')),
      readBoundedParquetSlice(
        manifest,
        'scdb_cases',
        ['case_id', 'case_name', 'term', 'us_cite', 'maj_votes', 'min_votes'],
        3000,
        5000
      ).then((r) => r.rows).catch(warnEmpty('extendedSearch', 'scdb_cases')),
      readBoundedParquetSlice(
        manifest,
        'oira_reviews',
        ['rin', 'agency_name', 'agency_code', 'title', 'stage', 'received_date'],
        2000,
        3500
      ).then((r) => r.rows).catch(warnEmpty('extendedSearch', 'oira_reviews')),
      readBoundedParquetSlice(
        manifest,
        'fara_foreign_principals',
        ['registration_number', 'principal_name', 'country', 'relationship_status'],
        2500,
        4000
      ).then((r) => r.rows).catch(warnEmpty('extendedSearch', 'fara_foreign_principals')),
      readBoundedParquetSlice(
        manifest,
        'irs527_form8871',
        ['ein', 'organization_name', 'mailing_address_state', 'established_date'],
        2500,
        4000
      ).then((r) => r.rows).catch(warnEmpty('extendedSearch', 'irs527_form8871')),
      readBoundedParquetSlice(
        manifest,
        'hearing_transcripts',
        ['package_id', 'title', 'chamber', 'congress', 'held_date', 'date_issued'],
        2500,
        3500
      ).then((r) => r.rows).catch(warnEmpty('extendedSearch', 'hearing_transcripts')),
      readBoundedParquetSlice(
        manifest,
        'cms_part_d_drug_spending',
        ['brand_name', 'generic_name', 'manufacturer_name', 'total_spending_usd', 'benefit_year', 'aggregation_level'],
        2500,
        4000
      ).then((r) => r.rows).catch(warnEmpty('extendedSearch', 'cms_part_d_drug_spending')),
      readBoundedParquetSlice(
        manifest,
        'executive_order_observations',
        ['executive_order_number', 'document_number', 'title', 'president_name', 'signing_date'],
        1600,
        2000
      ).then((r) => r.rows).catch(warnEmpty('extendedSearch', 'executive_order_observations')),
      readBoundedParquetSlice(
        manifest,
        'gao_recommendations',
        ['publication_number', 'publication_title', 'agency', 'status', 'publication_date'],
        2500,
        4000
      ).then((r) => r.rows).catch(warnEmpty('extendedSearch', 'gao_recommendations')),
    ]);

    const bills = billRows
      .filter((r) => s(r.bill_id) && s(r.title))
      .map((r) => {
        const code = fmtBill(s(r.bill_type), s(r.bill_number));
        const title = s(r.title);
        const policyArea = s(r.policy_area);
        const sponsor = normalizeDisplayName(s(r.sponsor_full_name));
        return {
          billId: s(r.bill_id),
          congress: s(r.congress),
          code,
          title,
          policyArea,
          sponsor,
          latestDate: s(r.latest_action_date).slice(0, 10),
          searchText: `${s(r.bill_id)} ${code} ${title} ${policyArea} ${sponsor}`.toLowerCase(),
        };
      });

    const members = memberRows
      .filter((r) => s(r.bioguide_id) && (s(r.official_full) || s(r.last)))
      .map((r) => {
        const name = normalizeDisplayName(
          s(r.official_full) || `${s(r.first)} ${s(r.last)}`.trim()
        );
        return {
          bioguideId: s(r.bioguide_id),
          name,
          start: s(r.first_term_start).slice(0, 4),
          end: s(r.last_term_end).slice(0, 4),
          searchText: `${s(r.bioguide_id)} ${name}`.toLowerCase(),
        };
      });

    const judges = judgeRows
      .filter((r) => s(r.nid) && s(r.last_name))
      .map((r) => {
        const name = normalizeDisplayName(
          [s(r.first_name), s(r.middle_name_raw), s(r.last_name), s(r.suffix_raw)]
            .filter(Boolean)
            .join(' ')
        );
        return {
          nid: s(r.nid),
          name,
          birthYear: s(r.birth_year_raw),
          searchText: `${s(r.nid)} ${name}`.toLowerCase(),
        };
      });

    const seenCase = new Set<string>();
    const cases: ExtendedSearchIndex['cases'] = [];
    for (const r of caseRows) {
      const id = s(r.case_id);
      const name = normalizeDisplayName(s(r.case_name));
      if (!id || !name || seenCase.has(id)) continue;
      seenCase.add(id);
      const usCite = s(r.us_cite);
      const term = s(r.term);
      cases.push({
        caseId: id,
        name,
        term,
        usCite,
        majVotes: s(r.maj_votes),
        minVotes: s(r.min_votes),
        searchText: `${id} ${name} ${usCite} ${term}`.toLowerCase(),
      });
    }

    const seenRin = new Set<string>();
    const oiraRules: ExtendedSearchIndex['oiraRules'] = [];
    for (const r of oiraRows) {
      const rin = s(r.rin);
      const title = s(r.title);
      if (!rin || !title || seenRin.has(rin)) continue;
      seenRin.add(rin);
      const agency = s(r.agency_name || r.agency_code);
      oiraRules.push({
        rin,
        title,
        agency,
        stage: s(r.stage),
        receivedDate: s(r.received_date).slice(0, 10),
        searchText: `${rin} ${title} ${agency}`.toLowerCase(),
      });
    }

    const seenFara = new Set<string>();
    const faraPrincipals: ExtendedSearchIndex['faraPrincipals'] = [];
    for (const r of faraRows) {
      const regNum = s(r.registration_number);
      const name = normalizeDisplayName(s(r.principal_name));
      if (!regNum || !name) continue;
      const dedupeKey = `${regNum}:${name.toLowerCase()}`;
      if (seenFara.has(dedupeKey)) continue;
      seenFara.add(dedupeKey);
      const country = normalizeDisplayName(s(r.country));
      faraPrincipals.push({
        regNum,
        name,
        country,
        status: s(r.relationship_status),
        searchText: `${regNum} ${name} ${country}`.toLowerCase(),
      });
    }

    const seen527 = new Set<string>();
    const orgs527: ExtendedSearchIndex['orgs527'] = [];
    for (const r of org527Rows) {
      const ein = s(r.ein);
      const name = normalizeDisplayName(s(r.organization_name));
      if (!ein || !name || seen527.has(ein)) continue;
      seen527.add(ein);
      const state = s(r.mailing_address_state);
      orgs527.push({
        ein,
        name,
        state,
        established: s(r.established_date).slice(0, 10),
        searchText: `${ein} ${name} ${state}`.toLowerCase(),
      });
    }

    const hearings = hearingRows
      .filter((r) => s(r.package_id) && s(r.title))
      .map((r) => {
        const title = s(r.title);
        const chamber = s(r.chamber);
        return {
          packageId: s(r.package_id),
          title,
          chamber,
          congress: s(r.congress),
          date: s(r.held_date || r.date_issued).slice(0, 10),
          searchText: `${s(r.package_id)} ${title} ${chamber}`.toLowerCase(),
        };
      });

    const drugMap = new Map<string, ExtendedSearchIndex['drugs'][number]>();
    for (const r of drugRows) {
      const brand = normalizeDisplayName(s(r.brand_name));
      const generic = normalizeDisplayName(s(r.generic_name));
      const mfg = normalizeDisplayName(s(r.manufacturer_name));
      const spend = n(r.total_spending_usd);
      if (!brand || spend <= 0) continue;
      const k = brand.toLowerCase();
      const prev = drugMap.get(k);
      if (!prev || spend > prev.spending) {
        drugMap.set(k, {
          brand,
          generic,
          manufacturer: mfg,
          spending: spend,
          year: s(r.benefit_year),
          searchText: `${brand} ${generic} ${mfg}`.toLowerCase(),
        });
      }
    }

    const executiveOrders = eoRows
      .filter((r) => s(r.title))
      .map((r) => {
        const eoNum = s(r.executive_order_number);
        const docNum = s(r.document_number);
        const title = s(r.title);
        const president = s(r.president_name);
        return {
          eoNumber: eoNum,
          docNumber: docNum,
          title,
          president,
          signingDate: s(r.signing_date).slice(0, 10),
          searchText: `eo ${eoNum} executive order ${eoNum} ${docNum} ${title} ${president}`.toLowerCase(),
        };
      });

    const seenGao = new Set<string>();
    const gaoRecs: ExtendedSearchIndex['gaoRecs'] = [];
    for (const r of gaoRows) {
      const pubNum = s(r.publication_number);
      const title = s(r.publication_title);
      if (!pubNum || !title || seenGao.has(pubNum)) continue;
      seenGao.add(pubNum);
      const agency = s(r.agency);
      gaoRecs.push({
        pubNum,
        title,
        agency,
        status: s(r.status),
        date: s(r.publication_date).slice(0, 10),
        searchText: `${pubNum} ${title} ${agency}`.toLowerCase(),
      });
    }

    return {
      fetchedAt: Date.now(),
      bills,
      members,
      judges,
      cases,
      oiraRules,
      faraPrincipals,
      orgs527,
      hearings,
      drugs: Array.from(drugMap.values()),
      executiveOrders,
      gaoRecs,
    };
  });
}

/**
 * Searches live slices of Congressional Bills, Members, Federal Judges, SCOTUS Cases,
 * OIRA Rules, Executive Orders, FARA Principals, IRS 527s, Hearings, Medicare Drugs, and GAO Reports.
 */
export async function searchExtendedCivicRecords(
  rawQuery: string
): Promise<LiveSearchMatch[]> {
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) return [];
  const terms = q.split(/\s+/).filter((t) => t.length >= 2);
  if (terms.length === 0) return [];

  const idx = await getExtendedSearchIndex();
  const matchesAllTerms = (haystack: string) =>
    terms.every((t) => haystack.includes(t));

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
        archetypeLabel: 'Federal Judge',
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
        archetypeLabel: 'Congressional Bill',
        engineGroup: 'legal-policy',
        title: `${b.code}: ${b.title.length > 92 ? `${b.title.slice(0, 89)}...` : b.title}`,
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
        archetypeLabel: 'Supreme Court Case',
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
    if (matchesAllTerms(r.searchText)) {
      out.push({
        key: r.rin,
        archetype: 'federal-rule',
        archetypeLabel: 'Federal Rule (OIRA)',
        engineGroup: 'legal-policy',
        title: r.title.length > 96 ? `${r.title.slice(0, 93)}...` : r.title,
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
        archetypeLabel: 'Executive Order',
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
        archetypeLabel: 'FARA Foreign Principal',
        engineGroup: 'organizations',
        title: fp.name,
        subtitle: [fp.country, `DOJ FARA Reg. #${fp.regNum}`, fp.status]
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
        archetypeLabel: 'Political Organization (IRS 527)',
        engineGroup: 'organizations',
        title: org.name,
        subtitle: [`EIN ${org.ein}`, org.state, org.established ? `Est. ${org.established}` : '']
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
        archetypeLabel: 'Congressional Hearing',
        engineGroup: 'legal-policy',
        title: h.title.length > 96 ? `${h.title.slice(0, 93)}...` : h.title,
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
        archetypeLabel: 'Medicare Part D Drug',
        engineGroup: 'legal-policy',
        title: `${d.brand}${d.generic ? ` (${d.generic})` : ''}`,
        subtitle: [
          d.manufacturer || 'Manufacturer in CMS Part D',
          `$${(d.spending / 1e6).toFixed(1)}M Medicare Part D spending (${d.year || 'latest'})`,
        ].join(' · '),
        catalog: 'spicygov',
        externalUrl: `#/dashboard/insight-healthcare?q=${encodeURIComponent(d.brand)}`,
        externalLabel: 'Inspect in Healthcare Spending',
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
        archetypeLabel: 'GAO Oversight Report',
        engineGroup: 'legal-policy',
        title: `${g.pubNum}: ${g.title.length > 88 ? `${g.title.slice(0, 85)}...` : g.title}`,
        subtitle: [g.agency, g.status, g.date].filter(Boolean).join(' · '),
        catalog: 'spicygov',
        externalUrl: `https://www.gao.gov/products/${encodeURIComponent(g.pubNum.toLowerCase())}`,
        externalLabel: 'Read on GAO.gov',
      });
    }
  }

  return out;
}
