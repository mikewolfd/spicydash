import { scanReleaseTable } from '../src/server/core/parquetSlice.ts';
import { getLiveManifest } from '../src/server/manifestService.ts';
const m = await getLiveManifest();
type R = Record<string, unknown>;
const show = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? String(x) : x))?.slice(0, 260);
async function look(table: string, columns: string[], opts: { enums?: string[]; pick?: (r: R) => boolean; n?: number; per?: string } = {}) {
  try {
    const counts = new Map<string, Map<string, number>>(); const per = new Map<string, number>(); const shown: R[] = []; let n = 0, at = 0;
    await scanReleaseTable(m, table, columns, (rows) => {
      for (const row of rows) {
        n++;
        if (shown.length < (opts.n ?? 3) && (opts.pick ? opts.pick(row) : at++ % 997 === 5)) shown.push(row);
        if (opts.per) per.set(String(row[opts.per]), (per.get(String(row[opts.per])) ?? 0) + 1);
        for (const c of opts.enums ?? []) { const e = counts.get(c) ?? new Map(); counts.set(c, e); const k = String(show(row[c])).slice(0, 80); if (e.size < 5000 || e.has(k)) e.set(k, (e.get(k) ?? 0) + 1); }
      }
    });
    console.log(`\n### ${table} ${n}`);
    for (const r of shown) console.log('  ROW ' + Object.entries(r).map(([k, v]) => `${k}=${show(v)}`).join(' | '));
    for (const [c, e] of counts) console.log(`  ENUM ${c} (${e.size}): ` + [...e].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k}:${v}`).join(', '));
    if (opts.per) { const v = [...per.values()].sort((a, b) => a - b); console.log(`  PER ${opts.per}: keys ${v.length} median ${v[v.length >> 1]} p99 ${v[Math.floor(v.length * 0.99)]} max ${v.at(-1)}`); }
  } catch (e) { console.log(`### ${table} ERR ${String(e).slice(0, 200)}`); }
}
const dockets = new Set(['EPA-HQ-OAR-2023-0072', 'FAA-2024-1395']);
await look('feed_summary', ['docket_id', 'agency_code', 'title', 'docket_type', 'modify_date', 'abstract', 'comment_count', 'comment_end_date', 'date_created'], { enums: ['docket_type', 'agency_code'], pick: (r) => dockets.has(String(r.docket_id)) || String(r.docket_id) === 'IRS-2024-0029' });
await look('dockets', ['docket_id', 'title', 'docket_type', 'rin'], { enums: ['rin'], pick: (r) => dockets.has(String(r.docket_id)) });
await look('docket_attributes', ['docket_id', 'category', 'keywords', 'organization', 'program', 'short_title', 'sub_type', 'effective_date', 'generic'], { enums: ['category', 'sub_type', 'program'], pick: (r) => dockets.has(String(r.docket_id)) });
await look('fr_docket_links', ['docket_id', 'document_number', 'title', 'document_type', 'subtype', 'publication_date', 'link_source'], { enums: ['document_type', 'link_source'], pick: (r) => dockets.has(String(r.docket_id)), n: 5, per: 'docket_id' });
await look('documents', ['document_id', 'docket_id', 'title', 'document_type', 'posted_date', 'comment_end_date', 'fr_doc_num', 'withdrawn'], { enums: ['document_type'], pick: (r) => dockets.has(String(r.docket_id)), n: 6, per: 'docket_id' });
await look('comments', ['comment_id', 'docket_id', 'organization', 'title', 'posted_date', 'category'], { enums: ['category'], pick: (r) => dockets.has(String(r.docket_id)) && Boolean(r.organization), n: 8 });
await look('amendments', ['amendment_id', 'congress', 'amendment_type', 'amendment_number', 'purpose', 'description', 'submitted_date', 'proposed_date', 'chamber', 'latest_action_date', 'latest_action_text', 'sponsor_bioguide_id', 'sponsor_full_name', 'sponsor_party', 'amended_bill_id', 'amended_amendment_id', 'update_date', 'detail_read'], { enums: ['congress', 'amendment_type', 'detail_read', 'latest_action_text'], per: 'amended_bill_id', n: 6 });
await look('law_code_sections', ['law_id', 'law_number', 'number', 'usc_title', 'usc_section', 'action', 'act_section', 'usc_section_key', 'usc_place', 'congress', 'stated_laws'], { enums: ['action', 'congress'], per: 'law_id', n: 4 });
await look('laws', ['law_id', 'bill_id', 'congress', 'number', 'title', 'approved_date', 'law_section_count'], { enums: ['congress'] });
await look('table3_records', ['act_key', 'congress', 'act_date', 'act_section', 'usc_title', 'usc_section', 'status', 'usc_section_key', 'usc_place'], { enums: ['congress', 'status'], per: 'act_key' });
await look('court_people_positions', ['person_id', 'position_type', 'job_title', 'sector', 'organization_name', 'date_start', 'date_termination', 'date_granularity_start', 'court_id', 'termination_reason', 'how_selected', 'appointer_id', 'votes_yes', 'votes_no'], { enums: ['position_type', 'sector', 'termination_reason', 'how_selected'], per: 'person_id', n: 5 });
await look('court_people_educations', ['person_id', 'degree_level', 'degree_detail', 'degree_year', 'school_id'], { enums: ['degree_level'] });
await look('court_people_political_affiliations', ['person_id', 'political_party', 'source', 'date_start', 'date_end'], { enums: ['political_party', 'source'] });
await look('court_financial_disclosure_positions', ['financial_disclosure_id', 'position', 'organization_name', 'redacted'], { enums: ['position', 'redacted'] });
await look('court_financial_disclosure_debts', ['financial_disclosure_id', 'creditor_name', 'description', 'value_code'], { enums: ['value_code'] });
await look('court_financial_disclosure_non_investment_income', ['financial_disclosure_id', 'date_raw', 'source_type', 'income_amount'], {});
await look('ofac_entity_observations', ['snapshot_id', 'selected_list', 'entity_id', 'entity_type_raw', 'primary_names_json', 'names_json', 'list_memberships_json', 'programs_json', 'sanction_types_json', 'legal_authorities_json', 'addresses_json', 'identifiers_json', 'relationships_json', 'features_json'], { enums: ['selected_list', 'entity_type_raw', 'snapshot_id', 'programs_json'], n: 4 });
await look('gao_decisions', ['decision_number', 'b_numbers', 'decision_type', 'title', 'topics', 'url', 'released_date', 'decided_date', 'decision_status', 'outcome', 'source'], { enums: ['decision_type', 'decision_status', 'outcome', 'source'], n: 5 });
await look('fec_legal_matters', ['matter_id', 'record_id', 'matter_type', 'native_matter_id', 'title', 'description', 'status', 'source_url', 'committee_id', 'candidate_id', 'final_determination_amount', 'payment_amount', 'mur_type', 'is_pending', 'is_published', 'reported_cycle'], { enums: ['matter_type', 'status', 'mur_type'], pick: () => true, n: 5 });
await look('fec_legal_parties', ['matter_record_id', 'role', 'reported_name', 'native_entity_id', 'entity_type'], { enums: ['role', 'entity_type'] });
await look('fec_legal_events', ['matter_record_id', 'event_type', 'event_date', 'description', 'actor_name', 'vote_type', 'amount'], { enums: ['event_type'], n: 5 });
await look('fec_legal_documents', ['matter_record_id', 'title', 'category', 'document_type', 'url', 'document_date'], { enums: ['category', 'document_type'] });
await look('grants_opportunity_observations', ['snapshot_date', 'notice_type', 'opportunity_id', 'version', 'opportunity_number', 'title', 'agency_code', 'agency_name', 'description', 'post_date', 'close_date', 'award_ceiling', 'award_floor', 'estimated_total_program_funding', 'eligibility_labels_json', 'funding_category_labels_json', 'assistance_listing_numbers_json', 'archive_date'], { enums: ['notice_type', 'snapshot_date', 'funding_category_labels_json'], per: 'opportunity_id' });
await look('cfr_sections', ['cfr_ref', 'title', 'part', 'section', 'heading', 'structure_level', 'edition_year', 'part_granule'], { enums: ['structure_level', 'edition_year'], n: 5 });
await look('federal_register_cfr_references', ['document_number', 'publication_date', 'title', 'part', 'chapter'], { per: 'part' });
await look('committee_reports', ['package_id', 'title', 'report_number', 'chamber', 'date_issued', 'bill_id', 'recital_bill_id', 'congress'], { enums: ['congress'] });
await look('house_disbursements_summary', ['report_year', 'report_quarter', 'organization', 'program', 'description', 'ytd_amount', 'qtd_amount', 'row_kind'], { enums: ['report_year', 'program', 'row_kind'], n: 4 });
process.exit(0);
