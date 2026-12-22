import type { LiveArchetypeDossier, NextQuestionLink } from '../types/entities.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import { formatDisplayRecordTitle } from './dataTypeVisuals.ts';
import { US_STATE_BY_ABBR } from './districtParser.ts';

function shortRecordLabel(dossier: LiveArchetypeDossier): string {
  const clean = formatDisplayRecordTitle(dossier.title).trim();
  if (!clean) return 'this record';
  const paren = clean.match(/\(([A-Z0-9-]{2,8})\)$/);
  if (paren) return paren[1];
  return clean.length > 36 ? `${clean.slice(0, 33).trimEnd()}…` : clean;
}

function findNonEmptyTable(
  dossier: LiveArchetypeDossier,
  matcher: RegExp
): { id: string; title: string; count: number; sourceTable?: string } | null {
  for (const tbl of dossier.tables) {
    if (tbl.rows.length > 0 && matcher.test(`${tbl.id} ${tbl.title} ${tbl.sourceTable ?? ''}`)) {
      return {
        id: tbl.id,
        title: tbl.title,
        count: tbl.totalMatches ?? tbl.rows.length,
        sourceTable: tbl.sourceTable,
      };
    }
  }
  return null;
}

function relationshipCount(dossier: LiveArchetypeDossier, pattern?: RegExp): number {
  if (!pattern) return dossier.relationships.length;
  return dossier.relationships.filter((r) => pattern.test(r.relationshipType)).length;
}

function countLabel(n: number, singular: string, plural = `${singular}s`): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? singular : plural}`;
}

function pushUniqueQuestion(
  out: NextQuestionLink[],
  seen: Set<string>,
  item: NextQuestionLink
): void {
  const key = `${item.href}::${item.question}`;
  if (seen.has(key) || out.length >= 3) return;
  seen.add(key);
  out.push(item);
}

function buildSectionHref(sectionId: string): string {
  return `#${sectionId}`;
}

function buildDashboardSearchHref(slug: string, query: string): string {
  return `#/dashboard/${encodeURIComponent(slug)}?q=${encodeURIComponent(query)}`;
}

const ARCHETYPE_DEFAULT_DASHBOARD: Partial<
  Record<EntityArchetypeId, { slug: string; question: (name: string) => string; hint: string }>
> = {
  'federal-agency': {
    slug: 'federal-rulemaking',
    question: (n) => `Which federal rules involve ${n}?`,
    hint: 'Open rulemaking reviews and stakeholder meetings.',
  },
  'member-of-congress': {
    slug: 'scorecards-and-votes',
    question: (n) => `How do advocacy groups rate ${n}?`,
    hint: 'Compare recorded votes and published scorecards.',
  },
  'federal-judge': {
    slug: 'official-financial-disclosures',
    question: (n) => `What travel or gift disclosures list ${n}?`,
    hint: 'Search judicial financial disclosure records.',
  },
  'executive-official': {
    slug: 'former-officials-and-data-flags',
    question: (n) => `Which organizations list ${n} as a former official?`,
    hint: 'Review disclosed government-to-private moves.',
  },
  'lobbyist-witness': {
    slug: 'hearings-and-witnesses',
    question: (n) => `Where did ${n} testify before Congress?`,
    hint: 'Browse hearing transcripts and witness records.',
  },
  'corporate-insider': {
    slug: 'company-ownership-and-boards',
    question: (n) => `Which company boards or filings list ${n}?`,
    hint: 'Explore parent companies, directors, and 10% owners.',
  },
  'healthcare-provider': {
    slug: 'clinician-industry-payments',
    question: (n) => `What industry payments mention ${n}?`,
    hint: 'Search CMS Open Payments records.',
  },
  'corporate-family': {
    slug: 'company-ownership-and-boards',
    question: (n) => `Who owns or connects to ${n}?`,
    hint: 'Check parent firms, subsidiaries, and board ties.',
  },
  'nonprofit-527': {
    slug: 'campaign-committees-and-groups',
    question: (n) => `What political filings list ${n}?`,
    hint: 'Review IRS political organization reports and PACs.',
  },
  'pac-committee': {
    slug: 'campaign-committees-and-groups',
    question: (n) => `Which coalitions and filings include ${n}?`,
    hint: 'Explore joint fundraisers and committee filings.',
  },
  'hospital-research': {
    slug: 'medicare-medicaid-drugs',
    question: (n) => `How does ${n} compare on Medicare and hospital costs?`,
    hint: 'Open drug spending and hospital cost reports.',
  },
  'foreign-principal': {
    slug: 'foreign-agent-registrations',
    question: (n) => `Which U.S. agents registered for ${n}?`,
    hint: 'Browse DOJ FARA foreign principal filings.',
  },
  'congressional-committee': {
    slug: 'hearings-and-witnesses',
    question: (n) => `Which hearings did ${n} hold?`,
    hint: 'See committee hearing transcripts and witnesses.',
  },
  'popular-act': {
    slug: 'popular-acts-and-us-code',
    question: (n) => `Where does ${n} appear in the U.S. Code?`,
    hint: 'Trace statute titles, sections, and public laws.',
  },
  'usc-section': {
    slug: 'popular-acts-and-us-code',
    question: (n) => `Which named laws point to ${n}?`,
    hint: 'Browse Popular Acts linked to the U.S. Code.',
  },
  'bill-diff': {
    slug: 'bill-version-changes',
    question: (n) => `Which sections changed in ${n}?`,
    hint: 'Compare additions and removals between bill versions.',
  },
  'federal-rule': {
    slug: 'federal-rulemaking',
    question: (n) => `What other rules are under review near ${n}?`,
    hint: 'Browse federal rulemaking reviews and meetings.',
  },
  'executive-order': {
    slug: 'executive-orders-and-statements',
    question: (n) => `How does ${n} fit among recent White House actions?`,
    hint: 'Compare executive orders and bill statements.',
  },
  'court-case': {
    slug: 'supreme-court-cases',
    question: (n) => `How does ${n} compare with other court decisions?`,
    hint: 'Explore Supreme Court votes and precedents.',
  },
  court: {
    slug: 'supreme-court-cases',
    question: (n) => `Which Supreme Court and docket records connect to ${n}?`,
    hint: 'Browse Supreme Court cases and administrative challenges.',
  },
  'hearing-video': {
    slug: 'hearings-and-witnesses',
    question: (n) => `Who testified in hearings like ${n}?`,
    hint: 'Search hearing transcripts and witnesses.',
  },
  'atlas-concept': {
    slug: 'policy-topic-vocabularies',
    question: (n) => `Which subject schemes map to ${n}?`,
    hint: 'Explore linked official policy vocabularies.',
  },
  'place-district': {
    slug: 'awards-and-leases',
    question: (n) => `Which federal awards or leases sit in ${n}?`,
    hint: 'Browse contracts, grants, and GSA leased offices.',
  },
};

