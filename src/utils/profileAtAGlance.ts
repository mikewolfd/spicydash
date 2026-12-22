import type { EntityArchetypeId } from '../types/navigation.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import type { KeyStat } from '../types/visualizations.ts';
import { getRecordTypeLabel } from '../data/recordTypeLabels.ts';
import { formatCatalogUpdatedLabel } from './formatters.ts';

function parseNum(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '').trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function isUsable(raw: string | undefined | null): boolean {
  const val = String(raw ?? '').trim();
  if (!val) return false;
  return !/^(?:n\/a|not covered|unavailable|unknown|-|—|0(?:\.0+)?%?)$/i.test(val);
}

function countNoun(
  rawValue: string | number | undefined | null,
  singular: string,
  pluralWord?: string
): string | null {
  if (rawValue === undefined || rawValue === null) return null;
  const str = typeof rawValue === 'number' ? rawValue.toLocaleString('en-US') : String(rawValue).trim();
  if (!str || /^(?:0|0\.0+|n\/a|unknown|-|—)$/i.test(str)) return null;
  const n = typeof rawValue === 'number' ? rawValue : parseNum(str);
  return `${str} ${n === 1 ? singular : (pluralWord ?? `${singular}s`)}`;
}

function joinComma(parts: Array<string | null | undefined>): string {
  const clean = parts.filter((p): p is string => Boolean(p && p.trim()));
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} and ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')}, and ${clean[clean.length - 1]}`;
}

function statComplete(stats: KeyStat[], labelPattern: RegExp): string | null {
  const match = stats.find((s) => labelPattern.test(s.label));
  if (!match) return null;
  const val = String(match.value ?? '').trim();
  if (!isUsable(val)) return null;
  if (match.coverage && match.coverage.state !== 'complete') return null;
  return val;
}

