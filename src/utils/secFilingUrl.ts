/** The page of one filing at the SEC, from the company's SEC number (CIK) and the filing's own number. */
export function composeSecFilingUrl(cik: string | number, accession: string): string {
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, '')}/${accession}-index.htm`;
}