function addAgencyQuestions(
  dossier: LiveArchetypeDossier,
  name: string,
  out: NextQuestionLink[],
  seen: Set<string>
): void {
  const rulesTbl = findNonEmptyTable(dossier, /rule|oira|review|federal.?register/i);
  if (rulesTbl) {
    pushUniqueQuestion(out, seen, {
      question: `Which rules is ${name} writing?`,
      href: buildSectionHref(rulesTbl.id),
      hint: `Jump to ${countLabel(rulesTbl.count, 'review row')} on this page.`,
    });
  }
  const gaoTbl = findNonEmptyTable(dossier, /gao|recommend|audit/i);
  if (gaoTbl) {
    pushUniqueQuestion(out, seen, {
      question: `Which GAO recommendations target ${name}?`,
      href: buildSectionHref(gaoTbl.id),
      hint: `See ${countLabel(gaoTbl.count, 'open recommendation')}.`,
    });
  }
  const meetTbl = findNonEmptyTable(dossier, /meeting|lobby|stakeholder/i);
  if (meetTbl) {
    pushUniqueQuestion(out, seen, {
      question: `Who lobbied or met with ${name}?`,
      href: buildSectionHref(meetTbl.id),
      hint: `Open ${countLabel(meetTbl.count, 'meeting or lobbying row')}.`,
    });
  }
  const formerCount = relationshipCount(dossier, /former_official/i);
  if (formerCount > 0) {
    pushUniqueQuestion(out, seen, {
      question: `Which former officials worked at ${name}?`,
      href: buildSectionHref('profile-relationships'),
      hint: `${countLabel(formerCount, 'recorded relationship')} on file.`,
    });
  }
  if (dossier.lineageStages && dossier.lineageStages.length > 0) {
    pushUniqueQuestion(out, seen, {
      question: `How has ${name} changed or been reorganized?`,
      href: buildSectionHref('profile-lineage'),
      hint: `${countLabel(dossier.lineageStages.length, 'lineage stage')} recorded.`,
    });
  }
}

