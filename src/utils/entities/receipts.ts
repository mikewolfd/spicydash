import { SPICYGOV_RAW_ARCHIVE_BASE } from '../../config/catalogUrls.ts';
import type { EvidenceReceipt } from '../../types/spicyEntities.ts';

export const ARCHIVE_KEY_RE = /^(?:objects|acquisitions|raw)\/[A-Za-z0-9._/-]+$/;

type PrefixReceiptRule = {
  sourceTag: string;
  resolveHref?: (rest: string) => string | undefined;
};

const SEC_SEARCH_URL = 'https://www.sec.gov/edgar/searchedgar/companysearch';
const IRS_EOS_URL = 'https://apps.irs.gov/app/eos/';
const LDA_PUBLIC_URL = 'https://lda.senate.gov/system/public/';
const FARA_URL = 'https://efile.fara.gov/ords/fara/f?p=1381:1';
const CMS_DATA_URL = 'https://data.cms.gov/';
const EPA_TRI_URL = 'https://enviro.epa.gov/triexplorer/tri_release.chemical';
const OPM_PLUM_URL = 'https://www.opm.gov/about-us/open-government/plum-reporting/';
const OFAC_URL = 'https://sanctionssearch.ofac.treas.gov/';
const SAM_EXCLUSIONS_URL = 'https://sam.gov/content/exclusions';
const FEC_DATA_URL = 'https://www.fec.gov/data/';
const FCC_CORES_URL = 'https://apps.fcc.gov/cores/publicHome.do';
const COURTLISTENER_URL = 'https://www.courtlistener.com/';
const REGULATIONS_URL = 'https://www.regulations.gov/';
const OPENSTATES_URL = 'https://open.pluralpolicy.com/';
const USAC_URL = 'https://opendata.usac.org/';
const GAO_PROTESTS_URL = 'https://www.gao.gov/legal/bid-protests';
const CISA_GOV_URL = 'https://get.gov/';
const FDIC_URL = 'https://banks.data.fdic.gov/bankfind-suite/bankfind';
const ROR_URL = 'https://ror.org/';
const GLEIF_URL = 'https://search.gleif.org/';
const CONGRESS_URL = 'https://www.congress.gov/';
const USASPENDING_URL = 'https://www.usaspending.gov/';
const FJC_JUDGES_URL = 'https://www.fjc.gov/history/judges/search/glossary-search';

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
  state_lobbying: { sourceTag: 'State Lobbying' },
  'congressional-tech': { sourceTag: 'Congressional Hearing' },
  'congress-legislators': { sourceTag: 'Congress Legislators' },
  usaspending: { sourceTag: 'USAspending', resolveHref: () => USASPENDING_URL },
  fjc: { sourceTag: 'FJC Judges', resolveHref: () => FJC_JUDGES_URL },
  'eavs-clc': { sourceTag: 'Election Checkbooks' },
};

const SPICY_REGS_DATASET_RULES: ReadonlyArray<
  readonly [RegExp, string, ((rest: string) => string | undefined)?]
> = [
  [/^(?:irs_form990_grants|irs990_grants)(?:$|_)/, 'IRS 990 Grants', () => IRS_EOS_URL],
  [/^irs(?:990)?_/, 'IRS 990', () => IRS_EOS_URL],
  [/^pudl_/, 'SEC Ex. 21', () => SEC_SEARCH_URL],
  [/^state_lobbying/, 'State Lobbying'],
  [/^(?:lda_|lobbying_)/, 'Senate LDA', resolveLdaHref],
  [/^fara_/, 'DOJ FARA', () => FARA_URL],
  [/^fec_/, 'FEC', () => FEC_DATA_URL],
  [/^(?:courtlistener|court_)/, 'CourtListener', () => COURTLISTENER_URL],
  [/^(?:regulations|comments$)/, 'Regulations.gov', () => REGULATIONS_URL],
  [/^epa_tri|^epa_/, 'EPA TRI', () => EPA_TRI_URL],
  [/^cms_/, 'CMS', () => CMS_DATA_URL],
  [/^fcc_/, 'FCC', () => FCC_CORES_URL],
  [/^gao_/, 'GAO', () => GAO_PROTESTS_URL],
  [/^sec_/, 'SEC EDGAR', resolveSecHref],
  [/^gleif/, 'GLEIF', resolveGleifHref],
  [/^opm_/, 'OPM Plum', () => OPM_PLUM_URL],
  [/^state_(?:charter|corporate)/, 'State Charter'],
  [/^usac_/, 'USAC', () => USAC_URL],
  [/^openstates/, 'OpenStates', () => OPENSTATES_URL],
  [/^cisa_/, 'CISA .gov', () => CISA_GOV_URL],
  [/^sam_/, 'SAM.gov', () => SAM_EXCLUSIONS_URL],
  [/^ofac_/, 'OFAC SDN', () => OFAC_URL],
  [/^(?:nominations|committee_assignments)$/, 'Congress.gov', () => CONGRESS_URL],
];

function parseSpicyRegsLocator(rawLocator: string, rest: string): EvidenceReceipt {
  const dataset = rest.split(/[@#]/, 1)[0].trim().toLowerCase();
  const displayLabel = dataset ? dataset.replace(/_/g, ' ') : rest;
  for (const [pattern, sourceTag, resolveHref] of SPICY_REGS_DATASET_RULES) {
    if (pattern.test(dataset)) {
      return {
        rawLocator,
        sourceTag,
        label: displayLabel,
        href: resolveHref ? resolveHref(rest) : undefined,
      };
    }
  }
  return { rawLocator, sourceTag: 'Public Filing', label: displayLabel };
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
  const prefixMatch = /^([a-z0-9_-]{2,24})[:/|](.+)$/i.exec(trimmed);
  if (prefixMatch) {
    const prefix = prefixMatch[1].toLowerCase();
    const rest = prefixMatch[2].trim();
    if (prefix === 'spicy-regs') {
      return parseSpicyRegsLocator(trimmed, rest);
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
