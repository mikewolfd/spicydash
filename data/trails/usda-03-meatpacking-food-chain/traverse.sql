-- Trail USDA-03: Meatpacking and food-chain corporate footprint across USDA (012) procurement awards,
-- EPA Toxics Release Inventory (NAICS 3116 animal slaughtering and processing), White House OIRA
-- stakeholder meetings, and Senate LDA agricultural/food lobbying (AGR/FOO).
-- Example query for DuckDB. The site does not run or read this file.
-- Resolves live Parquet URLs from the current SpicyGov catalog pointer (no hardcoded release hashes).
-- Notes:
--   1. Organization names are normalized conservatively here; for cross-registry ID resolution,
--      pair with spicyentities-v2 once Wave 9 publishes.
--   2. Optional enrichment: when usda_fsis_mpi_plants is staged in the catalog, join by
--      normalized operator name to add volume-weighted slaughter size classes (never raw plant-count HHI).
INSTALL httpfs; LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
SET VARIABLE awards_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usaspending_awards'
);
SET VARIABLE tx_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usaspending_transactions'
);
SET VARIABLE tri_fac_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'epa_tri_facilities'
);
SET VARIABLE tri_rel_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'epa_tri_releases'
);
SET VARIABLE oira_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'oira_meetings'
);
SET VARIABLE lda_filings_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'lobbying_filings'
);
SET VARIABLE lda_activities_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'lobbying_activities'
);

WITH tri_meatpacking AS (
  SELECT
    upper(trim(coalesce(f.standardized_parent_company_name, f.parent_company_name, f.facility_name))) AS org_key,
    count(DISTINCT f.tri_facility_id) AS tri_plants_3116,
    count(DISTINCT f.state) AS tri_states,
    sum(r.total_releases) AS tri_total_releases_lbs
  FROM read_parquet(getvariable('tri_fac_urls')) AS f
  JOIN read_parquet(getvariable('tri_rel_urls')) AS r
    ON r.reporting_year = f.reporting_year
   AND r.tri_facility_id = f.tri_facility_id
  WHERE f.naics_primary LIKE '3116%'
    AND r.unit_of_measure = 'Pounds'
  GROUP BY org_key
),
usda_awards_by_org AS (
  SELECT
    upper(trim(tx.recipient_name)) AS org_key,
    count(DISTINCT a.award_key) AS usda_award_count,
    sum(tx.federal_action_obligation) AS usda_obligations_usd
  FROM read_parquet(getvariable('awards_urls')) AS a
  JOIN read_parquet(getvariable('tx_urls')) AS tx
    ON tx.award_key = a.award_key
   AND tx.awarding_agency_code = a.awarding_agency_code
  WHERE a.awarding_agency_code = '012'
    AND tx.recipient_name IS NOT NULL
  GROUP BY org_key
),
ag_lobbying AS (
  SELECT
    upper(trim(lf.client_name)) AS org_key,
    count(DISTINCT lf.filing_uuid) AS agr_foo_filings,
    sum(coalesce(lf.expenses, lf.income, 0)) AS agr_foo_reported_usd
  FROM read_parquet(getvariable('lda_filings_urls')) AS lf
  JOIN read_parquet(getvariable('lda_activities_urls')) AS la
    ON la.filing_uuid = lf.filing_uuid
  WHERE la.general_issue_code IN ('AGR', 'FOO')
    AND lf.client_name IS NOT NULL
  GROUP BY org_key
),
oira_ag AS (
  SELECT
    upper(trim(requestor_organization)) AS org_key,
    count(*) AS oira_meeting_count
  FROM read_parquet(getvariable('oira_urls'))
  WHERE requestor_organization IS NOT NULL
  GROUP BY org_key
)
SELECT
  t.org_key AS organization_name,
  t.tri_plants_3116,
  t.tri_states,
  round(t.tri_total_releases_lbs, 1) AS tri_total_releases_lbs,
  coalesce(u.usda_award_count, 0) AS usda_012_awards,
  round(coalesce(u.usda_obligations_usd, 0) / 1e6, 2) AS usda_012_obligations_m_usd,
  coalesce(l.agr_foo_filings, 0) AS lda_agr_foo_filings,
  round(coalesce(l.agr_foo_reported_usd, 0) / 1e6, 2) AS lda_agr_foo_reported_m_usd,
  coalesce(o.oira_meeting_count, 0) AS oira_meetings
FROM tri_meatpacking AS t
LEFT JOIN usda_awards_by_org AS u ON u.org_key = t.org_key
LEFT JOIN ag_lobbying AS l ON l.org_key = t.org_key
LEFT JOIN oira_ag AS o ON o.org_key = t.org_key
ORDER BY t.tri_plants_3116 DESC, t.tri_total_releases_lbs DESC
LIMIT 40;
