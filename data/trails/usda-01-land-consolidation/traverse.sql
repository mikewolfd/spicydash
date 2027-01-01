-- Trail USDA-01: Farmland consolidation, MacDonald acreage-weighted midpoint farm size,
-- and 2002-2022 sales-class shifts alongside state (D) disclosure suppression rates.
-- Example query for DuckDB. The site does not run or read this file.
-- Resolves live Parquet URLs from the current SpicyGov catalog pointer (no hardcoded release hashes).
-- Caveats:
--   1. USDA adopted capture-recapture coverage adjustment in 2012; coa_methodology_era flags
--      the 2002-2007 vs. 2012-2022 break so early and later counts are never conflated silently.
--   2. Values marked (D) remain NULL in value_num (never 0) and are paired with suppressed_farm_share
--      from usda_coa_suppression_ledger (Yi et al. 2021).
--   3. Alaska ag areas (ak_ag:*) and Puerto Rico ag regions (pr_ag:*) keep county_fips_2020 = NULL.
INSTALL httpfs; LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
SET VARIABLE coa_county_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_coa_county_core'
);
SET VARIABLE coa_state_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_coa_state_series'
);
SET VARIABLE coa_suppression_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_coa_suppression_ledger'
);

WITH state_panel AS (
  SELECT
    state_fips,
    state_abbr,
    state_name,
    census_year,
    coa_methodology_era,
    max(CASE WHEN metric_code = 'farm_operations_count' AND NOT is_suppressed THEN value_num END) AS farms,
    max(CASE WHEN metric_code = 'land_in_farms_acres' AND NOT is_suppressed THEN value_num END) AS farmland_acres,
    max(CASE WHEN metric_code = 'macdonald_midpoint_acres' AND NOT is_suppressed THEN value_num END) AS macdonald_midpoint_acres,
    max(CASE WHEN metric_code = 'macdonald_midpoint_acres' THEN value_sentinel END) AS midpoint_sentinel,
    max(CASE WHEN metric_code = 'ops_sales_1m_plus' AND NOT is_suppressed THEN value_num END) AS ops_sales_1m_plus,
    max(CASE WHEN metric_code = 'sales_usd_1m_plus_farms' AND NOT is_suppressed THEN value_num END) AS sales_usd_1m_plus,
    max(CASE WHEN metric_code = 'market_value_sold_total_usd' AND NOT is_suppressed THEN value_num END) AS total_sales_usd
  FROM read_parquet(getvariable('coa_state_urls'))
  WHERE state_fips <> '00'
  GROUP BY state_fips, state_abbr, state_name, census_year, coa_methodology_era
),
county_2022 AS (
  SELECT
    state_fips,
    count(DISTINCT county_geo_key) FILTER (WHERE metric_code = 'macdonald_midpoint_acres') AS counties_measured,
    count(DISTINCT county_geo_key) FILTER (
      WHERE metric_code = 'macdonald_midpoint_acres' AND value_sentinel = 'lower_bound_ge_2000'
    ) AS counties_at_2000_plus_cap,
    median(value_num) FILTER (
      WHERE metric_code = 'macdonald_midpoint_acres' AND NOT is_suppressed
    ) AS median_county_midpoint_acres
  FROM read_parquet(getvariable('coa_county_urls'))
  WHERE census_year = 2022
  GROUP BY state_fips
),
suppression_2022 AS (
  SELECT
    state_fips,
    max(suppressed_county_share) AS suppressed_county_share,
    max(suppressed_farm_share) AS suppressed_farm_share,
    max(suppressed_value_share) AS suppressed_value_share
  FROM read_parquet(getvariable('coa_suppression_urls'))
  WHERE census_year = 2022
    AND metric_code IN ('market_value_sold_total_usd', 'land_in_farms_acres')
  GROUP BY state_fips
)
SELECT
  s22.state_abbr,
  s22.state_name,
  s02.coa_methodology_era AS era_2002,
  s22.coa_methodology_era AS era_2022,
  round(s02.farms) AS farms_2002,
  round(s22.farms) AS farms_2022,
  round(s02.macdonald_midpoint_acres, 1) AS midpoint_acres_2002,
  round(s22.macdonald_midpoint_acres, 1) AS midpoint_acres_2022,
  s22.midpoint_sentinel AS midpoint_2022_sentinel,
  round(100.0 * s22.sales_usd_1m_plus / nullif(s22.total_sales_usd, 0), 1) AS sales_1m_plus_share_pct_2022,
  c22.counties_measured,
  c22.counties_at_2000_plus_cap,
  round(c22.median_county_midpoint_acres, 1) AS median_county_midpoint_acres_2022,
  round(100.0 * sup.suppressed_county_share, 1) AS suppressed_county_share_pct_2022,
  round(100.0 * sup.suppressed_farm_share, 1) AS suppressed_farm_share_pct_2022
FROM state_panel AS s22
LEFT JOIN state_panel AS s02
  ON s02.state_fips = s22.state_fips AND s02.census_year = 2002
LEFT JOIN county_2022 AS c22
  ON c22.state_fips = s22.state_fips
LEFT JOIN suppression_2022 AS sup
  ON sup.state_fips = s22.state_fips
WHERE s22.census_year = 2022
ORDER BY s22.macdonald_midpoint_acres DESC NULLS LAST, s22.state_abbr
LIMIT 60;
