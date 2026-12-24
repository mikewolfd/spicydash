import { columnBytes, openReleaseTableParts, scanReleaseTable } from '../src/server/core/parquetSlice.ts';
import { getLiveManifest } from '../src/server/manifestService.ts';
import { describeSourcePart, canReadFromSource } from '../src/server/core/sourceBlocks.ts';
const m = await getLiveManifest();
const want: [string, string, string[]][] = [
  ['feed_summary', 'docket_id', ['docket_id', 'title', 'docket_type', 'agency_code', 'modify_date', 'comment_count', 'comment_end_date', 'date_created']],
  ['feed_summary', 'docket_id', ['abstract']],
  ['dockets', 'docket_id', ['docket_id', 'title', 'docket_type', 'rin', 'abstract', 'agency_code', 'modify_date']],
  ['fr_docket_links', 'docket_id', ['docket_id', 'document_number', 'title', 'document_type', 'publication_date']],
  ['fr_docket_links', 'docket_id', ['docket_id', 'document_number', 'document_type', 'publication_date']],
  ['documents', 'docket_id', ['document_id', 'docket_id', 'title', 'document_type', 'posted_date', 'comment_end_date', 'file_url']],
  ['documents', 'docket_id', ['docket_id', 'document_id', 'document_type', 'posted_date']],
  ['comments_index', 'docket_id', ['docket_id', 'year', 'month', 'row_count']],
  ['comments', 'docket_id', ['comment_id', 'docket_id', 'organization', 'title', 'posted_date']],
  ['comments', 'docket_id', ['docket_id', 'organization']],
  ['amendments', 'amended_bill_id', ['amendment_id', 'congress', 'amendment_type', 'amendment_number', 'purpose', 'description', 'submitted_date', 'latest_action_date', 'latest_action_text', 'sponsor_bioguide_id', 'sponsor_full_name', 'amended_bill_id', 'amended_amendment_id']],
  ['amendments', 'amendment_id', ['amendment_id', 'purpose', 'description']],
  ['law_code_sections', 'law_id', ['law_id', 'usc_title', 'usc_section', 'action', 'act_section', 'usc_section_key', 'usc_place']],
  ['table3_records', 'act_key', ['act_key', 'act_section', 'usc_title', 'usc_section', 'status', 'usc_section_key', 'usc_place']],
  ['gao_decisions', 'decision_number', ['decision_number', 'title', 'url', 'decision_type', 'decided_date', 'decision_status', 'outcome']],
  ['ofac_entity_observations', 'entity_id', ['entity_id', 'primary_names_json', 'names_json', 'programs_json', 'addresses_json', 'relationships_json', 'features_json']],
  ['grants_opportunity_observations', 'opportunity_id', ['opportunity_id', 'opportunity_number', 'title', 'agency_name', 'post_date', 'close_date', 'award_ceiling', 'award_floor', 'estimated_total_program_funding', 'funding_category_labels_json', 'assistance_listing_numbers_json']],
  ['grants_opportunity_observations', 'opportunity_id', ['description']],
  ['court_people_positions', 'person_id', ['person_id', 'position_type', 'job_title', 'organization_name', 'date_start', 'date_termination', 'date_granularity_start', 'date_granularity_termination', 'court_id', 'termination_reason', 'appointer_id']],
  ['court_people_educations', 'person_id', ['person_id', 'degree_detail', 'degree_level', 'degree_year', 'school_id']],
  ['house_disbursements_summary', 'organization', ['report_year', 'report_quarter', 'organization', 'program', 'description', 'ytd_amount', 'qtd_amount', 'row_kind']],
  ['federal_register_documents', 'document_number', ['document_number', 'docket_ids', 'title', 'type', 'publication_date']],
];
for (const [table, key, columns] of want) {
  try {
    const parts = await openReleaseTableParts(m, table);
    const groups = parts.flatMap((p) => p.meta.row_groups);
    const d = parts.map(({ file, meta }) => describeSourcePart({ url: 'x', byteLength: file.byteLength }, meta, key, columns));
    const range = groups.slice(0, 3).map((g) => { const c = g.columns.find((x) => x.meta_data?.path_in_schema[0] === key); const s = c?.meta_data?.statistics; const t = (v: unknown) => v instanceof Uint8Array ? new TextDecoder().decode(v) : String(v); return `${t(s?.min_value)}..${t(s?.max_value)}`; });
    const direct = d.every(Boolean) && canReadFromSource(d as never);
    console.log(`SIZE ${table}[${key}] ${columns.length}c ${((await columnBytes(m, table, columns)) / 1e6).toFixed(1)}MB files=${parts.length} groups=${groups.length} described=${d.filter(Boolean).length} direct=${direct} ${range.join(' ; ')}`);
  } catch (e) { console.log(`SIZE ${table} ERR ${String(e).slice(0, 150)}`); }
}
const texts: string[] = [];
await scanReleaseTable(m, 'ofac_entity_observations', ['entity_id', 'entity_type_raw', 'names_json', 'programs_json', 'addresses_json', 'relationships_json', 'features_json', 'legal_authorities_json', 'identifiers_json', 'list_memberships_json'], (rows) => { for (const r of rows) if (['10410', '17354'].includes(String(r.entity_id))) texts.push(JSON.stringify(r).replaceAll('{https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/ENHANCED_XML}', '').replace(/\\+n\s*/g, '')); });
for (const t of texts) console.log('OFAC ' + t.slice(0, 7000));
process.exit(0);
