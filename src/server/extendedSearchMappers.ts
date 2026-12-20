import { normalizeDisplayName } from '../utils/displayNormalization.ts';
import {
  asNumber as n,
  asString as s,
  formatBillCode as fmtBill,
} from '../utils/civicPrimitives.ts';

export interface ExtendedSearchIndex {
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

export function mapBillSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['bills'] {
  return rows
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
}

export function mapMemberSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['members'] {
  return rows
    .filter((r) => s(r.bioguide_id) && (s(r.name_official_full) || s(r.name_last)))
    .map((r) => {
      const name = normalizeDisplayName(
        s(r.name_official_full) || `${s(r.name_first)} ${s(r.name_last)}`.trim()
      );
      return {
        bioguideId: s(r.bioguide_id),
        name,
        start: s(r.first_term_start).slice(0, 4),
        end: s(r.last_term_end).slice(0, 4),
        searchText: `${s(r.bioguide_id)} ${name}`.toLowerCase(),
      };
    });
}

export function mapJudgeSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['judges'] {
  return rows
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
}

export function mapCaseSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['cases'] {
  const seenCase = new Set<string>();
  const cases: ExtendedSearchIndex['cases'] = [];
  for (const r of rows) {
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
  return cases;
}

export function mapOiraSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['oiraRules'] {
  const seenRin = new Set<string>();
  const oiraRules: ExtendedSearchIndex['oiraRules'] = [];
  for (const r of rows) {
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
  return oiraRules;
}

export function mapFaraSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['faraPrincipals'] {
  const seenFara = new Set<string>();
  const faraPrincipals: ExtendedSearchIndex['faraPrincipals'] = [];
  for (const r of rows) {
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
  return faraPrincipals;
}

export function mapOrg527SearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['orgs527'] {
  const seen527 = new Set<string>();
  const orgs527: ExtendedSearchIndex['orgs527'] = [];
  for (const r of rows) {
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
  return orgs527;
}

export function mapHearingSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['hearings'] {
  return rows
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
}

export function mapDrugSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['drugs'] {
  const drugMap = new Map<string, ExtendedSearchIndex['drugs'][number]>();
  for (const r of rows) {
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
  return Array.from(drugMap.values());
}

export function mapExecutiveOrderSearchRows(
  rows: Record<string, unknown>[]
): ExtendedSearchIndex['executiveOrders'] {
  return rows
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
        searchText:
          `eo ${eoNum} executive order ${eoNum} ${docNum} ${title} ${president}`.toLowerCase(),
      };
    });
}

export function mapGaoSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['gaoRecs'] {
  const seenGao = new Set<string>();
  const gaoRecs: ExtendedSearchIndex['gaoRecs'] = [];
  for (const r of rows) {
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
  return gaoRecs;
}
