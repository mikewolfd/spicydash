export interface QueryIntent {
  kind:
    | 'zip'
    | 'district'
    | 'bioguide'
    | 'fec_committee'
    | 'fec_candidate'
    | 'rin'
    | 'docket'
    | 'ein'
    | 'npi'
    | 'bill'
    | 'bill_key'
    | 'eo'
    | 'cfr'
    | 'usc'
    | 'uei'
    | 'cik'
    | 'placeholder'
    | 'general';
  label: string;
  normalized: string;
}

export function detectQueryIntent(rawQuery: string): QueryIntent {
  const q = rawQuery.trim();
  const upper = q.toUpperCase();

  if (/^(unknown|n\/?a|none|null|undefined|0|-+)$/i.test(q)) {
    return { kind: 'placeholder', label: 'Placeholder value', normalized: q };
  }
  if (/^\d{5}(-\d{4})?$/.test(q)) {
    return { kind: 'zip', label: 'ZIP code', normalized: q.slice(0, 5) };
  }
  if (/^[A-Z]{2}-\d{1,2}$/.test(upper)) {
    return { kind: 'district', label: 'Congressional district', normalized: upper };
  }
  if (/^(RIN\s*)?\d{4}-[A-Z]{2}\d{2}$/.test(upper)) {
    return {
      kind: 'rin',
      label: 'Regulation ID (RIN)',
      normalized: upper.replace(/^RIN\s*/, ''),
    };
  }
  if (/^(?:Executive\s+Order|E\.?\s*O\.?)\s*(?:No\.?\s*)?\d{4,5}$/i.test(q)) {
    const num = q.match(/\d{4,5}/)?.[0] ?? upper;
    return { kind: 'eo', label: 'Executive order', normalized: `EO ${num}` };
  }
  if (/^\d{1,2}\s*C\.?F\.?R\.?(?:\s+(?:PART\s+)?[\d.]+)?$/i.test(q)) {
    return { kind: 'cfr', label: 'Federal regulation (CFR)', normalized: upper };
  }
  if (/^\d{1,2}\s*U\.?\s*S\.?\s*C\.?\s*(?:§\s*)?[\dA-Za-z.-]+$/i.test(q)) {
    return { kind: 'usc', label: 'U.S. Code citation', normalized: upper };
  }
  if (/^\d{2,3}-(?:hr|s|hjres|sjres|hres|sres)-\d+$/i.test(q)) {
    return { kind: 'bill_key', label: 'Congressional bill ID', normalized: q.toLowerCase() };
  }
  if (/^[A-Z]{2,6}(-[A-Z0-9]{1,8}){0,3}-\d{4}-\d{3,6}$/.test(upper)) {
    return { kind: 'docket', label: 'Agency docket ID', normalized: upper };
  }
  if (/^C\d{8}$/.test(upper)) {
    return { kind: 'fec_committee', label: 'FEC committee ID', normalized: upper };
  }
  if (/^[HSP]\d[A-Z]{2}\d{5}$/.test(upper)) {
    return { kind: 'fec_candidate', label: 'FEC candidate ID', normalized: upper };
  }
  if (/^[A-Z]\d{6}$/.test(upper)) {
    return { kind: 'bioguide', label: 'Bioguide ID', normalized: upper };
  }
  if (/^\d{2}-\d{7}$/.test(q)) {
    return { kind: 'ein', label: 'IRS EIN', normalized: q };
  }
  if (/^\d{10}$/.test(q)) {
    return { kind: 'npi', label: 'Medicare NPI', normalized: q };
  }
  if (/^(H\.?\s*R\.?|S\.?|H\.?\s*J\.?\s*RES\.?|S\.?\s*J\.?\s*RES\.?|H\.?\s*RES\.?|S\.?\s*RES\.?)\s*\d+$/i.test(q)) {
    return { kind: 'bill', label: 'Bill number', normalized: upper };
  }
  if (/^CIK\s*\d{4,10}$/i.test(q)) {
    return { kind: 'cik', label: 'SEC CIK', normalized: upper };
  }
  if (/^[A-Z0-9]{12}$/.test(upper) && /[A-Z]/.test(upper) && /\d/.test(upper)) {
    return { kind: 'uei', label: 'SAM.gov UEI', normalized: upper };
  }

  return { kind: 'general', label: 'Search', normalized: q.toLowerCase() };
}
