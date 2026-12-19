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
    | 'uei'
    | 'cik'
    | 'general';
  label: string;
  normalized: string;
}

export function detectQueryIntent(rawQuery: string): QueryIntent {
  const q = rawQuery.trim();
  const upper = q.toUpperCase();

  if (/^\d{5}(-\d{4})?$/.test(q)) {
    return { kind: 'zip', label: 'ZIP Code', normalized: q.slice(0, 5) };
  }
  if (/^[A-Z]{2}-\d{1,2}$/.test(upper)) {
    return { kind: 'district', label: 'Congressional District', normalized: upper };
  }
  if (/^(RIN\s*)?\d{4}-[A-Z]{2}\d{2}$/.test(upper)) {
    return {
      kind: 'rin',
      label: 'Official ID (RIN)',
      normalized: upper.replace(/^RIN\s*/, ''),
    };
  }
  if (/^[A-Z]{2,6}(-[A-Z0-9]{1,8}){0,3}-\d{4}-\d{3,6}$/.test(upper)) {
    return { kind: 'docket', label: 'Agency Docket ID', normalized: upper };
  }
  if (/^C\d{8}$/.test(upper)) {
    return { kind: 'fec_committee', label: 'FEC Committee ID', normalized: upper };
  }
  if (/^[HSP]\d[A-Z]{2}\d{5}$/.test(upper)) {
    return { kind: 'fec_candidate', label: 'FEC Candidate ID', normalized: upper };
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
  if (/^(H\.?R\.?|S\.?|H\.?J\.?RES\.?|S\.?J\.?RES\.?)\s*\d+$/i.test(q)) {
    return { kind: 'bill', label: 'Bill Number', normalized: upper };
  }
  if (/^CIK\s*\d{4,10}$/i.test(q)) {
    return { kind: 'cik', label: 'SEC CIK', normalized: upper };
  }
  if (/^[A-Z0-9]{12}$/.test(upper) && /[A-Z]/.test(upper) && /\d/.test(upper)) {
    return { kind: 'uei', label: 'SAM UEI', normalized: upper };
  }

  return { kind: 'general', label: 'Search', normalized: q.toLowerCase() };
}
