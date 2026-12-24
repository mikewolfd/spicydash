/**
 * Names the record behind a connection. The entities data points at a row of a source table, such as
 * `spicy-regs:pudl_ex21_subsidiaries@sha256:…#{"filing":"814453/0000814453-17-000027"}`. A reader
 * needs the document that the row comes from and a link to it.
 */
import { RECORD_DEFINITIONS } from '../../data/recordDefinitions.ts';
import { CROSSWALK_SYSTEM_META } from '../../data/spicyEntitiesMeta.ts';
import type { EvidenceReceipt } from '../../types/spicyEntities.ts';
import { formatCongressSession } from '../civicPrimitives.ts';

const TABLE_ROW_RE = /^[a-z0-9-]+:([a-z0-9_]+)@sha256:[0-9a-f]+#(.+)$/is;
const ACCESSION_RE = /^\d{10}-\d{2}-\d{6}$/;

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
  lobbying_filings: { sourceTag: 'Senate', what: 'Lobbying reports of the registrant', id: ['registrant_id', 'lda_registrant'] },
  lobbying_activity_lobbyists: { sourceTag: 'Senate', what: 'Lobbying report that names the lobbyist', href: 'https://lda.senate.gov/system/public/' },
  fara_short_forms: { sourceTag: 'Justice Department', what: 'Registration of a foreign agent', id: ['registration_number', 'fara_reg'] },
  irs990_officers: { sourceTag: 'IRS', what: 'Tax return of a nonprofit', id: ['ein', 'ein'] },
  irs990_schedule_r: { sourceTag: 'IRS', what: 'Tax return of a nonprofit', id: ['filer_ein', 'ein'] },
  membership: { sourceTag: 'Congress', what: 'Committee list with this member', id: ['bioguide', 'bioguide'] },
  witnesses: { sourceTag: 'Congress', what: 'Witness list of a hearing' },
  judges: { sourceTag: 'Federal Judicial Center', what: 'Career of a federal judge', id: ['nid', 'fjc_nid'] },
  cms_provider_owners: { sourceTag: 'Medicare', what: 'List of owners of health care providers', href: 'https://data.cms.gov/' },
  cms_provider_chows: { sourceTag: 'Medicare', what: 'Change of owner of a health care provider', href: 'https://data.cms.gov/' },
  epa_tri_facilities: { sourceTag: 'EPA', what: 'Toxics report of a facility', id: ['tri_facility_id', 'epa_tri_facility'] },
  ofac_entity_observations: { sourceTag: 'Treasury', what: 'Entry on the sanctions list', id: ['entity_id', 'ofac_uid'] },
  sam_exclusion_observations: { sourceTag: 'SAM.gov', what: 'Entry on the list of those barred from federal awards', id: ['uei', 'sam_exclusion_id'] },
  openstates_organizations: { sourceTag: 'Open States', what: 'List of state legislatures' },
  state_corporate_managers: { sourceTag: 'State registry', what: 'Company registration that names its managers' },
  prime_transaction: { sourceTag: 'USAspending', what: 'Federal contract that names the parent company', href: 'https://www.usaspending.gov/' },
};

/** The filing's own page at the SEC. Its address needs the number of the company as well. */
function secFiling(key: Record<string, unknown>): { number: string; href?: string } | null {
  const [filer, filed] = typeof key.filing === 'string' ? key.filing.split('/') : [undefined, undefined];
  const number = String(filed ?? key.accession_number ?? '');
  if (!ACCESSION_RE.test(number)) return null;
  const cik = Number(filer ?? key.issuer_cik);
  if (!Number.isSafeInteger(cik) || cik <= 0) return { number };
  return { number, href: `https://www.sec.gov/Archives/edgar/data/${cik}/${number.replace(/-/g, '')}/${number}-index.htm` };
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

/** The receipt for a row of a source table, or nothing when the text points at something else. */
export function receiptOfTableRow(rawLocator: string): EvidenceReceipt | null {
  const match = TABLE_ROW_RE.exec(rawLocator);
  if (!match) return null;
  const [, table, keyText] = match;
  const nomination = table === 'nominations' ? /^(\d+)-pn-(.+)$/i.exec(keyText) : null;
  if (nomination) {
    const [, congress, number] = nomination;
    return {
      rawLocator,
      isTableRow: true,
      sourceTag: 'Congress.gov',
      label: `Nomination PN${number}, ${formatCongressSession(Number(congress))}`,
      href: RECORD_DEFINITIONS.nomination.officialPage?.(keyText)?.url,
    };
  }
  const source: RecordSource = SOURCES[table] ?? { sourceTag: 'Public record', what: sentenceOf(table) };
  const key = parseKey(keyText);
  const filing = secFiling(key);
  if (filing) return { rawLocator, isTableRow: true, sourceTag: source.sourceTag, label: `${source.what}, filing ${filing.number}`, href: filing.href };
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
