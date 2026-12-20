import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type {
  DdkTableRef,
  RollupMode,
} from '../../../types/navigation.ts';
import type {
  DataTableSection,
  KeyStat,
} from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

export function transformPacCommitteeEnrichment(
  opts: { name: string; fecCommitteeId?: string },
  spenderRows: RawDossierRow[],
  profileRows: RawDossierRow[]
): { tables: DataTableSection[]; stats: KeyStat[]; ddkTables: DdkTableRef[] } {
  const tables: DataTableSection[] = [];
  const stats: KeyStat[] = [];
  const ddkTables: DdkTableRef[] = [];

  const cleanId = (opts.fecCommitteeId ?? '').trim().toUpperCase();
  const cleanName = opts.name.trim().toLowerCase();

  const profMatches = profileRows
    .filter(
      (p) =>
        (cleanId && s(p.entity_id).toUpperCase() === cleanId) ||
        (cleanName.length >= 5 && s(p.entity_name).toLowerCase() === cleanName)
    )
    .sort((a, b) => n(b.source_cycle) - n(a.source_cycle));

  if (profMatches.length > 0) {
    const totalReceipts = profMatches.reduce((acc, p) => acc + n(p.receipts), 0);
    tables.push({
      id: 'pac-fec-finances',
      title: 'FEC Campaign Finance Totals by Cycle',
      subtitle: 'Receipts, disbursements, cash on hand, and debts reported to the Federal Election Commission.',
      sourceTable: 'fec_financial_profiles',
      columns: [
        { key: 'cycle', label: 'Cycle', mono: true },
        { key: 'receipts', label: 'Receipts', align: 'right', mono: true },
        { key: 'disbursements', label: 'Disbursements', align: 'right', mono: true },
        { key: 'coh', label: 'Cash on Hand', align: 'right', mono: true },
      ],
      rows: profMatches.slice(0, 20).map((p, idx) => ({
        id: `pf-${idx}`,
        cells: {
          cycle: s(p.source_cycle) || '—',
          receipts: formatUsdCompact(n(p.receipts)),
          disbursements: formatUsdCompact(n(p.disbursements)),
          coh: formatUsdCompact(n(p.cash_on_hand)),
        },
      })),
    });
    stats.push({
      label: 'FEC receipts',
      value: formatUsdCompact(totalReceipts),
      targetSectionId: 'pac-fec-finances',
      plainNote: `Across ${profMatches.length} election ${profMatches.length === 1 ? 'cycle' : 'cycles'} indexed.`,
      stafferNote: 'fec_financial_profiles.',
    });
    ddkTables.push({ tableName: 'fec_financial_profiles', plainRole: 'FEC committee financial summary profiles' });
  }

  const rawSpendMatches = spenderRows.filter(
    (x) =>
      (cleanId && s(x.spender_id).toUpperCase() === cleanId) ||
      (cleanName.length >= 5 && s(x.spender_name).toLowerCase() === cleanName)
  );

  if (rawSpendMatches.length > 0) {
    const byCycle = new Map<
      string,
      { cycle: string; support: number; oppose: number; total: number; topCandidate: string; topAmt: number }
    >();
    let totalOutside = 0;
    for (const x of rawSpendMatches) {
      const cyc = s(x.source_cycle) || '—';
      const amt = n(x.total);
      const so = s(x.support_oppose).toUpperCase();
      totalOutside += amt;
      const cur = byCycle.get(cyc) ?? { cycle: cyc, support: 0, oppose: 0, total: 0, topCandidate: '', topAmt: 0 };
      if (so === 'S') cur.support += amt;
      else if (so === 'O') cur.oppose += amt;
      cur.total += amt;
      if (amt > cur.topAmt && s(x.candidate_name)) {
        cur.topAmt = amt;
        cur.topCandidate = `${so === 'O' ? 'Opposed' : 'Supported'} ${normalizeDisplayName(s(x.candidate_name))}`;
      }
      byCycle.set(cyc, cur);
    }
    const grouped = Array.from(byCycle.values()).sort((a, b) => n(b.cycle) - n(a.cycle));
    tables.push({
      id: 'pac-outside-spending',
      title: 'Independent Expenditures (Support vs. Oppose)',
      subtitle: 'Outside spending filed with the FEC to support or oppose federal candidates.',
      sourceTable: 'fec_outside_spending_spenders',
      columns: [
        { key: 'cycle', label: 'Cycle', mono: true },
        { key: 'support', label: 'Support', align: 'right', mono: true },
        { key: 'oppose', label: 'Oppose', align: 'right', mono: true },
        { key: 'total', label: 'Total Outside Spend', align: 'right', mono: true },
      ],
      rows: grouped.slice(0, 20).map((x, idx) => ({
        id: `osp-${idx}`,
        cells: {
          cycle: x.cycle,
          support: formatUsdCompact(x.support),
          oppose: formatUsdCompact(x.oppose),
          total: formatUsdCompact(x.total),
        },
        cellSubtext: x.topCandidate ? { cycle: x.topCandidate } : undefined,
      })),
    });
    stats.push({
      label: 'Outside spending',
      value: formatUsdCompact(totalOutside),
      targetSectionId: 'pac-outside-spending',
      plainNote: 'Independent expenditures supporting or opposing candidates.',
      stafferNote: 'fec_outside_spending_spenders.',
    });
    ddkTables.push({ tableName: 'fec_outside_spending_spenders', plainRole: 'FEC outside spending summaries' });
  }

  return { tables, stats, ddkTables };
}

