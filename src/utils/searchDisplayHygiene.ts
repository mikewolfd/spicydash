/**
 * Pure display-hygiene helpers for search cards, snippets, facets, and related-record links.
 * Strips leaked HTML/XML/Teams markup, single-decodes HTML entities, removes SHA-256 URNs
 * and raw index tokens, strips trailing array-index suffixes, and maps internal ETL slugs
 * and booleans into plain English. Zero DOM/server imports so Node scripts and tests run offline.
 */

const LEADING_BROKEN_TAG_CLOSE_RE =
  /^\s*>\s*(?=<(?:!doctype|html|head|body|p|div|span)\b)/i;
const HIDDEN_BLOCK_RE = /<(head|script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi;
const UNCLOSED_HEAD_BEFORE_BODY_RE = /<head\b[^>]*>[\s\S]*?(?=<body\b)/gi;
const HTML_COMMENT_OR_PI_RE = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g;
const DOCTYPE_RE = /<!DOCTYPE\b[^>]*>/gi;
const BLOCK_TAG_RE = /<\/?(?:p|div|br|hr|li|ul|ol|tr|h[1-6]|section|article|header|footer|blockquote)\b[^>]*>/gi;
const ANY_HTML_TAG_RE = /<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s+[^<>]*)?\/?>/g;
const HTML_ENTITY_RE = /&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([A-Za-z][A-Za-z0-9]+));/g;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  apos: "'",
  copy: '\u00a9',
  gt: '>',
  hellip: '\u2026',
  ldquo: '\u201c',
  lsquo: '\u2018',
  lt: '<',
  mdash: '\u2014',
  nbsp: ' ',
  ndash: '\u2013',
  quot: '"',
  rdquo: '\u201d',
  reg: '\u00ae',
  rsquo: '\u2019',
  sect: '\u00a7',
  times: '\u00d7',
  trade: '\u2122',
};

const SHA256_RE = /\b[a-f0-9]{64}\b/gi;
const RELEASE_URN_RE = /\burn:ref:atlas-release:[^\s·,;|)]+/gi;
const ANY_URN_RE = /\burn:[a-z0-9_-]+:[^\s·,;|)]+/gi;
const MANGLED_URN_RE = /\burnref[a-z0-9_-]*\b/gi;
const TRAILING_ARRAY_INDEX_RE = /\s*·\s*\d+\s*$/;
const MID_ARRAY_INDEX_RE = /(\s·\s(?:[A-Z]{1,4}\d?-)?\d{4}-\d{1,5})\s*·\s*\d+(?=\s|$|·)/g;
const RAW_TOKEN_RUN_RE = /\b(?=\w*\d)[a-z0-9]{6,}(?:\s+(?=\w*\d)[a-z0-9]{6,}){2,}\b/gi;
const PARQUET_PROGRESS_RE = /\b\d+(?:\.\d+)?\s*(?:KB|MB|GB)\s+downloaded\s+so\s+far\b/gi;
const VACUOUS_MATCH_RE = /^(?:matched live public records|matched text in public records|name)$/i;
const RAW_HTML_LEAK_RE = /<!doctype|<html\b|<head\b|<body\b|data-teams\s*=|<\/?(?:span|p|div)\b/i;
const RAW_URN_LEAK_RE = /urn:ref:|urnrefsourceconceptv2/i;

const SCHEME_LABELS: Readonly<Record<string, string>> = {
  'cfr-subject-index': 'CFR Subject Index',
  'treasury-account-symbol-structure': 'Treasury Account Symbols',
  'usc-popular-names': 'Popular Act Names',
  'us-civic-agencies': 'U.S. Civic Agencies',
};

