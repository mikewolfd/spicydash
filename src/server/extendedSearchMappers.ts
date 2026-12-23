import { groupOrderDocuments } from './graph/eoCorrections.ts';
import { titleCaseOrg } from './insights/core/coreTypes.ts';
import { normalizeDisplayName } from '../utils/displayNormalization.ts';
import { readHearingDate } from '../utils/hearingDate.ts';
import {
  asNumber as n,
  asString as s,
  formatBillCode as fmtBill,
  formatIsoDate,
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
    publicLaw: string;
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
    /** Latest appointment, e.g. "Chief Justice, Supreme Court of the United States". */
    post: string;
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
    /** Name exactly as filed, which with the registration number identifies the principal. */
    filedName: string;
    name: string;
    country: string;
    registrationCount: number;
    /** True when every registration of the client has ended. */
    ended: boolean;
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
    /** Brand name, or "Brand (Generic)" when one brand covers several generic drugs. */
    key: string;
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
    agencies: string[];
    /** Recommendations GAO still lists as open. The source holds no closed ones, so there is no total. */
    openCount: number;
    partlyAddressedCount: number;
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
        publicLaw: s(r.public_law_number),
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
        start: s(r.first_term_start).slice(0, 10),
        end: s(r.last_term_end).slice(0, 10),
        searchText: `${s(r.bioguide_id)} ${name}`.toLowerCase(),
      };
    });
}

/** Each judge's latest appointment by court-history number, with the year it ended if it did. */
export function latestJudgePosts(
  appointments: Record<string, unknown>[],
  terms: Record<string, unknown>[],
  courts: Record<string, unknown>[]
): Map<string, string> {
  const courtNames = new Map(courts.map((c) => [s(c.court_label_id), s(c.court_name_raw)]));
  const endYears = new Map(
    terms.map((t) => [`${s(t.nid)}|${s(t.service_ordinal)}`, formatIsoDate(t.termination_date).slice(0, 4)])
  );
  const latest = new Map<string, Record<string, unknown>>();
  for (const row of appointments) {
    const known = latest.get(s(row.nid));
    if (!known || Number(row.service_ordinal) > Number(known.service_ordinal)) latest.set(s(row.nid), row);
  }
  return new Map(
    [...latest].map(([nid, row]) => {
      const post = [s(row.appointment_title_raw), courtNames.get(s(row.court_label_id))].filter(Boolean).join(', ');
      const ended = endYears.get(`${nid}|${s(row.service_ordinal)}`);
      return [nid, post && ended ? `${post} until ${ended}` : post];
    })
  );
}