export async function enrichPacCommitteeDossier(opts: {
  name: string;
  fecCommitteeId?: string;
}): Promise<{ tables: DataTableSection[]; stats: KeyStat[]; ddkTables: DdkTableRef[] }> {
  const [spendersSlice, profilesSlice] = await Promise.all([
    readCachedDossierSlice(
      'fec_outside_spending_spenders',
      ['spender_id', 'spender_name', 'candidate_name', 'support_oppose', 'total', 'source_cycle', 'reported_transaction_count'],
      5000,
      false
    ),
    readCachedDossierSlice(
      'fec_financial_profiles',
      ['entity_kind', 'entity_id', 'entity_name', 'source_cycle', 'receipts', 'disbursements', 'cash_on_hand', 'debts_owed'],
      10000,
      false
    ),
  ]);

  return transformPacCommitteeEnrichment(opts, spendersSlice.rows, profilesSlice.rows);
}

export async function buildPacCommitteeDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const trimmed = key.trim();
  const upper = trimmed.toUpperCase();
  const lower = trimmed.toLowerCase();
  const isFecId = /^C\d{8}$/.test(upper);

  const [headCommittees, tailCommittees, preEnriched] = await Promise.all([
    readCachedDossierSlice(
      'fec_committees',
      [
        'committee_id',
        'name',
        'committee_type_full',
        'designation_full',
        'party_full',
        'state',
        'treasurer_name',
      ],
      12000,
      false
    ),
    readCachedDossierSlice(
      'fec_committees',
      [
        'committee_id',
        'name',
        'committee_type_full',
        'designation_full',
        'party_full',
        'state',
        'treasurer_name',
      ],
      12000,
      true
    ),
    enrichPacCommitteeDossier({
      name: trimmed,
      fecCommitteeId: isFecId ? upper : undefined,
    }),
  ]);

  const committees = [...headCommittees.rows, ...tailCommittees.rows];
  const matched =
    committees.find((c) => s(c.committee_id).toUpperCase() === upper) ??
    committees.find((c) => s(c.name).toLowerCase() === lower);

  const fecId = s(matched?.committee_id) || (isFecId ? upper : '');
  const displayName = normalizeDisplayName(s(matched?.name) || trimmed);
  const enriched =
    preEnriched.tables.length > 0 || !matched
      ? preEnriched
      : await enrichPacCommitteeDossier({ name: displayName, fecCommitteeId: fecId || undefined });

  if (!matched && enriched.tables.length === 0) return null;

  const committeeTypeFull = s(matched?.committee_type_full);
  const committeeState = s(matched?.state);
  const committeeDesig = s(matched?.designation_full);
  const committeeTreasurer = s(matched?.treasurer_name);
  const fecUrl = fecId ? `https://www.fec.gov/data/committee/${encodeURIComponent(fecId)}/` : undefined;
  return {
    key: fecId || trimmed,
    archetype: 'pac-committee',
    archetypeLabel: committeeTypeFull || spec.label,
    engineGroup: spec.engineGroup,
    title: displayName,
    subtitle: [
      committeeTypeFull || 'Political Committee',
      fecId ? `FEC ${fecId}` : '',
      committeeState,
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'fec_committees',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${displayName}${fecId ? ` (FEC ${fecId})` : ''} is registered with the Federal Election Commission${committeeTypeFull ? ` as a ${committeeTypeFull}` : ''}${committeeState ? ` in ${committeeState}` : ''}.`,
    whyItMatters:
      'Tracks FEC committee registration, campaign finance receipts and disbursements, and independent expenditures.',
    externalLinks: fecUrl ? [{ label: 'Open FEC Committee Profile', url: fecUrl }] : [],
    identifiersHeading: 'FEC Committee Record',
    identifiers: [
      ...(fecId ? [{ label: 'FEC Committee ID', value: fecId, system: 'fec_committee', href: fecUrl }] : []),
      ...(committeeDesig ? [{ label: 'Designation', value: committeeDesig, system: 'plain' }] : []),
      ...(committeeTreasurer ? [{ label: 'Treasurer', value: normalizeDisplayName(committeeTreasurer), system: 'plain' }] : []),
      ...(committeeState ? [{ label: 'State', value: committeeState, system: 'plain' }] : []),
    ],
    stats: enriched.stats,
    relationships: [],
    tables: enriched.tables,
    ddkTables: [
      {
        tableName: 'fec_committees',
        plainRole: 'FEC registered political committees',
        filterHint: fecId ? `committee_id = '${fecId}'` : undefined,
      },
      ...enriched.ddkTables,
    ],
  };
}
