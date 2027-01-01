-- Trail USDA-04: Section 514 farmworker housing concentration intersected with extreme heat,
-- drought and wildfire crop-loss months and ERS persistent-poverty tracts.
-- Example query for DuckDB. The site does not run or read this file.
-- Resolves live Parquet URLs from the current SpicyGov catalog pointer (no hardcoded release hashes).
-- Notes:
--   1. RMA Cause of Loss uses net_determined_quantity (renamed from net_determined_acres so
--      non-acre commodity units are never mislabeled as acres).
--   2. Corrupt Connecticut county assignments in usda_ers_poverty_area_2025 are quarantined via
--      WHERE NOT upstream_erratum_flag.
--   3. DOL OFLC H-2A seasonal farmworker certification data (WORKSITE_COUNTY + FLC indicator)
--      is now available via spicy-docs; once published to the SpicyGov catalog, join by
--      county_fips to overlay certified H-2A worker counts and farm-labor-contractor share.
INSTALL httpfs; LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
SET VARIABLE rd_active_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_rd_mfh_active_projects'
);
SET VARIABLE rma_col_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_rma_cause_of_loss_monthly'
);
SET VARIABLE ers_poverty_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_ers_poverty_area_2025'
);

WITH farmworker_housing AS (
  SELECT
    county_fips,
    state_abbr,
    max(county_name) AS county_name,
    count(DISTINCT project_mfis_id) AS sec514_properties,
    sum(total_units) AS sec514_total_units,
    sum(rental_assistance_units) AS sec514_ra_units
  FROM read_parquet(getvariable('rd_active_urls'))
  WHERE program_type = '514'
    AND county_fips <> '00000'
  GROUP BY county_fips, state_abbr
),
climate_loss AS (
  SELECT
    county_fips,
    count(DISTINCT commodity_year * 100 + coalesce(month_of_loss, 0)) AS extreme_loss_months_2015_2025,
    sum(indemnity_amount_usd) AS heat_drought_fire_indemnity_usd,
    sum(net_determined_quantity) AS heat_drought_fire_determined_qty
  FROM read_parquet(getvariable('rma_col_urls'))
  WHERE commodity_year BETWEEN 2015 AND 2025
    AND NOT is_residual_all_other_county
    AND (
      lower(cause_of_loss_desc) LIKE '%heat%'
      OR lower(cause_of_loss_desc) LIKE '%drought%'
      OR lower(cause_of_loss_desc) LIKE '%fire%'
    )
  GROUP BY county_fips
),
poverty_county AS (
  SELECT
    county_fips_2022 AS county_fips,
    count(*) AS tracts_total,
    count(*) FILTER (WHERE is_poverty_area) AS poverty_area_tracts,
    count(*) FILTER (WHERE is_persistent_poverty) AS persistent_poverty_tracts,
    round(avg(poverty_rate_pct), 1) AS avg_tract_poverty_rate_pct
  FROM read_parquet(getvariable('ers_poverty_urls'))
  WHERE NOT upstream_erratum_flag
    AND county_fips_2022 IS NOT NULL
  GROUP BY county_fips_2022
)
SELECT
  fh.county_fips,
  fh.state_abbr,
  fh.county_name,
  fh.sec514_properties,
  fh.sec514_total_units,
  fh.sec514_ra_units,
  coalesce(cl.extreme_loss_months_2015_2025, 0) AS extreme_loss_months_2015_2025,
  round(coalesce(cl.heat_drought_fire_indemnity_usd, 0) / 1e6, 2) AS heat_drought_fire_indemnity_m_usd,
  round(coalesce(cl.heat_drought_fire_determined_qty, 0), 1) AS heat_drought_fire_determined_qty,
  p.poverty_area_tracts,
  p.persistent_poverty_tracts,
  p.avg_tract_poverty_rate_pct
FROM farmworker_housing AS fh
LEFT JOIN climate_loss AS cl ON cl.county_fips = fh.county_fips
LEFT JOIN poverty_county AS p ON p.county_fips = fh.county_fips
ORDER BY fh.sec514_total_units DESC, heat_drought_fire_indemnity_m_usd DESC
LIMIT 50;