export function mapJudgeSearchRows(
  rows: Record<string, unknown>[],
  posts: ReadonlyMap<string, string> = new Map()
): ExtendedSearchIndex['judges'] {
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
        post: posts.get(s(r.nid)) ?? '',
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

/** One result per client: a client that hired several U.S. firms has a registration with each. */
export function mapFaraSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['faraPrincipals'] {
  const byClient = new Map<string, ExtendedSearchIndex['faraPrincipals'][number]>();
  const registrations = new Map<string, Set<string>>();
  for (const r of rows) {
    const regNum = s(r.registration_number);
    const filedName = s(r.principal_name);
    if (!regNum || !filedName) continue;
    const name = titleCaseOrg(filedName);
    const country = normalizeDisplayName(s(r.country));
    const key = `${filedName}|${country}`.toLowerCase();
    const ended = s(r.relationship_status) === 'terminated';
    const known = byClient.get(key);
    const numbers = (registrations.get(key) ?? new Set<string>()).add(regNum);
    registrations.set(key, numbers);
    byClient.set(key, {
      regNum: known?.regNum ?? regNum,
      filedName: known?.filedName ?? filedName,
      name,
      country,
      registrationCount: numbers.size,
      ended: ended && (known?.ended ?? true),
      searchText: `${[...numbers].join(' ')} ${name} ${country}`.toLowerCase(),
    });
  }
  return [...byClient.values()];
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

/** One entry per hearing. A transcript that was republished has a row per version; the newest is used. */
export function mapHearingSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['hearings'] {
  const newestVersion = new Map<string, Record<string, unknown>>();
  for (const r of rows) {
    const packageId = s(r.package_id);
    if (!packageId || !s(r.title)) continue;
    const known = newestVersion.get(packageId);
    if (!known || s(r.last_modified) > s(known.last_modified)) newestVersion.set(packageId, r);
  }
  return Array.from(newestVersion.values(), (r) => {
    const title = s(r.title);
    const chamber = s(r.chamber);
    return {
      packageId: s(r.package_id),
      title,
      chamber,
      congress: s(r.congress),
      date: readHearingDate(r.held_date, r.congress) || readHearingDate(r.date_issued, r.congress),
      searchText: `${s(r.package_id)} ${title} ${chamber}`.toLowerCase(),
    };
  });
}

/** CMS uses the manufacturer name "Overall" for its own all-manufacturers total. */
const ALL_MANUFACTURERS = 'all_manufacturers';

/**
 * One entry per brand and generic name, for the newest reported year. The
 * all-manufacturers row is the drug's total; a single manufacturer's row is used
 * only when there is no total, and then the manufacturer is named.
 */
export function mapDrugSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['drugs'] {
  const byDrug = new Map<string, { drug: ExtendedSearchIndex['drugs'][number]; isTotal: boolean }>();
  for (const r of rows) {
    const brand = normalizeDisplayName(s(r.brand_name));
    const generic = normalizeDisplayName(s(r.generic_name));
    const spending = n(r.total_spending_usd);
    if (!brand || spending <= 0) continue;
    const isTotal = s(r.aggregation_level) === ALL_MANUFACTURERS;
    const manufacturer = isTotal ? '' : normalizeDisplayName(s(r.manufacturer_name));
    const year = s(r.benefit_year);
    const key = `${brand}|${generic}`.toLowerCase();
    const known = byDrug.get(key);
    const isBetter =
      !known ||
      Number(year) > Number(known.drug.year) ||
      (year === known.drug.year &&
        (isTotal !== known.isTotal ? isTotal : spending > known.drug.spending));
    if (!isBetter) continue;
    byDrug.set(key, {
      isTotal,
      drug: {
        key: brand,
        brand,
        generic,
        manufacturer,
        spending,
        year,
        searchText: `${brand} ${generic} ${manufacturer}`.toLowerCase(),
      },
    });
  }
  const drugs = Array.from(byDrug.values(), ({ drug }) => drug);
  const perBrand = new Map<string, number>();
  for (const { brand } of drugs) perBrand.set(brand, (perBrand.get(brand) ?? 0) + 1);
  return drugs.map((drug) =>
    (perBrand.get(drug.brand) ?? 0) > 1 ? { ...drug, key: `${drug.brand} (${drug.generic})` } : drug
  );
}

/** One entry per order. Correction documents are found through the order they correct. */
export function mapExecutiveOrderSearchRows(
  rows: Record<string, unknown>[]
): ExtendedSearchIndex['executiveOrders'] {
  const documents = rows
    .filter((r) => s(r.title))
    .map((r) => ({
      eoNumber: s(r.executive_order_number),
      documentNumber: s(r.document_number),
      publicationDate: s(r.publication_date).slice(0, 10),
      title: s(r.title),
      president: s(r.president_name),
      signingDate: s(r.signing_date).slice(0, 10),
    }));
  return groupOrderDocuments(documents).map(({ original, corrections }) => {
    const { eoNumber, documentNumber, title, president, signingDate } = original;
    const docNumbers = [original, ...corrections].map((d) => d.documentNumber).join(' ');
    return {
      eoNumber,
      docNumber: documentNumber,
      title,
      president,
      signingDate,
      searchText:
        `eo ${eoNumber} executive order ${eoNumber} ${docNumbers} ${title} ${president}`.toLowerCase(),
    };
  });
}

/** One entry per GAO report, counting the recommendations GAO lists as open. */
export function mapGaoSearchRows(rows: Record<string, unknown>[]): ExtendedSearchIndex['gaoRecs'] {
  const byReport = new Map<string, ExtendedSearchIndex['gaoRecs'][number]>();
  for (const r of rows) {
    const pubNum = s(r.publication_number);
    const title = s(r.publication_title);
    if (!pubNum || !title) continue;
    const report = byReport.get(pubNum) ?? {
      pubNum,
      title,
      agencies: [],
      openCount: 0,
      partlyAddressedCount: 0,
      date: s(r.publication_date).slice(0, 10),
      searchText: '',
    };
    const agency = s(r.agency);
    if (agency && !report.agencies.includes(agency)) report.agencies.push(agency);
    if (r.listed_open === true) {
      report.openCount += 1;
      if (/partially addressed/i.test(s(r.status))) report.partlyAddressedCount += 1;
    }
    byReport.set(pubNum, report);
  }
  return Array.from(byReport.values(), (report) => ({
    ...report,
    searchText: `${report.pubNum} ${report.title} ${report.agencies.join(' ')}`.toLowerCase(),
  }));
}