function addMemberQuestions(
  dossier: LiveArchetypeDossier,
  name: string,
  out: NextQuestionLink[],
  seen: Set<string>
): void {
  const billsTbl = findNonEmptyTable(dossier, /bill|legislat|sponsor/i);
  if (billsTbl) {
    pushUniqueQuestion(out, seen, {
      question: `Which bills did ${name} sponsor or touch?`,
      href: buildSectionHref(billsTbl.id),
      hint: `Jump to ${countLabel(billsTbl.count, 'bill row')}.`,
    });
  }
  const tradeTbl = findNonEmptyTable(dossier, /member-financial-disclosures|disclosure_transactions|stock trade/i);
  if (tradeTbl) {
    pushUniqueQuestion(out, seen, {
      question: `What stock trades did ${name} report?`,
      href: buildSectionHref(tradeTbl.id),
      hint: `See ${countLabel(tradeTbl.count, 'reported trade')}.`,
    });
  }
  const scorecardTbl = findNonEmptyTable(dossier, /member-scorecards|scorecard_member_ratings/i);
  if (scorecardTbl) {
    pushUniqueQuestion(out, seen, {
      question: `How do advocacy groups rate ${name}?`,
      href: buildSectionHref(scorecardTbl.id),
      hint: `See ${countLabel(scorecardTbl.count, 'scorecard rating')}.`,
    });
  }
  const commCount = relationshipCount(dossier, /committee_member/i);
  if (commCount > 0) {
    pushUniqueQuestion(out, seen, {
      question: `Which committees does ${name} serve on?`,
      href: buildSectionHref('profile-relationships'),
      hint: `${countLabel(commCount, 'committee link')} on file.`,
    });
  }
  const pacCount = relationshipCount(dossier, /campaign|pac|committee_of|connected/i);
  if (pacCount > 0) {
    pushUniqueQuestion(out, seen, {
      question: `Which campaign committees connect to ${name}?`,
      href: buildSectionHref('profile-relationships'),
      hint: `${countLabel(pacCount, 'committee link')} recorded.`,
    });
  }
}

function addCourtCaseQuestions(
  dossier: LiveArchetypeDossier,
  name: string,
  out: NextQuestionLink[],
  seen: Set<string>
): void {
  const decisionTbl = findNonEmptyTable(dossier, /decision|vote|opinion|scdb|docket|profile/i);
  if (decisionTbl) {
    pushUniqueQuestion(out, seen, {
      question: `How did the court decide ${name}?`,
      href: buildSectionHref(decisionTbl.id),
      hint: `Jump to ${countLabel(decisionTbl.count, 'decision row')} on this page.`,
    });
  }
  const relCount = relationshipCount(dossier);
  if (relCount > 0) {
    pushUniqueQuestion(out, seen, {
      question: `Which judges, courts, or statutes connect to ${name}?`,
      href: buildSectionHref('profile-relationships'),
      hint: `${countLabel(relCount, 'linked public record')} on file.`,
    });
  }
  pushUniqueQuestion(out, seen, {
    question: `How does ${name} compare with other Supreme Court rulings?`,
    href: buildDashboardSearchHref('supreme-court-cases', name),
    hint: 'Explore Supreme Court vote splits, eras, and precedents.',
  });
}

function addCourtQuestions(
  dossier: LiveArchetypeDossier,
  name: string,
  out: NextQuestionLink[],
  seen: Set<string>
): void {
  const judgeRels = dossier.relationships.filter(
    (r) => r.relationshipType === 'judge_of' || r.relationshipType === 'appointed_to'
  );
  // Count distinct judges consistently with buildCourtAtAGlance (do not double-count appointed_to edges).
  const distinctJudgeCount = new Set(
    judgeRels.map((r) => r.subjectId || r.subjectLabel).filter(Boolean)
  ).size;
  if (distinctJudgeCount > 0) {
    pushUniqueQuestion(out, seen, {
      question: `Which judges sit on or were appointed to ${name}?`,
      href: buildSectionHref('profile-relationships'),
      hint: `${countLabel(distinctJudgeCount, 'federal judge')} linked to this court.`,
    });
  }
  pushUniqueQuestion(out, seen, {
    question: `Which agency rules have been challenged in federal court?`,
    href: '#/dashboard/agency-court-challenges',
    hint: 'Browse administrative-law dockets and CFR citations.',
  });
  pushUniqueQuestion(out, seen, {
    question: `How has the Supreme Court voted on major cases?`,
    href: '#/dashboard/supreme-court-cases',
    hint: 'Explore Supreme Court decisions, vote splits, and eras.',
  });
}

