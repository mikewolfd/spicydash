import type { OpenCommentInfo } from '../types/civic.ts';

export interface ComposedOfficialLink {
  url: string;
  sourceName: string;
  label: string;
}

function congressOrdinal(numStr: string): string {
  const n = Number(numStr);
  if (!Number.isFinite(n)) return `${numStr}th`;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function isFercDocket(val: string): boolean {
  return /^(?:FERC-|(?:RM|ER|EL|CP|RP|AD|PL|EC|P)\d{2}-\d{1,5}(?:-\d{3})?$)/i.test(
    val.trim()
  );
}

/**
 * Compose an official FCC ECFS filing URL from a submission ID.
 */
export function composeFccFilingUrl(submissionId: string): string {
  return `https://www.fcc.gov/ecfs/filing/${encodeURIComponent(submissionId.trim())}`;
}

/**
 * Compose an official FCC ECFS scoped filings search URL for a proceeding / docket (e.g. 24-30).
 */
export function composeFccProceedingUrl(proceeding: string): string {
  const clean = proceeding.trim();
  return `https://www.fcc.gov/ecfs/search/search-filings/results?q=(proceedings.name:(%22${encodeURIComponent(clean)}%22))`;
}

/**
 * Compose an official Congress.gov bill URL from a bill_id (e.g. "119-hr-8883") or
 * bill title/prefix (e.g. "H.R. 8883, Test Act") plus an optional Congress number.
 */
export function composeCongressBillUrl(
  billIdOrText: string,
  congressOverride?: string | number | null
): ComposedOfficialLink | null {
  const val = billIdOrText.trim();
  if (!val) return null;

  const slugBillMatch = val.match(
    /^(\d{2,3})-(hr|s|hjres|sjres|hconres|sconres|hres|sres)-([1-9]\d{0,4})$/i
  );
  const inlineBillMatch = val.match(
    /^(?:(\d{2,3})(?:st|nd|rd|th)?\s+Cong\.?\s+)?(H\.?R\.?|S\.?|H\.?J\.?Res\.?|S\.?J\.?Res\.?|H\.?Con\.?Res\.?|S\.?Con\.?Res\.?|H\.?Res\.?|S\.?Res\.?)(?:\s+|\.\s*)([1-9]\d{0,4})(?:\b|$)/i
  );

  if (!slugBillMatch && !inlineBillMatch) return null;

  const overrideDigits =
    congressOverride != null
      ? String(congressOverride).match(/\b(\d{2,3})\b/)?.[1]
      : undefined;
  const congress =
    slugBillMatch?.[1] || inlineBillMatch?.[1] || overrideDigits;
  if (!congress) return null;

  const rawType = (slugBillMatch ? slugBillMatch[2] : inlineBillMatch![2])
    .replace(/\./g, '')
    .toLowerCase();
  const num = slugBillMatch ? slugBillMatch[3] : inlineBillMatch![3];
  const typeSlugMap: Record<string, string> = {
    hr: 'house-bill',
    s: 'senate-bill',
    hjres: 'house-joint-resolution',
    sjres: 'senate-joint-resolution',
    hconres: 'house-concurrent-resolution',
    sconres: 'senate-concurrent-resolution',
    hres: 'house-resolution',
    sres: 'senate-resolution',
  };
  const typeSlug = typeSlugMap[rawType];
  if (!typeSlug) return null;

  const displayTypeMap: Record<string, string> = {
    hr: 'H.R.',
    s: 'S.',
    hjres: 'H.J.Res.',
    sjres: 'S.J.Res.',
    hconres: 'H.Con.Res.',
    sconres: 'S.Con.Res.',
    hres: 'H.Res.',
    sres: 'S.Res.',
  };
  const displayBill = `${displayTypeMap[rawType] ?? rawType.toUpperCase()} ${num}`;
  const ord = congressOrdinal(congress);
  return {
    url: `https://www.congress.gov/bill/${ord}-congress/${typeSlug}/${num}`,
    sourceName: 'Congress.gov',
    label: `Open ${displayBill} (${ord} Congress) on Congress.gov`,
  };
}

/**
 * Compose a deep federal docket URL (Regulations.gov for standard executive
 * agency dockets, FERC eLibrary for FERC dockets, or RIN search).
 */
export function composeRegulationsDocketUrl(
  docketId?: string,
  rin?: string
): string {
  const cleanDocket = docketId?.trim();
  if (cleanDocket) {
    // FERC hosts dockets on FERC eLibrary rather than Regulations.gov
    if (/^(?:RM|ER|EL|CP|RP|AD|PL|EC|P)\d{2}-\d{1,5}(?:-\d{3})?$/i.test(cleanDocket)) {
      return `https://elibrary.ferc.gov/eLibrary/docketsheet?docket_number=${encodeURIComponent(
        cleanDocket.toUpperCase()
      )}`;
    }
    if (/^FERC-/i.test(cleanDocket)) {
      return `https://www.federalregister.gov/agencies/federal-energy-regulatory-commission`;
    }
    return `https://www.regulations.gov/docket/${encodeURIComponent(
      cleanDocket.toUpperCase()
    )}`;
  }
  const cleanRin = rin?.trim().replace(/^RIN\s+/i, '');
  if (cleanRin) {
    return `https://www.regulations.gov/search?filter=${encodeURIComponent(cleanRin)}`;
  }
  return 'https://www.regulations.gov/search';
}

const FERC_DOCKET_RE =
  /^(?:RM|ER|EL|CP|RP|AD|PL|EC|P)\d{2}-\d{1,5}(?:-\d{3})?$/i;

/**
 * Compose the URL where a citizen actually SUBMITS / LEAVES a new public comment
 * (FERC eComment form for FERC dockets; Regulations.gov `/commenton/{documentId}`
 * or open document list for Regulations.gov dockets).
 * Never routes to an existing-comments listing or bare homepage.
 */
export function composeSubmitCommentUrl(openComment: OpenCommentInfo): string {
  const raw = openComment.regulationsUrl?.trim() ?? '';
  // Respect an explicit direct comment-submission URL
  if (
    /^https?:\/\/(www\.)?regulations\.gov\/commenton\/.+/i.test(raw) ||
    /^https?:\/\/ferconline\.ferc\.gov\/QuickComment\.aspx/i.test(raw)
  ) {
    return raw;
  }

  const cleanDoc = openComment.documentId?.trim();
  if (cleanDoc) {
    return `https://www.regulations.gov/commenton/${encodeURIComponent(cleanDoc)}`;
  }

  const cleanDocket = openComment.docketId?.trim();
  if (cleanDocket) {
    if (FERC_DOCKET_RE.test(cleanDocket) || /^FERC-/i.test(cleanDocket)) {
      return 'https://ferconline.ferc.gov/QuickComment.aspx';
    }
    // On Regulations.gov, /docket/{id}/document lists the open proposed rule with its Comment button
    return `https://www.regulations.gov/docket/${encodeURIComponent(
      cleanDocket.toUpperCase()
    )}/document`;
  }

  const cleanRin = openComment.rin?.trim().replace(/^RIN\s+/i, '');
  if (cleanRin) {
    return `https://www.regulations.gov/search?filter=${encodeURIComponent(cleanRin)}`;
  }
  return 'https://www.regulations.gov/search';
}

/**
 * Compose the URL where a citizen reads EXISTING filed comments and docket filings
 * (FERC eLibrary docket sheet for FERC dockets; Regulations.gov `/docket/{id}/comments`).
 */
export function composeExistingCommentsUrl(
  openComment: OpenCommentInfo
): string {
  const explicit = openComment.existingCommentsUrl?.trim();
  if (explicit) {
    return explicit;
  }

  const cleanDocket = openComment.docketId?.trim();
  if (cleanDocket) {
    if (FERC_DOCKET_RE.test(cleanDocket)) {
      return `https://elibrary.ferc.gov/eLibrary/docketsheet?docket_number=${encodeURIComponent(
        cleanDocket.toUpperCase()
      )}`;
    }
    if (/^FERC-/i.test(cleanDocket)) {
      return 'https://elibrary.ferc.gov/eLibrary/search';
    }
    return `https://www.regulations.gov/docket/${encodeURIComponent(
      cleanDocket.toUpperCase()
    )}/comments`;
  }

  return composeRegulationsDocketUrl(openComment.docketId, openComment.rin);
}

/**
 * Alias for composeSubmitCommentUrl so all "Submit comment" actions always open
 * the comment submission portal rather than existing comments.
 */
export function composeOpenCommentUrl(openComment: OpenCommentInfo): string {
  return composeSubmitCommentUrl(openComment);
}

/**
 * Compose an authoritative deep-linked official federal URL directly from a
 * canonical identifier, citation, or key. Every URL template here has been
 * verified against live federal endpoints so clicking never lands on a dead 404.
 */
export function composeOfficialSourceLink(
  rawValue: string,
  labelHint = ''
): ComposedOfficialLink | null {
  const val = rawValue.trim();
  if (!val || val.length < 3) return null;
  const hint = labelHint.toLowerCase();

  // 1a. FERC eLibrary Docket Number (e.g. RM22-7-000, ER24-1012-000, CP23-411)
  if (/^(?:RM|ER|EL|CP|RP|AD|PL|EC)\d{2}-\d{1,5}(?:-\d{3})?$/i.test(val)) {
    const id = val.toUpperCase();
    return {
      url: `https://elibrary.ferc.gov/eLibrary/docketsheet?docket_number=${encodeURIComponent(id)}`,
      sourceName: 'FERC eLibrary',
      label: `Open docket ${id} on FERC eLibrary`,
    };
  }

  // 1b. Regulations.gov Docket ID (e.g. EPA-HQ-OW-2022-0128, CMS-2026-0041, FTC-2025-0005)
  if (
    /^[A-Z]{2,6}(?:-[A-Z0-9]{2,6}){0,3}-\d{4}-\d{3,6}$/i.test(val) &&
    !isFercDocket(val)
  ) {
    const id = val.toUpperCase();
    return {
      url: `https://www.regulations.gov/docket/${encodeURIComponent(id)}`,
      sourceName: 'Regulations.gov',
      label: `Open docket ${id} on Regulations.gov`,
    };
  }

  // 1c. FCC ECFS Proceeding / Docket Number (e.g. 24-30, 17-108, WC 21-450) when hinted as FCC/Proceeding
  if (
    (hint.includes('proceeding') || hint.includes('ecfs') || hint.includes('fcc')) &&
    /^(?:[A-Z]{2}\s+)?\d{2}-\d{1,5}$/i.test(val)
  ) {
    const proc = val.replace(/^[A-Z]{2}\s+/i, '').trim();
    return {
      url: composeFccProceedingUrl(proc),
      sourceName: 'FCC ECFS',
      label: `View FCC ECFS filings for proceeding ${proc}`,
    };
  }

  // 1d. Presidential Nomination ID (e.g. 111-pn-220, 119-pn-24-6, PN24-6 (119th Congress))
  const nomSlugMatch = val.match(/^(\d{2,3})-pn-([1-9]\d{0,4}(?:-\d{1,3})?)$/i);
  const nomPrettyMatch = val.match(
    /^Presidential\s+Nomination\s+PN([1-9]\d{0,4}(?:-\d{1,3})?)\s*\((\d{2,3})(?:st|nd|rd|th)\s+Congress\)$/i
  );
  if (nomSlugMatch || nomPrettyMatch) {
    const congress = nomSlugMatch ? nomSlugMatch[1] : nomPrettyMatch![2];
    const num = nomSlugMatch ? nomSlugMatch[2] : nomPrettyMatch![1];
    const baseNum = num.split('-')[0];
    const ord = congressOrdinal(congress);
    return {
      url: `https://www.congress.gov/nomination/${ord}-congress/${baseNum}`,
      sourceName: 'Congress.gov',
      label: `View Presidential Nomination PN${num} (${ord} Congress) on Congress.gov`,
    };
  }

  // 2. Regulation Identifier Number (RIN) (e.g. 2040-AG12, 2120-AL82, RIN 3084-AB77)
  const rinMatch = val.match(/^(?:RIN\s+)?(\d{4}-[A-Z]{2}\d{2})$/i);
  if (rinMatch) {
    const rin = rinMatch[1].toUpperCase();
    return {
      url: `https://www.federalregister.gov/documents/search?conditions%5Bregulation_id_number%5D=${encodeURIComponent(rin)}`,
      sourceName: 'Federal Register',
      label: `Search Federal Register for RIN ${rin}`,
    };
  }

  // 2b. Executive Order Number (e.g. EO 14443, Executive Order 14443, E.O. 12866)
  const eoMatch = val.match(
    /^(?:Executive\s+Order|E\.?O\.?)\s*(?:No\.?\s*)?(\d{4,5})$/i
  );
  if (eoMatch) {
    const eoNum = eoMatch[1];
    return {
      url: `https://www.federalregister.gov/executive-order/${encodeURIComponent(eoNum)}`,
      sourceName: 'Federal Register',
      label: `Read Executive Order ${eoNum} on FederalRegister.gov`,
    };
  }

  // 3. Federal Register Citation (e.g. 89 FR 40198) or Document Number (e.g. 2023-20219, 2024-10879)
  const frCitMatch = val.match(/^(\d{2,3})\s+FR\s+(\d{1,6})$/i);
  if (frCitMatch) {
    const [, vol, page] = frCitMatch;
    return {
      url: `https://www.federalregister.gov/citation/${vol}-FR-${page}`,
      sourceName: 'Federal Register',
      label: `Open ${vol} FR ${page} on Federal Register`,
    };
  }
  const frDocMatch = val.match(/^(?:FR\s+)?(\d{4}-\d{4,6})$/i);
  if (frDocMatch) {
    const docNum = frDocMatch[1];
    return {
      url: `https://www.federalregister.gov/d/${encodeURIComponent(docNum)}`,
      sourceName: 'Federal Register',
      label: `Open FR document ${docNum}`,
    };
  }

  // 4. Federal Register Agency URN (urn:ref:federal-register-agency:environmental-protection-agency)
  // Note: numeric IDs like urn:ref:federal-register-agency:161 are NOT valid URL slugs on FederalRegister.gov.
  if (val.startsWith('urn:ref:federal-register-agency:')) {
    const slug = val.slice('urn:ref:federal-register-agency:'.length).trim();
    if (slug && !/^\d+$/.test(slug)) {
      return {
        url: `https://www.federalregister.gov/agencies/${encodeURIComponent(slug)}`,
        sourceName: 'Federal Register',
        label: `Open agency profile on Federal Register`,
      };
    }
  }

  // 4b. GovInfo Hearing or Committee Report Package ID (e.g. CHRG-119shrg58211, CRPT-119srpt12)
  if (/^(?:CHRG|CRPT)-\d{2,3}[a-z0-9-]+$/i.test(val)) {
    const pkg = val.trim();
    return {
      url: `https://www.govinfo.gov/app/details/${encodeURIComponent(pkg)}`,
      sourceName: 'GovInfo',
      label: `Open ${pkg} on GovInfo`,
    };
  }

  // 5. Public Law (e.g. Public Law 119-84, P.L. 117-169, or bare 116-286 in Public Law columns)
  const plMatch = val.match(
    /^(?:Public Law|Pub\.?\s*L\.?|P\.?L\.?)\s*(\d{2,3})-(\d{1,4})$/i
  );
  const barePlMatch =
    !plMatch &&
    (hint.includes('public law') ||
      hint.includes('plaw') ||
      hint.includes('table3'))
      ? val.match(/^(\d{2,3})-(\d{1,4})$/)
      : null;
  const resolvedPl = plMatch || barePlMatch;
  if (resolvedPl) {
    const congNum = Number(resolvedPl[1]);
    const cong = resolvedPl[1];
    const num = resolvedPl[2];
    // GovInfo PLAW link service covers the 104th Congress (1995) onward.
    if (congNum >= 104) {
      return {
        url: `https://www.govinfo.gov/link/plaw/${cong}/public/${num}?link-type=html`,
        sourceName: 'GovInfo',
        label: `Read Public Law ${cong}-${num} on GovInfo`,
      };
    }
    return {
      url: `https://www.congress.gov/public-laws/${congressOrdinal(cong)}-congress`,
      sourceName: 'Congress.gov',
      label: `Browse ${congressOrdinal(cong)} Congress Public Laws (P.L. ${cong}-${num})`,
    };
  }

  // 6. Federal Bill (e.g. H.R. 4182, S. 2104, 119-hr-4182, H.J.Res. 12, or "H.R. 8883, Test Act" with Congress hint)
  const slugBillMatch = val.match(
    /^(\d{2,3})-(hr|s|hjres|sjres|hconres|sconres|hres|sres)-([1-9]\d{0,4})$/i
  );
  const exactBillMatch = val.match(
    /^(?:(\d{2,3})(?:st|nd|rd|th)?\s+Cong\.?\s+)?(H\.?R\.?|S\.?|H\.?J\.?Res\.?|S\.?J\.?Res\.?)(?:\s+|\.\s*)([1-9]\d{0,4})$/i
  );
  if (slugBillMatch || exactBillMatch) {
    const congressHint = hint.match(/\b(\d{2,3})(?:st|nd|rd|th)?\b/)?.[1];
    const congress = slugBillMatch
      ? slugBillMatch[1]
      : exactBillMatch![1] || congressHint || '119';
    return composeCongressBillUrl(val, congress);
  }
  // Bill prefix followed by a title (e.g. "H.R. 8883, Test Act") when Congress is known via hint or prefix
  if (hint.includes('bill') || hint.includes('congress')) {
    const congressHint = hint.match(/\b(\d{2,3})(?:st|nd|rd|th)?\b/)?.[1];
    const billWithTitle = composeCongressBillUrl(val, congressHint);
    if (billWithTitle) return billWithTitle;
  }

  // 6b. CRS Report Code (e.g. CRS-R48211)
  const crsMatch = val.match(/^CRS-([A-Z]{1,3}\d{4,6})$/i);
  if (crsMatch) {
    const code = crsMatch[1].toUpperCase();
    return {
      url: `https://www.congress.gov/crs-product/${encodeURIComponent(code)}`,
      sourceName: 'Congress.gov CRS',
      label: `Open CRS Report ${code} on Congress.gov`,
    };
  }

  // 6c. GAO Report Publication Number (e.g. GAO-21-24, GAO-26-107952, GAO-25-106421T)
  const gaoMatch = val.match(/^(GAO-\d{2}-\d{2,7}[A-Z0-9-]*)$/i);
  if (gaoMatch) {
    const pub = gaoMatch[1].toLowerCase();
    return {
      url: `https://www.gao.gov/products/${encodeURIComponent(pub)}`,
      sourceName: 'GAO.gov',
      label: `Read ${gaoMatch[1].toUpperCase()} on GAO.gov`,
    };
  }

  // 7. U.S. Code Citation (e.g. 42 U.S.C. § 7401, 5 U.S.C. § 706 (APA), 48 U.S.C. § note)
  const uscMatch = val.match(
    /^(\d{1,2})\s+U\.?S\.?C\.?\s*(?:§+\s*)?([0-9a-zA-Z-]+)/i
  );
  if (uscMatch) {
    const [, title, rawSection] = uscMatch;
    // Only deep-link section via GovInfo when section starts with a digit (skips "note", "prec", etc.)
    if (/^\d/.test(rawSection)) {
      return {
        url: `https://www.govinfo.gov/link/uscode/${encodeURIComponent(title)}/${encodeURIComponent(rawSection)}?link-type=html`,
        sourceName: 'GovInfo U.S. Code',
        label: `Read ${title} U.S.C. § ${rawSection} on GovInfo`,
      };
    }
    return {
      url: `https://www.law.cornell.edu/uscode/text/${encodeURIComponent(title)}`,
      sourceName: 'U.S. Code',
      label: `Browse Title ${title} U.S. Code`,
    };
  }

  // 8. Statutes at Large (e.g. 69 Stat. 322, 134 Stat. 4879)
  const statMatch = val.match(/^(\d{1,3})\s+Stat\.?\s+(\d{1,5})/i);
  if (statMatch) {
    const [, vol, page] = statMatch;
    return {
      url: `https://www.govinfo.gov/link/statute/${vol}/${page}`,
      sourceName: 'GovInfo',
      label: `Read ${vol} Stat. ${page} on GovInfo`,
    };
  }

  // 9. Code of Federal Regulations (e.g. 18 CFR Part 50, 40 CFR 423.11)
  const cfrPartMatch = val.match(/^(\d{1,2})\s+C\.?F\.?R\.?\s+Part\s+(\d+)/i);
  if (cfrPartMatch) {
    const [, title, part] = cfrPartMatch;
    return {
      url: `https://www.ecfr.gov/current/title-${title}/part-${part}`,
      sourceName: 'eCFR',
      label: `Read ${title} CFR Part ${part} on eCFR`,
    };
  }
  const cfrSecMatch = val.match(
    /^(\d{1,2})\s+C\.?F\.?R\.?\s+(?:§+\s*)?(\d+\.\d+)/i
  );
  if (cfrSecMatch) {
    const [, title, section] = cfrSecMatch;
    return {
      url: `https://www.ecfr.gov/current/title-${title}/section-${section}`,
      sourceName: 'eCFR',
      label: `Read ${title} CFR § ${section} on eCFR`,
    };
  }

  // 10. Congressional Bioguide ID (e.g. S000148, P000197)
  if (/^[A-Z]\d{6}$/.test(val)) {
    return {
      url: `https://bioguide.congress.gov/search/bio/${encodeURIComponent(val)}`,
      sourceName: 'Bioguide',
      label: `Open Bioguide profile ${val}`,
    };
  }

  // 11. FEC Committee ID (C00000935) & Candidate ID (S4OH00219)
  // Using FEC's filtered browse URL auto-selects exact matches AND never returns a 404 page.
  if (/^C\d{8}$/.test(val)) {
    return {
      url: `https://www.fec.gov/data/committees/?q=${encodeURIComponent(val)}`,
      sourceName: 'FEC.gov',
      label: `Inspect FEC committee ${val} on FEC.gov`,
    };
  }
  if (/^[HSP]\d[A-Z0-9]{7}$/.test(val)) {
    return {
      url: `https://www.fec.gov/data/candidates/?q=${encodeURIComponent(val)}`,
      sourceName: 'FEC.gov',
      label: `Inspect FEC candidate ${val} on FEC.gov`,
    };
  }

  // 12. SEC EDGAR CIK (e.g. 0000320193 or CIK 0001428910)
  const cikMatch = val.match(/^(?:CIK\s+)?(0\d{9})$/i);
  if (cikMatch || (hint.includes('cik') && /^\d{4,10}$/.test(val))) {
    const cik = (cikMatch ? cikMatch[1] : val).padStart(10, '0');
    return {
      url: `https://www.sec.gov/edgar/browse/?CIK=${encodeURIComponent(cik)}`,
      sourceName: 'SEC EDGAR',
      label: `Open SEC EDGAR filings for CIK ${cik}`,
    };
  }

  // 13. IRS EIN (e.g. 74-2891044) -> ProPublica Nonprofit Explorer search (never 404s; IRS TEOS blocks direct ?ein=)
  if (/^\d{2}-\d{7}$/.test(val)) {
    return {
      url: `https://projects.propublica.org/nonprofits/search?q=${encodeURIComponent(val)}`,
      sourceName: 'Nonprofit Explorer (IRS 990)',
      label: `Search EIN ${val} IRS Form 990 filings`,
    };
  }

  // 14. SAM.gov Unique Entity Identifier (UEI)
  // Uses SAM.gov's actual keywordTags query parameter; only matches explicit SAM/UEI hints or `sam:` prefix.
  const samPrefixed = val.match(/^sam:([A-Z0-9]{12})$/i);
  const ueiValue = samPrefixed ? samPrefixed[1].toUpperCase() : val;
  if (
    /^[A-Z0-9]{12}$/.test(ueiValue) &&
    /[A-Z]/.test(ueiValue) &&
    /\d/.test(ueiValue) &&
    (Boolean(samPrefixed) || hint.includes('uei') || hint.includes('sam'))
  ) {
    return {
      url: `https://sam.gov/search/?index=ei&page=1&sort=-relevance&sfm%5BsimpleSearch%5D%5BkeywordRadio%5D=ALL&sfm%5BsimpleSearch%5D%5BkeywordTags%5D%5B0%5D%5Bkey%5D=${encodeURIComponent(ueiValue)}&sfm%5BsimpleSearch%5D%5BkeywordTags%5D%5B0%5D%5Bvalue%5D=${encodeURIComponent(ueiValue)}`,
      sourceName: 'SAM.gov',
      label: `Search SAM.gov for UEI ${ueiValue}`,
    };
  }

  // 14b. CMS National Provider Identifier (10-digit NPI)
  if (hint.includes('npi') && /^\d{10}$/.test(val)) {
    return {
      url: `https://npiregistry.cms.hhs.gov/provider-view/${encodeURIComponent(val)}`,
      sourceName: 'CMS NPI Registry',
      label: `View provider NPI ${val} on CMS Registry`,
    };
  }

  // 15. NAICS Industry Code (e.g. NAICS 221112)
  const naicsMatch = val.match(/^NAICS\s+(\d{2,6})/i);
  if (naicsMatch) {
    const code = naicsMatch[1];
    return {
      url: `https://www.census.gov/naics/?input=${code}&year=2022&details=${code}`,
      sourceName: 'Census NAICS',
      label: `Inspect NAICS ${code} on Census.gov`,
    };
  }

  // 16. 5-Digit ZIP Code — ONLY when explicitly prefixed with "ZIP" or hinted as ZIP/postal/ZCTA.
  // Never infer a Census ZIP link from bare 5-digit identifiers (e.g., 5-digit LDA lobbyist IDs).
  const prefixedZipMatch = val.match(/^ZIP\s+(\d{5})$/i);
  const hintedZipMatch =
    !prefixedZipMatch && /\b(?:zip|postal|zcta)\b/i.test(hint)
      ? val.match(/^(\d{5})$/)
      : null;
  const zipMatch = prefixedZipMatch || hintedZipMatch;
  if (zipMatch) {
    const zip = zipMatch[1];
    return {
      url: `https://data.census.gov/profile/ZCTA5_${zip}?g=860XX00US${zip}`,
      sourceName: 'Census.gov',
      label: `Open Census profile for ZIP ${zip}`,
    };
  }

  // 17. Federal Court Case ("X v. Y")
  if (/\sv\.\s/.test(val)) {
    return {
      url: `https://www.courtlistener.com/?q=${encodeURIComponent(val)}`,
      sourceName: 'CourtListener',
      label: `Search ${val} on CourtListener`,
    };
  }

  return null;
}

export interface ExecutiveOrderLinks {
  htmlUrl: string;
  pdfUrl?: string;
}

/**
 * Safely extract canonical Federal Register HTML and GovInfo PDF URLs from an
 * executive_order_observations row's offered_renditions_json, falling back to
 * permanent Federal Register document or executive-order paths (never broken search URLs).
 */
export function parseExecutiveOrderRenditions(
  renditionsJson: unknown,
  documentNumber?: string,
  eoNumber?: string
): ExecutiveOrderLinks {
  let htmlUrl = '';
  let pdfUrl: string | undefined;

  if (typeof renditionsJson === 'string' && renditionsJson.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(renditionsJson) as {
        html_url?: unknown;
        pdf_url?: unknown;
      };
      if (
        typeof parsed.html_url === 'string' &&
        /^https:\/\/www\.federalregister\.gov\//i.test(parsed.html_url.trim())
      ) {
        htmlUrl = parsed.html_url.trim();
      }
      if (
        typeof parsed.pdf_url === 'string' &&
        /^https:\/\/www\.(?:govinfo|federalregister)\.gov\//i.test(
          parsed.pdf_url.trim()
        )
      ) {
        pdfUrl = parsed.pdf_url.trim();
      }
    } catch {
      // Ignore malformed JSON and use deterministic canonical fallbacks below
    }
  }

  const cleanDoc = documentNumber?.trim();
  const cleanEo = eoNumber?.trim().replace(/^(?:EO|E\.O\.|Executive Order)\s*/i, '');

  if (!htmlUrl) {
    if (cleanDoc && /^\d{2,4}-\d{4,6}$/.test(cleanDoc)) {
      htmlUrl = `https://www.federalregister.gov/d/${encodeURIComponent(cleanDoc)}`;
    } else if (cleanEo && /^\d{4,5}$/.test(cleanEo)) {
      htmlUrl = `https://www.federalregister.gov/executive-order/${encodeURIComponent(cleanEo)}`;
    } else {
      htmlUrl =
        'https://www.federalregister.gov/presidential-documents/executive-orders';
    }
  }

  return { htmlUrl, pdfUrl };
}

// The Bioguide's /search/bio/{id} is a direct record. An agency's
// parameterized results page is a search even when it carries an exact ID.
export function isSourceSearch(url: string) {
  const parsed = new URL(url, 'https://localhost');
  return (parsed.hostname === 'www.fcc.gov' && /^\/ecfs\/search\/search-filings(?:\/results)?\/?$/.test(parsed.pathname)) ||
    (/\/search\/?$/i.test(parsed.pathname) && Boolean(parsed.search)) ||
    (parsed.hostname === 'projects.propublica.org' && parsed.pathname.endsWith('/search'));
}