function formatDateToken(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const isoMatch = trimmed.match(/\b(17|18|19|20)\d{2}-\d{2}-\d{2}\b/);
  if (isoMatch) {
    const dt = new Date(`${isoMatch[0]}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      });
    }
  }
  const fromCatalog = formatCatalogUpdatedLabel(trimmed);
  return fromCatalog ? fromCatalog.replace(/^Catalog updated\s+/i, '') : null;
}

function extractDossierYearRange(dossier: LiveArchetypeDossier): string | null {
  const years: number[] = [];
  for (const rel of dossier.relationships) {
    for (const raw of [rel.validFrom, rel.validThrough]) {
      const m = raw?.match(/\b(17|18|19|20)\d{2}\b/);
      if (m) years.push(Number(m[0]));
    }
  }
  for (const tbl of dossier.tables) {
    for (const row of tbl.rows) {
      for (const [k, v] of Object.entries(row.cells)) {
        if (/(?:date|year|filed|published|signed|period|start|end|begin|received|introduced|decided)/i.test(k)) {
          const matches = v.match(/\b(17|18|19|20)\d{2}\b/g);
          if (matches) {
            for (const m of matches) years.push(Number(m));
          }
        }
      }
    }
  }
  if (years.length === 0) return null;
  const minY = Math.min(...years);
  const maxY = Math.max(...years);
  return minY === maxY ? String(maxY) : `${minY}–${maxY}`;
}

function yearCoverageSuffix(dossier: LiveArchetypeDossier): string {
  const range = extractDossierYearRange(dossier);
  if (range) return ` covering ${range}`;
  if (dossier.staleData?.asOf) {
    const formatted = formatDateToken(dossier.staleData.asOf);
    if (formatted) return ` as of ${formatted}`;
  }
  return '';
}

function findIdentifier(dossier: LiveArchetypeDossier, labelPattern: RegExp): string | null {
  const match = (dossier.identifiers ?? []).find((id) => labelPattern.test(id.label));
  const val = match?.value?.trim();
  return val && isUsable(val) ? val : null;
}

function findTableRow(dossier: LiveArchetypeDossier, tableId: string): Record<string, string> | null {
  const tbl = dossier.tables.find((t) => t.id === tableId);
  return tbl?.rows[0]?.cells ?? null;
}

function findKeyValueRow(dossier: LiveArchetypeDossier, tableId: string, fieldPattern: RegExp): string | null {
  const tbl = dossier.tables.find((t) => t.id === tableId);
  if (!tbl) return null;
  const row = tbl.rows.find((r) => fieldPattern.test(r.cells.field ?? ''));
  const val = row?.cells.value?.trim();
  return val && isUsable(val) ? val : null;
}

function splitSubtitle(dossier: LiveArchetypeDossier): string[] {
  return (dossier.subtitle ?? '')
    .split(/\s*·\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function stripProfileWord(raw: string): string {
  return raw.replace(/\s+profile$/i, '').trim();
}

function truncateClause(raw: string, maxLen: number): string {
  const clean = raw.trim().replace(/\s+/g, ' ').replace(/\.+$/, '');
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function recordsSentence(items: Array<string | null | undefined>, suffix: string): string {
  const joined = joinComma(items);
  return joined ? ` Loaded records include ${joined}${suffix}.` : '';
}

function extractAsOfDateLabel(dossier: LiveArchetypeDossier): string | null {
  if (dossier.staleData?.asOf) {
    const formatted = formatDateToken(dossier.staleData.asOf);
    if (formatted) return formatted;
  }
  for (const stat of dossier.stats) {
    const m = stat.scopeNote?.match(/\bas of\s+([A-Za-z]+\s+\d{1,2},\s+\d{4}|\d{4}-\d{2}-\d{2})/i);
    if (m) {
      return formatDateToken(m[1]) ?? m[1];
    }
  }
  const plainMatch = dossier.plainSummary?.match(
    /\bas of\s+([A-Za-z]+\s+\d{1,2},\s+\d{4}|\d{4}-\d{2}-\d{2})/i
  );
  if (plainMatch) {
    return formatDateToken(plainMatch[1]) ?? plainMatch[1];
  }
  return null;
}

function latestRelationshipDateLabel(
  rels: LiveArchetypeDossier['relationships']
): string | null {
  let maxIso = '';
  for (const rel of rels) {
    for (const raw of [rel.validFrom, rel.validThrough]) {
      const m = raw?.match(/\b((?:17|18|19|20)\d{2}-\d{2}-\d{2})\b/);
      if (m && m[1] > maxIso) maxIso = m[1];
    }
  }
  return maxIso ? formatDateToken(maxIso) : null;
}

function expandCourtDistrict(raw: string): string {
  return raw
    .replace(/\bN\.D\.\s*/g, 'Northern District of ')
    .replace(/\bS\.D\.\s*/g, 'Southern District of ')
    .replace(/\bE\.D\.\s*/g, 'Eastern District of ')
    .replace(/\bW\.D\.\s*/g, 'Western District of ')
    .replace(/\bC\.D\.\s*/g, 'Central District of ')
    .replace(/\bM\.D\.\s*/g, 'Middle District of ')
    .replace(/\bD\.\s*/g, 'District of ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildCourtAtAGlance(d: LiveArchetypeDossier): string {
  const state = findIdentifier(d, /^state$/i);
  const courtKind = /bankruptcy\s+court/i.test(d.title)
    ? 'Federal bankruptcy court'
    : /court\s+of\s+appeals/i.test(d.title)
      ? 'Federal appeals court'
      : /district\s+court/i.test(d.title)
        ? 'Federal district court'
        : /supreme\s+court/i.test(d.title)
          ? 'Supreme court'
          : 'Court';
  const districtPart = d.title.includes(',')
    ? expandCourtDistrict(d.title.slice(d.title.indexOf(',') + 1))
    : state ?? '';
  const qualifier = districtPart ? ` (${districtPart})` : '';
  const asOf = extractAsOfDateLabel(d);
  const asOfClause = asOf ? `, as of ${asOf}` : '';

  const judgeOfRels = d.relationships.filter((r) => r.relationshipType === 'judge_of');
  const judgeRels = d.relationships.filter(
    (r) => r.relationshipType === 'judge_of' || r.relationshipType === 'appointed_to'
  );
  const distinctJudges = new Set(judgeRels.map((r) => r.subjectId || r.subjectLabel).filter(Boolean));
  const activeSource = judgeOfRels.length > 0 ? judgeOfRels : judgeRels;
  const activeJudges = new Set(
    activeSource.filter((r) => r.isCurrent).map((r) => r.subjectId || r.subjectLabel).filter(Boolean)
  );
  const testifiedRels = d.relationships.filter((r) => r.relationshipType === 'testified_representing');
  const linkedStatNum = parseNum(statComplete(d.stats, /linked records/i));
  const totalLinks = Math.max(d.relationships.length, linkedStatNum ?? 0);

  if (distinctJudges.size > 0) {
    const appointmentRels = judgeRels
      .filter((r) => Boolean(r.validFrom))
      .map((r) => ({ ...r, validThrough: undefined }));
    const latestJudgeDate = latestRelationshipDateLabel(appointmentRels);
    const judgeDetail = joinComma([
      activeJudges.size > 0 ? `${activeJudges.size.toLocaleString('en-US')} currently serving` : null,
      latestJudgeDate ? `latest appointment ${latestJudgeDate}` : null,
    ]);
    const testimonyClause =
      testifiedRels.length > 0
        ? ` and ${testifiedRels.length.toLocaleString('en-US')} congressional testimony ${testifiedRels.length === 1 ? 'appearance' : 'appearances'}`
        : '';
    const sourceLabel =
      testifiedRels.length > 0
        ? 'Federal Judicial Center and congressional hearings'
        : 'Federal Judicial Center and Senate nominations';
    return `${courtKind}${qualifier}. Links ${distinctJudges.size.toLocaleString('en-US')} federal ${distinctJudges.size === 1 ? 'judge' : 'judges'}${judgeDetail ? ` (${judgeDetail})` : ''}${testimonyClause} across ${totalLinks.toLocaleString('en-US')} linked ${totalLinks === 1 ? 'record' : 'records'} (${sourceLabel}${asOfClause}).`;
  }

  if (testifiedRels.length > 0) {
    const latestTestimony = latestRelationshipDateLabel(testifiedRels);
    return `${courtKind}${qualifier}. Representatives testified before Congress ${testifiedRels.length.toLocaleString('en-US')} ${testifiedRels.length === 1 ? 'time' : 'times'}${latestTestimony ? `, most recently on ${latestTestimony}` : ''} (Congressional hearings and public entities registry${asOfClause}).`;
  }

  if (totalLinks > 0) {
    const latestDate = latestRelationshipDateLabel(d.relationships);
    return `${courtKind}${qualifier}. Includes ${totalLinks.toLocaleString('en-US')} linked ${totalLinks === 1 ? 'record' : 'records'}${yearCoverageSuffix(d)}${latestDate ? `, most recently dated ${latestDate}` : ''} (Public entities registry${asOfClause}).`;
  }

  return `${courtKind}${qualifier} in the public records directory${asOf ? ` (as of ${asOf})` : ''}. No linked judge or case records are matched in our data.`;
}

function buildHospitalResearchAtAGlance(d: LiveArchetypeDossier): string {
  const ccn = findIdentifier(d, /ccn/i);
  const isCmsHospital = Boolean(ccn) || /hospital_cost_reports/i.test(d.servingTable ?? '');

  if (isCmsHospital) {
    const cohort = findIdentifier(d, /cohort/i);
    const meta = [ccn ? `CMS CCN ${ccn}` : null, cohort ? `${cohort} cohort` : null]
      .filter(Boolean)
      .join(', ');
    const reports = countNoun(statComplete(d.stats, /cost reports/i), 'CMS cost report');
    const measures = countNoun(statComplete(d.stats, /financial measures/i), 'financial measure');
    const extra = recordsSentence([reports, measures], yearCoverageSuffix(d));
    return `Medicare-certified hospital${meta ? ` (${meta})` : ''}.${extra}`;
  }

  const rawLabel = stripProfileWord(d.archetypeLabel || '');
  const recordClass =
    rawLabel && !/^hospital(?:\s+or|\s*\/)\s*research center$/i.test(rawLabel)
      ? rawLabel
      : 'Education or health organization';
  const state = findIdentifier(d, /^state$/i);
  const ein = findIdentifier(d, /ein/i);
  const meta = [state, ein ? `EIN ${ein}` : null].filter(Boolean).join(', ');
  const head = `${recordClass}${meta ? ` (${meta})` : ''}`;
  const asOf = extractAsOfDateLabel(d);
  const asOfClause = asOf ? `, as of ${asOf}` : '';

  const testifiedRels = d.relationships.filter((r) => r.relationshipType === 'testified_representing');
  const testifiedStatNum = parseNum(statComplete(d.stats, /testimony/i));
  const testifiedTotal = Math.max(testifiedRels.length, testifiedStatNum ?? 0);
  const linkedStatNum = parseNum(statComplete(d.stats, /linked records/i));
  const totalLinks = Math.max(d.relationships.length, linkedStatNum ?? 0);

  if (testifiedTotal > 0) {
    const distinctWitnesses = new Set(
      testifiedRels.map((r) => r.subjectId || r.subjectLabel).filter(Boolean)
    ).size;
    const latestTestimony = latestRelationshipDateLabel(testifiedRels);
    const otherCount = Math.max(0, totalLinks - testifiedTotal);
    return `${head}. Representatives testified before Congress ${testifiedTotal.toLocaleString('en-US')} ${testifiedTotal === 1 ? 'time' : 'times'}${distinctWitnesses > 1 ? ` (${distinctWitnesses.toLocaleString('en-US')} distinct witnesses)` : ''}${latestTestimony ? `, most recently on ${latestTestimony}` : ''}${otherCount > 0 ? `, alongside ${otherCount.toLocaleString('en-US')} other linked ${otherCount === 1 ? 'record' : 'records'}` : ''} (Congressional hearings and public entities registry${asOfClause}).`;
  }

  if (totalLinks > 0) {
    const latestDate = latestRelationshipDateLabel(d.relationships);
    return `${head}. Links ${totalLinks.toLocaleString('en-US')} public ${totalLinks === 1 ? 'record' : 'records'}${latestDate ? `, most recently dated ${latestDate}` : ''} (Public entities registry${asOfClause}).`;
  }

  return `${head}. Listed in the public entities registry${asOf ? ` (as of ${asOf})` : ''}, with no linked congressional testimony or lobbying records in our data.`;
}

type ProfileSummaryBuilder = (dossier: LiveArchetypeDossier) => string;

const PROFILE_SUMMARY_TEMPLATES: Record<EntityArchetypeId, ProfileSummaryBuilder> = {
  'member-of-congress': (d) => {
    const parts = splitSubtitle(d);
    const termRow = findTableRow(d, 'member-terms');
    const chamber = termRow?.chamber || parts.find((p) => /house|senate/i.test(p)) || 'Member of Congress';
    const party = findIdentifier(d, /^party$/i) || termRow?.party || parts.find((p) => /democrat|republican|independent/i.test(p));
    const state = findIdentifier(d, /^state$/i) || termRow?.state || parts.find((p) => /^[A-Z]{2}(?:-\d+)?$/.test(p));
    const span = findIdentifier(d, /service span/i) || extractDossierYearRange(d);
    const roleHead = party ? `${chamber} ${party}` : chamber;
    const where = state ? ` representing ${state}` : '';
    const when = span ? ` (${span})` : '';
    const terms = countNoun(statComplete(d.stats, /terms served/i), 'term served', 'terms served');
    const bills = countNoun(statComplete(d.stats, /sponsored bills/i), 'sponsored bill');
    const committees = countNoun(statComplete(d.stats, /current committee/i), 'current committee assignment');
    const scorecards = countNoun(statComplete(d.stats, /scorecard/i), 'scorecard rating');
    const linked = countNoun(statComplete(d.stats, /linked records/i), 'linked record');
    const disagreements = countNoun(statComplete(d.stats, /source disagreement/i), 'source disagreement');
    return `${roleHead}${where}${when}.${recordsSentence([terms, bills, committees, scorecards, linked, disagreements], '')}`;
  },
  'federal-judge': (d) => {
    const apptRow = findTableRow(d, 'judge-appointments');
    const apptRel = d.relationships.find((r) => /appointed/i.test(r.relationshipType));
    const apptCountRaw = statComplete(d.stats, /judicial appointment/i)
      ?? (d.tables.find((t) => t.id === 'judge-appointments')?.rows.length || null);
    const apptNoun = countNoun(apptCountRaw, 'seat');
    const apptDateRaw = apptRel?.validFrom || apptRow?.nominated;
    const apptYear = apptDateRaw?.match(/\b(17|18|19|20)\d{2}\b/)?.[0] ?? null;
    const president = apptRow?.president?.replace(/\s*\([^)]*\)\s*$/, '').trim()
      || splitSubtitle(d).find((p) => /^appointed by /i.test(p))?.replace(/^appointed by /i, '').trim()
      || null;
    const court = apptRel?.objectLabel?.trim() || null;
    const head = court ? `Federal judge on ${court}.` : 'Federal judge.';
    const apptClause = apptNoun || apptYear || president
      ? ` Appointed${apptNoun ? ` to ${apptNoun}` : ''}${apptYear ? ` in ${apptYear}` : ''}${president ? ` by ${president}` : ''}.`
      : '';
    const disclosures = countNoun(statComplete(d.stats, /financial disclosure/i), 'financial disclosure');
    const travel = countNoun(statComplete(d.stats, /travel reimbursement/i), 'travel reimbursement');
    const gifts = countNoun(statComplete(d.stats, /disclosed gifts/i), 'disclosed gift');
    const linked = countNoun(statComplete(d.stats, /linked records/i), 'linked record');
    return `${head}${apptClause}${recordsSentence([disclosures, travel, gifts, linked], '')}`;
  },
  'executive-official': (d) => {
    const role = stripProfileWord(d.archetypeLabel || 'Executive branch official');
    const nomId = findIdentifier(d, /nomination id/i);
    const subParts = splitSubtitle(d).filter((p) => !/profile$/i.test(p) && p.toLowerCase() !== role.toLowerCase());
    const qualifier = nomId ? ` (${nomId})` : subParts[0] ? ` (${subParts[0]})` : '';
    const linked = countNoun(statComplete(d.stats, /linked records/i), 'linked record');
    const former = countNoun(statComplete(d.stats, /former officials/i), 'former-official record');
    const extra = recordsSentence([linked, former], yearCoverageSuffix(d));
    return `${role}${qualifier}${!extra ? yearCoverageSuffix(d) : ''}.${extra}`;
  },
  'lobbyist-witness': (d) => {
    const testimony = countNoun(statComplete(d.stats, /testimony/i), 'congressional testimony record');
    const linked = countNoun(statComplete(d.stats, /linked records/i), 'linked record');
    const role = testimony && !linked
      ? 'Congressional witness'
      : stripProfileWord(d.archetypeLabel || 'Lobbyist or congressional witness');
    const extra = recordsSentence([testimony, linked], yearCoverageSuffix(d));
    return `${role}${!extra ? yearCoverageSuffix(d) : ''}.${extra}`;
  },
  'corporate-insider': (d) => {
    const role = stripProfileWord(d.archetypeLabel || 'Corporate officer, director, or major shareholder');
    const owners = countNoun(statComplete(d.stats, /10% ownership/i), 'major-shareholder (10%+) filing');
    const linked = countNoun(statComplete(d.stats, /linked records/i), 'linked record');
    const extra = recordsSentence([owners, linked], yearCoverageSuffix(d));
    return `${role}${!extra ? yearCoverageSuffix(d) : ''}.${extra}`;
  },
  'healthcare-provider': (d) => {
    const specialty = findIdentifier(d, /specialty/i);
    const state = findIdentifier(d, /^state$/i);
    const npi = findIdentifier(d, /^npi$/i);
    const meta = [specialty, state, npi ? `NPI ${npi}` : null].filter(Boolean).join(', ');
    const payments = statComplete(d.stats, /medicare payments/i);
    const industry = statComplete(d.stats, /industry payments/i);
    const services = countNoun(statComplete(d.stats, /services|claims/i), 'billed service');
    const extra = recordsSentence(
      [
        payments ? `${payments} in Medicare payments` : null,
        industry ? `${industry} in Open Payments industry transfers` : null,
        services,
      ],
      yearCoverageSuffix(d)
    );
    return `Healthcare provider${meta ? ` (${meta})` : ''}.${extra}`;
  },
  court: (d) => buildCourtAtAGlance(d),
  'corporate-family': (d) => {
    const rawLabel = stripProfileWord(d.archetypeLabel || '');
    const subFirst = stripProfileWord(splitSubtitle(d)[0] || '');
    const recordClass =
      rawLabel && !/^company and parent group$/i.test(rawLabel)
        ? rawLabel
        : subFirst && !/^(?:company and parent group|org:|urn:)/i.test(subFirst)
          ? subFirst
          : 'Organization';
    const state = findIdentifier(d, /^state$/i);
    const linked = countNoun(statComplete(d.stats, /linked records/i), 'linked record');
    const testimony = countNoun(statComplete(d.stats, /testimony/i), 'congressional testimony record');
    const owners = countNoun(statComplete(d.stats, /10% ownership/i), 'major-shareholder (10%+) filing');
    const pacs = countNoun(statComplete(d.stats, /connected pac/i), 'connected PAC');
    const hierarchyRaw = statComplete(d.stats, /corporate hierarchy/i)?.replace(/\s+linked$/i, '');
    const hierarchy = countNoun(hierarchyRaw, 'corporate hierarchy link');
    const extra = recordsSentence([linked, hierarchy, testimony, owners, pacs], yearCoverageSuffix(d));
    return `${recordClass}${state ? ` (${state})` : ''}${!extra ? yearCoverageSuffix(d) : ''}.${extra}`;
  },
  'nonprofit-527': (d) => {
    const ein = findIdentifier(d, /ein/i);
    const established = findIdentifier(d, /established/i);
    const meta = [ein ? `EIN ${ein}` : null, established ? `established ${formatDateToken(established) ?? established}` : null]
      .filter(Boolean)
      .join(', ');
    const filings = countNoun(statComplete(d.stats, /8872|filings/i), 'Form 8872 filing');
    const receipts = statComplete(d.stats, /receipts/i);
    const spending = statComplete(d.stats, /spending|expenditures/i);
    const extra = recordsSentence(
      [
        filings,
        receipts ? `${receipts} in reported receipts` : null,
        spending ? `${spending} in reported spending` : null,
      ],
      yearCoverageSuffix(d)
    );
    return `IRS Section 527 political organization${meta ? ` (${meta})` : ''}.${extra}`;
  },
  'pac-committee': (d) => {
    const rawType = stripProfileWord(d.archetypeLabel || '');
    const kind =
      rawType && !/^pac, super pac/i.test(rawType)
        ? rawType.replace(/\s*\(FEC\)\s*$/i, '')
        : 'FEC-registered political committee';
    const fecId = findIdentifier(d, /fec committee id/i);
    const state = findIdentifier(d, /^state$/i);
    const meta = [fecId ? `FEC ${fecId}` : null, state].filter(Boolean).join(', ');
    const receipts = statComplete(d.stats, /fec receipts/i);
    const outside = statComplete(d.stats, /outside spending/i);
    const linked = countNoun(statComplete(d.stats, /linked records/i), 'linked record');
    const pacs = countNoun(statComplete(d.stats, /connected pac/i), 'connected PAC');
    const extra = recordsSentence(
      [
        receipts ? `${receipts} in reported FEC receipts` : null,
        outside ? `${outside} in outside spending` : null,
        linked,
        pacs,
      ],
      yearCoverageSuffix(d)
    );
    return `${kind}${meta ? ` (${meta})` : ''}.${extra}`;
  },
  'hospital-research': (d) => buildHospitalResearchAtAGlance(d),
  'federal-agency': (d) => {
    const kind = stripProfileWord(d.archetypeLabel || 'Federal agency');
    const parts = splitSubtitle(d);
    const abbr = parts.find((p) => /^[A-Z0-9-]{2,10}$/.test(p));
    const parent = findIdentifier(d, /parent department/i);
    const meta = [abbr, parent ? `within ${parent}` : null].filter(Boolean).join(', ');
    const oira = countNoun(statComplete(d.stats, /oira/i), 'OIRA rule review');
    const gao = countNoun(statComplete(d.stats, /gao/i), 'GAO recommendation');
    const eos = countNoun(statComplete(d.stats, /executive orders/i), 'executive order');
    const fcc = countNoun(statComplete(d.stats, /fcc/i), 'FCC filing');
    const rels = countNoun(statComplete(d.stats, /relationship records|linked records/i), 'relationship record');
    const extra = recordsSentence([oira, gao, eos, fcc, rels], yearCoverageSuffix(d));
    return `${kind}${meta ? ` (${meta})` : ''}${!extra ? yearCoverageSuffix(d) : ''}.${extra}`;
  },
  'foreign-principal': (d) => {
    const country = findIdentifier(d, /country/i);
    const regs = countNoun(statComplete(d.stats, /fara registration/i), 'FARA registration');
    const agents = countNoun(statComplete(d.stats, /u\.s\. registrant/i), 'U.S. registrant');
    const filings = countNoun(statComplete(d.stats, /doj filings/i), 'DOJ FARA filing');
    const extra = recordsSentence([regs, agents, filings], yearCoverageSuffix(d));
    return `Foreign principal${country ? ` based in ${country}` : ''} registered under DOJ FARA.${extra}`;
  },
  'congressional-committee': (d) => {
    const parts = splitSubtitle(d);
    const chamberPart = parts.find((p) => /(?:senate|house|joint)\s+committee/i.test(p))
      || (findIdentifier(d, /chamber/i) ? `${findIdentifier(d, /chamber/i)} committee` : 'Congressional committee');
    const statusId = findIdentifier(d, /^status$/i);
    const isHistorical = /historical|former|abolished|inactive/i.test(statusId ?? '')
      || parts.some((p) => /^historical$/i.test(p));
    const code = findIdentifier(d, /committee code/i)
      || parts.find((p) => /^[A-Z][A-Z0-9]{4,9}$/.test(p));
    const parent = findIdentifier(d, /parent committee/i);
    const head = isHistorical
      ? `Historical ${/^(?:senate|house)/i.test(chamberPart) ? chamberPart : chamberPart.toLowerCase()}`
      : chamberPart;
    const codeClause = code ? ` (committee code ${code})` : '';
    const parentClause = parent ? ` under ${parent}` : '';
    const nameRow = findTableRow(d, 'committee-names');
    const officialName = nameRow?.name && nameRow.name.toLowerCase() !== d.title.toLowerCase()
      ? nameRow.name
      : null;
    const yearRange = extractDossierYearRange(d);
    const members = countNoun(statComplete(d.stats, /current members/i), 'current member');
    const former = countNoun(statComplete(d.stats, /former officials/i), 'former-official record');
    const linked = countNoun(statComplete(d.stats, /linked records/i), 'linked record');
    const extra = recordsSentence([members, former, linked], yearCoverageSuffix(d));
    if (!extra) {
      const spanClause = yearRange
        ? isHistorical
          ? `, active ${yearRange}`
          : `, covering ${yearRange}`
        : '';
      const nameClause = officialName ? ` under the official name ${officialName}` : '';
      return `${head}${codeClause}${parentClause}${spanClause}${nameClause}. No direct relationship records are matched in the current records directory.`;
    }
    return `${head}${codeClause}${parentClause}.${extra}`;
  },
  'popular-act': (d) => {
    const usc = findIdentifier(d, /primary u\.s\. code/i);
    const pubLaw = findIdentifier(d, /public law/i);
    const primaryTitle = statComplete(d.stats, /primary title/i);
    const placements = countNoun(statComplete(d.stats, /statutory placement/i), 'statutory placement');
    const titles = countNoun(statComplete(d.stats, /u\.s\. code titles/i), 'U.S. Code title');
    const indexed = joinComma([placements, titles]);
    const second = indexed
      ? ` Indexed across ${indexed}${primaryTitle ? `, primarily in ${primaryTitle}` : ''}.`
      : '';
    return `Federal law${usc ? ` codified at ${usc}` : ''}${pubLaw ? ` (${pubLaw})` : ''}.${second}`;
  },
  'usc-section': (d) => {
    const usc = findIdentifier(d, /primary u\.s\. code/i);
    const pubLaw = findIdentifier(d, /public law/i);
    const primaryTitle = statComplete(d.stats, /primary title/i);
    const placements = countNoun(statComplete(d.stats, /statutory placement/i), 'statutory placement');
    const titles = countNoun(statComplete(d.stats, /u\.s\. code titles/i), 'U.S. Code title');
    const meta = [usc, pubLaw].filter(Boolean).join(', ');
    const indexed = joinComma([placements, titles]);
    const second = indexed
      ? ` Indexed across ${indexed}${primaryTitle ? `, primarily in ${primaryTitle}` : ''}.`
      : '';
    return `U.S. Code statutory section${meta ? ` (${meta})` : ''}.${second}`;
  },
  'bill-diff': (d) => {
    const parts = splitSubtitle(d);
    const congress = parts.find((p) => /\b\d+(?:st|nd|rd|th)\s+congress\b/i.test(p));
    const sponsor = parts.find((p) => /^sponsor:/i.test(p))?.replace(/^sponsor:\s*/i, '').trim();
    const introRaw = parts.find((p) => /^introduced\b/i.test(p))?.replace(/^introduced\s*/i, '').trim();
    const introDate = formatDateToken(introRaw) ?? introRaw;
    const leadParts = [
      congress ? `Congressional bill in the ${congress}` : 'Congressional bill',
      sponsor ? `sponsored by ${sponsor}` : null,
      introDate ? `introduced ${introDate}` : null,
    ].filter(Boolean);
    const actionRow = findTableRow(d, 'bill-actions');
    const actionDate = formatDateToken(actionRow?.date) ?? actionRow?.date;
    const actionText = actionRow?.action ? truncateClause(actionRow.action, 140) : null;
    const latestSentence = actionText
      ? ` Latest action${actionDate ? ` (${actionDate})` : ''}: ${actionText}.`
      : '';
    const diffs = countNoun(statComplete(d.stats, /version comparison/i), 'version comparison');
    const sections = countNoun(statComplete(d.stats, /changed section/i), 'changed section');
    const subjects = countNoun(statComplete(d.stats, /policy subject/i), 'policy subject');
    const actions = countNoun(statComplete(d.stats, /recorded action/i), 'recorded action');
    return `${leadParts.join(', ')}.${latestSentence}${recordsSentence([diffs, sections, actions, subjects], '')}`;
  },
  'federal-rule': (d) => {
    const parts = splitSubtitle(d);
    const agency = findIdentifier(d, /^agency$/i) || parts[0] || null;
    const rin = findIdentifier(d, /rin/i) || parts.find((p) => /^RIN\b/i.test(p))?.replace(/^RIN\s+/i, '');
    const reviewRow = findTableRow(d, 'rule-oira-reviews');
    const stage = findIdentifier(d, /latest stage/i) || reviewRow?.stage || parts[2] || null;
    const received = formatDateToken(reviewRow?.received) ?? reviewRow?.received ?? null;
    const head = `Federal rule${agency ? ` from ${agency}` : ''}${rin ? ` (RIN ${rin})` : ''}${stage ? ` at the ${stage} stage` : ''}${received ? `, received ${received}` : ''}.`;
    const reviews = countNoun(statComplete(d.stats, /oira review/i), 'OIRA review');
    const meetings = countNoun(statComplete(d.stats, /stakeholder meeting/i), 'stakeholder meeting');
    return `${head}${recordsSentence([reviews, meetings], '')}`;
  },
  'executive-order': (d) => {
    const eoNum = findIdentifier(d, /executive order/i)?.replace(/^EO\s+/i, '');
    const president = findIdentifier(d, /issuing president/i);
    const signedRaw = findIdentifier(d, /^signed$/i) ?? d.documentContent?.effectiveOn;
    const signed = formatDateToken(signedRaw) ?? signedRaw;
    const pubRaw = findIdentifier(d, /^published$/i);
    const pub = formatDateToken(pubRaw) ?? pubRaw;
    const cites = countNoun(d.documentContent?.citedStatutes?.length, 'cited statute');
    const head = `Presidential executive order${eoNum ? ` (EO ${eoNum})` : ''}${signed ? ` signed ${signed}` : ''}${president ? ` by President ${president.replace(/^President\s+/i, '')}` : ''}${pub ? ` and published ${pub}` : ''}.`;
    return `${head}${cites ? ` Lists ${cites} in the Federal Register record.` : ''}`;
  },
  'court-case': (d) => {
    const decidedRaw = findKeyValueRow(d, 'case-details', /decision date/i);
    const decided = formatDateToken(decidedRaw) ?? decidedRaw;
    const chief = findKeyValueRow(d, 'case-details', /chief justice/i);
    const cite = findKeyValueRow(d, 'case-details', /citation/i) || findIdentifier(d, /citation/i);
    const split = statComplete(d.stats, /vote split/i) || findKeyValueRow(d, 'case-details', /vote split/i);
    const prec = statComplete(d.stats, /precedent/i);
    const precClause = prec
      ? /altered/i.test(prec)
        ? ', altering prior Supreme Court precedent'
        : ', maintaining prior precedent'
      : '';
    if (decided || split || cite || chief) {
      return `U.S. Supreme Court ruling${decided ? ` decided ${decided}` : ''}${split ? ` by a ${split} vote` : ''}${chief ? ` during the ${chief} Court` : ''}${cite ? ` (${cite})` : ''}${precClause}.`;
    }
    const sub = splitSubtitle(d).join(', ');
    return sub ? `Federal court case (${sub}).` : 'Federal court case.';
  },
  'hearing-video': (d) => {
    const parts = splitSubtitle(d);
    const chamberRaw = parts.find((p) => /house|senate|joint/i.test(p));
    const chamber = chamberRaw
      ? /joint/i.test(chamberRaw)
        ? 'Joint'
        : /senate/i.test(chamberRaw)
          ? 'Senate'
          : 'House'
      : null;
    const congress = findIdentifier(d, /^congress$/i);
    const heldRaw = statComplete(d.stats, /held date/i);
    const heldDate = formatDateToken(heldRaw) ?? heldRaw;
    const words = statComplete(d.stats, /transcript length/i);
    const head = chamber ? `${chamber} hearing` : 'Congressional hearing';
    const heldClause = heldDate ? `, held ${heldDate}` : '';
    const transcriptClause = words
      ? `, with a ${words.replace(/\s*words$/i, '')}-word published transcript`
      : '';
    return `${head}${congress ? ` (${congress} Congress)` : ''}${heldClause}${transcriptClause}.`;
  },
  'atlas-concept': (d) => {
    const partDSpend = statComplete(d.stats, /medicare part d spending/i);
    if (partDSpend) {
      const year = statComplete(d.stats, /benefit year|reporting year/i);
      const mfr = statComplete(d.stats, /manufacturer/i);
      const clauses = joinComma([
        `${partDSpend} in Medicare Part D drug spending${year ? ` (${year})` : ''}`,
        mfr && mfr.toLowerCase() !== 'overall' ? `reported under ${mfr}` : null,
      ]);
      return `Prescription drug tracked in CMS Medicare Part D spending data, with ${clauses}.`;
    }
    const classes = countNoun(statComplete(d.stats, /classification/i), 'classification');
    const bills = countNoun(statComplete(d.stats, /bills and resolutions/i), 'tagged bill');
    const terms = countNoun(statComplete(d.stats, /related term/i), 'related term');
    const items = joinComma([classes, bills, terms]);
    return items
      ? `Federal policy subject indexed across ${items}.`
      : 'Federal policy subject in the public records index.';
  },
  'place-district': (d) => {
    const state = findIdentifier(d, /^state$/i);
    const geoid = findIdentifier(d, /geoid/i);
    const meta = [state, geoid ? `GEOID ${geoid}` : null].filter(Boolean).join(', ');
    const indicators = countNoun(statComplete(d.stats, /census indicator/i), 'Census ACS indicator');
    const elections = countNoun(statComplete(d.stats, /election record/i), 'election record');
    const leases = countNoun(statComplete(d.stats, /gsa federal lease/i), 'GSA federal lease');
    const extra = recordsSentence([indicators, elections, leases], yearCoverageSuffix(d));
    return `Congressional district and state jurisdiction${meta ? ` (${meta})` : ''}.${extra}`;
  },
};

/**
 * Hand-written, fact-based single-paragraph summary for each of the 22 profile types (CL-UX-1 P1, P2).
 */
export function buildProfileAtAGlance(dossier: LiveArchetypeDossier): string {
  const builder = PROFILE_SUMMARY_TEMPLATES[dossier.archetype];
  if (builder) return builder(dossier);
  const noun = getRecordTypeLabel(dossier.archetype, 1);
  return `${noun.charAt(0).toUpperCase()}${noun.slice(1)}${yearCoverageSuffix(dossier)}.`;
}