function formatShortIsoDate(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  const dt = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function addOrganizationQuestions(
  dossier: LiveArchetypeDossier,
  name: string,
  out: NextQuestionLink[],
  seen: Set<string>
): void {
  const testimonyRels = dossier.relationships
    .filter((r) => r.relationshipType === 'testified_representing')
    .sort((a, b) => (b.validFrom ?? '').localeCompare(a.validFrom ?? ''));
  if (testimonyRels.length > 0) {
    const latest = testimonyRels[0];
    const latestDate = formatShortIsoDate(latest.validFrom);
    pushUniqueQuestion(out, seen, {
      question: `Who testified for ${name} most recently?`,
      href: buildSectionHref('profile-relationships'),
      hint: latest.subjectLabel
        ? `${latest.subjectLabel}${latestDate ? ` on ${latestDate}` : ''}.${testimonyRels.length > 1 ? ` ${countLabel(testimonyRels.length, 'total appearance')} for ${name}.` : ''}`
        : `${countLabel(testimonyRels.length, 'congressional testimony appearance')} for ${name}.`,
    });
    pushUniqueQuestion(out, seen, {
      question: `Which hearings featured witnesses from ${name}?`,
      href: `#/dashboard/hearings-and-witnesses?tab=witnesses&q=${encodeURIComponent(dossier.title)}`,
      hint: `Search ${countLabel(testimonyRels.length, 'hearing appearance')} in hearings and witnesses.`,
    });
  }

  const secTbl = findNonEmptyTable(dossier, /sec_filings|sec_reported_facts|corporate reports/i);
  if (secTbl) {
    pushUniqueQuestion(out, seen, {
      question: `What financial reports has ${name} filed with the SEC?`,
      href: buildSectionHref(secTbl.id),
      hint: `Jump to ${countLabel(secTbl.count, 'SEC filing row')}.`,
    });
  }

  const costTbl = findNonEmptyTable(dossier, /hospital_cost_reports|cost report/i);
  if (costTbl) {
    pushUniqueQuestion(out, seen, {
      question: `What Medicare cost reports were filed by ${name}?`,
      href: buildSectionHref(costTbl.id),
      hint: `Jump to ${countLabel(costTbl.count, 'cost report row')}.`,
    });
  }

  const awardTbl = findNonEmptyTable(dossier, /usaspending|gsa_lease|award|contract/i);
  if (awardTbl) {
    pushUniqueQuestion(out, seen, {
      question: `Which federal awards or leases involve ${name}?`,
      href: buildSectionHref(awardTbl.id),
      hint: `See ${countLabel(awardTbl.count, 'award or lease row')}.`,
    });
  }

  const ownershipCount = relationshipCount(
    dossier,
    /ultimate_parent|subsidiary_of|connected_organization|director_of|officer_of|ten_percent_owner_of/i
  );
  if (ownershipCount > 0) {
    pushUniqueQuestion(out, seen, {
      question: `Who owns, governs, or connects to ${name}?`,
      href: buildSectionHref('profile-relationships'),
      hint: `${countLabel(ownershipCount, 'ownership or board link')} recorded.`,
    });
  }

  const formerCount = relationshipCount(dossier, /former_official_of/i);
  if (formerCount > 0) {
    pushUniqueQuestion(out, seen, {
      question: `Which former government officials worked with ${name}?`,
      href: buildSectionHref('profile-relationships'),
      hint: `${countLabel(formerCount, 'former-official record')} on file.`,
    });
  }
}

function addLowLinkFallbackQuestions(
  dossier: LiveArchetypeDossier,
  name: string,
  out: NextQuestionLink[],
  seen: Set<string>
): void {
  const stateId = dossier.identifiers.find((id) => /^state$/i.test(id.label))?.value?.trim();
  const isSam = /sam\.gov/i.test(dossier.archetypeLabel) || /sam\.gov/i.test(dossier.subtitle);

  if (dossier.archetype === 'corporate-family' || dossier.archetype === 'hospital-research') {
    pushUniqueQuestion(out, seen, {
      question: `Are there other filings or registrations named ${name}?`,
      href: `#/search?q=${encodeURIComponent(dossier.title)}`,
      hint: 'Check matching entities and registrations across all catalogs.',
    });
  }
  if (stateId && /^[A-Z]{2}$/.test(stateId)) {
    const stateLabel = US_STATE_BY_ABBR[stateId]?.name ?? stateId;
    pushUniqueQuestion(out, seen, {
      question: isSam
        ? `Which other SAM.gov registrants or awards are in ${stateLabel}?`
        : `Which other records are linked to ${stateLabel}?`,
      href: isSam
        ? `#/dashboard/awards-and-leases?q=${encodeURIComponent(stateId)}`
        : `#/search?q=${encodeURIComponent(stateId)}&type=${encodeURIComponent(dossier.archetype)}`,
      hint: isSam
        ? `Browse federal awards, leases, and contractors in ${stateLabel}.`
        : `Search ${stateLabel} records of the same type.`,
    });
  }
  const fallbackDash = ARCHETYPE_DEFAULT_DASHBOARD[dossier.archetype];
  if (fallbackDash) {
    pushUniqueQuestion(out, seen, {
      question: fallbackDash.question(name),
      href: buildDashboardSearchHref(fallbackDash.slug, dossier.title),
      hint: fallbackDash.hint,
    });
  }
  if (out.length < 2) {
    pushUniqueQuestion(out, seen, {
      question: `Where else does ${name} appear in public records?`,
      href: `#/search?q=${encodeURIComponent(dossier.title)}`,
      hint: 'Search every dataset and catalog for this name.',
    });
  }
}

function tableTitleToQuestion(title: string, name: string): string {
  const clean = title.trim();
  if (/profile$/i.test(clean)) {
    return `What key facts are recorded for ${name}?`;
  }
  if (/terms|service/i.test(clean)) {
    return `What terms of service are recorded for ${name}?`;
  }
  if (/names|aliases/i.test(clean)) {
    return `What other names appear for ${name}?`;
  }
  return `Which ${clean.toLowerCase()} are linked to ${name}?`;
}

function addGenericDataQuestions(
  dossier: LiveArchetypeDossier,
  name: string,
  out: NextQuestionLink[],
  seen: Set<string>
): void {
  if (dossier.documentContent) {
    pushUniqueQuestion(out, seen, {
      question: `What does the full text of ${name} say?`,
      href: buildSectionHref('executive-order-document'),
      hint: 'Jump directly to the published document text.',
    });
  }
  for (const tbl of dossier.tables) {
    if (tbl.rows.length === 0) continue;
    // Skip noisy generic relationship/alias tables for organizations; real questions come from addOrganizationQuestions.
    if (
      (dossier.archetype === 'hospital-research' || dossier.archetype === 'corporate-family') &&
      /^(?:archetype-edges|directory-names)$/i.test(tbl.id)
    ) {
      continue;
    }
    pushUniqueQuestion(out, seen, {
      question: tableTitleToQuestion(tbl.title, name),
      href: buildSectionHref(tbl.id),
      hint: `${countLabel(tbl.totalMatches ?? tbl.rows.length, 'row')} shown for ${name}.`,
    });
  }
  const relTotal = relationshipCount(dossier);
  if (relTotal > 0) {
    pushUniqueQuestion(out, seen, {
      question: `Who and what connects directly to ${name}?`,
      href: buildSectionHref('profile-relationships'),
      hint: `${countLabel(relTotal, 'linked public record')} on file.`,
    });
  }
  if (dossier.inConnectionGraph) {
    pushUniqueQuestion(out, seen, {
      question: `How does ${name} connect to other people or groups?`,
      href: buildSectionHref('dossier-connection-tracer'),
      hint: 'Trace shortest documented paths in the record graph.',
    });
  }
}

/**
 * Builds 2–3 record-specific next questions from actual dossier data (CL-IA-1 Rule 0.3).
 * Records with sparse links still receive grounded next questions from their state/name/dashboard.
 */
export function buildRecordNextQuestions(dossier: LiveArchetypeDossier): NextQuestionLink[] {
  if (dossier.notFound) return [];
  const name = shortRecordLabel(dossier);
  const out: NextQuestionLink[] = [];
  const seen = new Set<string>();

  if (dossier.archetype === 'federal-agency') {
    addAgencyQuestions(dossier, name, out, seen);
  } else if (dossier.archetype === 'member-of-congress') {
    addMemberQuestions(dossier, name, out, seen);
  } else if (dossier.archetype === 'court-case') {
    addCourtCaseQuestions(dossier, name, out, seen);
  } else if (dossier.archetype === 'court') {
    addCourtQuestions(dossier, name, out, seen);
  } else if (
    dossier.archetype === 'hospital-research' ||
    dossier.archetype === 'corporate-family'
  ) {
    addOrganizationQuestions(dossier, name, out, seen);
  }

  if (
    dossier.archetype !== 'hospital-research' &&
    dossier.archetype !== 'corporate-family' &&
    dossier.archetype !== 'member-of-congress' &&
    dossier.archetype !== 'court'
  ) {
    addGenericDataQuestions(dossier, name, out, seen);
  } else if (out.length < 2) {
    addGenericDataQuestions(dossier, name, out, seen);
  }

  if (out.length < 2) {
    addLowLinkFallbackQuestions(dossier, name, out, seen);
  }

  return out.slice(0, 3);
}
