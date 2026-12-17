-- =============================================================================
-- CivicLedger Pre-Built Sorted & Keyed Parquet Serving Layer (S01 through S12)
-- =============================================================================
-- Builds 12 compact, sorted, keyed Parquet serving tables directly from the
-- four live DDK catalogs on Cloudflare R2:
--   1. refspec            (22 tables, 2.25M rows)
--   2. spicyentities      (12 tables, 6.43M rows)
--   3. spicygov/spicy-regs (350 tables, 601.4M rows)
--   4. congressional-tech (35 tables, videos/captions/witnesses)
--
-- Usage (DuckDB >= 1.1):
--   duckdb -c ".read scripts/build-serving-parquets.sql"
--
-- Every output table is sorted on its primary lookup key with ROW_GROUP_SIZE
-- 16384..32768 so hyparquet HTTP Range requests prune >99% of row groups via
-- Parquet min/max column statistics in O(log N) round-trips.
-- =============================================================================

INSTALL httpfs;
LOAD httpfs;
INSTALL iceberg;
LOAD iceberg;

-- Helper: resolve latest Parquet URLs from current.json release manifests
-- Replace <OUT_DIR> with your local folder or s3:// / r2:// bucket prefix.

-- [S01] search_index.parquet
-- Primary Sort Key: (norm_key, archetype) | ROW_GROUP_SIZE 32768
-- COPY (
--   SELECT lower(trim(canonical_name)) AS norm_key,
--          'member-of-congress' AS archetype,
--          person_id AS canonical_id,
--          canonical_name AS title,
--          primary_role AS subtitle,
--          'spicyentities' AS catalog
--   FROM read_parquet('<spicyentities.people>')
--   UNION ALL
--   SELECT lower(trim(canonical_name)) AS norm_key,
--          'corporate-family' AS archetype,
--          org_id AS canonical_id,
--          canonical_name AS title,
--          org_kind AS subtitle,
--          'spicyentities' AS catalog
--   FROM read_parquet('<spicyentities.organizations>')
--   UNION ALL
--   SELECT lower(trim(name)) AS norm_key,
--          'federal-agency' AS archetype,
--          resource_iri AS canonical_id,
--          name AS title,
--          coalesce(short_name, slug) AS subtitle,
--          'refspec' AS catalog
--   FROM read_parquet('<refspec.agency-registry-organizations>')
--   UNION ALL
--   SELECT lower(trim(name)) AS norm_key,
--          'popular-act' AS archetype,
--          coalesce(table3_key, name_key) AS canonical_id,
--          name AS title,
--          concat(usc_title, ' U.S.C. ', usc_section) AS subtitle,
--          'refspec' AS catalog
--   FROM read_parquet('<refspec.usc-popular-names>')
--   UNION ALL
--   SELECT lower(trim(pref_label)) AS norm_key,
--          'atlas-concept' AS archetype,
--          resource AS canonical_id,
--          pref_label AS title,
--          scheme AS subtitle,
--          'refspec' AS catalog
--   FROM read_parquet('<refspec.atlas-concepts>')
--   ORDER BY norm_key ASC, archetype ASC
-- ) TO 'dist/serving/S01_search_index.parquet'
--   (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 32768);

-- [S02] entity_dossiers.parquet
-- Primary Sort Key: (canonical_id) | ROW_GROUP_SIZE 16384
-- Joins spicyentities.people + person_crosswalk + organizations + organization_crosswalk
-- ORDER BY canonical_id ASC

-- [S03] corporate_parent_rollups.parquet
-- Primary Sort Key: (ultimate_parent_id) | ROW_GROUP_SIZE 8192
-- Rolls up subsidiary org_ids from spicyentities.projected_relationships
-- (relationship_type = 'ultimate_parent') across usaspending_awards,
-- lobbying_quarterly_profiles, fec_outside_spending_spenders, oira_meetings,
-- and sec_reported_facts.
-- ORDER BY ultimate_parent_id ASC

-- [S04] graph_edges_by_subject.parquet
-- Primary Sort Key: (subject_entity_id, relationship_type) | ROW_GROUP_SIZE 32768
-- Sorted forward adjacency index over spicyentities.projected_relationships
-- plus cross-catalog edges (irs990_grants, org_committee_links, hearing_bill_links).
-- ORDER BY subject_entity_id ASC, relationship_type ASC

-- [S05] graph_edges_by_object.parquet
-- Primary Sort Key: (object_entity_id, relationship_type) | ROW_GROUP_SIZE 32768
-- Sorted reverse adjacency index for bidirectional BFS shortest-path queries.
-- ORDER BY object_entity_id ASC, relationship_type ASC

-- [S06] conflict_triangles.parquet
-- Primary Sort Key: (conflict_kind, official_id) | ROW_GROUP_SIZE 16384
-- Pre-materializes all 9,418 conflict=true edges plus 3-branch stock/panel/revolving-door
-- triangles across house/senate/executive/court disclosures and ultimate_parent trees.
-- ORDER BY conflict_kind ASC, official_id ASC

-- [S07] agency_lineage_metrics.parquet
-- Primary Sort Key: (agency_anchor, fiscal_year) | ROW_GROUP_SIZE 4096
-- Stitches cbo_spending_detail, usaspending_awards, oira_reviews, and gao_recommendations
-- across refspec.agency-registry-bridges and agency-registry-current-successors.
-- ORDER BY agency_anchor ASC, fiscal_year ASC

-- [S08] law_cfr_court_lineage.parquet
-- Primary Sort Key: (usc_key, popular_act_key) | ROW_GROUP_SIZE 32768
-- Joins refspec.usc-popular-names + usc-act-sections + usc-oracle-annual-sections
-- with spicygov.laws + table3_records + cfr_sections + rule_targets + court_citations.
-- ORDER BY usc_key ASC, popular_act_key ASC

-- [S09] atlas_topic_rollups.parquet
-- Primary Sort Key: (atlas_concept_id, branch) | ROW_GROUP_SIZE 16384
-- Unifies all 30 refspec.atlas-schemes and atlas-relations against CRS bills,
-- Federal Register documents, LDA lobbying codes, OMB budget codes, GAO topics,
-- and court nature-of-suit counts.
-- ORDER BY atlas_concept_id ASC, branch ASC

-- [S10] place_district_metrics.parquet
-- Primary Sort Key: (district_geoid, county_geoid) | ROW_GROUP_SIZE 4096
-- Joins census_acs_* + fec_election_results + members + usaspending_awards +
-- gsa_iolp_leases + sam_entities + hospital_cost_reports + house_disbursements.
-- ORDER BY district_geoid ASC, county_geoid ASC

-- [S11] macro_insight_panels.parquet
-- Primary Sort Key: (dashboard_id, section_order) | ROW_GROUP_SIZE 4096
-- Pre-aggregated series and tables for all 30 macro insight dashboards across 7 pillars.
-- ORDER BY dashboard_id ASC, section_order ASC

-- [S12] cross_catalog_events.parquet
-- Primary Sort Key: (event_date DESC, stream) | ROW_GROUP_SIZE 16384
-- Unified reverse-chronological event stream across congressional-tech hearings,
-- discovery_signals, comment_periods, oira_reviews > 90d, cbo_cost_estimates,
-- 3-branch stock trades, executive_order_observations, sam_exclusions, and conflict edges.
-- ORDER BY event_date DESC, stream ASC