const SLUG_LABELS: Readonly<Record<string, string>> = {
  mods: 'GovInfo',
  house_xml: 'House XML',
  'house-xml': 'House XML',
  senate_page: 'Senate Committee',
  'senate-page': 'Senate Committee',
  congress_gov: 'Congress.gov',
  'congress-gov': 'Congress.gov',
  govinfo: 'GovInfo',
  gao_listing: 'GAO Listing',
  'gao-listing': 'GAO Listing',
  gao_r_package: 'GAO Report Package',
  'gao-r-package': 'GAO Report Package',
  dol_ebsa_ein_pn: 'DOL Form 5500',
  'dol-ebsa-ein-pn': 'DOL Form 5500',
  dol_ebsa_form5500_sch_c: 'DOL Form 5500 Schedule C',
  'dol-ebsa-form5500-sch-c': 'DOL Form 5500 Schedule C',
  name_organization: 'Organization name',
  'name-organization': 'Organization name',
  federal_register_cfr_references: 'Federal Register CFR references',
  'federal-register-cfr-references': 'Federal Register CFR references',
};

const HIDDEN_FACET_FIELDS: ReadonlySet<string> = new Set([
  'source_release',
  'release_id',
  'release_sha256',
  'index_version',
  'artifact_sha256',
  'build_id',
  'snapshot_id',
]);

