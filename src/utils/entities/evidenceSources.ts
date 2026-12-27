/**
 * Names the record behind a connection. The entities data points at a row of a source table, such as
 * `spicy-regs:pudl_ex21_subsidiaries@sha256:…#{"filing":"814453/0000814453-17-000027"}`. A reader
 * needs the document that the row comes from and a link to it.
 */
import { SPICYGOV_RAW_ARCHIVE_BASE } from '../../config/catalogUrls.ts';
import { RECORD_DEFINITIONS } from '../../data/recordDefinitions.ts';
import { CROSSWALK_SYSTEM_META } from '../../data/spicyEntitiesMeta.ts';
import type { EvidenceReceipt } from '../../types/spicyEntities.ts';
import { formatCongressSession } from '../civicPrimitives.ts';
import { composeSecFilingUrl } from '../secFilingUrl.ts';

export const ARCHIVE_KEY_RE = /^(?:objects|acquisitions|raw)\/[A-Za-z0-9._/-]+$/;

const TABLE_ROW_RE = /^[a-z0-9-]+:([a-z0-9_]+)@sha256:[0-9a-f]+(?:#(.+))?$/is;
const ACCESSION_RE = /^\d{10}-\d{2}-\d{6}$/;

const SEC_SEARCH_URL = 'https://www.sec.gov/edgar/searchedgar/companysearch';
const IRS_EOS_URL = 'https://apps.irs.gov/app/eos/';
const LDA_PUBLIC_URL = 'https://lda.senate.gov/system/public/';
const FARA_URL = 'https://efile.fara.gov/ords/fara/f?p=1381:1';
const CMS_DATA_URL = 'https://data.cms.gov/';
const OPEN_PAYMENTS_URL = 'https://openpaymentsdata.cms.gov/';
const EPA_TRI_URL = 'https://enviro.epa.gov/triexplorer/tri_release.chemical';
const OPM_PLUM_URL = 'https://www.opm.gov/about-us/open-government/plum-reporting/';
const OFAC_URL = 'https://sanctionssearch.ofac.treas.gov/';
const SAM_EXCLUSIONS_URL = 'https://sam.gov/content/exclusions';
const FEC_DATA_URL = 'https://www.fec.gov/data/';
const FEC_ENFORCEMENT_URL = 'https://www.fec.gov/legal-resources/enforcement/';
const FCC_CORES_URL = 'https://apps.fcc.gov/cores/publicHome.do';
const FCC_ECFS_URL = 'https://www.fcc.gov/ecfs/';
const COURTLISTENER_URL = 'https://www.courtlistener.com/';
const REGULATIONS_URL = 'https://www.regulations.gov/';
const OPENSTATES_URL = 'https://open.pluralpolicy.com/';
const USAC_URL = 'https://opendata.usac.org/';
const GAO_PROTESTS_URL = 'https://www.gao.gov/legal/bid-protests';
const GAO_VACANCIES_URL = 'https://www.gao.gov/legal/other-legal-work/federal-vacancies-reform-act';
const CISA_GOV_URL = 'https://get.gov/';
const FDIC_URL = 'https://banks.data.fdic.gov/bankfind-suite/bankfind';
const ROR_URL = 'https://ror.org/';
const GLEIF_URL = 'https://search.gleif.org/';
const CONGRESS_URL = 'https://www.congress.gov/';
const USASPENDING_URL = 'https://www.usaspending.gov/';
const FJC_JUDGES_URL = 'https://www.fjc.gov/history/judges/search/glossary-search';

interface RecordSource {
  sourceTag: string;
  /** What the document is. The number of the record follows. */
  what: string;
  /** The part of the row's key that names the record, and the kind of ID number it is. */
  id?: [field: string, system: string];
  /** The official place to look, when the record has no address of its own. */
  href?: string;
}

const SOURCES: Readonly<Record<string, RecordSource>> = {
  pudl_ex21_subsidiaries: { sourceTag: 'SEC', what: 'List of subsidiaries in an annual report' },
  insider_transactions_form345: { sourceTag: 'SEC', what: 'Report by a company insider' },
  sec_dera_13f_managers: { sourceTag: 'SEC', what: 'Quarterly report by an investment manager' },
  sec_dera_ncen_funds: { sourceTag: 'SEC', what: 'Annual report of an investment fund' },
  sec_adv_schedule_ab: { sourceTag: 'SEC', what: 'Registration of an investment adviser', id: ['crd_number', 'sec_crd'] },
  gleif_relationships: { sourceTag: 'GLEIF', what: 'Record of the parent company', id: ['child_lei', 'lei'] },
  ror_relationships: { sourceTag: 'ROR', what: 'Record of the research organization', id: ['child', 'ror'] },
  fec_committee_history: { sourceTag: 'FEC', what: 'Registration of a political committee', id: ['committee_id', 'fec_committee'] },
  fec_relationships: { sourceTag: 'FEC', what: 'Registration of a political committee', id: ['committee_id', 'fec_committee'] },
  fec_candidate_history: { sourceTag: 'FEC', what: 'Candidate registration', id: ['candidate_id', 'fec_candidate'] },
  fec_independent_expenditures: { sourceTag: 'FEC', what: 'Independent spending report', id: ['committee_id', 'fec_committee'], href: FEC_DATA_URL },
  fec_communication_costs: { sourceTag: 'FEC', what: 'Campaign communication report', id: ['committee_id', 'fec_committee'], href: FEC_DATA_URL },
  fec_electioneering_communications: { sourceTag: 'FEC', what: 'Electioneering ad report', id: ['committee_id', 'fec_committee'], href: FEC_DATA_URL },
  fec_disbursements: { sourceTag: 'FEC', what: 'Campaign vendor payment report', id: ['committee_id', 'fec_committee'], href: FEC_DATA_URL },
  fec_enforcement: { sourceTag: 'FEC', what: 'Campaign finance enforcement case', href: FEC_ENFORCEMENT_URL },
  fec_murs: { sourceTag: 'FEC', what: 'Campaign finance enforcement case', href: FEC_ENFORCEMENT_URL },
  lobbying_filings: { sourceTag: 'Senate', what: 'Lobbying reports of the registrant', id: ['registrant_id', 'lda_registrant'] },
  lobbying_activities: { sourceTag: 'Senate', what: 'Federal lobbying report', href: LDA_PUBLIC_URL },
  lobbying_activity_lobbyists: { sourceTag: 'Senate', what: 'Lobbying report that names the lobbyist', href: LDA_PUBLIC_URL },
  lobbying_conviction_disclosures: { sourceTag: 'Senate', what: 'Lobbying conviction disclosure', href: LDA_PUBLIC_URL },
  state_lobbying: { sourceTag: 'State or Canadian lobbying', what: 'US state or Canadian lobbying disclosure' },
  state_lobbying_registrations: { sourceTag: 'State or Canadian lobbying', what: 'US state or Canadian lobbying registration' },
  state_lobbying_filings: { sourceTag: 'State or Canadian lobbying', what: 'US state or Canadian lobbying report' },
  fara_short_forms: { sourceTag: 'Justice Department', what: 'Registration of a foreign agent', id: ['registration_number', 'fara_reg'] },
  irs990_officers: { sourceTag: 'IRS', what: 'Tax return of a nonprofit', id: ['ein', 'ein'] },
  irs990_schedule_r: { sourceTag: 'IRS', what: 'Tax return of a nonprofit', id: ['filer_ein', 'ein'] },
  irs990_grants: { sourceTag: 'IRS 990 Grants', what: 'Nonprofit grant schedule on a tax return', id: ['filer_ein', 'ein'], href: IRS_EOS_URL },
  irs_form990_grants: { sourceTag: 'IRS 990 Grants', what: 'Nonprofit grant schedule on a tax return', id: ['filer_ein', 'ein'], href: IRS_EOS_URL },
  comments: { sourceTag: 'Regulations.gov', what: 'Public comment on a federal rule', href: REGULATIONS_URL },
  regulations_comments: { sourceTag: 'Regulations.gov', what: 'Public comment on a federal rule', href: REGULATIONS_URL },
  membership: { sourceTag: 'Congress', what: 'Committee list with this member', id: ['bioguide', 'bioguide'] },
  committee_assignments: { sourceTag: 'Congress', what: 'Congressional committee roster', href: CONGRESS_URL },
  witnesses: { sourceTag: 'Congress', what: 'Witness list of a hearing' },
  house_gift_travel: { sourceTag: 'Congress', what: 'Sponsored official travel disclosure' },
  senate_gift_travel: { sourceTag: 'Congress', what: 'Sponsored official travel disclosure' },
  official_travel: { sourceTag: 'Congress', what: 'Sponsored official travel disclosure' },
  judges: { sourceTag: 'Federal Judicial Center', what: 'Career of a federal judge', id: ['nid', 'fjc_nid'] },
  court_opinion_cluster_panels: { sourceTag: 'CourtListener', what: 'Court opinion panel record', href: COURTLISTENER_URL },
  courtlistener_opinions: { sourceTag: 'CourtListener', what: 'Court opinion record', href: COURTLISTENER_URL },
  court_people_educations: { sourceTag: 'CourtListener', what: 'Judge education record', href: COURTLISTENER_URL },
  court_dockets: { sourceTag: 'CourtListener', what: 'Federal court docket', href: COURTLISTENER_URL },
  court_parties: { sourceTag: 'CourtListener', what: 'Federal court party record', href: COURTLISTENER_URL },
  cms_provider_owners: { sourceTag: 'Medicare', what: 'List of owners of health care providers', href: CMS_DATA_URL },
  cms_provider_chows: { sourceTag: 'Medicare', what: 'Change of owner of a health care provider', href: CMS_DATA_URL },
  cms_ma_plan_parents: { sourceTag: 'Medicare', what: 'Medicare Advantage plan ownership list', href: CMS_DATA_URL },
  cms_open_payments: { sourceTag: 'Medicare', what: 'Drug and device maker payment report', href: OPEN_PAYMENTS_URL },
  epa_tri_facilities: { sourceTag: 'EPA', what: 'Toxics report of a facility', id: ['tri_facility_id', 'epa_tri_facility'] },
  ofac_entity_observations: { sourceTag: 'Treasury', what: 'Entry on the sanctions list', id: ['entity_id', 'ofac_uid'] },
  sam_exclusion_observations: { sourceTag: 'SAM.gov', what: 'Entry on the list of those barred from federal awards', id: ['uei', 'sam_exclusion_id'] },
  gao_bid_protests: { sourceTag: 'GAO', what: 'Federal contract protest decision', href: GAO_PROTESTS_URL },
  fcc_filings: { sourceTag: 'FCC', what: 'Federal Communications Commission filing', href: FCC_ECFS_URL },
  fcc_ecfs_filings: { sourceTag: 'FCC', what: 'Federal Communications Commission filing', href: FCC_ECFS_URL },
  // A nomination is named by its number (see nominationReceipt). Rows with any other key are GAO's.
  nominations: { sourceTag: 'GAO', what: 'Record of a nominee for a vacant federal post', href: GAO_VACANCIES_URL },
  opm_plum_positions: { sourceTag: 'OPM', what: 'Federal appointee directory', href: OPM_PLUM_URL },
  openstates_organizations: { sourceTag: 'Open States', what: 'List of legislative bodies and committees', href: OPENSTATES_URL },
  openstates_roles: { sourceTag: 'Open States', what: 'State legislature roster', href: OPENSTATES_URL },
  openstates_people: { sourceTag: 'Open States', what: 'State legislature roster', href: OPENSTATES_URL },
  state_corporate_managers: { sourceTag: 'State registry', what: 'Company registration that names its managers' },
  state_charter_mergers: { sourceTag: 'State registry', what: 'State corporate merger filing' },
  election_vendor_checkbooks: { sourceTag: 'Election records', what: 'Local election vendor payment record' },
  prime_transaction: { sourceTag: 'USAspending', what: 'Federal contract that names the parent company', href: USASPENDING_URL },
};

const DATASET_PREFIX_SOURCES: ReadonlyArray<readonly [RegExp, string, string?]> = [
  [/^(?:irs_form990_grants|irs990_grants)(?:$|_)/, 'IRS 990 Grants', IRS_EOS_URL],
  [/^irs(?:990)?_/, 'IRS 990', IRS_EOS_URL],
  [/^pudl_/, 'SEC Ex. 21', SEC_SEARCH_URL],
  [/^state_lobbying/, 'State or Canadian lobbying'],
  [/^(?:lda_|lobbying_)/, 'Senate LDA', LDA_PUBLIC_URL],
  [/^fara_/, 'Justice Department', FARA_URL],
  [/^fec_/, 'FEC', FEC_DATA_URL],
  [/^(?:courtlistener|court_)/, 'CourtListener', COURTLISTENER_URL],
  [/^regulations/, 'Regulations.gov', REGULATIONS_URL],
  [/^epa_/, 'EPA TRI', EPA_TRI_URL],
  [/^cms_/, 'Medicare', CMS_DATA_URL],
  [/^fcc_/, 'FCC', FCC_CORES_URL],
  [/^gao_/, 'GAO', GAO_PROTESTS_URL],
  [/^sec_/, 'SEC', SEC_SEARCH_URL],
  [/^gleif/, 'GLEIF', GLEIF_URL],
  [/^opm_/, 'OPM', OPM_PLUM_URL],
  [/^state_(?:charter|corporate)/, 'State registry'],
  [/^usac_/, 'USAC', USAC_URL],
  [/^openstates/, 'Open States', OPENSTATES_URL],
  [/^cisa_/, 'CISA .gov', CISA_GOV_URL],
  [/^sam_/, 'SAM.gov', SAM_EXCLUSIONS_URL],
  [/^ofac_/, 'Treasury', OFAC_URL],
];

function resolveSecHref(rest: string): string {
  const accession = /\b(\d{10}-\d{2}-\d{6})\b/.exec(rest)?.[1];
  return accession
    ? `https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(accession)}`
    : SEC_SEARCH_URL;
}

function resolveLdaHref(rest: string): string {
  const uuid = /\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i.exec(rest)?.[1];
  return uuid ? `https://lda.senate.gov/filings/public/filing/${uuid}/print/` : LDA_PUBLIC_URL;
}

function resolveGleifHref(rest: string): string {
  const lei = /\b([A-Z0-9]{20})\b/.exec(rest)?.[1];
  return lei ? `https://search.gleif.org/#/record/${lei}` : GLEIF_URL;
}

type PrefixReceiptRule = {
  sourceTag: string;
  resolveHref?: (rest: string) => string | undefined;
};

const PREFIX_RECEIPT_RULES: Readonly<Record<string, PrefixReceiptRule>> = {
  sec: { sourceTag: 'SEC EDGAR', resolveHref: resolveSecHref },
  'sec-dera': { sourceTag: 'SEC EDGAR', resolveHref: resolveSecHref },
  edgar: { sourceTag: 'SEC EDGAR', resolveHref: resolveSecHref },
  lda: { sourceTag: 'Senate LDA', resolveHref: resolveLdaHref },
  fara: { sourceTag: 'DOJ FARA', resolveHref: () => FARA_URL },
  gleif: { sourceTag: 'GLEIF', resolveHref: resolveGleifHref },
  lei: { sourceTag: 'GLEIF', resolveHref: resolveGleifHref },
  cms: { sourceTag: 'CMS', resolveHref: () => CMS_DATA_URL },
  pecos: { sourceTag: 'CMS', resolveHref: () => CMS_DATA_URL },
  ofac: { sourceTag: 'OFAC SDN', resolveHref: () => OFAC_URL },
  sdn: { sourceTag: 'OFAC SDN', resolveHref: () => OFAC_URL },
  sam: { sourceTag: 'SAM.gov', resolveHref: () => SAM_EXCLUSIONS_URL },
  state_charter: { sourceTag: 'State Charter' },
  charter: { sourceTag: 'State Charter' },
  epa: { sourceTag: 'EPA TRI', resolveHref: () => EPA_TRI_URL },
  epa_tri: { sourceTag: 'EPA TRI', resolveHref: () => EPA_TRI_URL },
  tri: { sourceTag: 'EPA TRI', resolveHref: () => EPA_TRI_URL },
  fcc: { sourceTag: 'FCC', resolveHref: () => FCC_CORES_URL },
  opm: { sourceTag: 'OPM Plum', resolveHref: () => OPM_PLUM_URL },
  plum: { sourceTag: 'OPM Plum', resolveHref: () => OPM_PLUM_URL },
  irs: { sourceTag: 'IRS 990', resolveHref: () => IRS_EOS_URL },
  irs990: { sourceTag: 'IRS 990', resolveHref: () => IRS_EOS_URL },
  fec: { sourceTag: 'FEC', resolveHref: () => FEC_DATA_URL },
  pudl: { sourceTag: 'SEC Ex. 21', resolveHref: () => SEC_SEARCH_URL },
  courtlistener: { sourceTag: 'CourtListener', resolveHref: () => COURTLISTENER_URL },
  regulations: { sourceTag: 'Regulations.gov', resolveHref: () => REGULATIONS_URL },
  openstates: { sourceTag: 'OpenStates', resolveHref: () => OPENSTATES_URL },
  usac: { sourceTag: 'USAC', resolveHref: () => USAC_URL },
  gao: { sourceTag: 'GAO', resolveHref: () => GAO_PROTESTS_URL },
  cisa: { sourceTag: 'CISA .gov', resolveHref: () => CISA_GOV_URL },
  fdic: { sourceTag: 'FDIC', resolveHref: () => FDIC_URL },
  ror: { sourceTag: 'ROR', resolveHref: () => ROR_URL },
  state_lobbying: { sourceTag: 'State or Canadian lobbying' },
  'congressional-tech': { sourceTag: 'Congressional Hearing' },
  'congress-legislators': { sourceTag: 'Congress Legislators' },
  usaspending: { sourceTag: 'USAspending', resolveHref: () => USASPENDING_URL },
  fjc: { sourceTag: 'FJC Judges', resolveHref: () => FJC_JUDGES_URL },
  'eavs-clc': { sourceTag: 'Election Checkbooks' },
};

/** The filing's own page at the SEC. Its address needs the number of the company as well. */
function secFiling(key: Record<string, unknown>): { number: string; href?: string } | null {
  const [filer, filed] = typeof key.filing === 'string' ? key.filing.split('/') : [undefined, undefined];
  const number = String(filed ?? key.accession_number ?? '');
  if (!ACCESSION_RE.test(number)) return null;
  const cik = Number(filer ?? key.issuer_cik);
  if (!Number.isSafeInteger(cik) || cik <= 0) return { number };
  return { number, href: composeSecFilingUrl(cik, number) };
}

function parseKey(text: string): Record<string, unknown> {
  if (!text.startsWith('{')) return {};
  try {
    const key: unknown = JSON.parse(text);
    return typeof key === 'object' && key !== null ? { ...key } : {};
  } catch {
    // Expected: a cut-off key still names its table.
    return {};
  }
}

const sentenceOf = (table: string): string => {
  const words = table.replace(/_/g, ' ');
  return `${words[0].toUpperCase()}${words.slice(1)}`;
};

function resolveFallbackTableSource(table: string): RecordSource {
  const low = table.toLowerCase();
  for (const [pattern, sourceTag, href] of DATASET_PREFIX_SOURCES) {
    if (pattern.test(low)) return { sourceTag, what: sentenceOf(table), href };
  }
  return { sourceTag: 'Public record', what: sentenceOf(table) };
}

const NOMINATION_KEY_RE = /^(\d+)-pn-(.+)$/i;

/** "Nomination PN12-1, 119th Congress" */
function nominationNameOf(key: string): string | undefined {
  const [, congress, number] = NOMINATION_KEY_RE.exec(key) ?? [];
  return number && `Nomination PN${number}, ${formatCongressSession(Number(congress))}`;
}

const ENDED_BY = ';ended-by=';

/**
 * How we know that a Senate-confirmed appointment ended. The nomination itself never says so, and the
 * end is the day by which the person had left, so the note names the record that shows it.
 */
const END_NOTES: Readonly<Record<string, (record: string) => string>> = {
  'named-departed': (record) => `Had left by the day the Senate received ${record}, which says so.`,
  'named-replaced': (record) => `Had left by the day the Senate confirmed a successor, in ${record}.`,
  'next-holder': (record) => `Had left by the day the Senate confirmed the next holder, in ${record}.`,
  'fjc-service': () => 'The end is from the judge’s service record at the Federal Judicial Center.',
};

function describeEnd(ending: string): string {
  const [, rule, record] = /^([^:]*):?(.*)$/s.exec(ending) ?? [];
  const name = nominationNameOf(record)?.replace(/^N/, 'n') ?? 'a later nomination';
  return Object.hasOwn(END_NOTES, rule) ? END_NOTES[rule](name) : 'The end is from a later record.';
}

/** The receipt for a row of a source table, or nothing when the text points at something else. */
export function receiptOfTableRow(rawLocator: string): EvidenceReceipt | null {
  const endAt = rawLocator.lastIndexOf(ENDED_BY);
  if (endAt >= 0) {
    const start = receiptOfTableRow(rawLocator.slice(0, endAt));
    return start && { ...start, rawLocator, label: `${start.label}. ${describeEnd(rawLocator.slice(endAt + ENDED_BY.length))}` };
  }
  const match = TABLE_ROW_RE.exec(rawLocator);
  if (!match) return null;
  const [, table, keyText = ''] = match;
  const nomination = table === 'nominations' ? nominationNameOf(keyText) : undefined;
  if (nomination) {
    return {
      rawLocator,
      isTableRow: true,
      sourceTag: 'Congress.gov',
      label: nomination,
      href: RECORD_DEFINITIONS.nomination.officialPage?.(keyText)?.url,
    };
  }
  const key = parseKey(keyText);
  if (key.jurisdiction === 'CA-FED') {
    return { rawLocator, isTableRow: true, sourceTag: 'Canadian lobbying', label: 'Registry of Lobbyists of the Government of Canada' };
  }
  const source: RecordSource = SOURCES[table] ?? resolveFallbackTableSource(table);
  const filing = secFiling(key);
  if (filing) {
    return {
      rawLocator,
      isTableRow: true,
      sourceTag: source.sourceTag,
      label: `${source.what}, filing ${filing.number}`,
      href: filing.href,
    };
  }
  const [field, system] = source.id ?? [];
  const id = field && typeof key[field] === 'string' ? key[field] : '';
  const meta = system ? CROSSWALK_SYSTEM_META[system] : undefined;
  return {
    rawLocator,
    isTableRow: true,
    sourceTag: source.sourceTag,
    label: id ? `${source.what}, ${id.replace(/^https:\/\//, '')}` : source.what,
    href: (id && meta?.url?.(id)) || source.href,
  };
}

/**
 * Parse a verbatim `relationship_episodes.evidence_locator` string into a structured
 * primary-source receipt with a safe HTTPS link. Never emits unsafe URL schemes.
 */
export function parseEvidenceLocator(
  rawLocator: string,
  archiveBase = SPICYGOV_RAW_ARCHIVE_BASE
): EvidenceReceipt {
  const trimmed = rawLocator.trim();
  if (!trimmed) {
    return { rawLocator: '', sourceTag: 'Filing', label: 'Empty locator' };
  }
  if (/^https:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      if (u.protocol === 'https:' && !u.username && !u.password) {
        const host = u.hostname.replace(/^www\./, '');
        return {
          rawLocator: trimmed,
          sourceTag: host.toUpperCase().split('.')[0] || 'HTTPS',
          label: `${host}${u.pathname}${u.search ? '…' : ''}`,
          href: u.href,
        };
      }
    } catch {
      // Expected: malformed https locator falls through to a plain non-link receipt.
    }
  }
  if (ARCHIVE_KEY_RE.test(trimmed) && !trimmed.includes('..')) {
    const cleanBase = archiveBase.endsWith('/') ? archiveBase : `${archiveBase}/`;
    return {
      rawLocator: trimmed,
      sourceTag: 'Archive',
      label: trimmed,
      href: `${cleanBase}${trimmed.replace(/^raw\//, '')}`,
    };
  }
  const tableRow = receiptOfTableRow(trimmed);
  if (tableRow) return tableRow;
  const prefixMatch = /^([a-z0-9_-]{2,24})[:/|](.+)$/i.exec(trimmed);
  if (prefixMatch) {
    const prefix = prefixMatch[1].toLowerCase();
    const rest = prefixMatch[2].trim();
    if (prefix === 'spicy-regs') {
      const dataset = rest.split(/[@#]/, 1)[0].trim();
      const fallback = resolveFallbackTableSource(dataset || rest);
      return { rawLocator: trimmed, sourceTag: fallback.sourceTag, label: fallback.what, href: fallback.href };
    }
    const rule = PREFIX_RECEIPT_RULES[prefix];
    if (rule) {
      return {
        rawLocator: trimmed,
        sourceTag: rule.sourceTag,
        label: rest,
        href: rule.resolveHref ? rule.resolveHref(rest) : undefined,
      };
    }
    return { rawLocator: trimmed, sourceTag: prefix.toUpperCase(), label: rest };
  }
  return { rawLocator: trimmed, sourceTag: 'Filing', label: trimmed };
}
