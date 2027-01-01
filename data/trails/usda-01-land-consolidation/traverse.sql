-- Trail USDA-01 · Farm size and sales in the 2022 Census of Agriculture
-- Only the 2022 baseline is verified. The 2002–2017 panel is pending.
-- Before comparing years, account for the 2012 coverage adjustment.
-- In the Plains especially, 2,000+ acres is an open bracket. Its lower limit
-- is not a measured midpoint. A mean for that bracket needs both published
-- farm counts and acres, and cannot replace the acreage-weighted midpoint.
-- Keep the agricultural geography key for Alaska and Puerto Rico.
-- Standalone DuckDB example. The site does not execute this file.
LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
CREATE OR REPLACE TEMP TABLE trail_files AS
SELECT t.table_name, list_transform(t.members, lambda m: m.url) AS urls
FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t);
SET VARIABLE county_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usda_coa_county_core'))
  FROM trail_files WHERE table_name = 'usda_coa_county_core'
);
SET VARIABLE suppression_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usda_coa_suppression_ledger'))
  FROM trail_files WHERE table_name = 'usda_coa_suppression_ledger'
);

WITH baseline AS (
  SELECT county_geo_key, county_fips_2020, state_fips, county_name, census_year,
         metric_code, value_sentinel, unit_desc,
         CASE WHEN NOT coalesce(is_suppressed, false) AND upper(coalesce(value_sentinel, '')) NOT IN ('D', '(D)', 'Z', '(Z)')
              THEN value_num END AS published
  FROM read_parquet(getvariable('county_urls'))
  WHERE census_year = 2022
), county AS (
  SELECT county_geo_key, county_fips_2020, state_fips, county_name, census_year,
         max(published) FILTER (metric_code = 'farm_operations_count') AS farms,
         max(published) FILTER (metric_code = 'land_in_farms_acres') AS land_acres,
         max(published) FILTER (metric_code = 'macdonald_midpoint_acres'
                                AND value_sentinel IS DISTINCT FROM 'lower_bound_ge_2000') AS midpoint_acres,
         max(value_sentinel) FILTER (metric_code = 'macdonald_midpoint_acres') AS midpoint_status,
         max(published) FILTER (metric_code = 'acres_2000_plus_farms')
           / nullif(max(published) FILTER (metric_code = 'ops_2000_plus_acres'), 0) AS top_bracket_mean_acres,
         max(published) FILTER (metric_code = 'market_value_sold_total_usd') AS sales,
         max(unit_desc) FILTER (metric_code = 'market_value_sold_total_usd') AS sales_unit,
         max(value_sentinel) FILTER (metric_code = 'market_value_sold_total_usd') AS sales_status
  FROM baseline
  GROUP BY ALL
), withheld AS (
  SELECT state_fips, census_year, suppressed_county_share, suppressed_farm_share
  FROM read_parquet(getvariable('suppression_urls'))
  WHERE census_year = 2022 AND commodity_group = 'sales_total'
)
SELECT c.*, round(100 * w.suppressed_county_share, 1) AS state_sales_counties_withheld_pct,
       round(100 * w.suppressed_farm_share, 1) AS state_sales_farms_withheld_pct
FROM county c LEFT JOIN withheld w USING (state_fips, census_year)
ORDER BY c.state_fips, c.county_geo_key;
