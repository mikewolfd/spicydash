-- Trail USDA-05: Rural affordable housing cliff — unstacked profit-motivated Section 515/514
-- units expiring in 2026-2030 and 2031-2035 overlapped with ERS 2025 county typology and
-- state-level CMS hospital ownership transfers (CHOWs) and HCRIS hospital cost reports.
-- Example query for DuckDB. The site does not run or read this file.
-- Resolves live Parquet URLs from the current SpicyGov catalog pointer (no hardcoded release hashes).
-- Caveats:
--   1. Tenant demographics for properties under 11 households remain suppressed (k >= 11) in
--      usda_rd_mfh_tenant_summary and are never imputed.
--   2. hospital_cost_reports covers the historical HCRIS snapshot while cms_provider_chows covers
--      recent Medicare/Medicaid facility ownership changes (filtered here to hospital CHOWs and
--      aggregated separately from HCRIS via deduplicated CCN-to-state enrollments to prevent join blowup).
INSTALL httpfs; LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
SET VARIABLE rd_exits_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_rd_mfh_program_exits'
);
SET VARIABLE ers_typology_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_ers_county_typology_2025'
);
SET VARIABLE cms_chows_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'cms_provider_chows'
);
SET VARIABLE cms_enroll_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'cms_provider_enrollments'
);
SET VARIABLE hcris_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'hospital_cost_reports'
);

WITH expiring_counties AS (
  SELECT
    county_fips,
    state_abbr,
    count(DISTINCT project_mfis_id) FILTER (WHERE exit_cohort = '2026_2030') AS props_2026_2030,
    sum(total_units) FILTER (WHERE exit_cohort = '2026_2030') AS units_2026_2030,
    count(DISTINCT project_mfis_id) FILTER (WHERE exit_cohort = '2031_2035') AS props_2031_2035,
    sum(total_units) FILTER (WHERE exit_cohort = '2031_2035') AS units_2031_2035,
    sum(total_units) FILTER (WHERE is_unstacked_profit_motivated_expiring) AS unstacked_profit_expiring_units,
    sum(rental_assistance_units) AS expiring_ra_units
  FROM read_parquet(getvariable('rd_exits_urls'))
  WHERE exit_cohort IN ('2026_2030', '2031_2035')
    AND county_fips <> '00000'
  GROUP BY county_fips, state_abbr
),
typology_county AS (
  SELECT
    coalesce(county_fips_2022, county_fips) AS county_fips,
    max(county_name) AS county_name,
    string_agg(attribute_code, ', ' ORDER BY attribute_code) FILTER (
      WHERE value_sentinel = 'numeric' AND value_num = 1
    ) AS active_typology_flags
  FROM read_parquet(getvariable('ers_typology_urls'))
  WHERE geo_vintage = '2022_modern'
  GROUP BY coalesce(county_fips_2022, county_fips)
),
ccn_state AS (
  SELECT DISTINCT ccn, state AS state_abbr
  FROM read_parquet(getvariable('cms_enroll_urls'))
  WHERE ccn IS NOT NULL AND state IS NOT NULL
),
state_cms_chows AS (
  SELECT
    cs.state_abbr,
    count(DISTINCT c.chow_id) FILTER (WHERE c.provider_type = 'hospital') AS state_hospital_chow_events,
    count(DISTINCT c.chow_id) FILTER (WHERE c.provider_type = 'snf') AS state_snf_chow_events
  FROM read_parquet(getvariable('cms_chows_urls')) AS c
  JOIN ccn_state AS cs
    ON cs.ccn = c.ccn
  GROUP BY cs.state_abbr
),
state_hcris_reports AS (
  SELECT
    cs.state_abbr,
    count(DISTINCT h.report_id) AS state_hcris_hospital_reports
  FROM read_parquet(getvariable('hcris_urls')) AS h
  JOIN ccn_state AS cs
    ON cs.ccn = h.ccn
  GROUP BY cs.state_abbr
)
SELECT
  ex.county_fips,
  ex.state_abbr,
  t.county_name,
  ex.props_2026_2030,
  coalesce(ex.units_2026_2030, 0) AS units_2026_2030,
  ex.props_2031_2035,
  coalesce(ex.units_2031_2035, 0) AS units_2031_2035,
  coalesce(ex.unstacked_profit_expiring_units, 0) AS unstacked_profit_expiring_units,
  coalesce(ex.expiring_ra_units, 0) AS expiring_ra_units,
  t.active_typology_flags,
  coalesce(ch.state_hospital_chow_events, 0) AS state_hospital_chow_events,
  coalesce(ch.state_snf_chow_events, 0) AS state_snf_chow_events,
  coalesce(hr.state_hcris_hospital_reports, 0) AS state_hcris_hospital_reports
FROM expiring_counties AS ex
LEFT JOIN typology_county AS t ON t.county_fips = ex.county_fips
LEFT JOIN state_cms_chows AS ch ON ch.state_abbr = ex.state_abbr
LEFT JOIN state_hcris_reports AS hr ON hr.state_abbr = ex.state_abbr
ORDER BY unstacked_profit_expiring_units DESC, units_2026_2030 DESC
LIMIT 50;