function decodeEntitiesOnce(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(HTML_ENTITY_RE, (full, dec?: string, hex?: string, named?: string) => {
    if (dec) {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    if (hex) {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    if (named) {
      const mapped = NAMED_ENTITIES[named.toLowerCase()];
      if (mapped !== undefined) return mapped;
    }
    return full;
  });
}

function titleCaseSlug(slug: string): string {
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .replace(/\bCfr\b/g, 'CFR')
    .replace(/\bUsc\b/g, 'U.S.C.')
    .replace(/\bGao\b/g, 'GAO')
    .replace(/\bDol\b/g, 'DOL')
    .replace(/\bEbsa\b/g, 'EBSA')
    .replace(/\bRin\b/g, 'RIN')
    .replace(/\bOira\b/g, 'OIRA')
    .replace(/\bFec\b/g, 'FEC')
    .replace(/\bFara\b/g, 'FARA')
    .replace(/\bFcc\b/g, 'FCC')
    .replace(/\bSec\b/g, 'SEC')
    .replace(/\bIrs\b/g, 'IRS');
}

/** Strips HTML/XML/Teams markup and decodes HTML entities in a single pass. */
export function stripSearchMarkup(raw: string | null | undefined): string {
  if (!raw) return '';
  let text = String(raw).replace(LEADING_BROKEN_TAG_CLOSE_RE, '');
  if (text.includes('<')) {
    text = text
      .replace(HTML_COMMENT_OR_PI_RE, ' ')
      .replace(DOCTYPE_RE, ' ')
      .replace(UNCLOSED_HEAD_BEFORE_BODY_RE, ' ')
      .replace(HIDDEN_BLOCK_RE, ' ')
      .replace(BLOCK_TAG_RE, ' ')
      .replace(ANY_HTML_TAG_RE, ' ');
  }
  text = decodeEntitiesOnce(text);
  return text.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Returns true when visible text still contains raw HTML/Teams markup or internal URN/hash leaks. */
export function containsRawMachineLeak(text: string): boolean {
  return RAW_HTML_LEAK_RE.test(text) || RAW_URN_LEAK_RE.test(text) || /\b[a-f0-9]{64}\b/i.test(text);
}

/** Removes HTML markup, URNs, 64-char SHA-256 hashes, index token dumps, and array-index suffixes. */
export function stripInternalIndexArtifacts(raw: string | null | undefined): string {
  if (!raw) return '';
  let text = stripSearchMarkup(raw);
  if (!text) return '';
  text = text
    .replace(RELEASE_URN_RE, '')
    .replace(ANY_URN_RE, '')
    .replace(MANGLED_URN_RE, '')
    .replace(SHA256_RE, '')
    .replace(PARQUET_PROGRESS_RE, '')
    .replace(RAW_TOKEN_RUN_RE, '')
    .replace(/\b(?:economically\s+)?significant\s*:\s*false\b/gi, 'Not economically significant')
    .replace(/\b(?:economically\s+)?significant\s*:\s*true\b/gi, 'Economically significant')
    .replace(MID_ARRAY_INDEX_RE, '$1')
    .replace(TRAILING_ARRAY_INDEX_RE, '')
    .replace(/(?:\s*·\s*){2,}/g, ' · ')
    .replace(/^\s*[·,;:|/-]+\s*|\s*[·,;:|/-]+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text;
}

/** Maps internal ETL slugs and Atlas resource-scheme URNs to plain English labels. */
export function humanizeSourceSlug(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const low = trimmed.toLowerCase();
  if (low.startsWith('urn:ref:atlas-release:') || /^[a-f0-9]{64}$/i.test(low)) return '';
  if (low.startsWith('urn:ref:atlas-resource-scheme:')) {
    const slug = low.slice('urn:ref:atlas-resource-scheme:'.length).replace(/[^a-z0-9_-]/g, '');
    return SCHEME_LABELS[slug] ?? titleCaseSlug(slug);
  }
  if (Object.hasOwn(SLUG_LABELS, trimmed)) return SLUG_LABELS[trimmed];
  if (Object.hasOwn(SLUG_LABELS, low)) return SLUG_LABELS[low];
  if (low.startsWith('urn:') || low.startsWith('urnref')) return '';
  if (/^\d{4}-/.test(trimmed) || /(?:^|[-_])\d{2,}(?:$|[-_])/.test(trimmed) || /^[a-z]{1,6}-\d{2,6}(?:-[a-z0-9]+)*$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^[a-z0-9]+(?:[_-][a-z0-9]+)+$/i.test(trimmed) && /[a-z]{3}/i.test(trimmed)) return titleCaseSlug(trimmed);
  return trimmed;
}

/** Hides internal release-hash facet fields from user-facing filter panels. */
export function isHiddenInternalFacetField(field: string): boolean {
  const norm = field.trim().toLowerCase().replaceAll('-', '_');
  return HIDDEN_FACET_FIELDS.has(norm) || norm.endsWith('_sha256') || norm.endsWith('_release');
}

/** Hides internal release URNs, mangled URNs, and 64-char SHA-256 hashes from facet values. */
export function isHiddenInternalFacetValue(_field: string, value: string): boolean {
  const low = value.trim().toLowerCase();
  if (!low) return true;
  if (low.startsWith('urn:ref:atlas-release:')) return true;
  if (low.startsWith('urnrefsourceconceptv2')) return true;
  return /^[a-f0-9]{64}$/.test(low);
}

/** Formats boolean facet values in plain English (e.g., Significant: false -> Not economically significant). */
export function formatFacetBooleanLabel(field: string, value: string): string | null {
  const normField = field.trim().toLowerCase().replaceAll('-', '_');
  const normVal = value.trim().toLowerCase();
  if (normVal !== 'true' && normVal !== 'false') return null;
  if (normField === 'significant' || normField === 'economically_significant') {
    return normVal === 'true' ? 'Economically significant' : 'Not economically significant';
  }
  return normVal === 'true' ? 'Yes' : 'No';
}

/** Cleans card excerpts/match reasons and drops vacuous boilerplate lines. */
export function cleanCardSnippet(raw: string | null | undefined): string {
  const cleaned = stripInternalIndexArtifacts(raw);
  if (!cleaned || VACUOUS_MATCH_RE.test(cleaned)) return '';
  return cleaned;
}

/** Strips duplicate nested quotes such as `""Stafford Act""` -> `"Stafford Act"`. */
export function normalizeQuotedQuery(query: string): string {
  return query
    .replace(/[“”]/g, '"')
    .replace(/"{2,}/g, '"')
    .trim();
}

/** Removes all quote characters from a query for a clean one-click fallback retry. */
export function stripAllQuotes(query: string): string {
  return query.replace(/["“”'‘’]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** True when a query explicitly asks for a quoted phrase match. */
export function hasQuotedPhrase(query: string): boolean {
  const norm = normalizeQuotedQuery(query);
  return /"[^"]+"/.test(norm);
}

/** Formats a raw ISO date (`YYYY-MM-DD`) into human editorial format (`Mar 14, 2026`). */
export function formatHumanDate(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) return trimmed;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return trimmed;
  }
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Drops raw `· 0` / `· 1` / `· 2` array suffixes and humanizes slugs on related-record labels. */
export function cleanRelatedRecordLabel(raw: string): string {
  const cleaned = stripInternalIndexArtifacts(raw);
  if (!cleaned) return '';
  const parts = cleaned.split(' · ').map((part) => humanizeSourceSlug(part)).filter(Boolean);
  return parts.join(' · ');
}
