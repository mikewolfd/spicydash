/**
 * Citations of the U.S. Code as page keys: "5 U.S.C. § 552(a)" is 5-usc-552. Letters keep their
 * case, because 42 U.S.C. 1396a and 1396A are different sections.
 */
const CITATION =
  /^(\d{1,2})(a?)(?:-|\s*)U\.?\s?S\.?\s?C\.?(?:-|\s*)(app(?:endix)?\.?\s*)?(?:§+|sec(?:tions?|\.)?)?\s*0*(\d+[a-z]*(?:[-–]\d+[a-z]*)*)(?:\([a-z0-9]{1,5}\))*(?:,?\s*et\s+seq\.?)?$/i;

export const US_CODE_KEY = /^\d{1,2}a?-usc-\d+[a-z]*(?:-\d+[a-z]*)*$/i;

export const toUsCodeKey = (title: string, section: string): string =>
  `${title.toLowerCase().replace(/^0+/, '')}-usc-${section.replace(/–/g, '-')}`;

export function usCodeKeyOf(citation: string): string | undefined {
  const [, title, inAppendix, appendix, cited] = citation.trim().match(CITATION) ?? [];
  if (!title) return undefined;
  // "701-706" names several sections, and "470-1" names one.
  const [, first, last] = cited.match(/^(\d+)[-–](\d+)$/) ?? [];
  const section = first && Number(last) > Number(first) ? first : cited;
  return toUsCodeKey(`${title}${inAppendix || appendix ? 'a' : ''}`, section);
}

/** "5 U.S.C. 702". */
export function usCodeCitationOf(key: string): string {
  const [, title, appendix, section] = key.match(/^(\d{1,2})(a?)-usc-(.+)$/i) ?? [];
  return title ? `${title} U.S.C.${appendix ? ' App.' : ''} ${section}` : key;
}

/** "5 U.S.C. § 702" for display headings and statutory section identifiers. */
export function usCodeSectionHeading(key: string): string {
  const [, title, appendix, section] = key.match(/^(\d{1,2})(a?)-usc-(.+)$/i) ?? [];
  return title ? `${title} U.S.C.${appendix ? ' App.' : ''} § ${section}` : key;
}
